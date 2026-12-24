import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { PLUGIN_VERSION, type ModelView, type VoiceCliStatus } from '../src/protocol.ts'
import { buildDiagnosticReport } from '../src/client/diagnostic.ts'
import { en } from '../src/client/locales.ts'
import type { Translate } from '../src/client/VoiceButton.tsx'

const t: Translate = (key, params) => {
  let value: string = (en as Record<string, string>)[key] ?? key
  if (params !== undefined) {
    for (const [name, replacement] of Object.entries(params)) value = value.replaceAll(`{${name}}`, String(replacement))
  }
  return value
}

const parakeet: ModelView = {
  id: 'parakeet_tdt_q8_0', family: 'parakeet_tdt', familyName: 'Parakeet-TDT', label: 'Parakeet-TDT 0.6B v3 Q8_0 GGUF',
  precision: 'q8_0', sizeBytes: 915_735_760, languages: ['en', 'fr', 'de'], acceptsLanguage: false, status: 'community',
voices: [], defaultVoice: '',
}
const qwen: ModelView = {
  id: 'qwen3_asr_0_6b_q8_0', family: 'qwen3_asr', familyName: 'Qwen3-ASR', label: 'Qwen3-ASR 0.6B Q8_0 GGUF',
  precision: 'q8_0', sizeBytes: 1_151_272_416, languages: ['zh', 'en', 'fr'], acceptsLanguage: true, status: 'supported',
voices: [], defaultVoice: '',
}

function status(overrides: Partial<VoiceCliStatus> = {}): VoiceCliStatus {
  return {
    pluginVersion: PLUGIN_VERSION,
    settings: {
      cliPath: 'E:/tools/audio/audiocpp_cli.exe', modelsRoot: '', model: '', backend: 'auto', language: 'fr',
      pythonPath: '', modelManagerPath: '', maxDurationSeconds: '120', persistentServer: 'off', idleUnloadMs: '0', dictationMode: 'toggle', silenceStopSeconds: '0',
    ttsModel: '', ttsVoice: '', ttsLanguage: 'auto', autoReadAfterInsert: 'off', autoReadAssistantReplies: 'off', readAloudScope: 'both',
    },
    editable: true,
    maxDurationSeconds: 120,
    silenceStopSeconds: 0,
    vadModelId: '',
    vadDownloads: [],
    server: { state: 'off' },
    cli: { state: 'ready', version: '0.9.7', backends: ['cpu', 'cuda'] },
    catalog: { state: 'ready' },
    modelId: parakeet.id,
    autoModel: true,
    ttsModelId: '',
    ttsAutoModel: true,
    ttsModels: [],
    ttsDownloads: [],
    models: [parakeet, qwen],
    languages: parakeet.languages,
    backends: [
      { id: 'cuda', label: 'CUDA', deviceName: 'CUDA0 (NVIDIA GeForce RTX 4090)' },
      { id: 'cpu', label: 'CPU', deviceName: 'CPU (AMD Ryzen 9 7950X)' },
    ],
    activeBackend: { id: 'cuda', label: 'CUDA', deviceName: 'CUDA0 (NVIDIA GeForce RTX 4090)' },
    manager: {
      state: 'ready', kind: 'python', path: 'E:/tools/audio/tools/model_manager_v2.py',
      pythonPath: 'python', pythonVersion: '3.13.15',
    },
    downloads: [qwen],
    download: { state: 'idle' },
    modelsRootFreeBytes: 5_000_000_000,
    modelsRootResolved: 'E:/tools/audio/models',
    ready: true,
    setupIssue: 'none',
    ...overrides,
  }
}

describe('buildDiagnosticReport', () => {
  it('keeps PLUGIN_VERSION in step with package.json', () => {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
    const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as { version: string }
    expect(PLUGIN_VERSION).toBe(pkg.version)
  })

  it('reports a ready installation with versions, manager, and counts', () => {
    const report = buildDiagnosticReport(status(), t)
    expect(report.split('\n')).toEqual([
      'Voice CLI diagnostic',
      `Plugin version: ${PLUGIN_VERSION}`,
      'audio.cpp program path: E:/tools/audio/audiocpp_cli.exe',
      'Found audio.cpp 0.9.7.',
      'Compute backends available: CUDA (CUDA0 (NVIDIA GeForce RTX 4090)), CPU (CPU (AMD Ryzen 9 7950X))',
      'Active compute backend: CUDA (CUDA0 (NVIDIA GeForce RTX 4090))',
      'Model catalog: found',
      'Installed models: 2; downloadable models offered: 1',
      'Model in use: Parakeet-TDT 0.6B v3 Q8_0 GGUF (chosen automatically)',
      'Models folder: E:/tools/audio/models (default folder beside the program)',
      'Persistent audio.cpp server: off (audiocpp_cli is launched for each dictation)',
      'Stop on silence: Off (stop manually)',
      'Speech-detection model: none',
      'Reading voices: 0 installed; 0 downloadable',
      'Reading voice in use: none',
      'Read transcript after inserting: Off',
      'Read assistant replies automatically: Off',
      'Read-aloud scope: Both',
      'Model manager: ready (Python script at E:/tools/audio/tools/model_manager_v2.py; Python: python, version 3.13.15)',
      'Setup problem: none (ready to dictate)',
    ])
  })

  it('reports automatic read-after-insert in plain words', () => {
    expect(buildDiagnosticReport(status({
      settings: { ...status().settings, autoReadAfterInsert: 'on' },
    }), t)).toContain('Read transcript after inserting: On')
    expect(buildDiagnosticReport(status({
      settings: { ...status().settings, autoReadAfterInsert: 'banana' },
    }), t)).toContain('Read transcript after inserting: Off')
  })

  it('reports automatic assistant-reply reading in plain words', () => {
    expect(buildDiagnosticReport(status({
      settings: { ...status().settings, autoReadAssistantReplies: 'on' },
    }), t)).toContain('Read assistant replies automatically: On')
    expect(buildDiagnosticReport(status({
      settings: { ...status().settings, autoReadAssistantReplies: 'banana' },
    }), t)).toContain('Read assistant replies automatically: Off')
  })

  it('reports the persistent-server state in plain words', () => {
    expect(buildDiagnosticReport(status({ server: { state: 'ready' } }), t))
      .toContain('Persistent audio.cpp server: on, warm and ready')
    expect(buildDiagnosticReport(status({ server: { state: 'failed' } }), t))
      .toContain('Persistent audio.cpp server: on but unavailable right now (standard dictation is used instead)')
    expect(buildDiagnosticReport(status({ server: { state: 'off' } }), t))
      .toContain('Persistent audio.cpp server: off (audiocpp_cli is launched for each dictation)')
  })

  it('does not mark an explicitly configured models folder as the default', () => {
    const report = buildDiagnosticReport(status({
      settings: { ...status().settings, modelsRoot: 'E:/models' },
      modelsRootResolved: 'E:/models',
    }), t)
    expect(report).toContain('Models folder: E:/models\n')
    expect(report).not.toContain('(default folder beside the program)')
  })

  it('names the missing links on a broken installation: CLI absent and catalog missing', () => {
    const broken = status({
      settings: { ...status().settings, cliPath: 'E:/moved/audiocpp_cli.exe' },
      cli: { state: 'missing' },
      catalog: { state: 'missing' },
      models: [],
      downloads: [],
      modelId: '',
      languages: [],
      backends: [],
      activeBackend: null,
      manager: { state: 'unavailable', reason: 'no-catalog' },
      modelsRootResolved: 'E:/moved/models',
      ready: false,
      setupIssue: 'cli',
    })
    const report = buildDiagnosticReport(broken, t)
    expect(report).toContain('audio.cpp program path: E:/moved/audiocpp_cli.exe')
    expect(report).toContain('No audio.cpp program was found at this path.')
    expect(report).toContain('Model catalog: not found')
    expect(report).toContain('Installed models: 0; downloadable models offered: 0')
    expect(report).toContain('Model in use: none')
    expect(report).toContain('Model manager: unavailable until the model catalog is found')
    expect(report).toContain('Setup problem: No audio.cpp program was found at this path.')
  })

  it('names a missing catalog when the CLI itself is ready', () => {
    const report = buildDiagnosticReport(status({
      catalog: { state: 'missing' },
      manager: { state: 'unavailable', reason: 'no-catalog' },
      ready: false,
      setupIssue: 'catalog',
    }), t)
    expect(report).toContain('Found audio.cpp 0.9.7.')
    expect(report).toContain('Model catalog: not found')
    expect(report).toContain(en['settings.catalogMissing'])
    expect(report).toContain(`Setup problem: ${en['settings.catalogMissing']}`)
  })

  it('reports a detected-but-unsaved program and an unconfigured path', () => {
    const report = buildDiagnosticReport(status({
      settings: { ...status().settings, cliPath: '' },
      cli: { state: 'not-configured' },
      detectedCli: { path: 'E:/found/audiocpp_cli.exe', version: '0.9.9' },
      backends: [],
      activeBackend: null,
      modelsRootResolved: '',
      setupIssue: 'cli',
      ready: false,
    }), t)
    expect(report).toContain('audio.cpp program path: none')
    expect(report).toContain('Enter the path to the audio.cpp program.')
    expect(report).toContain('audio.cpp program detected but not saved: E:/found/audiocpp_cli.exe (version 0.9.9)')
    expect(report).toContain('Models folder: none')
  })

  it('distinguishes native, missing-script, and missing-Python managers', () => {
    const native = buildDiagnosticReport(status({
      manager: { state: 'ready', kind: 'native', path: 'E:/tools/audio/audiocpp_model_manager.exe' },
    }), t)
    expect(native).toContain('Model manager: ready (native program at E:/tools/audio/audiocpp_model_manager.exe)')

    const scriptMissing = buildDiagnosticReport(status({
      manager: { state: 'unavailable', reason: 'manager-missing', kind: 'python', path: 'E:/tools/audio/tools/model_manager_v2.py' },
    }), t)
    expect(scriptMissing).toContain('Model manager: Python script not found at E:/tools/audio/tools/model_manager_v2.py')

    const nativeMissing = buildDiagnosticReport(status({
      manager: { state: 'unavailable', reason: 'manager-missing', kind: 'native', path: 'E:/tools/audio/audiocpp_model_manager.exe' },
    }), t)
    expect(nativeMissing).toContain('Model manager: native program not found at E:/tools/audio/audiocpp_model_manager.exe')

    const pythonMissing = buildDiagnosticReport(status({
      manager: { state: 'unavailable', reason: 'python-missing', kind: 'python', path: 'E:/tools/audio/tools/model_manager_v2.py' },
    }), t)
    expect(pythonMissing).toContain('Model manager: Python script at E:/tools/audio/tools/model_manager_v2.py, but no Python 3 interpreter was found')
  })

  it('reports an explicit model and a backend setup problem in one line each', () => {
    const report = buildDiagnosticReport(status({
      settings: { ...status().settings, model: qwen.id, backend: 'metal' },
      modelId: qwen.id,
      autoModel: false,
      activeBackend: null,
      ready: false,
      setupIssue: 'backend',
    }), t)
    expect(report).toContain('Model in use: Qwen3-ASR 0.6B Q8_0 GGUF')
    expect(report).not.toContain('(chosen automatically)')
    expect(report).toContain('Active compute backend: none')
    expect(report).toContain(`Setup problem: ${en['settings.backendUnavailable']}`)
  })

  it('never includes anything beyond plugin state and prerequisites', () => {
    const report = buildDiagnosticReport(status(), t)
    // The builder only reads VoiceCliStatus fields for setup: no free-form
    // text field exists there, and the download progress/free-space figures
    // are deliberately left out.
    expect(report).not.toContain('5_000_000_000')
    expect(report).not.toContain('5000000000')
    expect(report).not.toContain('transcription text')
    expect(report.split('\n')).toHaveLength(20)
  })
})
