import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseSettingsPatch, readSettings, type Config } from '../src/host/config.ts'
import { VoiceCliError } from '../src/host/errors.ts'
import { validateWav } from '../src/host/wav.ts'
import {
  MAX_UPLOAD_BYTES,
  RECORDING_DURATION_OPTIONS,
  normalizeMaxDurationSeconds,
  normalizePersistentServer,
} from '../src/protocol.ts'
import {
  chooseAutomaticModel,
  deleteInstalledPackageFiles,
  findSpecsDir,
  freeSpaceBytesForPath,
  parseSpec,
  readCatalog,
  readSpecs,
  type Catalog,
  type InstalledModel,
} from '../src/host/catalog.ts'
import { encodeWav } from '../src/client/recorder.ts'

const cleanup: string[] = []

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'voice-cli-test-'))
  cleanup.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of cleanup.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function spec(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema_version: 1,
    family: 'alpha_asr',
    display_name: 'Alpha ASR',
    category: 'asr',
    status: 'supported',
    tasks: ['asr'],
    languages: ['fr', 'en', 'auto'],
    options: { request: [{ name: 'language', type: 'string' }] },
    packages: [
      {
        id: 'alpha_q8',
        display_name: 'Alpha ASR 0.6B Q8',
        format: 'gguf',
        precision: 'q8_0',
        size_bytes: 12345,
        target_directory: 'Alpha-ASR-GGUF',
        strip_prefix: 'Alpha-ASR-GGUF',
        default: true,
        files: ['Alpha-ASR-GGUF/alpha-q8.gguf', 'Alpha-ASR-GGUF/README.txt'],
      },
      {
        id: 'alpha_f16',
        format: 'gguf',
        precision: 'f16',
        target_directory: 'Alpha-ASR-GGUF',
        strip_prefix: 'Alpha-ASR-GGUF',
        files: ['Alpha-ASR-GGUF/alpha-f16.gguf'],
      },
      {
        id: 'alpha_multi',
        format: 'gguf',
        precision: 'q4',
        target_directory: 'Alpha-Multi',
        files: ['model.gguf', 'mmproj.gguf'],
      },
    ],
    ...overrides,
  }
}

function writeSpec(dir: string, name: string, value: unknown): void {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, name), JSON.stringify(value), 'utf8')
}

function catalogFixture(): { root: string; modelsRoot: string; specsDir: string } {
  const root = tempDir()
  const cliDir = join(root, 'release')
  const modelsRoot = join(root, 'store', 'models')
  const specsDir = join(cliDir, 'model_specs')
  writeSpec(specsDir, 'alpha_asr.json', spec())
  writeSpec(specsDir, 'beta_asr.json', {
    schema_version: 1,
    family: 'beta_asr',
    display_name: 'Beta ASR',
    category: 'asr',
    status: 'community',
    tasks: ['asr'],
    languages: ['de', 'en'],
    options: { request: [{ name: 'keep_language_tags', type: 'bool' }] },
    packages: [{
      id: 'beta_q8',
      display_name: 'Beta ASR Q8',
      format: 'gguf',
      precision: 'q8_0',
      size_bytes: 424242,
      target_directory: 'beta-asr-q8',
      files: ['Beta-ASR-GGUF/beta-q8.gguf'],
      strip_prefix: 'Beta-ASR-GGUF',
      default: true,
    }],
  })
  writeSpec(specsDir, 'gamma_tts.json', spec({ family: 'gamma_tts', display_name: 'Gamma TTS', category: 'tts', tasks: ['tts'] }))
  writeSpec(specsDir, 'broken.json', { not: 'an asr spec' })
  writeFileSync(join(specsDir, 'invalid.json'), '{ this is not json', 'utf8')
  mkdirSync(join(modelsRoot, 'Alpha-ASR-GGUF'), { recursive: true })
  writeFileSync(join(modelsRoot, 'Alpha-ASR-GGUF', 'alpha-q8.gguf'), 'fake-weights')
  writeFileSync(join(modelsRoot, 'Alpha-ASR-GGUF', 'README.txt'), 'readme')
  return { root, modelsRoot, specsDir }
}

describe('configuration', () => {
  it('reads volatile fields at call time', () => {
    const state = { cliPath: 'C:/first/audiocpp_cli.exe', language: 'fr' }
    const config: Config = {
      cliPath: { get: () => state.cliPath },
      modelsRoot: ' C:/models ',
      model: undefined,
      backend: '  ',
      language: { get: () => state.language },
      pythonPath: '',
      modelManagerPath: '',
    }
    const first = readSettings(config)
    expect(first).toEqual({
      cliPath: 'C:/first/audiocpp_cli.exe',
      modelsRoot: 'C:/models',
      model: '',
      backend: 'auto',
      language: 'fr',
      pythonPath: '',
      modelManagerPath: '',
      maxDurationSeconds: '120',
      persistentServer: 'off',
    })
    state.cliPath = 'C:/second/audiocpp_cli.exe'
    state.language = 'auto'
    expect(readSettings(config).cliPath).toBe('C:/second/audiocpp_cli.exe')
    expect(readSettings(config).language).toBe('auto')
  })

  it('normalizes the recording length to the offered options, defaulting to two minutes', () => {
    expect(RECORDING_DURATION_OPTIONS).toEqual([120, 300, 600])
    expect(normalizeMaxDurationSeconds('300')).toBe(300)
    expect(normalizeMaxDurationSeconds(600)).toBe(600)
    expect(normalizeMaxDurationSeconds('999')).toBe(120)
    expect(normalizeMaxDurationSeconds('abc')).toBe(120)
    expect(normalizeMaxDurationSeconds(undefined)).toBe(120)
    expect(readSettings({ maxDurationSeconds: '600' }).maxDurationSeconds).toBe('600')
    expect(readSettings({ maxDurationSeconds: '42' }).maxDurationSeconds).toBe('120')
    expect(parseSettingsPatch({ maxDurationSeconds: '300' })).toEqual({ ok: true, patch: { maxDurationSeconds: '300' } })
    expect(parseSettingsPatch({ maxDurationSeconds: '240' }).ok).toBe(false)
  })

  it('keeps the persistent server off unless explicitly enabled', () => {
    expect(normalizePersistentServer('on')).toBe('on')
    expect(normalizePersistentServer(' on ')).toBe('on')
    expect(normalizePersistentServer('off')).toBe('off')
    expect(normalizePersistentServer('yes')).toBe('off')
    expect(normalizePersistentServer(undefined)).toBe('off')
    expect(readSettings({ persistentServer: 'on' }).persistentServer).toBe('on')
    expect(readSettings({ persistentServer: 'banana' }).persistentServer).toBe('off')
    expect(readSettings({}).persistentServer).toBe('off')
    expect(parseSettingsPatch({ persistentServer: 'on' })).toEqual({ ok: true, patch: { persistentServer: 'on' } })
    expect(parseSettingsPatch({ persistentServer: 'off' })).toEqual({ ok: true, patch: { persistentServer: 'off' } })
    expect(parseSettingsPatch({ persistentServer: 'yes' }).ok).toBe(false)
    expect(parseSettingsPatch({ persistentServer: '' }).ok).toBe(false)
  })

  it('accepts and normalizes known settings patches', () => {
    const result = parseSettingsPatch({ cliPath: '  D:/audio/audiocpp_cli.exe ', backend: 'auto', language: 'fr-FR', model: '' })
    expect(result).toEqual({ ok: true, patch: { cliPath: 'D:/audio/audiocpp_cli.exe', backend: 'auto', language: 'fr-FR', model: '' } })
    expect(parseSettingsPatch({ backend: 'CUDA --evil' }).ok).toBe(false)
    expect(parseSettingsPatch({ language: 'fr;cmd' }).ok).toBe(false)
    expect(parseSettingsPatch({ unknown: 'x' }).ok).toBe(false)
    expect(parseSettingsPatch({ cliPath: 42 }).ok).toBe(false)
    expect(parseSettingsPatch([]).ok).toBe(false)
    expect(parseSettingsPatch({ cliPath: 'x'.repeat(2049) }).ok).toBe(false)
  })
})

describe('model catalog', () => {
  it('parses only ASR specs with a single GGUF package file', () => {
    const parsed = parseSpec(spec())
    expect(parsed?.family).toBe('alpha_asr')
    expect(parsed?.acceptsLanguage).toBe(true)
    expect(parsed?.languages).toEqual(['fr', 'en'])
    expect(parsed?.packages.map(pkg => pkg.id)).toEqual(['alpha_q8', 'alpha_f16'])
    expect(parsed?.packages[0]?.modelRelativePath).toBe('alpha-q8.gguf')
    expect(parsed?.packages[0]?.packageFiles).toEqual(['alpha-q8.gguf', 'README.txt'])
    // A size the spec announces is carried through; an absent one stays unknown.
    expect(parsed?.packages[0]?.sizeBytes).toBe(12345)
    expect(parsed?.packages[1]?.sizeBytes).toBeNull()
    expect(parseSpec(spec({ category: 'tts', tasks: ['tts'] }))).toBeUndefined()
    const noLanguage = parseSpec(spec({ options: { request: [{ name: 'keep_language_tags' }] } }))
    expect(noLanguage?.acceptsLanguage).toBe(false)
    const unsafe = parseSpec(spec({
      packages: [{
        id: 'bad', target_directory: '../escape', format: 'gguf',
        files: ['x.gguf'],
      }],
    }))
    expect(unsafe?.packages).toEqual([])
  })

  it('discovers the spec folder beside the CLI or above a shared model store', () => {
    const { root, modelsRoot, specsDir } = catalogFixture()
    expect(findSpecsDir(join(root, 'release'), modelsRoot)).toBe(specsDir)
    // Without a CLI directory the store's sibling catalog is the only source.
    expect(findSpecsDir('', modelsRoot)).toBeUndefined()
    const storeSpecs = join(root, 'store', 'model_specs')
    writeSpec(storeSpecs, 'delta_asr.json', spec({ family: 'delta_asr' }))
    expect(findSpecsDir('', modelsRoot)).toBe(storeSpecs)
    mkdirSync(join(root, 'empty-cli'), { recursive: true })
    expect(findSpecsDir(join(root, 'empty-cli'), modelsRoot)).toBe(storeSpecs)
  })

  it('reports installed checkpoints and offers only missing families for download', () => {
    const { root, modelsRoot, specsDir } = catalogFixture()
    const cliPath = join(root, 'release', 'audiocpp_cli.exe')
    const catalog = readCatalog(cliPath, modelsRoot)
    expect(catalog.specsDir).toBe(specsDir)
    expect(catalog.models.map(model => model.id)).toEqual(['alpha_q8'])
    expect(catalog.models[0]?.acceptsLanguage).toBe(true)
    expect(catalog.models[0]?.path).toBe(join(modelsRoot, 'Alpha-ASR-GGUF', 'alpha-q8.gguf'))
    // Installed size measures every declared package file present on disk.
    expect(catalog.models[0]?.sizeBytes).toBe('fake-weights'.length + 'readme'.length)
    expect(catalog.downloads.map(model => model.id)).toEqual(['beta_q8'])
    expect(catalog.downloads[0]?.acceptsLanguage).toBe(false)
    expect(catalog.downloads[0]?.sizeBytes).toBe(424242)
    // An installed family suggests no alternate precision.
    mkdirSync(join(modelsRoot, 'beta-asr-q8'), { recursive: true })
    writeFileSync(join(modelsRoot, 'beta-asr-q8', 'beta-q8.gguf'), 'weights')
    const after = readCatalog(cliPath, modelsRoot)
    expect(after.models.map(model => model.id).sort()).toEqual(['alpha_q8', 'beta_q8'])
    expect(after.downloads).toEqual([])
  })

  it('handles missing specs and ignores malformed spec files', () => {
    const root = tempDir()
    expect(readCatalog(join(root, 'nope', 'cli.exe'), '').models).toEqual([])
    const dir = join(root, 'specs')
    writeSpec(dir, 'good.json', spec())
    writeFileSync(join(dir, 'bad.json'), '{oops', 'utf8')
    expect(readSpecs(dir).map(family => family.family)).toEqual(['alpha_asr'])
  })

  it('prefers a recommended family and then the smallest package', () => {
    const make = (id: string, family: string, sizeBytes: number): InstalledModel => ({
      id, family, familyName: family, label: id, precision: 'q8_0', sizeBytes, languages: ['fr'], acceptsLanguage: true,
      status: 'supported', path: `C:/models/${id}.gguf`, targetDirectory: 'pkg', packageFiles: ['model.gguf'],
    })
    const models: InstalledModel[] = [
      make('alpha_big', 'alpha_asr', 5),
      make('parakeet_big', 'parakeet_tdt', 900),
      make('parakeet_small', 'parakeet_tdt', 800),
      make('qwen_small', 'qwen3_asr', 100),
    ]
    const picked = chooseAutomaticModel(models)
    expect(picked?.id).toBe('parakeet_small')
  })
})

describe('installed package removal and free space', () => {
  function codeOf(run: () => unknown): string | undefined {
    try {
      run()
      return undefined
    } catch (error) {
      return error instanceof VoiceCliError ? error.code : 'unexpected'
    }
  }

  it('measures free space and falls back to an existing ancestor', () => {
    const root = tempDir()
    const free = freeSpaceBytesForPath(root)
    expect(typeof free).toBe('number')
    expect(free).toBeGreaterThanOrEqual(0)
    expect(freeSpaceBytesForPath(join(root, 'missing', 'deep'))).toBeGreaterThanOrEqual(0)
    expect(freeSpaceBytesForPath('')).toBeNull()
  })

  it('deletes only the package files (and its marker) and drops the empty folder', () => {
    const root = tempDir()
    const modelsRoot = join(root, 'models')
    const pkgDir = join(modelsRoot, 'Alpha-ASR-GGUF')
    mkdirSync(pkgDir, { recursive: true })
    writeFileSync(join(pkgDir, 'alpha-q8.gguf'), 'fake-weights')
    writeFileSync(join(pkgDir, 'README.txt'), 'readme')
    writeFileSync(join(pkgDir, '.audiocpp-package-alpha_q8.json'), '{}')
    writeFileSync(join(modelsRoot, 'keep.txt'), 'keep')
    const freed = deleteInstalledPackageFiles(modelsRoot, {
      id: 'alpha_q8',
      targetDirectory: 'Alpha-ASR-GGUF',
      packageFiles: ['alpha-q8.gguf', 'README.txt'],
    })
    expect(freed).toBe('fake-weights'.length + 'readme'.length + '{}'.length)
    expect(existsSync(pkgDir)).toBe(false)
    expect(readFileSync(join(modelsRoot, 'keep.txt'), 'utf8')).toBe('keep')
    expect(existsSync(modelsRoot)).toBe(true)
  })

  it('keeps a sibling precision\'s files when they share the folder', () => {
    const root = tempDir()
    const modelsRoot = join(root, 'models')
    const pkgDir = join(modelsRoot, 'Shared-GGUF')
    mkdirSync(pkgDir, { recursive: true })
    writeFileSync(join(pkgDir, 'a-q8.gguf'), 'aaaa')
    writeFileSync(join(pkgDir, 'a-f16.gguf'), 'bbbbbb')
    const freed = deleteInstalledPackageFiles(modelsRoot, {
      id: 'shared_q8',
      targetDirectory: 'Shared-GGUF',
      packageFiles: ['a-q8.gguf'],
    })
    expect(freed).toBe(4)
    expect(existsSync(join(pkgDir, 'a-q8.gguf'))).toBe(false)
    expect(readFileSync(join(pkgDir, 'a-f16.gguf'), 'utf8')).toBe('bbbbbb')
    expect(existsSync(pkgDir)).toBe(true)
  })

  it('refuses traversal targets before deleting anything', () => {
    const root = tempDir()
    const modelsRoot = join(root, 'models')
    const pkgDir = join(modelsRoot, 'pkg')
    mkdirSync(pkgDir, { recursive: true })
    writeFileSync(join(pkgDir, 'model.gguf'), 'weights')
    writeFileSync(join(modelsRoot, 'evil.txt'), 'evil')
    const code = codeOf(() => deleteInstalledPackageFiles(modelsRoot, {
      id: 'pkg_q8',
      targetDirectory: 'pkg',
      packageFiles: ['model.gguf', '../evil.txt'],
    }))
    expect(code).toBe('forbidden')
    // Nothing was deleted: validation runs before any removal.
    expect(existsSync(join(pkgDir, 'model.gguf'))).toBe(true)
    expect(existsSync(join(modelsRoot, 'evil.txt'))).toBe(true)
    const escapeCode = codeOf(() => deleteInstalledPackageFiles(modelsRoot, {
      id: 'pkg_q8',
      targetDirectory: '../outside',
      packageFiles: ['model.gguf'],
    }))
    expect(escapeCode).toBe('forbidden')
  })

  it.skipIf(process.platform === 'win32')('refuses a package file that symlinks outside the models folder', () => {
    const root = tempDir()
    const modelsRoot = join(root, 'models')
    const pkgDir = join(modelsRoot, 'pkg')
    mkdirSync(pkgDir, { recursive: true })
    const outside = join(root, 'outside.txt')
    writeFileSync(outside, 'secret')
    symlinkSync(outside, join(pkgDir, 'model.gguf'))
    const code = codeOf(() => deleteInstalledPackageFiles(modelsRoot, {
      id: 'pkg_q8',
      targetDirectory: 'pkg',
      packageFiles: ['model.gguf'],
    }))
    expect(code).toBe('forbidden')
    expect(readFileSync(outside, 'utf8')).toBe('secret')
  })
})

describe('WAV validation and encoding', () => {
  it('accepts canonical 16 kHz mono PCM16 WAV', () => {
    const samples = new Float32Array(16000).fill(0.25)
    const wav = encodeWav(samples)
    const parsed = validateWav(wav)
    expect(parsed).toEqual({ samples: 16000, durationSeconds: 1 })
  })

  it('rejects wrong sample rates, channels, empty data, non-WAV bytes, and overlong clips', () => {
    const sampleWav = encodeWav(new Float32Array(1600))
    const badRate = sampleWav.slice()
    new DataView(badRate.buffer).setUint32(24, 44100, true)
    expect(() => validateWav(badRate)).toThrowError(VoiceCliError)
    try { validateWav(badRate) } catch (error) { expect((error as VoiceCliError).code).toBe('invalid-audio') }
    const badChannels = sampleWav.slice()
    new DataView(badChannels.buffer).setUint16(22, 2, true)
    expect(() => validateWav(badChannels)).toThrowError(VoiceCliError)
    expect(() => validateWav(new Uint8Array([1, 2, 3]))).toThrowError(VoiceCliError)
    expect(() => validateWav(encodeWav(new Float32Array(0)))).toThrowError(VoiceCliError)
    const long = encodeWav(new Float32Array(16000 * 121))
    try { validateWav(long) } catch (error) {
      expect(error).toBeInstanceOf(VoiceCliError)
      expect((error as VoiceCliError).code).toBe('audio-too-long')
    }
    expect(() => validateWav(encodeWav(new Float32Array(16000 * 121)))).toThrowError(VoiceCliError)
  })

  it('scales the duration ceiling with the configured limit and keeps the two-minute default', () => {
    const fiveMinutes = encodeWav(new Float32Array(16000 * 300).fill(0.1))
    expect(validateWav(fiveMinutes, 300)).toEqual({ samples: 16000 * 300, durationSeconds: 300 })
    try { validateWav(fiveMinutes, 120) } catch (error) {
      expect((error as VoiceCliError).code).toBe('audio-too-long')
    }
    // The no-argument default stays at two minutes for existing callers.
    expect(() => validateWav(fiveMinutes)).toThrowError(VoiceCliError)
  })

  it('bounds the upload cap so the longest option fits with headroom', () => {
    // 10 minutes of 16 kHz mono PCM16 plus the 44-byte WAV header.
    expect(MAX_UPLOAD_BYTES).toBeGreaterThanOrEqual(600 * 32000 + 44)
    expect(MAX_UPLOAD_BYTES).toBeLessThanOrEqual(24 * 1024 * 1024)
    const fiveMinutes = encodeWav(new Float32Array(16000 * 300).fill(0.1))
    expect(fiveMinutes.byteLength).toBeLessThanOrEqual(MAX_UPLOAD_BYTES)
  })
})
