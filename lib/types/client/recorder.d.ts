export type RecorderErrorKind = 'unavailable' | 'insecure' | 'permission' | 'device-missing' | 'empty' | 'decode' | 'cancelled' | 'interrupted';
export declare class RecorderError extends Error {
    readonly kind: RecorderErrorKind;
    constructor(kind: RecorderErrorKind);
}
/** Encode mono floating point samples as a complete little-endian PCM16 WAV. */
export declare function encodeWav(samples: Float32Array): Uint8Array<ArrayBuffer>;
/**
 * Level (RMS, normalized to [-1, 1]) at or above which a frame counts as
 * speech for the automatic silence stop. Deliberately cautious: quiet-room
 * microphone noise after the browser's own noise suppression sits well
 * below this, while even soft speech at a normal distance clears it.
 */
export declare const SILENCE_SPEECH_RMS_THRESHOLD = 0.02;
/** Loud time needed before the silence stop can fire, in milliseconds. */
export declare const SILENCE_MIN_SPEECH_MS = 300;
/**
 * Decides when a recording has been silent long enough to stop by itself.
 * Pure level/timestamp logic (the recorder feeds it microphone levels), so
 * the behaviour is unit-testable without Web Audio. Speech must accumulate
 * before the stop arms — a click at microphone-open cannot end a recording
 * nobody spoke into — and the silence that stops the recording is measured
 * from the last loud frame, so pauses inside a slow phrase shorter than
 * the configured hangover never cut it.
 */
export declare class SilenceStopDetector {
    private readonly silenceMs;
    private readonly thresholdRms;
    private readonly minSpeechMs;
    private loudMs;
    private lastLoudAtMs;
    private lastUpdateAtMs;
    constructor(silenceSeconds: number, thresholdRms?: number, minSpeechMs?: number);
    /** Feed one measured level (RMS) at `nowMs`; true when recording should stop now. */
    update(rms: number, nowMs: number): boolean;
}
/** One outcome of feeding a level to the segmented silence detector. */
export type SegmentedSilenceEvent = 
/** Nothing to do: keep recording. */
{
    type: 'none';
}
/**
 * A segment with speech ended: transcribe and insert everything up to
 * `speechEndedAtMs` (the last loud frame, on the same clock as the
 * updates), then keep recording.
 */
 | {
    type: 'flush';
    speechEndedAtMs: number;
}
/**
 * A whole hangover passed after a flushed segment without any speech
 * worth keeping: stop the capture for good, with nothing left to
 * transcribe.
 */
 | {
    type: 'stop';
};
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
export declare class SegmentedSilenceStopDetector {
    private readonly silenceMs;
    private readonly thresholdRms;
    private readonly minSpeechMs;
    private loudMs;
    private lastLoudAtMs;
    private lastUpdateAtMs;
    private segmentStartedAtMs;
    private flushedSegments;
    private stopped;
    constructor(silenceSeconds: number, thresholdRms?: number, minSpeechMs?: number);
    /** Feed one measured level (RMS) at `nowMs` and report what it decides. */
    update(rms: number, nowMs: number): SegmentedSilenceEvent;
}
/**
 * Shortest segment worth sending to transcription, in 16 kHz samples
 * (200 ms). Mirrors the whole-recording too-short guard in the voice
 * button (a WAV under 44 + 6400 bytes never reaches the model).
 */
export declare const MIN_SEGMENT_SAMPLES = 3200;
/**
 * Sample index at which a flushed segment ends, derived from the decoded
 * samples themselves: the boundary time is converted once on the
 * recording's own clock and then clamped into the decoded buffer, so
 * consecutive segments tile the buffer exactly — every decoded sample is
 * sent once, in order, whatever small clock or codec offset the
 * conversion carries (the boundary sits inside a silence hangover of at
 * least one second, far wider than any such offset).
 */
export declare function segmentEndSample(boundaryMs: number, startedAtMs: number, totalSamples: number, fromSample: number): number;
/**
 * Whether decoded samples contain anything at speech level: any 100 ms
 * window whose RMS reaches the silence detector's threshold. Used to
 * decide whether the silent tail after a second expiry really holds no
 * speech (so it is dropped) or whether the user resumed talking while
 * the last segments were still being transcribed (so it is kept).
 */
export declare function hasApparentSpeech(samples: ArrayLike<number>, thresholdRms?: number): boolean;
/** RMS level of one analyser frame, normalized so full scale is 1. */
export declare function rmsLevel(samples: ArrayLike<number>, centered: boolean): number;
export interface VoiceRecorderOptions {
    /** Stop by itself after this many seconds without speech; omitted or 0 disables. */
    silenceStopSeconds?: number;
    /**
     * Segmented silence mode: each hangover expiry reports a segment to
     * transcribe and insert while recording continues, and a second
     * consecutive expiry without speech reports the final stop. Takes
     * precedence over onSilenceStop.
     */
    segmentedSilence?: boolean;
    /** Called once when the (non-segmented) silence stop fires; the recording is still running and stop() proceeds normally. */
    onSilenceStop?: () => void;
    /**
     * Segmented mode: called at every hangover expiry after speech, with
     * the last loud instant on the performance clock (see startedAtMs).
     * The recording keeps running; snapshotSamples() decodes everything
     * captured so far without disturbing it.
     */
    onSilenceSegment?: (event: {
        speechEndedAtMs: number;
    }) => void;
    /** Segmented mode: called when a hangover passes after a flushed segment with no speech in between; stop the capture for good. */
    onSilenceEmptyStop?: () => void;
}
/** One microphone acquisition; cancel() invalidates pending permission grants. */
export declare class VoiceRecorder {
    private stream;
    private recorder;
    private context;
    private chunks;
    private aborted;
    private stopping;
    private releasePromise;
    private readonly onInterrupted;
    private readonly silenceStopSeconds;
    private readonly segmentedSilence;
    private readonly onSilenceStop;
    private readonly onSilenceSegment;
    private readonly onSilenceEmptyStop;
    private silenceTimer;
    private silenceDetector;
    private segmentedDetector;
    private silenceFired;
    private startedAtMsValue;
    private levelNodes;
    constructor(onInterrupted?: () => void, options?: VoiceRecorderOptions);
    /**
     * Instant (performance clock) at which the MediaRecorder started, on
     * the same clock as the silence detector's segment boundaries.
     * Undefined before start() succeeds.
     */
    get startedAtMs(): number | undefined;
    start(): Promise<void>;
    /** Stop recording, resample to 16 kHz mono, and encode a WAV Blob. */
    stop(maxDurationSeconds: number): Promise<Blob>;
    /**
     * Stop recording and return the resampled 16 kHz mono samples (the
     * segmented-dictation counterpart of stop(): the caller slices its
     * final segment out of these samples instead of encoding them whole).
     */
    stopSamples(maxDurationSeconds: number): Promise<Float32Array>;
    private stopAndDecode;
    /**
     * Decode everything captured so far (resampled to 16 kHz mono) WITHOUT
     * stopping the recording: the encoder is flushed via requestData() and
     * the chunks collected up to that instant are decoded as a snapshot,
     * while capture continues untouched — no speech is lost while a flushed
     * segment is transcribed in the background. The snapshot is always a
     * prefix of the final recording, so sample boundaries computed from it
     * stay aligned with the stopped recording's samples.
     */
    snapshotSamples(maxDurationSeconds: number): Promise<Float32Array>;
    /** Ask the MediaRecorder to flush its buffered audio into a chunk, briefly. */
    private flushPendingData;
    /** Decode and resample captured chunks to 16 kHz mono samples. */
    private decodeChunks;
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
    private startSilenceMonitor;
    private stopSilenceMonitor;
    /** Stop tracks, close the audio context, and ignore late permission grants. */
    cancel(): Promise<void>;
    private release;
}
