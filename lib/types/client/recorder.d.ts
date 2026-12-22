export type RecorderErrorKind = 'unavailable' | 'insecure' | 'permission' | 'device-missing' | 'empty' | 'decode' | 'cancelled' | 'interrupted';
export declare class RecorderError extends Error {
    readonly kind: RecorderErrorKind;
    constructor(kind: RecorderErrorKind);
}
/** Encode mono floating point samples as a complete little-endian PCM16 WAV. */
export declare function encodeWav(samples: Float32Array): Uint8Array<ArrayBuffer>;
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
    constructor(onInterrupted?: () => void);
    start(): Promise<void>;
    /** Stop recording, resample to 16 kHz mono, and encode a WAV Blob. */
    stop(maxDurationSeconds: number): Promise<Blob>;
    /** Stop tracks, close the audio context, and ignore late permission grants. */
    cancel(): Promise<void>;
    private release;
}
