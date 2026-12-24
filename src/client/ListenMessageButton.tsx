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
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { failureCode, fetchStatus, speakText } from './api.ts'
import { assistantTextForAction } from './controls.ts'
import { SpeakerIcon, StopIcon } from './icons.tsx'
import { en } from './locales.ts'
import { playAudioBlob, stopCurrentPlayback } from './player.ts'
import { normalizeReadAloudScope, type ReadAloudScope } from '../protocol.ts'
import { CLIENT_CSS } from './styles.ts'
import type { Translate } from './VoiceButton.tsx'

export interface ListenMessageButtonProps {
  /** Durable id of the finalized assistant message (unused: the text is resolved from the rendered message). */
  messageId?: string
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

  useEffect(() => {
    let cancelled = false
    void fetchStatus(false).then((status) => {
      if (!cancelled) setScope(normalizeReadAloudScope(status.settings?.readAloudScope))
    }).catch(() => {
      if (!cancelled) setScope('both')
    })
    return () => { cancelled = true }
  }, [])

  const stopListening = useCallback((): void => {
    generationRef.current += 1
    abortRef.current?.abort()
    abortRef.current = undefined
    stopRef.current?.()
    stopRef.current = undefined
    setPhase('idle')
  }, [])

  // Stop synthesis/playback when the action unmounts (message leaves the view).
  useEffect(() => stopListening, [stopListening])

  const failWith = useCallback((next: Notice, generation: number): void => {
    if (generation !== generationRef.current) return
    abortRef.current = undefined
    setPhase('idle')
    setNotice(next)
  }, [])

  const listen = useCallback(async (): Promise<void> => {
    stopCurrentPlayback()
    stopRef.current = undefined
    const generation = ++generationRef.current
    setNotice(null)
    const text = assistantTextForAction(rootRef.current)
    if (text === '') {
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
          if (generation === generationRef.current) setPhase('idle')
        },
        onError: () => {
          if (generation === generationRef.current) {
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
  }, [failWith])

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
