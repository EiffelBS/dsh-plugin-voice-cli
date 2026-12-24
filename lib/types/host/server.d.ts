/**
 * Persistent audio.cpp server session: an optional alternative to the
 * one-shot CLI transcription in cli.ts.
 *
 * The spike behind this module (scripts/audio-server-spike.mjs, idea #259)
 * measured audio.cpp 0.9.7 with CrisperWhisper Q4_K on CUDA: a warm server
 * answered a 7.4-second clip in about 240 ms where the one-shot CLI needed
 * about 1450 ms, with identical text. The server keeps the model and its
 * session loaded between requests (`audiocpp_server` holds one loaded model
 * and one offline task session per active model id).
 *
 * This module is deliberately only a transport with a strict fallback
 * contract: every failure raises AudioServerError (or VoiceCliError for a
 * caller cancellation), and the service falls back to the one-shot CLI.
 * The server is pinned to one model/backend combination at a time; any
 * change restarts it. It binds loopback on a freshly picked free port, and
 * readiness is never trusted from the port alone: the spawned child must
 * still be alive, answer /health, and report the exact model id and path
 * it was started with on /v1/models. That matters because a second
 * audiocpp_server started on an occupied port did not exit promptly in
 * the spike — it lingered without serving.
 *
 * The child is also started with `--max-loaded-models 1` and the configured
 * `--idle-unload-ms` step: after that long without a load/run the server
 * itself drops the resident model (freeing its RAM/VRAM) and reloads it
 * lazily on the next request, so a warm-but-idle child does not hold the
 * model forever. The triple readiness check above still runs at startup;
 * reuse after an idle unload needs no extra check because the entry stays
 * registered and the transcription request triggers the reload upstream.
 */
import { type ChildProcess } from 'node:child_process';
/** Model id the pinned server is started with (--model-id); stable across audio.cpp versions. */
export declare const SERVER_MODEL_ID = "voice-cli";
/** Failure of the persistent server transport. The caller falls back to one-shot transcription. */
export declare class AudioServerError extends Error {
    readonly technical: string;
    constructor(message: string, technical?: string);
}
export interface AudioServerTranscribeRequest {
    cliPath: string;
    modelPath: string;
    family: string;
    /** Catalog folder passed as `--model-spec-override`; see TranscribeRequest in cli.ts. */
    modelSpecDir?: string;
    backendArgs: readonly string[];
    language: string;
    /**
     * Idle-unload delay in milliseconds, one of the stepped values offered in
     * settings (0 = never, default 600000 = 10 minutes). Passed to audiocpp_server as `--idle-unload-ms`
     * (together with `--max-loaded-models 1`): after that long without a
     * load/run the server drops the resident model and the next request
     * reloads it lazily. Anything outside the offered set normalizes to 0.
     */
    idleUnloadMs?: number;
    audio: Uint8Array;
    signal?: AbortSignal;
    timeoutMs?: number;
}
export type AudioServerState = 'stopped' | 'starting' | 'ready' | 'failed';
export interface AudioServerDeps {
    spawnProcess?: (file: string, args: readonly string[], cwd: string) => ChildProcess;
    fetchFn?: typeof fetch;
    findFreePort?: () => Promise<number>;
    probeVersion?: (serverPath: string) => Promise<string | undefined>;
    now?: () => number;
    startupTimeoutMs?: number;
}
/** Executable file name for the audio.cpp server on one platform. */
export declare function serverExecutableName(platform?: NodeJS.Platform): string;
/**
 * Find the audio.cpp server program for a configured CLI path: beside the
 * CLI first, then under the other install roots (Homebrew keg layout), in
 * the same spirit as the model-manager resolution. Empty when none exists.
 */
export declare function resolveServerPath(cliPath: string, platform?: NodeJS.Platform): string;
/** Verify a server program answers --version like audio.cpp (same check the CLI probe uses). */
export declare function probeServerVersion(serverPath: string): Promise<string | undefined>;
export interface ServerModelEntry {
    id: string;
    path?: string;
    loaded?: boolean;
}
/** Parse a GET /v1/models body into its entries; malformed bodies yield no entries. */
export declare function parseServerModels(text: string): ServerModelEntry[];
/** Whether two model paths name the same file, under the platform's case rules. */
export declare function sameModelPath(left: string, right: string, platform?: NodeJS.Platform): boolean;
/**
 * One pinned audiocpp_server child, reused across dictations.
 * Not safe for concurrent transcribe calls; the service already serializes
 * dictations, and ensure() still deduplicates a concurrent start.
 */
export declare class PersistentAudioServer {
    private readonly deps;
    private running;
    private starting;
    private startingChild;
    private startingGeneration;
    private generation;
    private failure;
    constructor(deps?: AudioServerDeps);
    private now;
    private fetchFn;
    /** Snapshot for status reporting; never starts anything. */
    state(): AudioServerState;
    /** Whether a server child exists for this exact configuration and is alive. */
    private reusable;
    private keyFor;
    /** Signal a child the way plugin unload does elsewhere: dispatch the kill, do not wait here. */
    private killChild;
    /** Remember a failure briefly so repeat dictations go straight to one-shot instead of retrying. */
    private rememberFailure;
    private start;
    private waitReady;
    private verifyModel;
    private ensure;
    /** Recycle a failed running server and remember the failure for the cooldown window. */
    private failRunning;
    /**
     * Transcribe one recording through the warm server.
     * Throws VoiceCliError('cancelled') when the caller cancels (the server
     * stays warm and reusable); every other failure is an AudioServerError
     * after recycling the server, so the caller can fall back to one-shot.
     */
    transcribe(request: AudioServerTranscribeRequest): Promise<string>;
    /** Stop the warm server now and wait (bounded) for the child to exit. */
    stop(): Promise<void>;
    private killChildGeneration;
    /**
     * Dispatch termination synchronously without waiting (plugin unload and
     * model-file removal). On Windows kill() is already process termination;
     * on POSIX it sends SIGTERM. A server that is still starting is killed too.
     */
    stopNow(): void;
    /** Stop the warm server when the Host plugin unloads. */
    dispose(): void;
}
