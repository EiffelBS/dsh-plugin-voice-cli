/**
 * Wire contract shared by the Host plugin and the browser half.
 * This module is intentionally free of Node and browser APIs.
 */

export const PACKAGE_NAME = 'dsh-plugin-voice-cli'
export const API_PREFIX = '/api/voice-cli'

/** Longest recording the Host accepts or the Client records. */
export const MAX_RECORDING_SECONDS = 120
/** Raw HTTP upload bound for one WAV recording. */
export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024
/** Wire format produced by the browser capture pipeline. */
export const AUDIO_SAMPLE_RATE = 16000
/** Longest configuration value accepted by the Host. */
export const MAX_PATH_LENGTH = 2048

export const SETTINGS_KEYS = [
  'cliPath',
  'modelsRoot',
  'model',
  'backend',
  'language',
  'pythonPath',
  'modelManagerPath',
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
  | 'empty'
  | 'busy'
  | 'timeout'
  | 'cancelled'
  | 'download-unavailable'
  | 'download-busy'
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

export interface ManagerView {
  state: 'ready' | 'unavailable'
  reason?: ManagerUnavailableReason
  pythonVersion?: string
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

export interface VoiceCliStatus {
  settings: VoiceCliSettings
  editable: boolean
  maxDurationSeconds: number
  cli: CliView
  catalog: CatalogView
  /**
   * Automatic-detection suggestion, present only while no program path is
   * configured. It is a proposal for the settings field, not a saved setting:
   * dictation still requires saving it.
   */
  detectedCli?: DetectedCliView
  /** Effective installed model id, or empty when none can be used. */
  modelId: string
  /** True while the automatic model choice is active. */
  autoModel: boolean
  models: ModelView[]
  languages: string[]
  backends: BackendView[]
  activeBackend: BackendView | null
  manager: ManagerView
  downloads: ModelView[]
  download: DownloadView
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

export type ConfigSaveResponse = { ok: true } | ApiError
export type DownloadStartResponse = { ok: true } | ApiError
export type DownloadCancelResponse = { ok: true; cancelled: boolean } | ApiError

export function isApiError(value: unknown): value is ApiError {
  if (typeof value !== 'object' || value === null) return false
  const record = value as { ok?: unknown; error?: unknown }
  if (record.ok !== false || typeof record.error !== 'object' || record.error === null) return false
  return typeof (record.error as { code?: unknown }).code === 'string'
}
