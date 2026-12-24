import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseSettingsPatch, readSettings, type Config } from '../src/host/config.ts'
import { VoiceCliError } from '../src/host/errors.ts'
import { validateWav } from '../src/host/wav.ts'
import {
  AUTO_READ_ASSISTANT_REPLIES_OPTIONS,
  AUTO_READ_AFTER_INSERT_OPTIONS,
  DICTATION_MODE_OPTIONS,
  IDLE_UNLOAD_OPTIONS_MS,
  MAX_UPLOAD_BYTES,
  RECORDING_DURATION_OPTIONS,
  READ_ALOUD_SCOPE_OPTIONS,
  SILENCE_STOP_OPTIONS_SECONDS,
  normalizeAutoReadAssistantReplies,
  normalizeAutoReadAfterInsert,
  normalizeDictationMode,
  normalizeIdleUnloadMs,
  normalizeMaxDurationSeconds,
  normalizePersistentServer,
  normalizeReadAloudScope,
  normalizeSilenceStopSeconds,
} from '../src/protocol.ts'
import {
  chooseAutomaticModel,
  chooseAutomaticTtsModel,
  chooseVadModel,
  deleteInstalledPackageFiles,
  findSpecsDir,
  freeSpaceBytesForPath,
  parseSpec,
  parseTtsSpec,
  parseVadSpec,
  readCatalog,
  readSpecs,
  readTtsSpecs,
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
    voices: [], defaultVoice: '',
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

/** A multi-GGUF package whose spec sources declare every runtime file. */
function multiSpec(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema_version: 1,
    family: 'multi_asr',
    display_name: 'Multi ASR',
    category: 'asr',
    status: 'supported',
    voices: [], defaultVoice: '',
    tasks: ['asr'],
    languages: ['en', 'fr'],
    packages: [{
      id: 'multi_q8',
      display_name: 'Multi ASR Q8',
      format: 'gguf',
      precision: 'q8_0',
      target_directory: 'Multi-ASR',
      default: true,
      files: ['multi-encoder.gguf', 'multi-lm.gguf', 'tokenizer.json', 'tokenizer_config.json'],
    }],
    sources: [{
      format: 'gguf',
      roots: { model: '.' },
      files: {
        tokenizer_json: 'model:tokenizer.json',
        tokenizer_config: 'model:tokenizer_config.json',
      },
      tensors: {
        encoder_weights: 'model:multi-encoder.gguf',
        lm_weights: 'model:multi-lm.gguf',
      },
    }],
    ...overrides,
  }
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
    voices: [], defaultVoice: '',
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
      cliPath: process.platform === 'win32' ? 'C:\\first\\audiocpp_cli.exe' : 'C:/first/audiocpp_cli.exe',
      modelsRoot: process.platform === 'win32' ? 'C:\\models' : 'C:/models',
      model: '',
      backend: 'auto',
      language: 'fr',
      pythonPath: '',
      modelManagerPath: '',
      maxDurationSeconds: '120',
      persistentServer: 'off',
      idleUnloadMs: '600000',
      dictationMode: 'toggle',
      silenceStopSeconds: '0',
    ttsModel: '', ttsVoice: '', ttsLanguage: 'auto', autoReadAfterInsert: 'off', autoReadAssistantReplies: 'off', readAloudScope: 'both',
    })
    state.cliPath = 'C:/second/audiocpp_cli.exe'
    state.language = 'auto'
    expect(readSettings(config).cliPath).toBe(process.platform === 'win32' ? 'C:\\second\\audiocpp_cli.exe' : 'C:/second/audiocpp_cli.exe')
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

  it('keeps dictation in toggle mode unless push-to-talk is explicitly chosen', () => {
    expect(DICTATION_MODE_OPTIONS).toEqual(['toggle', 'push-to-talk'])
    expect(normalizeDictationMode('push-to-talk')).toBe('push-to-talk')
    expect(normalizeDictationMode(' push-to-talk ')).toBe('push-to-talk')
    expect(normalizeDictationMode('toggle')).toBe('toggle')
    expect(normalizeDictationMode('hold')).toBe('toggle')
    expect(normalizeDictationMode(undefined)).toBe('toggle')
    expect(readSettings({ dictationMode: 'push-to-talk' }).dictationMode).toBe('push-to-talk')
    expect(readSettings({ dictationMode: 'banana' }).dictationMode).toBe('toggle')
    expect(readSettings({}).dictationMode).toBe('toggle')
    expect(parseSettingsPatch({ dictationMode: 'toggle' })).toEqual({ ok: true, patch: { dictationMode: 'toggle' } })
    expect(parseSettingsPatch({ dictationMode: 'push-to-talk' })).toEqual({ ok: true, patch: { dictationMode: 'push-to-talk' } })
    expect(parseSettingsPatch({ dictationMode: 'hold' }).ok).toBe(false)
    expect(parseSettingsPatch({ dictationMode: '' }).ok).toBe(false)
  })

  it('keeps the silence stop off unless a bounded length is chosen', () => {
    expect(SILENCE_STOP_OPTIONS_SECONDS).toEqual([0, 1, 2, 3, 5])
    expect(normalizeSilenceStopSeconds('0')).toBe(0)
    expect(normalizeSilenceStopSeconds('2')).toBe(2)
    expect(normalizeSilenceStopSeconds(5)).toBe(5)
    expect(normalizeSilenceStopSeconds('4')).toBe(0)
    expect(normalizeSilenceStopSeconds('banana')).toBe(0)
    expect(normalizeSilenceStopSeconds(undefined)).toBe(0)
    expect(readSettings({ silenceStopSeconds: '3' }).silenceStopSeconds).toBe('3')
    expect(readSettings({ silenceStopSeconds: '42' }).silenceStopSeconds).toBe('0')
    expect(readSettings({}).silenceStopSeconds).toBe('0')
    expect(parseSettingsPatch({ silenceStopSeconds: '2' })).toEqual({ ok: true, patch: { silenceStopSeconds: '2' } })
    expect(parseSettingsPatch({ silenceStopSeconds: '0' })).toEqual({ ok: true, patch: { silenceStopSeconds: '0' } })
    expect(parseSettingsPatch({ silenceStopSeconds: '4' }).ok).toBe(false)
    expect(parseSettingsPatch({ silenceStopSeconds: '' }).ok).toBe(false)
  })

  it('keeps automatic read-after-insert off unless explicitly enabled', () => {
    expect(AUTO_READ_AFTER_INSERT_OPTIONS).toEqual(['off', 'on'])
    expect(normalizeAutoReadAfterInsert('on')).toBe('on')
    expect(normalizeAutoReadAfterInsert(' on ')).toBe('on')
    expect(normalizeAutoReadAfterInsert('off')).toBe('off')
    expect(normalizeAutoReadAfterInsert('yes')).toBe('off')
    expect(normalizeAutoReadAfterInsert(undefined)).toBe('off')
    expect(readSettings({ autoReadAfterInsert: 'on' }).autoReadAfterInsert).toBe('on')
    expect(readSettings({ autoReadAfterInsert: 'banana' }).autoReadAfterInsert).toBe('off')
    expect(readSettings({}).autoReadAfterInsert).toBe('off')
    expect(parseSettingsPatch({ autoReadAfterInsert: 'on' })).toEqual({ ok: true, patch: { autoReadAfterInsert: 'on' } })
    expect(parseSettingsPatch({ autoReadAfterInsert: 'off' })).toEqual({ ok: true, patch: { autoReadAfterInsert: 'off' } })
    expect(parseSettingsPatch({ autoReadAfterInsert: 'yes' }).ok).toBe(false)
    expect(parseSettingsPatch({ autoReadAfterInsert: '' }).ok).toBe(false)
  })

  it('keeps automatic assistant-reply reading off unless explicitly enabled', () => {
    expect(AUTO_READ_ASSISTANT_REPLIES_OPTIONS).toEqual(['off', 'on'])
    expect(normalizeAutoReadAssistantReplies('on')).toBe('on')
    expect(normalizeAutoReadAssistantReplies(' on ')).toBe('on')
    expect(normalizeAutoReadAssistantReplies('off')).toBe('off')
    expect(normalizeAutoReadAssistantReplies('yes')).toBe('off')
    expect(normalizeAutoReadAssistantReplies(undefined)).toBe('off')
    expect(readSettings({ autoReadAssistantReplies: 'on' }).autoReadAssistantReplies).toBe('on')
    expect(readSettings({ autoReadAssistantReplies: 'banana' }).autoReadAssistantReplies).toBe('off')
    expect(readSettings({}).autoReadAssistantReplies).toBe('off')
    expect(parseSettingsPatch({ autoReadAssistantReplies: 'on' })).toEqual({ ok: true, patch: { autoReadAssistantReplies: 'on' } })
    expect(parseSettingsPatch({ autoReadAssistantReplies: 'off' })).toEqual({ ok: true, patch: { autoReadAssistantReplies: 'off' } })
    expect(parseSettingsPatch({ autoReadAssistantReplies: 'yes' }).ok).toBe(false)
    expect(parseSettingsPatch({ autoReadAssistantReplies: '' }).ok).toBe(false)
  })

  it('keeps the read-aloud scope at both unless a bounded scope is chosen', () => {
    expect(READ_ALOUD_SCOPE_OPTIONS).toEqual(['both', 'draft', 'assistant'])
    expect(normalizeReadAloudScope('both')).toBe('both')
    expect(normalizeReadAloudScope(' draft ')).toBe('draft')
    expect(normalizeReadAloudScope('assistant')).toBe('assistant')
    expect(normalizeReadAloudScope('banana')).toBe('both')
    expect(normalizeReadAloudScope(undefined)).toBe('both')
    expect(readSettings({ readAloudScope: 'assistant' }).readAloudScope).toBe('assistant')
    expect(readSettings({ readAloudScope: 'banana' }).readAloudScope).toBe('both')
    expect(readSettings({}).readAloudScope).toBe('both')
    expect(parseSettingsPatch({ readAloudScope: 'draft' })).toEqual({ ok: true, patch: { readAloudScope: 'draft' } })
    expect(parseSettingsPatch({ readAloudScope: 'banana' }).ok).toBe(false)
    expect(parseSettingsPatch({ readAloudScope: '' }).ok).toBe(false)
  })

  it('defaults the idle unload to ten minutes unless a bounded step is chosen', () => {
    expect(IDLE_UNLOAD_OPTIONS_MS).toEqual([0, 60_000, 300_000, 600_000, 1_800_000])
    expect(normalizeIdleUnloadMs('60000')).toBe(60_000)
    expect(normalizeIdleUnloadMs(300000)).toBe(300_000)
    expect(normalizeIdleUnloadMs(600000)).toBe(600_000)
    expect(normalizeIdleUnloadMs('1800000')).toBe(1_800_000)
    expect(normalizeIdleUnloadMs('0')).toBe(0)
    expect(normalizeIdleUnloadMs('45000')).toBe(600_000)
    expect(normalizeIdleUnloadMs(undefined)).toBe(600_000)
    expect(readSettings({ idleUnloadMs: '300000' }).idleUnloadMs).toBe('300000')
    expect(readSettings({ idleUnloadMs: 'banana' }).idleUnloadMs).toBe('600000')
    expect(readSettings({}).idleUnloadMs).toBe('600000')
    expect(parseSettingsPatch({ idleUnloadMs: '60000' })).toEqual({ ok: true, patch: { idleUnloadMs: '60000' } })
    expect(parseSettingsPatch({ idleUnloadMs: '600000' })).toEqual({ ok: true, patch: { idleUnloadMs: '600000' } })
    expect(parseSettingsPatch({ idleUnloadMs: '0' })).toEqual({ ok: true, patch: { idleUnloadMs: '0' } })
    expect(parseSettingsPatch({ idleUnloadMs: '45000' }).ok).toBe(false)
    expect(parseSettingsPatch({ idleUnloadMs: '' }).ok).toBe(false)
  })

  it('accepts and normalizes known settings patches', () => {
    const result = parseSettingsPatch({ cliPath: '  D:/audio/audiocpp_cli.exe ', backend: 'auto', language: 'fr-FR', model: '' })
    expect(result).toEqual({ ok: true, patch: { cliPath: process.platform === 'win32' ? 'D:\\audio\\audiocpp_cli.exe' : 'D:/audio/audiocpp_cli.exe', backend: 'auto', language: 'fr-FR', model: '' } })
    expect(parseSettingsPatch({ backend: 'CUDA --evil' }).ok).toBe(false)
    expect(parseSettingsPatch({ language: 'fr;cmd' }).ok).toBe(false)
    expect(parseSettingsPatch({ unknown: 'x' }).ok).toBe(false)
    expect(parseSettingsPatch({ cliPath: 42 }).ok).toBe(false)
    expect(parseSettingsPatch([]).ok).toBe(false)
    expect(parseSettingsPatch({ cliPath: 'x'.repeat(2049) }).ok).toBe(false)
  })
})

describe('model catalog', () => {
  it('parses ASR GGUF packages, including multi-file ones the spec fully declares', () => {
    const parsed = parseSpec(spec())
    expect(parsed?.family).toBe('alpha_asr')
    expect(parsed?.acceptsLanguage).toBe(true)
    expect(parsed?.languages).toEqual(['fr', 'en'])
    // alpha_multi carries two GGUFs but the spec declares no `sources`
    // explaining how the runtime combines them, so it stays unlisted.
    expect(parsed?.packages.map(pkg => pkg.id)).toEqual(['alpha_q8', 'alpha_f16'])
    expect(parsed?.packages[0]?.modelRelativePath).toBe('alpha-q8.gguf')
    expect(parsed?.packages[0]?.packageFiles).toEqual(['alpha-q8.gguf', 'README.txt'])
    expect(parsed?.packages[0]?.entryDeclaredBySpec).toBe(false)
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

  it('admits a multi-GGUF package when the spec sources declare every file', () => {
    const parsed = parseSpec(multiSpec())
    expect(parsed?.packages.map(pkg => pkg.id)).toEqual(['multi_q8'])
    // The entry checkpoint is the GGUF named by the last declared tensor ref.
    expect(parsed?.packages[0]?.modelRelativePath).toBe('multi-lm.gguf')
    // No `$gguf` standalone root: transcription passes the catalog explicitly.
    expect(parsed?.packages[0]?.entryDeclaredBySpec).toBe(true)
    expect(parsed?.packages[0]?.packageFiles).toEqual([
      'multi-encoder.gguf', 'multi-lm.gguf', 'tokenizer.json', 'tokenizer_config.json',
    ])
  })

  it('keeps multi-GGUF packages out when the spec does not fully declare them', () => {
    // Multi-task family: multi-GGUF packages are offered only to mono-task ASR.
    expect(parseSpec(multiSpec({ tasks: ['asr', 'tts'] }))?.packages).toEqual([])
    // Required files outside the package manifest (the standalone-GGUF tensors
    // plus config files the package never ships): not installable as declared.
    const outside = parseSpec(multiSpec({
      packages: [{
        id: 'outside_q8', format: 'gguf', precision: 'q8_0',
        target_directory: 'Outside-ASR',
        files: ['experts.gguf', 'mmproj-encoder.gguf'],
      }],
      sources: [{
        format: 'gguf',
        roots: { model: '.', weights: '$gguf' },
        files: { backbone_config: 'model:llm_backbone/config.json', tokenizer_json: 'model:tokenizer.json' },
        tensors: { weights: { source: 'weights:' } },
      }],
    }))
    expect(outside?.packages).toEqual([])
    // No GGUF source at all: entry-point resolution would be a guess.
    expect(parseSpec(multiSpec({ sources: [{ format: 'safetensors', roots: { model: '.' } }] }))?.packages).toEqual([])
  })

  it('excludes non-GGUF formats and packages the manager cannot install whole', () => {
    const onePackage = (pkg: Record<string, unknown>) => parseSpec(spec({ packages: [pkg] }))?.packages
    // Declared non-GGUF format, even with a GGUF among its files.
    expect(onePackage({
      id: 'st', format: 'safetensors', target_directory: 'St',
      files: ['x.gguf', 'model.safetensors'],
    })).toEqual([])
    // GGUF format without any GGUF file.
    expect(onePackage({
      id: 'nog', format: 'gguf', target_directory: 'NoG',
      files: ['config.json', 'tokenizer.json'],
    })).toEqual([])
    // One unsafe declared file excludes the whole package.
    expect(onePackage({
      id: 'esc', format: 'gguf', target_directory: 'Esc',
      files: ['x.gguf', '../evil.txt'],
    })).toEqual([])
    // A file outside the declared strip prefix cannot be installed by the manager.
    expect(onePackage({
      id: 'strip', format: 'gguf', target_directory: 'Strip', strip_prefix: 'Repo',
      files: ['Other/x.gguf'],
    })).toEqual([])
  })

  it('detects a multi-file package as installed only when every declared file is present', () => {
    const root = tempDir()
    const cliDir = join(root, 'release')
    const modelsRoot = join(root, 'models')
    writeSpec(join(cliDir, 'model_specs'), 'multi_asr.json', multiSpec())
    const cliPath = join(cliDir, 'audiocpp_cli.exe')
    const pkgDir = join(modelsRoot, 'Multi-ASR')
    // Nothing on disk: offered for download, not installed.
    let catalog = readCatalog(cliPath, modelsRoot)
    expect(catalog.models).toEqual([])
    expect(catalog.downloads.map(model => model.id)).toEqual(['multi_q8'])
    // Both GGUFs and one companion: still incomplete, still a download.
    mkdirSync(pkgDir, { recursive: true })
    writeFileSync(join(pkgDir, 'multi-lm.gguf'), 'lm-weights')
    writeFileSync(join(pkgDir, 'multi-encoder.gguf'), 'enc')
    writeFileSync(join(pkgDir, 'tokenizer.json'), '{}')
    catalog = readCatalog(cliPath, modelsRoot)
    expect(catalog.models).toEqual([])
    expect(catalog.downloads.map(model => model.id)).toEqual(['multi_q8'])
    // Every declared file present: installed, entry path, summed size.
    writeFileSync(join(pkgDir, 'tokenizer_config.json'), '{cfg}')
    catalog = readCatalog(cliPath, modelsRoot)
    expect(catalog.models.map(model => model.id)).toEqual(['multi_q8'])
    expect(catalog.models[0]?.path).toBe(join(pkgDir, 'multi-lm.gguf'))
    expect(catalog.models[0]?.sizeBytes).toBe('lm-weights'.length + 'enc'.length + '{}'.length + '{cfg}'.length)
    expect(catalog.downloads).toEqual([])
  })

  it('does not call a single-GGUF package installed while a companion file is missing', () => {
    const { root, modelsRoot, specsDir } = catalogFixture()
    rmSync(join(modelsRoot, 'Alpha-ASR-GGUF', 'README.txt'))
    const catalog = readCatalog(join(root, 'release', 'audiocpp_cli.exe'), modelsRoot)
    expect(catalog.specsDir).toBe(specsDir)
    expect(catalog.models).toEqual([])
    // The family falls back to its default package as a download suggestion.
    expect(catalog.downloads.map(model => model.id)).toContain('alpha_q8')
  })

  it('does not offer unsupported-kind packages for download but still lists them when installed', () => {
    const { root, modelsRoot, specsDir } = catalogFixture()
    writeSpec(specsDir, 'gamma_asr.json', spec({
      family: 'gamma_asr',
      package_defaults: { download: { kind: 'unsupported', reason: 'local conversion only' } },
    }))
    const catalog = readCatalog(join(root, 'release', 'audiocpp_cli.exe'), modelsRoot)
    expect(catalog.downloads.some(model => model.family === 'gamma_asr')).toBe(false)
    // Files already on disk still count as installed and stay listed: the
    // fixture's Alpha-ASR-GGUF payload satisfies the gamma packages too.
    expect(catalog.models.some(model => model.family === 'gamma_asr')).toBe(true)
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
      status: 'supported', voices: [], defaultVoice: '', path: `C:/models/${id}.gguf`, targetDirectory: 'pkg', packageFiles: ['model.gguf'], entryDeclaredBySpec: false,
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

  it('parses VAD family specs with the same package rules, apart from ASR', () => {
    const vadSpec = {
      schema_version: 1,
      family: 'pulsevad',
      display_name: 'PulseVAD',
      category: 'audio_tools',
      status: 'supported',
      voices: [], defaultVoice: '',
      tasks: ['vad'],
      languages: ['language_agnostic'],
      packages: [{
        id: 'pulsevad_2_1k_f32', display_name: 'PulseVAD 2.1K GGUF F32', format: 'gguf', precision: 'f32',
        target_directory: 'PulseVAD-GGUF', strip_prefix: 'PulseVAD-GGUF', default: true,
        files: ['PulseVAD-GGUF/pulsevad-2.1k-f32.gguf'],
      }],
    }
    const parsed = parseVadSpec(vadSpec)
    expect(parsed?.family).toBe('pulsevad')
    expect(parsed?.packages.map(pkg => pkg.id)).toEqual(['pulsevad_2_1k_f32'])
    expect(parsed?.packages[0]?.modelRelativePath).toBe('pulsevad-2.1k-f32.gguf')
    expect(parsed?.packages[0]?.entryDeclaredBySpec).toBe(false)
    // An ASR spec is not a VAD spec and the reverse holds too.
    expect(parseVadSpec(spec())).toBeUndefined()
    expect(parseSpec(vadSpec)).toBeUndefined()
    // Non-GGUF VAD packages stay unlisted, as for ASR.
    expect(parseVadSpec({
      ...vadSpec,
      packages: [{ id: 'vad_st', format: 'safetensors', target_directory: 'VadST', files: ['model.safetensors'] }],
    })?.packages).toEqual([])
  })

  it('reports installed VAD packages apart from ASR models and downloads', () => {
    const root = tempDir()
    const cliDir = join(root, 'release')
    const modelsRoot = join(root, 'models')
    const specsDir = join(cliDir, 'model_specs')
    writeSpec(specsDir, 'pulsevad.json', {
      family: 'pulsevad', display_name: 'PulseVAD', category: 'audio_tools', status: 'supported', tasks: ['vad'],
      packages: [
        { id: 'pulsevad_81k_f32', display_name: 'PulseVAD 81K GGUF F32', format: 'gguf', precision: 'f32', target_directory: 'PulseVAD-GGUF', strip_prefix: 'PulseVAD-GGUF', files: ['PulseVAD-GGUF/pulsevad-81k-f32.gguf'] },
        { id: 'pulsevad_2_1k_f32', display_name: 'PulseVAD 2.1K GGUF F32', format: 'gguf', precision: 'f32', target_directory: 'PulseVAD-GGUF', strip_prefix: 'PulseVAD-GGUF', default: true, files: ['PulseVAD-GGUF/pulsevad-2.1k-f32.gguf'] },
      ],
    })
    const cliPath = join(cliDir, 'audiocpp_cli.exe')
    // Nothing installed: the spec default is the one download offered, and
    // the VAD package never leaks into the ASR lists.
    let catalog = readCatalog(cliPath, modelsRoot)
    expect(catalog.vadModels).toEqual([])
    expect(catalog.vadDownloads.map(model => model.id)).toEqual(['pulsevad_2_1k_f32'])
    expect(catalog.models).toEqual([])
    expect(catalog.downloads).toEqual([])
    // Both precisions installed: the smaller student wins the trim choice.
    const vadDir = join(modelsRoot, 'PulseVAD-GGUF')
    mkdirSync(vadDir, { recursive: true })
    writeFileSync(join(vadDir, 'pulsevad-2.1k-f32.gguf'), 'tiny!')
    writeFileSync(join(vadDir, 'pulsevad-81k-f32.gguf'), 'a much larger teacher gguf file')
    catalog = readCatalog(cliPath, modelsRoot)
    expect(catalog.vadModels.map(model => model.id)).toEqual(['pulsevad_2_1k_f32', 'pulsevad_81k_f32'])
    expect(catalog.vadDownloads).toEqual([])
    expect(chooseVadModel(catalog.vadModels)?.id).toBe('pulsevad_2_1k_f32')
    expect(chooseVadModel(catalog.vadModels)?.path).toBe(join(vadDir, 'pulsevad-2.1k-f32.gguf'))
  })

  it('prefers the PulseVAD family over other installed VAD families', () => {
    const make = (id: string, family: string, sizeBytes: number): InstalledModel => ({
      id, family, familyName: family, label: id, precision: 'f32', sizeBytes, languages: [], acceptsLanguage: false,
      status: 'supported', voices: [], defaultVoice: '', path: `C:/models/${id}.gguf`, targetDirectory: 'pkg', packageFiles: ['model.gguf'], entryDeclaredBySpec: false,
    })
    expect(chooseVadModel([
      make('gigaam_vad_f32', 'gigaam_vad', 10),
      make('firered_vad_f32', 'firered_vad', 20),
      make('pulsevad_81k_f32', 'pulsevad', 30),
    ])?.id).toBe('pulsevad_81k_f32')
    expect(chooseVadModel([])).toBeUndefined()
  })
})

describe('reading voice (TTS) catalog', () => {
  function ttsSpec(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      schema_version: 1,
      family: 'kokoro_tts',
      display_name: 'Kokoro 82M',
      category: 'tts',
      status: 'community',
      tasks: ['tts'],
      languages: ['en-us', 'fr-fr'],
      options: { request: [
        { name: 'voice_id', type: 'enum', values: ['af_heart', 'ff_siwis'], default: 'af_heart' },
        { name: 'language', type: 'string' },
      ] },
      packages: [
        {
          id: 'kokoro_82m_q8_0', display_name: 'Kokoro 82M Q8_0 GGUF', format: 'gguf', precision: 'q8_0',
          target_directory: 'Kokoro-82M-GGUF', strip_prefix: 'Kokoro-82M-GGUF', default: true,
          files: ['Kokoro-82M-GGUF/kokoro-82m-q8_0.gguf'],
        },
        {
          id: 'kokoro_multi', display_name: 'Kokoro Multi GGUF', format: 'gguf', precision: 'q8_0',
          target_directory: 'Kokoro-Multi-GGUF',
          files: ['kokoro-a.gguf', 'kokoro-b.gguf'],
        },
        {
          id: 'kokoro_safetensors', display_name: 'Kokoro Safetensors', format: 'safetensors', precision: 'native',
          target_directory: 'kokoro-safetensors',
          files: ['model.safetensors'],
        },
      ],
      ...overrides,
    }
  }

  it('admits only single-GGUF packages of a mono-task tts family and reads its voices', () => {
    const parsed = parseTtsSpec(ttsSpec())
    expect(parsed?.family).toBe('kokoro_tts')
    // The multi-GGUF and safetensors packages stay unlisted for reading.
    expect(parsed?.packages.map(pkg => pkg.id)).toEqual(['kokoro_82m_q8_0'])
    expect(parsed?.voices).toEqual(['af_heart', 'ff_siwis'])
    expect(parsed?.defaultVoice).toBe('af_heart')
    expect(parsed?.languages).toEqual(['en-us', 'fr-fr'])
  })

  it('keeps cloning and reference-voice families out of the reading catalog', () => {
    // Multi-task families: `tts` may mean "clone this reference" upstream.
    expect(parseTtsSpec(ttsSpec({ tasks: ['tts', 'clon'] }))).toBeUndefined()
    expect(parseTtsSpec(ttsSpec({ tasks: ['tts', 'vdes'] }))).toBeUndefined()
    // A required reference voice means the text alone is not enough.
    expect(parseTtsSpec(ttsSpec({
      options: { request: [{ name: 'voice_ref', type: 'path', required: true }] },
    }))).toBeUndefined()
    // An optional voice_ref on a mono-task tts family still reads from text.
    expect(parseTtsSpec(ttsSpec({
      options: { request: [{ name: 'voice_ref', type: 'path', required: false }] },
    }))?.family).toBe('kokoro_tts')
    // Multi-speaker families read from speaker-labeled text plus reference
    // WAVs per speaker, even with no required request option declared.
    expect(parseTtsSpec(ttsSpec({
      capabilities: { tts: ['multi_speaker', 'long_form'] },
    }))).toBeUndefined()
    // ASR/VAD specs are not reading specs, and the reverse holds.
    expect(parseTtsSpec(spec())).toBeUndefined()
    expect(parseSpec(ttsSpec())).toBeUndefined()
  })

  it('falls back to ui voices when the spec declares no voice_id option', () => {
    const parsed = parseTtsSpec(ttsSpec({
      family: 'supertonic', display_name: 'Supertonic 3',
      options: { request: [{ name: 'seed', type: 'int' }] },
      ui: { builtin_voices: ['M1', 'F1'], default_voice: 'F1' },
    }))
    expect(parsed?.voices).toEqual(['M1', 'F1'])
    expect(parsed?.defaultVoice).toBe('F1')
  })

  it('prefers the curated ui voice list over a larger voice_id enum', () => {
    // KittenTTS declares hundreds of enum variants the binary rejects as
    // unknown voice ids; its ui list is the subset the binary accepts.
    const parsed = parseTtsSpec(ttsSpec({
      ui: { builtin_voices: ['Bella', 'Leo'], default_voice: 'Leo' },
    }))
    expect(parsed?.voices).toEqual(['Bella', 'Leo'])
    expect(parsed?.defaultVoice).toBe('Leo')
  })

  it('reports installed reading voices apart from ASR and offers missing families for download', () => {
    const root = tempDir()
    const cliDir = join(root, 'release')
    const modelsRoot = join(root, 'models')
    const specsDir = join(cliDir, 'model_specs')
    writeSpec(specsDir, 'kokoro_tts.json', ttsSpec())
    writeSpec(specsDir, 'piper_tts.json', {
      family: 'piper_tts', display_name: 'Piper TTS', category: 'tts', status: 'community', tasks: ['tts'],
      languages: ['en'],
      packages: [{
        id: 'piper_lessac_medium_orig', display_name: 'Piper Lessac Medium GGUF', format: 'gguf', precision: 'orig', default: true,
        target_directory: 'Piper-TTS-GGUF', strip_prefix: 'Piper-TTS-GGUF',
        files: ['Piper-TTS-GGUF/piper-en-us-lessac-medium-orig.gguf'],
      }],
    })
    const cliPath = join(cliDir, 'audiocpp_cli.exe')
    expect(readTtsSpecs(specsDir).map(family => family.family)).toEqual(['kokoro_tts', 'piper_tts'])
    let catalog = readCatalog(cliPath, modelsRoot)
    expect(catalog.ttsModels).toEqual([])
    expect(catalog.ttsDownloads.map(model => model.id)).toEqual(['kokoro_82m_q8_0', 'piper_lessac_medium_orig'])
    expect(catalog.ttsDownloads[0]?.voices).toEqual(['af_heart', 'ff_siwis'])
    expect(catalog.ttsDownloads[1]?.voices).toEqual([])
    // Nothing leaks into the ASR lists.
    expect(catalog.models).toEqual([])
    expect(catalog.downloads).toEqual([])
    mkdirSync(join(modelsRoot, 'Kokoro-82M-GGUF'), { recursive: true })
    writeFileSync(join(modelsRoot, 'Kokoro-82M-GGUF', 'kokoro-82m-q8_0.gguf'), 'kokoro weights')
    catalog = readCatalog(cliPath, modelsRoot)
    expect(catalog.ttsModels.map(model => model.id)).toEqual(['kokoro_82m_q8_0'])
    expect(catalog.ttsModels[0]?.path).toBe(join(modelsRoot, 'Kokoro-82M-GGUF', 'kokoro-82m-q8_0.gguf'))
    expect(catalog.ttsDownloads.map(model => model.id)).toEqual(['piper_lessac_medium_orig'])
    expect(chooseAutomaticTtsModel(catalog.ttsModels)?.id).toBe('kokoro_82m_q8_0')
  })

  it('prefers the Kokoro family over a smaller Piper package for automatic reading', () => {
    const make = (id: string, family: string, sizeBytes: number): InstalledModel => ({
      id, family, familyName: family, label: id, precision: 'q8_0', sizeBytes, languages: ['en'], acceptsLanguage: true,
      voices: [], defaultVoice: '',
      status: 'community', path: `C:/models/${id}.gguf`, targetDirectory: 'pkg', packageFiles: ['model.gguf'], entryDeclaredBySpec: false,
    })
    expect(chooseAutomaticTtsModel([
      make('piper_tiny', 'piper_tts', 10),
      make('kokoro_big', 'kokoro_tts', 900),
    ])?.id).toBe('kokoro_big')
    expect(chooseAutomaticTtsModel([])).toBeUndefined()
  })

  it('validates the reading settings fields', () => {
    expect(readSettings({}).ttsModel).toBe('')
    expect(readSettings({}).ttsVoice).toBe('')
    expect(readSettings({}).ttsLanguage).toBe('auto')
    expect(readSettings({ ttsModel: ' kokoro_82m_q8_0 ', ttsVoice: ' af_heart ', ttsLanguage: ' fr-fr ' })).toMatchObject({
      ttsModel: 'kokoro_82m_q8_0', ttsVoice: 'af_heart', ttsLanguage: 'fr-fr',
    })
    expect(readSettings({ ttsLanguage: '  ' }).ttsLanguage).toBe('auto')
    expect(parseSettingsPatch({ ttsModel: 'kokoro_82m_q8_0', ttsVoice: 'ff_siwis', ttsLanguage: 'fr-fr' }))
      .toEqual({ ok: true, patch: { ttsModel: 'kokoro_82m_q8_0', ttsVoice: 'ff_siwis', ttsLanguage: 'fr-fr' } })
    expect(parseSettingsPatch({ ttsModel: 'Kokoro Q8' }).ok).toBe(false)
    expect(parseSettingsPatch({ ttsLanguage: 'fr;cmd' }).ok).toBe(false)
    expect(parseSettingsPatch({ ttsVoice: 'x'.repeat(129) }).ok).toBe(false)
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
