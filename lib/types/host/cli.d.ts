import type { SpeechSegment } from './wav.ts';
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
/**
 * Parse the `--segments-out` JSON of the audio.cpp VAD task: a bare array of
 * `{start_sample, end_sample, confidence}` objects (sample indices at the
 * 16 kHz input rate; measured identical for the PulseVAD, FireRed VAD, and
 * GigaAM VAD families of audio.cpp 0.9.9). An object wrapping the array
 * under `segments` is accepted too. Malformed entries are dropped; a text
 * that is not a segment list at all yields no segments, which callers treat
 * as "nothing detected" (never as a reason to discard audio).
 */
export declare function parseVadSegments(text: string): SpeechSegment[];
/**
 * Time budget for one VAD pass over a recording. Measured on audio.cpp
 * 0.9.9 (PulseVAD 2.1K, CPU): about 10 ms of inference for 6 s of audio and
 * about 150 ms for 120 s, plus roughly 100 ms of process start. The budget
 * keeps orders of magnitude of headroom for slow machines while staying
 * far below the transcription budget.
 */
export declare function vadDetectionTimeoutMs(durationSeconds: number): number;
export interface VadDetectionRequest {
    cliPath: string;
    modelPath: string;
    family: string;
    /** Catalog folder for `--model-spec-override`, as in TranscribeRequest. */
    modelSpecDir?: string;
    backendArgs: string[];
    audio: Uint8Array;
    signal?: AbortSignal;
    timeoutMs?: number;
    tempBase?: string;
}
/**
 * Run one offline speech-detection pass (`--task vad`) through audiocpp_cli
 * with a temporary WAV and segments file, and return the detected speech
 * segments in samples. A recording with no detected speech produces no
 * segments file at all upstream; that case resolves to an empty list. All
 * files and the child process are cleaned up before this settles.
 */
export declare function detectSpeechWithCli(request: VadDetectionRequest): Promise<SpeechSegment[]>;
export interface SynthesizeRequest {
    cliPath: string;
    modelPath: string;
    family: string;
    /** Catalog folder to pass as `--model-spec-override`, as in TranscribeRequest. */
    modelSpecDir?: string;
    backendArgs: string[];
    /** Plain text to read aloud. Carried as one `--text` argv entry (no shell). */
    text: string;
    /** Built-in voice id to pass as `--voice-id`, or empty to omit it (model default). */
    voiceId: string;
    /** Language code to pass as `--language`, or empty to omit it (voice/model decides). */
    language: string;
    signal?: AbortSignal;
    timeoutMs?: number;
    tempBase?: string;
}
/**
 * Synthesis time budget for one read-aloud request: at least two minutes
 * (the one-shot path pays a full model load even for a sentence — measured
 * about 5.6 s cold on CPU for Kokoro Q8_0), then 25 ms per character of
 * text (slow CPU synthesis runs well under real time), capped at ten
 * minutes. Callers pass the actual text length.
 */
export declare function synthesisTimeoutMs(textLength: number): number;
/**
 * Run one read-aloud synthesis through audiocpp_cli (`--task tts`) with a
 * temporary output WAV, and return the WAV bytes. The verified upstream
 * shape (audio.cpp 0.9.x docs and spike): `--task tts --family <family>
 * --model <path> [--backend …] --text <text> --out <wav>`, with optional
 * `--voice-id`/`--language` only when the caller resolved a declared
 * voice/language for the selected model. All files and the child process
 * are cleaned up before this settles.
 */
export declare function synthesizeWithCli(request: SynthesizeRequest): Promise<Uint8Array>;
/** Exposed for callers that only need to know whether a probe found a usable executable. */
export declare function cliExists(path: string): boolean;
