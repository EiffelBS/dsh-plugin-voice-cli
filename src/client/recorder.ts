/**
 * Browser microphone capture and conversion to the canonical 16 kHz mono
 * PCM16 WAV accepted by the Host.
 */
import { AUDIO_SAMPLE_RATE } from '../protocol.ts'

export type RecorderErrorKind =
  | 'unavailable'
  | 'insecure'
  | 'permission'
  | 'device-missing'
  | 'empty'
  | 'decode'
  | 'cancelled'
  | 'interrupted'

export class RecorderError extends Error {
  readonly kind: RecorderErrorKind

  constructor(kind: RecorderErrorKind) {
    super(kind)
    this.name = 'RecorderError'
    this.kind = kind
  }
}

/** Encode mono floating point samples as a complete little-endian PCM16 WAV. */
export function encodeWav(samples: Float32Array): Uint8Array<ArrayBuffer> {
  const dataLength = samples.length * 2
  const buffer = new ArrayBuffer(44 + dataLength)
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  const text = (offset: number, value: string): void => {
    for (let i = 0; i < value.length; i++) bytes[offset + i] = value.charCodeAt(i)
  }
  text(0, 'RIFF')
  view.setUint32(4, 36 + dataLength, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, AUDIO_SAMPLE_RATE, true)
  view.setUint32(28, AUDIO_SAMPLE_RATE * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, dataLength, true)
  for (let i = 0; i < samples.length; i++) {
    const raw = samples[i] ?? 0
    const clamped = raw > 1 ? 1 : raw < -1 ? -1 : raw
    view.setInt16(44 + i * 2, Math.round(clamped * (clamped < 0 ? 32768 : 32767)), true)
  }
  return bytes
}

/**
 * Level (RMS, normalized to [-1, 1]) at or above which a frame counts as
 * speech for the automatic silence stop. Deliberately cautious: quiet-room
 * microphone noise after the browser's own noise suppression sits well
 * below this, while even soft speech at a normal distance clears it.
 */
export const SILENCE_SPEECH_RMS_THRESHOLD = 0.02

/** Loud time needed before the silence stop can fire, in milliseconds. */
export const SILENCE_MIN_SPEECH_MS = 300

/**
 * Decides when a recording has been silent long enough to stop by itself.
 * Pure level/timestamp logic (the recorder feeds it microphone levels), so
 * the behaviour is unit-testable without Web Audio. Speech must accumulate
 * before the stop arms — a click at microphone-open cannot end a recording
 * nobody spoke into — and the silence that stops the recording is measured
 * from the last loud frame, so pauses inside a slow phrase shorter than
 * the configured hangover never cut it.
 */
export class SilenceStopDetector {
  private readonly silenceMs: number
  private readonly thresholdRms: number
  private readonly minSpeechMs: number
  private loudMs = 0
  private lastLoudAtMs: number | undefined
  private lastUpdateAtMs: number | undefined

  constructor(silenceSeconds: number, thresholdRms: number = SILENCE_SPEECH_RMS_THRESHOLD, minSpeechMs: number = SILENCE_MIN_SPEECH_MS) {
    this.silenceMs = Math.max(0, silenceSeconds * 1000)
    this.thresholdRms = thresholdRms
    this.minSpeechMs = minSpeechMs
  }

  /** Feed one measured level (RMS) at `nowMs`; true when recording should stop now. */
  update(rms: number, nowMs: number): boolean {
    const frameMs = this.lastUpdateAtMs === undefined
      ? 0
      : Math.max(0, Math.min(nowMs - this.lastUpdateAtMs, 1000))
    this.lastUpdateAtMs = nowMs
    if (rms >= this.thresholdRms) {
      this.loudMs += frameMs
      this.lastLoudAtMs = nowMs
    }
    return this.loudMs >= this.minSpeechMs
      && this.lastLoudAtMs !== undefined
      && nowMs - this.lastLoudAtMs >= this.silenceMs
  }
}

/** One outcome of feeding a level to the segmented silence detector. */
export type SegmentedSilenceEvent =
  /** Nothing to do: keep recording. */
  | { type: 'none' }
  /**
   * A segment with speech ended: transcribe and insert everything up to
   * `speechEndedAtMs` (the last loud frame, on the same clock as the
   * updates), then keep recording.
   */
  | { type: 'flush'; speechEndedAtMs: number }
  /**
   * A whole hangover passed after a flushed segment without any speech
   * worth keeping: stop the capture for good, with nothing left to
   * transcribe.
   */
  | { type: 'stop' }

/**
 * Segmented counterpart of SilenceStopDetector for long toggle-mode
 * dictations with pauses: every hangover expiry after speech flushes the
 * segment spoken so far (the caller transcribes and inserts it while the
 * recording keeps running), and a second consecutive expiry — a full
 * hangover after a flush with no qualifying speech in between — stops
 * the recording. Before the first flush the detector never stops
 * anything, so a recording nobody spoke into (or only clicked into)
 * still runs until its manual or maximum stop, exactly as before.
 */
export class SegmentedSilenceStopDetector {
  private readonly silenceMs: number
  private readonly thresholdRms: number
  private readonly minSpeechMs: number
  private loudMs = 0
  private lastLoudAtMs: number | undefined
  private lastUpdateAtMs: number | undefined
  private segmentStartedAtMs: number | undefined
  private flushedSegments = 0
  private stopped = false

  constructor(silenceSeconds: number, thresholdRms: number = SILENCE_SPEECH_RMS_THRESHOLD, minSpeechMs: number = SILENCE_MIN_SPEECH_MS) {
    this.silenceMs = Math.max(0, silenceSeconds * 1000)
    this.thresholdRms = thresholdRms
    this.minSpeechMs = minSpeechMs
  }

  /** Feed one measured level (RMS) at `nowMs` and report what it decides. */
  update(rms: number, nowMs: number): SegmentedSilenceEvent {
    if (this.stopped) return { type: 'none' }
    const frameMs = this.lastUpdateAtMs === undefined
      ? 0
      : Math.max(0, Math.min(nowMs - this.lastUpdateAtMs, 1000))
    this.lastUpdateAtMs = nowMs
    if (rms >= this.thresholdRms) {
      this.loudMs += frameMs
      this.lastLoudAtMs = nowMs
    }
    // A segment with enough accumulated speech, followed by the hangover:
    // flush it and open the next segment at this expiry.
    if (this.loudMs >= this.minSpeechMs
      && this.lastLoudAtMs !== undefined
      && nowMs - this.lastLoudAtMs >= this.silenceMs) {
      const speechEndedAtMs = this.lastLoudAtMs
      this.loudMs = 0
      this.lastLoudAtMs = undefined
      this.segmentStartedAtMs = nowMs
      this.flushedSegments += 1
      return { type: 'flush', speechEndedAtMs }
    }
    // A full hangover after a flush without qualifying speech (a stray
    // click below the minimum still counts from its own instant): the
    // dictation is over. Nothing here transcribes the silent tail.
    if (this.flushedSegments > 0
      && this.loudMs < this.minSpeechMs
      && nowMs - (this.lastLoudAtMs ?? this.segmentStartedAtMs ?? nowMs) >= this.silenceMs) {
      this.stopped = true
      return { type: 'stop' }
    }
    return { type: 'none' }
  }
}

/**
 * Shortest segment worth sending to transcription, in 16 kHz samples
 * (200 ms). Mirrors the whole-recording too-short guard in the voice
 * button (a WAV under 44 + 6400 bytes never reaches the model).
 */
export const MIN_SEGMENT_SAMPLES = 3200

/**
 * Sample index at which a flushed segment ends, derived from the decoded
 * samples themselves: the boundary time is converted once on the
 * recording's own clock and then clamped into the decoded buffer, so
 * consecutive segments tile the buffer exactly — every decoded sample is
 * sent once, in order, whatever small clock or codec offset the
 * conversion carries (the boundary sits inside a silence hangover of at
 * least one second, far wider than any such offset).
 */
export function segmentEndSample(boundaryMs: number, startedAtMs: number, totalSamples: number, fromSample: number): number {
  const estimated = Math.round(((boundaryMs - startedAtMs) / 1000) * AUDIO_SAMPLE_RATE)
  if (!Number.isFinite(estimated)) return fromSample
  return Math.max(fromSample, Math.min(Math.max(0, Math.floor(totalSamples)), estimated))
}

/** Window length (100 ms at 16 kHz) for the apparent-speech scan below. */
const APPARENT_SPEECH_WINDOW_SAMPLES = 1600

/**
 * Whether decoded samples contain anything at speech level: any 100 ms
 * window whose RMS reaches the silence detector's threshold. Used to
 * decide whether the silent tail after a second expiry really holds no
 * speech (so it is dropped) or whether the user resumed talking while
 * the last segments were still being transcribed (so it is kept).
 */
export function hasApparentSpeech(samples: ArrayLike<number>, thresholdRms: number = SILENCE_SPEECH_RMS_THRESHOLD): boolean {
  for (let start = 0; start < samples.length; start += APPARENT_SPEECH_WINDOW_SAMPLES) {
    const end = Math.min(samples.length, start + APPARENT_SPEECH_WINDOW_SAMPLES)
    if (end - start < APPARENT_SPEECH_WINDOW_SAMPLES / 2) break
    let sum = 0
    for (let i = start; i < end; i++) {
      const value = samples[i] ?? 0
      sum += value * value
    }
    if (Math.sqrt(sum / (end - start)) >= thresholdRms) return true
  }
  return false
}

/** RMS level of one analyser frame, normalized so full scale is 1. */
export function rmsLevel(samples: ArrayLike<number>, centered: boolean): number {
  let sum = 0
  for (let i = 0; i < samples.length; i++) {
    const value = centered ? (samples[i] ?? 0) : ((samples[i] ?? 128) - 128) / 128
    sum += value * value
  }
  return samples.length === 0 ? 0 : Math.sqrt(sum / samples.length)
}

function errorKind(error: unknown): RecorderErrorKind {
  const name = typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'permission'
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'device-missing'
  return 'unavailable'
}

export interface VoiceRecorderOptions {
  /** Stop by itself after this many seconds without speech; omitted or 0 disables. */
  silenceStopSeconds?: number
  /**
   * Segmented silence mode: each hangover expiry reports a segment to
   * transcribe and insert while recording continues, and a second
   * consecutive expiry without speech reports the final stop. Takes
   * precedence over onSilenceStop.
   */
  segmentedSilence?: boolean
  /** Called once when the (non-segmented) silence stop fires; the recording is still running and stop() proceeds normally. */
  onSilenceStop?: () => void
  /**
   * Segmented mode: called at every hangover expiry after speech, with
   * the last loud instant on the performance clock (see startedAtMs).
   * The recording keeps running; snapshotSamples() decodes everything
   * captured so far without disturbing it.
   */
  onSilenceSegment?: (event: { speechEndedAtMs: number }) => void
  /** Segmented mode: called when a hangover passes after a flushed segment with no speech in between; stop the capture for good. */
  onSilenceEmptyStop?: () => void
}

/** One microphone acquisition; cancel() invalidates pending permission grants. */
export class VoiceRecorder {
  private stream: MediaStream | undefined
  private recorder: MediaRecorder | undefined
  private context: AudioContext | undefined
  private chunks: Blob[] = []
  private aborted = false
  private stopping = false
  private releasePromise: Promise<void> | undefined
  private readonly onInterrupted: (() => void) | undefined
  private readonly silenceStopSeconds: number
  private readonly segmentedSilence: boolean
  private readonly onSilenceStop: (() => void) | undefined
  private readonly onSilenceSegment: ((event: { speechEndedAtMs: number }) => void) | undefined
  private readonly onSilenceEmptyStop: (() => void) | undefined
  private silenceTimer: ReturnType<typeof setInterval> | undefined
  private silenceDetector: SilenceStopDetector | undefined
  private segmentedDetector: SegmentedSilenceStopDetector | undefined
  private silenceFired = false
  private startedAtMsValue: number | undefined
  private levelNodes: AudioNode[] = []

  constructor(onInterrupted?: () => void, options: VoiceRecorderOptions = {}) {
    this.onInterrupted = onInterrupted
    this.silenceStopSeconds = Math.max(0, options.silenceStopSeconds ?? 0)
    this.segmentedSilence = options.segmentedSilence === true
    this.onSilenceStop = options.onSilenceStop
    this.onSilenceSegment = options.onSilenceSegment
    this.onSilenceEmptyStop = options.onSilenceEmptyStop
  }

  /**
   * Instant (performance clock) at which the MediaRecorder started, on
   * the same clock as the silence detector's segment boundaries.
   * Undefined before start() succeeds.
   */
  get startedAtMs(): number | undefined {
    return this.startedAtMsValue
  }

  async start(): Promise<void> {
    if (typeof navigator.mediaDevices?.getUserMedia !== 'function' || typeof globalThis.MediaRecorder === 'undefined') {
      throw new RecorderError(globalThis.isSecureContext === false ? 'insecure' : 'unavailable')
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: { ideal: 1 },
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      })
    } catch (error) {
      if (this.aborted) throw new RecorderError('cancelled')
      throw new RecorderError(errorKind(error))
    }
    if (this.aborted) {
      for (const track of stream.getTracks()) track.stop()
      throw new RecorderError('cancelled')
    }
    this.stream = stream
    try {
      const AudioContextCtor = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (AudioContextCtor === undefined) throw new RecorderError('unavailable')
      const context = new AudioContextCtor()
      this.context = context
      if (context.state === 'suspended') void context.resume().catch(() => undefined)
      const recorder = new MediaRecorder(stream)
      this.recorder = recorder
      recorder.ondataavailable = (event: BlobEvent) => {
        if (!this.aborted && event.data.size > 0) this.chunks.push(event.data)
      }
      recorder.onerror = () => {
        if (!this.aborted && !this.stopping) this.onInterrupted?.()
      }
      for (const track of stream.getAudioTracks()) {
        track.addEventListener('ended', () => {
          if (!this.aborted && !this.stopping) this.onInterrupted?.()
        }, { once: true })
      }
      if (this.aborted) throw new RecorderError('cancelled')
      recorder.start()
      this.startedAtMsValue = performance.now()
      this.startSilenceMonitor()
    } catch (error) {
      await this.release()
      if (error instanceof RecorderError) throw error
      throw new RecorderError('unavailable')
    }
  }

  /** Stop recording, resample to 16 kHz mono, and encode a WAV Blob. */
  async stop(maxDurationSeconds: number): Promise<Blob> {
    const samples = await this.stopAndDecode(maxDurationSeconds)
    const wav = encodeWav(samples)
    return new Blob([wav], { type: 'audio/wav' })
  }

  /**
   * Stop recording and return the resampled 16 kHz mono samples (the
   * segmented-dictation counterpart of stop(): the caller slices its
   * final segment out of these samples instead of encoding them whole).
   */
  async stopSamples(maxDurationSeconds: number): Promise<Float32Array> {
    return this.stopAndDecode(maxDurationSeconds)
  }

  private async stopAndDecode(maxDurationSeconds: number): Promise<Float32Array> {
    const recorder = this.recorder
    const context = this.context
    if (recorder === undefined || context === undefined || recorder.state !== 'recording') {
      await this.release()
      throw new RecorderError('empty')
    }
    this.stopping = true
    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        const onStop = (): void => {
          recorder.removeEventListener('error', onError)
          resolve(new Blob(this.chunks, { type: recorder.mimeType || 'audio/webm' }))
        }
        const onError = (): void => {
          recorder.removeEventListener('stop', onStop)
          reject(new RecorderError('interrupted'))
        }
        recorder.addEventListener('stop', onStop, { once: true })
        recorder.addEventListener('error', onError, { once: true })
        try {
          recorder.stop()
        } catch {
          recorder.removeEventListener('stop', onStop)
          recorder.removeEventListener('error', onError)
          reject(new RecorderError('empty'))
        }
      })
      if (this.aborted) throw new RecorderError('cancelled')
      if (blob.size === 0) throw new RecorderError('empty')
      const samples = await this.decodeChunks([blob], maxDurationSeconds, context)
      if (this.aborted) throw new RecorderError('cancelled')
      return samples
    } finally {
      await this.release()
    }
  }

  /**
   * Decode everything captured so far (resampled to 16 kHz mono) WITHOUT
   * stopping the recording: the encoder is flushed via requestData() and
   * the chunks collected up to that instant are decoded as a snapshot,
   * while capture continues untouched — no speech is lost while a flushed
   * segment is transcribed in the background. The snapshot is always a
   * prefix of the final recording, so sample boundaries computed from it
   * stay aligned with the stopped recording's samples.
   */
  async snapshotSamples(maxDurationSeconds: number): Promise<Float32Array> {
    const recorder = this.recorder
    const context = this.context
    if (recorder === undefined || context === undefined || recorder.state !== 'recording' || this.stopping) {
      throw new RecorderError(this.aborted ? 'cancelled' : 'empty')
    }
    await this.flushPendingData()
    if (this.aborted) throw new RecorderError('cancelled')
    if (recorder.state !== 'recording') throw new RecorderError('empty')
    const snapshot = [...this.chunks]
    if (snapshot.length === 0) throw new RecorderError('empty')
    const blob = new Blob(snapshot, { type: recorder.mimeType || 'audio/webm' })
    return this.decodeChunks([blob], maxDurationSeconds, context)
  }

  /** Ask the MediaRecorder to flush its buffered audio into a chunk, briefly. */
  private flushPendingData(): Promise<void> {
    const recorder = this.recorder
    if (recorder === undefined || typeof recorder.requestData !== 'function') return Promise.resolve()
    return new Promise<void>((resolve) => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | undefined
      const finish = (): void => {
        if (settled) return
        settled = true
        if (timer !== undefined) clearTimeout(timer)
        recorder.removeEventListener('dataavailable', finish)
        resolve()
      }
      recorder.addEventListener('dataavailable', finish)
      timer = setTimeout(finish, 750)
      try {
        recorder.requestData()
      } catch {
        finish()
      }
    })
  }

  /** Decode and resample captured chunks to 16 kHz mono samples. */
  private async decodeChunks(blobs: Blob[], maxDurationSeconds: number, context: AudioContext): Promise<Float32Array> {
    let decoded: AudioBuffer
    try {
      const blob = blobs.length === 1 ? blobs[0]! : new Blob(blobs)
      decoded = await context.decodeAudioData(await blob.arrayBuffer())
    } catch {
      throw new RecorderError('decode')
    }
    if (this.aborted) throw new RecorderError('cancelled')
    try {
      const frames = Math.max(1, Math.floor(Math.min(decoded.duration, maxDurationSeconds) * AUDIO_SAMPLE_RATE))
      const OfflineCtor = globalThis.OfflineAudioContext
        ?? (globalThis as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext
      if (OfflineCtor === undefined) throw new Error('OfflineAudioContext unavailable')
      const offline = new OfflineCtor(1, frames, AUDIO_SAMPLE_RATE)
      const source = offline.createBufferSource()
      source.buffer = decoded
      source.connect(offline.destination)
      source.start()
      const rendered = await offline.startRendering()
      return rendered.getChannelData(0)
    } catch {
      throw new RecorderError('decode')
    }
  }

  /**
   * Watch the microphone level and fire onSilenceStop once speech has been
   * followed by the configured stretch of silence. Monitoring is a
   * best-effort extra: when the platform cannot provide an analyser the
   * recording simply keeps its manual stops. The tap is muted (gain 0), so
   * listening never plays the microphone back.
   *
   * In segmented mode the expiries instead report flushed segments (with
   * their last loud instant) and, after a second consecutive expiry
   * without speech, the final stop; the recording keeps running between
   * segments.
   */
  private startSilenceMonitor(): void {
    const segmented = this.segmentedSilence
      && (this.onSilenceSegment !== undefined || this.onSilenceEmptyStop !== undefined)
    if (this.silenceStopSeconds <= 0) return
    if (!segmented && this.onSilenceStop === undefined) return
    if (segmented && this.onSilenceSegment === undefined && this.onSilenceEmptyStop === undefined) return
    const context = this.context
    const stream = this.stream
    if (context === undefined || stream === undefined) return
    if (typeof context.createAnalyser !== 'function' || typeof context.createMediaStreamSource !== 'function') return
    try {
      const source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 2048
      const mute = context.createGain()
      mute.gain.value = 0
      source.connect(analyser)
      analyser.connect(mute)
      mute.connect(context.destination)
      this.levelNodes = [source, analyser, mute]
      this.segmentedDetector = segmented ? new SegmentedSilenceStopDetector(this.silenceStopSeconds) : undefined
      this.silenceDetector = segmented ? undefined : new SilenceStopDetector(this.silenceStopSeconds)
      const floatSamples = typeof analyser.getFloatTimeDomainData === 'function' ? new Float32Array(analyser.fftSize) : undefined
      const byteSamples = floatSamples === undefined ? new Uint8Array(analyser.fftSize) : undefined
      this.silenceTimer = setInterval(() => {
        if (this.aborted || this.stopping || this.silenceFired) return
        if (this.segmentedDetector === undefined && this.silenceDetector === undefined) return
        let rms: number
        if (floatSamples !== undefined) {
          analyser.getFloatTimeDomainData(floatSamples)
          rms = rmsLevel(floatSamples, true)
        } else if (byteSamples !== undefined) {
          analyser.getByteTimeDomainData(byteSamples)
          rms = rmsLevel(byteSamples, false)
        } else {
          return
        }
        if (this.segmentedDetector !== undefined) {
          const event = this.segmentedDetector.update(rms, performance.now())
          if (event.type === 'flush') {
            this.onSilenceSegment?.({ speechEndedAtMs: event.speechEndedAtMs })
          } else if (event.type === 'stop') {
            this.silenceFired = true
            this.onSilenceEmptyStop?.()
          }
          return
        }
        if (this.silenceDetector?.update(rms, performance.now())) {
          this.silenceFired = true
          this.onSilenceStop?.()
        }
      }, 100)
    } catch {
      this.stopSilenceMonitor()
    }
  }

  private stopSilenceMonitor(): void {
    if (this.silenceTimer !== undefined) {
      clearInterval(this.silenceTimer)
      this.silenceTimer = undefined
    }
    for (const node of this.levelNodes) {
      try { node.disconnect() } catch { /* already disconnected */ }
    }
    this.levelNodes = []
    this.silenceDetector = undefined
    this.segmentedDetector = undefined
  }

  /** Stop tracks, close the audio context, and ignore late permission grants. */
  cancel(): Promise<void> {
    return this.release()
  }

  private release(): Promise<void> {
    if (this.releasePromise !== undefined) return this.releasePromise
    this.aborted = true
    this.stopping = true
    this.stopSilenceMonitor()
    const recorder = this.recorder
    this.recorder = undefined
    if (recorder !== undefined && recorder.state === 'recording') {
      try { recorder.stop() } catch { /* already stopped */ }
    }
    if (this.stream !== undefined) {
      for (const track of this.stream.getTracks()) {
        try { track.stop() } catch { /* already stopped */ }
      }
      this.stream = undefined
    }
    const context = this.context
    this.context = undefined
    this.releasePromise = context === undefined
      ? Promise.resolve()
      : context.close().then(() => undefined, () => undefined)
    return this.releasePromise
  }
}
