/**
 * Per-message "Listen" action for finalized assistant messages, registered
 * on the `conversation.chat.assistant-actions` slot.
 *
 * The slot hands this component only the durable message id, so the text to
 * read is resolved from the rendered message around the button (see
 * assistantTextForAction in controls.ts). Synthesis is the same local
 * one-shot path as the composer listen button: the text goes to the Host's
 * /speak route, the returned WAV plays from a local object URL, and no
 * network request beyond this machine's own Host is ever made. When no
 * reading voice is installed the button explains the prerequisite and
 * offers the plugin settings, exactly like the composer surface.
 *
 * The same button also carries the automatic reading of freshly finalized
 * replies (opt-in, see assistant-auto-read.ts): when the conversation store
 * reports this turn just closed, the button speaks its own final text once,
 * silently — no notice, no retry — and never while dictation is capturing
 * or another reading owns the voice. A click always wins over the
 * automatic path and discards its hint.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { failureCode, fetchStatus, speakText } from './api.ts'
import {
  AUTO_READ_PENDING_TTL_MS,
  claimPendingAssistantRead,
  createReadingKey,
  discardPendingAssistantRead,
  forceClaimAssistantReading,
  releaseAssistantReading,
  subscribeAssistantAutoRead,
} from './assistant-auto-read.ts'
import { assistantTextForAction, assistantTurnOf } from './controls.ts'
import { SpeakerIcon, StopIcon } from './icons.tsx'
import { en } from './locales.ts'
import { playAudioBlob, stopCurrentPlayback } from './player.ts'
import {
  MAX_TTS_TEXT_CHARS,
  normalizeAutoReadAssistantReplies,
  normalizeReadAloudScope,
  type ReadAloudScope,
} from '../protocol.ts'
import { CLIENT_CSS } from './styles.ts'
import type { Translate } from './VoiceButton.tsx'

export interface ListenMessageButtonProps {
  /** Durable id of the finalized assistant message (unused: the text is resolved from the rendered message). */
  messageId?: string
  /** Session owning the conversation, from the slot's standard props; the automatic reading is keyed by it. */
  sessionId?: string
  openSettings?: () => boolean
  t?: Translate
}

type ListenPhase = 'idle' | 'synthesizing' | 'playing'

interface Notice {
  key: string
  action: 'settings' | 'none'
}

export function ListenMessageButton(props: ListenMessageButtonProps): ReactNode {
  const t: Translate = typeof props.t === 'function'
    ? props.t
    : (key, params) => {
        const template = (en as Record<string, string>)[key] ?? key
        return params === undefined
          ? template
          : template.replace(/\{(\w+)\}/g, (match, name: string) =>
            params[name] === undefined ? match : String(params[name]))
      }
  const [phase, setPhase] = useState<ListenPhase>('idle')
  const [notice, setNotice] = useState<Notice | null>(null)
  // Read-aloud scope from the Host status: the per-message actions only
  // exist when the scope includes assistant replies. Unknown until the
  // first fetch resolves, and absent when the scope is draft-only.
  const [scope, setScope] = useState<ReadAloudScope | undefined>(undefined)
  const rootRef = useRef<HTMLSpanElement>(null)
  const generationRef = useRef(0)
  const abortRef = useRef<AbortController | undefined>(undefined)
  const stopRef = useRef<(() => void) | undefined>(undefined)
  // Shared-voice claim and phase mirror for the automatic path: the claim
  // is only ever released by the generation that still owns the reading.
  const readingKeyRef = useRef<string | undefined>(undefined)
  readingKeyRef.current ??= createReadingKey('listen')
  const phaseRef = useRef<ListenPhase>('idle')
  const autoReadingRef = useRef(false)

  useEffect(() => {
    phaseRef.current = phase
  }, [phase])

  useEffect(() => {
    let cancelled = false
    void fetchStatus(false).then((status) => {
      if (!cancelled) setScope(normalizeReadAloudScope(status.settings?.readAloudScope))
    }).catch(() => {
      if (!cancelled) setScope('both')
    })
    return () => { cancelled = true }
  }, [])

  const releaseClaimIfCurrent = useCallback((generation: number): void => {
    if (generation !== generationRef.current) return
    releaseAssistantReading(readingKeyRef.current as string)
  }, [])

  const stopListening = useCallback((): void => {
    generationRef.current += 1
    abortRef.current?.abort()
    abortRef.current = undefined
    stopRef.current?.()
    stopRef.current = undefined
    autoReadingRef.current = false
    releaseAssistantReading(readingKeyRef.current as string)
    setPhase('idle')
  }, [])

  // Stop synthesis/playback when the action unmounts (message leaves the view).
  useEffect(() => stopListening, [stopListening])

  const failWith = useCallback((next: Notice, generation: number): void => {
    if (generation !== generationRef.current) return
    abortRef.current = undefined
    releaseAssistantReading(readingKeyRef.current as string)
    setPhase('idle')
    setNotice(next)
  }, [])

  const listen = useCallback(async (): Promise<void> => {
    stopCurrentPlayback()
    stopRef.current = undefined
    const generation = ++generationRef.current
    // A deliberate click supersedes any automatic reading: drop this turn's
    // automatic hint first (claiming the voice broadcasts synchronously and
    // must not let this very button grab the hint it is superseding), then
    // take the shared voice and mark this reading manual so a new dictation
    // does not stop it (only automatic readings stop).
    const sessionKey = props.sessionId ?? ''
    const turn = assistantTurnOf(rootRef.current)
    if (sessionKey !== '' && turn !== null) discardPendingAssistantRead(sessionKey, turn)
    forceClaimAssistantReading(readingKeyRef.current as string)
    autoReadingRef.current = false
    setNotice(null)
    const text = assistantTextForAction(rootRef.current)
    if (text === '') {
      releaseClaimIfCurrent(generation)
      setNotice({ key: 'listenNoText', action: 'none' })
      return
    }
    setPhase('synthesizing')
    const abort = new AbortController()
    abortRef.current = abort
    try {
      const status = await fetchStatus(false, abort.signal)
      if (generation !== generationRef.current) return
      if (normalizeReadAloudScope(status.settings?.readAloudScope) === 'draft') {
        releaseClaimIfCurrent(generation)
        setPhase('idle')
        return
      }
      if (status.cli.state !== 'ready') {
        failWith({ key: 'listenSetupNeeded', action: 'settings' }, generation)
        return
      }
      if (status.ttsModelId === '') {
        failWith({ key: 'listenNoModel', action: 'settings' }, generation)
        return
      }
      const blob = await speakText(text, abort.signal)
      if (generation !== generationRef.current) return
      abortRef.current = undefined
      stopRef.current = playAudioBlob(blob, {
        onStopped: () => {
          if (generation === generationRef.current) {
            releaseAssistantReading(readingKeyRef.current as string)
            setPhase('idle')
          }
        },
        onError: () => {
          if (generation === generationRef.current) {
            releaseAssistantReading(readingKeyRef.current as string)
            setPhase('idle')
            setNotice({ key: 'listenFailed', action: 'none' })
          }
        },
      })
      if (generation !== generationRef.current) {
        stopRef.current?.()
        stopRef.current = undefined
        return
      }
      setPhase('playing')
    } catch (error) {
      if (generation !== generationRef.current) return
      releaseClaimIfCurrent(generation)
      if (error instanceof DOMException && error.name === 'AbortError') return
      const code = failureCode(error)
      if (code === 'cancelled') {
        setPhase('idle')
        return
      }
      if (code === 'model-missing') {
        failWith({ key: 'listenNoModel', action: 'settings' }, generation)
      } else if (code === 'text-too-long') {
        failWith({ key: 'listenTooLong', action: 'none' }, generation)
      } else if (code === 'network' || code === 'forbidden') {
        failWith({ key: 'noConnection', action: 'none' }, generation)
      } else if (code === 'not-configured' || code === 'cli-missing' || code === 'catalog-missing' || code === 'backend-unavailable') {
        failWith({ key: 'listenSetupNeeded', action: 'settings' }, generation)
      } else {
        failWith({ key: 'listenFailed', action: 'none' }, generation)
      }
    }
  }, [failWith, props.sessionId, releaseClaimIfCurrent])

  /**
   * Speak this reply because its turn just finalized, when every guard
   * passes. Completely silent: a missing voice or program, an over-long
   * reply, and any synthesis or playback failure end the reading without a
   * notice, exactly like a reply that was never going to be read.
   */
  const listenAutomatically = useCallback(async (): Promise<void> => {
    autoReadingRef.current = true
    stopCurrentPlayback()
    stopRef.current = undefined
    const generation = ++generationRef.current
    setNotice(null)
    const text = assistantTextForAction(rootRef.current)
    if (text === '' || text.length > MAX_TTS_TEXT_CHARS) {
      autoReadingRef.current = false
      releaseClaimIfCurrent(generation)
      return
    }
    setPhase('synthesizing')
    const abort = new AbortController()
    abortRef.current = abort
    try {
      const status = await fetchStatus(false, abort.signal)
      if (generation !== generationRef.current) return
      if (normalizeAutoReadAssistantReplies(status.settings?.autoReadAssistantReplies) !== 'on'
        || normalizeReadAloudScope(status.settings?.readAloudScope) === 'draft'
        || status.cli.state !== 'ready' || status.ttsModelId === '') {
        autoReadingRef.current = false
        releaseClaimIfCurrent(generation)
        setPhase('idle')
        return
      }
      const blob = await speakText(text, abort.signal)
      if (generation !== generationRef.current) return
      abortRef.current = undefined
      stopRef.current = playAudioBlob(blob, {
        onStopped: () => {
          if (generation === generationRef.current) {
            autoReadingRef.current = false
            releaseAssistantReading(readingKeyRef.current as string)
            setPhase('idle')
          }
        },
        onError: () => {
          if (generation === generationRef.current) {
            autoReadingRef.current = false
            releaseAssistantReading(readingKeyRef.current as string)
            setPhase('idle')
          }
        },
      })
      if (generation !== generationRef.current) {
        stopRef.current?.()
        stopRef.current = undefined
        return
      }
      setPhase('playing')
    } catch {
      if (generation !== generationRef.current) return
      autoReadingRef.current = false
      releaseClaimIfCurrent(generation)
      setPhase('idle')
    }
  }, [releaseClaimIfCurrent])

  /**
   * Attempt the automatic reading for this button's turn. A mount attempt
   * only counts a hint finalized within the freshness window (scrolling
   * back to an old reply stays silent); an attempt triggered by a live
   * coordinator event has no age limit, so a button that waited behind a
   * dictation or another reading still speaks when the way clears.
   */
  const tryStartAutoRead = useCallback((source: 'mount' | 'wait'): void => {
    if (phaseRef.current !== 'idle' || autoReadingRef.current) return
    const sessionKey = props.sessionId ?? ''
    if (sessionKey === '' || rootRef.current === null) return
    const turn = assistantTurnOf(rootRef.current)
    if (turn === null) return
    const decision = claimPendingAssistantRead(
      sessionKey,
      turn,
      readingKeyRef.current as string,
      source === 'mount' ? AUTO_READ_PENDING_TTL_MS : Number.POSITIVE_INFINITY,
    )
    if (decision === 'start') void listenAutomatically()
  }, [listenAutomatically, props.sessionId])

  // React to coordinator events for as long as this action is mounted: a
  // finalization for this turn, an availability change that may unblock a
  // waiting reading, and a new dictation (which stops an automatic reading
  // but never a manual one).
  useEffect(() => {
    const sessionKey = props.sessionId ?? ''
    return subscribeAssistantAutoRead((event) => {
      if (event.kind === 'dictation-started') {
        if (event.sessionId === sessionKey && autoReadingRef.current) stopListening()
        return
      }
      if (event.kind === 'finalized'
        && (event.sessionId !== sessionKey || assistantTurnOf(rootRef.current) !== event.turn)) {
        return
      }
      tryStartAutoRead('wait')
    })
  }, [props.sessionId, stopListening, tryStartAutoRead])

  // First look once the button actually renders (the scope fetch decides
  // that): a hint finalized moments ago, just before this action mounted,
  // is still honored within its freshness window.
  useEffect(() => {
    if (scope === undefined || scope === 'draft') return
    tryStartAutoRead('mount')
  }, [scope, tryStartAutoRead])

  const busy = phase !== 'idle'
  const label = phase === 'idle' ? t('listenMessage') : t('stopListening')
  if (scope === undefined || scope === 'draft') return null
  return (
    <span ref={rootRef} className="vc-listenAction">
      <style>{CLIENT_CSS}</style>
      <button
        type="button"
        className="vc-trigger"
        aria-label={label}
        title={label}
        data-action-ongoing={busy ? 'true' : undefined}
        aria-busy={phase === 'synthesizing' || undefined}
        onClick={() => {
          if (busy) stopListening()
          else void listen()
        }}
      >
        {phase === 'synthesizing'
          ? <span className="vc-spinner" aria-hidden="true" />
          : phase === 'playing'
            ? <StopIcon size={12} />
            : <SpeakerIcon size={16} />}
      </button>
      {notice !== null && (
        <span className="vc-listenNotice" role="status">
          {t(notice.key)}
          {notice.action === 'settings' && (
            <>
              {' '}
              <button
                type="button"
                className="vc-linkAction"
                onClick={() => {
                  try { props.openSettings?.() } catch { /* the notice stays as guidance */ }
                }}
              >
                {t('openSettings')}
              </button>
            </>
          )}
        </span>
      )}
    </span>
  )
}
