import { createServer } from 'node:http'
import type { ChildProcess } from 'node:child_process'
import type { AddressInfo } from 'node:net'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VoiceCliError } from '../src/host/errors.ts'
import {
  captureCommand,
  parseDevices,
  parseVadSegments,
  parseVersionOutput,
  resolveBackend,
  synthesisTimeoutMs,
  transcriptionTimeoutMs,
  vadDetectionTimeoutMs,
  type CliProbe,
  type SynthesizeRequest,
  type TranscribeRequest,
  type VadDetectionRequest,
} from '../src/host/cli.ts'
import { candidateCliPaths, detectCli, probeCliVersion, type DetectedCli } from '../src/host/detect-cli.ts'
import { listPickerDirectory } from '../src/host/files.ts'
import { pickNativeProgramFile } from '../src/host/native-file-picker.ts'
import { VoiceCliService } from '../src/host/service.ts'
import { makeVoiceCliRoutes } from '../src/host/routes.ts'
import { serverExecutableName, type AudioServerDeps } from '../src/host/server.ts'
import { MAX_TTS_TEXT_CHARS, MAX_UPLOAD_BYTES, PLUGIN_VERSION, type VoiceCliSettings, type VoiceCliStatus } from '../src/protocol.ts'
import { encodeWav } from '../src/client/recorder.ts'

const cleanup: string[] = []
afterEach(() => {
  vi.restoreAllMocks()
  for (const dir of cleanup.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'voice-cli-service-'))
  cleanup.push(dir)
  return dir
}

const readyProbe: CliProbe = {
  state: 'ready',
  version: '0.9.7',
  backends: ['cpu', 'cuda'],
  devices: [
    { backend: 'cuda', index: 0, name: 'CUDA0', description: 'NVIDIA GeForce RTX 4090' },
    { backend: 'cpu', index: 0, name: 'CPU', description: 'AMD Ryzen 9 7950X' },
  ],
}

function makeFixture(options: { withDownload?: boolean; betaSizeBytes?: number } = {}): { root: string; cliPath: string; modelsRoot: string; specsDir: string } {
  const root = tempDir()
  const cliPath = join(root, 'release', 'audiocpp_cli.exe')
  const modelsRoot = join(root, 'store', 'models')
  const specsDir = join(root, 'release', 'model_specs')
  mkdirSync(specsDir, { recursive: true })
  mkdirSync(join(root, 'release'), { recursive: true })
  const write = (name: string, value: unknown): void => writeFileSync(join(specsDir, name), JSON.stringify(value), 'utf8')
  write('qwen3_asr.json', {
    family: 'qwen3_asr', display_name: 'Qwen3-ASR', category: 'asr', status: 'supported', tasks: ['asr'],
    languages: ['zh', 'en', 'fr'], options: { request: [{ name: 'language', type: 'string' }] },
    packages: [{
      id: 'qwen3_asr_0_6b_q8_0', display_name: 'Qwen3-ASR 0.6B Q8_0 GGUF', precision: 'q8_0', format: 'gguf',
      target_directory: 'Qwen3-ASR-0.6B-GGUF', strip_prefix: 'Qwen3-ASR-0.6B-GGUF',
      files: ['Qwen3-ASR-0.6B-GGUF/qwen3-asr-0.6b-q8_0.gguf'],
    }],
  })
  write('nolanguage_asr.json', {
    family: 'nolanguage_asr', display_name: 'Auto Detect ASR', category: 'asr', status: 'supported', tasks: ['asr'],
    languages: ['en', 'fr', 'de'], options: { request: [{ name: 'keep_language_tags', type: 'bool' }] },
    packages: [{
      id: 'nolanguage_q8', display_name: 'Auto Detect ASR Q8', precision: 'q8_0', format: 'gguf',
      target_directory: 'Auto-ASR-GGUF', strip_prefix: 'Auto-ASR-GGUF',
      files: ['Auto-ASR-GGUF/auto-q8.gguf'],
    }],
  })
  write('pulsevad.json', {
    family: 'pulsevad', display_name: 'PulseVAD', category: 'audio_tools', status: 'supported', tasks: ['vad'],
    languages: ['language_agnostic'],
    packages: [{
      id: 'pulsevad_2_1k_f32', display_name: 'PulseVAD 2.1K GGUF F32', precision: 'f32', format: 'gguf',
      target_directory: 'PulseVAD-GGUF', strip_prefix: 'PulseVAD-GGUF', default: true,
      files: ['PulseVAD-GGUF/pulsevad-2.1k-f32.gguf'],
    }],
  })
  write('kokoro_tts.json', {
    family: 'kokoro_tts', display_name: 'Kokoro 82M', category: 'tts', status: 'community', tasks: ['tts'],
    languages: ['en-us', 'fr-fr'],
    options: { request: [
      { name: 'voice_id', type: 'enum', values: ['af_heart', 'ff_siwis'], default: 'af_heart' },
      { name: 'language', type: 'string' },
    ] },
    packages: [{
      id: 'kokoro_82m_q8_0', display_name: 'Kokoro 82M Q8_0 GGUF', precision: 'q8_0', format: 'gguf', default: true,
      target_directory: 'Kokoro-82M-GGUF', strip_prefix: 'Kokoro-82M-GGUF',
      files: ['Kokoro-82M-GGUF/kokoro-82m-q8_0.gguf'],
    }],
  })
  write('piper_tts.json', {
    family: 'piper_tts', display_name: 'Piper TTS', category: 'tts', status: 'community', tasks: ['tts'],
    languages: ['en'],
    packages: [{
      id: 'piper_lessac_medium_orig', display_name: 'Piper Lessac Medium GGUF', precision: 'orig', format: 'gguf', default: true,
      target_directory: 'Piper-TTS-GGUF', strip_prefix: 'Piper-TTS-GGUF',
      files: ['Piper-TTS-GGUF/piper-en-us-lessac-medium-orig.gguf'],
    }],
  })
  // A cloning family must never be offered as a reading voice.
  write('clone_tts.json', {
    family: 'clone_tts', display_name: 'Clone TTS', category: 'tts', status: 'community', tasks: ['tts', 'clon'],
    languages: ['en'],
    packages: [{
      id: 'clone_q8', display_name: 'Clone Q8 GGUF', precision: 'q8_0', format: 'gguf', default: true,
      target_directory: 'Clone-TTS-GGUF', files: ['clone-q8.gguf'],
    }],
  })
  mkdirSync(join(modelsRoot, 'Kokoro-82M-GGUF'), { recursive: true })
  writeFileSync(join(modelsRoot, 'Kokoro-82M-GGUF', 'kokoro-82m-q8_0.gguf'), 'kokoro weights')
  mkdirSync(join(modelsRoot, 'PulseVAD-GGUF'), { recursive: true })
  writeFileSync(join(modelsRoot, 'PulseVAD-GGUF', 'pulsevad-2.1k-f32.gguf'), 'vad weights')
  mkdirSync(join(modelsRoot, 'Qwen3-ASR-0.6B-GGUF'), { recursive: true })
  writeFileSync(join(modelsRoot, 'Qwen3-ASR-0.6B-GGUF', 'qwen3-asr-0.6b-q8_0.gguf'), 'qwen weights')
  mkdirSync(join(modelsRoot, 'Auto-ASR-GGUF'), { recursive: true })
  writeFileSync(join(modelsRoot, 'Auto-ASR-GGUF', 'auto-q8.gguf'), 'auto weights')
  if (options.withDownload !== false) {
    write('beta_asr.json', {
      family: 'beta_asr', display_name: 'Beta ASR', category: 'asr', status: 'community', tasks: ['asr'],
      languages: ['en', 'fr'], options: { request: [] },
      packages: [{
        id: 'beta_q8', display_name: 'Beta ASR Q8', precision: 'q8_0', format: 'gguf',
        ...(options.betaSizeBytes === undefined ? {} : { size_bytes: options.betaSizeBytes }),
        target_directory: 'beta-asr-q8', strip_prefix: 'Beta-ASR-GGUF',
        files: ['Beta-ASR-GGUF/beta-q8.gguf'], default: true,
      }],
    })
  }
  return { root, cliPath, modelsRoot, specsDir }
}

function baseSettings(fixture: ReturnType<typeof makeFixture>): VoiceCliSettings {
  return {
    cliPath: fixture.cliPath,
    modelsRoot: fixture.modelsRoot,
    model: '',
    backend: 'auto',
    language: 'fr',
    pythonPath: 'python',
    modelManagerPath: '',
    maxDurationSeconds: '120',
    persistentServer: 'off',
    idleUnloadMs: '0',
    dictationMode: 'toggle',
    silenceStopSeconds: '0',
  ttsModel: '', ttsVoice: '', ttsLanguage: 'auto', autoReadAfterInsert: 'off', autoReadAssistantReplies: 'off', readAloudScope: 'both',
  }
}

const wav = (): Uint8Array<ArrayBuffer> => encodeWav(new Float32Array(1600).fill(0.1))

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void } {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function waitFor(predicate: () => boolean, timeoutMs = 3000): Promise<void> {
  const started = Date.now()
  return new Promise((resolve, reject) => {
    const check = (): void => {
      if (predicate()) return resolve()
      if (Date.now() - started > timeoutMs) return reject(new Error('condition timed out'))
      setTimeout(check, 20)
    }
    check()
  })
}

describe('audio.cpp CLI helpers', () => {
  it('parses version, backend list, and device JSON with trims', () => {
    expect(parseVersionOutput('audio.cpp 0.9.7\ngit: abc\nbackends: cpu,cuda\n')).toEqual({ version: '0.9.7', backends: ['cpu', 'cuda'] })
    const devices = parseDevices('noise\n{"devices":[{"backend":"CUDA","index":0,"name":"CUDA0","description":" GeForce RTX 4090  "}]}')
    expect(devices).toEqual([{ backend: 'cuda', index: 0, name: 'CUDA0', description: 'GeForce RTX 4090' }])
    expect(parseDevices('not json')).toEqual([])
  })

  it('resolves automatic and explicit backends', () => {
    expect(resolveBackend(readyProbe, 'auto')).toEqual({ ok: true, args: ['--backend', 'cuda', '--device', '0'], backendId: 'cuda' })
    expect(resolveBackend(readyProbe, 'cpu')).toEqual({ ok: true, args: ['--backend', 'cpu', '--device', '0'], backendId: 'cpu' })
    expect(resolveBackend(readyProbe, 'metal')).toEqual({ ok: false, code: 'backend-unavailable' })
    const noDevices: CliProbe = { state: 'ready', version: '1', backends: ['cpu'], devices: [] }
    expect(resolveBackend(noDevices, 'auto')).toEqual({ ok: true, args: ['--backend', 'cpu'], backendId: 'cpu' })
    expect(resolveBackend(noDevices, 'cuda')).toEqual({ ok: false, code: 'backend-unavailable' })
  })

  it('captures bounded command output', async () => {
    const result = await captureCommand(process.execPath, ['-e', 'console.log("hello"); console.error("warn"); process.exit(3)'], { timeoutMs: 5000 })
    expect(result.code).toBe(3)
    expect(result.timedOut).toBe(false)
    expect(result.stdout.trim()).toBe('hello')
    expect(result.stderr.trim()).toBe('warn')
  })
})

describe('audio.cpp CLI detection', () => {
  it('lists PATH candidates first, then the common POSIX folders, without duplicates', () => {
    expect(candidateCliPaths({
      platform: 'darwin',
      env: { PATH: '/opt/homebrew/bin:/usr/bin::relative/bin' },
      homeDir: '/Users/tester',
    })).toEqual([
      '/opt/homebrew/bin/audiocpp_cli',
      '/usr/bin/audiocpp_cli',
      '/usr/local/bin/audiocpp_cli',
      '/home/linuxbrew/.linuxbrew/bin/audiocpp_cli',
      '/Users/tester/.local/bin/audiocpp_cli',
    ])
  })

  it('uses the .exe name and quoted Windows PATH entries on Windows', () => {
    expect(candidateCliPaths({
      platform: 'win32',
      env: { PATH: 'C:\\tools\\audio; "D:\\Program Files\\audio" ;;relative' },
      homeDir: 'C:\\Users\\tester',
    })).toEqual([
      'C:\\tools\\audio\\audiocpp_cli.exe',
      'D:\\Program Files\\audio\\audiocpp_cli.exe',
    ])
  })

  it('returns the first existing candidate that passes the version check', async () => {
    const probed: string[] = []
    const found = await detectCli({
      platform: 'linux',
      env: { PATH: '/a:/b:/c' },
      homeDir: '/home/tester',
      isExecutableFile: path => path !== '/a/audiocpp_cli',
      probeVersion: async (path) => {
        probed.push(path)
        return path === '/b/audiocpp_cli' ? '1.2.3' : undefined
      },
    })
    expect(found).toEqual({ path: '/b/audiocpp_cli', version: '1.2.3' })
    // The non-executable candidate is never run, and later ones are not probed.
    expect(probed).toEqual(['/b/audiocpp_cli'])
  })

  it('returns nothing when no candidate passes the version check', async () => {
    const found = await detectCli({
      platform: 'linux',
      env: { PATH: '/a:/b' },
      homeDir: '/home/tester',
      isExecutableFile: () => true,
      probeVersion: async () => undefined,
    })
    expect(found).toBeUndefined()
  })

  it.skipIf(process.platform === 'win32')('verifies a real executable through --version without a shell', async () => {
    const root = tempDir()
    const good = join(root, 'audiocpp_cli')
    writeFileSync(good, '#!/bin/sh\necho "audio.cpp 3.2.1"\necho "backends: cpu"\n', 'utf8')
    chmodSync(good, 0o755)
    expect(await probeCliVersion(good)).toBe('3.2.1')
    const bad = join(root, 'audiocpp_cli_bad')
    writeFileSync(bad, '#!/bin/sh\necho "not audio.cpp"\nexit 1\n', 'utf8')
    chmodSync(bad, 0o755)
    expect(await probeCliVersion(bad)).toBeUndefined()
  })
})

describe('VoiceCliService status and transcription', () => {
  function setup(overrides: { settings?: Partial<VoiceCliSettings>; probe?: CliProbe; transcribe?: (request: TranscribeRequest) => Promise<string>; detect?: () => Promise<DetectedCli | undefined>; serverDeps?: AudioServerDeps; detectSpeech?: (request: VadDetectionRequest) => Promise<Array<{ startSample: number; endSample: number }>> } = {}) {
    const fixture = makeFixture()
    const settings = { ...baseSettings(fixture), ...overrides.settings }
    const calls: TranscribeRequest[] = []
    const spy = vi.fn(async (request: TranscribeRequest) => {
      calls.push(request)
      if (overrides.transcribe !== undefined) return await overrides.transcribe(request)
      return 'Bonjour le monde'
    })
    const service = new VoiceCliService({
      getSettings: () => settings,
      isEditable: () => true,
      probeCli: async () => overrides.probe ?? readyProbe,
      detectCli: overrides.detect,
      probeManager: async () => ({ state: 'unavailable', reason: 'manager-missing' }),
      transcribe: spy,
      ...(overrides.detectSpeech === undefined ? {} : { detectSpeech: overrides.detectSpeech }),
      audioServerDeps: overrides.serverDeps,
    })
    return { fixture, settings, calls, spy, service }
  }

  it('builds a ready status with the automatic model, languages, and active backend', async () => {
    const { fixture, service } = setup()
    const status = await service.status(true)
    expect(status.ready).toBe(true)
    expect(status.setupIssue).toBe('none')
    expect(status.cli).toEqual({ state: 'ready', version: '0.9.7', backends: ['cpu', 'cuda'] })
    expect(status.autoModel).toBe(true)
    expect(status.modelId).toBe('qwen3_asr_0_6b_q8_0')
    expect(status.models.map(model => model.id)).toEqual(['nolanguage_q8', 'qwen3_asr_0_6b_q8_0'])
    expect(status.models.find(model => model.id === 'qwen3_asr_0_6b_q8_0')?.acceptsLanguage).toBe(true)
    expect(status.models.find(model => model.id === 'nolanguage_q8')?.acceptsLanguage).toBe(false)
    expect(status.languages).toEqual(['zh', 'en', 'fr'])
    expect(status.activeBackend).toEqual({ id: 'cuda', label: 'CUDA', deviceName: 'CUDA0 (NVIDIA GeForce RTX 4090)' })
    expect(status.backends.map(backend => backend.id)).toEqual(['cuda', 'cpu'])
    expect(status.downloads.map(model => model.id)).toEqual(['beta_q8'])
    expect(status.editable).toBe(true)
    expect(status.manager).toEqual({
      state: 'unavailable',
      reason: 'manager-missing',
      kind: 'python',
      path: resolve(join(fixture.root, 'release', 'tools', 'model_manager_v2.py')),
    })
    expect(status.maxDurationSeconds).toBe(120)
    service.dispose()
  })

  it('reports the configured recording length in status', async () => {
    const { service } = setup({ settings: { maxDurationSeconds: '600' } })
    expect((await service.status(true)).maxDurationSeconds).toBe(600)
    service.dispose()
  })

  it('reports the silence stop and the installed speech-detection model in status', async () => {
    const on = setup({ settings: { silenceStopSeconds: '2' } })
    const onStatus = await on.service.status(true)
    expect(onStatus.silenceStopSeconds).toBe(2)
    expect(onStatus.vadModelId).toBe('pulsevad_2_1k_f32')
    expect(onStatus.vadDownloads).toEqual([])
    on.service.dispose()
    const off = setup()
    const offStatus = await off.service.status(true)
    expect(offStatus.silenceStopSeconds).toBe(0)
    expect(offStatus.vadModelId).toBe('pulsevad_2_1k_f32')
    off.service.dispose()
  })

  it('trims silence before transcription only when the silence stop is on', async () => {
    const detectSpeech = vi.fn(async (_request: VadDetectionRequest) => [{ startSample: 1600, endSample: 4800 }])
    const { service, calls } = setup({ settings: { silenceStopSeconds: '2' }, detectSpeech })
    const audio = encodeWav(new Float32Array(16000).fill(0.1))
    expect(await service.transcribe(audio)).toBe('Bonjour le monde')
    expect(detectSpeech).toHaveBeenCalledTimes(1)
    const vadRequest = detectSpeech.mock.calls[0]![0]
    expect(vadRequest.family).toBe('pulsevad')
    expect(vadRequest.modelPath.endsWith(join('PulseVAD-GGUF', 'pulsevad-2.1k-f32.gguf'))).toBe(true)
    expect(vadRequest.audio).toBe(audio)
    // 250 ms of padding on each side: samples [0, 8800) of the 1 s clip.
    expect(calls[0]?.audio.byteLength).toBe(44 + 8800 * 2)
    service.dispose()

    const offDetect = vi.fn(async (_request: VadDetectionRequest) => [{ startSample: 1600, endSample: 4800 }])
    const off = setup({ detectSpeech: offDetect })
    expect(await off.service.transcribe(audio)).toBe('Bonjour le monde')
    expect(offDetect).not.toHaveBeenCalled()
    expect(off.calls[0]?.audio).toBe(audio)
    off.service.dispose()
  })

  it('transcribes untrimmed when detection fails or hears nothing', async () => {
    const audio = encodeWav(new Float32Array(16000).fill(0.1))
    const failing = setup({
      settings: { silenceStopSeconds: '3' },
      detectSpeech: async () => { throw new Error('detector exploded') },
    })
    expect(await failing.service.transcribe(audio)).toBe('Bonjour le monde')
    expect(failing.calls[0]?.audio).toBe(audio)
    failing.service.dispose()

    const deaf = setup({
      settings: { silenceStopSeconds: '3' },
      detectSpeech: async () => [],
    })
    expect(await deaf.service.transcribe(audio)).toBe('Bonjour le monde')
    expect(deaf.calls[0]?.audio).toBe(audio)
    deaf.service.dispose()
  })

  it('parses VAD segment lists and bounds the detection budget', () => {
    expect(parseVadSegments('[{"start_sample":4800,"end_sample":44800,"confidence":0}]'))
      .toEqual([{ startSample: 4800, endSample: 44800 }])
    expect(parseVadSegments('{"segments":[{"start_sample":10,"end_sample":20},{"start_sample":5,"end_sample":8},{"bad":1},{"start_sample":9,"end_sample":9}]}'))
      .toEqual([{ startSample: 5, endSample: 8 }, { startSample: 10, endSample: 20 }])
    expect(parseVadSegments('not json')).toEqual([])
    expect(parseVadSegments('[]')).toEqual([])
    expect(vadDetectionTimeoutMs(0)).toBe(15_000)
    expect(vadDetectionTimeoutMs(120)).toBe(30_000)
    expect(vadDetectionTimeoutMs(600)).toBe(60_000)
  })

  it('reports missing setup pieces with a stable setup issue', async () => {
    const missingCli = setup({ settings: { cliPath: '' }, probe: { state: 'not-configured' } })
    let status = await missingCli.service.status(true)
    expect(status.ready).toBe(false)
    expect(status.setupIssue).toBe('cli')
    expect(status.cli.state).toBe('not-configured')

    const explicitMissing = setup({ settings: { model: 'not_installed_q8' } })
    status = await explicitMissing.service.status(true)
    expect(status.ready).toBe(false)
    expect(status.setupIssue).toBe('model')
    expect(status.modelId).toBe('')
    expect(status.autoModel).toBe(false)

    const badBackend = setup({ settings: { backend: 'metal' } })
    status = await badBackend.service.status(true)
    expect(status.ready).toBe(false)
    expect(status.setupIssue).toBe('backend')
    expect(status.activeBackend).toBeNull()
  })

  it('offers a detected program only while the saved path is empty', async () => {
    const found = setup({
      settings: { cliPath: '' },
      probe: { state: 'not-configured' },
      detect: async () => ({ path: 'E:/found/audiocpp_cli.exe', version: '0.9.9' }),
    })
    const status = await found.service.status(true)
    expect(status.detectedCli).toEqual({ path: 'E:/found/audiocpp_cli.exe', version: '0.9.9' })
    // A suggestion is not a saved setting: setup stays incomplete until saving.
    expect(status.cli.state).toBe('not-configured')
    expect(status.ready).toBe(false)
    found.service.dispose()
  })

  it('does not search when a program path is already configured', async () => {
    const detect = vi.fn(async (): Promise<DetectedCli | undefined> => ({ path: 'E:/found/audiocpp_cli.exe', version: '0.9.9' }))
    const configured = setup({ detect })
    const status = await configured.service.status(true)
    expect(detect).not.toHaveBeenCalled()
    expect(status.detectedCli).toBeUndefined()
    configured.service.dispose()
  })

  it('caches detection, including not-found, until a forced search', async () => {
    let calls = 0
    const searching = setup({
      settings: { cliPath: '' },
      probe: { state: 'not-configured' },
      detect: async () => { calls += 1; return undefined },
    })
    expect((await searching.service.status(false)).detectedCli).toBeUndefined()
    expect((await searching.service.status(false)).detectedCli).toBeUndefined()
    expect(calls).toBe(1)
    expect(await searching.service.detectCli(true)).toBeUndefined()
    expect(calls).toBe(2)
    searching.service.dispose()
  })

  it('sends the configured language only to models that accept it', async () => {
    const { service, calls } = setup()
    expect(await service.transcribe(wav())).toBe('Bonjour le monde')
    expect(calls[0]).toMatchObject({
      family: 'qwen3_asr',
      language: 'fr',
      backendArgs: ['--backend', 'cuda', '--device', '0'],
    })
    expect(calls[0]?.audio).toBeInstanceOf(Uint8Array)

    const noLanguage = setup({ settings: { model: 'nolanguage_q8' } })
    await noLanguage.service.transcribe(wav())
    expect(noLanguage.calls[0]).toMatchObject({ family: 'nolanguage_asr', language: '' })
    noLanguage.service.dispose()
    service.dispose()
  })

  it('passes the catalog folder only to models whose spec declares the entry file', async () => {
    // A standard single-GGUF model embeds its spec: no override is passed.
    const standard = setup()
    await standard.service.transcribe(wav())
    expect(standard.calls[0]?.modelSpecDir).toBeUndefined()
    standard.service.dispose()

    // A multi-GGUF package laid out by explicit spec sources needs it.
    const multi = setup({ settings: { model: 'multi_q8' } })
    writeFileSync(join(multi.fixture.specsDir, 'multi_asr.json'), JSON.stringify({
      family: 'multi_asr', display_name: 'Multi ASR', category: 'asr', status: 'supported', tasks: ['asr'],
      languages: ['en', 'fr'],
      packages: [{
        id: 'multi_q8', display_name: 'Multi ASR Q8', format: 'gguf', precision: 'q8_0',
        target_directory: 'Multi-ASR',
        files: ['multi-encoder.gguf', 'multi-lm.gguf', 'tokenizer.json'],
      }],
      sources: [{
        format: 'gguf',
        roots: { model: '.' },
        files: { tokenizer_json: 'model:tokenizer.json' },
        tensors: { encoder_weights: 'model:multi-encoder.gguf', lm_weights: 'model:multi-lm.gguf' },
      }],
    }), 'utf8')
    mkdirSync(join(multi.fixture.modelsRoot, 'Multi-ASR'), { recursive: true })
    writeFileSync(join(multi.fixture.modelsRoot, 'Multi-ASR', 'multi-encoder.gguf'), 'enc')
    writeFileSync(join(multi.fixture.modelsRoot, 'Multi-ASR', 'multi-lm.gguf'), 'lm')
    writeFileSync(join(multi.fixture.modelsRoot, 'Multi-ASR', 'tokenizer.json'), '{}')
    await multi.service.transcribe(wav())
    expect(multi.calls[0]?.modelPath).toBe(join(multi.fixture.modelsRoot, 'Multi-ASR', 'multi-lm.gguf'))
    expect(multi.calls[0]?.modelSpecDir).toBe(multi.fixture.specsDir)
    multi.service.dispose()
  })

  it('rejects invalid audio and concurrent dictations', async () => {
    const { service } = setup()
    await expect(service.transcribe(new Uint8Array([1, 2, 3]))).rejects.toMatchObject({ code: 'invalid-audio' })

    const gate = deferred<string>()
    const slow = setup({ transcribe: () => gate.promise })
    const first = slow.service.transcribe(wav())
    await expect(slow.service.transcribe(wav())).rejects.toMatchObject({ code: 'busy' })
    gate.resolve('terminé')
    await expect(first).resolves.toBe('terminé')
    await expect(slow.service.transcribe(wav())).resolves.toBe('terminé')
    slow.service.dispose()
    service.dispose()
  })

  it('enforces the configured recording length and scales the transcription timeout with the audio', async () => {
    expect(transcriptionTimeoutMs(1)).toBe(120000)
    expect(transcriptionTimeoutMs(120)).toBe(480000)
    expect(transcriptionTimeoutMs(600)).toBe(2400000)
    const fiveMinutes = encodeWav(new Float32Array(16000 * 300).fill(0.1))

    const atFive = setup({ settings: { maxDurationSeconds: '300' } })
    expect(await atFive.service.transcribe(fiveMinutes)).toBe('Bonjour le monde')
    expect(atFive.calls[0]?.timeoutMs).toBe(transcriptionTimeoutMs(300))
    atFive.service.dispose()

    const atTwo = setup()
    await expect(atTwo.service.transcribe(fiveMinutes)).rejects.toMatchObject({ code: 'audio-too-long' })
    expect(atTwo.calls).toHaveLength(0)
    atTwo.service.dispose()
  })

  it('maps unexpected transcription failures and cleans up on dispose', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const failing = setup({ transcribe: async () => { throw new Error('model exploded') } })
    await expect(failing.service.transcribe(wav())).rejects.toMatchObject({ code: 'cli-failed' })
    expect(warn).toHaveBeenCalled()
    failing.service.dispose()
    await expect(failing.service.transcribe(wav())).rejects.toMatchObject({ code: 'cancelled' })
  })
})

describe('VoiceCliService persistent server mode', () => {
  function makeService(fx: ReturnType<typeof makeFixture>, deps: AudioServerDeps, settingsOverrides: Partial<VoiceCliSettings> = {}): {
    service: VoiceCliService
    spy: ReturnType<typeof vi.fn<(request: TranscribeRequest) => Promise<string>>>
    calls: TranscribeRequest[]
  } {
    const settings: VoiceCliSettings = { ...baseSettings(fx), persistentServer: 'on', ...settingsOverrides }
    const calls: TranscribeRequest[] = []
    const spy = vi.fn(async (request: TranscribeRequest) => {
      calls.push(request)
      return 'Bonjour le monde'
    })
    const service = new VoiceCliService({
      getSettings: () => settings,
      isEditable: () => true,
      probeCli: async () => readyProbe,
      probeManager: async () => ({ state: 'unavailable', reason: 'manager-missing' }),
      transcribe: spy,
      audioServerDeps: deps,
    })
    return { service, spy, calls }
  }

  class FakeServerChild {
    exitCode: number | null = null
    signalCode: NodeJS.Signals | null = null
    stdout = null
    stderr = null
    readonly killSignals: string[] = []
    private readonly listeners = new Map<string, Array<(...args: never[]) => void>>()

    on(event: string, listener: (...args: never[]) => void): this {
      const list = this.listeners.get(event) ?? []
      list.push(listener)
      this.listeners.set(event, list)
      return this
    }

    once(event: string, listener: (...args: never[]) => void): this {
      return this.on(event, listener)
    }

    kill(signal?: NodeJS.Signals): boolean {
      this.killSignals.push(String(signal ?? 'SIGTERM'))
      if (this.exitCode === null && this.signalCode === null) {
        this.signalCode = 'SIGTERM'
        queueMicrotask(() => {
          this.exitCode = 0
          for (const listener of this.listeners.get('close') ?? []) {
            (listener as (code: number | null, signal: NodeJS.Signals | null) => void)(this.exitCode, this.signalCode)
          }
        })
      }
      return true
    }
  }

  function serverDeps(fixture: ReturnType<typeof makeFixture>, overrides: Partial<AudioServerDeps> = {}): { deps: AudioServerDeps; children: FakeServerChild[]; probes: { count: number } } {
    writeFileSync(join(fixture.root, 'release', serverExecutableName()), 'server')
    const children: FakeServerChild[] = []
    const probes = { count: 0 }
    const modelPath = join(fixture.modelsRoot, 'Qwen3-ASR-0.6B-GGUF', 'qwen3-asr-0.6b-q8_0.gguf')
    const response = (body: unknown): Response => ({
      ok: true,
      status: 200,
      text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    } as unknown as Response)
    const deps: AudioServerDeps = {
      spawnProcess: () => {
        const child = new FakeServerChild()
        children.push(child)
        return child as unknown as ChildProcess
      },
      fetchFn: (async (url: string | URL) => {
        const href = String(url)
        if (href.endsWith('/health')) return response('ok')
        if (href.endsWith('/v1/models')) return response({ data: [{ id: 'voice-cli', path: modelPath, loaded: true }] })
        if (href.endsWith('/v1/audio/transcriptions')) return response({ text: 'Via le serveur' })
        throw new Error(`unexpected fetch ${href}`)
      }) as typeof fetch,
      findFreePort: async () => 18_181,
      probeVersion: async () => {
        probes.count += 1
        return '0.9.7'
      },
      ...overrides,
    }
    return { deps, children, probes }
  }

  it('uses the warm server when enabled, reports it ready, and stops it on refresh', async () => {
    const fx = makeFixture()
    const fake = serverDeps(fx)
    const { service, spy } = makeService(fx, fake.deps)
    expect((await service.status(true)).server).toEqual({ state: 'stopped' })
    expect(await service.transcribe(wav())).toBe('Via le serveur')
    expect(spy).not.toHaveBeenCalled()
    expect(fake.children).toHaveLength(1)
    expect((await service.status(true)).server).toEqual({ state: 'ready' })

    service.refresh()
    await waitFor(() => fake.children[0]!.killSignals.length > 0)
    expect((await service.status(true)).server).toEqual({ state: 'stopped' })
    service.dispose()
  })

  it('passes the configured idle unload to the warm server', async () => {
    const fx = makeFixture()
    const capturedArgs: string[][] = []
    const fake = serverDeps(fx, {
      spawnProcess: (_file, args) => {
        capturedArgs.push([...args])
        return new FakeServerChild() as unknown as ChildProcess
      },
    })
    const { service, spy } = makeService(fx, fake.deps, { idleUnloadMs: '60000' })
    expect(await service.transcribe(wav())).toBe('Via le serveur')
    expect(spy).not.toHaveBeenCalled()
    expect(capturedArgs).toHaveLength(1)
    expect(capturedArgs[0]).toEqual(expect.arrayContaining([
      '--idle-unload-ms', '60000',
      '--max-loaded-models', '1',
    ]))
    service.dispose()
  })

  it('falls back to one-shot when the server cannot start, without retrying every dictation', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const fx = makeFixture()
    const fake = serverDeps(fx, {
      probeVersion: async () => undefined,
      spawnProcess: () => { throw new Error('must not spawn') },
    })
    const { service, calls } = makeService(fx, fake.deps)
    expect(await service.transcribe(wav())).toBe('Bonjour le monde')
    expect(calls).toHaveLength(1)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('falling back to one-shot'))
    expect((await service.status(true)).server).toEqual({ state: 'failed' })

    // Still inside the failure cooldown: straight to one-shot, no new probe.
    expect(await service.transcribe(wav())).toBe('Bonjour le monde')
    expect(calls).toHaveLength(2)
    service.dispose()
  })

  it('never falls back after a caller cancellation, and dispose kills the warm child', async () => {
    const fx = makeFixture()
    const fake = serverDeps(fx)
    const { service, spy } = makeService(fx, fake.deps)
    const cancelled = new AbortController()
    cancelled.abort()
    await expect(service.transcribe(wav(), cancelled.signal)).rejects.toMatchObject({ code: 'cancelled' })
    expect(spy).not.toHaveBeenCalled()
    expect(fake.children).toHaveLength(0)

    expect(await service.transcribe(wav())).toBe('Via le serveur')
    service.dispose()
    expect(fake.children[0]!.killSignals).toContain('SIGTERM')
  })
})

describe('VoiceCliService read-aloud synthesis', () => {
  const speechWav = (): Uint8Array => {
    const bytes = new Uint8Array(44)
    bytes.set(new TextEncoder().encode('RIFF'), 0)
    bytes.set(new TextEncoder().encode('WAVE'), 8)
    return bytes
  }

  function setup(overrides: { settings?: Partial<VoiceCliSettings>; probe?: CliProbe; synthesize?: (request: SynthesizeRequest) => Promise<Uint8Array> } = {}) {
    const fixture = makeFixture()
    const settings = { ...baseSettings(fixture), ...overrides.settings }
    const calls: SynthesizeRequest[] = []
    const spy = vi.fn(async (request: SynthesizeRequest) => {
      calls.push(request)
      if (overrides.synthesize !== undefined) return await overrides.synthesize(request)
      return speechWav()
    })
    const service = new VoiceCliService({
      getSettings: () => settings,
      isEditable: () => true,
      probeCli: async () => overrides.probe ?? readyProbe,
      probeManager: async () => ({ state: 'unavailable', reason: 'manager-missing' }),
      transcribe: async () => 'unused',
      synthesize: spy,
    })
    return { fixture, settings, calls, spy, service }
  }

  function errorCode(error: unknown): string | undefined {
    return error instanceof VoiceCliError ? error.code : 'unexpected'
  }

  it('reports the automatic and explicit reading voice in status, apart from ASR', async () => {
    const auto = setup()
    const autoStatus = await auto.service.status(true)
    expect(autoStatus.ttsModelId).toBe('kokoro_82m_q8_0')
    expect(autoStatus.ttsAutoModel).toBe(true)
    expect(autoStatus.ttsModels.map(model => model.id)).toEqual(['kokoro_82m_q8_0'])
    expect(autoStatus.ttsModels[0]?.voices).toEqual(['af_heart', 'ff_siwis'])
    expect(autoStatus.ttsModels[0]?.defaultVoice).toBe('af_heart')
    expect(autoStatus.ttsDownloads.map(model => model.id)).toEqual(['piper_lessac_medium_orig'])
    // The cloning fixture family never appears as a reading voice.
    expect(autoStatus.ttsModels.some(model => model.family === 'clone_tts')).toBe(false)
    expect(autoStatus.ttsDownloads.some(model => model.family === 'clone_tts')).toBe(false)
    auto.service.dispose()

    const explicitMissing = setup({ settings: { ttsModel: 'kokoro_82m_bf16' } })
    const missingStatus = await explicitMissing.service.status(true)
    expect(missingStatus.ttsModelId).toBe('')
    expect(missingStatus.ttsAutoModel).toBe(false)
    explicitMissing.service.dispose()
  })

  it('synthesizes with the automatic reading voice and no voice/language overrides', async () => {
    const { service, calls, fixture } = setup()
    const audio = await service.speak('  Bonjour le monde.  ')
    expect(audio.byteLength).toBe(44)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.family).toBe('kokoro_tts')
    expect(calls[0]?.modelPath).toBe(join(fixture.modelsRoot, 'Kokoro-82M-GGUF', 'kokoro-82m-q8_0.gguf'))
    expect(calls[0]?.text).toBe('Bonjour le monde.')
    expect(calls[0]?.voiceId).toBe('')
    expect(calls[0]?.language).toBe('')
    expect(calls[0]?.timeoutMs).toBe(synthesisTimeoutMs('Bonjour le monde.'.length))
    service.dispose()
  })

  it('passes only a declared voice and a declared reading language to the CLI', async () => {
    const chosen = setup({ settings: { ttsVoice: 'ff_siwis', ttsLanguage: 'fr-fr' } })
    await chosen.service.speak('Bonjour')
    expect(chosen.calls[0]?.voiceId).toBe('ff_siwis')
    expect(chosen.calls[0]?.language).toBe('fr-fr')
    chosen.service.dispose()

    // A stale voice from another model and an undeclared language fall
    // back to the model defaults instead of failing the synthesis.
    const stale = setup({ settings: { ttsVoice: 'supertonic_m1', ttsLanguage: 'de' } })
    await stale.service.speak('Hello')
    expect(stale.calls[0]?.voiceId).toBe('')
    expect(stale.calls[0]?.language).toBe('')
    stale.service.dispose()
  })

  it('strips emoji variation selectors that some tokenizer indexes reject', async () => {
    const { service, calls } = setup()
    await service.speak('Salut \uD83D\uDC4B\uFE0F le monde')
    expect(calls[0]?.text).toBe('Salut \uD83D\uDC4B le monde')
    expect(calls[0]?.text).not.toContain('\uFE0F')
    service.dispose()
  })

  it('retries once with the model default voice when the binary rejects the chosen voice', async () => {
    let attempts = 0
    const { service, calls } = setup({
      settings: { ttsVoice: 'ff_siwis' },
      synthesize: async () => {
        attempts += 1
        if (attempts === 1) throw new VoiceCliError('cli-failed', 'audio.cpp CLI returned an error', 'unknown voice id: ff_siwis')
        return speechWav()
      },
    })
    const audio = await service.speak('Bonjour')
    expect(audio.byteLength).toBe(44)
    expect(calls.map(call => call.voiceId)).toEqual(['ff_siwis', ''])
    service.dispose()
  })

  it('retries a long text sentence-chunked and joins the WAV segments', async () => {
    const pcmWav = (samples: number): Uint8Array => {
      const out = new Uint8Array(44 + samples * 2)
      const view = new DataView(out.buffer)
      out.set(new TextEncoder().encode('RIFF'), 0)
      view.setUint32(4, 36 + samples * 2, true)
      out.set(new TextEncoder().encode('WAVEfmt '), 8)
      view.setUint32(16, 16, true)
      view.setUint16(20, 1, true)
      view.setUint16(22, 1, true)
      view.setUint32(24, 24000, true)
      view.setUint32(28, 48000, true)
      view.setUint16(32, 2, true)
      view.setUint16(34, 16, true)
      out.set(new TextEncoder().encode('data'), 36)
      view.setUint32(40, samples * 2, true)
      return out
    }
    const { service, calls } = setup({
      synthesize: async (request) => {
        if (request.text.length > 400) {
          throw new VoiceCliError('cli-failed', 'audio.cpp CLI returned an error', 'phoneme string exceeds 510 symbols')
        }
        return pcmWav(10)
      },
    })
    const longText = 'Bonjour le monde. '.repeat(40).trim()
    const audio = await service.speak(longText)
    expect(calls.length).toBeGreaterThan(2)
    expect(calls.slice(1).every(call => call.text.length <= 400)).toBe(true)
    expect(audio.byteLength).toBe(44 + (calls.length - 1) * 20)
    service.dispose()
  })

  it('refuses empty and overlong texts and a missing explicit reading voice', async () => {
    const { service, spy } = setup()
    await expect(service.speak('   ')).rejects.toMatchObject({ code: 'empty' })
    await expect(service.speak('x'.repeat(MAX_TTS_TEXT_CHARS + 1))).rejects.toMatchObject({ code: 'text-too-long' })
    expect(spy).not.toHaveBeenCalled()
    service.dispose()

    const missing = setup({ settings: { ttsModel: 'nope_q8' } })
    await expect(missing.service.speak('Hello')).rejects.toMatchObject({ code: 'model-missing' })
    expect(missing.spy).not.toHaveBeenCalled()
    missing.service.dispose()

    const noCli = setup({ probe: { state: 'not-configured' } })
    expect(errorCode(await noCli.service.speak('Hello').catch(error => error))).toBe('not-configured')
    noCli.service.dispose()
  })

  it('runs one synthesis at a time and reports busy', async () => {
    const gate = deferred<Uint8Array>()
    const { service } = setup({ synthesize: async () => await gate.promise })
    const first = service.speak('Premier texte')
    await expect(service.speak('Deuxième texte')).rejects.toMatchObject({ code: 'busy' })
    gate.resolve(speechWav())
    expect((await first).byteLength).toBe(44)
    // After settling, a new synthesis runs again.
    expect((await service.speak('Encore')).byteLength).toBe(44)
    service.dispose()
  })

  it('times out long texts on a scaled budget and never above the cap', () => {
    expect(synthesisTimeoutMs(0)).toBe(120_000)
    expect(synthesisTimeoutMs(53)).toBe(120_000)
    expect(synthesisTimeoutMs(MAX_TTS_TEXT_CHARS)).toBeLessThanOrEqual(600_000)
    expect(synthesisTimeoutMs(10_000_000)).toBe(600_000)
  })
})

describe('VoiceCliService model downloads', () => {
  it('runs the bundled manager shape, reports progress, and refreshes installed models', async () => {
    const fixture = makeFixture()
    const scriptPath = join(fixture.root, 'fake-manager.mjs')
    writeFileSync(scriptPath, [
      "import { mkdirSync, writeFileSync } from 'node:fs'",
      "import { join } from 'node:path'",
      "const args = process.argv.slice(2)",
      "const root = args[args.indexOf('--models-root') + 1]",
      "const id = args[args.length - 1]",
      "console.log('AUDIOCPP_PROGRESS downloaded=0 total=100')",
      "setTimeout(() => {",
      "  console.log('AUDIOCPP_PROGRESS downloaded=45 total=100')",
      "  mkdirSync(join(root, 'beta-asr-q8'), { recursive: true })",
      "  writeFileSync(join(root, 'beta-asr-q8', 'beta-q8.gguf'), 'beta weights')",
      "  console.log('AUDIOCPP_PROGRESS downloaded=100 total=100')",
      "  console.error('installed ' + id)",
      "}, 60)",
    ].join('\n'), 'utf8')
    const settings = baseSettings(fixture)
    const service = new VoiceCliService({
      getSettings: () => settings,
      probeCli: async () => readyProbe,
      probeManager: async (_python, _resolution, specsDir) => ({
        state: 'ready', kind: 'python', python: process.execPath, scriptPath, specsDir, pythonVersion: '3.13.0',
      }),
      transcribe: async () => '',
    })
    const before = await service.status(true)
    expect(before.ready).toBe(true)
    expect(before.manager.state).toBe('ready')
    expect(before.downloads.map(model => model.id)).toEqual(['beta_q8'])
    expect(await service.startDownload('beta_q8')).toEqual({ ok: true })
    expect(service.isDownloading()).toBe(true)
    expect(await service.startDownload('beta_q8')).toEqual({ ok: false, error: 'busy' })
    await waitFor(() => !service.isDownloading())
    const after = await service.status(true)
    expect(after.download.state).toBe('done')
    expect(after.download.percent).toBe(100)
    expect(after.models.map(model => model.id)).toContain('beta_q8')
    expect(after.downloads).toEqual([])
    await expect(service.startDownload('nonexistent')).rejects.toBeInstanceOf(VoiceCliError)
    service.dispose()
  })

  it.skipIf(process.platform === 'win32')('downloads through the native manager beside the CLI, with no Python', async () => {
    const fixture = makeFixture()
    const cliDir = dirname(fixture.cliPath)
    const nativePath = join(cliDir, 'audiocpp_model_manager')
    writeFileSync(nativePath, [
      '#!/bin/sh',
      'echo "downloaded=0 total=100" >&2',
      "root=''; prev=''",
      'for arg in "$@"; do if [ "$prev" = "--models-root" ]; then root="$arg"; fi; prev="$arg"; done',
      'mkdir -p "$root/beta-asr-q8"',
      'printf beta > "$root/beta-asr-q8/beta-q8.gguf"',
      'echo "downloaded=100 total=100" >&2',
      'echo installed',
      '',
    ].join('\n'), 'utf8')
    chmodSync(nativePath, 0o755)
    // A bogus Python path proves the native manager needs no interpreter.
    const settings = { ...baseSettings(fixture), pythonPath: 'definitely-missing-python-voice-cli' }
    const service = new VoiceCliService({
      getSettings: () => settings,
      probeCli: async () => readyProbe,
      transcribe: async () => '',
    })
    const before = await service.status(true)
    expect(before.manager.state).toBe('ready')
    expect(await service.startDownload('beta_q8')).toEqual({ ok: true })
    await waitFor(() => !service.isDownloading())
    const after = await service.status(true)
    expect(after.download.state).toBe('done')
    expect(after.models.map(model => model.id)).toContain('beta_q8')
    expect(after.downloads).toEqual([])
    service.dispose()
  })

  it('marks uninstalled download candidates as unavailable until setup is complete', async () => {
    const fixture = makeFixture()
    const settings = baseSettings(fixture)
    const service = new VoiceCliService({
      getSettings: () => settings,
      probeCli: async () => readyProbe,
      probeManager: async () => ({ state: 'unavailable', reason: 'python-missing' }),
      transcribe: async () => '',
    })
    const status = await service.status(true)
    expect(status.manager).toEqual({
      state: 'unavailable',
      reason: 'python-missing',
      kind: 'python',
      path: resolve(join(fixture.root, 'release', 'tools', 'model_manager_v2.py')),
    })
    await expect(service.startDownload('beta_q8')).rejects.toMatchObject({ code: 'download-unavailable' })
    service.dispose()
  })
})

describe('VoiceCliService disk space and model removal', () => {
  type Fixture = ReturnType<typeof makeFixture>

  function makeService(
    fixture: Fixture,
    settingsOverrides: Partial<VoiceCliSettings> = {},
    seams: {
      freeSpaceBytes?: (modelsRoot: string) => number | null
      probeManager?: () => Promise<{ state: 'ready' | 'unavailable'; reason?: 'manager-missing'; kind?: 'python'; python?: string; scriptPath?: string; specsDir?: string; pythonVersion?: string }>
    } = {},
  ): VoiceCliService {
    const settings = { ...baseSettings(fixture), ...settingsOverrides }
    return new VoiceCliService({
      getSettings: () => settings,
      isEditable: () => true,
      probeCli: async () => readyProbe,
      probeManager: seams.probeManager ?? (async () => ({ state: 'unavailable', reason: 'manager-missing' as const })),
      transcribe: async () => '',
      ...(seams.freeSpaceBytes === undefined ? {} : { freeSpaceBytes: seams.freeSpaceBytes }),
    })
  }

  const launchableManager = (fixture: Fixture) => async () => ({
    state: 'ready' as const,
    kind: 'python' as const,
    python: 'python',
    scriptPath: join(fixture.root, 'fake-manager.py'),
    specsDir: fixture.specsDir,
    pythonVersion: '3.13.0',
  })

  function errorCodeOf(run: () => unknown): string | undefined {
    try {
      run()
      return undefined
    } catch (error) {
      return error instanceof VoiceCliError ? error.code : 'unexpected'
    }
  }

  it('reports the free space of the models volume in status', async () => {
    const fixture = makeFixture()
    const seen: string[] = []
    const service = makeService(fixture, {}, {
      freeSpaceBytes: (modelsRoot) => { seen.push(modelsRoot); return 4242 },
    })
    const status = await service.status(true)
    expect(status.modelsRootFreeBytes).toBe(4242)
    expect(seen).toContain(resolve(fixture.modelsRoot))
    service.dispose()
  })

  it('reports the plugin version, resolved models folder, and located manager in status', async () => {
    const fixture = makeFixture()
    const service = makeService(fixture, {}, {
      probeManager: async () => ({ state: 'unavailable', reason: 'manager-missing' as const }),
    })
    const status = await service.status(true)
    expect(status.pluginVersion).toBe(PLUGIN_VERSION)
    expect(status.modelsRootResolved).toBe(resolve(fixture.modelsRoot))
    // The probe reports the missing file by reason alone; status keeps the
    // manager the Host located so a diagnostic can name the missing file.
    expect(status.manager).toEqual({
      state: 'unavailable',
      reason: 'manager-missing',
      kind: 'python',
      path: resolve(join(fixture.root, 'release', 'tools', 'model_manager_v2.py')),
    })
    service.dispose()
  })

  it('maps a ready Python manager probe to its public view', async () => {
    const fixture = makeFixture()
    const service = makeService(fixture, {}, { probeManager: launchableManager(fixture) })
    const status = await service.status(true)
    expect(status.manager).toEqual({
      state: 'ready',
      kind: 'python',
      path: join(fixture.root, 'fake-manager.py'),
      pythonPath: 'python',
      pythonVersion: '3.13.0',
    })
    service.dispose()
  })

  it('refuses a download whose announced size exceeds the free space, before starting', async () => {
    const fixture = makeFixture({ betaSizeBytes: 1_000_000 })
    const service = makeService(fixture, {}, {
      freeSpaceBytes: () => 999,
      probeManager: launchableManager(fixture),
    })
    await expect(service.startDownload('beta_q8')).rejects.toMatchObject({ code: 'insufficient-disk-space' })
    expect(service.isDownloading()).toBe(false)
    expect((await service.status(true)).download).toEqual({ state: 'idle' })
    service.dispose()
  })

  it('lets a download through the space check when the announced size fits', async () => {
    const fixture = makeFixture({ betaSizeBytes: 500 })
    // The manager stays unavailable, so passing the space check surfaces as
    // download-unavailable instead of insufficient-disk-space.
    const service = makeService(fixture, {}, { freeSpaceBytes: () => 1000 })
    await expect(service.startDownload('beta_q8')).rejects.toMatchObject({ code: 'download-unavailable' })
    service.dispose()
  })

  it('never blocks a download whose size the catalog does not announce', async () => {
    const fixture = makeFixture()
    const service = makeService(fixture, {}, { freeSpaceBytes: () => 0 })
    await expect(service.startDownload('beta_q8')).rejects.toMatchObject({ code: 'download-unavailable' })
    service.dispose()
  })

  it('removes an installed model, frees its bytes, and drops it from the installed list', async () => {
    const fixture = makeFixture()
    const service = makeService(fixture)
    const checkpoint = join(fixture.modelsRoot, 'Qwen3-ASR-0.6B-GGUF', 'qwen3-asr-0.6b-q8_0.gguf')
    expect(readFileSync(checkpoint, 'utf8')).toBe('qwen weights')
    const freed = service.removeInstalledModel('qwen3_asr_0_6b_q8_0')
    expect(freed).toBe('qwen weights'.length)
    expect(existsSync(checkpoint)).toBe(false)
    const after = await service.status(true)
    expect(after.models.map(model => model.id)).toEqual(['nolanguage_q8'])
    service.dispose()
  })

  it('refuses to remove the explicitly selected model', () => {
    const fixture = makeFixture()
    const service = makeService(fixture, { model: 'qwen3_asr_0_6b_q8_0' })
    expect(errorCodeOf(() => service.removeInstalledModel('qwen3_asr_0_6b_q8_0'))).toBe('model-active')
    const checkpoint = join(fixture.modelsRoot, 'Qwen3-ASR-0.6B-GGUF', 'qwen3-asr-0.6b-q8_0.gguf')
    expect(existsSync(checkpoint)).toBe(true)
    service.dispose()
  })

  it('refuses unknown model ids without touching the models folder', () => {
    const fixture = makeFixture()
    const service = makeService(fixture)
    expect(errorCodeOf(() => service.removeInstalledModel('nope_q8'))).toBe('unknown-package')
    const checkpoint = join(fixture.modelsRoot, 'Qwen3-ASR-0.6B-GGUF', 'qwen3-asr-0.6b-q8_0.gguf')
    expect(existsSync(checkpoint)).toBe(true)
    service.dispose()
  })
})

describe('audio.cpp program picker listing', () => {
  it('lists folders and executable programs, prioritizing audiocpp_cli', () => {
    const executable = process.platform === 'win32' ? 'audiocpp_cli.exe' : 'audiocpp_cli'
    const root = tempDir()
    mkdirSync(join(root, 'bin'))
    mkdirSync(join(root, '.hidden'))
    writeFileSync(join(root, 'notes.txt'), 'notes')
    writeFileSync(join(root, executable), 'cli')
    if (process.platform === 'win32') {
      writeFileSync(join(root, 'audiocpp_server.exe'), 'server')
    } else {
      chmodSync(join(root, executable), 0o755)
      writeFileSync(join(root, 'other-tool'), 'tool')
      chmodSync(join(root, 'other-tool'), 0o755)
    }
    const listing = listPickerDirectory(root)
    expect(listing.path).toBe(resolve(root))
    expect(listing.parent).toBe(dirname(resolve(root)))
    expect(listing.entries.find(entry => entry.kind === 'directory')?.name).toBe('bin')
    expect(listing.entries.find(entry => entry.kind === 'file')?.path).toBe(join(resolve(root), executable))
    expect(listing.entries.some(entry => entry.name === 'notes.txt' || entry.name === '.hidden')).toBe(false)
    expect(listing.truncated).toBe(false)
  })

  it('opens the parent of a program path and falls back to home for a missing folder', () => {
    const root = tempDir()
    const executable = process.platform === 'win32' ? 'audiocpp_cli.exe' : 'audiocpp_cli'
    writeFileSync(join(root, executable), 'cli')
    expect(listPickerDirectory(join(root, executable)).path).toBe(resolve(root))
    expect(listPickerDirectory(join(root, 'missing-folder')).path).toBe(resolve(homedir()))
    expect(() => listPickerDirectory('relative/folder')).toThrow()
  })
})

describe('native program file dialog availability', () => {
  it('reports unavailable in remote sessions without opening a dialog', async () => {
    const previous = process.env.SSH_CONNECTION
    process.env.SSH_CONNECTION = '127.0.0.1 50000 127.0.0.1 22'
    try {
      expect(await pickNativeProgramFile({ initialPath: 'E:/tools/audio/audiocpp_cli.exe', title: 'Choisir le programme audio.cpp' }))
        .toEqual({ outcome: 'unavailable' })
    } finally {
      if (previous === undefined) delete process.env.SSH_CONNECTION
      else process.env.SSH_CONNECTION = previous
    }
  })
})

describe('Voice CLI HTTP routes', () => {
    function statusFixture(): VoiceCliStatus {
    return {
      pluginVersion: '0.1.1',
      settings: baseSettings(makeFixture()),
      editable: true,
      maxDurationSeconds: 120,
      silenceStopSeconds: 0,
      vadModelId: '',
      vadDownloads: [],
      server: { state: 'off' },
      cli: { state: 'ready', version: '0.9.7', backends: ['cpu'] },
      catalog: { state: 'ready' },
      modelId: 'model_q8',
      autoModel: true,
      models: [],
      ttsModelId: '',
      ttsAutoModel: true,
      ttsModels: [],
      ttsDownloads: [],
      languages: ['fr'],
      backends: [{ id: 'cpu', label: 'CPU', deviceName: 'CPU' }],
      activeBackend: { id: 'cpu', label: 'CPU', deviceName: 'CPU' },
      manager: { state: 'unavailable', reason: 'manager-missing' },
      downloads: [],
      download: { state: 'idle' },
      modelsRootFreeBytes: null,
      modelsRootResolved: '',
      ready: true,
      setupIssue: 'none',
    }
  }

  async function startServer(service: VoiceCliService, saveSettings = vi.fn(async () => undefined)) {
    const routes = makeVoiceCliRoutes(service, saveSettings)
    const server = createServer((req, res) => {
      const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
      const route = routes.find(candidate => candidate.path === path)
      if (route === undefined) {
        res.writeHead(404)
        res.end('not found')
        return
      }
      void Promise.resolve(route.handler(req, res)).catch(() => {
        if (!res.headersSent) res.writeHead(500)
        res.end()
      })
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as AddressInfo
    const base = `http://127.0.0.1:${port}`
    return { server, base, saveSettings, close: () => new Promise<void>(resolve => server.close(() => resolve())) }
  }

  function fakeService(overrides: Partial<Record<string, unknown>> = {}): VoiceCliService {
    const status = statusFixture()
    return {
      status: vi.fn(async () => status),
      transcribe: vi.fn(async () => 'texte reconnu'),
      speak: vi.fn(async () => new Uint8Array([82, 73, 70, 70, 36, 0, 0, 0, 87, 65, 86, 69]) as Uint8Array),
      startDownload: vi.fn(async () => ({ ok: true })),
      cancelDownload: vi.fn(() => true),
      removeInstalledModel: vi.fn(() => 4321),
      isDownloading: vi.fn(() => false),
      refresh: vi.fn(),
      dispose: vi.fn(),
      detectCli: vi.fn(async () => ({ path: 'E:/found/audiocpp_cli.exe', version: '0.9.9' })),
      ...overrides,
    } as unknown as VoiceCliService
  }

  it('serves status only to trusted local browser requests', async () => {
    const api = await startServer(fakeService())
    try {
      const bare = await fetch(`${api.base}/api/voice-cli/status`)
      expect(bare.status).toBe(403)
      expect(await bare.json()).toEqual({ ok: false, error: { code: 'forbidden' } })
      const browser = await fetch(`${api.base}/api/voice-cli/status`, { headers: { origin: api.base } })
      expect(browser.status).toBe(200)
      const body = await browser.json() as VoiceCliStatus
      expect(body.ready).toBe(true)
      expect(body.modelId).toBe('model_q8')
      const post = await fetch(`${api.base}/api/voice-cli/status`, { method: 'POST', headers: { origin: api.base } })
      expect(post.status).toBe(405)
    } finally {
      await api.close()
    }
  })

  it('synthesizes speech locally and returns WAV bytes for read-aloud', async () => {
    const service = fakeService()
    const api = await startServer(service)
    try {
      const speak = (body: unknown) => fetch(`${api.base}/api/voice-cli/speak`, {
        method: 'POST',
        headers: { origin: api.base, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const ranged = await fetch(`${api.base}/api/voice-cli/speak`, { method: 'GET', headers: { origin: api.base } })
      expect(ranged.status).toBe(405)

      const ok = await speak({ text: 'Bonjour le monde' })
      expect(ok.status).toBe(200)
      expect(ok.headers.get('content-type')).toBe('audio/wav')
      const bytes = new Uint8Array(await ok.arrayBuffer())
      expect(bytes.byteLength).toBe(12)
      expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF')
      expect(service.speak).toHaveBeenCalledWith('Bonjour le monde', expect.any(AbortSignal))

      expect((await speak({ text: 42 })).status).toBe(400)
      expect((await speak({})).status).toBe(400)
      expect((await speak('texte')).status).toBe(400)

      const anonymous = await fetch(`${api.base}/api/voice-cli/speak`, { method: 'POST', body: JSON.stringify({ text: 'Bonjour' }) })
      expect(anonymous.status).toBe(403)

      // A Host refusal surfaces with its stable code, not as audio.
      const refusing = fakeService({
        speak: vi.fn(async () => { throw new VoiceCliError('model-missing') }),
      })
      const api2 = await startServer(refusing)
      try {
        const refused = await fetch(`${api2.base}/api/voice-cli/speak`, {
          method: 'POST',
          headers: { origin: api2.base, 'content-type': 'application/json' },
          body: JSON.stringify({ text: 'Bonjour' }),
        })
        expect(refused.status).toBe(503)
        expect(await refused.json()).toEqual({ ok: false, error: { code: 'model-missing' } })
      } finally {
        await api2.close()
      }
    } finally {
      await api.close()
    }
  })

  it('lists folders and programs for the audio.cpp program picker', async () => {
    const api = await startServer(fakeService())
    try {
      const executable = process.platform === 'win32' ? 'audiocpp_cli.exe' : 'audiocpp_cli'
      const install = tempDir()
      mkdirSync(join(install, 'bin'))
      writeFileSync(join(install, executable), 'cli')
      if (process.platform !== 'win32') chmodSync(join(install, executable), 0o755)
      const list = async (path: unknown): Promise<Response> => await fetch(`${api.base}/api/voice-cli/picker/files`, {
        method: 'POST',
        headers: { origin: api.base, 'content-type': 'application/json' },
        body: JSON.stringify({ path }),
      })
      const response = await list(install)
      expect(response.status).toBe(200)
      const body = await response.json() as { ok: boolean; path: string; entries: { name: string; kind: string }[] }
      expect(body.ok).toBe(true)
      expect(body.path).toBe(resolve(install))
      expect(body.entries.some(entry => entry.name === 'bin' && entry.kind === 'directory')).toBe(true)
      expect(body.entries.some(entry => entry.name === executable && entry.kind === 'file')).toBe(true)
      expect((await list('relative/dir')).status).toBe(400)
      expect((await list(42)).status).toBe(400)
      const anonymous = await fetch(`${api.base}/api/voice-cli/picker/files`, { method: 'POST', body: '{}' })
      expect(anonymous.status).toBe(403)
    } finally {
      await api.close()
    }
  })

  it('reports an unavailable native dialog for picker requests in remote sessions', async () => {
    const api = await startServer(fakeService())
    const previous = process.env.SSH_CONNECTION
    process.env.SSH_CONNECTION = '127.0.0.1 50000 127.0.0.1 22'
    try {
      const native = async (body: unknown): Promise<Response> => await fetch(`${api.base}/api/voice-cli/picker/native`, {
        method: 'POST',
        headers: { origin: api.base, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const unavailable = await native({ initialPath: 'E:/tools/audio/audiocpp_cli.exe', title: 'Choisir le programme audio.cpp' })
      expect(unavailable.status).toBe(200)
      expect(await unavailable.json()).toEqual({ ok: true, outcome: 'unavailable' })
      expect((await native({ title: 42 })).status).toBe(400)
      expect((await native({ title: 'x'.repeat(201) })).status).toBe(400)
      expect((await native({ initialPath: 'x'.repeat(10000) })).status).toBe(413)
    } finally {
      if (previous === undefined) delete process.env.SSH_CONNECTION
      else process.env.SSH_CONNECTION = previous
      await api.close()
    }
  })

  it('validates and saves configuration patches and refreshes probes', async () => {
    const service = fakeService()
    const saveSettings = vi.fn(async () => undefined)
    const api = await startServer(service, saveSettings)
    try {
      const response = await fetch(`${api.base}/api/voice-cli/config`, {
        method: 'POST',
        headers: { origin: api.base, 'content-type': 'application/json' },
        body: JSON.stringify({ cliPath: ' D:/audio/audiocpp_cli.exe ', backend: 'cpu' }),
      })
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ ok: true })
      expect(saveSettings).toHaveBeenCalledWith({ cliPath: process.platform === 'win32' ? 'D:\\audio\\audiocpp_cli.exe' : 'D:/audio/audiocpp_cli.exe', backend: 'cpu' })
      expect((service as unknown as { refresh: ReturnType<typeof vi.fn> }).refresh).toHaveBeenCalled()

      const invalid = await fetch(`${api.base}/api/voice-cli/config`, {
        method: 'POST',
        headers: { origin: api.base, 'content-type': 'application/json' },
        body: JSON.stringify({ backend: 'cuda; rm' }),
      })
      expect(invalid.status).toBe(400)
      const malformed = await fetch(`${api.base}/api/voice-cli/config`, {
        method: 'POST',
        headers: { origin: api.base, 'content-type': 'application/json' },
        body: '{nope',
      })
      expect(malformed.status).toBe(400)
    } finally {
      await api.close()
    }
  })

  it('maps config save failures and download requests to stable codes', async () => {
    const failingSave = vi.fn(async () => { throw new VoiceCliError('config-save-failed') })
    const api = await startServer(fakeService(), failingSave)
    try {
      const failed = await fetch(`${api.base}/api/voice-cli/config`, {
        method: 'POST',
        headers: { origin: api.base, 'content-type': 'application/json' },
        body: JSON.stringify({ language: 'fr' }),
      })
      expect(failed.status).toBe(409)
      expect(await failed.json()).toEqual({ ok: false, error: { code: 'config-save-failed' } })

      const started = await fetch(`${api.base}/api/voice-cli/download`, {
        method: 'POST',
        headers: { origin: api.base, 'content-type': 'application/json' },
        body: JSON.stringify({ packageId: 'beta_q8' }),
      })
      expect(started.status).toBe(200)
      expect(await started.json()).toEqual({ ok: true })
      const badId = await fetch(`${api.base}/api/voice-cli/download`, {
        method: 'POST',
        headers: { origin: api.base, 'content-type': 'application/json' },
        body: JSON.stringify({ packageId: '../evil' }),
      })
      expect(badId.status).toBe(400)
      const cancel = await fetch(`${api.base}/api/voice-cli/download/cancel`, { method: 'POST', headers: { origin: api.base } })
      expect(await cancel.json()).toEqual({ ok: true, cancelled: true })
    } finally {
      await api.close()
    }
  })

  it('searches for the audio.cpp program on demand', async () => {
    const service = fakeService()
    const api = await startServer(service)
    try {
      const anonymous = await fetch(`${api.base}/api/voice-cli/cli/detect`, { method: 'POST' })
      expect(anonymous.status).toBe(403)
      const found = await fetch(`${api.base}/api/voice-cli/cli/detect`, {
        method: 'POST',
        headers: { origin: api.base },
      })
      expect(found.status).toBe(200)
      expect(await found.json()).toEqual({ ok: true, outcome: 'found', path: 'E:/found/audiocpp_cli.exe', version: '0.9.9' })
      expect((service as unknown as { detectCli: ReturnType<typeof vi.fn> }).detectCli).toHaveBeenCalledWith(true)
      const wrongMethod = await fetch(`${api.base}/api/voice-cli/cli/detect`, {
        method: 'GET',
        headers: { origin: api.base },
      })
      expect(wrongMethod.status).toBe(405)
    } finally {
      await api.close()
    }

    const missing = await startServer(fakeService({ detectCli: vi.fn(async () => undefined) }))
    try {
      const notFound = await fetch(`${missing.base}/api/voice-cli/cli/detect`, {
        method: 'POST',
        headers: { origin: missing.base },
      })
      expect(notFound.status).toBe(200)
      expect(await notFound.json()).toEqual({ ok: true, outcome: 'not-found' })
    } finally {
      await missing.close()
    }
  })

  it('removes an installed model through the local route and validates the id', async () => {
    const service = fakeService()
    const api = await startServer(service)
    try {
      const remove = (body: unknown): Promise<Response> => fetch(`${api.base}/api/voice-cli/model/remove`, {
        method: 'POST',
        headers: { origin: api.base, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const ok = await remove({ modelId: 'qwen3_asr_0_6b_q8_0' })
      expect(ok.status).toBe(200)
      expect(await ok.json()).toEqual({ ok: true, freedBytes: 4321 })
      expect((service as unknown as { removeInstalledModel: ReturnType<typeof vi.fn> }).removeInstalledModel)
        .toHaveBeenCalledWith('qwen3_asr_0_6b_q8_0')
      expect((await remove({ modelId: '../evil' })).status).toBe(400)
      expect((await remove({ modelId: 42 })).status).toBe(400)
      const wrongMethod = await fetch(`${api.base}/api/voice-cli/model/remove`, { method: 'GET', headers: { origin: api.base } })
      expect(wrongMethod.status).toBe(405)
      const anonymous = await fetch(`${api.base}/api/voice-cli/model/remove`, { method: 'POST', body: '{}' })
      expect(anonymous.status).toBe(403)
    } finally {
      await api.close()
    }
  })

  it('maps a refused model removal to 409 with the stable code', async () => {
    const service = fakeService({
      removeInstalledModel: vi.fn(() => { throw new VoiceCliError('model-active') }),
    })
    const api = await startServer(service)
    try {
      const response = await fetch(`${api.base}/api/voice-cli/model/remove`, {
        method: 'POST',
        headers: { origin: api.base, 'content-type': 'application/json' },
        body: JSON.stringify({ modelId: 'qwen3_asr_0_6b_q8_0' }),
      })
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ ok: false, error: { code: 'model-active' } })
    } finally {
      await api.close()
    }
  })

  it('returns transcripts and classifies transcription errors', async () => {
    const service = fakeService()
    const api = await startServer(service)
    try {
      const ok = await fetch(`${api.base}/api/voice-cli/transcribe`, {
        method: 'POST',
        headers: { origin: api.base, 'content-type': 'audio/wav' },
        body: wav(),
      })
      expect(ok.status).toBe(200)
      expect(await ok.json()).toEqual({ ok: true, text: 'texte reconnu' })
      expect((service as unknown as { transcribe: ReturnType<typeof vi.fn> }).transcribe).toHaveBeenCalledTimes(1)

      const wrongType = await fetch(`${api.base}/api/voice-cli/transcribe`, {
        method: 'POST',
        headers: { origin: api.base, 'content-type': 'application/json' },
        body: '{}',
      })
      expect(wrongType.status).toBe(400)

      for (const [code, status] of [['timeout', 504], ['empty', 422], ['model-missing', 503], ['busy', 409], ['invalid-audio', 400]] as const) {
        const failing = fakeService({ transcribe: vi.fn(async () => { throw new VoiceCliError(code) }) })
        const local = await startServer(failing)
        try {
          const response = await fetch(`${local.base}/api/voice-cli/transcribe`, {
            method: 'POST',
            headers: { origin: local.base, 'content-type': 'audio/wav' },
            body: wav(),
          })
          expect(response.status).toBe(status)
          expect(await response.json()).toEqual({ ok: false, error: { code } })
        } finally {
          await local.close()
        }
      }
    } finally {
      await api.close()
    }
  })

  it('lets the longest recording option through the HTTP upload bound', async () => {
    const fixture = makeFixture()
    const tenMinutes = encodeWav(new Float32Array(16000 * 600).fill(0.1))
    expect(tenMinutes.byteLength).toBeLessThanOrEqual(MAX_UPLOAD_BYTES)
    const spy = vi.fn(async (_request: TranscribeRequest) => 'texte reconnu')
    const service = new VoiceCliService({
      getSettings: () => ({ ...baseSettings(fixture), maxDurationSeconds: '600' }),
      isEditable: () => true,
      probeCli: async () => readyProbe,
      probeManager: async () => ({ state: 'unavailable', reason: 'manager-missing' }),
      transcribe: spy,
    })
    const api = await startServer(service)
    try {
      const response = await fetch(`${api.base}/api/voice-cli/transcribe`, {
        method: 'POST',
        headers: { origin: api.base, 'content-type': 'audio/wav' },
        body: tenMinutes,
      })
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ ok: true, text: 'texte reconnu' })
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy.mock.calls[0]?.[0]?.timeoutMs).toBe(transcriptionTimeoutMs(600))
    } finally {
      await api.close()
      service.dispose()
    }
  })
})
