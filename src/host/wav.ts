/** Strict validation of the canonical dictation WAV accepted by the Host. */
import { AUDIO_SAMPLE_RATE, DEFAULT_RECORDING_SECONDS } from '../protocol.ts'
import { VoiceCliError } from './errors.ts'

export interface ValidatedWav {
  samples: number
  durationSeconds: number
}

function fourCC(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(bytes[offset]!, bytes[offset + 1]!, bytes[offset + 2]!, bytes[offset + 3]!)
}

interface WavLayout {
  /** Byte offset of the first PCM sample. */
  dataOffset: number
  /** PCM16 payload size in bytes. */
  dataLength: number
  samples: number
}

/**
 * Walk the RIFF chunks of a canonical 16 kHz mono PCM16 WAV.
 * @throws VoiceCliError with invalid-audio on any deviation.
 */
function wavLayout(input: Uint8Array): WavLayout {
  if (input.byteLength < 44) throw new VoiceCliError('invalid-audio', 'audio is too short')
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength)
  if (fourCC(input, 0) !== 'RIFF' || fourCC(input, 8) !== 'WAVE') {
    throw new VoiceCliError('invalid-audio', 'not a RIFF/WAVE file')
  }
  let offset = 12
  let fmtOk = false
  let dataOffset: number | undefined
  let dataLength: number | undefined
  while (offset + 8 <= input.byteLength) {
    const id = fourCC(input, offset)
    const size = view.getUint32(offset + 4, true)
    const body = offset + 8
    if (id === 'fmt ') {
      if (size < 16 || body + 16 > input.byteLength) throw new VoiceCliError('invalid-audio', 'truncated fmt chunk')
      const format = view.getUint16(body, true)
      const channels = view.getUint16(body + 2, true)
      const rate = view.getUint32(body + 4, true)
      const bits = view.getUint16(body + 14, true)
      if (format !== 1 || channels !== 1 || rate !== AUDIO_SAMPLE_RATE || bits !== 16) {
        throw new VoiceCliError('invalid-audio', 'expected 16 kHz mono PCM16 WAV')
      }
      fmtOk = true
    } else if (id === 'data') {
      if (body + size > input.byteLength) throw new VoiceCliError('invalid-audio', 'truncated data chunk')
      dataOffset = body
      dataLength = size
    }
    offset = body + size + (size % 2)
  }
  if (!fmtOk || dataOffset === undefined || dataLength === undefined) throw new VoiceCliError('invalid-audio', 'missing fmt or data chunk')
  if (dataLength === 0) throw new VoiceCliError('invalid-audio', 'empty recording')
  if (dataLength % 2 !== 0) throw new VoiceCliError('invalid-audio', 'odd PCM16 byte length')
  return { dataOffset, dataLength, samples: dataLength / 2 }
}

/**
 * Validate a RIFF/WAVE recording as 16 kHz mono PCM16.
 * The duration ceiling defaults to the two-minute default; the service
 * passes the configured recording length (2, 5, or 10 minutes).
 * @throws VoiceCliError with invalid-audio or audio-too-long.
 */
export function validateWav(input: Uint8Array, maxDurationSeconds: number = DEFAULT_RECORDING_SECONDS): ValidatedWav {
  const { samples } = wavLayout(input)
  const durationSeconds = samples / AUDIO_SAMPLE_RATE
  if (durationSeconds > maxDurationSeconds + 0.05) {
    throw new VoiceCliError('audio-too-long', 'recording exceeds the maximum duration')
  }
  return { samples, durationSeconds }
}

function writeFourCC(bytes: Uint8Array, offset: number, value: string): void {
  for (let i = 0; i < 4; i++) bytes[offset + i] = value.charCodeAt(i)
}

/**
 * Copy the PCM16 samples in `[startSample, endSample)` of a validated WAV
 * into a fresh canonical 44-byte-header WAV. The kept samples are copied
 * byte for byte, so trimming leading/trailing silence cannot alter the
 * speech that remains.
 * @throws VoiceCliError with invalid-audio on a malformed WAV or range.
 */
export function sliceWavAudio(input: Uint8Array, startSample: number, endSample: number): Uint8Array<ArrayBuffer> {
  const { dataOffset, samples } = wavLayout(input)
  const start = Math.floor(startSample)
  const end = Math.floor(endSample)
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > samples || end <= start) {
    throw new VoiceCliError('invalid-audio', 'slice range outside the recording')
  }
  const dataLength = (end - start) * 2
  const out = new Uint8Array(44 + dataLength)
  const view = new DataView(out.buffer)
  writeFourCC(out, 0, 'RIFF')
  view.setUint32(4, 36 + dataLength, true)
  writeFourCC(out, 8, 'WAVE')
  writeFourCC(out, 12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, AUDIO_SAMPLE_RATE, true)
  view.setUint32(28, AUDIO_SAMPLE_RATE * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeFourCC(out, 36, 'data')
  view.setUint32(40, dataLength, true)
  out.set(input.subarray(dataOffset + start * 2, dataOffset + end * 2), 44)
  return out
}

/** One detected speech region, in 16 kHz samples (the VAD segments shape). */
export interface SpeechSegment {
  startSample: number
  endSample: number
}

/**
 * Padding kept around detected speech when trimming, in samples (250 ms):
 * soft onsets and endings the detector rounded off stay in the recording.
 */
export const VAD_TRIM_PADDING_SAMPLES = 4000

/**
 * Trim silence before the first and after the last detected speech segment,
 * keeping `paddingSamples` of context on each side. Interior silences are
 * kept untouched (a slow phrase with pauses stays one recording), and with
 * no detected speech the recording is returned unchanged — a detector that
 * heard nothing must never discard a dictation the ASR model might catch.
 * Returns the input unchanged when the trim would remove nothing.
 */
export function trimWavToSpeech(
  input: Uint8Array,
  segments: readonly SpeechSegment[],
  paddingSamples: number = VAD_TRIM_PADDING_SAMPLES,
): Uint8Array {
  if (segments.length === 0) return input
  const { samples } = wavLayout(input)
  const padding = Math.max(0, Math.floor(paddingSamples))
  let start = samples
  let end = 0
  for (const segment of segments) {
    if (!Number.isFinite(segment.startSample) || !Number.isFinite(segment.endSample)) continue
    start = Math.min(start, Math.floor(segment.startSample))
    end = Math.max(end, Math.floor(segment.endSample))
  }
  if (end <= start) return input
  start = Math.max(0, start - padding)
  end = Math.min(samples, end + padding)
  if (start === 0 && end >= samples) return input
  return sliceWavAudio(input, start, end)
}
