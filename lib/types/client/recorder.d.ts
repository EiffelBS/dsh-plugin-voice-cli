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
/** RMS level of one analyser frame, normalized so full scale is 1. */
export declare function rmsLevel(samples: ArrayLike<number>, centered: boolean): number;
export interface VoiceRecorderOptions {
    /** Stop by itself after this many seconds without speech; omitted or 0 disables. */
    silenceStopSeconds?: number;
    /** Called once when the silence stop fires; the recording is still running and stop() proceeds normally. */
    onSilenceStop?: () => void;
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
    private readonly onSilenceStop;
    private silenceTimer;
    private silenceDetector;
    private silenceFired;
    private levelNodes;
    constructor(onInterrupted?: () => void, options?: VoiceRecorderOptions);
    start(): Promise<void>;
    /** Stop recording, resample to 16 kHz mono, and encode a WAV Blob. */
    stop(maxDurationSeconds: number): Promise<Blob>;
    /**
     * Watch the microphone level and fire onSilenceStop once speech has been
     * followed by the configured stretch of silence. Monitoring is a
     * best-effort extra: when the platform cannot provide an analyser the
     * recording simply keeps its manual stops. The tap is muted (gain 0), so
     * listening never plays the microphone back.
     */
    private startSilenceMonitor;
    private stopSilenceMonitor;
    /** Stop tracks, close the audio context, and ignore late permission grants. */
    cancel(): Promise<void>;
    private release;
}
