import type { DownloadView, ManagerView } from '../protocol.ts';
export interface PythonResolution {
    python: string;
    version: string;
}
/** Which audio.cpp model manager a download would run through. */
export type ManagerKind = 'native' | 'python';
/** A located model manager: the native executable, or the Python script. */
export interface ManagerResolution {
    kind: ManagerKind;
    /** Native executable path, or Python manager script path. */
    path: string;
}
/** On-disk file name of the native manager for a platform. */
export declare function nativeManagerFileName(platform?: string): string;
/** Resolve a Python 3 executable, trying the configured path or common command names. */
export declare function resolvePython(requested: string): Promise<PythonResolution | undefined>;
/**
 * Absolute manager script path for the current settings. Without an
 * explicit setting, the first `tools/model_manager_v2.py` found under any
 * install root wins (portable folder, Homebrew `libexec`, or keg); when
 * none exists yet, the legacy beside-the-program path is returned so the
 * probe can report the manager as missing.
 */
export declare function resolveManagerScript(settingsManagerPath: string, cliPath: string): string;
/**
 * Ordered native-manager candidates for one program path: beside the
 * program first, then in `tools/`, then in a `bin/` folder under any
 * install root (the Homebrew keg layout), following symlinks and exec
 * wrappers. Exported for tests; existence is not checked here.
 */
export declare function nativeManagerCandidates(cliPath: string, platform?: string): string[];
/**
 * Locate the native `audiocpp_model_manager` beside the CLI first, then in
 * the release's `tools/` folder, then under any other install root (for
 * example a Homebrew keg's `libexec/bin`). Returns undefined when no
 * candidate exists.
 */
export declare function resolveNativeManager(cliPath: string, platform?: string): string | undefined;
/**
 * Pick the model manager for the current settings. An explicitly configured
 * manager path always wins (a `.py` path stays a Python script, anything else
 * is treated as the native executable). Without an explicit path, the native
 * manager beside the CLI is preferred and the Python script in `tools/` is
 * the fallback, returned even when missing so the probe can report why.
 */
export declare function resolveManager(settingsManagerPath: string, cliPath: string, platform?: string): ManagerResolution | undefined;
/** Probe result: the public manager view plus the launch details for a download. */
export type ManagerProbeInfo = ManagerView & {
    kind?: ManagerKind;
    python?: string;
    scriptPath?: string;
    nativePath?: string;
    specsDir?: string;
};
/**
 * Probe whether a model manager is usable for downloads. The native manager
 * needs no Python. For the Python manager, the script must exist and a
 * Python 3 interpreter must be found.
 */
export declare function probeManager(requestedPython: string, resolution: ManagerResolution | undefined, specsDir: string | undefined): Promise<ManagerProbeInfo>;
export interface DownloadStartContext {
    kind: ManagerKind;
    python?: string;
    scriptPath?: string;
    nativePath?: string;
    specsDir: string;
    modelsRoot: string;
    cliDir: string;
    packageId: string;
    label?: string;
}
/** The child process a download runs: command, arguments, and extra environment. */
export interface DownloadLaunch {
    command: string;
    args: string[];
    env: Record<string, string>;
}
/**
 * Build the manager invocation for one package. Both managers take the exact
 * package ID and `--models-root`. The Python manager additionally reads
 * `--specs-dir` and needs `--progress` for machine-readable output; the
 * native manager embeds its catalog, accepts `--repository-root` instead
 * (the folder holding `model_specs/`, which keeps it on the same catalog the
 * settings page lists), and always reports progress.
 */
export declare function buildDownloadLaunch(context: DownloadStartContext): DownloadLaunch;
/**
 * Latest `downloaded=… total=…` pair in a text fragment. The Python manager
 * (with `--progress`) prefixes it with `AUDIOCPP_PROGRESS`; the native
 * manager prints the plain pair on stderr. Both are accepted.
 */
export declare function findProgress(text: string): {
    downloaded: number;
    total: number;
} | undefined;
export type DownloadStartResult = {
    ok: true;
} | {
    ok: false;
    error: 'busy' | 'spawn-failed';
};
/** Owns at most one model-manager child process at a time. */
export declare class DownloadManager {
    private readonly options;
    private active;
    private last;
    private lastOutput;
    constructor(options?: {
        timeoutMs?: number;
        onSettled?: (outcome: DownloadView, output: string) => void;
    });
    status(): DownloadView;
    /** Diagnostic tail from the last process, kept for Host logs. */
    diagnostics(): string;
    isRunning(): boolean;
    start(context: DownloadStartContext): DownloadStartResult;
    /** Request cancellation of the active download. Returns false when idle. */
    cancel(): boolean;
    /** Stop any running child when the plugin unloads. */
    dispose(): void;
}
