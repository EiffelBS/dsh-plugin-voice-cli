import type { DownloadView, ManagerView } from '../protocol.ts';
export interface PythonResolution {
    python: string;
    version: string;
}
/** Resolve a Python 3 executable, trying the configured path or common command names. */
export declare function resolvePython(requested: string): Promise<PythonResolution | undefined>;
/** Absolute manager script path for the current settings. */
export declare function resolveManagerScript(settingsManagerPath: string, cliPath: string): string;
/** Probe whether Python and audio.cpp's model manager are usable for downloads. */
export declare function probeManager(requestedPython: string, managerScript: string, specsDir: string | undefined): Promise<ManagerView & {
    python?: string;
    scriptPath?: string;
    specsDir?: string;
}>;
export interface DownloadStartContext {
    python: string;
    scriptPath: string;
    specsDir: string;
    modelsRoot: string;
    cliDir: string;
    packageId: string;
    label?: string;
}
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
