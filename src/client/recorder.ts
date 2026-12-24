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
  /** Called once when the silence stop fires; the recording is still running and stop() proceeds normally. */
  onSilenceStop?: () => void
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
  private readonly onSilenceStop: (() => void) | undefined
  private silenceTimer: ReturnType<typeof setInterval> | undefined
  private silenceDetector: SilenceStopDetector | undefined
  private silenceFired = false
  private levelNodes: AudioNode[] = []

  constructor(onInterrupted?: () => void, options: VoiceRecorderOptions = {}) {
    this.onInterrupted = onInterrupted
    this.silenceStopSeconds = Math.max(0, options.silenceStopSeconds ?? 0)
    this.onSilenceStop = options.onSilenceStop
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
      this.startSilenceMonitor()
    } catch (error) {
      await this.release()
      if (error instanceof RecorderError) throw error
      throw new RecorderError('unavailable')
    }
  }

  /** Stop recording, resample to 16 kHz mono, and encode a WAV Blob. */
  async stop(maxDurationSeconds: number): Promise<Blob> {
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
      let decoded: AudioBuffer
      try {
        decoded = await context.decodeAudioData(await blob.arrayBuffer())
      } catch {
        throw new RecorderError('decode')
      }
      if (this.aborted) throw new RecorderError('cancelled')
      let samples: Float32Array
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
        samples = rendered.getChannelData(0)
      } catch {
        throw new RecorderError('decode')
      }
      if (this.aborted) throw new RecorderError('cancelled')
      const wav = encodeWav(samples)
      return new Blob([wav], { type: 'audio/wav' })
    } finally {
      await this.release()
    }
  }

  /**
   * Watch the microphone level and fire onSilenceStop once speech has been
   * followed by the configured stretch of silence. Monitoring is a
   * best-effort extra: when the platform cannot provide an analyser the
   * recording simply keeps its manual stops. The tap is muted (gain 0), so
   * listening never plays the microphone back.
   */
  private startSilenceMonitor(): void {
    if (this.silenceStopSeconds <= 0 || this.onSilenceStop === undefined) return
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
      this.silenceDetector = new SilenceStopDetector(this.silenceStopSeconds)
      const floatSamples = typeof analyser.getFloatTimeDomainData === 'function' ? new Float32Array(analyser.fftSize) : undefined
      const byteSamples = floatSamples === undefined ? new Uint8Array(analyser.fftSize) : undefined
      this.silenceTimer = setInterval(() => {
        if (this.aborted || this.stopping || this.silenceFired || this.silenceDetector === undefined) return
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
        if (this.silenceDetector.update(rms, performance.now())) {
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
