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

/**
 * Validate a RIFF/WAVE recording as 16 kHz mono PCM16.
 * The duration ceiling defaults to the two-minute default; the service
 * passes the configured recording length (2, 5, or 10 minutes).
 * @throws VoiceCliError with invalid-audio or audio-too-long.
 */
export function validateWav(input: Uint8Array, maxDurationSeconds: number = DEFAULT_RECORDING_SECONDS): ValidatedWav {
  if (input.byteLength < 44) throw new VoiceCliError('invalid-audio', 'audio is too short')
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength)
  if (fourCC(input, 0) !== 'RIFF' || fourCC(input, 8) !== 'WAVE') {
    throw new VoiceCliError('invalid-audio', 'not a RIFF/WAVE file')
  }
  let offset = 12
  let fmtOk = false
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
      dataLength = size
    }
    offset = body + size + (size % 2)
  }
  if (!fmtOk || dataLength === undefined) throw new VoiceCliError('invalid-audio', 'missing fmt or data chunk')
  if (dataLength === 0) throw new VoiceCliError('invalid-audio', 'empty recording')
  if (dataLength % 2 !== 0) throw new VoiceCliError('invalid-audio', 'odd PCM16 byte length')
  const samples = dataLength / 2
  const durationSeconds = samples / AUDIO_SAMPLE_RATE
  if (durationSeconds > maxDurationSeconds + 0.05) {
    throw new VoiceCliError('audio-too-long', 'recording exceeds the maximum duration')
  }
  return { samples, durationSeconds }
}
