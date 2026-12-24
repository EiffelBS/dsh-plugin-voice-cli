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
export declare const AUTO_READ_PENDING_TTL_MS = 30000;
export type AssistantAutoReadEvent = {
    readonly kind: 'finalized';
    readonly sessionId: string;
    readonly turn: number;
} | {
    readonly kind: 'availability';
    readonly sessionId: string;
} | {
    readonly kind: 'dictation-started';
    readonly sessionId: string;
};
export type AssistantAutoReadClaim = 'start' | 'wait' | 'none';
type AssistantAutoReadListener = (event: AssistantAutoReadEvent) => void;
/** Allocate a unique key identifying one reading owner (one button instance). */
export declare function createReadingKey(prefix: string): string;
/**
 * Record that a turn just finalized in a session. Idempotent per turn: a
 * second observer of the same conversation re-emitting changes nothing.
 */
export declare function emitAssistantFinalized(sessionId: string, turn: number, now?: number): void;
/** Subscribe to coordinator events; returns the unsubscribe function. */
export declare function subscribeAssistantAutoRead(listener: AssistantAutoReadListener): () => void;
/**
 * Publish whether dictation capture is running in a session. While busy, a
 * pending auto-read waits instead of speaking over the microphone; the
 * transition back to idle is broadcast so the waiting action can start.
 */
export declare function setAssistantDictationBusy(sessionId: string, busy: boolean): void;
/** Whether dictation capture is currently running in this session. */
export declare function isAssistantDictationBusy(sessionId: string): boolean;
/** Announce that a dictation just started, so an automatic reading stops at once. */
export declare function notifyAssistantDictationStarted(sessionId: string): void;
/** The key of the reading currently owning the shared voice, or null when free. */
export declare function assistantReadingHolder(): string | null;
/** Take the shared voice when free; false while another reading owns it. */
export declare function tryClaimAssistantReading(key: string): boolean;
/**
 * Take the shared voice regardless (a deliberate user click supersedes any
 * automatic reading), broadcasting the change so waiters stay waiting.
 */
export declare function forceClaimAssistantReading(key: string): void;
/** Release the shared voice when this owner still holds it. */
export declare function releaseAssistantReading(key: string): void;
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
export declare function claimPendingAssistantRead(sessionId: string, turn: number, readingKey: string, maxAgeMs: number, now?: number): AssistantAutoReadClaim;
/** Drop a finalized hint without reading (a manual Listen of that message supersedes it). */
export declare function discardPendingAssistantRead(sessionId: string, turn: number): void;
/** Forget every pending hint and the dictation flag of a session that was left. */
export declare function clearAssistantFinalizedForSession(sessionId: string): void;
/** Reset all coordinator state. For tests only. */
export declare function resetAssistantAutoReadState(): void;
/** The slice of a Chat timeline turn the finalization tracker reads. */
export interface AssistantTimelineTurnLike {
    readonly end?: {
        readonly seq: number;
    } | undefined;
}
/** The slice of the chat snapshot the finalization observer subscribes to. */
export interface ChatSnapshotLike {
    readonly timeline: {
        readonly turns: ReadonlyMap<number, AssistantTimelineTurnLike>;
    };
}
/** Structural `useChat` standard prop (a selector hook over the chat snapshot). */
export type UseChatLike = <T>(selector: (snapshot: ChatSnapshotLike) => T) => T;
/** The slice of the session snapshot the finalization observer reads. */
export interface SessionOpenLike {
    readonly openState: string;
}
/** Structural `useSession` standard prop (a selector hook over the session snapshot). */
export type UseSessionLike = <T>(selector: (snapshot: SessionOpenLike) => T) => T;
/** One observation of the chat timeline, reduced to what finalization needs. */
export interface AssistantTurnSignal {
    /** Turns present in the loaded window whose `turn/end` has not arrived. */
    readonly openTurns: readonly number[];
    /** Turn holding the greatest `turn/end` seq in the window, or null when none closed yet. */
    readonly latestClosedTurn: number | null;
    /** Greatest `turn/end` seq in the window, or -1 when no turn closed yet. */
    readonly latestClosedEndSeq: number;
}
/** Reduce a chat timeline to its turn signal; a turn with no `end` is still open. */
export declare function assistantTurnSignalOf(turns: ReadonlyMap<number, AssistantTimelineTurnLike>): AssistantTurnSignal;
/** Encode a turn signal as one string that changes only on turn lifecycle events. */
export declare function encodeAssistantTurnSignal(signal: AssistantTurnSignal): string;
/** Decode a string produced by {@link encodeAssistantTurnSignal}. */
export declare function decodeAssistantTurnSignal(text: string): AssistantTurnSignal;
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
export declare class AssistantFinalizationTracker {
    private sessionId;
    private primed;
    private openSeen;
    private highWaterEndSeq;
    /** Forget every observation; the next open observation primes again. */
    reset(): void;
    /**
     * Feed one observation; returns the turns that finalized since the
     * previous one (at most the latest closed turn, which is the only turn
     * that can close between two observations of a sequential conversation).
     */
    observe(sessionId: string, isOpen: boolean, signal: AssistantTurnSignal): number[];
}
export {};
