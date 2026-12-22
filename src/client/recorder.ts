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

function errorKind(error: unknown): RecorderErrorKind {
  const name = typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'permission'
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'device-missing'
  return 'unavailable'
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

  constructor(onInterrupted?: () => void) {
    this.onInterrupted = onInterrupted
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

  /** Stop tracks, close the audio context, and ignore late permission grants. */
  cancel(): Promise<void> {
    return this.release()
  }

  private release(): Promise<void> {
    if (this.releasePromise !== undefined) return this.releasePromise
    this.aborted = true
    this.stopping = true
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
