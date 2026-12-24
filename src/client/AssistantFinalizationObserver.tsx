/**
 * Invisible observer mounted beside the composer VoiceButton: it subscribes
 * to the standard `useChat`/`useSession` slot hooks and reports every turn
 * that closes while the conversation window is open to the automatic
 * read-aloud coordinator (see assistant-auto-read.ts for why an observed
 * open→closed transition — and only that — counts as "just finalized").
 *
 * The chat selector returns one small string that changes only when a turn
 * opens or closes, never while tokens stream, so a long conversation costs
 * nothing per streamed chunk beyond the selector's own timeline scan.
 */
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import {
  AssistantFinalizationTracker,
  assistantTurnSignalOf,
  clearAssistantFinalizedForSession,
  decodeAssistantTurnSignal,
  emitAssistantFinalized,
  encodeAssistantTurnSignal,
  type UseChatLike,
  type UseSessionLike,
} from './assistant-auto-read.ts'

export interface AssistantFinalizationObserverProps {
  sessionId?: string
  useChat: UseChatLike
  useSession: UseSessionLike
}

/** Stable selector: encode the timeline signal as one lifecycle-only string. */
function chatTurnSignal(snapshot: { timeline: { turns: ReadonlyMap<number, { end?: { seq: number } | undefined }> } }): string {
  return encodeAssistantTurnSignal(assistantTurnSignalOf(snapshot.timeline.turns))
}

export function AssistantFinalizationObserver(props: AssistantFinalizationObserverProps): ReactNode {
  const { useChat, useSession } = props
  const sessionKey = props.sessionId ?? ''
  const signal = useChat(chatTurnSignal)
  const openState = useSession(snapshot => snapshot.openState)
  const trackerRef = useRef<AssistantFinalizationTracker | null>(null)
  trackerRef.current ??= new AssistantFinalizationTracker()

  useEffect(() => {
    const tracker = trackerRef.current
    if (tracker === null) return
    const finalized = tracker.observe(sessionKey, openState === 'open', decodeAssistantTurnSignal(signal))
    for (const turn of finalized) emitAssistantFinalized(sessionKey, turn)
  }, [sessionKey, openState, signal])

  // Leaving the conversation (or switching to another one) drops every
  // pending hint of the old session: coming back must never resurrect a
  // reply that finalized while nobody was listening here.
  useEffect(() => () => {
    clearAssistantFinalizedForSession(sessionKey)
  }, [sessionKey])

  return null
}
