/**
 * Wire contract shared by the Host plugin and the browser half.
 * This module is intentionally free of Node and browser APIs.
 */

export const PACKAGE_NAME = 'dsh-plugin-voice-cli'
export const API_PREFIX = '/api/voice-cli'
/** Plugin version reported in status and in the copyable diagnostic. Kept in step with package.json by test. */
export const PLUGIN_VERSION = '0.3.0'

/** Recording lengths offered in settings, in seconds (2, 5, and 10 minutes). */
export const RECORDING_DURATION_OPTIONS = [120, 300, 600] as const
export type RecordingDurationSeconds = (typeof RECORDING_DURATION_OPTIONS)[number]
/** Default maximum recording length: two minutes, the historical behaviour. */
export const DEFAULT_RECORDING_SECONDS: RecordingDurationSeconds = 120
/** Absolute ceiling: the longest option a recording may reach, whatever the setting. */
export const MAX_RECORDING_SECONDS: RecordingDurationSeconds = 600
/**
 * Raw HTTP upload bound for one WAV recording. Ten minutes of 16 kHz mono
 * PCM16 is 600 * 32000 + 44 = 19,200,044 bytes (about 18.3 MiB), so 20 MiB
 * covers the longest option with headroom while staying bounded.
 */
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
/** Wire format produced by the browser capture pipeline. */
export const AUDIO_SAMPLE_RATE = 16000
/** Longest configuration value accepted by the Host. */
export const MAX_PATH_LENGTH = 2048
/**
 * Longest text one read-aloud request may carry, in characters (about ten
 * minutes of speech). The text travels to the audio.cpp CLI as a single
 * `--text` argument, so the cap also stays well under the operating
 * system's command-line length limit on every platform.
 */
export const MAX_TTS_TEXT_CHARS = 12000
/**
 * Largest synthesized WAV accepted back from the audio.cpp CLI, in bytes.
 * The longest admitted text at the highest common TTS sample rate stays
 * far below this; the bound only refuses a runaway or corrupt output file.
 */
export const MAX_TTS_AUDIO_BYTES = 96 * 1024 * 1024

export const SETTINGS_KEYS = [
  'cliPath',
  'modelsRoot',
  'model',
  'backend',
  'language',
  'pythonPath',
  'modelManagerPath',
  'maxDurationSeconds',
  'persistentServer',
  'idleUnloadMs',
  'dictationMode',
  'silenceStopSeconds',
  'ttsModel',
  'ttsVoice',
  'ttsLanguage',
  'autoReadAfterInsert',
  'autoReadAssistantReplies',
  'readAloudScope',
] as const

export type SettingsKey = (typeof SETTINGS_KEYS)[number]

/** Persisted plugin configuration with every field resolved to a string. */
export interface VoiceCliSettings {
  cliPath: string
  modelsRoot: string
  model: string
  backend: string
  language: string
  pythonPath: string
  modelManagerPath: string
  /** Maximum recording length in seconds, stored as one of '120', '300', '600'. */
  maxDurationSeconds: string
  /**
   * Optional persistent audio.cpp server mode, stored as 'off' (default) or
   * 'on'. When 'on', dictation reuses a warm audiocpp_server child holding
   * the selected model, and any server failure falls back to one-shot.
   */
  persistentServer: string
  /**
   * Idle unload for the persistent server, stored as one of '0'
   * (never unload), '60000', '300000', '600000' (default, 10 minutes), or
   * '1800000' (milliseconds). Only
   * applies while `persistentServer` is 'on': the warm audiocpp_server is
   * started with `--idle-unload-ms` so it drops the resident model after
   * that long without a load/run, and the next dictation reloads it lazily.
   */
  idleUnloadMs: string
  /**
   * How the dictation shortcut behaves, stored as 'toggle' (default) or
   * 'push-to-talk'. In toggle mode one press starts recording and the next
   * stops it. In push-to-talk mode holding the shortcut records and
   * releasing its main key stops and transcribes; the microphone button
   * and the maximum recording length keep working as manual fallbacks.
   */
  dictationMode: string
  /**
   * Automatic stop on silence, stored as '0' (off, the default), '1', '2',
   * '3', or '5' (seconds). When set, a toggle-mode recording transcribes
   * and inserts each stretch of speech as the user pauses and stops by
   * itself after a second consecutive stretch without speech; the Host
   * also trims leading/trailing silence with an audio.cpp
   * speech-detection model when one is installed, per transcribed
   * segment. Push-to-talk runs are unaffected: their release still stops
   * the recording.
   */
  silenceStopSeconds: string
  /**
   * Installed reading-voice (TTS) package id, kept apart from the speech
   * recognition model above. Empty automatically picks a recommended
   * installed reading voice (see chooseAutomaticTtsModel in catalog.ts).
   */
  ttsModel: string
  /**
   * Built-in voice of the selected reading model (for example a Kokoro
   * voice pack name), or empty to use the model's own default voice. Only
   * voices the selected model's spec declares are ever passed to the CLI.
   */
  ttsVoice: string
  /**
   * Reading language code, or 'auto' (the default) to let the selected
   * voice/model decide. An explicit code outside the selected model's
   * declared languages is ignored rather than failing the synthesis.
   */
  ttsLanguage: string
  /**
   * Automatic read-aloud of a freshly inserted transcript, stored as 'off'
   * (default) or 'on'. Only the exact opt-in value 'on' enables it, and the
   * browser half additionally requires an installed reading voice before it
   * reads the inserted text back: any other stored string keeps the
   * historical insertion-only behaviour.
   */
  autoReadAfterInsert: string
  /**
   * Automatic read-aloud of a freshly finalized assistant reply, stored as
   * 'off' (default) or 'on'. Only the exact opt-in value 'on' enables it,
   * and the browser half additionally requires the read-aloud scope to
   * include assistant replies plus an installed reading voice before it
   * speaks. A reply finalized before the page opened, or reached only by
   * scrolling back through history, is never read: only a reply whose turn
   * closes while the conversation is open.
   */
  autoReadAssistantReplies: string
  /**
   * Which texts read-aloud may read, stored as 'both' (the default), 'draft',
   * or 'assistant'. 'draft' keeps the composer Listen button and the
   * automatic read-after-insert; 'assistant' keeps only the per-message
   * Listen actions on finalized assistant replies; 'both' keeps every
   * surface. Anything else falls back to 'both'.
   */
  readAloudScope: string
}

/**
 * Resolve a stored setting (number or numeric string) to one of the offered
 * recording lengths. Anything else — including a missing value — falls back
 * to the two-minute default, so a hand-edited config cannot wedge dictation.
 */
export function normalizeMaxDurationSeconds(value: unknown): RecordingDurationSeconds {
  const seconds = typeof value === 'number'
    ? value
    : typeof value === 'string'
      ? Number(value.trim())
      : Number.NaN
  return (RECORDING_DURATION_OPTIONS as readonly number[]).includes(seconds)
    ? seconds as RecordingDurationSeconds
    : DEFAULT_RECORDING_SECONDS
}

/** Canonical values accepted for the persistent-server setting. */
export const PERSISTENT_SERVER_OPTIONS = ['off', 'on'] as const
export type PersistentServerMode = (typeof PERSISTENT_SERVER_OPTIONS)[number]

/**
 * Resolve a stored persistent-server setting. Only the exact opt-in value
 * 'on' enables the mode; anything else (including a missing value) keeps
 * the historical one-shot behaviour, so an unknown stored string can never
 * start a persistent child process by surprise.
 */
export function normalizePersistentServer(value: unknown): PersistentServerMode {
  return typeof value === 'string' && value.trim() === 'on' ? 'on' : 'off'
}

/** Idle-unload delays offered in settings, in milliseconds (never, 1, 5, 10, or 30 minutes). */
export const IDLE_UNLOAD_OPTIONS_MS = [0, 60_000, 300_000, 600_000, 1_800_000] as const
export type IdleUnloadMs = (typeof IDLE_UNLOAD_OPTIONS_MS)[number]
/** Default idle unload: ten minutes, so a warm server does not hold its model forever. */
export const DEFAULT_IDLE_UNLOAD_MS: IdleUnloadMs = 600_000

/**
 * Resolve a stored idle-unload setting (number or numeric string) to one of
 * the offered delays. Anything else — including a missing value — falls
 * back to the ten-minute default, so a hand-edited config cannot wedge the warm
 * server with an arbitrary delay.
 */
export function normalizeIdleUnloadMs(value: unknown): IdleUnloadMs {
  const ms = typeof value === 'number'
    ? value
    : typeof value === 'string'
      ? Number(value.trim())
      : Number.NaN
  return (IDLE_UNLOAD_OPTIONS_MS as readonly number[]).includes(ms)
    ? ms as IdleUnloadMs
    : DEFAULT_IDLE_UNLOAD_MS
}

/** Canonical values accepted for the dictation shortcut mode setting. */
export const DICTATION_MODE_OPTIONS = ['toggle', 'push-to-talk'] as const
export type DictationMode = (typeof DICTATION_MODE_OPTIONS)[number]

/**
 * Resolve a stored dictation-mode setting. Only the exact opt-in value
 * 'push-to-talk' enables hold-to-talk; anything else (including a missing
 * value) keeps the historical press-to-toggle behaviour, so an unknown
 * stored string can never change how the shortcut feels by surprise.
 */
export function normalizeDictationMode(value: unknown): DictationMode {
  return typeof value === 'string' && value.trim() === 'push-to-talk' ? 'push-to-talk' : 'toggle'
}

/** Silence lengths offered for the automatic stop, in seconds; 0 is off (the default). */
export const SILENCE_STOP_OPTIONS_SECONDS = [0, 1, 2, 3, 5] as const
export type SilenceStopSeconds = (typeof SILENCE_STOP_OPTIONS_SECONDS)[number]
/** Default silence stop: off, so recording behaviour is unchanged until opted in. */
export const DEFAULT_SILENCE_STOP_SECONDS: SilenceStopSeconds = 0

/**
 * Resolve a stored silence-stop setting (number or numeric string) to one of
 * the offered lengths. Anything else — including a missing value — falls
 * back to off, so a hand-edited config cannot stop recordings by surprise.
 */
export function normalizeSilenceStopSeconds(value: unknown): SilenceStopSeconds {
  const seconds = typeof value === 'number'
    ? value
    : typeof value === 'string'
      ? Number(value.trim())
      : Number.NaN
  return (SILENCE_STOP_OPTIONS_SECONDS as readonly number[]).includes(seconds)
    ? seconds as SilenceStopSeconds
    : DEFAULT_SILENCE_STOP_SECONDS
}

/** Canonical values accepted for the automatic read-after-insert setting. */
export const AUTO_READ_AFTER_INSERT_OPTIONS = ['off', 'on'] as const
export type AutoReadAfterInsertMode = (typeof AUTO_READ_AFTER_INSERT_OPTIONS)[number]

/**
 * Resolve a stored automatic read-after-insert setting. Only the exact
 * opt-in value 'on' enables the automatic reading; anything else
 * (including a missing value) keeps insertion silent, so an unknown
 * stored string can never start speaking a transcript by surprise.
 */
export function normalizeAutoReadAfterInsert(value: unknown): AutoReadAfterInsertMode {
  return typeof value === 'string' && value.trim() === 'on' ? 'on' : 'off'
}

/** Canonical values accepted for the automatic assistant-reply reading setting. */
export const AUTO_READ_ASSISTANT_REPLIES_OPTIONS = ['off', 'on'] as const
export type AutoReadAssistantRepliesMode = (typeof AUTO_READ_ASSISTANT_REPLIES_OPTIONS)[number]

/**
 * Resolve a stored automatic assistant-reply reading setting. Only the exact
 * opt-in value 'on' enables the automatic reading; anything else (including
 * a missing value) keeps replies silent until Listen is clicked, so an
 * unknown stored string can never start speaking a reply by surprise.
 */
export function normalizeAutoReadAssistantReplies(value: unknown): AutoReadAssistantRepliesMode {
  return typeof value === 'string' && value.trim() === 'on' ? 'on' : 'off'
}

/** Texts read-aloud may read: the composer draft, assistant replies, or both (the default). */
export const READ_ALOUD_SCOPE_OPTIONS = ['both', 'draft', 'assistant'] as const
export type ReadAloudScope = (typeof READ_ALOUD_SCOPE_OPTIONS)[number]

/**
 * Resolve a stored read-aloud scope setting to one of the offered scopes.
 * Anything else — including a missing value — falls back to 'both', so a
 * hand-edited config cannot hide every Listen surface by surprise.
 */
export function normalizeReadAloudScope(value: unknown): ReadAloudScope {
  if (typeof value !== 'string') return 'both'
  const trimmed = value.trim()
  return (READ_ALOUD_SCOPE_OPTIONS as readonly string[]).includes(trimmed)
    ? trimmed as ReadAloudScope
    : 'both'
}

export type VoiceCliErrorCode =
  | 'not-configured'
  | 'cli-missing'
  | 'cli-failed'
  | 'catalog-missing'
  | 'model-missing'
  | 'backend-unavailable'
  | 'invalid-audio'
  | 'audio-too-long'
  | 'text-too-long'
  | 'empty'
  | 'busy'
  | 'timeout'
  | 'cancelled'
  | 'download-unavailable'
  | 'download-busy'
  | 'insufficient-disk-space'
  | 'model-active'
  | 'unknown-package'
  | 'invalid-request'
  | 'request-too-large'
  | 'forbidden'
  | 'method-not-allowed'
  | 'config-unavailable'
  | 'config-save-failed'
  | 'internal'

export interface ApiError {
  ok: false
  error: {
    code: VoiceCliErrorCode
    message?: string
  }
}

export interface TranscribeSuccess {
  ok: true
  text: string
}

export type TranscribeResponse = TranscribeSuccess | ApiError

export interface ModelView {
  id: string
  family: string
  familyName: string
  label: string
  precision: string
  sizeBytes: number | null
  languages: string[]
  /** True when the model accepts an explicit language request option. */
  acceptsLanguage: boolean
  status: string
  /**
   * Built-in voices the spec declares for a reading (TTS) model, in spec
   * order. Empty for speech-recognition and speech-detection models, and
   * for reading models whose voice is baked into the weights (Piper).
   */
  voices: string[]
  /** The model's own default voice for reading models, or empty when none is declared. */
  defaultVoice: string
}

export interface BackendView {
  id: string
  label: string
  deviceName: string
}

export interface CliView {
  state: 'not-configured' | 'missing' | 'error' | 'ready'
  version?: string
  backends?: string[]
  error?: 'spawn-failed' | 'timeout' | 'bad-output'
}

/** A verified audio.cpp program found automatically by the Host. */
export interface DetectedCliView {
  path: string
  version: string
}

export interface CatalogView {
  state: 'missing' | 'ready'
}

/**
 * Why in-app downloads cannot start. `python-missing` is reported only when
 * the Python manager script is present but no Python is usable and no native
 * manager was found; `manager-missing` covers every other absence.
 */
export type ManagerUnavailableReason = 'python-missing' | 'manager-missing' | 'no-catalog'

export type ManagerKindView = 'native' | 'python'

export interface ManagerView {
  state: 'ready' | 'unavailable'
  reason?: ManagerUnavailableReason
  pythonVersion?: string
  /**
   * Which manager a download would run through, when one was located by the
   * existing probe — including the path below when the located file is the
   * missing link (a script or program that does not exist yet).
   */
  kind?: ManagerKindView
  /** Resolved native manager program or Python manager script path. */
  path?: string
  /**
   * Interpreter that answered the Python version probe: the configured path
   * when one is set, otherwise the command name that worked (`python`, …).
   */
  pythonPath?: string
}

export interface DownloadView {
  state: 'idle' | 'running' | 'done' | 'failed' | 'cancelled'
  packageId?: string
  label?: string
  downloadedBytes?: number
  totalBytes?: number
  percent?: number
  error?: 'download-failed' | 'timeout' | 'cancelled' | 'unknown-package' | 'busy' | 'unavailable' | 'spawn-failed'
}

export type SetupIssue = 'none' | 'cli' | 'catalog' | 'model' | 'backend'

/**
 * Snapshot of the optional persistent audio.cpp server. 'off' mirrors the
 * setting; the other states describe the child the Host holds right now
 * ('stopped' = enabled but not started yet, 'failed' = cooling down after a
 * failure and using one-shot transcription meanwhile).
 */
export interface ServerView {
  state: 'off' | 'stopped' | 'starting' | 'ready' | 'failed'
}

export interface VoiceCliStatus {
  /** Plugin version (see PLUGIN_VERSION); named first in the copyable diagnostic. */
  pluginVersion: string
  settings: VoiceCliSettings
  editable: boolean
  maxDurationSeconds: number
  /** Resolved silence-stop length in seconds; 0 means the automatic stop is off. */
  silenceStopSeconds: number
  /** Installed speech-detection (VAD) package id the Host would trim with, or empty when none is installed. */
  vadModelId: string
  /** Downloadable speech-detection packages (the catalog default per VAD family) while none is installed. */
  vadDownloads: ModelView[]
  /** Persistent-server snapshot (see ServerView); never starts the server by itself. */
  server: ServerView
  cli: CliView
  catalog: CatalogView
  /**
   * Automatic-detection suggestion, present only while no program path is
   * configured. It is a proposal for the settings field, not a saved setting
   * by itself; the settings page saves it automatically like any other
   * change it shows.
   */
  detectedCli?: DetectedCliView
  /** Effective installed model id, or empty when none can be used. */
  modelId: string
  /** True while the automatic model choice is active. */
  autoModel: boolean
  models: ModelView[]
  /**
   * Effective installed reading-voice (TTS) package id, resolved exactly
   * like `modelId` but against the reading catalog: the explicitly chosen
   * voice when installed, otherwise the automatic pick. Empty when no
   * reading voice can be used yet.
   */
  ttsModelId: string
  /** True while the automatic reading-voice choice is active. */
  ttsAutoModel: boolean
  /** Installed, text-only reading voices (see the TTS catalog rules). */
  ttsModels: ModelView[]
  /** Default downloadable reading voice per TTS family while none is installed. */
  ttsDownloads: ModelView[]
  languages: string[]
  backends: BackendView[]
  activeBackend: BackendView | null
  manager: ManagerView
  downloads: ModelView[]
  download: DownloadView
  /**
   * Free bytes on the volume holding the models folder, or null when it
   * cannot be measured. Lets the settings page warn before a download that
   * would not fit; the Host re-checks the same figure before spawning the
   * model manager.
   */
  modelsRootFreeBytes: number | null
  /**
   * Models folder actually used: the configured folder resolved, or the
   * default beside the program. Empty when neither can be derived (no
   * folder configured and no program path).
   */
  modelsRootResolved: string
  ready: boolean
  setupIssue: SetupIssue
}

/** One navigable drive/root shown by the program picker. */
export interface PickerRoot {
  name: string
  path: string
}

/** One folder or executable in the program picker. */
export interface PickerEntry {
  name: string
  path: string
  kind: 'directory' | 'file'
}

/** One folder level returned for the in-app audio.cpp program chooser. */
export interface PickerListing {
  path: string
  parent: string | null
  home: string
  roots: PickerRoot[]
  entries: PickerEntry[]
  truncated: boolean
}

/** Result of asking the Host to open its native file dialog for the program. */
export type NativeProgramPick =
  | { outcome: 'picked'; path: string }
  | { outcome: 'cancelled' }
  | { outcome: 'unavailable' }

/** Outcome of an on-demand automatic search for the audio.cpp program. */
export type CliDetectOutcome =
  | { outcome: 'found'; path: string; version: string }
  | { outcome: 'not-found' }

export type CliDetectResponse = ({ ok: true } & CliDetectOutcome) | ApiError

export type ConfigSaveRequest = Partial<Record<SettingsKey, string>>

/** One read-aloud request: the plain text to synthesize locally. */
export interface SpeakRequest {
  text: string
}

export type ConfigSaveResponse = { ok: true } | ApiError
export type DownloadStartResponse = { ok: true } | ApiError
export type DownloadCancelResponse = { ok: true; cancelled: boolean } | ApiError
export type ModelRemoveResponse = { ok: true; freedBytes: number } | ApiError

export function isApiError(value: unknown): value is ApiError {
  if (typeof value !== 'object' || value === null) return false
  const record = value as { ok?: unknown; error?: unknown }
  if (record.ok !== false || typeof record.error !== 'object' || record.error === null) return false
  return typeof (record.error as { code?: unknown }).code === 'string'
}
