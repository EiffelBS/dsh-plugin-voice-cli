export interface CliDevice {
    backend: string;
    index: number;
    name: string;
    description: string;
}
export interface CliProbe {
    state: 'not-configured' | 'missing' | 'error' | 'ready';
    version?: string;
    backends?: string[];
    devices?: CliDevice[];
    error?: 'spawn-failed' | 'timeout' | 'bad-output';
}
export interface CommandCapture {
    code: number | null;
    stdout: string;
    stderr: string;
    timedOut: boolean;
    errorCode?: string;
}
/** Run a short diagnostic command and capture both streams, bounded. */
export declare function captureCommand(file: string, args: readonly string[], options?: {
    timeoutMs: number;
    cwd?: string;
    env?: NodeJS.ProcessEnv;
}): Promise<CommandCapture>;
export declare function parseVersionOutput(text: string): {
    version?: string;
    backends?: string[];
};
export declare function parseDevices(stdout: string): CliDevice[];
/** Probe the configured CLI for its version and available inference devices. */
export declare function probeCli(cliPath: string): Promise<CliProbe>;
export interface ActiveBackendResolution {
    ok: true;
    /** CLI argv entries selecting the device. */
    args: string[];
    backendId: string;
}
export interface ActiveBackendError {
    ok: false;
    code: 'backend-unavailable';
}
/** Resolve the configured backend and device index against probed devices. */
export declare function resolveBackend(probe: CliProbe, requested: string): ActiveBackendResolution | ActiveBackendError;
/** Whether a path exists and is a regular file. */
export declare function isFile(path: string): boolean;
/** Pick an ASCII-only working directory for CLI arguments when the default temp path is not ASCII. */
export declare function defaultTempBase(): string;
export interface TranscribeRequest {
    cliPath: string;
    modelPath: string;
    family: string;
    /**
     * Catalog folder to pass as `--model-spec-override`, for packages whose
     * entry GGUF the spec lays out explicitly: those GGUFs carry no embedded
     * model spec, and the runtime refuses them without the override.
     */
    modelSpecDir?: string;
    backendArgs: string[];
    language: string;
    audio: Uint8Array;
    signal?: AbortSignal;
    timeoutMs?: number;
    tempBase?: string;
}
/**
 * Transcription time budget for one recording: at least two minutes (slow
 * machines still load the model for a short clip), otherwise four times the
 * audio length. Callers pass the actual recording length so a two-minute
 * dictation keeps today's budget while a ten-minute one gets its own.
 */
export declare function transcriptionTimeoutMs(durationSeconds: number): number;
/**
 * Run one transcription through audiocpp_cli with a temporary WAV and text file.
 * All files and the child process are cleaned up before this settles.
 */
export declare function transcribeWithCli(request: TranscribeRequest): Promise<string>;
/** Exposed for callers that only need to know whether a probe found a usable executable. */
export declare function cliExists(path: string): boolean;
