/**
 * Local read-aloud playback shared by the composer listen button and the
 * per-message listen actions.
 *
 * One playback runs at a time in the whole page: starting a new one stops
 * the previous (and reports the stop to its owner so its button resets).
 * Audio is played from an object URL created from the synthesized WAV
 * blob — the browser never fetches any URL for playback, so nothing about
 * the text or the audio leaves the machine beyond the same-origin Host
 * synthesis request itself.
 */

export interface PlaybackHandlers {
  /** Playback finished on its own (or was stopped): reset the owner's UI. */
  onStopped?: () => void
  /** The audio element failed to play (decode error, blocked autoplay…). */
  onError?: () => void
}

interface CurrentPlayback {
  stop(): void
}

let current: CurrentPlayback | undefined

/** Stop whatever is playing right now (its owner is notified). */
export function stopCurrentPlayback(): void {
  const playback = current
  current = undefined
  playback?.stop()
}

/**
 * Play one synthesized WAV blob now, stopping any playback already running.
 * Returns a stop function for this playback; calling it (or
 * stopCurrentPlayback) pauses, rewinds, unloads the object URL, and fires
 * the owner's onStopped exactly once.
 */
export function playAudioBlob(blob: Blob, handlers: PlaybackHandlers = {}): () => void {
  stopCurrentPlayback()
  const audio = new Audio()
  const url = URL.createObjectURL(blob)
  audio.src = url
  audio.preload = 'auto'
  let settled = false
  const playback: CurrentPlayback = {
    stop(): void {
      if (settled) return
      settled = true
      if (current === playback) current = undefined
      try { audio.pause() } catch { /* already gone */ }
      audio.removeAttribute('src')
      try { audio.load() } catch { /* unloading is best-effort */ }
      URL.revokeObjectURL(url)
      handlers.onStopped?.()
    },
  }
  current = playback
  audio.addEventListener('ended', () => playback.stop())
  audio.addEventListener('error', () => {
    if (settled) return
    playback.stop()
    handlers.onError?.()
  })
  void audio.play().catch(() => {
    if (settled) return
    playback.stop()
    handlers.onError?.()
  })
  return () => playback.stop()
}
