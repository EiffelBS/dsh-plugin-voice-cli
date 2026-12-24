/** Same-origin browser client for the /api/voice-cli Host routes. */
import { type CliDetectOutcome, type ConfigSaveRequest, type NativeProgramPick, type PickerListing, type VoiceCliStatus } from '../protocol.ts';
export declare class ApiFailure extends Error {
    readonly code: string;
    readonly status: number;
    constructor(code: string, status?: number, message?: string);
}
/** Read the full preflight/settings status. */
export declare function fetchStatus(refresh?: boolean, signal?: AbortSignal): Promise<VoiceCliStatus>;
/** Persist changed fields through the Host's config editor. */
export declare function saveSettings(patch: ConfigSaveRequest): Promise<void>;
/** List one folder level for the in-app audio.cpp program chooser. */
export declare function listPickerFiles(path: string): Promise<PickerListing>;
/** Ask the local Host to open the operating system's native executable picker. */
export declare function pickProgramFile(initialPath: string, title: string): Promise<NativeProgramPick>;
/** Ask the Host to search again for a verified audio.cpp program. */
export declare function detectCli(): Promise<CliDetectOutcome>;
/**
 * Ask the Host to synthesize one text locally with the selected reading
 * voice and return the WAV audio as a Blob. The request never leaves this
 * machine: the Host routes it to the local audio.cpp CLI and returns the
 * generated audio bytes (played through a local object URL, never a URL
 * fetch).
 */
export declare function speakText(text: string, signal?: AbortSignal): Promise<Blob>;
/** Send one 16 kHz mono PCM16 WAV recording and return the transcript. */
export declare function transcribeWav(audio: Blob, signal: AbortSignal): Promise<string>;
/** Ask the Host to start downloading one package from its computed catalog. */
export declare function startDownload(packageId: string): Promise<void>;
/** Ask the Host to stop the active model download. */
export declare function cancelDownload(): Promise<boolean>;
/**
 * Ask the Host to remove one installed model's files. Only the package id
 * travels; the Host resolves and confines the deletion itself. Returns the
 * number of bytes freed.
 */
export declare function removeModel(modelId: string): Promise<number>;
/** Extract a stable failure code from unknown errors thrown by API helpers. */
export declare function failureCode(error: unknown): string;
