// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  AUTO_READ_PENDING_TTL_MS,
  AssistantFinalizationTracker,
  assistantTurnSignalOf,
  claimPendingAssistantRead,
  createReadingKey,
  decodeAssistantTurnSignal,
  discardPendingAssistantRead,
  emitAssistantFinalized,
  encodeAssistantTurnSignal,
  forceClaimAssistantReading,
  isAssistantDictationBusy,
  releaseAssistantReading,
  resetAssistantAutoReadState,
  setAssistantDictationBusy,
  subscribeAssistantAutoRead,
  tryClaimAssistantReading,
  type AssistantTurnSignal,
  type UseChatLike,
  type UseSessionLike,
} from '../src/client/assistant-auto-read.ts'
import { AssistantFinalizationObserver } from '../src/client/AssistantFinalizationObserver.tsx'

function signal(openTurns: number[], latestClosedTurn: number | null, latestClosedEndSeq: number): AssistantTurnSignal {
  return { openTurns, latestClosedTurn, latestClosedEndSeq }
}

beforeEach(() => {
  resetAssistantAutoReadState()
})

afterEach(() => {
  cleanup()
  resetAssistantAutoReadState()
})

describe('AssistantFinalizationTracker', () => {
  it('primes on the history already present and never emits for it', () => {
    const tracker = new AssistantFinalizationTracker()
    // Page load: ten closed turns already in the window.
    expect(tracker.observe('s1', true, signal([], 10, 900))).toEqual([])
    // Older page loaded by scrolling: still closed, no emission.
    expect(tracker.observe('s1', true, signal([], 10, 900))).toEqual([])
  })

  it('emits exactly when a turn seen open closes', () => {
    const tracker = new AssistantFinalizationTracker()
    expect(tracker.observe('s1', true, signal([], 10, 900))).toEqual([])
    expect(tracker.observe('s1', true, signal([11], 10, 900))).toEqual([])
    expect(tracker.observe('s1', true, signal([], 11, 980))).toEqual([11])
    // The same closed turn observed again does not re-emit.
    expect(tracker.observe('s1', true, signal([], 11, 980))).toEqual([])
  })

  it('does not emit for a turn first seen already closed (jump or resync window)', () => {
    const tracker = new AssistantFinalizationTracker()
    expect(tracker.observe('s1', true, signal([11], 10, 900))).toEqual([])
    // Window replaced by a jump: turn 12 appears closed without ever being open here.
    expect(tracker.observe('s1', true, signal([], 12, 1200))).toEqual([])
    // Coming back to the tail does not emit for 12 again, and a later real close does.
    expect(tracker.observe('s1', true, signal([13], 12, 1200))).toEqual([])
    expect(tracker.observe('s1', true, signal([], 13, 1400))).toEqual([13])
  })

  it('ignores observations while the window is not open and re-primes afterwards', () => {
    const tracker = new AssistantFinalizationTracker()
    expect(tracker.observe('s1', true, signal([11], 10, 900))).toEqual([])
    // Resync: window loading, then restored with turn 11 already closed.
    expect(tracker.observe('s1', false, signal([], 11, 980))).toEqual([])
    expect(tracker.observe('s1', true, signal([], 11, 980))).toEqual([])
    // A genuinely new turn still emits after the re-prime.
    expect(tracker.observe('s1', true, signal([12], 11, 980))).toEqual([])
    expect(tracker.observe('s1', true, signal([], 12, 1100))).toEqual([12])
  })

  it('starts over per session and handles the very first turn of a blank session', () => {
    const tracker = new AssistantFinalizationTracker()
    expect(tracker.observe('blank', true, signal([], null, -1))).toEqual([])
    expect(tracker.observe('blank', true, signal([1], null, -1))).toEqual([])
    expect(tracker.observe('blank', true, signal([], 1, 42))).toEqual([1])
    // Another session primes independently; its history stays silent.
    expect(tracker.observe('s2', true, signal([], 7, 700))).toEqual([])
    expect(tracker.observe('s2', true, signal([8], 7, 700))).toEqual([])
    expect(tracker.observe('s2', true, signal([], 8, 800))).toEqual([8])
  })

  it('reduces and round-trips a timeline signal', () => {
    const turns = new Map<number, { end?: { seq: number } | undefined }>([
      [3, { end: { seq: 30 } }],
      [1, { end: { seq: 10 } }],
      [2, {}],
      [4, { end: { seq: 44 } }],
    ])
    const reduced = assistantTurnSignalOf(turns)
    expect(reduced).toEqual(signal([2], 4, 44))
    expect(decodeAssistantTurnSignal(encodeAssistantTurnSignal(reduced))).toEqual(reduced)
    expect(decodeAssistantTurnSignal('|')).toEqual(signal([], null, -1))
    expect(decodeAssistantTurnSignal('garbage')).toEqual(signal([], null, -1))
  })
})

describe('assistant auto-read coordinator', () => {
  it('hands a fresh hint to its Listen action exactly once', () => {
    const key = createReadingKey('listen')
    emitAssistantFinalized('s1', 11, 1_000)
    expect(claimPendingAssistantRead('s1', 11, key, AUTO_READ_PENDING_TTL_MS, 1_500)).toBe('start')
    // Consumed: neither the same action nor another one starts again.
    expect(claimPendingAssistantRead('s1', 11, key, AUTO_READ_PENDING_TTL_MS, 1_600)).toBe('none')
    expect(claimPendingAssistantRead('s1', 11, createReadingKey('listen'), AUTO_READ_PENDING_TTL_MS, 1_600)).toBe('none')
    expect(claimPendingAssistantRead('s1', 12, key, AUTO_READ_PENDING_TTL_MS, 1_600)).toBe('none')
  })

  it('expires a hint for a late mount but not while dictation is running', () => {
    const key = createReadingKey('listen')
    emitAssistantFinalized('s1', 11, 1_000)
    expect(claimPendingAssistantRead('s1', 11, key, AUTO_READ_PENDING_TTL_MS, 1_000 + AUTO_READ_PENDING_TTL_MS + 1)).toBe('none')
    emitAssistantFinalized('s1', 12, 1_000)
    setAssistantDictationBusy('s1', true)
    expect(isAssistantDictationBusy('s1')).toBe(true)
    // The dictation outlasts the freshness window; the hint still waits.
    expect(claimPendingAssistantRead('s1', 12, key, AUTO_READ_PENDING_TTL_MS, 1_000 + AUTO_READ_PENDING_TTL_MS + 60_000)).toBe('wait')
    setAssistantDictationBusy('s1', false)
    expect(claimPendingAssistantRead('s1', 12, key, Number.POSITIVE_INFINITY, 1_000 + AUTO_READ_PENDING_TTL_MS + 60_000)).toBe('start')
  })

  it('never starts while another reading owns the voice, and a manual claim supersedes', () => {
    const autoKey = createReadingKey('listen')
    const ownerKey = createReadingKey('composer')
    expect(tryClaimAssistantReading(ownerKey)).toBe(true)
    expect(tryClaimAssistantReading(autoKey)).toBe(false)
    emitAssistantFinalized('s1', 11, 1_000)
    expect(claimPendingAssistantRead('s1', 11, autoKey, AUTO_READ_PENDING_TTL_MS, 1_100)).toBe('wait')
    releaseAssistantReading(ownerKey)
    // Releasing someone else's claim changes nothing.
    releaseAssistantReading(ownerKey)
    expect(claimPendingAssistantRead('s1', 11, autoKey, AUTO_READ_PENDING_TTL_MS, 1_200)).toBe('start')
    // A deliberate click force-takes the voice; the old owner's release is a no-op.
    const clickKey = createReadingKey('listen')
    forceClaimAssistantReading(clickKey)
    releaseAssistantReading(autoKey)
    expect(tryClaimAssistantReading(createReadingKey('listen'))).toBe(false)
    releaseAssistantReading(clickKey)
    expect(tryClaimAssistantReading(autoKey)).toBe(true)
  })

  it('discards a hint a manual Listen superseded and notifies subscribers', () => {
    const events: string[] = []
    const off = subscribeAssistantAutoRead((event) => {
      events.push(event.kind === 'finalized' ? `finalized:${event.turn}` : event.kind)
    })
    emitAssistantFinalized('s1', 11, 1_000)
    discardPendingAssistantRead('s1', 11)
    expect(claimPendingAssistantRead('s1', 11, createReadingKey('listen'), AUTO_READ_PENDING_TTL_MS, 1_100)).toBe('none')
    setAssistantDictationBusy('s1', true)
    setAssistantDictationBusy('s1', true)
    setAssistantDictationBusy('s1', false)
    off()
    emitAssistantFinalized('s1', 12, 2_000)
    expect(events).toEqual(['finalized:11', 'availability', 'availability'])
  })
})

describe('AssistantFinalizationObserver', () => {
  it('emits only for an open turn that closes while the window is open', () => {
    const turns = new Map<number, { end?: { seq: number } | undefined }>()
    let openState = 'loading'
    const useChat: UseChatLike = (selector) => selector({ timeline: { turns } })
    const useSession: UseSessionLike = (selector) => selector({ openState })
    const seen: number[] = []
    const off = subscribeAssistantAutoRead((event) => {
      if (event.kind === 'finalized') seen.push(event.turn)
    })

    // A fresh element per rerender: reusing one element object would hit
    // React's element bailout and never re-read the fake stores.
    const view = () => <AssistantFinalizationObserver sessionId="s1" useChat={useChat} useSession={useSession} />
    const { rerender } = render(view())

    // History arrives while loading, then the window opens: prime only.
    turns.set(8, { end: { seq: 800 } })
    rerender(view())
    openState = 'open'
    rerender(view())
    expect(seen).toEqual([])

    // Turn 9 opens, streams (signal unchanged in shape), then closes.
    turns.set(9, {})
    rerender(view())
    rerender(view())
    expect(seen).toEqual([])
    turns.set(9, { end: { seq: 900 } })
    rerender(view())
    expect(seen).toEqual([9])

    // A later history page does not re-emit, and leaving the session clears hints.
    rerender(view())
    expect(seen).toEqual([9])
    off()
  })
})
