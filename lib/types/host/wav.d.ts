export interface ValidatedWav {
    samples: number;
    durationSeconds: number;
}
/**
 * Validate a RIFF/WAVE recording as 16 kHz mono PCM16.
 * The duration ceiling defaults to the two-minute default; the service
 * passes the configured recording length (2, 5, or 10 minutes).
 * @throws VoiceCliError with invalid-audio or audio-too-long.
 */
export declare function validateWav(input: Uint8Array, maxDurationSeconds?: number): ValidatedWav;
/**
 * Copy the PCM16 samples in `[startSample, endSample)` of a validated WAV
 * into a fresh canonical 44-byte-header WAV. The kept samples are copied
 * byte for byte, so trimming leading/trailing silence cannot alter the
 * speech that remains.
 * @throws VoiceCliError with invalid-audio on a malformed WAV or range.
 */
export declare function sliceWavAudio(input: Uint8Array, startSample: number, endSample: number): Uint8Array<ArrayBuffer>;
/**
 * Concatenate same-format PCM16 WAVs (the segments of one chunked
 * synthesis) into one canonical WAV: the format of the first chunk wins
 * and every chunk must match it exactly, payloads copied byte for byte.
 * @throws VoiceCliError with invalid-audio on malformed or mixed formats.
 */
export declare function concatWavAudio(chunks: readonly Uint8Array[]): Uint8Array<ArrayBuffer>;
/** One detected speech region, in 16 kHz samples (the VAD segments shape). */
export interface SpeechSegment {
    startSample: number;
    endSample: number;
}
/**
 * Padding kept around detected speech when trimming, in samples (250 ms):
 * soft onsets and endings the detector rounded off stay in the recording.
 */
export declare const VAD_TRIM_PADDING_SAMPLES = 4000;
/**
 * Trim silence before the first and after the last detected speech segment,
 * keeping `paddingSamples` of context on each side. Interior silences are
 * kept untouched (a slow phrase with pauses stays one recording), and with
 * no detected speech the recording is returned unchanged — a detector that
 * heard nothing must never discard a dictation the ASR model might catch.
 * Returns the input unchanged when the trim would remove nothing.
 */
export declare function trimWavToSpeech(input: Uint8Array, segments: readonly SpeechSegment[], paddingSamples?: number): Uint8Array;
