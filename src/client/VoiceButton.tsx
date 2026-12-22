/** Composer microphone activity: click to record, stop to transcribe into the draft. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { MAX_RECORDING_SECONDS, type VoiceCliStatus } from '../protocol.ts'
import { failureCode, fetchStatus, transcribeWav } from './api.ts'
import { CloseIcon, MicrophoneIcon, StopIcon } from './icons.tsx'
import { RecorderError, VoiceRecorder } from './recorder.ts'
import { CLIENT_CSS } from './styles.ts'

export type Translate = (key: string, params?: Record<string, string | number>) => string

export interface ComposerInputActions {
  /** Capture the current draft cursor for a later insertText call. */
  captureInsertion(): unknown
  /** Insert text at the captured span; false means the draft changed. */
  insertText(text: string, span: unknown): boolean
}

export interface VoiceButtonProps {
  sessionId?: string
  inputActions: ComposerInputActions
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
}

function fallbackTranslate(key: string): string {
  return key
}

function formatElapsed(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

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

function transcriptionFeedback(code: string): Feedback {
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
      return { key: 'setupNeeded', tone: 'error', action: 'settings' }
    case 'empty':
      return { key: 'empty', tone: 'error', action: 'retry' }
    case 'audio-too-long':
    case 'request-too-large':
      return { key: 'tooLong', tone: 'error', action: 'retry' }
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

/** Render the microphone trigger or its expanded recording and feedback toolbar. */
export function VoiceButton(props: VoiceButtonProps): ReactNode {
  const { sessionId, inputActions, locked = false, onActiveChange, openSettings } = props
  const t: Translate = typeof props.t === 'function' ? props.t : fallbackTranslate
  const [phase, setPhase] = useState<Phase>('idle')
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [pending, setPending] = useState<string | undefined>(undefined)
  const [elapsed, setElapsed] = useState(0)
  const generation = useRef(0)
  const recorderRef = useRef<VoiceRecorder | undefined>(undefined)
  const abortRef = useRef<AbortController | undefined>(undefined)
  const spanRef = useRef<unknown>(undefined)
  const pendingRef = useRef<string | undefined>(undefined)
  const timerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const maxDurationRef = useRef(MAX_RECORDING_SECONDS)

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
      if (inputActions.insertText(trimmed, spanRef.current)) {
        generation.current += 1
        spanRef.current = undefined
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
      showFeedback(transcriptionFeedback(code))
    }
  }, [clearTimers, inputActions, showFeedback])

  const beginDictation = useCallback(async (): Promise<void> => {
    if (locked) return
    cancelActive()
    const run = ++generation.current
    pendingRef.current = undefined
    spanRef.current = undefined
    setPending(undefined)
    setFeedback(null)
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
    maxDurationRef.current = status.maxDurationSeconds > 0 ? status.maxDurationSeconds : MAX_RECORDING_SECONDS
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

  const insertPending = useCallback((): void => {
    const text = pendingRef.current
    if (text === undefined) return
    let inserted = false
    try {
      inserted = inputActions.insertText(text, inputActions.captureInsertion())
    } catch {
      inserted = false
    }
    if (inserted) resetToIdle()
  }, [inputActions, resetToIdle])

  const style = <style>{CLIENT_CSS}</style>

  if (!expanded) {
    return (
      <>
        {style}
        <button
          type="button"
          className="vc-trigger"
          aria-label={t('dictate')}
          title={t('dictate')}
          disabled={locked}
          onMouseDown={(event) => { event.preventDefault() }}
          onClick={() => { void beginDictation() }}
        >
          <MicrophoneIcon size={18} />
        </button>
      </>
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
      onClick={resetToIdle}
    >
      <CloseIcon size={14} />
    </button>
  )

  if (phase === 'recording') {
    return (
      <>
        {style}
        <div className="vc-activity" role="group" aria-label={t('recording')}>
          {cancelButton}
          <span className="vc-dot" aria-hidden="true" />
          <span className="vc-statusText" role="status">{`${t('recording')} ${formatElapsed(elapsed)}`}</span>
          <button
            type="button"
            className="vc-round vc-round--stop"
            aria-label={t('stop')}
            title={t('stop')}
            onClick={() => { void finishDictation() }}
          >
            <StopIcon size={14} />
          </button>
        </div>
      </>
    )
  }

  if (phase === 'feedback' && feedback !== null) {
    return (
      <>
        {style}
        <div className="vc-activity" data-feedback="true" role="group" aria-label={t('dictate')}>
          {cancelButton}
          <p className="vc-message" role={feedback.tone === 'error' ? 'alert' : 'status'} data-tone={feedback.tone === 'error' ? 'error' : undefined}>
            {t(feedback.key)}
          </p>
          {feedback.action !== 'none' && (
            <div className="vc-feedbackActions">
              {feedback.action === 'settings' && (
                <button type="button" className="vc-primary" onClick={openVoiceSettings}>{t('openSettings')}</button>
              )}
              {feedback.action === 'retry' && (
                <button type="button" className="vc-primary" onClick={() => { void beginDictation() }}>{t('retry')}</button>
              )}
              {feedback.action === 'insert' && (
                <button type="button" className="vc-primary" onClick={insertPending}>{t('insert')}</button>
              )}
            </div>
          )}
        </div>
      </>
    )
  }

  const statusText = phase === 'checking'
    ? t('setupChecking')
    : phase === 'starting'
      ? t('starting')
      : t('transcribing')
  return (
    <>
      {style}
      <div className="vc-activity" role="group" aria-label={statusText}>
        {cancelButton}
        <span className="vc-spinner" aria-hidden="true" />
        <span className="vc-statusText" role="status">{statusText}</span>
      </div>
    </>
  )
}
