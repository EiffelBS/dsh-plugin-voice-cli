/** Bundle configuration page: audio.cpp path, model choice, language, backend, downloads. */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import {
  DICTATION_MODE_OPTIONS,
  IDLE_UNLOAD_OPTIONS_MS,
  RECORDING_DURATION_OPTIONS,
  SETTINGS_KEYS,
  SILENCE_STOP_OPTIONS_SECONDS,
  normalizeAutoReadAssistantReplies,
  normalizeAutoReadAfterInsert,
  normalizeDictationMode,
  normalizeIdleUnloadMs,
  normalizeMaxDurationSeconds,
  normalizePersistentServer,
  normalizeReadAloudScope,
  normalizeSilenceStopSeconds,
  type BackendView,
  type ConfigSaveRequest,
  type ManagerUnavailableReason,
  type ModelView,
  type SettingsKey,
  type VoiceCliSettings,
  type VoiceCliStatus,
} from '../protocol.ts'
import { cancelDownload, detectCli, failureCode, fetchStatus, pickProgramFile, removeModel, saveSettings, startDownload } from './api.ts'
import { copyTextToClipboard } from './controls.ts'
import { buildDiagnosticReport } from './diagnostic.ts'
import { CopyIcon, FileIcon, FolderIcon, PasteIcon, StarIcon } from './icons.tsx'
import {
  buildGuidedInstallPrompt,
  clientOsFromNavigator,
  type GuidedInstallTopic,
} from './install-guidance.ts'
import { groupModelsByFamily, readingVoicePatch, speechModelPatch } from './model-selection.ts'
import {
  AUDIO_CPP_CREATOR_AVATAR_URL,
  AUDIO_CPP_CREATOR_NAME,
  AUDIO_CPP_LATEST_RELEASE_URL,
  AUDIO_CPP_REPO_URL,
  VOICE_CLI_REPO_URL,
} from './links.ts'
import { ProgramPicker } from './ProgramPicker.tsx'
import { CLIENT_CSS } from './styles.ts'
import type { Translate } from './VoiceButton.tsx'

export interface SettingsPageProps {
  t?: Translate
  view?: string
  /** Active DSH locale id, used for native language names. */
  getLocaleId?: () => string
  /** Open DSH's built-in keyboard shortcuts dialog; returns whether it was opened. */
  openShortcuts?: () => boolean
  /** DSH's adaptive directory picker rendered by the slot renderer. */
  renderFactorySlot?: RenderDirectoryPicker
  /** Whether DSH registered its adaptive directory picker factory. */
  canBrowseDirectories?: () => boolean
  /**
   * Open a new DSH session with `prompt` as its unsent draft, for a guided
   * prerequisite installation. Returns false when this DSH composition has
   * no session opener; the settings page then offers the same prompt as
   * copyable text instead of a dead button.
   */
  startGuidedSession?: (prompt: string) => boolean
}

type Notice = { tone: 'ok' | 'info' | 'error'; key: string; model?: string; params?: Record<string, string> }
type PathField = 'cliPath' | 'modelsRoot'
type PathNotice = { field: PathField; key: string }
type DetectNotice = { tone: 'ok' | 'info' | 'error'; key: string; version?: string }

/** Typing pause after which a text/path field saves without waiting for blur. */
const TEXT_SAVE_DEBOUNCE_MS = 600

/**
 * Human-readable byte size for model footprints and free space: the number
 * a person decides with, shown with its unit. Binary units, one decimal.
 */
export function formatByteSize(bytes: number, localeId: string): string {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'] as const
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const amount = unit === 0
    ? String(Math.round(value))
    : new Intl.NumberFormat(localeId, { maximumFractionDigits: 1 }).format(value)
  return `${amount} ${units[unit]}`
}

/** Owner conversation passed to DSH's `directory.browser` Component Factory. */
export interface DirectoryPickerOwnerProps {
  open: boolean
  busy: boolean
  onPicked: (path: string) => void
  onCancel: () => void
  onError: (message: string) => void
}

export type RenderDirectoryPicker = (
  name: 'directory.browser',
  props: DirectoryPickerOwnerProps,
  options?: { fallback?: ReactNode },
) => ReactNode

function normalizeClipboardPath(input: string): string {
  const trimmed = input.trim()
  if (trimmed.length >= 2) {
    const first = trimmed[0]
    const last = trimmed[trimmed.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) return trimmed.slice(1, -1).trim()
  }
  return trimmed
}

function fallbackTranslate(key: string): string {
  return key
}

function normalizeSettings(settings: VoiceCliSettings): VoiceCliSettings {
  return {
    cliPath: settings.cliPath.trim(),
    modelsRoot: settings.modelsRoot.trim(),
    model: settings.model.trim(),
    backend: settings.backend.trim() || 'auto',
    language: settings.language.trim() || 'auto',
    pythonPath: settings.pythonPath.trim(),
    modelManagerPath: settings.modelManagerPath.trim(),
    maxDurationSeconds: String(normalizeMaxDurationSeconds(settings.maxDurationSeconds)),
    persistentServer: normalizePersistentServer(settings.persistentServer),
    idleUnloadMs: String(normalizeIdleUnloadMs(settings.idleUnloadMs)),
    dictationMode: normalizeDictationMode(settings.dictationMode),
    silenceStopSeconds: String(normalizeSilenceStopSeconds(settings.silenceStopSeconds)),
    ttsModel: settings.ttsModel.trim(),
    ttsVoice: settings.ttsVoice.trim(),
    ttsLanguage: settings.ttsLanguage.trim() || 'auto',
    autoReadAfterInsert: normalizeAutoReadAfterInsert(settings.autoReadAfterInsert),
    autoReadAssistantReplies: normalizeAutoReadAssistantReplies(settings.autoReadAssistantReplies),
    readAloudScope: normalizeReadAloudScope(settings.readAloudScope),
  }
}

function initialDraft(status: VoiceCliStatus): VoiceCliSettings {
  let draft = status.settings
  if (draft.model !== '' && status.models.length > 0 && status.modelId === '') {
    draft = { ...draft, model: '' }
  }
  if (draft.ttsModel !== '' && status.ttsModels.length > 0 && status.ttsModelId === '') {
    draft = { ...draft, ttsModel: '' }
  }
  // A stored voice/language from another reading model must not reach the
  // draft: only values the effective reading model declares survive.
  const draftTtsModel = draft.ttsModel !== ''
    ? status.ttsModels.find(model => model.id === draft.ttsModel)
    : status.ttsModels.find(model => model.id === status.ttsModelId)
  if (draftTtsModel === undefined) {
    if (draft.ttsVoice !== '') draft = { ...draft, ttsVoice: '' }
  } else {
    if (draft.ttsVoice !== '' && !draftTtsModel.voices.includes(draft.ttsVoice)) {
      draft = { ...draft, ttsVoice: '' }
    }
    if (draft.ttsLanguage !== 'auto' && draft.ttsLanguage !== ''
      && draftTtsModel.languages.length > 0 && !draftTtsModel.languages.includes(draft.ttsLanguage)) {
      draft = { ...draft, ttsLanguage: 'auto' }
    }
  }
  // Offer the first verified program the Host found while the saved path is
  // empty. The field stays editable; the automatic save applies it like any
  // other change (see the first-ready-render save below).
  if (draft.cliPath === '' && status.detectedCli !== undefined) {
    draft = { ...draft, cliPath: status.detectedCli.path }
  }
  return draft
}

function managerUnavailableKey(reason: ManagerUnavailableReason | undefined): string {
  switch (reason) {
    case 'python-missing':
      return 'settings.downloadUnavailablePython'
    case 'no-catalog':
      return 'settings.downloadUnavailableCatalog'
    default:
      return 'settings.downloadUnavailableManager'
  }
}

function backendLabel(backend: BackendView): string {
  return backend.deviceName === '' ? backend.label : `${backend.label} (${backend.deviceName})`
}

/** Value fingerprint of the status a diagnostic snapshot was copied from. */
function diagnosticStatusFingerprint(status: VoiceCliStatus): string {
  return JSON.stringify([
    status.pluginVersion, status.ready, status.setupIssue, status.cli.state, status.catalog.state,
    status.modelId, status.models.length, status.downloads.length,
    status.ttsModelId, status.ttsModels.length, status.ttsDownloads.length,
    status.manager.state, status.manager.reason ?? '', status.settings.cliPath, status.modelsRootResolved,
  ])
}

function languageLabel(code: string, localeId: string): string {
  const normalized = code.replace(/_/g, '-')
  try {
    const names = new Intl.DisplayNames([localeId], { type: 'language', fallback: 'code' })
    const raw = names.of(normalized)
    if (raw !== undefined && raw !== '' && raw.toLowerCase() !== normalized.toLowerCase()) {
      const capitalized = raw.charAt(0).toLocaleUpperCase(localeId) + raw.slice(1)
      return `${capitalized} (${code})`
    }
  } catch {
    // Unknown or non-BCP-47 labels stay readable as their original code.
  }
  return code.toUpperCase()
}

/** Render the plugin's own settings card in the Plugins page bundle detail view. */
export function SettingsPage(props: SettingsPageProps): ReactNode {
  const t: Translate = typeof props.t === 'function' ? props.t : fallbackTranslate
  const view = props.view ?? 'page'
  const [status, setStatus] = useState<VoiceCliStatus | null>(null)
  const [draft, setDraft] = useState<VoiceCliSettings | null>(null)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [saving, setSaving] = useState(false)
  const [saveNotice, setSaveNotice] = useState<Notice | null>(null)
  const [shortcutOpenFailed, setShortcutOpenFailed] = useState(false)
  const [pathNotice, setPathNotice] = useState<PathNotice | null>(null)
  const [detectBusy, setDetectBusy] = useState(false)
  const [detectNotice, setDetectNotice] = useState<DetectNotice | null>(null)
  const [programPickerOpen, setProgramPickerOpen] = useState(false)
  const [programPickerBusy, setProgramPickerBusy] = useState(false)
  const [browseTarget, setBrowseTarget] = useState<'modelsRoot' | null>(null)
  const [downloadId, setDownloadId] = useState('')
  const [ttsDownloadId, setTtsDownloadId] = useState('')
  const [downloadBusy, setDownloadBusy] = useState(false)
  const [downloadNotice, setDownloadNotice] = useState<Notice | null>(null)
  const [removeConfirmId, setRemoveConfirmId] = useState('')
  const [removeBusyId, setRemoveBusyId] = useState('')
  const [removeNotice, setRemoveNotice] = useState<Notice | null>(null)
  const [diagnosticText, setDiagnosticText] = useState('')
  const [diagnosticNotice, setDiagnosticNotice] = useState<'copied' | 'failed' | null>(null)
  const [diagnosticFingerprint, setDiagnosticFingerprint] = useState('')
  // Guided-installation feedback, one topic at a time: the notice beside the
  // button that was clicked, plus the prompt text itself when no session
  // could be opened and the user pastes it into a new chat manually.
  const [guidedNotice, setGuidedNotice] = useState<{ topic: GuidedInstallTopic; tone: 'ok' | 'info'; key: string } | null>(null)
  const [guidedFallback, setGuidedFallback] = useState<{ topic: GuidedInstallTopic; text: string } | null>(null)
  const diagnosticSectionRef = useRef<HTMLElement | null>(null)
  const diagnosticCopyRef = useRef<HTMLButtonElement | null>(null)
  // Synchronous mirrors of the latest status/draft for the save loop: state
  // updates are asynchronous, but a burst of changes must compute each patch
  // from the newest values, never from a stale render.
  const statusRef = useRef<VoiceCliStatus | null>(null)
  const draftRef = useRef<VoiceCliSettings | null>(null)
  const saveTimerRef = useRef<number | null>(null)
  const saveRunningRef = useRef(false)
  const downloadRunningRef = useRef(false)
  const unmountedRef = useRef(false)
  const initialSyncDoneRef = useRef(false)
  const previousDownloadState = useRef<string>('idle')
  // Package id of a speech-detection download started from the silence-stop
  // field: finishing it must not select it as the speech-recognition model.
  const vadDownloadRef = useRef<string>('')
  // Package id of a reading-voice download: finishing it selects it as the
  // reading voice (never as the speech-recognition model).
  const ttsDownloadRef = useRef<string>('')
  const baseId = useId()
  const localeId = ((): string => {
    try {
      const value = props.getLocaleId?.()
      return typeof value === 'string' && value !== '' ? value : 'en'
    } catch {
      return 'en'
    }
  })()

  const refresh = useCallback(async (force: boolean, preserveDraft: boolean, signal?: AbortSignal): Promise<VoiceCliStatus | undefined> => {
    try {
      const next = await fetchStatus(force, signal)
      statusRef.current = next
      downloadRunningRef.current = next.download.state === 'running'
      setStatus(next)
      setLoadState('ready')
      if (!preserveDraft) setDetectNotice(null)
      // A preserved draft is kept verbatim (the user may be typing through a
      // background refresh); a fresh draft comes from initialDraft, whose
      // own cleanups are then saved like any other change.
      const nextDraft = preserveDraft && draftRef.current !== null ? draftRef.current : initialDraft(next)
      draftRef.current = nextDraft
      setDraft(nextDraft)
      setDownloadId(previous => (next.downloads.some(option => option.id === previous) ? previous : (next.downloads[0]?.id ?? '')))
      setTtsDownloadId(previous => (next.ttsDownloads.some(option => option.id === previous) ? previous : (next.ttsDownloads[0]?.id ?? '')))
      return next
    } catch (error) {
      if (typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError') return undefined
      if (!preserveDraft) setLoadState('error')
      return undefined
    }
  }, [])

  /**
   * Replace the draft everywhere at once: the ref is what the save loop and
   * the dependent-reset patches read synchronously, the state re-renders.
   */
  const applyDraft = useCallback((next: VoiceCliSettings): void => {
    draftRef.current = next
    setDraft(next)
  }, [])

  const clearSaveTimer = useCallback((): void => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
  }, [])

  /**
   * The one save pipeline. Every change — selector picks, typed paths after
   * their debounce, blur flushes, programmatic picks — lands here with the
   * full normalized draft, and only the keys that differ from the last
   * saved Host status travel as the patch (the same diff the old manual
   * Save sent, dependent resets included via updateField). Saves are
   * serialized: while one is in flight, further edits only move the draft,
   * and the loop picks them up as the next patch. A successful save reads
   * the fresh Host status back, exactly as the manual Save did, so every
   * action that depends on saved settings sees current values. A failed
   * save restores the previously saved values for the keys it carried
   * (unless the user already changed them again) and shows the error:
   * the page never claims a value is saved when it is not.
   */
  const runSaveLoop = useCallback(async (): Promise<void> => {
    if (saveRunningRef.current) return
    saveRunningRef.current = true
    setSaving(true)
    try {
      for (;;) {
        if (unmountedRef.current) return
        const status = statusRef.current
        const draft = draftRef.current
        if (status === null || draft === null || !status.editable) return
        // The Host refuses config saves while a download runs: keep the
        // edits pending (the footer says so) and flush when it ends.
        if (downloadRunningRef.current) return
        const normalized = normalizeSettings(draft)
        const patch: ConfigSaveRequest = {}
        for (const key of SETTINGS_KEYS) {
          if (normalized[key] !== status.settings[key]) patch[key] = normalized[key]
        }
        if (Object.keys(patch).length === 0) return
        const attemptedRaw = draft
        setSaveNotice(null)
        try {
          await saveSettings(patch)
        } catch (error) {
          if (unmountedRef.current) return
          if (failureCode(error) === 'download-busy') {
            // A download started between the check above and the POST: the
            // choice stays in the draft and is flushed when it ends.
            return
          }
          const current = draftRef.current
          if (current !== null) {
            const restored = { ...current }
            for (const key of Object.keys(patch) as SettingsKey[]) {
              if (current[key] === attemptedRaw[key] || current[key] === normalized[key]) {
                restored[key] = status.settings[key]
              }
            }
            applyDraft(restored)
          }
          setSaveNotice({ tone: 'error', key: 'settings.saveFailed' })
          return
        }
        if (unmountedRef.current) return
        const next = await refresh(true, true)
        if (unmountedRef.current) return
        const current = draftRef.current
        if (current !== null) {
          // Adopt the saved values for keys untouched since the attempt;
          // keys edited in flight keep the user's newer draft values and
          // are picked up by the next loop pass.
          const savedValues = next !== undefined ? next.settings : { ...status.settings, ...patch }
          const reconciled = { ...current }
          for (const key of SETTINGS_KEYS) {
            if (current[key] === attemptedRaw[key] || current[key] === normalized[key]) {
              reconciled[key] = savedValues[key]
            }
          }
          if (next === undefined) {
            // The save landed but the fresh status could not be read: keep
            // the attempted values as the locally known saved baseline
            // until the next successful refresh replaces them.
            const baseline = { ...status, settings: { ...status.settings, ...patch } }
            statusRef.current = baseline
            setStatus(baseline)
          }
          applyDraft(reconciled)
        }
        setSaveNotice({ tone: 'ok', key: 'settings.saved' })
        // A text edit made while this save was in flight has its own
        // debounce timer; let it fire instead of persisting a half-typed
        // value right now.
        if (saveTimerRef.current !== null) return
        // Otherwise loop: edits made in flight become the next patch.
      }
    } finally {
      saveRunningRef.current = false
      if (!unmountedRef.current) setSaving(false)
    }
  }, [applyDraft, refresh])

  /** Save pending changes now (selectors already saved stay saved). */
  const flushSave = useCallback((): void => {
    clearSaveTimer()
    if (saveRunningRef.current || unmountedRef.current) return
    if (downloadRunningRef.current) return
    void runSaveLoop()
  }, [clearSaveTimer, runSaveLoop])

  /** Save typed text/paths after a short pause, coalescing keystrokes. */
  const scheduleDeferredSave = useCallback((): void => {
    clearSaveTimer()
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null
      flushSave()
    }, TEXT_SAVE_DEBOUNCE_MS)
  }, [clearSaveTimer, flushSave])

  useEffect(() => () => {
    unmountedRef.current = true
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
  }, [])

  // The draft prepared by initialDraft on load (the detected program while
  // none is saved, a stale saved model/voice cleaned up) already differs
  // from the saved settings before the user touches anything. With no Save
  // button left, that difference would sit pending forever, so the first
  // ready render schedules the same deferred save a typed field gets.
  useEffect(() => {
    if (initialSyncDoneRef.current || status === null || draft === null) return
    initialSyncDoneRef.current = true
    if (!status.editable) return
    const normalized = normalizeSettings(draft)
    if (SETTINGS_KEYS.some(key => normalized[key] !== status.settings[key])) {
      scheduleDeferredSave()
    }
  }, [draft, scheduleDeferredSave, status])

  useEffect(() => {
    const controller = new AbortController()
    void refresh(true, false, controller.signal)
    return () => { controller.abort() }
  }, [refresh])

  const downloadState = status?.download.state ?? 'idle'

  useEffect(() => {
    if (downloadState !== 'running') return
    const timer = window.setInterval(() => { void refresh(true, true) }, 900)
    return () => { window.clearInterval(timer) }
  }, [downloadState, refresh])

  useEffect(() => {
    const current = status?.download.state ?? 'idle'
    const previous = previousDownloadState.current
    previousDownloadState.current = current
    if (previous !== 'running') return
    if (current === 'done') {
      const finished = status?.download
      const packageId = finished?.packageId ?? ''
      const modelLabel = finished?.label ?? packageId
      if (packageId !== '' && packageId === ttsDownloadRef.current) {
        ttsDownloadRef.current = ''
        vadDownloadRef.current = ''
        const currentDraft = draftRef.current
        if (currentDraft !== null) applyDraft({ ...currentDraft, ttsModel: packageId, ttsVoice: '' })
        setDownloadNotice({ tone: 'ok', key: 'settings.ttsDownloadDone', model: modelLabel })
      } else if (packageId !== '' && packageId === vadDownloadRef.current) {
        vadDownloadRef.current = ''
        ttsDownloadRef.current = ''
        setDownloadNotice({ tone: 'ok', key: 'settings.silenceStopVadReady', model: modelLabel })
      } else {
        vadDownloadRef.current = ''
        ttsDownloadRef.current = ''
        const currentDraft = draftRef.current
        if (packageId !== '' && currentDraft !== null) applyDraft({ ...currentDraft, model: packageId })
        setDownloadNotice({ tone: 'ok', key: 'settings.downloadDone', model: modelLabel })
      }
    } else if (current === 'failed') {
      vadDownloadRef.current = ''
      ttsDownloadRef.current = ''
      setDownloadNotice({ tone: 'error', key: 'settings.downloadFailed' })
    } else if (current === 'cancelled') {
      vadDownloadRef.current = ''
      ttsDownloadRef.current = ''
      setDownloadNotice({ tone: 'info', key: 'settings.downloadCancelled' })
    }
    // The download that blocked saves is over: apply the selection the
    // finished download just made, plus anything typed/changed meanwhile.
    flushSave()
  }, [applyDraft, flushSave, status?.download.state])

  const normalizedDraft = useMemo(() => (draft === null ? null : normalizeSettings(draft)), [draft])
  // Normalized draft versus the last saved Host settings. With automatic
  // saving this no longer means "forgot to click Save": it means not saved
  // yet — a typing pause, a save in flight, or a running download.
  const dirty = normalizedDraft !== null && status !== null
    && SETTINGS_KEYS.some(key => normalizedDraft[key] !== status.settings[key])

  const draftModel = useMemo((): ModelView | undefined => {
    if (status === null || draft === null) return undefined
    if (draft.model !== '') return status.models.find(model => model.id === draft.model)
    return status.autoModel ? status.models.find(model => model.id === status.modelId) : undefined
  }, [status, draft])

  const draftTtsModel = useMemo((): ModelView | undefined => {
    if (status === null || draft === null) return undefined
    if (draft.ttsModel !== '') return status.ttsModels.find(model => model.id === draft.ttsModel)
    return status.ttsAutoModel ? status.ttsModels.find(model => model.id === status.ttsModelId) : undefined
  }, [status, draft])

  const ttsModelGroups = useMemo(() => (status === null ? [] : groupModelsByFamily(status.ttsModels)), [status])

  const availableLanguages = useMemo(() => {
    if (draftModel === undefined || !draftModel.acceptsLanguage) return []
    return draftModel.languages
  }, [draftModel])

  const languageOptions = useMemo(() => {
    const options = availableLanguages.map(code => ({ code, label: languageLabel(code, localeId) }))
    options.sort((a, b) => a.label.localeCompare(b.label, localeId))
    return options
  }, [availableLanguages, localeId])

  const modelGroups = useMemo(() => (status === null ? [] : groupModelsByFamily(status.models)), [status])

  const loadAgain = useCallback((): void => {
    setLoadState('loading')
    void refresh(true, false)
  }, [refresh])

  /**
   * Apply one field change to the draft, dependent resets included, then
   * save through the one pipeline: selectors/toggles at once, typed
   * text/paths (`deferred`) after the typing pause or on blur. Complete
   * values from a picker, a paste, or detection save at once too.
   */
  const updateField = useCallback((key: SettingsKey, value: string, deferred = false): void => {
    setSaveNotice(null)
    if (key === 'cliPath') setDetectNotice(null)
    const previous = draftRef.current
    if (previous === null) return
    const next = { ...previous, [key]: value }
    // Dependent values (language, built-in voice, reading language) follow
    // the same resets as the quick options popup: see model-selection.ts.
    const currentStatus = statusRef.current
    if (key === 'model' && currentStatus !== null) Object.assign(next, speechModelPatch(currentStatus, value, next.language))
    if (key === 'ttsModel' && currentStatus !== null) Object.assign(next, readingVoicePatch(currentStatus, value, next.ttsVoice, next.ttsLanguage))
    applyDraft(next)
    if (deferred) scheduleDeferredSave()
    else flushSave()
  }, [applyDraft, flushSave, scheduleDeferredSave])

  const handleSubmit = useCallback((event: FormEvent<HTMLFormElement>): void => {
    // No Save button any more: Enter inside a text field flushes its
    // pending value instead of submitting anything.
    event.preventDefault()
    flushSave()
  }, [flushSave])

  const startPackageDownload = useCallback(async (packageId: string): Promise<void> => {
    if (packageId === '' || downloadBusy || status === null) return
    setDownloadBusy(true)
    setDownloadNotice(null)
    try {
      await startDownload(packageId)
      await refresh(true, true)
    } catch (error) {
      vadDownloadRef.current = ''
      ttsDownloadRef.current = ''
      const code = failureCode(error)
      let key = 'settings.downloadFailed'
      let params: Record<string, string> | undefined
      if (code === 'download-busy') key = 'settings.downloadAlreadyRunning'
      else if (code === 'insufficient-disk-space') {
        // The Host refused before starting; explain with the sizes it had.
        const option = status.downloads.find(candidate => candidate.id === packageId)
          ?? status.vadDownloads.find(candidate => candidate.id === packageId)
          ?? status.ttsDownloads.find(candidate => candidate.id === packageId)
        const size = option?.sizeBytes ?? null
        const free = status.modelsRootFreeBytes
        if (size !== null && free !== null) {
          key = 'settings.downloadInsufficientSpace'
          params = { size: formatByteSize(size, localeId), free: formatByteSize(free, localeId) }
        } else {
          key = 'settings.downloadInsufficientSpaceShort'
        }
      }
      else if (code === 'download-unavailable' || code === 'catalog-missing' || code === 'config-unavailable') {
        key = managerUnavailableKey(status.manager.reason)
      }
      setDownloadNotice({ tone: 'error', key, ...(params === undefined ? {} : { params }) })
    } finally {
      setDownloadBusy(false)
    }
  }, [downloadBusy, localeId, refresh, status])

  const beginDownload = useCallback(async (): Promise<void> => {
    if (downloadId === '') return
    await startPackageDownload(downloadId)
  }, [downloadId, startPackageDownload])

  const beginVadDownload = useCallback((packageId: string): void => {
    vadDownloadRef.current = packageId
    void startPackageDownload(packageId)
  }, [startPackageDownload])

  const beginTtsDownload = useCallback(async (): Promise<void> => {
    if (ttsDownloadId === '') return
    ttsDownloadRef.current = ttsDownloadId
    await startPackageDownload(ttsDownloadId)
  }, [startPackageDownload, ttsDownloadId])

  const confirmRemove = useCallback(async (model: ModelView): Promise<void> => {
    if (removeBusyId !== '') return
    setRemoveBusyId(model.id)
    setRemoveNotice(null)
    try {
      const freed = await removeModel(model.id)
      setRemoveConfirmId('')
      setRemoveNotice(freed > 0
        ? { tone: 'ok', key: 'settings.modelRemovedFreed', model: model.label, params: { size: formatByteSize(freed, localeId) } }
        : { tone: 'ok', key: 'settings.modelRemoved', model: model.label })
      await refresh(true, true)
    } catch (error) {
      const code = failureCode(error)
      setRemoveNotice(code === 'model-active'
        ? { tone: 'error', key: 'settings.modelActiveCannotRemove' }
        : { tone: 'error', key: 'settings.modelRemoveFailed', model: model.label })
      if (code === 'unknown-package') await refresh(true, true)
    } finally {
      setRemoveBusyId('')
    }
  }, [localeId, refresh, removeBusyId])

  const noticeText = useCallback((notice: Notice): string => {
    const params = {
      ...(notice.model === undefined ? {} : { model: notice.model }),
      ...(notice.params ?? {}),
    }
    return Object.keys(params).length === 0 ? t(notice.key) : t(notice.key, params)
  }, [t])

  const stopDownload = useCallback(async (): Promise<void> => {
    if (downloadBusy) return
    setDownloadBusy(true)
    try {
      await cancelDownload()
      await refresh(true, true)
    } catch {
      setDownloadNotice({ tone: 'error', key: 'settings.downloadFailed' })
    } finally {
      setDownloadBusy(false)
    }
  }, [downloadBusy, refresh])

  /**
   * Open a guided-installation session for one missing prerequisite. The
   * prompt lands as the new session's unsent draft — nothing is installed
   * or executed until the user reviews the prompt and sends it, then every
   * install action follows the normal DSH permission prompts. When this
   * composition cannot open a session, the same prompt is copied to the
   * clipboard and shown for manual pasting instead.
   */
  const openGuidedInstall = useCallback(async (topic: GuidedInstallTopic): Promise<void> => {
    const prompt = buildGuidedInstallPrompt(topic, clientOsFromNavigator())
    let opened = false
    try {
      opened = props.startGuidedSession?.(prompt) === true
    } catch {
      opened = false
    }
    if (opened) {
      setGuidedFallback(null)
      setGuidedNotice({ topic, tone: 'ok', key: 'settings.guidedSessionOpened' })
      return
    }
    setGuidedFallback({ topic, text: prompt })
    const copied = await copyTextToClipboard(prompt)
    setGuidedNotice({
      topic,
      tone: copied ? 'ok' : 'info',
      key: copied ? 'settings.guidedPromptCopied' : 'settings.guidedPromptReady',
    })
  }, [props.startGuidedSession])

  if (view !== 'page') return null

  const style = <style>{CLIENT_CSS}</style>

  if (loadState === 'loading' && status === null) {
    return (
      <>
        {style}
        <section className="vc-settings" aria-label={t('settings.heading')}>
          <div className="vc-settingsLoading" role="status">
            <span className="vc-spinner" aria-hidden="true" />
            <span>{t('settings.loading')}</span>
          </div>
        </section>
      </>
    )
  }

  if (status === null || draft === null) {
    return (
      <>
        {style}
        <section className="vc-settings" aria-label={t('settings.heading')}>
          <p className="vc-errorText" role="alert">{t('settings.loadError')}</p>
          <div className="vc-settingsFooter">
            <button type="button" className="vc-secondary" onClick={loadAgain}>{t('settings.retry')}</button>
          </div>
        </section>
      </>
    )
  }

  const canEdit = status.editable
  // Saving no longer locks the fields: the save loop serializes patches, so
  // the user can keep typing or picking while one is in flight.
  const lockedForEdit = !canEdit
  const running = downloadState === 'running'
  const managerReady = status.manager.state === 'ready'
  const acceptsLanguage = draftModel?.acceptsLanguage === true
  const languageValue = !acceptsLanguage || draft.language === 'auto' || draft.language === '' || availableLanguages.includes(draft.language)
    ? (draft.language || 'auto')
    : 'auto'
  const backendValue = draft.backend === 'auto' || status.backends.some(backend => backend.id === draft.backend)
    ? draft.backend
    : 'auto'
  const maxDurationValue = String(normalizeMaxDurationSeconds(draft.maxDurationSeconds))
  const persistentServerValue = normalizePersistentServer(draft.persistentServer)
  const idleUnloadValue = String(normalizeIdleUnloadMs(draft.idleUnloadMs))
  const dictationModeValue = normalizeDictationMode(draft.dictationMode)
  const silenceStopValue = String(normalizeSilenceStopSeconds(draft.silenceStopSeconds))
  const silenceStopEnabled = silenceStopValue !== '0'
  // The silence stop belongs to toggle runs: in push-to-talk mode the
  // release already stops the recording, so the choice is shown disabled
  // (but kept) instead of looking silently inert.
  const pushToTalk = dictationModeValue === 'push-to-talk'
  const autoReadAfterInsertValue = normalizeAutoReadAfterInsert(draft.autoReadAfterInsert)
  const autoReadAssistantRepliesValue = normalizeAutoReadAssistantReplies(draft.autoReadAssistantReplies)
  const readAloudScopeValue = normalizeReadAloudScope(draft.readAloudScope)
  const vadDownload = status.vadDownloads[0]
  const vadDownloadRunning = running && vadDownloadRef.current !== '' && (status.download.packageId ?? '') === vadDownloadRef.current
  const modelValue = status.models.some(model => model.id === draft.model) ? draft.model : ''
  const currentModel = status.modelId === '' ? '' : (status.models.find(model => model.id === status.modelId)?.label ?? status.modelId)
  const explicitModelMissing = status.settings.model !== '' && status.models.length > 0 && status.modelId === ''
  const selectedDownload = status.downloads.find(option => option.id === downloadId)
  const downloadingLabel = status.download.label ?? selectedDownload?.label ?? ''
  const percent = status.download.percent
  const progressLabel = percent !== undefined ? `${percent} %` : undefined
  const selectedDownloadSize = selectedDownload?.sizeBytes ?? null
  const freeSpaceBytes = status.modelsRootFreeBytes
  const selectedDownloadSizeLabel = selectedDownloadSize === null ? '' : formatByteSize(selectedDownloadSize, localeId)
  const freeSpaceLabel = freeSpaceBytes === null ? '' : formatByteSize(freeSpaceBytes, localeId)
  const insufficientSpace = selectedDownloadSize !== null && freeSpaceBytes !== null && selectedDownloadSize > freeSpaceBytes
  const canDownload = canEdit && managerReady && !running && !downloadBusy && downloadId !== '' && !insufficientSpace
  const ttsModelValue = status.ttsModels.some(model => model.id === draft.ttsModel) ? draft.ttsModel : ''
  const currentTtsModel = status.ttsModelId === '' ? '' : (status.ttsModels.find(model => model.id === status.ttsModelId)?.label ?? status.ttsModelId)
  const explicitTtsMissing = status.settings.ttsModel !== '' && status.ttsModels.length > 0 && status.ttsModelId === ''
  const ttsVoices = draftTtsModel?.voices ?? []
  const ttsVoiceValue = draft.ttsVoice !== '' && ttsVoices.includes(draft.ttsVoice) ? draft.ttsVoice : ''
  const ttsLanguages = draftTtsModel?.languages ?? []
  const ttsLanguageValue = draft.ttsLanguage === 'auto' || draft.ttsLanguage === '' || ttsLanguages.includes(draft.ttsLanguage)
    ? (draft.ttsLanguage || 'auto')
    : 'auto'
  const ttsLanguageOptions = ttsLanguages
    .map(code => ({ code, label: languageLabel(code, localeId) }))
    .sort((a, b) => a.label.localeCompare(b.label, localeId))
  const selectedTtsDownload = status.ttsDownloads.find(option => option.id === ttsDownloadId)
  const selectedTtsDownloadSize = selectedTtsDownload?.sizeBytes ?? null
  const selectedTtsDownloadSizeLabel = selectedTtsDownloadSize === null ? '' : formatByteSize(selectedTtsDownloadSize, localeId)
  const insufficientTtsSpace = selectedTtsDownloadSize !== null && freeSpaceBytes !== null && selectedTtsDownloadSize > freeSpaceBytes
  const canDownloadTts = canEdit && managerReady && !running && !downloadBusy && ttsDownloadId !== '' && !insufficientTtsSpace
  const ttsDownloadRunning = running && ttsDownloadRef.current !== '' && (status.download.packageId ?? '') === ttsDownloadRef.current
  const canBrowse = props.renderFactorySlot !== undefined && (props.canBrowseDirectories?.() ?? true)
  const detectedCli = status.detectedCli
  const autoDetected = detectedCli !== undefined && status.settings.cliPath === '' && draft.cliPath === detectedCli.path
  const diagnosticStale = diagnosticText !== '' && diagnosticFingerprint !== diagnosticStatusFingerprint(status)

  const modelOptionLabel = (model: ModelView): string => model.sizeBytes === null
    ? model.label
    : `${model.label} · ${formatByteSize(model.sizeBytes, localeId)}`

  const handleOpenShortcuts = (): void => {
    let opened = false
    try {
      opened = props.openShortcuts?.() === true
    } catch {
      opened = false
    }
    setShortcutOpenFailed(!opened)
  }

  const copyDiagnostic = async (): Promise<void> => {
    // Snapshot from the saved status the Host uses (not the unsaved draft):
    // the preview below stays exactly what was copied, and remains readable
    // for manual copying when the clipboard is refused.
    const report = buildDiagnosticReport(status, t)
    setDiagnosticText(report)
    setDiagnosticFingerprint(diagnosticStatusFingerprint(status))
    setDiagnosticNotice((await copyTextToClipboard(report)) ? 'copied' : 'failed')
  }

  const showDiagnostic = (): void => {
    try {
      diagnosticSectionRef.current?.scrollIntoView({ block: 'start' })
    } catch {
      /* environments without scrolling still get the focus move below */
    }
    diagnosticCopyRef.current?.focus()
  }

  const handlePathInput = (field: PathField, value: string): void => {
    setPathNotice(null)
    // Typed paths save after a typing pause or on blur, never mid-word.
    updateField(field, value, true)
  }

  const runDetect = async (): Promise<void> => {
    if (!canEdit || detectBusy) return
    setDetectBusy(true)
    setDetectNotice(null)
    setPathNotice(null)
    try {
      const result = await detectCli()
      if (result.outcome === 'found') {
        updateField('cliPath', result.path)
        setDetectNotice({ tone: 'ok', key: 'settings.cliFound', version: result.version })
      } else {
        setDetectNotice({ tone: 'info', key: 'settings.cliDetectNotFound' })
      }
    } catch {
      setDetectNotice({ tone: 'error', key: 'settings.cliDetectFailed' })
    } finally {
      setDetectBusy(false)
    }
  }

  const pastePath = async (field: PathField): Promise<void> => {
    setPathNotice(null)
    let value = ''
    try {
      if (typeof navigator === 'undefined' || typeof navigator.clipboard?.readText !== 'function') throw new Error('clipboard-unavailable')
      value = normalizeClipboardPath(await navigator.clipboard.readText())
    } catch {
      setPathNotice({ field, key: 'settings.pasteFailed' })
      return
    }
    if (value === '') {
      setPathNotice({ field, key: 'settings.pasteFailed' })
      return
    }
    updateField(field, value)
  }

  const chooseModelsFolder = (): void => {
    if (!canEdit || !canBrowse) return
    setPathNotice(null)
    setBrowseTarget('modelsRoot')
  }

  const chooseProgram = (): void => {
    if (!canEdit || programPickerBusy || draft === null) return
    setPathNotice(null)
    setProgramPickerBusy(true)
    void pickProgramFile(draft.cliPath, t('filePicker.title')).then((result) => {
      if (result.outcome === 'picked') {
        updateField('cliPath', result.path)
        setProgramPickerOpen(false)
      } else if (result.outcome === 'unavailable') {
        setProgramPickerOpen(true)
      }
    }).catch(() => {
      setProgramPickerOpen(true)
    }).finally(() => {
      setProgramPickerBusy(false)
    })
  }

  const handlePicked = (path: string): void => {
    if (browseTarget === null) return
    setBrowseTarget(null)
    updateField('modelsRoot', path)
  }

  const handleBrowseCancel = (): void => {
    setBrowseTarget(null)
  }

  const handleBrowseError = (): void => {
    setBrowseTarget(null)
    setPathNotice({ field: 'modelsRoot', key: 'settings.browseCliFailed' })
  }

  // One button, its feedback and (only in the no-session-opener fallback)
  // the prompt text itself, rendered beside the notice that reports the
  // missing prerequisite this topic installs.
  const renderGuidedInstall = (topic: GuidedInstallTopic): ReactNode => {
    const buttonKey = topic === 'python' ? 'settings.guidedInstallPython' : 'settings.guidedInstallAudioCpp'
    const notice = guidedNotice?.topic === topic ? guidedNotice : null
    const fallback = guidedFallback?.topic === topic ? guidedFallback : null
    return (
      <div className="vc-guidedInstall">
        <button
          type="button"
          className="vc-secondary"
          onClick={() => { void openGuidedInstall(topic) }}
        >
          {t(buttonKey)}
        </button>
        {notice !== null && (
          <p
            className={notice.tone === 'ok' ? 'vc-successText' : 'vc-help'}
            role="status"
          >
            {t(notice.key)}
          </p>
        )}
        {fallback !== null && (
          <textarea
            className="vc-diagnosticText"
            readOnly
            value={fallback.text}
            rows={Math.min(16, Math.max(6, fallback.text.split('\n').length))}
            aria-label={t(buttonKey)}
            spellCheck={false}
          />
        )}
      </div>
    )
  }

  return (
    <>
      {style}
      <section className="vc-settings" aria-label={t('settings.heading')}>
        <div className="vc-settingsHead">
          <div className="vc-settingsHeadRow">
            <h3 className="vc-settingsTitle">{t('settings.heading')}</h3>
            <a
              className="vc-secondary vc-starButton"
              href={VOICE_CLI_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="vc-starIcon"><StarIcon size={15} /></span>
              {t('credits.starPlugin')}
            </a>
          </div>
          <p className="vc-settingsIntro">{t('settings.intro')}</p>
          <div className="vc-shortcutHelp">
            <p className="vc-help">{t('settings.shortcutHint')}</p>
            {props.openShortcuts !== undefined && (
              <button type="button" className="vc-linkAction" onClick={handleOpenShortcuts}>
                {t('settings.shortcutAction')}
              </button>
            )}
          </div>
          {shortcutOpenFailed && <p className="vc-errorText" role="alert">{t('settings.shortcutUnavailable')}</p>}
        </div>

        <section className="vc-install" aria-label={t('install.title')}>
          <h4 className="vc-installTitle">{t('install.title')}</h4>
          <p className="vc-installBody">{t('install.body')}</p>
          <div className="vc-installLinks">
            <a className="vc-platformLink" href={AUDIO_CPP_LATEST_RELEASE_URL} target="_blank" rel="noopener noreferrer">
              {t('install.windows')}
              <span aria-hidden="true">↗</span>
            </a>
            <a className="vc-platformLink" href={AUDIO_CPP_LATEST_RELEASE_URL} target="_blank" rel="noopener noreferrer">
              {t('install.macos')}
              <span aria-hidden="true">↗</span>
            </a>
            <a className="vc-platformLink" href={AUDIO_CPP_LATEST_RELEASE_URL} target="_blank" rel="noopener noreferrer">
              {t('install.linux')}
              <span aria-hidden="true">↗</span>
            </a>
          </div>
          <div className="vc-installExamples">
            <p className="vc-installExamplesHeading">{t('install.pickHeading')}</p>
            <dl className="vc-installList">
              <div className="vc-installRow">
                <dt>{t('install.exampleWindows')}</dt>
                <dd><code>audio-v…-bin-windows-x64-cpu-portable.zip</code></dd>
              </div>
              <div className="vc-installRow">
                <dt>{t('install.exampleWindowsCuda')}</dt>
                <dd>
                  <code>audio-v…-bin-windows-x64-cuda12.4.zip</code>
                  {' + '}
                  <code>audio-v…-cudart-windows-x64-cuda12.4.zip</code>
                </dd>
              </div>
              <div className="vc-installRow">
                <dt>{t('install.exampleMacApple')}</dt>
                <dd><code>audio-v…-bin-macos-arm64-metal.tar.gz</code></dd>
              </div>
              <div className="vc-installRow">
                <dt>{t('install.exampleMacIntel')}</dt>
                <dd><code>audio-v…-bin-macos-x64-cpu.tar.gz</code></dd>
              </div>
              <div className="vc-installRow">
                <dt>{t('install.exampleLinux')}</dt>
                <dd><code>audio-v…-bin-ubuntu-x64-cpu-portable.tar.gz</code></dd>
              </div>
            </dl>
            <p className="vc-help">{t('install.hint')}</p>
          </div>
          <div className="vc-credits">
            <a className="vc-creditBadge" href={AUDIO_CPP_REPO_URL} target="_blank" rel="noopener noreferrer">
              <img
                className="vc-creditAvatar"
                src={AUDIO_CPP_CREATOR_AVATAR_URL}
                alt=""
                width={26}
                height={26}
                loading="lazy"
              />
              <span className="vc-creditBadgeBy">{t('credits.poweredBy')}</span>
              <span className="vc-creditBadgeName">audio.cpp</span>
              <span className="vc-creditBadgeBy">{t('credits.createdBy')} @{AUDIO_CPP_CREATOR_NAME}</span>
            </a>
          </div>
        </section>

        <div className="vc-banner" data-tone={status.ready ? 'ok' : undefined} role="status">
          <span className="vc-bannerDot" aria-hidden="true" />
          <span className="vc-bannerText">
            {t(status.ready ? 'settings.ready' : 'settings.notReady')}
            {!status.ready && (
              <>
                {' '}
                <button type="button" className="vc-linkAction" onClick={showDiagnostic}>
                  {t('settings.diagnosticBannerHint')}
                </button>
              </>
            )}
          </span>
        </div>

        <form className="vc-form" onSubmit={handleSubmit} noValidate aria-busy={saving || undefined}>
          <div className="vc-field">
            <label className="vc-fieldLabel" htmlFor={`${baseId}-cli`}>{t('settings.cliLabel')}</label>
            <div className="vc-fieldControl">
              <div className="vc-pathRow">
                <input
                  id={`${baseId}-cli`}
                  className="vc-input"
                  type="text"
                  value={draft.cliPath}
                  placeholder={t('settings.cliPlaceholder')}
                  onChange={(event) => handlePathInput('cliPath', event.target.value)}
                  onBlur={() => flushSave()}
                  disabled={lockedForEdit}
                  spellCheck={false}
                  autoComplete="off"
                />
                <button
                  type="button"
                  className="vc-iconButton"
                  aria-label={`${t('settings.pastePath')} : ${t('settings.cliLabel')}`}
                  title={t('settings.pastePath')}
                  onClick={() => { void pastePath('cliPath') }}
                  disabled={lockedForEdit}
                >
                  <PasteIcon size={15} />
                </button>
                <button
                  type="button"
                  className="vc-secondary vc-browseButton"
                  onClick={chooseProgram}
                  disabled={lockedForEdit || programPickerBusy}
                  aria-busy={programPickerBusy}
                >
                  <FileIcon size={15} />
                  {t('settings.chooseProgram')}
                </button>
                <button
                  type="button"
                  className="vc-secondary vc-browseButton"
                  onClick={() => { void runDetect() }}
                  disabled={lockedForEdit || detectBusy}
                  aria-busy={detectBusy}
                >
                  {t(detectBusy ? 'settings.cliDetecting' : 'settings.cliDetect')}
                </button>
              </div>
              {pathNotice?.field === 'cliPath' && <p className="vc-errorText" role="alert">{t(pathNotice.key)}</p>}
              {detectNotice !== null ? (
                <p
                  className={detectNotice.tone === 'ok' ? 'vc-successText' : detectNotice.tone === 'error' ? 'vc-errorText' : 'vc-help'}
                  role={detectNotice.tone === 'error' ? 'alert' : 'status'}
                >
                  {t(detectNotice.key, detectNotice.version === undefined ? undefined : { version: detectNotice.version })}
                </p>
              ) : autoDetected && detectedCli !== undefined ? (
                <p className="vc-help">{t('settings.cliFound', { version: detectedCli.version })}</p>
              ) : status.cli.state === 'ready' ? (
                <p className="vc-help">{t('settings.cliFound', { version: status.cli.version ?? '' })}</p>
              ) : status.cli.state === 'missing' ? (
                <p className="vc-errorText">{t('settings.cliMissing')}</p>
              ) : status.cli.state === 'error' ? (
                <p className="vc-errorText">{t('settings.cliError')}</p>
              ) : (
                <p className="vc-errorText">{t('settings.cliNotConfigured')}</p>
              )}
              {status.cli.state !== 'ready' && status.cli.state !== 'not-configured' && <p className="vc-help">{t('settings.cliHelp')}</p>}
              {status.cli.state === 'not-configured' && !autoDetected && detectNotice === null && (
                <p className="vc-help">{t('settings.cliDetectHelp')}</p>
              )}
              {(status.cli.state === 'missing' || status.cli.state === 'not-configured') && !autoDetected && (
                renderGuidedInstall('audio-cpp')
              )}
            </div>
          </div>

          <div className="vc-field">
            <label className="vc-fieldLabel" htmlFor={`${baseId}-models-root`}>{t('settings.modelsRootLabel')}</label>
            <div className="vc-fieldControl">
              <div className="vc-pathRow">
                <input
                  id={`${baseId}-models-root`}
                  className="vc-input"
                  type="text"
                  value={draft.modelsRoot}
                  placeholder={t('settings.modelsRootPlaceholder')}
                  onChange={(event) => handlePathInput('modelsRoot', event.target.value)}
                  onBlur={() => flushSave()}
                  disabled={lockedForEdit}
                  spellCheck={false}
                  autoComplete="off"
                />
                <button
                  type="button"
                  className="vc-iconButton"
                  aria-label={`${t('settings.pastePath')} : ${t('settings.modelsRootLabel')}`}
                  title={t('settings.pastePath')}
                  onClick={() => { void pastePath('modelsRoot') }}
                  disabled={lockedForEdit}
                >
                  <PasteIcon size={15} />
                </button>
                {canBrowse && (
                  <button
                    type="button"
                    className="vc-secondary vc-browseButton"
                    onClick={chooseModelsFolder}
                    disabled={lockedForEdit}
                  >
                    <FolderIcon size={15} />
                    {t('settings.browseFolder')}
                  </button>
                )}
              </div>
              {pathNotice?.field === 'modelsRoot' && <p className="vc-errorText" role="alert">{t(pathNotice.key)}</p>}
              {status.catalog.state === 'missing' && status.cli.state === 'ready' && (
                <p className="vc-errorText">{t('settings.catalogMissing')}</p>
              )}
              <p className="vc-help">{t('settings.modelsRootHelp')}</p>
            </div>
          </div>

          <div className="vc-field">
            <label className="vc-fieldLabel" htmlFor={`${baseId}-model`}>{t('settings.modelLabel')}</label>
            <div className="vc-fieldControl">
              <select
                id={`${baseId}-model`}
                className="vc-select"
                value={modelValue}
                onChange={(event) => updateField('model', event.target.value)}
                disabled={lockedForEdit}
              >
                <option value="">{t('settings.modelAuto')}</option>
                {modelGroups.map(group => (
                  <optgroup key={group.family} label={group.familyName}>
                    {group.models.map(model => (
                      <option key={model.id} value={model.id}>{modelOptionLabel(model)}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {explicitModelMissing && <p className="vc-errorText">{t('settings.modelExplicitMissing')}</p>}
              {status.models.length === 0 && <p className="vc-errorText">{t('settings.modelNone')}</p>}
              {status.autoModel && currentModel !== '' && (
                <p className="vc-help">{t('settings.modelAutoCurrent', { model: currentModel })}</p>
              )}
              <p className="vc-help">{t('settings.modelHelp')}</p>
            </div>
          </div>

          <div className="vc-field">
            <label className="vc-fieldLabel" htmlFor={`${baseId}-language`}>{t('settings.languageLabel')}</label>
            <div className="vc-fieldControl">
              <select
                id={`${baseId}-language`}
                className="vc-select"
                value={languageValue}
                onChange={(event) => updateField('language', event.target.value)}
                disabled={lockedForEdit || !acceptsLanguage}
              >
                <option value="auto">{t('settings.languageAuto')}</option>
                {languageOptions.map(option => (
                  <option key={option.code} value={option.code}>{option.label}</option>
                ))}
              </select>
              {draftModel !== undefined && !draftModel.acceptsLanguage
                ? <p className="vc-help">{t('settings.languageAutomaticOnly')}</p>
                : <p className="vc-help">{t('settings.languageHelp')}</p>}
            </div>
          </div>

          <div className="vc-field">
            <label className="vc-fieldLabel" htmlFor={`${baseId}-backend`}>{t('settings.backendLabel')}</label>
            <div className="vc-fieldControl">
              <select
                id={`${baseId}-backend`}
                className="vc-select"
                value={backendValue}
                onChange={(event) => updateField('backend', event.target.value)}
                disabled={lockedForEdit}
              >
                <option value="auto">{t('settings.backendAuto')}</option>
                {status.backends.map(backend => (
                  <option key={backend.id} value={backend.id}>{backendLabel(backend)}</option>
                ))}
              </select>
              {status.setupIssue === 'backend' && <p className="vc-errorText">{t('settings.backendUnavailable')}</p>}
              {backendValue === 'auto' && status.activeBackend !== null && (
                <p className="vc-help">{t('settings.backendAutoCurrent', { backend: backendLabel(status.activeBackend) })}</p>
              )}
              <p className="vc-help">{t('settings.backendHelp')}</p>
            </div>
          </div>

          <div className="vc-field">
            <label className="vc-fieldLabel" htmlFor={`${baseId}-tts-model`}>{t('settings.readingVoiceLabel')}</label>
            <div className="vc-fieldControl">
              <select
                id={`${baseId}-tts-model`}
                className="vc-select"
                value={ttsModelValue}
                onChange={(event) => updateField('ttsModel', event.target.value)}
                disabled={lockedForEdit}
              >
                <option value="">{t('settings.readingVoiceAuto')}</option>
                {ttsModelGroups.map(group => (
                  <optgroup key={group.family} label={group.familyName}>
                    {group.models.map(model => (
                      <option key={model.id} value={model.id}>{modelOptionLabel(model)}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {explicitTtsMissing && <p className="vc-errorText">{t('settings.readingVoiceExplicitMissing')}</p>}
              {status.ttsModels.length === 0 && <p className="vc-errorText">{t('settings.readingVoiceNone')}</p>}
              {status.ttsAutoModel && currentTtsModel !== '' && (
                <p className="vc-help">{t('settings.readingVoiceAutoCurrent', { model: currentTtsModel })}</p>
              )}
              <p className="vc-help">{t('settings.readingVoiceHelp')}</p>
            </div>
          </div>

          {ttsVoices.length > 0 && (
            <div className="vc-field">
              <label className="vc-fieldLabel" htmlFor={`${baseId}-tts-voice`}>{t('settings.voiceLabel')}</label>
              <div className="vc-fieldControl">
                <select
                  id={`${baseId}-tts-voice`}
                  className="vc-select"
                  value={ttsVoiceValue}
                  onChange={(event) => updateField('ttsVoice', event.target.value)}
                  disabled={lockedForEdit}
                >
                  <option value="">{t('settings.voiceAuto')}</option>
                  {ttsVoices.map(voice => (
                    <option key={voice} value={voice}>{voice}</option>
                  ))}
                </select>
                <p className="vc-help">{t('settings.voiceHelp')}</p>
              </div>
            </div>
          )}

          <div className="vc-field">
            <label className="vc-fieldLabel" htmlFor={`${baseId}-tts-language`}>{t('settings.readingLanguageLabel')}</label>
            <div className="vc-fieldControl">
              <select
                id={`${baseId}-tts-language`}
                className="vc-select"
                value={ttsLanguageValue}
                onChange={(event) => updateField('ttsLanguage', event.target.value)}
                disabled={lockedForEdit || ttsLanguageOptions.length === 0}
              >
                <option value="auto">{t('settings.languageAuto')}</option>
                {ttsLanguageOptions.map(option => (
                  <option key={option.code} value={option.code}>{option.label}</option>
                ))}
              </select>
              <p className="vc-help">{t('settings.readingLanguageHelp')}</p>
            </div>
          </div>

          <div className="vc-field">
            <label className="vc-fieldLabel" htmlFor={`${baseId}-reading-scope`}>{t('settings.readingScopeLabel')}</label>
            <div className="vc-fieldControl">
              <select
                id={`${baseId}-reading-scope`}
                className="vc-select"
                value={readAloudScopeValue}
                onChange={(event) => updateField('readAloudScope', event.target.value)}
                disabled={lockedForEdit}
              >
                <option value="both">{t('settings.readingScopeBoth')}</option>
                <option value="draft">{t('settings.readingScopeDraft')}</option>
                <option value="assistant">{t('settings.readingScopeAssistant')}</option>
              </select>
              <p className="vc-help">{t('settings.readingScopeHelp')}</p>
            </div>
          </div>

          <div className="vc-field">
            <label className="vc-fieldLabel" htmlFor={`${baseId}-persistent-server`}>{t('settings.persistentServerLabel')}</label>
            <div className="vc-fieldControl">
              <select
                id={`${baseId}-persistent-server`}
                className="vc-select"
                value={persistentServerValue}
                onChange={(event) => updateField('persistentServer', event.target.value)}
                disabled={lockedForEdit}
              >
                <option value="off">{t('settings.persistentServerOff')}</option>
                <option value="on">{t('settings.persistentServerOn')}</option>
              </select>
              {persistentServerValue === 'on' && status.server.state === 'ready' ? (
                <p className="vc-help">{t('settings.persistentServerReady')}</p>
              ) : persistentServerValue === 'on' && status.server.state === 'failed' ? (
                <p className="vc-help">{t('settings.persistentServerFailed')}</p>
              ) : (
                <p className="vc-help">{t('settings.persistentServerHelp')}</p>
              )}
            </div>
          </div>

          <details className="vc-advanced">
            <summary>{t('settings.advanced')}</summary>
            <div className="vc-advancedBody">
              <div className="vc-field">
                <label className="vc-fieldLabel" htmlFor={`${baseId}-dictation-mode`}>{t('settings.dictationModeLabel')}</label>
                <div className="vc-fieldControl">
                  <select
                    id={`${baseId}-dictation-mode`}
                    className="vc-select"
                    value={dictationModeValue}
                    onChange={(event) => updateField('dictationMode', event.target.value)}
                    disabled={lockedForEdit}
                  >
                    {DICTATION_MODE_OPTIONS.map(mode => (
                      <option key={mode} value={mode}>
                        {t(mode === 'push-to-talk' ? 'settings.dictationModePushToTalk' : 'settings.dictationModeToggle')}
                      </option>
                    ))}
                  </select>
                  <p className="vc-help">{t('settings.dictationModeHelp')}</p>
                </div>
              </div>
              <div className="vc-field">
                <label className="vc-fieldLabel" htmlFor={`${baseId}-silence-stop`}>{t('settings.silenceStopLabel')}</label>
                <div className="vc-fieldControl">
                  <select
                    id={`${baseId}-silence-stop`}
                    className="vc-select"
                    value={silenceStopValue}
                    onChange={(event) => updateField('silenceStopSeconds', event.target.value)}
                    disabled={lockedForEdit || pushToTalk}
                  >
                    <option value="0">{t('settings.silenceStopOff')}</option>
                    {SILENCE_STOP_OPTIONS_SECONDS.filter(seconds => seconds > 0).map(seconds => (
                      <option key={seconds} value={String(seconds)}>
                        {t(seconds === 1 ? 'settings.silenceStop1Second' : `settings.silenceStop${seconds}Seconds`)}
                      </option>
                    ))}
                  </select>
                  {pushToTalk && <p className="vc-help">{t('settings.silenceStopPushToTalkHelp')}</p>}
                  {!pushToTalk && !silenceStopEnabled && <p className="vc-help">{t('settings.silenceStopHelp')}</p>}
                  {!pushToTalk && silenceStopEnabled && status.vadModelId !== '' && (
                    <p className="vc-help">{t('settings.silenceStopHelpVadReady')}</p>
                  )}
                  {!pushToTalk && silenceStopEnabled && status.vadModelId === '' && vadDownloadRunning && (
                    <p className="vc-help" role="status">{t('settings.downloading', { model: status.download.label ?? vadDownload?.label ?? '' })}</p>
                  )}
                  {!pushToTalk && silenceStopEnabled && status.vadModelId === '' && !vadDownloadRunning && vadDownload !== undefined && (
                    <>
                      <p className="vc-help">{t('settings.silenceStopHelpVadMissing')}</p>
                      <button
                        type="button"
                        className="vc-secondary"
                        onClick={() => beginVadDownload(vadDownload.id)}
                        disabled={!canEdit || running || downloadBusy}
                      >
                        {t('settings.silenceStopVadDownloadButton')}
                      </button>
                    </>
                  )}
                  {!pushToTalk && silenceStopEnabled && status.vadModelId === '' && vadDownload === undefined && (
                    <p className="vc-help">{t('settings.silenceStopHelpVadUnavailable')}</p>
                  )}
                </div>
              </div>
              <div className="vc-field">
                <label className="vc-fieldLabel" htmlFor={`${baseId}-auto-read-after-insert`}>{t('settings.autoReadAfterInsertLabel')}</label>
                <div className="vc-fieldControl">
                  <select
                    id={`${baseId}-auto-read-after-insert`}
                    className="vc-select"
                    value={autoReadAfterInsertValue}
                    onChange={(event) => updateField('autoReadAfterInsert', event.target.value)}
                    disabled={lockedForEdit}
                  >
                    <option value="off">{t('settings.persistentServerOff')}</option>
                    <option value="on">{t('settings.persistentServerOn')}</option>
                  </select>
                  {autoReadAfterInsertValue === 'on' && status.ttsModelId === '' ? (
                    <p className="vc-help">{t('settings.autoReadAfterInsertHelpNoVoice')}</p>
                  ) : (
                    <p className="vc-help">{t('settings.autoReadAfterInsertHelp')}</p>
                  )}
                </div>
              </div>
              <div className="vc-field">
                <label className="vc-fieldLabel" htmlFor={`${baseId}-auto-read-assistant-replies`}>{t('settings.autoReadAssistantRepliesLabel')}</label>
                <div className="vc-fieldControl">
                  <select
                    id={`${baseId}-auto-read-assistant-replies`}
                    className="vc-select"
                    value={autoReadAssistantRepliesValue}
                    onChange={(event) => updateField('autoReadAssistantReplies', event.target.value)}
                    disabled={lockedForEdit}
                  >
                    <option value="off">{t('settings.persistentServerOff')}</option>
                    <option value="on">{t('settings.persistentServerOn')}</option>
                  </select>
                  {autoReadAssistantRepliesValue === 'on' && status.ttsModelId === '' ? (
                    <p className="vc-help">{t('settings.autoReadAssistantRepliesHelpNoVoice')}</p>
                  ) : (
                    <p className="vc-help">{t('settings.autoReadAssistantRepliesHelp')}</p>
                  )}
                </div>
              </div>
              <div className="vc-field">
                <label className="vc-fieldLabel" htmlFor={`${baseId}-server-idle-unload`}>{t('settings.idleUnloadLabel')}</label>
                <div className="vc-fieldControl">
                  <select
                    id={`${baseId}-server-idle-unload`}
                    className="vc-select"
                    value={idleUnloadValue}
                    onChange={(event) => updateField('idleUnloadMs', event.target.value)}
                    disabled={lockedForEdit || persistentServerValue !== 'on'}
                  >
                    {IDLE_UNLOAD_OPTIONS_MS.map(ms => (
                      <option key={ms} value={String(ms)}>
                        {t(ms === 0
                          ? 'settings.idleUnloadNever'
                          : ms === 60_000
                          ? 'settings.idleUnload1Minute'
                          : ms === 300_000
                            ? 'settings.idleUnload5Minutes'
                            : ms === 600_000
                              ? 'settings.idleUnload10Minutes'
                              : 'settings.idleUnload30Minutes')}
                      </option>
                    ))}
                  </select>
                  <p className="vc-help">{t(persistentServerValue === 'on' ? 'settings.idleUnloadHelp' : 'settings.idleUnloadHelpOff')}</p>
                </div>
              </div>
              <div className="vc-field">
                <label className="vc-fieldLabel" htmlFor={`${baseId}-max-duration`}>{t('settings.maxDurationLabel')}</label>
                <div className="vc-fieldControl">
                  <select
                    id={`${baseId}-max-duration`}
                    className="vc-select"
                    value={maxDurationValue}
                    onChange={(event) => updateField('maxDurationSeconds', event.target.value)}
                    disabled={lockedForEdit}
                  >
                    {RECORDING_DURATION_OPTIONS.map(seconds => (
                      <option key={seconds} value={String(seconds)}>
                        {t(`settings.maxDuration${seconds / 60}Minutes`)}
                      </option>
                    ))}
                  </select>
                  <p className="vc-help">{t('settings.maxDurationHelp')}</p>
                </div>
              </div>
              <div className="vc-field">
                <label className="vc-fieldLabel" htmlFor={`${baseId}-python`}>{t('settings.pythonLabel')}</label>
                <div className="vc-fieldControl">
                  <input
                    id={`${baseId}-python`}
                    className="vc-input"
                    type="text"
                    value={draft.pythonPath}
                    placeholder={t('settings.pythonPlaceholder')}
                    onChange={(event) => updateField('pythonPath', event.target.value, true)}
                    onBlur={() => flushSave()}
                    disabled={lockedForEdit}
                    spellCheck={false}
                    autoComplete="off"
                  />
                  <p className="vc-help">{t('settings.pythonHelp')}</p>
                </div>
              </div>
              <div className="vc-field">
                <label className="vc-fieldLabel" htmlFor={`${baseId}-manager`}>{t('settings.managerLabel')}</label>
                <div className="vc-fieldControl">
                  <input
                    id={`${baseId}-manager`}
                    className="vc-input"
                    type="text"
                    value={draft.modelManagerPath}
                    placeholder={t('settings.managerPlaceholder')}
                    onChange={(event) => updateField('modelManagerPath', event.target.value, true)}
                    onBlur={() => flushSave()}
                    disabled={lockedForEdit}
                    spellCheck={false}
                    autoComplete="off"
                  />
                  <p className="vc-help">{t('settings.managerHelp')}</p>
                </div>
              </div>
            </div>
          </details>

          <div className="vc-settingsFooter">
            {saveNotice?.tone === 'error' ? (
              <p className="vc-errorText" role="alert">{t(saveNotice.key)}</p>
            ) : saving || dirty ? (
              <p className="vc-help" role="status">{t('settings.saving')}</p>
            ) : saveNotice !== null ? (
              <p
                className="vc-successText"
                role="status"
              >
                {t(saveNotice.key)}
              </p>
            ) : null}
            {!canEdit && <p className="vc-help">{t('settings.readOnly')}</p>}
            {running && <p className="vc-help">{t('settings.downloadBusySave')}</p>}
          </div>
        </form>

        {status.models.length > 0 && (
          <div className="vc-installed">
            <h4 className="vc-subTitle">{t('settings.installedHeading')}</h4>
            <p className="vc-downloadIntro">{t('settings.installedIntro')}</p>
            <ul className="vc-modelList">
              {status.models.map(model => {
                const inUse = draft.model === model.id || status.settings.model === model.id
                const confirming = removeConfirmId === model.id
                const removing = removeBusyId === model.id
                return (
                  <li key={model.id} className="vc-modelRow">
                    <div className="vc-modelMain">
                      <span className="vc-modelLabel">{model.label}</span>
                      <span className="vc-modelMeta">
                        {model.sizeBytes !== null && (
                          <span className="vc-help">{t('settings.modelSizeOnDisk', { size: formatByteSize(model.sizeBytes, localeId) })}</span>
                        )}
                        {inUse && <span className="vc-help">{t('settings.modelInUse')}</span>}
                      </span>
                      {!confirming && (
                        <button
                          type="button"
                          className="vc-secondary vc-removeButton"
                          aria-label={`${t('settings.removeModel')} : ${model.label}`}
                          aria-busy={removing}
                          onClick={() => { setRemoveNotice(null); setRemoveConfirmId(model.id) }}
                          disabled={!canEdit || inUse || running || removeBusyId !== ''}
                        >
                          {t('settings.removeModel')}
                        </button>
                      )}
                    </div>
                    {confirming && (
                      <div className="vc-removeConfirm">
                        <p className="vc-help" role="alert">
                          {model.sizeBytes !== null
                            ? t('settings.removeConfirm', { model: model.label, size: formatByteSize(model.sizeBytes, localeId) })
                            : t('settings.removeConfirmNoSize', { model: model.label })}
                        </p>
                        <div className="vc-downloadRow">
                          <button
                            type="button"
                            className="vc-secondary vc-removeButton"
                            aria-busy={removing}
                            onClick={() => { void confirmRemove(model) }}
                            disabled={!canEdit || removing}
                          >
                            {t('settings.removeConfirmButton')}
                          </button>
                          <button
                            type="button"
                            className="vc-secondary"
                            onClick={() => setRemoveConfirmId('')}
                            disabled={removing}
                          >
                            {t('cancel')}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            {removeNotice !== null && (
              <p
                className={removeNotice.tone === 'ok' ? 'vc-successText' : 'vc-errorText'}
                role={removeNotice.tone === 'ok' ? 'status' : 'alert'}
              >
                {noticeText(removeNotice)}
              </p>
            )}
          </div>
        )}

        {status.ttsModels.length > 0 && (
          <div className="vc-installed">
            <h4 className="vc-subTitle">{t('settings.ttsInstalledHeading')}</h4>
            <p className="vc-downloadIntro">{t('settings.ttsInstalledIntro')}</p>
            <ul className="vc-modelList">
              {status.ttsModels.map(model => {
                const inUse = draft.ttsModel === model.id || status.settings.ttsModel === model.id
                const confirming = removeConfirmId === model.id
                const removing = removeBusyId === model.id
                return (
                  <li key={model.id} className="vc-modelRow">
                    <div className="vc-modelMain">
                      <span className="vc-modelLabel">{model.label}</span>
                      <span className="vc-modelMeta">
                        {model.sizeBytes !== null && (
                          <span className="vc-help">{t('settings.modelSizeOnDisk', { size: formatByteSize(model.sizeBytes, localeId) })}</span>
                        )}
                        {inUse && <span className="vc-help">{t('settings.ttsModelInUse')}</span>}
                      </span>
                      {!confirming && (
                        <button
                          type="button"
                          className="vc-secondary vc-removeButton"
                          aria-label={`${t('settings.removeModel')} : ${model.label}`}
                          aria-busy={removing}
                          onClick={() => { setRemoveNotice(null); setRemoveConfirmId(model.id) }}
                          disabled={!canEdit || inUse || running || removeBusyId !== ''}
                        >
                          {t('settings.removeModel')}
                        </button>
                      )}
                    </div>
                    {confirming && (
                      <div className="vc-removeConfirm">
                        <p className="vc-help" role="alert">
                          {model.sizeBytes !== null
                            ? t('settings.removeConfirm', { model: model.label, size: formatByteSize(model.sizeBytes, localeId) })
                            : t('settings.removeConfirmNoSize', { model: model.label })}
                        </p>
                        <div className="vc-downloadRow">
                          <button
                            type="button"
                            className="vc-secondary vc-removeButton"
                            aria-busy={removing}
                            onClick={() => { void confirmRemove(model) }}
                            disabled={!canEdit || removing}
                          >
                            {t('settings.removeConfirmButton')}
                          </button>
                          <button
                            type="button"
                            className="vc-secondary"
                            onClick={() => setRemoveConfirmId('')}
                            disabled={removing}
                          >
                            {t('cancel')}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            {status.models.length === 0 && removeNotice !== null && (
              <p
                className={removeNotice.tone === 'ok' ? 'vc-successText' : 'vc-errorText'}
                role={removeNotice.tone === 'ok' ? 'status' : 'alert'}
              >
                {noticeText(removeNotice)}
              </p>
            )}
          </div>
        )}

        <div className="vc-download">
          <h4 className="vc-subTitle">{t('settings.downloadHeading')}</h4>
          <p className="vc-downloadIntro">{t('settings.downloadIntro')}</p>

          {status.downloads.length > 0 && (
            <div className="vc-downloadRow">
              <select
                className="vc-select"
                aria-label={t('settings.downloadLabel')}
                value={downloadId}
                onChange={(event) => setDownloadId(event.target.value)}
                disabled={running || downloadBusy || !canEdit}
              >
                {status.downloads.map(option => (
                  <option key={option.id} value={option.id}>{modelOptionLabel(option)}</option>
                ))}
              </select>
              {running ? (
                <button
                  type="button"
                  className="vc-secondary"
                  onClick={() => { void stopDownload() }}
                  disabled={downloadBusy || !canEdit}
                >
                  {t('settings.downloadCancel')}
                </button>
              ) : (
                <button
                  type="button"
                  className="vc-primary"
                  onClick={() => { void beginDownload() }}
                  disabled={!canDownload}
                >
                  {t('settings.downloadButton')}
                </button>
              )}
            </div>
          )}

          {!running && selectedDownloadSize !== null && (
            <p className="vc-help">{t('settings.downloadNeedsSize', { size: selectedDownloadSizeLabel })}</p>
          )}
          {!running && freeSpaceBytes !== null && (
            <p className="vc-help">{t('settings.downloadSpaceFree', { free: freeSpaceLabel })}</p>
          )}
          {!running && insufficientSpace && (
            <p className="vc-errorText" role="alert">
              {t('settings.downloadInsufficientSpace', { size: selectedDownloadSizeLabel, free: freeSpaceLabel })}
            </p>
          )}

          {running && (
            <div className="vc-downloadStatus">
              <p className="vc-help" role="status">
                {downloadingLabel !== ''
                  ? t('settings.downloading', { model: downloadingLabel })
                  : t('settings.downloadingUnknown')}
              </p>
              <div
                className="vc-progress"
                role="progressbar"
                aria-label={t('settings.downloadLabel')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                aria-valuetext={progressLabel}
              >
                <div
                  className="vc-progressBar"
                  data-indeterminate={percent === undefined ? 'true' : undefined}
                  style={percent === undefined ? undefined : { width: `${percent}%` }}
                />
              </div>
              {progressLabel !== undefined && <p className="vc-help">{progressLabel}</p>}
            </div>
          )}

          {!running && !managerReady && (
            <>
              <p className="vc-help">
                {t(managerUnavailableKey(status.manager.reason))}
                {status.manager.reason === 'python-missing' && (
                  <>
                    {' '}
                    <a
                      className="vc-linkAction"
                      href="https://www.python.org/downloads/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t('settings.downloadPythonLink')}
                    </a>
                  </>
                )}
              </p>
              {status.manager.reason === 'python-missing' && renderGuidedInstall('python')}
              {status.manager.reason === 'manager-missing' && renderGuidedInstall('audio-cpp')}
            </>
          )}
          {!running && managerReady && status.downloads.length === 0 && (
            <p className="vc-help">{t('settings.downloadNone')}</p>
          )}

          {downloadNotice !== null && (
            <p
              className={downloadNotice.tone === 'error'
                ? 'vc-errorText'
                : downloadNotice.tone === 'ok'
                  ? 'vc-successText'
                  : 'vc-help'}
              role={downloadNotice.tone === 'error' ? 'alert' : 'status'}
            >
              {noticeText(downloadNotice)}
            </p>
          )}
        </div>

        <div className="vc-download">
          <h4 className="vc-subTitle">{t('settings.ttsDownloadHeading')}</h4>
          <p className="vc-downloadIntro">{t('settings.ttsDownloadIntro')}</p>

          {status.ttsDownloads.length > 0 && (
            <div className="vc-downloadRow">
              <select
                className="vc-select"
                aria-label={t('settings.ttsDownloadLabel')}
                value={ttsDownloadId}
                onChange={(event) => setTtsDownloadId(event.target.value)}
                disabled={running || downloadBusy || !canEdit}
              >
                {status.ttsDownloads.map(option => (
                  <option key={option.id} value={option.id}>{modelOptionLabel(option)}</option>
                ))}
              </select>
              {running ? (
                <button
                  type="button"
                  className="vc-secondary"
                  onClick={() => { void stopDownload() }}
                  disabled={downloadBusy || !canEdit}
                >
                  {t('settings.downloadCancel')}
                </button>
              ) : (
                <button
                  type="button"
                  className="vc-primary"
                  onClick={() => { void beginTtsDownload() }}
                  disabled={!canDownloadTts}
                >
                  {t('settings.ttsDownloadButton')}
                </button>
              )}
            </div>
          )}

          {!running && selectedTtsDownloadSize !== null && (
            <p className="vc-help">{t('settings.downloadNeedsSize', { size: selectedTtsDownloadSizeLabel })}</p>
          )}
          {!running && selectedTtsDownload !== undefined && freeSpaceBytes !== null && (
            <p className="vc-help">{t('settings.downloadSpaceFree', { free: freeSpaceLabel })}</p>
          )}
          {!running && insufficientTtsSpace && (
            <p className="vc-errorText" role="alert">
              {t('settings.downloadInsufficientSpace', { size: selectedTtsDownloadSizeLabel, free: freeSpaceLabel })}
            </p>
          )}
          {ttsDownloadRunning && (
            <p className="vc-help" role="status">
              {t('settings.downloading', { model: status.download.label ?? selectedTtsDownload?.label ?? '' })}
            </p>
          )}
          {!running && managerReady && status.ttsDownloads.length === 0 && (
            <p className="vc-help">{t('settings.ttsDownloadNone')}</p>
          )}
        </div>

        <section
          ref={(node) => { diagnosticSectionRef.current = node }}
          className="vc-diagnostic"
          aria-label={t('settings.diagnosticHeading')}
        >
          <h4 className="vc-subTitle">{t('settings.diagnosticHeading')}</h4>
          <p className="vc-downloadIntro">{t('settings.diagnosticHint')}</p>
          <div className="vc-downloadRow">
            <button
              ref={diagnosticCopyRef}
              type="button"
              className="vc-secondary vc-browseButton"
              onClick={() => { void copyDiagnostic() }}
            >
              <CopyIcon size={15} />
              {t('settings.diagnosticCopy')}
            </button>
          </div>
          {dirty && <p className="vc-help">{t('settings.diagnosticUnsaved')}</p>}
          {diagnosticNotice !== null && (
            <p
              className={diagnosticNotice === 'copied' ? 'vc-successText' : 'vc-errorText'}
              role={diagnosticNotice === 'copied' ? 'status' : 'alert'}
            >
              {t(diagnosticNotice === 'copied' ? 'settings.diagnosticCopied' : 'settings.diagnosticCopyFailed')}
            </p>
          )}
          {diagnosticText !== '' && (
            <textarea
              className="vc-diagnosticText"
              readOnly
              value={diagnosticText}
              rows={Math.min(30, Math.max(12, Math.ceil(diagnosticText.length / 90)))}
              aria-label={t('settings.diagnosticHeading')}
              spellCheck={false}
            />
          )}
          {diagnosticStale && (
            <p className="vc-help" role="status">{t('settings.diagnosticStale')}</p>
          )}
        </section>
      </section>
      {canBrowse && browseTarget === 'modelsRoot' && props.renderFactorySlot?.('directory.browser', {
        open: true,
        busy: false,
        onPicked: handlePicked,
        onCancel: handleBrowseCancel,
        onError: handleBrowseError,
      }, { fallback: null })}
      {programPickerOpen && (
        <ProgramPicker
          t={t}
          initialPath={draft.cliPath}
          onPick={(path) => {
            setPathNotice(null)
            updateField('cliPath', path)
            setProgramPickerOpen(false)
          }}
          onClose={() => setProgramPickerOpen(false)}
        />
      )}
    </>
  )
}
