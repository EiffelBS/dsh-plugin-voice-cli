import type { VoiceCliSettings, VoiceCliStatus } from '../protocol.ts';
import { type Catalog } from './catalog.ts';
import { type CliProbe, type SynthesizeRequest, type TranscribeRequest, type VadDetectionRequest } from './cli.ts';
import { type DetectedCli } from './detect-cli.ts';
import { type DownloadStartResult, type ManagerProbeInfo, type ManagerResolution } from './download.ts';
import { type AudioServerDeps } from './server.ts';
import { type SpeechSegment } from './wav.ts';
type ManagerInfo = ManagerProbeInfo;
export interface VoiceCliServiceOptions {
    getSettings: () => VoiceCliSettings;
    isEditable?: () => boolean;
    /** Test seams; production uses the real audio.cpp adapters. */
    probeCli?: (cliPath: string) => Promise<CliProbe>;
    /** Automatic CLI search used while no program path is configured. */
    detectCli?: () => Promise<DetectedCli | undefined>;
    readCatalog?: (cliPath: string, modelsRoot: string) => Catalog;
    probeManager?: (requestedPython: string, resolution: ManagerResolution | undefined, specsDir: string | undefined) => Promise<ManagerInfo>;
    transcribe?: (request: TranscribeRequest) => Promise<string>;
    /** Test seam for the one-shot read-aloud synthesis (`--task tts`). */
    synthesize?: (request: SynthesizeRequest) => Promise<Uint8Array>;
    /** Test seam for the offline speech-detection pass used to trim silence. */
    detectSpeech?: (request: VadDetectionRequest) => Promise<SpeechSegment[]>;
    /** Test seams for the persistent audio.cpp server transport. */
    audioServerDeps?: AudioServerDeps;
    /** Free-space probe for the models volume; production uses statfs. */
    freeSpaceBytes?: (modelsRoot: string) => number | null;
    downloadTimeoutMs?: number;
    tempBase?: string;
}
export declare class VoiceCliService {
    private readonly options;
    private readonly lifetime;
    private readonly downloadManager;
    private readonly audioServer;
    private probeCache;
    private catalogCache;
    private managerCache;
    private detectionCache;
    private detectionInFlight;
    private dictating;
    private speaking;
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
    /** Reading-voice counterpart of resolveSelectedModel, against the TTS catalog. */
    private resolveSelectedTtsModel;
    private freeSpaceFor;
    /** Build the complete status document for the settings page and mic preflight. */
    status(force?: boolean): Promise<VoiceCliStatus>;
    private invalidateCaches;
    /**
     * Drop probe caches after a volatile configuration write, and stop any
     * warm persistent server: a saved change may alter the program, model,
     * backend, or the mode itself, and the next dictation must start the
     * exact configuration then in effect.
     */
    refresh(): void;
    /** Validate and transcribe one WAV recording. Only one dictation runs at a time. */
    transcribe(audio: Uint8Array, signal?: AbortSignal): Promise<string>;
    /**
     * Synthesize one text locally with the selected reading voice and return
     * WAV bytes for the browser to play. One-shot CLI only: the persistent
     * audiocpp_server session is pinned to the ASR model/task for dictation,
     * so read-aloud pays a model load per request (a few seconds) instead of
     * competing with dictation for the warm server. Only one synthesis runs
     * at a time; a caller cancellation cancels the CLI child and is never
     * reported as a failure. No network is touched: the text goes to the
     * local CLI as a single argv entry and the audio comes back from its
     * temporary output file.
     */
    speak(text: string, signal?: AbortSignal): Promise<Uint8Array>;
    /** Start installing one downloadable package from the current catalog. */
    startDownload(packageId: string): Promise<DownloadStartResult>;
    cancelDownload(): boolean;
    /**
     * Remove one installed package's files from the models folder. The model
     * must be installed right now (resolved Host-side from the catalog, never
     * from a client path) and must not be the explicitly selected model:
     * switching the selection back to Automatic first is what unblocks it.
     * Removing the model Automatic would have picked is allowed; the next
     * status simply picks another one or none. Returns the bytes freed.
     */
    removeInstalledModel(modelId: string): number;
    isDownloading(): boolean;
    /** Stop background work when the Host plugin unloads. */
    dispose(): void;
}
export {};
