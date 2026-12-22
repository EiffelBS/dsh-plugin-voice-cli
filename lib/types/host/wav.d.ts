export interface ValidatedWav {
    samples: number;
    durationSeconds: number;
}
/**
 * Validate a RIFF/WAVE recording as 16 kHz mono PCM16.
 * @throws VoiceCliError with invalid-audio or audio-too-long.
 */
export declare function validateWav(input: Uint8Array): ValidatedWav;
