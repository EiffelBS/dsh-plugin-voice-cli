import type { ManagerView, VoiceCliSettings, VoiceCliStatus } from '../protocol.ts';
import { type Catalog } from './catalog.ts';
import { type CliProbe, type TranscribeRequest } from './cli.ts';
import { type DetectedCli } from './detect-cli.ts';
import { type DownloadStartResult } from './download.ts';
type ManagerInfo = ManagerView & {
    python?: string;
    scriptPath?: string;
    specsDir?: string;
};
export interface VoiceCliServiceOptions {
    getSettings: () => VoiceCliSettings;
    isEditable?: () => boolean;
    /** Test seams; production uses the real audio.cpp adapters. */
    probeCli?: (cliPath: string) => Promise<CliProbe>;
    /** Automatic CLI search used while no program path is configured. */
    detectCli?: () => Promise<DetectedCli | undefined>;
    readCatalog?: (cliPath: string, modelsRoot: string) => Catalog;
    probeManager?: (requestedPython: string, managerScript: string, specsDir: string | undefined) => Promise<ManagerInfo>;
    transcribe?: (request: TranscribeRequest) => Promise<string>;
    downloadTimeoutMs?: number;
    tempBase?: string;
}
export declare class VoiceCliService {
    private readonly options;
    private readonly lifetime;
    private readonly downloadManager;
    private probeCache;
    private catalogCache;
    private managerCache;
    private detectionCache;
    private detectionInFlight;
    private dictating;
    constructor(options: VoiceCliServiceOptions);
    private probeFor;
    /**
     * Search for a verified audio.cpp program. Results (including "none") are
     * cached briefly so status polls do not respawn candidates; a forced call
     * always searches again. Concurrent callers share one search.
     */
    detectCli(force?: boolean): Promise<DetectedCli | undefined>;
    private catalogFor;
    private managerFor;
    private backendsFromProbe;
    private resolveSelectedModel;
    /** Build the complete status document for the settings page and mic preflight. */
    status(force?: boolean): Promise<VoiceCliStatus>;
    private invalidateCaches;
    /** Drop probe caches after a volatile configuration write. */
    refresh(): void;
    /** Validate and transcribe one WAV recording. Only one dictation runs at a time. */
    transcribe(audio: Uint8Array, signal?: AbortSignal): Promise<string>;
    /** Start installing one downloadable package from the current catalog. */
    startDownload(packageId: string): Promise<DownloadStartResult>;
    cancelDownload(): boolean;
    isDownloading(): boolean;
    /** Stop background work when the Host plugin unloads. */
    dispose(): void;
}
export {};
