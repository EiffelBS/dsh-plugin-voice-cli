import { describe, expect, it } from 'vitest'
import { SegmentedSilenceStopDetector, SilenceStopDetector, encodeWav, hasApparentSpeech, MIN_SEGMENT_SAMPLES, rmsLevel, segmentEndSample, type SegmentedSilenceEvent } from '../src/client/recorder.ts'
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

/** Feed `frames` levels at 100 ms steps starting at t=0; returns the events. */
function feedSegmented(detector: SegmentedSilenceStopDetector, frames: readonly number[]): SegmentedSilenceEvent[] {
  return frames.map((rms, index) => detector.update(rms, index * 100))
}

describe('segmented silence detector', () => {
  it('flushes a segment after speech and the hangover, reporting the last loud instant', () => {
    const detector = new SegmentedSilenceStopDetector(2)
    // 1 s of speech (t=0..900, last loud frame at 900), then silence:
    // the flush fires at last-loud + 2 s = t=2900.
    const events = feedSegmented(detector, [...repeat(LOUD, 10), ...repeat(QUIET, 30)])
    expect(events.slice(0, 29).every(event => event.type === 'none')).toBe(true)
    expect(events[29]).toEqual({ type: 'flush', speechEndedAtMs: 900 })
    expect(events.slice(30).every(event => event.type === 'none')).toBe(true)
  })

  it('stops on the second consecutive expiry when no speech came back', () => {
    const detector = new SegmentedSilenceStopDetector(2)
    const events = feedSegmented(detector, [...repeat(LOUD, 10), ...repeat(QUIET, 60)])
    // Flush at t=2900, then a full hangover of silence: stop at t=4900.
    expect(events[29]).toEqual({ type: 'flush', speechEndedAtMs: 900 })
    expect(events.slice(30, 49).every(event => event.type === 'none')).toBe(true)
    expect(events[49]).toEqual({ type: 'stop' })
    // The stop latches: nothing fires again however long the silence lasts.
    expect(events.slice(50).every(event => event.type === 'none')).toBe(true)
  })

  it('keeps flushing segment after segment while speech resumes between expiries', () => {
    const detector = new SegmentedSilenceStopDetector(2)
    const events = feedSegmented(detector, [
      ...repeat(LOUD, 10), // segment 1 speech, t=0..900
      ...repeat(QUIET, 20), // hangover: flush at t=2900
      ...repeat(LOUD, 10), // segment 2 speech, t=3000..3900
      ...repeat(QUIET, 20), // hangover: flush at t=5900
      ...repeat(QUIET, 20), // second empty expiry: stop at t=7900
    ])
    expect(events[29]).toEqual({ type: 'flush', speechEndedAtMs: 900 })
    expect(events[59]).toEqual({ type: 'flush', speechEndedAtMs: 3900 })
    expect(events[79]).toEqual({ type: 'stop' })
    expect(events.filter(event => event.type !== 'none')).toHaveLength(3)
  })

  it('never stops a recording nobody spoke into, however long the silence', () => {
    const detector = new SegmentedSilenceStopDetector(1)
    const events = feedSegmented(detector, repeat(QUIET, 200))
    expect(events.every(event => event.type === 'none')).toBe(true)
  })

  it('a click after a flush does not count as speech and cannot postpone the stop forever', () => {
    const detector = new SegmentedSilenceStopDetector(1)
    const events = feedSegmented(detector, [
      ...repeat(LOUD, 10), // speech, t=0..900 -> flush at t=1900 (1 s hangover)
      ...repeat(QUIET, 10), // t=1000..1900
      LOUD, // one loud frame (a click) at t=2000, far below the minimum speech
      ...repeat(QUIET, 30),
    ])
    expect(events[19]).toEqual({ type: 'flush', speechEndedAtMs: 900 })
    // The stop still fires, one hangover after the click: t=3000.
    expect(events[30]).toEqual({ type: 'stop' })
    expect(events.filter(event => event.type === 'flush')).toHaveLength(1)
  })

  it('does not flush a segment whose speech never reached the minimum', () => {
    const detector = new SegmentedSilenceStopDetector(1)
    const events = feedSegmented(detector, [...repeat(LOUD, 2), ...repeat(QUIET, 100)])
    expect(events.every(event => event.type === 'none')).toBe(true)
  })
})

describe('recorder level measurement', () => {
  it('computes RMS for float and byte time-domain frames', () => {
    expect(rmsLevel(new Float32Array([0.5, -0.5]), true)).toBeCloseTo(0.5)
    expect(rmsLevel(new Uint8Array([128, 255]), false)).toBeCloseTo(Math.sqrt((127 / 128) ** 2 / 2))
    expect(rmsLevel(new Float32Array(0), true)).toBe(0)
  })
})

describe('segment boundaries in samples', () => {
  it('converts a boundary instant to a sample index on the recording clock', () => {
    // 1000 ms after the start, on a 16000-sample buffer at 16 kHz.
    expect(segmentEndSample(6000, 5000, 16000, 0)).toBe(16000)
    expect(segmentEndSample(5500, 5000, 16000, 0)).toBe(8000)
  })

  it('tiles the decoded buffer: clamps to the previous boundary and to the total', () => {
    // A boundary before the current segment start never moves backwards.
    expect(segmentEndSample(5000, 5000, 16000, 4000)).toBe(4000)
    // A boundary past the decoded end stops at the buffer end.
    expect(segmentEndSample(60000, 5000, 16000, 4000)).toBe(16000)
    // Consecutive segments partition [0, total) with no gap or overlap.
    const total = 48000
    const first = segmentEndSample(6000, 5000, total, 0)
    const second = segmentEndSample(7000, 5000, total, first)
    expect(first).toBe(16000)
    expect(second).toBe(32000)
    expect(total - second).toBe(16000)
  })

  it('keeps the minimum segment worth sending in step with the too-short guard', () => {
    expect(MIN_SEGMENT_SAMPLES).toBe(3200)
  })

  it('detects apparent speech in a silent tail only when a window is loud', () => {
    const silent = new Float32Array(16000)
    expect(hasApparentSpeech(silent)).toBe(false)
    const resumed = new Float32Array(16000)
    resumed.fill(0.5, 8000, 9600)
    expect(hasApparentSpeech(resumed)).toBe(true)
    // A single half-scale sample cannot carry a 100 ms window over the threshold.
    const blip = new Float32Array(16000)
    blip[4000] = 0.5
    expect(hasApparentSpeech(blip)).toBe(false)
    expect(hasApparentSpeech(new Float32Array(0))).toBe(false)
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
