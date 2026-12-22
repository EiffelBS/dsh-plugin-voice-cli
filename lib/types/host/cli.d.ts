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
/**
 * Find an installed audio.cpp CLI when the operator picks its folder. The
 * release layout keeps the executable at the archive root; Homebrew and
 * package layouts may keep it in a bin child.
 * @param folder - absolute folder chosen by the operator.
 * @returns absolute executable path, or undefined when the folder has none.
 */
export declare function findAudioCppCli(folder: string): string | undefined;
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
    backendArgs: string[];
    language: string;
    audio: Uint8Array;
    signal?: AbortSignal;
    timeoutMs?: number;
    tempBase?: string;
}
/**
 * Run one transcription through audiocpp_cli with a temporary WAV and text file.
 * All files and the child process are cleaned up before this settles.
 */
export declare function transcribeWithCli(request: TranscribeRequest): Promise<string>;
/** Exposed for callers that only need to know whether a probe found a usable executable. */
export declare function cliExists(path: string): boolean;
