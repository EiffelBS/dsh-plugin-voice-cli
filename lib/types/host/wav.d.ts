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
