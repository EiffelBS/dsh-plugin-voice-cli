/** Plugin configuration schema and in-place readers for volatile fields. */
import z from '@deepseek-ai/schemastery'
import {
  AUTO_READ_ASSISTANT_REPLIES_OPTIONS,
  AUTO_READ_AFTER_INSERT_OPTIONS,
  DICTATION_MODE_OPTIONS,
  IDLE_UNLOAD_OPTIONS_MS,
  PERSISTENT_SERVER_OPTIONS,
  READ_ALOUD_SCOPE_OPTIONS,
  RECORDING_DURATION_OPTIONS,
  SILENCE_STOP_OPTIONS_SECONDS,
  normalizeAutoReadAssistantReplies,
  normalizeAutoReadAfterInsert,
  normalizeDictationMode,
  normalizeIdleUnloadMs,
  normalizeMaxDurationSeconds,
  normalizePersistentServer,
  normalizeReadAloudScope,
  normalizeSilenceStopSeconds,
  type ConfigSaveRequest,
  type VoiceCliSettings,
} from '../protocol.ts'

/** A volatile schemastery field exposes the latest committed value through get(). */
export interface VolatileField<T> {
  get(): T
}

export type ConfigValue<T> = T | VolatileField<T>

/** Raw composition config as delivered to apply(). */
export interface Config {
  cliPath?: ConfigValue<string>
  modelsRoot?: ConfigValue<string>
  model?: ConfigValue<string>
  backend?: ConfigValue<string>
  language?: ConfigValue<string>
  pythonPath?: ConfigValue<string>
  modelManagerPath?: ConfigValue<string>
  maxDurationSeconds?: ConfigValue<string>
  persistentServer?: ConfigValue<string>
  idleUnloadMs?: ConfigValue<string>
  dictationMode?: ConfigValue<string>
  silenceStopSeconds?: ConfigValue<string>
  ttsModel?: ConfigValue<string>
  ttsVoice?: ConfigValue<string>
  ttsLanguage?: ConfigValue<string>
  autoReadAfterInsert?: ConfigValue<string>
  autoReadAssistantReplies?: ConfigValue<string>
  readAloudScope?: ConfigValue<string>
}

export const DEFAULT_SETTINGS: VoiceCliSettings = {
  cliPath: '',
  modelsRoot: '',
  model: '',
  backend: 'auto',
  language: 'auto',
  pythonPath: '',
  modelManagerPath: '',
  maxDurationSeconds: '120',
  persistentServer: 'off',
  idleUnloadMs: '600000',
  dictationMode: 'toggle',
  silenceStopSeconds: '0',
  ttsModel: '',
  ttsVoice: '',
  ttsLanguage: 'auto',
  autoReadAfterInsert: 'off',
  autoReadAssistantReplies: 'off',
  readAloudScope: 'both',
}

/** Canonical string values accepted for the recording-length setting. */
const RECORDING_DURATION_VALUES: ReadonlySet<string> = new Set(RECORDING_DURATION_OPTIONS.map(String))
/** Canonical string values accepted for the persistent-server setting. */
const PERSISTENT_SERVER_VALUES: ReadonlySet<string> = new Set(PERSISTENT_SERVER_OPTIONS)
/** Canonical string values accepted for the idle-unload setting. */
const IDLE_UNLOAD_VALUES: ReadonlySet<string> = new Set(IDLE_UNLOAD_OPTIONS_MS.map(String))
/** Canonical string values accepted for the dictation shortcut mode setting. */
const DICTATION_MODE_VALUES: ReadonlySet<string> = new Set(DICTATION_MODE_OPTIONS)
/** Canonical string values accepted for the silence-stop setting, in seconds. */
const SILENCE_STOP_VALUES: ReadonlySet<string> = new Set(SILENCE_STOP_OPTIONS_SECONDS.map(String))
/** Canonical string values accepted for the automatic read-after-insert setting. */
const AUTO_READ_AFTER_INSERT_VALUES: ReadonlySet<string> = new Set(AUTO_READ_AFTER_INSERT_OPTIONS)
/** Canonical string values accepted for the automatic assistant-reply reading setting. */
const AUTO_READ_ASSISTANT_REPLIES_VALUES: ReadonlySet<string> = new Set(AUTO_READ_ASSISTANT_REPLIES_OPTIONS)
/** Canonical string values accepted for the read-aloud scope setting. */
const READ_ALOUD_SCOPE_VALUES: ReadonlySet<string> = new Set(READ_ALOUD_SCOPE_OPTIONS)

/** Schema exported to the DSH Loader. Every field is volatile so saving settings needs no restart. */
export const Config = z.object({
  cliPath: z.string().default('').volatile()
    .description('Path to the audiocpp_cli executable on the machine running DeepSeek Harness. Empty offers the first verified program found in the Host PATH or usual install folders.'),
  modelsRoot: z.string().default('').volatile()
    .description('Folder holding installed audio.cpp packages. Empty uses the models folder beside the executable.'),
  model: z.string().default('').volatile()
    .description('Installed model package id. Empty automatically picks a recommended installed ASR model.'),
  backend: z.string().default('auto').volatile()
    .description('Compute backend name (cuda, cpu, ...) or auto.'),
  language: z.string().default('auto').volatile()
    .description('Speech recognition language code, or auto.'),
  pythonPath: z.string().default('').volatile()
    .description('Python 3 executable used by in-app model downloads. Empty probes python3 and python.'),
  modelManagerPath: z.string().default('').volatile()
    .description('Path to audio.cpp’s model manager (audiocpp_model_manager or model_manager_v2.py). Empty prefers the native manager beside the CLI, then tools/model_manager_v2.py.'),
  maxDurationSeconds: z.string().default('120').volatile()
    .description('Maximum recording length in seconds: 120 (2 minutes, default), 300 (5 minutes), or 600 (10 minutes). Values outside this set fall back to 120.'),
  persistentServer: z.string().default('off').volatile()
    .description('Persistent audio.cpp server mode: off (default, one-shot audiocpp_cli per dictation) or on (keep audiocpp_server warm with the selected model between dictations; any server failure falls back to one-shot). Only the exact value "on" enables it.'),
  idleUnloadMs: z.string().default('600000').volatile()
    .description('Idle unload for the persistent audio.cpp server, in milliseconds: 0 (never unload the model), 60000 (1 minute), 300000 (5 minutes), 600000 (10 minutes, default), or 1800000 (30 minutes). Passed to audiocpp_server as --idle-unload-ms together with --max-loaded-models 1; only applies while persistentServer is on. Values outside this set fall back to 600000.'),
  dictationMode: z.string().default('toggle').volatile()
    .description('Dictation shortcut mode: toggle (default, one press starts recording and the next press stops it) or push-to-talk (holding the shortcut records and releasing its main key stops and transcribes; a release that cannot be seen falls back to the stop button and the maximum recording length). Only the exact value "push-to-talk" enables hold-to-talk.'),
  silenceStopSeconds: z.string().default('0').volatile()
    .description('Automatic stop on silence, in seconds: 0 (off, default), 1, 2, 3, or 5. When set, a toggle-mode recording stops and transcribes by itself after that long without speech, and the Host trims leading/trailing silence with an installed audio.cpp speech-detection (VAD) model when one is available; any detection failure transcribes the recording untrimmed. Push-to-talk runs are unaffected. Values outside this set fall back to 0.'),
  ttsModel: z.string().default('').volatile()
    .description('Installed reading-voice (TTS) model package id, kept apart from the speech-recognition model. Empty automatically picks a recommended installed text-only reading voice.'),
  ttsVoice: z.string().default('').volatile()
    .description('Built-in voice id of the selected reading model (for example a Kokoro voice pack), or empty for the model default voice. Only a voice the selected model spec declares is ever passed to audio.cpp.'),
  ttsLanguage: z.string().default('auto').volatile()
    .description('Reading language code for read-aloud, or auto (default) to let the selected voice/model decide. A code the selected model does not declare is ignored.'),
  autoReadAfterInsert: z.string().default('off').volatile()
    .description('Automatic read-aloud of the inserted transcript: off (default) or on. When on and a reading voice is installed, the browser half reads back only the text that was just inserted, in the background after a successful insertion; a missing voice or a synthesis failure never affects dictation. Only the exact value "on" enables it.'),
  autoReadAssistantReplies: z.string().default('off').volatile()
    .description('Automatic read-aloud of finalized assistant replies: off (default) or on. When on, the read-aloud scope includes assistant replies, and a reading voice is installed, the browser half reads a reply aloud as soon as its turn finishes while the conversation is open — final reply text only, never history reached by scrolling, never while dictating or while another reading plays. Only the exact value "on" enables it.'),
  readAloudScope: z.string().default('both').volatile()
    .description('Which texts read-aloud may read: both (default, composer draft Listen buttons, automatic read-after-insert, and per-message Listen actions on assistant replies), draft (composer surfaces only), or assistant (per-message actions only). Values outside this set fall back to both.'),
})

function readField(value: unknown, fallback: string): string {
  if (typeof value === 'string') return value
  if (typeof value === 'object' && value !== null) {
    const getter = (value as { get?: unknown }).get
    if (typeof getter === 'function') {
      const current: unknown = getter.call(value)
      if (typeof current === 'string') return current
    }
  }
  return fallback
}

/** Settings whose values are filesystem paths (displayed back to the user). */
const PATH_SETTING_KEYS: ReadonlySet<string> = new Set(['cliPath', 'modelsRoot', 'pythonPath', 'modelManagerPath'])

/**
 * Present Windows paths with the standard backslash separator. Hand-typed,
 * pasted, or config-supplied values often mix `/` and `\`; the Host reads
 * and accepts both, but the settings page should show one consistent form.
 * POSIX paths are left untouched (a backslash can be a filename character).
 */
function normalizePathSeparators(value: string): string {
  return process.platform === 'win32' ? value.replaceAll('/', '\\') : value
}

/** Read every setting fresh from the volatile composition fields. */
export function readSettings(config?: Config): VoiceCliSettings {
  return {
    cliPath: normalizePathSeparators(readField(config?.cliPath, DEFAULT_SETTINGS.cliPath).trim()),
    modelsRoot: normalizePathSeparators(readField(config?.modelsRoot, DEFAULT_SETTINGS.modelsRoot).trim()),
    model: readField(config?.model, DEFAULT_SETTINGS.model).trim(),
    backend: readField(config?.backend, DEFAULT_SETTINGS.backend).trim() || DEFAULT_SETTINGS.backend,
    language: readField(config?.language, DEFAULT_SETTINGS.language).trim() || DEFAULT_SETTINGS.language,
    pythonPath: normalizePathSeparators(readField(config?.pythonPath, DEFAULT_SETTINGS.pythonPath).trim()),
    modelManagerPath: normalizePathSeparators(readField(config?.modelManagerPath, DEFAULT_SETTINGS.modelManagerPath).trim()),
    maxDurationSeconds: String(normalizeMaxDurationSeconds(
      readField(config?.maxDurationSeconds, DEFAULT_SETTINGS.maxDurationSeconds),
    )),
    persistentServer: normalizePersistentServer(
      readField(config?.persistentServer, DEFAULT_SETTINGS.persistentServer),
    ),
    idleUnloadMs: String(normalizeIdleUnloadMs(
      readField(config?.idleUnloadMs, DEFAULT_SETTINGS.idleUnloadMs),
    )),
    dictationMode: normalizeDictationMode(
      readField(config?.dictationMode, DEFAULT_SETTINGS.dictationMode),
    ),
    silenceStopSeconds: String(normalizeSilenceStopSeconds(
      readField(config?.silenceStopSeconds, DEFAULT_SETTINGS.silenceStopSeconds),
    )),
    ttsModel: readField(config?.ttsModel, DEFAULT_SETTINGS.ttsModel).trim(),
    ttsVoice: readField(config?.ttsVoice, DEFAULT_SETTINGS.ttsVoice).trim(),
    ttsLanguage: readField(config?.ttsLanguage, DEFAULT_SETTINGS.ttsLanguage).trim() || DEFAULT_SETTINGS.ttsLanguage,
    autoReadAfterInsert: normalizeAutoReadAfterInsert(
      readField(config?.autoReadAfterInsert, DEFAULT_SETTINGS.autoReadAfterInsert),
    ),
    autoReadAssistantReplies: normalizeAutoReadAssistantReplies(
      readField(config?.autoReadAssistantReplies, DEFAULT_SETTINGS.autoReadAssistantReplies),
    ),
    readAloudScope: normalizeReadAloudScope(
      readField(config?.readAloudScope, DEFAULT_SETTINGS.readAloudScope),
    ),
  }
}

const MAX_SETTING_LENGTH = 2048

/** Validate a JSON patch; returns only known fields, already trimmed. */
export function parseSettingsPatch(input: unknown): { ok: true; patch: ConfigSaveRequest } | { ok: false } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { ok: false }
  const patch: ConfigSaveRequest = {}
  for (const [key, raw] of Object.entries(input as Record<string, unknown>)) {
    if (!(key in DEFAULT_SETTINGS)) return { ok: false }
    if (typeof raw !== 'string') return { ok: false }
    const value = PATH_SETTING_KEYS.has(key) ? normalizePathSeparators(raw.trim()) : raw.trim()
    if (value.length > MAX_SETTING_LENGTH) return { ok: false }
    if (key === 'backend' && !/^(auto|[a-z0-9_-]{1,32})$/.test(value || 'auto')) return { ok: false }
    if (key === 'language' && !/^(auto|[A-Za-z0-9_-]{1,24})$/.test(value || 'auto')) return { ok: false }
    if (key === 'model' && value.length > 128) return { ok: false }
    if (key === 'ttsModel' && !/^[a-z0-9_]{0,128}$/.test(value)) return { ok: false }
    if (key === 'ttsVoice' && value.length > 128) return { ok: false }
    if (key === 'ttsLanguage' && !/^(auto|[A-Za-z0-9_-]{1,24})$/.test(value || 'auto')) return { ok: false }
    if (key === 'maxDurationSeconds' && !RECORDING_DURATION_VALUES.has(value)) return { ok: false }
    if (key === 'persistentServer' && !PERSISTENT_SERVER_VALUES.has(value)) return { ok: false }
    if (key === 'idleUnloadMs' && !IDLE_UNLOAD_VALUES.has(value)) return { ok: false }
    if (key === 'dictationMode' && !DICTATION_MODE_VALUES.has(value)) return { ok: false }
    if (key === 'silenceStopSeconds' && !SILENCE_STOP_VALUES.has(value)) return { ok: false }
    if (key === 'autoReadAfterInsert' && !AUTO_READ_AFTER_INSERT_VALUES.has(value)) return { ok: false }
    if (key === 'autoReadAssistantReplies' && !AUTO_READ_ASSISTANT_REPLIES_VALUES.has(value)) return { ok: false }
    if (key === 'readAloudScope' && !READ_ALOUD_SCOPE_VALUES.has(value)) return { ok: false }
    ;(patch as Record<string, string>)[key] = value
  }
  return { ok: true, patch }
}
