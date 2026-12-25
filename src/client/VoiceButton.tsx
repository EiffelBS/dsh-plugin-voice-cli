/** Composer microphone activity: dictation, draft insertion, and undo of the last transcript. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { DEFAULT_RECORDING_SECONDS, MAX_TTS_TEXT_CHARS, normalizeAutoReadAfterInsert, normalizeDictationMode, normalizeSilenceStopSeconds, type ConfigSaveRequest, type DictationMode, type VoiceCliStatus } from '../protocol.ts'
import { failureCode, fetchStatus, saveSettings, speakText, transcribeWav } from './api.ts'
import { AssistantFinalizationObserver } from './AssistantFinalizationObserver.tsx'
import {
  assistantReadingHolder,
  createReadingKey,
  forceClaimAssistantReading,
  notifyAssistantDictationStarted,
  releaseAssistantReading,
  setAssistantDictationBusy,
  subscribeAssistantAutoRead,
  tryClaimAssistantReading,
  type UseChatLike,
  type UseSessionLike,
} from './assistant-auto-read.ts'
import {
  copyTextToClipboard,
  dispatchEditorUndo,
  draftTextOf,
  editorSelectionRange,
  findDraftEditor,
  focusDraftEditor,
  isModifierKeyCode,
  registerVoiceControl,
  type VoiceControl,
} from './controls.ts'
import { addToHistory, clearHistory, loadHistory, type TranscriptionHistoryEntry } from './history.ts'

/** Width of the quick-options popup, matching `.vc-historyPanel`. */
const QUICK_PANEL_WIDTH = 340
/** Tallest the quick-options popup may grow, matching `.vc-quickPanel`. */
const QUICK_PANEL_MAX_HEIGHT = 560

/**
 * Fixed position for the quick-options popup, clamped so the whole panel
 * stays inside the viewport: horizontally against either edge, and
 * vertically so its top (combos first) never leaves the screen even when
 * the composer button sits high in the window.
 */
export function quickPanelPosition(
  buttonRect: { readonly right: number; readonly top: number },
  viewport: { readonly width: number; readonly height: number },
): { left: number; bottom: number } {
  const width = Math.min(QUICK_PANEL_WIDTH, viewport.width - 16)
  const left = Math.min(Math.max(buttonRect.right - width, 8), Math.max(8, viewport.width - 8 - width))
  const maxHeight = Math.min(QUICK_PANEL_MAX_HEIGHT, viewport.height - 16)
  const desiredBottom = Math.max(8, viewport.height - buttonRect.top + 8)
  const maxBottom = Math.max(8, viewport.height - 16 - maxHeight)
  return { left, bottom: Math.min(desiredBottom, maxBottom) }
}
import { CloseIcon, GearIcon, MicrophoneIcon, SpeakerIcon, StopIcon, UndoIcon } from './icons.tsx'
import { readingVoicePatch, speechModelPatch } from './model-selection.ts'
import { QuickOptionsPanel } from './QuickOptionsPanel.tsx'
import { playAudioBlob, stopCurrentPlayback } from './player.ts'
import { encodeWav, hasApparentSpeech, MIN_SEGMENT_SAMPLES, RecorderError, segmentEndSample, VoiceRecorder } from './recorder.ts'
import { CLIENT_CSS } from './styles.ts'

export type Translate = (key: string, params?: Record<string, string | number>) => string

export interface ComposerInputActions {
  /** Capture the current draft cursor and revision for a later insertText call. */
  captureInsertion(): unknown
  /** Insert text at the captured span; false means the draft changed. */
  insertText(text: string, span: unknown): boolean
}

/** Standard DSH session-scope hook; only the draft revision is needed here. */
export type UseDraftState = <T>(selector: (state: { readonly draftRev: number }) => T) => T

export interface VoiceButtonProps {
  sessionId?: string
  inputActions: ComposerInputActions
  useInput?: UseDraftState
  /** Standard chat-store selector hook; drives the automatic assistant-reply reading. */
  useChat?: UseChatLike
  /** Standard session selector hook; its open state gates the finalization observer. */
  useSession?: UseSessionLike
  locked?: boolean
  onActiveChange?: (active: boolean) => void
  openSettings?: () => boolean
  t?: Translate
}

type Phase = 'idle' | 'checking' | 'starting' | 'recording' | 'transcribing' | 'feedback'
type FeedbackAction = 'settings' | 'retry' | 'insert' | 'none'

interface Feedback {
  key: string
  tone: 'error' | 'info'
  action: FeedbackAction
  params?: Record<string, string | number>
}

interface LastUndo {
  readonly revision: number | undefined
  readonly text: string
}

interface VoiceButtonViewProps extends VoiceButtonProps {
  liveDraftRevision?: number
}

function fallbackTranslate(key: string): string {
  return key
}

function formatElapsed(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

/** Seconds of recording left at which the counter switches to its warning style. */
const ENDING_SOON_SECONDS = 10

function recorderFeedback(error: unknown): Feedback {
  if (error instanceof RecorderError) {
    switch (error.kind) {
      case 'permission':
        return { key: 'permission', tone: 'error', action: 'retry' }
      case 'device-missing':
        return { key: 'noDevice', tone: 'error', action: 'retry' }
      case 'insecure':
        return { key: 'insecure', tone: 'error', action: 'retry' }
      case 'decode':
        return { key: 'decodeFailed', tone: 'error', action: 'retry' }
      case 'interrupted':
        return { key: 'interrupted', tone: 'error', action: 'retry' }
      default:
        return { key: 'captureFailed', tone: 'error', action: 'retry' }
    }
  }
  return { key: 'captureFailed', tone: 'error', action: 'retry' }
}

function transcriptionFeedback(code: string, context: { minutes: number; longAudio: boolean } = { minutes: DEFAULT_RECORDING_SECONDS / 60, longAudio: false }): Feedback {
  switch (code) {
    case 'model-missing':
      return { key: 'modelMissing', tone: 'error', action: 'settings' }
    case 'backend-unavailable':
      return { key: 'backendMissing', tone: 'error', action: 'settings' }
    case 'not-configured':
    case 'cli-missing':
    case 'cli-failed':
    case 'catalog-missing':
    case 'config-unavailable':
      // A long recording that the model could not handle is usually a model
      // limit, not a setup problem: say so instead of asking for setup checks.
      if (code === 'cli-failed' && context.longAudio) {
        return { key: 'failedLong', tone: 'error', action: 'settings' }
      }
      return { key: 'setupNeeded', tone: 'error', action: 'settings' }
    case 'empty':
      if (context.longAudio) return { key: 'failedLong', tone: 'error', action: 'settings' }
      return { key: 'empty', tone: 'error', action: 'retry' }
    case 'audio-too-long':
    case 'request-too-large':
      return { key: 'tooLong', tone: 'error', action: 'retry', params: { minutes: context.minutes } }
    case 'timeout':
      return { key: 'timeout', tone: 'error', action: 'retry' }
    case 'busy':
      return { key: 'busy', tone: 'error', action: 'retry' }
    case 'invalid-audio':
      return { key: 'decodeFailed', tone: 'error', action: 'retry' }
    case 'network':
      return { key: 'noConnection', tone: 'error', action: 'retry' }
    default:
      return { key: 'failed', tone: 'error', action: 'retry' }
  }
}

function listenFeedback(code: string): Feedback {
  switch (code) {
    case 'model-missing':
      return { key: 'listenNoModel', tone: 'error', action: 'settings' }
    case 'not-configured':
    case 'cli-missing':
    case 'catalog-missing':
    case 'backend-unavailable':
    case 'config-unavailable':
      return { key: 'listenSetupNeeded', tone: 'error', action: 'settings' }
    case 'text-too-long':
      return { key: 'listenTooLong', tone: 'error', action: 'none' }
    case 'timeout':
      return { key: 'listenTimeout', tone: 'error', action: 'none' }
    case 'network':
    case 'forbidden':
      return { key: 'noConnection', tone: 'error', action: 'none' }
    default:
      return { key: 'listenFailed', tone: 'error', action: 'none' }
  }
}

/**
 * Slot entry wrapper: session-scope slots receive the standard useInput hook
 * from DSH; keep hook order stable while still letting component tests omit it.
 */
export function VoiceButton(props: VoiceButtonProps): ReactNode {
  const useInput = props.useInput
  if (typeof useInput === 'function') return <VoiceButtonLive {...props} useInput={useInput} />
  return <VoiceButtonView {...props} />
}

function VoiceButtonLive(props: VoiceButtonProps & { useInput: UseDraftState }): ReactNode {
  const liveDraftRevision = props.useInput(state => state.draftRev)
  // The invisible finalization observer rides beside the composer activity:
  // it needs the chat/session selector hooks the slot already provides, and
  // stays absent (automatic reading off) wherever they are not offered.
  const observer = typeof props.useChat === 'function' && typeof props.useSession === 'function'
    ? <AssistantFinalizationObserver sessionId={props.sessionId} useChat={props.useChat} useSession={props.useSession} />
    : null
  return (
    <>
      {observer}
      <VoiceButtonView {...props} liveDraftRevision={liveDraftRevision} />
    </>
  )
}

function VoiceButtonView(props: VoiceButtonViewProps): ReactNode {
  const { sessionId, inputActions, locked = false, onActiveChange, openSettings, liveDraftRevision } = props
  const t: Translate = typeof props.t === 'function' ? props.t : fallbackTranslate
  const [phase, setPhase] = useState<Phase>('idle')
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [pending, setPending] = useState<string | undefined>(undefined)
  const [elapsed, setElapsed] = useState(0)
  const [limitSeconds, setLimitSeconds] = useState<number>(DEFAULT_RECORDING_SECONDS)
  const [lastUndo, setLastUndo] = useState<LastUndo | null>(null)
  const [announcement, setAnnouncement] = useState<string>('')
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [historyEntries, setHistoryEntries] = useState<readonly TranscriptionHistoryEntry[]>([])
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [optionsPos, setOptionsPos] = useState({ left: 8, bottom: 8 })
  // Quick-options status, fetched fresh every time the popup opens and after
  // every immediate save, so the popup never edits a stale selection.
  const [quickStatus, setQuickStatus] = useState<VoiceCliStatus | null>(null)
  const [quickLoading, setQuickLoading] = useState(false)
  const [quickLoadFailed, setQuickLoadFailed] = useState(false)
  const [quickSaving, setQuickSaving] = useState(false)
  const [quickSaveErrorKey, setQuickSaveErrorKey] = useState<string | null>(null)
  const [quickSettingsFailed, setQuickSettingsFailed] = useState(false)
  const [, setDraftTick] = useState(0)
  const generation = useRef(0)
  const rootRef = useRef<HTMLSpanElement>(null)
  const editorRef = useRef<HTMLElement | null>(null)
  const recorderRef = useRef<VoiceRecorder | undefined>(undefined)
  const abortRef = useRef<AbortController | undefined>(undefined)
  const spanRef = useRef<unknown>(undefined)
  const pendingRef = useRef<string | undefined>(undefined)
  const lastUndoRef = useRef<LastUndo | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const maxDurationRef = useRef<number>(DEFAULT_RECORDING_SECONDS)
  const optionsBtnRef = useRef<HTMLButtonElement>(null)
  const optionsPanelRef = useRef<HTMLDivElement>(null)
  const optionsCloseRef = useRef<HTMLButtonElement>(null)
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const optionsViaKeyboardRef = useRef(false)
  const quickGenerationRef = useRef(0)
  // Push-to-talk run state. The dictation mode is refreshed by every status
  // fetch (mount warm-up and dictation start); pushToTalk* describe the run
  // in flight and are only set when it began from a shortcut press.
  const dictationModeRef = useRef<DictationMode>('toggle')
  // Automatic read-after-insert, refreshed by every status fetch (mount
  // warm-up and dictation start) like the dictation mode above. It only
  // gates whether a successful insertion attempts a background reading;
  // the reading itself re-reads the freshest setting before speaking.
  const autoReadAfterInsertRef = useRef(false)
  const pushToTalkRef = useRef(false)
  const pushToTalkMainKeyRef = useRef<string | undefined>(undefined)
  const pushToTalkReleasedRef = useRef(false)
  const shortcutStartedRef = useRef(false)
  // Segmented silence-stop run state (toggle mode with the silence stop
  // on): flushed segments are transcribed and inserted in spoken order
  // while the recording keeps running. segmentStartSampleRef is the
  // sample where the next segment begins — segments tile the decoded
  // recording exactly, so nothing is ever sent twice or skipped. A
  // segment whose transcription failed blocks the queue (its WAV is
  // kept for one retry when the capture ends) so later segments can
  // never overtake it; a segment that transcribed but could not be
  // inserted (the draft changed) is held in segmentHeldRef, in order,
  // behind nothing else than the segments before it.
  const segmentedRef = useRef(false)
  const segmentStartSampleRef = useRef(0)
  const segmentQueueRef = useRef<Array<{ speechEndedAtMs: number }>>([])
  const segmentProcessingRef = useRef(0)
  const segmentPumpPromiseRef = useRef<Promise<void> | undefined>(undefined)
  const segmentFinalizingRef = useRef(false)
  const segmentBlockedRef = useRef<{ wav: Blob | null } | null>(null)
  const segmentHeldRef = useRef<string[]>([])
  const segmentInsertedRef = useRef(0)
  // Every segment text actually inserted during this run, in spoken
  // order, so the automatic read-after-insert can replay the whole
  // segmented dictation once the capture has stopped — including when
  // the run ends by silence expiry, where the final drain inserts
  // nothing new and would otherwise have nothing to read.
  const segmentInsertedTextsRef = useRef<string[]>([])
  const segmentStartSpanUsedRef = useRef(false)
  // Read-aloud state, kept apart from the dictation phases above: listening
  // never records, and starting a dictation (or any reset) stops it.
  const [listenPhase, setListenPhase] = useState<'idle' | 'synthesizing' | 'playing'>('idle')
  const listenGenerationRef = useRef(0)
  const listenAbortRef = useRef<AbortController | undefined>(undefined)
  const stopPlaybackRef = useRef<(() => void) | undefined>(undefined)
  // This composer's key in the shared automatic-reading voice registry:
  // composer readings claim it so an automatic assistant reading waits
  // instead of interrupting, and release it on every terminal path.
  const listenKeyRef = useRef<string | undefined>(undefined)
  listenKeyRef.current ??= createReadingKey('composer')

  const clearTimers = useCallback((): void => {
    if (timerRef.current !== undefined) {
      clearInterval(timerRef.current)
      timerRef.current = undefined
    }
    if (autoStopRef.current !== undefined) {
      clearTimeout(autoStopRef.current)
      autoStopRef.current = undefined
    }
  }, [])

  const stopListening = useCallback((): void => {
    listenGenerationRef.current += 1
    listenAbortRef.current?.abort()
    listenAbortRef.current = undefined
    stopPlaybackRef.current?.()
    stopPlaybackRef.current = undefined
    releaseAssistantReading(listenKeyRef.current as string)
    setListenPhase('idle')
  }, [])

  const releaseResources = useCallback((): void => {
    clearTimers()
    const recorder = recorderRef.current
    recorderRef.current = undefined
    if (recorder !== undefined) void recorder.cancel()
    const abort = abortRef.current
    abortRef.current = undefined
    abort?.abort()
    // Listening belongs to the same activity: any reset (dictation start,
    // feedback, session change, unmount) stops synthesis and playback.
    stopListening()
  }, [clearTimers, stopListening])

  const cancelActive = useCallback((): void => {
    generation.current += 1
    releaseResources()
  }, [releaseResources])

  const clearPushToTalk = useCallback((): void => {
    pushToTalkRef.current = false
    pushToTalkMainKeyRef.current = undefined
    pushToTalkReleasedRef.current = false
    shortcutStartedRef.current = false
  }, [])

  /** Forget every piece of segmented-run state (queue, held texts, counters). */
  const clearSegmentState = useCallback((): void => {
    segmentedRef.current = false
    segmentStartSampleRef.current = 0
    segmentQueueRef.current = []
    segmentProcessingRef.current = 0
    segmentPumpPromiseRef.current = undefined
    segmentFinalizingRef.current = false
    segmentBlockedRef.current = null
    segmentHeldRef.current = []
    segmentInsertedRef.current = 0
    segmentInsertedTextsRef.current = []
    segmentStartSpanUsedRef.current = false
  }, [])

  const resetToIdle = useCallback((): void => {
    cancelActive()
    clearPushToTalk()
    clearSegmentState()
    pendingRef.current = undefined
    spanRef.current = undefined
    setPending(undefined)
    setFeedback(null)
    setElapsed(0)
    // Any reset closes the quick options popup and drops its pending fetch.
    quickGenerationRef.current += 1
    setOptionsOpen(false)
    setConfirmClear(false)
    setPhase('idle')
  }, [cancelActive, clearPushToTalk, clearSegmentState])

  const showFeedback = useCallback((next: Feedback): void => {
    cancelActive()
    clearPushToTalk()
    clearSegmentState()
    quickGenerationRef.current += 1
    setOptionsOpen(false)
    setConfirmClear(false)
    setPending(undefined)
    pendingRef.current = undefined
    setElapsed(0)
    setFeedback(next)
    setPhase('feedback')
  }, [cancelActive, clearPushToTalk, clearSegmentState])

  const captureSpan = useCallback((): unknown => {
    try {
      return inputActions.captureInsertion()
    } catch {
      return undefined
    }
  }, [inputActions])

  const captureRevision = useCallback((): number | undefined => {
    const span = captureSpan()
    if (typeof span !== 'object' || span === null) return undefined
    const revision = (span as { draftRev?: unknown }).draftRev
    return typeof revision === 'number' && Number.isFinite(revision) ? revision : undefined
  }, [captureSpan])

  /**
   * Widen a collapsed captured caret to the draft selection it sits on, when
   * the host handed back only the caret. A span that already covers the
   * selection (or disagrees with the live selection) passes through as-is,
   * so dictating over a selection replaces it in one undoable edit while
   * every other insertion keeps the captured-caret behavior.
   */
  const resolveInsertionSpan = useCallback((captured: unknown, editor: HTMLElement | null): unknown => {
    if (typeof captured !== 'object' || captured === null) return captured
    const span = captured as { start?: unknown; end?: unknown; draftRev?: unknown }
    if (typeof span.start !== 'number' || typeof span.end !== 'number' || typeof span.draftRev !== 'number') return captured
    if (span.start !== span.end) return captured
    if (editor === null) return captured
    const selected = editorSelectionRange(editor)
    if (selected === null) return captured
    if (selected.end !== span.start && selected.start !== span.start) return captured
    return { start: selected.start, end: selected.end, draftRev: span.draftRev }
  }, [])

  const locateEditor = useCallback((): HTMLElement | null => {
    const known = editorRef.current
    if (known !== null && known.isConnected) return known
    const found = findDraftEditor(rootRef.current)
    editorRef.current = found
    return found
  }, [])

  const clearUndo = useCallback((): void => {
    lastUndoRef.current = null
    setLastUndo(null)
  }, [])

  const rememberUndo = useCallback((text: string, revision: number | undefined): void => {
    const next = { text, revision }
    lastUndoRef.current = next
    setLastUndo(next)
  }, [])

  /**
   * Read the current draft aloud with the selected local reading voice.
   * The text is synthesized by the Host (local audio.cpp CLI) and played
   * from a local object URL; nothing is sent to any cloud service. An
   * empty draft, a missing program, or a missing reading voice explains
   * the prerequisite in place instead of failing silently.
   */
  const listenToDraft = useCallback(async (): Promise<void> => {
    if (locked || phase !== 'idle') return
    // A reading takes over the toolbar: the quick options close first, so a
    // voice choice can never land while synthesis is running.
    quickGenerationRef.current += 1
    setOptionsOpen(false)
    setConfirmClear(false)
    stopCurrentPlayback()
    stopPlaybackRef.current = undefined
    const run = ++listenGenerationRef.current
    // A deliberate Listen click takes the shared voice outright; automatic
    // assistant readings wait behind it instead of interrupting.
    forceClaimAssistantReading(listenKeyRef.current as string)
    const editor = locateEditor()
    const text = draftTextOf(editor)
    if (text === '') {
      showFeedback({ key: 'listenEmpty', tone: 'info', action: 'none' })
      return
    }
    setListenPhase('synthesizing')
    const abort = new AbortController()
    listenAbortRef.current = abort
    try {
      const status = await fetchStatus(false, abort.signal)
      if (run !== listenGenerationRef.current) return
      if (status.cli.state !== 'ready') {
        showFeedback({ key: 'listenSetupNeeded', tone: 'error', action: 'settings' })
        return
      }
      if (status.ttsModelId === '') {
        showFeedback({ key: 'listenNoModel', tone: 'error', action: 'settings' })
        return
      }
      const blob = await speakText(text, abort.signal)
      if (run !== listenGenerationRef.current) return
      listenAbortRef.current = undefined
      stopPlaybackRef.current = playAudioBlob(blob, {
        onStopped: () => {
          if (run === listenGenerationRef.current) {
            releaseAssistantReading(listenKeyRef.current as string)
            setListenPhase('idle')
          }
        },
        onError: () => {
          if (run !== listenGenerationRef.current) return
          releaseAssistantReading(listenKeyRef.current as string)
          setListenPhase('idle')
          showFeedback({ key: 'listenFailed', tone: 'error', action: 'none' })
        },
      })
      if (run !== listenGenerationRef.current) {
        stopPlaybackRef.current?.()
        stopPlaybackRef.current = undefined
        return
      }
      setListenPhase('playing')
    } catch (error) {
      if (run !== listenGenerationRef.current) return
      listenAbortRef.current = undefined
      releaseAssistantReading(listenKeyRef.current as string)
      setListenPhase('idle')
      if (error instanceof DOMException && error.name === 'AbortError') return
      const code = failureCode(error)
      if (code === 'cancelled') return
      showFeedback(listenFeedback(code))
    }
  }, [locateEditor, locked, phase, showFeedback])

  /**
   * Read back only the text that was just inserted, in the background of
   * the insertion feedback. The insertion has already succeeded when this
   * runs, so nothing here may delay it or turn its outcome into an error:
   * a missing reading voice or program, an over-long text, and a busy
   * voice stay completely silent, and a synthesis or playback failure
   * only sets the discreet announcement. The shared listen state means a
   * new dictation (or any reset) stops the reading, and clicking Listen
   * elsewhere stops it through the shared player.
   */
  const readInsertedTranscript = useCallback(async (inserted: string): Promise<void> => {
    if (!autoReadAfterInsertRef.current) return
    const text = inserted.trim()
    if (text === '' || text.length > MAX_TTS_TEXT_CHARS) return
    const run = ++listenGenerationRef.current
    const abort = new AbortController()
    listenAbortRef.current = abort
    try {
      const status = await fetchStatus(false, abort.signal)
      if (run !== listenGenerationRef.current) return
      if (normalizeAutoReadAfterInsert(status.settings?.autoReadAfterInsert) !== 'on'
        || status.cli.state !== 'ready' || status.ttsModelId === '') {
        listenAbortRef.current = undefined
        return
      }
      // Two automatic readings never interrupt each other: while an
      // assistant reply is being read the transcript stays unspoken, and
      // the inserted text is already safely in the draft either way.
      if (!tryClaimAssistantReading(listenKeyRef.current as string)) {
        listenAbortRef.current = undefined
        return
      }
      stopCurrentPlayback()
      stopPlaybackRef.current = undefined
      setListenPhase('synthesizing')
      const blob = await speakText(text, abort.signal)
      if (run !== listenGenerationRef.current) return
      listenAbortRef.current = undefined
      stopPlaybackRef.current = playAudioBlob(blob, {
        onStopped: () => {
          if (run === listenGenerationRef.current) {
            releaseAssistantReading(listenKeyRef.current as string)
            setListenPhase('idle')
          }
        },
        onError: () => {
          if (run !== listenGenerationRef.current) return
          releaseAssistantReading(listenKeyRef.current as string)
          setListenPhase('idle')
          setAnnouncement('autoReadFailed')
        },
      })
      if (run !== listenGenerationRef.current) {
        stopPlaybackRef.current?.()
        stopPlaybackRef.current = undefined
        return
      }
      setListenPhase('playing')
    } catch (error) {
      if (run !== listenGenerationRef.current) return
      listenAbortRef.current = undefined
      releaseAssistantReading(listenKeyRef.current as string)
      setListenPhase('idle')
      if (error instanceof DOMException && error.name === 'AbortError') return
      const code = failureCode(error)
      // Busy or cancelled means another reading owns the voice right now;
      // the inserted text is already safely in the draft either way.
      if (code === 'cancelled' || code === 'busy') return
      setAnnouncement('autoReadFailed')
    }
  }, [])

  /**
   * Insert one flushed segment at the freshest draft span (or at the
   * span captured when dictation started, for the very first segment).
   * Success refreshes the per-segment undo offer exactly like a whole
   * dictation insertion; the caller decides what a conflict means (hold
   * the text behind earlier held segments, never insert out of order).
   * The automatic reading is deliberately not started here: while the
   * microphone is live, played-back audio could be captured again — the
   * capture end reads back every segment inserted during the run, once,
   * after the microphone has stopped.
   */
  const insertSegmentText = useCallback((text: string, startSpan: unknown): boolean => {
    const editor = locateEditor()
    focusDraftEditor(editor)
    const span = startSpan !== undefined ? startSpan : resolveInsertionSpan(captureSpan(), editor)
    if (!inputActions.insertText(text, span)) return false
    const nextRevision = captureRevision()
    focusDraftEditor(editor)
    segmentInsertedRef.current += 1
    segmentInsertedTextsRef.current.push(text)
    rememberUndo(text, nextRevision)
    return true
  }, [captureRevision, captureSpan, inputActions, locateEditor, rememberUndo, resolveInsertionSpan])

  /** Transcribe one segment WAV through the cancellable shared abort slot. */
  const transcribeSegmentWav = useCallback(async (wav: Blob): Promise<string> => {
    const abort = new AbortController()
    abortRef.current = abort
    try {
      return await transcribeWav(wav, abort.signal)
    } finally {
      if (abortRef.current === abort) abortRef.current = undefined
    }
  }, [])

  const finishDictation = useCallback(async (expectedRun?: number): Promise<void> => {
    const run = expectedRun ?? generation.current
    if (run !== generation.current) return
    const recorder = recorderRef.current
    if (recorder === undefined) return
    clearTimers()
    setPhase('transcribing')
    let wav: Blob
    try {
      wav = await recorder.stop(maxDurationRef.current)
    } catch (error) {
      if (run !== generation.current) return
      recorderRef.current = undefined
      if (error instanceof RecorderError && (error.kind === 'cancelled' || error.kind === 'empty')) {
        clearPushToTalk()
        if (error.kind === 'empty') showFeedback({ key: 'captureFailed', tone: 'error', action: 'retry' })
        return
      }
      showFeedback(recorderFeedback(error))
      return
    }
    recorderRef.current = undefined
    if (run !== generation.current) return
    // A playback tap shorter than a syllable is not worth a model load.
    if (wav.size < 44 + 6400) {
      showFeedback({ key: 'tooShort', tone: 'error', action: 'retry' })
      return
    }
    const abort = new AbortController()
    abortRef.current = abort
    try {
      const text = await transcribeWav(wav, abort.signal)
      if (run !== generation.current) return
      abortRef.current = undefined
      const trimmed = text.trim()
      if (trimmed === '') {
        showFeedback({ key: 'empty', tone: 'error', action: 'retry' })
        return
      }
      // Keep the transcript even if insertion is declined or conflicts: the
      // history is the safety net for a lost draft, not a second editor.
      setHistoryEntries(addToHistory(trimmed))
      const editor = locateEditor()
      // Explicit focus restores the composer after a toolbar click; background
      // edits alone can leave a blurred draft painted stale until the next click.
      focusDraftEditor(editor)
      if (inputActions.insertText(trimmed, spanRef.current)) {
        const nextRevision = captureRevision()
        focusDraftEditor(editor)
        generation.current += 1
        spanRef.current = undefined
        clearPushToTalk()
        rememberUndo(trimmed, nextRevision)
        setAnnouncement('')
        setFeedback(null)
        setPhase('idle')
        // The text is already inserted; the opt-in reading starts after
        // it, in the background, and can never delay or undo the feedback.
        void readInsertedTranscript(trimmed)
      } else {
        generation.current += 1
        pendingRef.current = trimmed
        setPending(trimmed)
        clearPushToTalk()
        setFeedback({ key: 'conflict', tone: 'info', action: 'insert' })
        setPhase('feedback')
      }
    } catch (error) {
      if (run !== generation.current) return
      abortRef.current = undefined
      if (error instanceof DOMException && error.name === 'AbortError') return
      const code = failureCode(error)
      if (code === 'cancelled') return
      showFeedback(transcriptionFeedback(code, {
        minutes: Math.round(maxDurationRef.current / 60),
        longAudio: wav.size > 44 + DEFAULT_RECORDING_SECONDS * 32000,
      }))
    }
  }, [captureRevision, clearPushToTalk, clearTimers, inputActions, locateEditor, readInsertedTranscript, rememberUndo, showFeedback])

  /**
   * The segment line: transcribe and insert flushed segments in spoken
   * order while the recording keeps running. Each job decodes a snapshot
   * of everything captured so far and slices its segment out by sample
   * boundaries, so nothing spoken during a background transcription is
   * ever lost. A transcription failure blocks the line (the segment WAV
   * is retained for the final drain's retry) so later segments never
   * overtake it; an insertion conflict holds the text, in order, behind
   * segmentHeldRef until the capture ends and the Insert offer shows.
   */
  const pumpSegments = useCallback((run: number): void => {
    if (segmentProcessingRef.current !== 0) return
    segmentProcessingRef.current = run
    segmentPumpPromiseRef.current = (async (): Promise<void> => {
      try {
        while (run === generation.current) {
          if (segmentFinalizingRef.current || segmentBlockedRef.current !== null) break
          const job = segmentQueueRef.current.shift()
          if (job === undefined) break
          const recorder = recorderRef.current
          if (recorder === undefined) {
            segmentQueueRef.current.unshift(job)
            break
          }
          let samples: Float32Array
          try {
            samples = await recorder.snapshotSamples(maxDurationRef.current)
          } catch {
            if (run !== generation.current) break
            // Keep the boundary queued and block the line: the final
            // drain slices it out of the stopped recording instead.
            segmentQueueRef.current.unshift(job)
            segmentBlockedRef.current = { wav: null }
            break
          }
          if (run !== generation.current) break
          const fromSample = segmentStartSampleRef.current
          const toSample = segmentEndSample(job.speechEndedAtMs, recorder.startedAtMs ?? 0, samples.length, fromSample)
          segmentStartSampleRef.current = toSample
          if (toSample - fromSample < MIN_SEGMENT_SAMPLES) continue
          const wav = new Blob([encodeWav(samples.slice(fromSample, toSample))], { type: 'audio/wav' })
          let raw: string
          try {
            raw = await transcribeSegmentWav(wav)
          } catch (error) {
            if (run !== generation.current) break
            if (error instanceof DOMException && error.name === 'AbortError') break
            if (failureCode(error) === 'cancelled') break
            segmentBlockedRef.current = { wav }
            break
          }
          if (run !== generation.current) break
          const trimmed = raw.trim()
          if (trimmed === '') continue
          setHistoryEntries(addToHistory(trimmed))
          if (segmentHeldRef.current.length > 0) {
            segmentHeldRef.current.push(trimmed)
            continue
          }
          const useStartSpan = !segmentStartSpanUsedRef.current && segmentInsertedRef.current === 0
          if (useStartSpan) segmentStartSpanUsedRef.current = true
          if (!insertSegmentText(trimmed, useStartSpan ? spanRef.current : undefined)) {
            segmentHeldRef.current.push(trimmed)
          }
        }
      } finally {
        if (segmentProcessingRef.current === run) segmentProcessingRef.current = 0
      }
    })()
  }, [insertSegmentText, transcribeSegmentWav])

  /**
   * End a segmented dictation: stop the capture, retry a blocked segment
   * in its spoken place, drain queued flushes and (unless the silence
   * stop ended the run) the tail since the last boundary, then conclude
   * exactly like a whole dictation — inserted segments stand with their
   * own history entries and undo steps, held texts get the Insert offer,
   * and a persistent transcription failure is reported, never silent.
   */
  const finalizeSegmentedDictation = useCallback(async (reason: 'manual' | 'max' | 'empty-stop', expectedRun?: number): Promise<void> => {
    const run = expectedRun ?? generation.current
    if (run !== generation.current || segmentFinalizingRef.current) return
    if (!segmentedRef.current) {
      await finishDictation(run)
      return
    }
    const recorder = recorderRef.current
    if (recorder === undefined) return
    segmentFinalizingRef.current = true
    // Let the segment line finish the job it is on — that segment heads
    // the order — then drain everything behind it from the stopped
    // recording, so no segment is ever transcribed twice.
    await segmentPumpPromiseRef.current?.catch(() => undefined)
    if (run !== generation.current) return
    clearTimers()
    setPhase('transcribing')
    let samples: Float32Array
    try {
      samples = await recorder.stopSamples(maxDurationRef.current)
    } catch (error) {
      if (run !== generation.current) return
      recorderRef.current = undefined
      if (error instanceof RecorderError && error.kind === 'cancelled') {
        clearPushToTalk()
        return
      }
      if (error instanceof RecorderError && error.kind === 'empty'
        && (segmentInsertedRef.current > 0 || segmentHeldRef.current.length > 0)) {
        // Segments already inserted stand; held texts keep their offer.
        const held = [...segmentHeldRef.current]
        const insertedText = segmentInsertedTextsRef.current.join(' ')
        generation.current += 1
        spanRef.current = undefined
        clearPushToTalk()
        clearSegmentState()
        if (held.length > 0) {
          const text = held.join(' ')
          pendingRef.current = text
          setPending(text)
          setFeedback({ key: 'conflict', tone: 'info', action: 'insert' })
          setPhase('feedback')
        } else {
          setFeedback(null)
          setPhase('idle')
          if (insertedText !== '') void readInsertedTranscript(insertedText)
        }
        return
      }
      showFeedback(error instanceof RecorderError && error.kind === 'empty'
        ? { key: 'captureFailed', tone: 'error', action: 'retry' }
        : recorderFeedback(error))
      return
    }
    recorderRef.current = undefined
    if (run !== generation.current) return
    const startedAtMs = recorder.startedAtMs ?? 0
    const totalSamples = samples.length
    let failure: Feedback | null = null
    let lastInsertedText: string | undefined
    const drainSegment = async (wav: Blob): Promise<void> => {
      let raw: string
      try {
        raw = await transcribeSegmentWav(wav)
      } catch (error) {
        if (run !== generation.current) return
        if (error instanceof DOMException && error.name === 'AbortError') return
        const code = failureCode(error)
        if (code === 'cancelled') return
        failure ??= transcriptionFeedback(code, {
          minutes: Math.round(maxDurationRef.current / 60),
          longAudio: wav.size > 44 + DEFAULT_RECORDING_SECONDS * 32000,
        })
        return
      }
      if (run !== generation.current) return
      const trimmed = raw.trim()
      if (trimmed === '') return
      setHistoryEntries(addToHistory(trimmed))
      if (failure !== null || segmentHeldRef.current.length > 0) {
        segmentHeldRef.current.push(trimmed)
        return
      }
      const useStartSpan = !segmentStartSpanUsedRef.current && segmentInsertedRef.current === 0
      if (useStartSpan) segmentStartSpanUsedRef.current = true
      if (insertSegmentText(trimmed, useStartSpan ? spanRef.current : undefined)) {
        lastInsertedText = trimmed
      } else {
        segmentHeldRef.current.push(trimmed)
      }
    }
    // The blocked segment first, retried in its spoken place.
    const blocked = segmentBlockedRef.current
    segmentBlockedRef.current = null
    if (blocked?.wav != null) await drainSegment(blocked.wav)
    if (run !== generation.current) return
    // Flushes queued behind it, sliced from the stopped recording.
    for (;;) {
      const job = segmentQueueRef.current.shift()
      if (job === undefined) break
      const fromSample = segmentStartSampleRef.current
      const toSample = segmentEndSample(job.speechEndedAtMs, startedAtMs, totalSamples, fromSample)
      segmentStartSampleRef.current = toSample
      if (toSample - fromSample >= MIN_SEGMENT_SAMPLES) {
        await drainSegment(new Blob([encodeWav(samples.slice(fromSample, toSample))], { type: 'audio/wav' }))
      }
      if (run !== generation.current) return
    }
    // The tail since the last flushed boundary. After a second silent
    // expiry it is dropped — unless speech actually resumed while the
    // last segments were in flight, which the samples themselves prove.
    const tail = samples.slice(segmentStartSampleRef.current)
    if (tail.length >= MIN_SEGMENT_SAMPLES
      && (reason !== 'empty-stop' || hasApparentSpeech(tail))) {
      await drainSegment(new Blob([encodeWav(tail)], { type: 'audio/wav' }))
    }
    if (run !== generation.current) return
    const held = [...segmentHeldRef.current]
    const insertedCount = segmentInsertedRef.current
    // Read back everything this run inserted (pump segments included),
    // not only what the final drain inserted: on a silence-expiry stop
    // the drain typically inserts nothing new.
    const lastText = segmentInsertedTextsRef.current.join(' ') || lastInsertedText
    generation.current += 1
    spanRef.current = undefined
    clearPushToTalk()
    clearSegmentState()
    if (failure !== null) {
      // Transcribed segments are safe in the history; the failure is
      // reported instead of silently dropping what was held behind it.
      showFeedback(failure)
      return
    }
    if (held.length > 0) {
      const text = held.join(' ')
      pendingRef.current = text
      setPending(text)
      setFeedback({ key: 'conflict', tone: 'info', action: 'insert' })
      setPhase('feedback')
      return
    }
    if (insertedCount === 0) {
      showFeedback(totalSamples < MIN_SEGMENT_SAMPLES
        ? { key: 'tooShort', tone: 'error', action: 'retry' }
        : { key: 'empty', tone: 'error', action: 'retry' })
      return
    }
    setAnnouncement('')
    setFeedback(null)
    setPhase('idle')
    // The microphone is stopped now, so reading back the last inserted
    // segment cannot be captured again.
    if (lastText !== undefined) void readInsertedTranscript(lastText)
  }, [clearPushToTalk, clearSegmentState, clearTimers, finishDictation, insertSegmentText, readInsertedTranscript, showFeedback, transcribeSegmentWav])

  const beginDictation = useCallback(async (): Promise<void> => {
    if (locked) return
    cancelActive()
    // Starting any dictation (mic button, toggle shortcut, or
    // push-to-talk press) silences every reading in the page first:
    // speech played through the speakers while the microphone is live
    // would be captured back and pollute the recording. Owners reset
    // their phase and release the shared voice via the playback callbacks.
    stopCurrentPlayback()
    clearSegmentState()
    const run = ++generation.current
    pendingRef.current = undefined
    spanRef.current = undefined
    setPending(undefined)
    setFeedback(null)
    setAnnouncement('')
    setElapsed(0)
    quickGenerationRef.current += 1
    setOptionsOpen(false)
    setConfirmClear(false)
    setPhase('checking')

    let status: VoiceCliStatus
    try {
      status = await fetchStatus()
    } catch (error) {
      if (run !== generation.current) return
      const code = failureCode(error)
      showFeedback(code === 'network' || code === 'forbidden' ? { key: 'noConnection', tone: 'error', action: 'retry' } : transcriptionFeedback(code))
      return
    }
    if (run !== generation.current) return
    if (!status.ready) {
      showFeedback({ key: 'setupNeeded', tone: 'error', action: 'settings' })
      return
    }
    // The freshest setting wins for this run: a shortcut-started run in
    // push-to-talk mode watches for the main-key release, while a run the
    // setting now places back in toggle mode leaves stopping to the next
    // press (or the stop button).
    const mode = normalizeDictationMode(status.settings?.dictationMode)
    dictationModeRef.current = mode
    autoReadAfterInsertRef.current = normalizeAutoReadAfterInsert(status.settings?.autoReadAfterInsert) === 'on'
    if (mode === 'push-to-talk' && shortcutStartedRef.current) pushToTalkRef.current = true
    else if (mode === 'toggle') pushToTalkRef.current = false
    maxDurationRef.current = status.maxDurationSeconds > 0 ? status.maxDurationSeconds : DEFAULT_RECORDING_SECONDS
    setLimitSeconds(maxDurationRef.current)
    editorRef.current = findDraftEditor(rootRef.current) ?? (editorRef.current?.isConnected ? editorRef.current : null)
    try {
      spanRef.current = resolveInsertionSpan(inputActions.captureInsertion(), editorRef.current)
    } catch {
      spanRef.current = undefined
    }
    // The silence stop belongs to toggle runs: push-to-talk already stops
    // on the key release, and cutting a held press mid-thought would fight
    // the gesture. Off (the default) leaves recording exactly as before.
    // When it is on, the run is segmented: each hangover expiry inserts
    // the segment spoken so far while recording continues, and only a
    // second consecutive expiry without speech stops the capture.
    const silenceStopSeconds = pushToTalkRef.current ? 0 : normalizeSilenceStopSeconds(status.settings?.silenceStopSeconds)
    const segmented = silenceStopSeconds > 0
    segmentedRef.current = segmented
    const recorder = new VoiceRecorder(() => {
      if (run !== generation.current) return
      recorderRef.current = undefined
      showFeedback({ key: 'interrupted', tone: 'error', action: 'retry' })
    }, {
      silenceStopSeconds,
      segmentedSilence: segmented,
      onSilenceStop: () => {
        if (run === generation.current) void finishDictation(run)
      },
      onSilenceSegment: ({ speechEndedAtMs }) => {
        if (run !== generation.current) return
        segmentQueueRef.current.push({ speechEndedAtMs })
        pumpSegments(run)
      },
      onSilenceEmptyStop: () => {
        if (run === generation.current) void finalizeSegmentedDictation('empty-stop', run)
      },
    })
    recorderRef.current = recorder
    setPhase('starting')
    try {
      await recorder.start()
    } catch (error) {
      if (run !== generation.current) return
      recorderRef.current = undefined
      if (error instanceof RecorderError && error.kind === 'cancelled') return
      showFeedback(recorderFeedback(error))
      return
    }
    if (run !== generation.current) {
      void recorder.cancel()
      return
    }
    setPhase('recording')
    const startedAt = Date.now()
    timerRef.current = setInterval(() => {
      if (run === generation.current) setElapsed(Math.floor((Date.now() - startedAt) / 1000))
    }, 250)
    autoStopRef.current = setTimeout(() => {
      if (segmentedRef.current) void finalizeSegmentedDictation('max', run)
      else void finishDictation(run)
    }, Math.max(1, maxDurationRef.current) * 1000)
    // The key may already have come up while setup was running: finish now
    // instead of waiting for a release that will never be seen again.
    if (pushToTalkRef.current && pushToTalkReleasedRef.current) {
      pushToTalkReleasedRef.current = false
      void finishDictation(run)
    }
  }, [cancelActive, clearSegmentState, finalizeSegmentedDictation, finishDictation, inputActions, locked, pumpSegments, resolveInsertionSpan, showFeedback])

  const insertPending = useCallback((): void => {
    const text = pendingRef.current
    if (text === undefined) return
    try {
      const editor = locateEditor()
      const span = resolveInsertionSpan(inputActions.captureInsertion(), editor)
      focusDraftEditor(editor)
      if (inputActions.insertText(text, span)) {
        const nextRevision = captureRevision()
        focusDraftEditor(editor)
        rememberUndo(text, nextRevision)
        setAnnouncement('')
        resetToIdle()
        // Same background reading as a direct insertion, started only
        // after the reset so stopping the old run cannot cancel it.
        void readInsertedTranscript(text)
      }
    } catch {
      /* keep the transcript aside for another attempt */
    }
  }, [captureRevision, inputActions, locateEditor, readInsertedTranscript, rememberUndo, resetToIdle, resolveInsertionSpan])

  const draftRevision = liveDraftRevision ?? captureRevision()
  const canUndo = !locked && phase === 'idle' && lastUndo !== null
    && (lastUndo.revision === undefined || draftRevision === undefined || lastUndo.revision === draftRevision)

  const undoLastTranscription = useCallback((): boolean => {
    const last = lastUndoRef.current
    if (locked || last === null) return false
    const captured = captureRevision()
    const current = captured ?? liveDraftRevision
    if (last.revision !== undefined
      && ((captured !== undefined && last.revision !== captured)
        || (liveDraftRevision !== undefined && last.revision !== liveDraftRevision))) {
      clearUndo()
      return false
    }
    const editor = locateEditor()
    if (editor === null) return false
    focusDraftEditor(editor)
    // Lexical acknowledges a consumed undo chord by preventing the event default.
    // Its draft revision is published asynchronously, so it is not compared here.
    if (!dispatchEditorUndo(editor)) {
      showFeedback({ key: 'undoFailed', tone: 'error', action: 'none' })
      return false
    }
    clearUndo()
    setAnnouncement('undoDone')
    focusDraftEditor(editor)
    return true
  }, [captureRevision, clearUndo, liveDraftRevision, locateEditor, locked, showFeedback])

  const commandsRef = useRef<VoiceControl>({
    toggleDictation: () => undefined,
    pressDictation: () => undefined,
    releaseDictation: () => undefined,
    isPushToTalk: () => false,
    undoLastTranscription: () => undefined,
    canUndo: () => false,
  })
  commandsRef.current = {
    toggleDictation: () => {
      if (locked) return
      // In push-to-talk mode a press only ever starts; stopping is the
      // main key's release (or the stop button), never a second press.
      if (dictationModeRef.current === 'push-to-talk') {
        commandsRef.current.pressDictation?.()
        return
      }
      if (phase === 'idle') {
        // Remember the shortcut origin: if the freshest setting (read by
        // beginDictation) has since switched to push-to-talk, this run
        // still watches for the main-key release.
        shortcutStartedRef.current = true
        void beginDictation()
      }
      else if (phase === 'recording') {
        if (segmentedRef.current) void finalizeSegmentedDictation('manual')
        else void finishDictation()
      }
      else if (phase === 'checking' || phase === 'starting') resetToIdle()
    },
    pressDictation: (mainKeyCode?: string) => {
      if (locked) return
      // A second press while starting or recording (including key repeat
      // from holding the chord) is ignored: it must not toggle back off.
      if (phase !== 'idle') return
      pushToTalkRef.current = true
      pushToTalkMainKeyRef.current = mainKeyCode
      pushToTalkReleasedRef.current = false
      shortcutStartedRef.current = true
      void beginDictation()
    },
    releaseDictation: (mainKeyCode?: string) => {
      if (locked || !pushToTalkRef.current) return
      const main = pushToTalkMainKeyRef.current
      if (main !== undefined) {
        // The main key is authoritative: modifiers may come up first and
        // unrelated keys never stop the run.
        if (mainKeyCode !== main) return
      } else if (mainKeyCode !== undefined && isModifierKeyCode(mainKeyCode)) {
        // The press was not captured, so the main key is unknown; a
        // modifier release alone does not count as letting go.
        return
      }
      if (phase === 'recording') void finishDictation()
      else if (phase === 'checking' || phase === 'starting') pushToTalkReleasedRef.current = true
      // While transcribing (or idle/feedback) the run is already stopping
      // or stopped, so a late release changes nothing.
    },
    isPushToTalk: () => dictationModeRef.current === 'push-to-talk',
    undoLastTranscription: () => { void undoLastTranscription() },
    canUndo: () => canUndo,
  }

  // Register the stable DOM root once; command callbacks read the latest refs.
  useEffect(() => {
    const root = rootRef.current
    if (root === null) return
    return registerVoiceControl(root, {
      toggleDictation: () => commandsRef.current.toggleDictation(),
      pressDictation: (mainKeyCode?: string) => commandsRef.current.pressDictation?.(mainKeyCode),
      releaseDictation: (mainKeyCode?: string) => commandsRef.current.releaseDictation?.(mainKeyCode),
      isPushToTalk: () => commandsRef.current.isPushToTalk?.() ?? false,
      undoLastTranscription: () => commandsRef.current.undoLastTranscription(),
      canUndo: () => commandsRef.current.canUndo(),
    })
  }, [])

  // A new session owns a different draft; drop the previous session's undo offer.
  useEffect(() => {
    clearUndo()
    setAnnouncement('')
    editorRef.current = null
  }, [sessionId, clearUndo])

  // Without the reactive hook (tests or an older shell), repaint when the draft changes.
  useEffect(() => {
    if (lastUndo === null) return
    const editor = locateEditor()
    if (editor === null) return
    const onInput = (): void => { setDraftTick(tick => tick + 1) }
    editor.addEventListener('input', onInput)
    return () => { editor.removeEventListener('input', onInput) }
  }, [lastUndo, locateEditor])

  const expanded = phase !== 'idle' || listenPhase !== 'idle'
  useLayoutEffect(() => {
    onActiveChange?.(expanded)
    return () => { onActiveChange?.(false) }
  }, [expanded, onActiveChange])

  // Reset when the Session changes or the component unmounts.
  useEffect(() => {
    return () => {
      resetToIdle()
    }
  }, [sessionId, resetToIdle])

  // Publish capture state to the automatic assistant-reading coordinator:
  // while this composer is preparing, recording, or transcribing, a
  // finalized reply waits instead of speaking over the microphone, and the
  // rising edge stops an automatic reading already playing in this session.
  const dictationBusy = phase === 'checking' || phase === 'starting'
    || phase === 'recording' || phase === 'transcribing'
  const dictationBusyRef = useRef(false)
  useEffect(() => {
    const sessionKey = sessionId ?? ''
    const was = dictationBusyRef.current
    dictationBusyRef.current = dictationBusy
    setAssistantDictationBusy(sessionKey, dictationBusy)
    if (dictationBusy && !was) notifyAssistantDictationStarted(sessionKey)
  }, [dictationBusy, sessionId])
  useEffect(() => {
    const sessionKey = sessionId ?? ''
    return () => {
      setAssistantDictationBusy(sessionKey, false)
    }
  }, [sessionId])

  // A reading owned elsewhere (an automatic assistant reply, or a manual
  // message Listen whose button may be scrolled out of view) gets a stop
  // affordance right here in the composer cluster: stopping the shared
  // player releases its owner through the normal playback callbacks.
  const [externalReading, setExternalReading] = useState(false)
  useEffect(() => {
    const sync = (): void => {
      const holder = assistantReadingHolder()
      setExternalReading(holder !== null && holder !== listenKeyRef.current)
    }
    sync()
    return subscribeAssistantAutoRead(sync)
  }, [])

  useEffect(() => {
    if (locked && phase !== 'idle') resetToIdle()
    if (locked && listenPhase !== 'idle') stopListening()
    if (locked) {
      quickGenerationRef.current += 1
      setOptionsOpen(false)
      setConfirmClear(false)
    }
  }, [locked, phase, listenPhase, resetToIdle, stopListening])

  // Warm the probe cache so the first click can start recording quickly.
  useEffect(() => {
    const controller = new AbortController()
    void fetchStatus(false, controller.signal).then(status => {
      dictationModeRef.current = normalizeDictationMode(status.settings?.dictationMode)
      autoReadAfterInsertRef.current = normalizeAutoReadAfterInsert(status.settings?.autoReadAfterInsert) === 'on'
    }).catch(() => undefined)
    return () => { controller.abort() }
  }, [])

  useEffect(() => {
    if (phase === 'idle' && listenPhase === 'idle') return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        resetToIdle()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('keydown', onKeyDown) }
  }, [phase, listenPhase, resetToIdle])

  useEffect(() => {
    if (phase !== 'recording') return
    // Without focus the main-key release can be missed entirely. A
    // push-to-talk run then falls back to its manual stop (the stop
    // button, or the maximum length) instead of discarding the speech:
    // toggle runs keep discarding on blur, unchanged.
    const onBlur = (): void => { if (!pushToTalkRef.current) resetToIdle() }
    const onVisibility = (): void => { if (document.hidden && !pushToTalkRef.current) resetToIdle() }
    window.addEventListener('blur', onBlur)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [phase, resetToIdle])

  const openVoiceSettings = useCallback((): void => {
    let opened = false
    try {
      opened = openSettings?.() === true
    } catch {
      opened = false
    }
    if (!opened) setFeedback({ key: 'setupManual', tone: 'error', action: 'none' })
  }, [openSettings])


  // Fresh status every time the popup opens, and a retry path after a failed
  // load: the choices always edit the selections the Host currently resolves.
  const loadQuickStatus = useCallback(async (): Promise<void> => {
    const run = ++quickGenerationRef.current
    setQuickLoading(true)
    setQuickLoadFailed(false)
    try {
      const next = await fetchStatus(true)
      if (run !== quickGenerationRef.current) return
      setQuickStatus(next)
    } catch {
      if (run !== quickGenerationRef.current) return
      setQuickLoadFailed(true)
    } finally {
      if (run === quickGenerationRef.current) setQuickLoading(false)
    }
  }, [])

  /**
   * Save one quick choice immediately (the settings are volatile) and refresh
   * the status so the selects show the Host-resolved result. A failure is
   * reported inside the popup and keeps the previous choice on screen; the
   * popup stays open either way. Blocked while a dictation, a reading, or
   * another quick save is running.
   */
  const changeQuickSetting = useCallback(async (patch: ConfigSaveRequest): Promise<void> => {
    if (locked || phase !== 'idle' || listenPhase !== 'idle' || quickSaving || quickStatus === null || !quickStatus.editable) return
    const changed: ConfigSaveRequest = {}
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined && quickStatus.settings[key as keyof typeof quickStatus.settings] !== value) {
        changed[key as keyof ConfigSaveRequest] = value
      }
    }
    if (Object.keys(changed).length === 0) return
    const run = ++quickGenerationRef.current
    setQuickSaving(true)
    setQuickSaveErrorKey(null)
    setQuickSettingsFailed(false)
    try {
      await saveSettings(changed)
      try {
        const next = await fetchStatus(true)
        if (run !== quickGenerationRef.current) return
        setQuickStatus(next)
        setQuickLoadFailed(false)
        setAnnouncement('settings.saved')
      } catch {
        if (run !== quickGenerationRef.current) return
        setQuickLoadFailed(true)
      }
    } catch (error) {
      if (run !== quickGenerationRef.current) return
      const code = failureCode(error)
      setQuickSaveErrorKey(code === 'download-busy' ? 'settings.downloadBusySave' : 'quickSaveFailed')
    } finally {
      if (run === quickGenerationRef.current) setQuickSaving(false)
    }
  }, [locked, listenPhase, phase, quickSaving, quickStatus])

  const changeQuickSpeechModel = useCallback((modelId: string): void => {
    if (quickStatus === null) return
    void changeQuickSetting(speechModelPatch(quickStatus, modelId))
  }, [changeQuickSetting, quickStatus])

  const changeQuickReadingVoice = useCallback((ttsModelId: string): void => {
    if (quickStatus === null) return
    void changeQuickSetting(readingVoicePatch(quickStatus, ttsModelId))
  }, [changeQuickSetting, quickStatus])

  const changeQuickTtsVoice = useCallback((voiceId: string): void => {
    void changeQuickSetting({ ttsVoice: voiceId })
  }, [changeQuickSetting])

  const openFullSettingsFromOptions = useCallback((): void => {
    let opened = false
    try {
      opened = openSettings?.() === true
    } catch {
      opened = false
    }
    if (!opened) {
      setQuickSettingsFailed(true)
      return
    }
    quickGenerationRef.current += 1
    setOptionsOpen(false)
    setConfirmClear(false)
  }, [openSettings])

  const openOptions = useCallback((): void => {
    setHistoryEntries(loadHistory())
    setConfirmClear(false)
    setCopiedIndex(null)
    setQuickSaveErrorKey(null)
    setQuickSettingsFailed(false)
    setQuickStatus(null)
    setQuickLoadFailed(false)
    const button = optionsBtnRef.current
    if (button !== null) {
      setOptionsPos(quickPanelPosition(button.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }))
    }
    setOptionsOpen(true)
    void loadQuickStatus()
  }, [loadQuickStatus])

  const closeOptions = useCallback((): void => {
    quickGenerationRef.current += 1
    setQuickLoading(false)
    setQuickSaving(false)
    setOptionsOpen(false)
    setConfirmClear(false)
    const editor = locateEditor()
    if (editor !== null) focusDraftEditor(editor)
    else optionsBtnRef.current?.focus()
  }, [locateEditor])

  const copyHistoryEntry = useCallback(async (entry: TranscriptionHistoryEntry, index: number): Promise<void> => {
    if (!await copyTextToClipboard(entry.text)) return
    setCopiedIndex(index)
    setAnnouncement('historyCopied')
    if (copiedTimerRef.current !== undefined) clearTimeout(copiedTimerRef.current)
    copiedTimerRef.current = setTimeout(() => { setCopiedIndex(null) }, 1600)
  }, [])

  const confirmClearHistory = useCallback((): void => {
    clearHistory()
    setHistoryEntries([])
    setConfirmClear(false)
    setCopiedIndex(null)
    setAnnouncement('historyCleared')
  }, [])

  // Load the stored history once; reopening re-reads it (another tab may have
  // added or cleared entries meanwhile).
  useEffect(() => {
    setHistoryEntries(loadHistory())
    return () => {
      if (copiedTimerRef.current !== undefined) clearTimeout(copiedTimerRef.current)
    }
  }, [])

  // Keyboard-opened panels take focus so the list is reachable at once; a
  // mouse click leaves focus in the draft, matching the composer's rule.
  useEffect(() => {
    if (optionsOpen && optionsViaKeyboardRef.current) optionsCloseRef.current?.focus()
  }, [optionsOpen])

  useEffect(() => {
    if (!optionsOpen) return
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node
      if (optionsPanelRef.current?.contains(target) === true) return
      if (optionsBtnRef.current?.contains(target) === true) return
      quickGenerationRef.current += 1
      setQuickLoading(false)
      setOptionsOpen(false)
      setConfirmClear(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeOptions()
      }
    }
    const onResize = (): void => {
      // Layout shifts (window resize, shell panels opening/closing) move
      // the gear button: stay glued to it inside the viewport instead of
      // closing or drifting off-screen.
      const button = optionsBtnRef.current
      if (button !== null) {
        setOptionsPos(quickPanelPosition(button.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }))
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onResize)
    window.visualViewport?.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onResize)
      window.visualViewport?.removeEventListener('resize', onResize)
    }
  }, [optionsOpen, closeOptions])

  // Self-correct the open-time estimate against the panel's real measured
  // box: zoom, transforms, or a shell layout that shifted between the
  // click and the mount can otherwise leave an edge outside the viewport.
  useLayoutEffect(() => {
    if (!optionsOpen) return
    const panel = optionsPanelRef.current
    if (panel === null) return
    const rect = panel.getBoundingClientRect()
    setOptionsPos(pos => {
      let left = pos.left
      let bottom = pos.bottom
      if (rect.right > window.innerWidth - 8) left = Math.max(8, left - (rect.right - (window.innerWidth - 8)))
      if (rect.left < 8) left = 8
      if (rect.top < 8) bottom = Math.max(8, bottom - (8 - rect.top))
      return left === pos.left && bottom === pos.bottom ? pos : { left, bottom }
    })
  }, [optionsOpen])

  // Keep focus in the draft when a toolbar control is pressed with the mouse;
  // keyboard activation still focuses the buttons normally.
  const keepComposerFocus = useCallback((event: ReactMouseEvent<HTMLButtonElement>): void => {
    event.preventDefault()
  }, [])

  const style = <style>{CLIENT_CSS}</style>
  const announcementNode = (
    <span className="vc-srOnly" role="status" aria-live="polite">
      {announcement === '' ? '' : t(announcement)}
    </span>
  )

  if (phase === 'idle' && listenPhase !== 'idle') {
    const listenStatus = listenPhase === 'synthesizing' ? t('speaking') : t('playing')
    return (
      <span ref={rootRef} className="vc-root vc-root--expanded" data-voice-cli-control="">
        {style}
        {announcementNode}
        <div className="vc-activity" role="group" aria-label={listenStatus}>
          {listenPhase === 'synthesizing' && <span className="vc-spinner" aria-hidden="true" />}
          <span className="vc-statusText" role="status">{listenStatus}</span>
          <button
            type="button"
            className="vc-round vc-round--stop"
            aria-label={t('stopListening')}
            title={t('stopListening')}
            onMouseDown={keepComposerFocus}
            onClick={stopListening}
          >
            <StopIcon size={14} />
          </button>
        </div>
      </span>
    )
  }

  if (!expanded) {
    return (
      <span ref={rootRef} className="vc-root" data-voice-cli-control="">
        {style}
        {announcementNode}
        <button
          type="button"
          className="vc-trigger"
          aria-label={t('dictate')}
          title={t('dictate')}
          disabled={locked}
          onMouseDown={keepComposerFocus}
          onClick={() => { void beginDictation() }}
        >
          <MicrophoneIcon size={18} />
        </button>
          <button
            type="button"
            className="vc-trigger"
            aria-label={t('listen')}
            title={t('listen')}
            disabled={locked}
            onMouseDown={keepComposerFocus}
            onClick={() => { void listenToDraft() }}
          >
            <SpeakerIcon size={18} />
        </button>
        {externalReading && phase === 'idle' && listenPhase === 'idle' && (
          <button
            type="button"
            className="vc-trigger"
            aria-label={t('stopListening')}
            title={t('stopListening')}
            disabled={locked}
            onMouseDown={keepComposerFocus}
            onClick={() => { stopCurrentPlayback() }}
          >
            <StopIcon size={16} />
          </button>
        )}
        {canUndo && (
          <button
            type="button"
            className="vc-trigger vc-undo"
            data-voice-undo="true"
            aria-label={t('undoLast')}
            title={t('undoLast')}
            onMouseDown={keepComposerFocus}
            onClick={() => { void undoLastTranscription() }}
          >
            <UndoIcon size={16} />
          </button>
        )}
        <button
          ref={optionsBtnRef}
          type="button"
          className="vc-trigger"
          aria-label={t('quickOptions')}
          title={t('quickOptions')}
          aria-expanded={optionsOpen}
          disabled={locked}
          onMouseDown={keepComposerFocus}
          onClick={(event) => {
            optionsViaKeyboardRef.current = event.detail === 0
            if (optionsOpen) closeOptions()
            else openOptions()
          }}
        >
          <GearIcon size={16} />
        </button>
        {optionsOpen && (
          <QuickOptionsPanel
            t={t}
            status={quickStatus}
            quickLoading={quickLoading}
            quickLoadFailed={quickLoadFailed}
            quickSaving={quickSaving}
            quickSaveErrorKey={quickSaveErrorKey}
            quickSettingsFailed={quickSettingsFailed}
            quickDisabled={locked || phase !== 'idle' || listenPhase !== 'idle'}
            onSpeechModelChange={changeQuickSpeechModel}
            onReadingVoiceChange={changeQuickReadingVoice}
            onTtsVoiceChange={changeQuickTtsVoice}
            onRetryStatus={() => { void loadQuickStatus() }}
            onOpenFullSettings={openFullSettingsFromOptions}
            entries={historyEntries}
            copiedIndex={copiedIndex}
            confirmClear={confirmClear}
            style={{ left: optionsPos.left, bottom: optionsPos.bottom }}
            panelRef={optionsPanelRef}
            closeRef={optionsCloseRef}
            onCopy={(entry, index) => { void copyHistoryEntry(entry, index) }}
            onRequestClear={() => { setConfirmClear(true) }}
            onConfirmClear={confirmClearHistory}
            onCancelClear={() => { setConfirmClear(false) }}
            onClose={closeOptions}
          />
        )}
      </span>
    )
  }

  const cancelLabel = phase === 'feedback'
    ? (pending !== undefined ? t('discard') : t('dismiss'))
    : phase === 'recording'
      ? t('discard')
      : t('cancel')
  const cancelButton = (
    <button
      type="button"
      className="vc-round"
      aria-label={cancelLabel}
      title={cancelLabel}
      onMouseDown={keepComposerFocus}
      onClick={resetToIdle}
    >
      <CloseIcon size={14} />
    </button>
  )

  if (phase === 'recording') {
    const remaining = Math.max(0, limitSeconds - elapsed)
    const endingSoon = remaining <= ENDING_SOON_SECONDS
    return (
      <span ref={rootRef} className="vc-root vc-root--expanded" data-voice-cli-control="">
        {style}
        {announcementNode}
        <div className="vc-activity" role="group" aria-label={t('recording')}>
          {cancelButton}
          <span className="vc-dot" aria-hidden="true" />
          <span
            className="vc-statusText"
            role="status"
            data-ending={endingSoon ? 'true' : undefined}
          >{`${t('recording')} ${formatElapsed(elapsed)} · ${t('recordingLeft', { time: formatElapsed(remaining) })}`}</span>
          {pushToTalkRef.current && <span className="vc-help">{t('pushToTalkHint')}</span>}
          <button
            type="button"
            className="vc-round vc-round--stop"
            aria-label={t('stop')}
            title={t('stop')}
            onMouseDown={keepComposerFocus}
            onClick={() => {
              if (segmentedRef.current) void finalizeSegmentedDictation('manual')
              else void finishDictation()
            }}
          >
            <StopIcon size={14} />
          </button>
        </div>
      </span>
    )
  }

  if (phase === 'feedback' && feedback !== null) {
    return (
      <span ref={rootRef} className="vc-root vc-root--expanded" data-voice-cli-control="">
        {style}
        {announcementNode}
        <div className="vc-activity" data-feedback="true" role="group" aria-label={t('dictate')}>
          {cancelButton}
          <p className="vc-message" role={feedback.tone === 'error' ? 'alert' : 'status'} data-tone={feedback.tone === 'error' ? 'error' : undefined}>
            {t(feedback.key, feedback.params)}
          </p>
          {feedback.action !== 'none' && (
            <div className="vc-feedbackActions">
              {feedback.action === 'settings' && (
                <button type="button" className="vc-primary" onMouseDown={keepComposerFocus} onClick={openVoiceSettings}>{t('openSettings')}</button>
              )}
              {feedback.action === 'retry' && (
                <button type="button" className="vc-primary" onMouseDown={keepComposerFocus} onClick={() => { void beginDictation() }}>{t('retry')}</button>
              )}
              {feedback.action === 'insert' && (
                <button type="button" className="vc-primary" onMouseDown={keepComposerFocus} onClick={insertPending}>{t('insert')}</button>
              )}
            </div>
          )}
        </div>
      </span>
    )
  }

  const statusText = phase === 'checking'
    ? t('setupChecking')
    : phase === 'starting'
      ? t('starting')
      : t('transcribing')
  return (
    <span ref={rootRef} className="vc-root vc-root--expanded" data-voice-cli-control="">
      {style}
      {announcementNode}
      <div className="vc-activity" role="group" aria-label={statusText}>
        {cancelButton}
        <span className="vc-spinner" aria-hidden="true" />
        <span className="vc-statusText" role="status">{statusText}</span>
      </div>
    </span>
  )
}
