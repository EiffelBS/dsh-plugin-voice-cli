import { describe, expect, it } from 'vitest'
import { SilenceStopDetector, encodeWav, rmsLevel } from '../src/client/recorder.ts'
import { VoiceCliError } from '../src/host/errors.ts'
import { sliceWavAudio, trimWavToSpeech, validateWav, type SpeechSegment } from '../src/host/wav.ts'

const LOUD = 0.1
const QUIET = 0.001

/** Feed `frames` levels at 100 ms steps starting at t=0; returns the stop flags. */
function feed(detector: SilenceStopDetector, frames: readonly number[]): boolean[] {
  return frames.map((rms, index) => detector.update(rms, index * 100))
}

function repeat(value: number, count: number): number[] {
  return Array.from({ length: count }, () => value)
}

describe('silence stop detector', () => {
  it('never stops a recording nobody spoke into', () => {
    const detector = new SilenceStopDetector(1)
    expect(feed(detector, repeat(QUIET, 100))).not.toContain(true)
  })

  it('stops after the configured silence once speech was heard', () => {
    const detector = new SilenceStopDetector(2)
    // 1 s of speech, then silence: the stop fires at last-loud + 2 s.
    const flags = feed(detector, [...repeat(LOUD, 10), ...repeat(QUIET, 30)])
    expect(flags.slice(0, 29)).not.toContain(true)
    expect(flags[29]).toBe(true)
  })

  it('keeps a slow phrase whose pause is shorter than the hangover', () => {
    const detector = new SilenceStopDetector(2)
    const flags = feed(detector, [
      ...repeat(LOUD, 10),
      ...repeat(QUIET, 15), // 1.5 s pause inside the phrase
      ...repeat(LOUD, 10),
      ...repeat(QUIET, 30),
    ])
    expect(flags.slice(0, 54)).not.toContain(true)
    expect(flags[54]).toBe(true)
  })

  it('does not arm on a click or a syllable shorter than the minimum speech', () => {
    const click = new SilenceStopDetector(1)
    expect(feed(click, [LOUD, ...repeat(QUIET, 50)])).not.toContain(true)
    const syllable = new SilenceStopDetector(1)
    expect(feed(syllable, [...repeat(LOUD, 3), ...repeat(QUIET, 50)])).not.toContain(true)
  })

  it('counts a frame at the threshold as speech and one below it as silence', () => {
    const at = new SilenceStopDetector(1)
    const atFlags = feed(at, [...repeat(0.02, 10), ...repeat(QUIET, 20)])
    expect(atFlags).toContain(true)
    const below = new SilenceStopDetector(1)
    expect(feed(below, [...repeat(0.019, 10), ...repeat(QUIET, 20)])).not.toContain(true)
  })
})

describe('recorder level measurement', () => {
  it('computes RMS for float and byte time-domain frames', () => {
    expect(rmsLevel(new Float32Array([0.5, -0.5]), true)).toBeCloseTo(0.5)
    expect(rmsLevel(new Uint8Array([128, 255]), false)).toBeCloseTo(Math.sqrt((127 / 128) ** 2 / 2))
    expect(rmsLevel(new Float32Array(0), true)).toBe(0)
  })
})

/** 6 s clip: silence, speech, silence, speech, silence (distinct levels). */
function patternedWav(): Uint8Array<ArrayBuffer> {
  const samples = new Float32Array(16000 * 6)
  samples.fill(0.5, 16000, 48000)
  samples.fill(-0.5, 64000, 80000)
  return encodeWav(samples)
}

const segments: SpeechSegment[] = [
  { startSample: 16000, endSample: 48000 },
  { startSample: 64000, endSample: 80000 },
]

describe('WAV silence trim', () => {
  it('keeps a padding of context around the outer speech and nothing else', () => {
    const wav = patternedWav()
    const trimmed = trimWavToSpeech(wav, segments)
    // 250 ms (4000 samples) of padding: [12000, 84000) of 96000 samples.
    expect(validateWav(trimmed, 600)).toEqual({ samples: 72000, durationSeconds: 4.5 })
    // The kept PCM is byte-identical to the original slice (interior pause included).
    expect(trimmed.subarray(44)).toEqual(wav.subarray(44 + 12000 * 2, 44 + 84000 * 2))
  })

  it('returns the recording unchanged when nothing was detected', () => {
    const wav = patternedWav()
    expect(trimWavToSpeech(wav, [])).toBe(wav)
  })

  it('returns the recording unchanged when speech already spans it (with padding)', () => {
    const wav = patternedWav()
    expect(trimWavToSpeech(wav, [{ startSample: 2000, endSample: 94000 }])).toBe(wav)
  })

  it('clamps padding and out-of-range segments to the recording', () => {
    const wav = patternedWav()
    const trimmed = trimWavToSpeech(wav, [{ startSample: 0, endSample: 200000 }])
    expect(trimmed).toBe(wav)
    const head = trimWavToSpeech(wav, [{ startSample: 16000, endSample: 48000 }])
    expect(validateWav(head, 600).samples).toBe(52000 - 12000)
  })

  it('slices a validated WAV and refuses ranges outside it', () => {
    const wav = patternedWav()
    const slice = sliceWavAudio(wav, 16000, 48000)
    expect(validateWav(slice, 600)).toEqual({ samples: 32000, durationSeconds: 2 })
    expect(slice.subarray(44)).toEqual(wav.subarray(44 + 16000 * 2, 44 + 48000 * 2))
    expect(() => sliceWavAudio(wav, 0, 96001)).toThrowError(VoiceCliError)
    expect(() => sliceWavAudio(wav, 5000, 5000)).toThrowError(VoiceCliError)
    try {
      sliceWavAudio(wav, -1, 10)
    } catch (error) {
      expect((error as VoiceCliError).code).toBe('invalid-audio')
    }
  })
})
