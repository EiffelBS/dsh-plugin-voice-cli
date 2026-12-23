/** Composer microphone activity: dictation, draft insertion, and undo of the last transcript. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { DEFAULT_RECORDING_SECONDS, type VoiceCliStatus } from '../protocol.ts'
import { failureCode, fetchStatus, transcribeWav } from './api.ts'
import {
  dispatchEditorUndo,
  findDraftEditor,
  focusDraftEditor,
  registerVoiceControl,
  type VoiceControl,
} from './controls.ts'
import { CloseIcon, MicrophoneIcon, StopIcon, UndoIcon } from './icons.tsx'
import { RecorderError, VoiceRecorder } from './recorder.ts'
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
  return <VoiceButtonView {...props} liveDraftRevision={liveDraftRevision} />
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
  const [announcement, setAnnouncement] = useState<'' | 'undoDone'>('')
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

  const releaseResources = useCallback((): void => {
    clearTimers()
    const recorder = recorderRef.current
    recorderRef.current = undefined
    if (recorder !== undefined) void recorder.cancel()
    const abort = abortRef.current
    abortRef.current = undefined
    abort?.abort()
  }, [clearTimers])

  const cancelActive = useCallback((): void => {
    generation.current += 1
    releaseResources()
  }, [releaseResources])

  const resetToIdle = useCallback((): void => {
    cancelActive()
    pendingRef.current = undefined
    spanRef.current = undefined
    setPending(undefined)
    setFeedback(null)
    setElapsed(0)
    setPhase('idle')
  }, [cancelActive])

  const showFeedback = useCallback((next: Feedback): void => {
    cancelActive()
    setPending(undefined)
    pendingRef.current = undefined
    setElapsed(0)
    setFeedback(next)
    setPhase('feedback')
  }, [cancelActive])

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
      const editor = locateEditor()
      // Explicit focus restores the composer after a toolbar click; background
      // edits alone can leave a blurred draft painted stale until the next click.
      focusDraftEditor(editor)
      if (inputActions.insertText(trimmed, spanRef.current)) {
        const nextRevision = captureRevision()
        focusDraftEditor(editor)
        generation.current += 1
        spanRef.current = undefined
        rememberUndo(trimmed, nextRevision)
        setAnnouncement('')
        setFeedback(null)
        setPhase('idle')
      } else {
        generation.current += 1
        pendingRef.current = trimmed
        setPending(trimmed)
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
  }, [captureRevision, clearTimers, inputActions, locateEditor, rememberUndo, showFeedback])

  const beginDictation = useCallback(async (): Promise<void> => {
    if (locked) return
    cancelActive()
    const run = ++generation.current
    pendingRef.current = undefined
    spanRef.current = undefined
    setPending(undefined)
    setFeedback(null)
    setAnnouncement('')
    setElapsed(0)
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
    maxDurationRef.current = status.maxDurationSeconds > 0 ? status.maxDurationSeconds : DEFAULT_RECORDING_SECONDS
    setLimitSeconds(maxDurationRef.current)
    editorRef.current = findDraftEditor(rootRef.current) ?? (editorRef.current?.isConnected ? editorRef.current : null)
    try {
      spanRef.current = inputActions.captureInsertion()
    } catch {
      spanRef.current = undefined
    }
    const recorder = new VoiceRecorder(() => {
      if (run !== generation.current) return
      recorderRef.current = undefined
      showFeedback({ key: 'interrupted', tone: 'error', action: 'retry' })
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
      void finishDictation(run)
    }, Math.max(1, maxDurationRef.current) * 1000)
  }, [cancelActive, finishDictation, inputActions, locked, showFeedback])

  const insertPending = useCallback((): void => {
    const text = pendingRef.current
    if (text === undefined) return
    try {
      const span = inputActions.captureInsertion()
      const editor = locateEditor()
      focusDraftEditor(editor)
      if (inputActions.insertText(text, span)) {
        const nextRevision = captureRevision()
        focusDraftEditor(editor)
        rememberUndo(text, nextRevision)
        setAnnouncement('')
        resetToIdle()
      }
    } catch {
      /* keep the transcript aside for another attempt */
    }
  }, [captureRevision, inputActions, locateEditor, rememberUndo, resetToIdle])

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
    undoLastTranscription: () => undefined,
    canUndo: () => false,
  })
  commandsRef.current = {
    toggleDictation: () => {
      if (locked) return
      if (phase === 'idle') void beginDictation()
      else if (phase === 'recording') void finishDictation()
      else if (phase === 'checking' || phase === 'starting') resetToIdle()
    },
    undoLastTranscription: () => { void undoLastTranscription() },
    canUndo: () => canUndo,
  }

  // Register the stable DOM root once; command callbacks read the latest refs.
  useEffect(() => {
    const root = rootRef.current
    if (root === null) return
    return registerVoiceControl(root, {
      toggleDictation: () => commandsRef.current.toggleDictation(),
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

  const expanded = phase !== 'idle'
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

  useEffect(() => {
    if (locked && phase !== 'idle') resetToIdle()
  }, [locked, phase, resetToIdle])

  // Warm the probe cache so the first click can start recording quickly.
  useEffect(() => {
    const controller = new AbortController()
    void fetchStatus(false, controller.signal).catch(() => undefined)
    return () => { controller.abort() }
  }, [])

  useEffect(() => {
    if (phase === 'idle') return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        resetToIdle()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('keydown', onKeyDown) }
  }, [phase, resetToIdle])

  useEffect(() => {
    if (phase !== 'recording') return
    const onBlur = (): void => { resetToIdle() }
    const onVisibility = (): void => { if (document.hidden) resetToIdle() }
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
          <button
            type="button"
            className="vc-round vc-round--stop"
            aria-label={t('stop')}
            title={t('stop')}
            onMouseDown={keepComposerFocus}
            onClick={() => { void finishDictation() }}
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
