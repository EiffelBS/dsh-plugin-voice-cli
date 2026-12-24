/**
 * Automatic read-aloud of freshly finalized assistant replies: the shared
 * browser-side coordinator between the observers that notice a turn closing
 * and the per-message Listen actions that actually speak.
 *
 * Why this exists (spike conclusions, DSH 0.3.0-rc.4): the assistant-actions
 * slot mounts one Listen button per finalized message, but mounting alone is
 * not a finalization signal — the chat list is windowed, so scrolling back
 * through history mounts old messages exactly the same way. The reliable
 * signal is the conversation store both slots already receive as standard
 * props (`useChat`): its `timeline.turns` map moves a turn from open
 * (`end` absent) to closed (`end` is the durable `turn/end` event) in the
 * same publication that makes the turn's action row appear. A coordinator
 * that primes itself with every turn already present when the conversation
 * opens, then emits only for a turn it previously saw open and now sees
 * closed, therefore never fires for history: page loads, older-page loads,
 * turn jumps, and resyncs all present their turns already closed (or not at
 * all), and the prime absorbs them.
 *
 * The emission is only a hint keyed by (session, turn). The Listen action
 * for that turn consumes it — at mount it must be fresh (a reply scrolled
 * back to much later stays silent), while a button that was already mounted
 * and waiting behind a dictation or another reading may consume it when the
 * way clears, however long that took. Failures are silent by design: this
 * module only ever decides "speak now / wait / never", never a user-facing
 * message.
 */

/** How long a finalized hint stays actionable for a Listen action that mounts late. */
export const AUTO_READ_PENDING_TTL_MS = 30_000

export type AssistantAutoReadEvent =
  | { readonly kind: 'finalized'; readonly sessionId: string; readonly turn: number }
  | { readonly kind: 'availability'; readonly sessionId: string }
  | { readonly kind: 'dictation-started'; readonly sessionId: string }

export type AssistantAutoReadClaim = 'start' | 'wait' | 'none'

type AssistantAutoReadListener = (event: AssistantAutoReadEvent) => void

interface PendingFinalized {
  readonly sessionId: string
  readonly turn: number
  readonly at: number
}

const pending = new Map<string, PendingFinalized>()
const listeners = new Set<AssistantAutoReadListener>()
const dictationBusySessions = new Set<string>()
let readingHolder: string | null = null
let readingKeyCounter = 0

function pendingKey(sessionId: string, turn: number): string {
  return `${sessionId}\u0000${turn}`
}

function notify(event: AssistantAutoReadEvent): void {
  for (const listener of [...listeners]) {
    try {
      listener(event)
    } catch {
      /* a broken listener must never break the coordinator or the chat */
    }
  }
}

/** Allocate a unique key identifying one reading owner (one button instance). */
export function createReadingKey(prefix: string): string {
  readingKeyCounter += 1
  return `${prefix}:${readingKeyCounter}`
}

/**
 * Record that a turn just finalized in a session. Idempotent per turn: a
 * second observer of the same conversation re-emitting changes nothing.
 */
export function emitAssistantFinalized(sessionId: string, turn: number, now = Date.now()): void {
  pending.set(pendingKey(sessionId, turn), { sessionId, turn, at: now })
  notify({ kind: 'finalized', sessionId, turn })
}

/** Subscribe to coordinator events; returns the unsubscribe function. */
export function subscribeAssistantAutoRead(listener: AssistantAutoReadListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Publish whether dictation capture is running in a session. While busy, a
 * pending auto-read waits instead of speaking over the microphone; the
 * transition back to idle is broadcast so the waiting action can start.
 */
export function setAssistantDictationBusy(sessionId: string, busy: boolean): void {
  const was = dictationBusySessions.has(sessionId)
  if (busy) dictationBusySessions.add(sessionId)
  else dictationBusySessions.delete(sessionId)
  if (was !== busy) notify({ kind: 'availability', sessionId })
}

/** Whether dictation capture is currently running in this session. */
export function isAssistantDictationBusy(sessionId: string): boolean {
  return dictationBusySessions.has(sessionId)
}

/** Announce that a dictation just started, so an automatic reading stops at once. */
export function notifyAssistantDictationStarted(sessionId: string): void {
  notify({ kind: 'dictation-started', sessionId })
}

/** The key of the reading currently owning the shared voice, or null when free. */
export function assistantReadingHolder(): string | null {
  return readingHolder
}

/** Take the shared voice when free; false while another reading owns it. */
export function tryClaimAssistantReading(key: string): boolean {
  if (readingHolder !== null && readingHolder !== key) return false
  const wasFree = readingHolder === null
  readingHolder = key
  if (wasFree) notify({ kind: 'availability', sessionId: '' })
  return true
}

/**
 * Take the shared voice regardless (a deliberate user click supersedes any
 * automatic reading), broadcasting the change so waiters stay waiting.
 */
export function forceClaimAssistantReading(key: string): void {
  readingHolder = key
  notify({ kind: 'availability', sessionId: '' })
}

/** Release the shared voice when this owner still holds it. */
export function releaseAssistantReading(key: string): void {
  if (readingHolder !== key) return
  readingHolder = null
  notify({ kind: 'availability', sessionId: '' })
}

/**
 * Try to turn a finalized hint into a reading for `readingKey`.
 *
 * - 'none': nothing pending for this (session, turn), or the hint expired
 *   (only checked while no dictation is running, so a dictation that
 *   outlasts the TTL still gets its deferred reading once capture ends).
 * - 'wait': pending, but dictation is capturing in this session or another
 *   reading owns the voice; the caller stays subscribed and retries on the
 *   next availability event.
 * - 'start': the hint is consumed and the voice is claimed for `readingKey`;
 *   the caller must release it when its reading ends.
 */
export function claimPendingAssistantRead(
  sessionId: string,
  turn: number,
  readingKey: string,
  maxAgeMs: number,
  now = Date.now(),
): AssistantAutoReadClaim {
  const entry = pending.get(pendingKey(sessionId, turn))
  if (entry === undefined) return 'none'
  if (isAssistantDictationBusy(sessionId)) return 'wait'
  if (now - entry.at > maxAgeMs) {
    pending.delete(pendingKey(sessionId, turn))
    return 'none'
  }
  if (readingHolder !== null && readingHolder !== readingKey) return 'wait'
  pending.delete(pendingKey(sessionId, turn))
  readingHolder = readingKey
  notify({ kind: 'availability', sessionId })
  return 'start'
}

/** Drop a finalized hint without reading (a manual Listen of that message supersedes it). */
export function discardPendingAssistantRead(sessionId: string, turn: number): void {
  pending.delete(pendingKey(sessionId, turn))
}

/** Forget every pending hint and the dictation flag of a session that was left. */
export function clearAssistantFinalizedForSession(sessionId: string): void {
  for (const [key, entry] of pending) {
    if (entry.sessionId === sessionId) pending.delete(key)
  }
  dictationBusySessions.delete(sessionId)
}

/** Reset all coordinator state. For tests only. */
export function resetAssistantAutoReadState(): void {
  pending.clear()
  listeners.clear()
  dictationBusySessions.clear()
  readingHolder = null
}

/** The slice of a Chat timeline turn the finalization tracker reads. */
export interface AssistantTimelineTurnLike {
  readonly end?: { readonly seq: number } | undefined
}

/** The slice of the chat snapshot the finalization observer subscribes to. */
export interface ChatSnapshotLike {
  readonly timeline: {
    readonly turns: ReadonlyMap<number, AssistantTimelineTurnLike>
  }
}

/** Structural `useChat` standard prop (a selector hook over the chat snapshot). */
export type UseChatLike = <T>(selector: (snapshot: ChatSnapshotLike) => T) => T

/** The slice of the session snapshot the finalization observer reads. */
export interface SessionOpenLike {
  readonly openState: string
}

/** Structural `useSession` standard prop (a selector hook over the session snapshot). */
export type UseSessionLike = <T>(selector: (snapshot: SessionOpenLike) => T) => T

/** One observation of the chat timeline, reduced to what finalization needs. */
export interface AssistantTurnSignal {
  /** Turns present in the loaded window whose `turn/end` has not arrived. */
  readonly openTurns: readonly number[]
  /** Turn holding the greatest `turn/end` seq in the window, or null when none closed yet. */
  readonly latestClosedTurn: number | null
  /** Greatest `turn/end` seq in the window, or -1 when no turn closed yet. */
  readonly latestClosedEndSeq: number
}

/** Reduce a chat timeline to its turn signal; a turn with no `end` is still open. */
export function assistantTurnSignalOf(
  turns: ReadonlyMap<number, AssistantTimelineTurnLike>,
): AssistantTurnSignal {
  const openTurns: number[] = []
  let latestClosedTurn: number | null = null
  let latestClosedEndSeq = -1
  for (const [turn, location] of turns) {
    if (location.end === undefined) {
      openTurns.push(turn)
    } else if (location.end.seq > latestClosedEndSeq) {
      latestClosedEndSeq = location.end.seq
      latestClosedTurn = turn
    }
  }
  openTurns.sort((left, right) => left - right)
  return { openTurns, latestClosedTurn, latestClosedEndSeq }
}

/** Encode a turn signal as one string that changes only on turn lifecycle events. */
export function encodeAssistantTurnSignal(signal: AssistantTurnSignal): string {
  return `${signal.openTurns.join(',')}|${signal.latestClosedTurn ?? ''}:${signal.latestClosedEndSeq}`
}

/** Decode a string produced by {@link encodeAssistantTurnSignal}. */
export function decodeAssistantTurnSignal(text: string): AssistantTurnSignal {
  const [openText, closedText] = text.split('|')
  const openTurns = (openText ?? '').split(',')
    .filter(part => part !== '')
    .map(part => Number(part))
    .filter(turn => Number.isInteger(turn) && turn >= 0)
  const [turnText = '', seqText = ''] = (closedText ?? '').split(':')
  const closedTurn = Number(turnText)
  const closedSeq = seqText === '' ? -1 : Number(seqText)
  return {
    openTurns,
    latestClosedTurn: turnText !== '' && Number.isInteger(closedTurn) && closedTurn >= 0 ? closedTurn : null,
    latestClosedEndSeq: Number.isFinite(closedSeq) && closedSeq >= 0 ? closedSeq : -1,
  }
}

/**
 * Stateful open→closed transition detector for one conversation occurrence.
 *
 * Prime rule: the first observation while the session window is open only
 * records what is already there (open turns and the greatest closed end
 * seq); history that arrives already closed can therefore never emit.
 * While the window is not open (loading, resync) observations are ignored
 * and the next open observation re-primes. Afterwards a turn emits exactly
 * when the greatest closed end seq grows past everything seen before *and*
 * that turn was observed open earlier — a turn first seen already closed
 * (an older page, a jump target, a restored window) only raises the prime.
 */
export class AssistantFinalizationTracker {
  private sessionId: string | null = null
  private primed = false
  private openSeen = new Set<number>()
  private highWaterEndSeq = -1

  /** Forget every observation; the next open observation primes again. */
  reset(): void {
    this.sessionId = null
    this.primed = false
    this.openSeen = new Set()
    this.highWaterEndSeq = -1
  }

  /**
   * Feed one observation; returns the turns that finalized since the
   * previous one (at most the latest closed turn, which is the only turn
   * that can close between two observations of a sequential conversation).
   */
  observe(sessionId: string, isOpen: boolean, signal: AssistantTurnSignal): number[] {
    if (sessionId !== this.sessionId) {
      this.sessionId = sessionId
      this.primed = false
      this.openSeen = new Set()
      this.highWaterEndSeq = -1
    }
    if (!isOpen) {
      this.primed = false
      return []
    }
    if (!this.primed) {
      this.primed = true
      this.openSeen = new Set(signal.openTurns)
      this.highWaterEndSeq = signal.latestClosedEndSeq
      return []
    }
    const emitted: number[] = []
    if (signal.latestClosedEndSeq > this.highWaterEndSeq) {
      if (signal.latestClosedTurn !== null && this.openSeen.has(signal.latestClosedTurn)) {
        emitted.push(signal.latestClosedTurn)
      }
      this.highWaterEndSeq = signal.latestClosedEndSeq
    }
    this.openSeen = new Set(signal.openTurns)
    return emitted
  }
}
