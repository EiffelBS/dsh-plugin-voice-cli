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
import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { normalizeIdleUnloadMs } from '../protocol.ts'
import { VoiceCliError } from './errors.ts'
import { captureCommand, isFile, parseVersionOutput } from './cli.ts'
import { installFileCandidates } from './install-layout.ts'

/** Model id the pinned server is started with (--model-id); stable across audio.cpp versions. */
export const SERVER_MODEL_ID = 'voice-cli'

const STARTUP_TIMEOUT_MS = 120_000
const HEALTH_POLL_MS = 200
const MODELS_TIMEOUT_MS = 15_000
const FAILURE_COOLDOWN_MS = 60_000
const STOP_GRACE_MS = 5_000
const LOG_TAIL_CHARS = 64 * 1024

/** Failure of the persistent server transport. The caller falls back to one-shot transcription. */
export class AudioServerError extends Error {
  readonly technical: string

  constructor(message: string, technical?: string) {
    super(message)
    this.name = 'AudioServerError'
    this.technical = technical ?? message
  }
}

export interface AudioServerTranscribeRequest {
  cliPath: string
  modelPath: string
  family: string
  /** Catalog folder passed as `--model-spec-override`; see TranscribeRequest in cli.ts. */
  modelSpecDir?: string
  backendArgs: readonly string[]
  language: string
  /**
   * Idle-unload delay in milliseconds, one of the stepped values offered in
   * settings (0 = never, default 600000 = 10 minutes). Passed to audiocpp_server as `--idle-unload-ms`
   * (together with `--max-loaded-models 1`): after that long without a
   * load/run the server drops the resident model and the next request
   * reloads it lazily. Anything outside the offered set normalizes to 0.
   */
  idleUnloadMs?: number
  audio: Uint8Array
  signal?: AbortSignal
  timeoutMs?: number
}

export type AudioServerState = 'stopped' | 'starting' | 'ready' | 'failed'

export interface AudioServerDeps {
  spawnProcess?: (file: string, args: readonly string[], cwd: string) => ChildProcess
  fetchFn?: typeof fetch
  findFreePort?: () => Promise<number>
  probeVersion?: (serverPath: string) => Promise<string | undefined>
  now?: () => number
  startupTimeoutMs?: number
}

/** Executable file name for the audio.cpp server on one platform. */
export function serverExecutableName(platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32' ? 'audiocpp_server.exe' : 'audiocpp_server'
}

/**
 * Find the audio.cpp server program for a configured CLI path: beside the
 * CLI first, then under the other install roots (Homebrew keg layout), in
 * the same spirit as the model-manager resolution. Empty when none exists.
 */
export function resolveServerPath(cliPath: string, platform: NodeJS.Platform = process.platform): string {
  if (cliPath === '') return ''
  const name = serverExecutableName(platform)
  const candidates = [
    join(dirname(resolve(cliPath)), name),
    ...installFileCandidates(cliPath, [[name]], { platform }),
  ]
  const seen = new Set<string>()
  for (const candidate of candidates) {
    const key = platform === 'win32' ? candidate.toLowerCase() : candidate
    if (seen.has(key)) continue
    seen.add(key)
    if (isFile(candidate)) return candidate
  }
  return ''
}

/** Verify a server program answers --version like audio.cpp (same check the CLI probe uses). */
export async function probeServerVersion(serverPath: string): Promise<string | undefined> {
  const result = await captureCommand(serverPath, ['--version'], { timeoutMs: 8000 })
  if (result.timedOut || result.errorCode !== undefined || result.code !== 0) return undefined
  return parseVersionOutput(result.stdout + '\n' + result.stderr).version
}

export interface ServerModelEntry {
  id: string
  path?: string
  loaded?: boolean
}

/** Parse a GET /v1/models body into its entries; malformed bodies yield no entries. */
export function parseServerModels(text: string): ServerModelEntry[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return []
  }
  if (typeof parsed !== 'object' || parsed === null) return []
  const data = (parsed as { data?: unknown }).data
  if (!Array.isArray(data)) return []
  const entries: ServerModelEntry[] = []
  for (const raw of data) {
    if (typeof raw !== 'object' || raw === null) continue
    const entry = raw as { id?: unknown; path?: unknown; loaded?: unknown }
    if (typeof entry.id !== 'string' || entry.id === '') continue
    entries.push({
      id: entry.id,
      ...(typeof entry.path === 'string' && entry.path !== '' ? { path: entry.path } : {}),
      ...(typeof entry.loaded === 'boolean' ? { loaded: entry.loaded } : {}),
    })
  }
  return entries
}

/** Whether two model paths name the same file, under the platform's case rules. */
export function sameModelPath(left: string, right: string, platform: NodeJS.Platform = process.platform): boolean {
  const a = resolve(left)
  const b = resolve(right)
  return platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
}

function defaultSpawn(file: string, args: readonly string[], cwd: string): ChildProcess {
  return spawn(file, [...args], {
    cwd,
    env: process.env,
    shell: false,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

function defaultFindFreePort(): Promise<number> {
  return new Promise((resolvePromise, rejectPromise) => {
    const server = createServer()
    server.once('error', rejectPromise)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      server.close(() => resolvePromise(port))
    })
  })
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms))
}

function appendTail(current: string, chunk: Buffer): string {
  const next = current + chunk.toString('utf8')
  return next.length > LOG_TAIL_CHARS ? next.slice(next.length - LOG_TAIL_CHARS) : next
}

interface RunningServer {
  key: string
  generation: number
  child: ChildProcess
  port: number
  exited: Promise<{ code: number | null; signal: NodeJS.Signals | null; error?: string }>
  logTail: () => string
}

/**
 * One pinned audiocpp_server child, reused across dictations.
 * Not safe for concurrent transcribe calls; the service already serializes
 * dictations, and ensure() still deduplicates a concurrent start.
 */
export class PersistentAudioServer {
  private readonly deps: AudioServerDeps
  private running: RunningServer | undefined
  private starting: Promise<RunningServer> | undefined
  private startingChild: ChildProcess | undefined
  private startingGeneration = 0
  private generation = 0
  private failure: { key: string; until: number; technical: string } | undefined

  constructor(deps: AudioServerDeps = {}) {
    this.deps = deps
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now()
  }

  private fetchFn(): typeof fetch {
    return this.deps.fetchFn ?? fetch
  }

  /** Snapshot for status reporting; never starts anything. */
  state(): AudioServerState {
    if (this.running !== undefined) return 'ready'
    if (this.starting !== undefined) return 'starting'
    if (this.failure !== undefined && this.now() < this.failure.until) return 'failed'
    return 'stopped'
  }

  /** Whether a server child exists for this exact configuration and is alive. */
  private reusable(key: string): RunningServer | undefined {
    const running = this.running
    if (running === undefined || running.key !== key) return undefined
    if (running.child.exitCode !== null || running.child.signalCode !== null) {
      this.running = undefined
      return undefined
    }
    return running
  }

  private keyFor(request: AudioServerTranscribeRequest, serverPath: string): string {
    return JSON.stringify([serverPath, resolve(request.modelPath), request.family, request.modelSpecDir ?? '', [...request.backendArgs], normalizeIdleUnloadMs(request.idleUnloadMs)])
  }

  /** Signal a child the way plugin unload does elsewhere: dispatch the kill, do not wait here. */
  private killChild(child: ChildProcess): void {
    try { child.kill() } catch { /* already gone */ }
  }

  /** Remember a failure briefly so repeat dictations go straight to one-shot instead of retrying. */
  private rememberFailure(key: string, technical: string): void {
    this.failure = { key, until: this.now() + FAILURE_COOLDOWN_MS, technical }
  }

  private async start(
    request: AudioServerTranscribeRequest,
    key: string,
    serverPath: string,
  ): Promise<RunningServer> {
    const probe = this.deps.probeVersion ?? probeServerVersion
    let version: string | undefined
    try {
      version = await probe(serverPath)
    } catch {
      version = undefined
    }
    if (request.signal?.aborted) throw new VoiceCliError('cancelled')
    if (version === undefined) {
      throw new AudioServerError(
        'audio.cpp server did not answer its version probe',
        `audiocpp_server at ${serverPath} did not report a usable --version`,
      )
    }

    const port = await (this.deps.findFreePort ?? defaultFindFreePort)()
    if (request.signal?.aborted) throw new VoiceCliError('cancelled')
    const generation = ++this.generation
    const args = [
      '--task', 'asr',
      '--model', request.modelPath,
      '--family', request.family,
      ...(request.modelSpecDir !== undefined && request.modelSpecDir !== ''
        ? ['--model-spec-override', request.modelSpecDir]
        : []),
      '--model-id', SERVER_MODEL_ID,
      ...request.backendArgs,
      '--host', '127.0.0.1',
      '--port', String(port),
      '--no-ui',
      // Idle unload (0 = never; default 10 minutes) plus at most one resident
      // model: this session only ever loads the one model above. Both
      // options exist in the audio.cpp 0.9.7 and 0.9.9 server builds
      // tested; if a future build renames one, startup fails here and
      // the service falls back to the one-shot CLI as for any server
      // failure.
      '--idle-unload-ms', String(normalizeIdleUnloadMs(request.idleUnloadMs)),
      '--max-loaded-models', '1',
    ]
    let child: ChildProcess
    try {
      child = (this.deps.spawnProcess ?? defaultSpawn)(serverPath, args, dirname(serverPath))
    } catch (error) {
      throw new AudioServerError('audio.cpp server could not be started', String(error))
    }
    this.startingChild = child
    this.startingGeneration = generation

    let tail = ''
    child.stdout?.on('data', (chunk: Buffer) => { tail = appendTail(tail, chunk) })
    child.stderr?.on('data', (chunk: Buffer) => { tail = appendTail(tail, chunk) })
    const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null; error?: string }>((resolveExited) => {
      child.once('error', (error: NodeJS.ErrnoException) => {
        resolveExited({ code: null, signal: null, error: error.code ?? String(error) })
      })
      child.once('close', (code: number | null, signal: NodeJS.Signals | null) => {
        resolveExited({ code, signal })
      })
    })
    const handleTail = () => tail.slice(-2000)

    try {
      await this.waitReady(child, port, exited, handleTail, request.signal)
      await this.verifyModel(port, request, request.signal)
    } catch (error) {
      // A failed start must never leave a half-started child behind: it may
      // be lingering on the port without serving (the spike's intruder).
      this.killChild(child)
      if (this.startingChild === child) this.startingChild = undefined
      if (error instanceof VoiceCliError) throw error
      const technical = error instanceof AudioServerError
        ? error.technical
        : `${error instanceof Error ? error.message : String(error)}; server log: ${handleTail()}`
      this.rememberFailure(key, technical)
      throw new AudioServerError('audio.cpp server did not become ready', technical)
    }
    if (this.startingChild === child) this.startingChild = undefined

    const running: RunningServer = { key, generation, child, port, exited, logTail: handleTail }
    // If the child dies later, drop it so the next dictation restarts cleanly.
    void exited.then(() => {
      if (this.running?.generation === generation) this.running = undefined
    })
    this.running = running
    this.failure = undefined
    return running
  }

  private async waitReady(
    child: ChildProcess,
    port: number,
    exited: Promise<{ code: number | null; signal: NodeJS.Signals | null; error?: string }>,
    logTail: () => string,
    signal?: AbortSignal,
  ): Promise<void> {
    const deadline = this.now() + (this.deps.startupTimeoutMs ?? STARTUP_TIMEOUT_MS)
    const fetchFn = this.fetchFn()
    for (;;) {
      if (signal?.aborted) throw new VoiceCliError('cancelled')
      if (child.exitCode !== null || child.signalCode !== null) {
        const outcome = await exited.catch(() => ({ code: null, signal: null } as { code: number | null; signal: NodeJS.Signals | null }))
        throw new AudioServerError(
          'audio.cpp server exited during startup',
          `server exited (code ${outcome.code}, signal ${outcome.signal}); log: ${logTail()}`,
        )
      }
      try {
        const response = await fetchFn(`http://127.0.0.1:${port}/health`, {
          signal: AbortSignal.timeout(2000),
        })
        if (response.ok) return
      } catch {
        // Not up yet; keep polling until the deadline or child exit.
      }
      if (this.now() >= deadline) {
        throw new AudioServerError(
          'audio.cpp server did not become ready in time',
          `no healthy /health answer within the startup budget; log: ${logTail()}`,
        )
      }
      await sleep(HEALTH_POLL_MS)
    }
  }

  private async verifyModel(port: number, request: AudioServerTranscribeRequest, signal?: AbortSignal): Promise<void> {
    let body: string
    try {
      const response = await this.fetchFn()(`http://127.0.0.1:${port}/v1/models`, {
        signal: AbortSignal.timeout(MODELS_TIMEOUT_MS),
      })
      body = await response.text()
      if (signal?.aborted) throw new VoiceCliError('cancelled')
      if (!response.ok) {
        throw new AudioServerError('audio.cpp server did not report its models', `GET /v1/models returned HTTP ${response.status}: ${body.slice(0, 500)}`)
      }
    } catch (error) {
      if (error instanceof VoiceCliError) throw error
      if (error instanceof AudioServerError) throw error
      throw new AudioServerError('audio.cpp server did not report its models', String(error))
    }
    const entry = parseServerModels(body).find(candidate => candidate.id === SERVER_MODEL_ID)
    if (entry === undefined) {
      throw new AudioServerError(
        'audio.cpp server reported a different model than requested',
        `GET /v1/models has no "${SERVER_MODEL_ID}" entry: ${body.slice(0, 500)}`,
      )
    }
    if (entry.path !== undefined && !sameModelPath(entry.path, request.modelPath)) {
      throw new AudioServerError(
        'audio.cpp server reported a different model than requested',
        `GET /v1/models reports ${entry.path}, expected ${resolve(request.modelPath)}`,
      )
    }
  }

  private async ensure(request: AudioServerTranscribeRequest): Promise<RunningServer> {
    if (request.signal?.aborted) throw new VoiceCliError('cancelled')
    const serverPath = resolveServerPath(request.cliPath)
    const key = this.keyFor(request, serverPath)

    // A remembered failure for this exact configuration short-circuits to
    // the caller's one-shot fallback instead of retrying every dictation.
    // This check runs before the missing-program throw below so a missing
    // audiocpp_server cools down like every other startup failure.
    if (this.failure !== undefined && this.failure.key === key && this.now() < this.failure.until) {
      throw new AudioServerError('audio.cpp server is temporarily unavailable', this.failure.technical)
    }

    if (serverPath === '') {
      const technical = `no audiocpp_server beside ${request.cliPath}`
      this.rememberFailure(key, technical)
      throw new AudioServerError(
        'audio.cpp server program not found beside the CLI',
        technical,
      )
    }

    const warm = this.reusable(key)
    if (warm !== undefined) return warm

    // A different configuration is warm: replace it (model/backend change,
    // or a different audio.cpp installation).
    if (this.running !== undefined) await this.stop()
    if (this.starting !== undefined) {
      const started = await this.starting.catch(() => undefined)
      const ready = started !== undefined && started.key === key ? started : this.reusable(key)
      if (ready !== undefined) return ready
      if (this.failure !== undefined && this.failure.key === key && this.now() < this.failure.until) {
        throw new AudioServerError('audio.cpp server is temporarily unavailable', this.failure.technical)
      }
    }

    const starting = this.start(request, key, serverPath)
    this.starting = starting
    try {
      return await starting
    } catch (error) {
      // Centralize the cooldown here so every startup failure path (version
      // probe, port pick, spawn, readiness, model verification) is covered.
      if (error instanceof AudioServerError) this.rememberFailure(key, error.technical)
      throw error
    } finally {
      if (this.starting === starting) this.starting = undefined
    }
  }

  /** Recycle a failed running server and remember the failure for the cooldown window. */
  private async failRunning(running: RunningServer, technical: string): Promise<never> {
    this.rememberFailure(running.key, technical)
    if (this.running?.generation === running.generation) {
      await this.stop()
    }
    throw new AudioServerError('audio.cpp server transcription failed', technical)
  }

  /**
   * Transcribe one recording through the warm server.
   * Throws VoiceCliError('cancelled') when the caller cancels (the server
   * stays warm and reusable); every other failure is an AudioServerError
   * after recycling the server, so the caller can fall back to one-shot.
   */
  async transcribe(request: AudioServerTranscribeRequest): Promise<string> {
    const running = await this.ensure(request)
    if (request.signal?.aborted) throw new VoiceCliError('cancelled')

    const form = new FormData()
    form.append('model', SERVER_MODEL_ID)
    if (request.language !== '') form.append('language', request.language)
    form.append('file', new Blob([request.audio], { type: 'audio/wav' }), 'recording.wav')

    const timeoutMs = request.timeoutMs ?? 120_000
    let timedOut = false
    const controller = new AbortController()
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
    timer.unref?.()
    const signals: AbortSignal[] = [controller.signal]
    if (request.signal !== undefined) signals.push(request.signal)
    let response: Response
    try {
      response = await this.fetchFn()(`http://127.0.0.1:${running.port}/v1/audio/transcriptions`, {
        method: 'POST',
        body: form,
        signal: signals.length > 1 ? AbortSignal.any(signals) : controller.signal,
      })
    } catch (error) {
      clearTimeout(timer)
      if (request.signal?.aborted && !timedOut) throw new VoiceCliError('cancelled')
      const detail = timedOut
        ? `server transcription exceeded ${timeoutMs} ms`
        : `server request failed: ${error instanceof Error ? error.message : String(error)}`
      return await this.failRunning(running, detail)
    }
    const body = await response.text().catch(() => '')
    clearTimeout(timer)
    if (request.signal?.aborted && !timedOut) throw new VoiceCliError('cancelled')
    if (timedOut) return await this.failRunning(running, `server transcription exceeded ${timeoutMs} ms`)
    if (!response.ok) {
      return await this.failRunning(running, `POST /v1/audio/transcriptions returned HTTP ${response.status}: ${body.slice(0, 1000)}`)
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(body)
    } catch {
      return await this.failRunning(running, `server returned a non-JSON transcription response: ${body.slice(0, 500)}`)
    }
    const text = typeof (parsed as { text?: unknown })?.text === 'string'
      ? ((parsed as { text: string }).text).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim()
      : ''
    if (text === '') {
      return await this.failRunning(running, 'server returned an empty transcription')
    }
    return text
  }

  /** Stop the warm server now and wait (bounded) for the child to exit. */
  async stop(): Promise<void> {
    if (this.starting !== undefined) {
      const starting = this.starting
      this.killChildGeneration()
      await starting.catch(() => undefined)
    }
    const running = this.running
    if (running === undefined) return
    this.running = undefined
    this.generation += 1
    this.killChild(running.child)
    const outcome = await Promise.race([
      running.exited.then(() => 'exited' as const),
      sleep(STOP_GRACE_MS).then(() => 'timeout' as const),
    ])
    if (outcome === 'timeout') {
      try { running.child.kill('SIGKILL') } catch { /* already gone */ }
      await Promise.race([running.exited.catch(() => undefined), sleep(2000)])
    }
  }

  private killChildGeneration(): void {
    this.generation += 1
    if (this.startingChild !== undefined) {
      this.killChild(this.startingChild)
      this.startingChild = undefined
    }
  }

  /**
   * Dispatch termination synchronously without waiting (plugin unload and
   * model-file removal). On Windows kill() is already process termination;
   * on POSIX it sends SIGTERM. A server that is still starting is killed too.
   */
  stopNow(): void {
    this.killChildGeneration()
    const running = this.running
    this.running = undefined
    if (running !== undefined) this.killChild(running.child)
  }

  /** Stop the warm server when the Host plugin unloads. */
  dispose(): void {
    this.stopNow()
  }
}
