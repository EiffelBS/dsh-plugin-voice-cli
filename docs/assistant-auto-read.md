# Automatic assistant-reply reading: finalization signal spike

How the client knows an assistant reply *just* finished — investigated
against the DSH 0.3.0-rc.4 client packages (`dsh-client-ui-conversation`,
`dsh-client-ui-chat`, `dsh-client-ui-read-aloud`). No code changed in DSH;
the signal below is consumed through the standard slot props this plugin
already receives.

## Candidates considered

1. **Mounting of the per-message Listen action.** Rejected. The
   `conversation.chat.assistant-actions` slot mounts for every finalized
   message the windowed chat list renders, so scrolling back through
   history mounts old actions exactly like a fresh reply does. Mount-only
   heuristics (including "remember seen ids in page memory") cannot tell
   a first-rendered old reply from a just-finalized one once the user
   scrolls — and ids seen before a reload are gone anyway.

2. **The native read-aloud plugin's reader.** It does not observe
   finalization at all: its action mounts per message like ours and reads
   by message id through a Host Remote on click. Nothing to reuse, but it
   confirms the action slot is the right mouthpiece.

3. **The conversation store (`useChat` standard prop).** Every `session`
   slot component receives selector hooks including `useChat` and
   `useSession`. The chat snapshot carries `timeline.turns`: one
   `TurnLocation` per loaded turn with its `turn/start` and `turn/end`
   events. A turn whose `end` is absent is still open; the publication
   that delivers `turn/end` is the same one that gives the turn its
   closing action row (`data-turn-tail`, message id). This is a durable,
   incremental lifecycle signal, not a rendering artifact.

## Chosen mechanism

`AssistantFinalizationObserver` (mounted invisibly beside the composer
activity, the one component always present while a conversation is open)
subscribes to `useChat`/`useSession` and feeds an
`AssistantFinalizationTracker`:

- **Prime:** the first observation while the session window is `open`
  records the open turns and the greatest closed `turn/end` seq already
  present, and emits nothing. History delivered by page loads, older-page
  loads, turn jumps, and resyncs therefore stays silent. While the window
  is not `open` (`loading`, resync), observations are ignored and the
  next open observation re-primes.
- **Emit:** afterwards, when the greatest closed end seq grows *and* that
  turn was previously observed open, the tracker reports it finalized.
  A turn first seen already closed (any window replacement) only raises
  the prime. The running turn of a blank session is covered: it is seen
  open at prime or on `turn/start`, then emits on close.
- The chat selector encodes the signal as one small string that changes
  only on turn lifecycle events, never per streamed token.

The emission is a hint keyed by `(sessionId, turn)` held by
`assistant-auto-read.ts`. The Listen action for that turn — which knows
its own turn from the `data-turn-tail` marker — consumes it:

- A mounted action reacts to the live hint, waiting out dictation capture
  in its session and any other reading holding the shared voice
  (`wait`), then speaks when the way clears.
- An action mounting after the hint honors it only within a 30 s
  freshness window, so scrolling back to an old reply never speaks.
- Consumption is one-shot; a manual Listen click discards the hint.
- Leaving the conversation clears the session's hints.

Guards live in the same coordinator: dictation-busy publication from the
composer activity (checking/starting/recording/transcribing), a
dictation-started event that stops an *automatic* reading (never a
manual one), and a single page-wide reading claim shared with the
composer Listen buttons and the automatic read-after-insert. Every
automatic failure (setting off, scope excluding replies, no voice, text
too long, synthesis error) is silent: no notice, no retry, dictation and
conversation unaffected.

## Residual risks

- If two turns were somehow observed closing in one batch, only the
  latest (the only one a sequential conversation can have just closed)
  is emitted; a missed reading is the failure direction, never a false
  one from history.
- The tracker reads the timeline shape feature-detectedly (`end` absent =
  open); if a future DSH reshapes `TurnLocation`, the observer goes
  quiet and manual Listen is unaffected.
