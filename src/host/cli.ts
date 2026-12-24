/**
 * audio.cpp inference CLI adapter: capability probes and one-shot transcription.
 * Every process is spawned without a shell and receives argv entries as data.
 */
import { spawn } from 'node:child_process'
import { accessSync, constants as fsConstants, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { MAX_RECORDING_SECONDS, MAX_TTS_AUDIO_BYTES, MAX_TTS_TEXT_CHARS } from '../protocol.ts'
import { VoiceCliError } from './errors.ts'
import type { SpeechSegment } from './wav.ts'

export interface CliDevice {
  backend: string
  index: number
  name: string
  description: string
}

export interface CliProbe {
  state: 'not-configured' | 'missing' | 'error' | 'ready'
  version?: string
  backends?: string[]
  devices?: CliDevice[]
  error?: 'spawn-failed' | 'timeout' | 'bad-output'
}

export interface CommandCapture {
  code: number | null
  stdout: string
  stderr: string
  timedOut: boolean
  errorCode?: string
}

const OUTPUT_TAIL_BYTES = 64 * 1024

function appendTail(current: string, chunk: Buffer): string {
  const next = current + chunk.toString('utf8')
  return next.length > OUTPUT_TAIL_BYTES ? next.slice(next.length - OUTPUT_TAIL_BYTES) : next
}

/** Run a short diagnostic command and capture both streams, bounded. */
export function captureCommand(
  file: string,
  args: readonly string[],
  options: { timeoutMs: number; cwd?: string; env?: NodeJS.ProcessEnv } = { timeoutMs: 8000 },
): Promise<CommandCapture> {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let timedOut = false
    let settled = false
    let child: ReturnType<typeof spawn>
    const finish = (result: CommandCapture): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(result)
    }
    try {
      child = spawn(file, [...args], {
        cwd: options.cwd,
        env: options.env ?? process.env,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      resolve({ code: null, stdout: '', stderr: String(error), timedOut: false, errorCode: 'spawn-failed' })
      return
    }
    const timer = setTimeout(() => {
      timedOut = true
      try { child.kill() } catch { /* already gone */ }
    }, options.timeoutMs)
    timer.unref?.()
    child.stdout?.on('data', (chunk: Buffer) => { stdout = appendTail(stdout, chunk) })
    child.stderr?.on('data', (chunk: Buffer) => { stderr = appendTail(stderr, chunk) })
    child.on('error', (error: NodeJS.ErrnoException) => {
      finish({ code: null, stdout, stderr: stderr + String(error), timedOut, errorCode: error.code ?? 'spawn-failed' })
    })
    child.on('close', (code) => {
      finish({ code, stdout, stderr, timedOut })
    })
  })
}

export function parseVersionOutput(text: string): { version?: string; backends?: string[] } {
  const version = /audio\.cpp\s+([^\s]+)/i.exec(text)?.[1]
  const backendMatch = /backends:\s*([^\r\n]+)/i.exec(text)
  const backends = backendMatch?.[1]
    ?.split(',')
    .map(item => item.trim().toLowerCase())
    .filter(item => item !== '')
  return { version, backends }
}

export function parseDevices(stdout: string): CliDevice[] {
  const start = stdout.indexOf('{')
  if (start < 0) return []
  let parsed: unknown
  try { parsed = JSON.parse(stdout.slice(start)) } catch { return [] }
  if (typeof parsed !== 'object' || parsed === null) return []
  const rawDevices = (parsed as { devices?: unknown }).devices
  if (!Array.isArray(rawDevices)) return []
  const devices: CliDevice[] = []
  for (const raw of rawDevices) {
    if (typeof raw !== 'object' || raw === null) continue
    const device = raw as { backend?: unknown; index?: unknown; name?: unknown; description?: unknown }
    if (typeof device.backend !== 'string' || typeof device.index !== 'number') continue
    devices.push({
      backend: device.backend.toLowerCase().trim(),
      index: device.index,
      name: typeof device.name === 'string' ? device.name.trim() : `${device.backend}${device.index}`,
      description: typeof device.description === 'string' ? device.description.trim() : '',
    })
  }
  return devices
}

/** Probe the configured CLI for its version and available inference devices. */
export async function probeCli(cliPath: string): Promise<CliProbe> {
  if (cliPath === '') return { state: 'not-configured' }
  try {
    if (!statSync(cliPath).isFile()) return { state: 'missing' }
  } catch {
    return { state: 'missing' }
  }
  const version = await captureCommand(cliPath, ['--version'], { timeoutMs: 8000 })
  if (version.timedOut) return { state: 'error', error: 'timeout' }
  if (version.errorCode !== undefined || version.code !== 0) return { state: 'error', error: 'spawn-failed' }
  const parsed = parseVersionOutput(version.stdout + '\n' + version.stderr)
  if (parsed.version === undefined) return { state: 'error', error: 'bad-output' }
  const devicesResult = await captureCommand(cliPath, ['--list-devices', '--json'], { timeoutMs: 12000 })
  const devices = devicesResult.timedOut || devicesResult.code !== 0 ? [] : parseDevices(devicesResult.stdout)
  return {
    state: 'ready',
    version: parsed.version,
    backends: parsed.backends ?? [],
    devices,
  }
}

export interface ActiveBackendResolution {
  ok: true
  /** CLI argv entries selecting the device. */
  args: string[]
  backendId: string
}

export interface ActiveBackendError {
  ok: false
  code: 'backend-unavailable'
}

/** Resolve the configured backend and device index against probed devices. */
export function resolveBackend(probe: CliProbe, requested: string): ActiveBackendResolution | ActiveBackendError {
  const devices = probe.devices ?? []
  const wanted = requested === '' || requested === 'auto' ? '' : requested.toLowerCase()
  if (wanted === '') {
    if (devices.length > 0) {
      const first = devices[0]!
      return { ok: true, args: ['--backend', first.backend, '--device', String(first.index)], backendId: first.backend }
    }
    const fromVersion = probe.backends?.[0]
    return fromVersion === undefined
      ? { ok: true, args: [], backendId: '' }
      : { ok: true, args: ['--backend', fromVersion], backendId: fromVersion }
  }
  if (devices.length === 0) {
    if (probe.backends !== undefined && probe.backends.length > 0 && !probe.backends.includes(wanted)) {
      return { ok: false, code: 'backend-unavailable' }
    }
    return { ok: true, args: ['--backend', wanted], backendId: wanted }
  }
  const device = devices.find(candidate => candidate.backend === wanted)
  if (device === undefined) return { ok: false, code: 'backend-unavailable' }
  return { ok: true, args: ['--backend', device.backend, '--device', String(device.index)], backendId: device.backend }
}

/** Whether a path exists and is a regular file. */
export function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** Pick an ASCII-only working directory for CLI arguments when the default temp path is not ASCII. */
export function defaultTempBase(): string {
  const candidates = [
    tmpdir(),
    process.env.SystemRoot !== undefined ? join(process.env.SystemRoot, 'Temp') : '',
    process.env.TEMP ?? '',
  ]
  for (const candidate of candidates) {
    if (candidate === '' || !/^[\x20-\x7E]+$/.test(candidate)) continue
    try {
      mkdirSync(candidate, { recursive: true })
      accessSync(candidate, fsConstants.W_OK)
      return candidate
    } catch {
      // Try the next candidate.
    }
  }
  return tmpdir()
}

export interface TranscribeRequest {
  cliPath: string
  modelPath: string
  family: string
  /**
   * Catalog folder to pass as `--model-spec-override`, for packages whose
   * entry GGUF the spec lays out explicitly: those GGUFs carry no embedded
   * model spec, and the runtime refuses them without the override.
   */
  modelSpecDir?: string
  backendArgs: string[]
  language: string
  audio: Uint8Array
  signal?: AbortSignal
  timeoutMs?: number
  tempBase?: string
}

function truncate(text: string, max = 4000): string {
  return text.length > max ? text.slice(text.length - max) : text
}

/**
 * Transcription time budget for one recording: at least two minutes (slow
 * machines still load the model for a short clip), otherwise four times the
 * audio length. Callers pass the actual recording length so a two-minute
 * dictation keeps today's budget while a ten-minute one gets its own.
 */
export function transcriptionTimeoutMs(durationSeconds: number): number {
  return Math.max(120000, Math.ceil(durationSeconds * 4000))
}

/**
 * Run one transcription through audiocpp_cli with a temporary WAV and text file.
 * All files and the child process are cleaned up before this settles.
 */
export async function transcribeWithCli(request: TranscribeRequest): Promise<string> {
  if (!isFile(request.cliPath)) throw new VoiceCliError('cli-missing')
  if (!isFile(request.modelPath)) throw new VoiceCliError('model-missing')
  if (request.signal?.aborted) throw new VoiceCliError('cancelled')
  const base = request.tempBase ?? defaultTempBase()
  mkdirSync(base, { recursive: true })
  const workDir = mkdtempSync(join(base, 'dsh-voice-cli-'))
  const wavPath = join(workDir, 'recording.wav')
  const textPath = join(workDir, 'transcript.txt')
  // Without an explicit budget, size it for the longest recording option.
  const timeoutMs = request.timeoutMs ?? transcriptionTimeoutMs(MAX_RECORDING_SECONDS)
  try {
    writeFileSync(wavPath, request.audio, { mode: 0o600 })
    const args = [
      '--task', 'asr',
      '--family', request.family,
      '--model', request.modelPath,
      ...(request.modelSpecDir !== undefined && request.modelSpecDir !== ''
        ? ['--model-spec-override', request.modelSpecDir]
        : []),
      ...request.backendArgs,
      '--audio', wavPath,
      '--text-out', textPath,
    ]
    if (request.language !== '' && request.language !== 'auto') args.push('--language', request.language)

    let stdout = ''
    let stderr = ''
    const outcome = await new Promise<{ code: number | null; signal: NodeJS.Signals | null; timedOut: boolean; cancelled: boolean; spawnError?: NodeJS.ErrnoException }>((resolve) => {
      let settled = false
      let timedOut = false
      let cancelled = false
      let child: ReturnType<typeof spawn>
      const finish = (value: { code: number | null; signal: NodeJS.Signals | null; timedOut: boolean; cancelled: boolean; spawnError?: NodeJS.ErrnoException }): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        request.signal?.removeEventListener('abort', onAbort)
        resolve(value)
      }
      const kill = (): void => {
        try { child.kill() } catch { /* already exited */ }
      }
      const onAbort = (): void => {
        cancelled = true
        kill()
      }
      try {
        child = spawn(request.cliPath, args, {
          cwd: dirname(request.cliPath),
          env: process.env,
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        })
      } catch (error) {
        resolve({ code: null, signal: null, timedOut: false, cancelled: false, spawnError: error as NodeJS.ErrnoException })
        return
      }
      const timer = setTimeout(() => {
        timedOut = true
        kill()
      }, timeoutMs)
      timer.unref?.()
      if (request.signal !== undefined) {
        if (request.signal.aborted) onAbort()
        else request.signal.addEventListener('abort', onAbort, { once: true })
      }
      child.stdout?.on('data', (chunk: Buffer) => { stdout = truncate(stdout + chunk.toString('utf8')) })
      child.stderr?.on('data', (chunk: Buffer) => { stderr = truncate(stderr + chunk.toString('utf8')) })
      child.on('error', (error: NodeJS.ErrnoException) => {
        finish({ code: null, signal: null, timedOut, cancelled, spawnError: error })
      })
      child.on('close', (code, signal) => {
        finish({ code, signal, timedOut, cancelled })
      })
    })

    if (outcome.cancelled || request.signal?.aborted) throw new VoiceCliError('cancelled')
    if (outcome.spawnError !== undefined) {
      const code = outcome.spawnError.code === 'ENOENT' ? 'cli-missing' : 'cli-failed'
      throw new VoiceCliError(code, 'could not start the audio.cpp CLI', truncate(String(outcome.spawnError)))
    }
    if (outcome.timedOut) throw new VoiceCliError('timeout', 'transcription timed out')
    if (outcome.code !== 0 || outcome.signal !== null) {
      throw new VoiceCliError('cli-failed', 'audio.cpp CLI returned an error', truncate(`${stderr}\n${stdout}`))
    }
    let transcript: string
    try {
      transcript = readFileSync(textPath, 'utf8')
    } catch (error) {
      throw new VoiceCliError('cli-failed', 'audio.cpp CLI produced no transcript file', truncate(String(error)))
    }
    const cleaned = transcript.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim()
    if (cleaned === '') throw new VoiceCliError('empty')
    return cleaned
  } finally {
    try {
      rmSync(workDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 })
    } catch {
      // A leftover temp directory is harmless; the OS cleans it eventually.
    }
  }
}

/**
 * Parse the `--segments-out` JSON of the audio.cpp VAD task: a bare array of
 * `{start_sample, end_sample, confidence}` objects (sample indices at the
 * 16 kHz input rate; measured identical for the PulseVAD, FireRed VAD, and
 * GigaAM VAD families of audio.cpp 0.9.9). An object wrapping the array
 * under `segments` is accepted too. Malformed entries are dropped; a text
 * that is not a segment list at all yields no segments, which callers treat
 * as "nothing detected" (never as a reason to discard audio).
 */
export function parseVadSegments(text: string): SpeechSegment[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return []
  }
  const list = Array.isArray(parsed)
    ? parsed
    : (typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { segments?: unknown }).segments)
      ? (parsed as { segments: unknown[] }).segments
      : [])
  const segments: SpeechSegment[] = []
  for (const entry of list) {
    if (typeof entry !== 'object' || entry === null) continue
    const start = (entry as { start_sample?: unknown }).start_sample
    const end = (entry as { end_sample?: unknown }).end_sample
    if (typeof start !== 'number' || typeof end !== 'number') continue
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue
    segments.push({ startSample: Math.floor(start), endSample: Math.floor(end) })
  }
  segments.sort((a, b) => a.startSample - b.startSample)
  return segments
}

/**
 * Time budget for one VAD pass over a recording. Measured on audio.cpp
 * 0.9.9 (PulseVAD 2.1K, CPU): about 10 ms of inference for 6 s of audio and
 * about 150 ms for 120 s, plus roughly 100 ms of process start. The budget
 * keeps orders of magnitude of headroom for slow machines while staying
 * far below the transcription budget.
 */
export function vadDetectionTimeoutMs(durationSeconds: number): number {
  const scaled = Math.ceil(Math.max(0, durationSeconds) * 250)
  return Math.min(60_000, Math.max(15_000, scaled))
}

export interface VadDetectionRequest {
  cliPath: string
  modelPath: string
  family: string
  /** Catalog folder for `--model-spec-override`, as in TranscribeRequest. */
  modelSpecDir?: string
  backendArgs: string[]
  audio: Uint8Array
  signal?: AbortSignal
  timeoutMs?: number
  tempBase?: string
}

/**
 * Run one offline speech-detection pass (`--task vad`) through audiocpp_cli
 * with a temporary WAV and segments file, and return the detected speech
 * segments in samples. A recording with no detected speech produces no
 * segments file at all upstream; that case resolves to an empty list. All
 * files and the child process are cleaned up before this settles.
 */
export async function detectSpeechWithCli(request: VadDetectionRequest): Promise<SpeechSegment[]> {
  if (!isFile(request.cliPath)) throw new VoiceCliError('cli-missing')
  if (!isFile(request.modelPath)) throw new VoiceCliError('model-missing')
  if (request.signal?.aborted) throw new VoiceCliError('cancelled')
  const base = request.tempBase ?? defaultTempBase()
  mkdirSync(base, { recursive: true })
  const workDir = mkdtempSync(join(base, 'dsh-voice-vad-'))
  const wavPath = join(workDir, 'recording.wav')
  const segmentsPath = join(workDir, 'segments.json')
  const timeoutMs = request.timeoutMs ?? vadDetectionTimeoutMs(MAX_RECORDING_SECONDS)
  try {
    writeFileSync(wavPath, request.audio, { mode: 0o600 })
    const args = [
      '--task', 'vad',
      '--family', request.family,
      '--model', request.modelPath,
      ...(request.modelSpecDir !== undefined && request.modelSpecDir !== ''
        ? ['--model-spec-override', request.modelSpecDir]
        : []),
      ...request.backendArgs,
      '--audio', wavPath,
      '--segments-out', segmentsPath,
    ]

    let stdout = ''
    let stderr = ''
    const outcome = await new Promise<{ code: number | null; signal: NodeJS.Signals | null; timedOut: boolean; cancelled: boolean; spawnError?: NodeJS.ErrnoException }>((resolve) => {
      let settled = false
      let timedOut = false
      let cancelled = false
      let child: ReturnType<typeof spawn>
      const finish = (value: { code: number | null; signal: NodeJS.Signals | null; timedOut: boolean; cancelled: boolean; spawnError?: NodeJS.ErrnoException }): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        request.signal?.removeEventListener('abort', onAbort)
        resolve(value)
      }
      const kill = (): void => {
        try { child.kill() } catch { /* already exited */ }
      }
      const onAbort = (): void => {
        cancelled = true
        kill()
      }
      try {
        child = spawn(request.cliPath, args, {
          cwd: dirname(request.cliPath),
          env: process.env,
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        })
      } catch (error) {
        resolve({ code: null, signal: null, timedOut: false, cancelled: false, spawnError: error as NodeJS.ErrnoException })
        return
      }
      const timer = setTimeout(() => {
        timedOut = true
        kill()
      }, timeoutMs)
      timer.unref?.()
      if (request.signal !== undefined) {
        if (request.signal.aborted) onAbort()
        else request.signal.addEventListener('abort', onAbort, { once: true })
      }
      child.stdout?.on('data', (chunk: Buffer) => { stdout = truncate(stdout + chunk.toString('utf8')) })
      child.stderr?.on('data', (chunk: Buffer) => { stderr = truncate(stderr + chunk.toString('utf8')) })
      child.on('error', (error: NodeJS.ErrnoException) => {
        finish({ code: null, signal: null, timedOut, cancelled, spawnError: error })
      })
      child.on('close', (code, signal) => {
        finish({ code, signal, timedOut, cancelled })
      })
    })

    if (outcome.cancelled || request.signal?.aborted) throw new VoiceCliError('cancelled')
    if (outcome.spawnError !== undefined) {
      const code = outcome.spawnError.code === 'ENOENT' ? 'cli-missing' : 'cli-failed'
      throw new VoiceCliError(code, 'could not start the audio.cpp CLI', truncate(String(outcome.spawnError)))
    }
    if (outcome.timedOut) throw new VoiceCliError('timeout', 'speech detection timed out')
    if (outcome.code !== 0 || outcome.signal !== null) {
      throw new VoiceCliError('cli-failed', 'audio.cpp speech detection returned an error', truncate(`${stderr}\n${stdout}`))
    }
    try {
      return parseVadSegments(readFileSync(segmentsPath, 'utf8'))
    } catch {
      // Upstream writes no segments file when nothing was detected.
      return []
    }
  } finally {
    try {
      rmSync(workDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 })
    } catch {
      // A leftover temp directory is harmless; the OS cleans it eventually.
    }
  }
}

export interface SynthesizeRequest {
  cliPath: string
  modelPath: string
  family: string
  /** Catalog folder to pass as `--model-spec-override`, as in TranscribeRequest. */
  modelSpecDir?: string
  backendArgs: string[]
  /** Plain text to read aloud. Carried as one `--text` argv entry (no shell). */
  text: string
  /** Built-in voice id to pass as `--voice-id`, or empty to omit it (model default). */
  voiceId: string
  /** Language code to pass as `--language`, or empty to omit it (voice/model decides). */
  language: string
  signal?: AbortSignal
  timeoutMs?: number
  tempBase?: string
}

/**
 * Synthesis time budget for one read-aloud request: at least two minutes
 * (the one-shot path pays a full model load even for a sentence — measured
 * about 5.6 s cold on CPU for Kokoro Q8_0), then 25 ms per character of
 * text (slow CPU synthesis runs well under real time), capped at ten
 * minutes. Callers pass the actual text length.
 */
export function synthesisTimeoutMs(textLength: number): number {
  const scaled = Math.ceil(Math.max(0, textLength) * 25)
  return Math.min(600_000, Math.max(120_000, scaled))
}

/**
 * Run one read-aloud synthesis through audiocpp_cli (`--task tts`) with a
 * temporary output WAV, and return the WAV bytes. The verified upstream
 * shape (audio.cpp 0.9.x docs and spike): `--task tts --family <family>
 * --model <path> [--backend …] --text <text> --out <wav>`, with optional
 * `--voice-id`/`--language` only when the caller resolved a declared
 * voice/language for the selected model. All files and the child process
 * are cleaned up before this settles.
 */
export async function synthesizeWithCli(request: SynthesizeRequest): Promise<Uint8Array> {
  if (!isFile(request.cliPath)) throw new VoiceCliError('cli-missing')
  if (!isFile(request.modelPath)) throw new VoiceCliError('model-missing')
  if (request.signal?.aborted) throw new VoiceCliError('cancelled')
  const text = request.text
  if (text.trim() === '') throw new VoiceCliError('empty')
  if (text.length > MAX_TTS_TEXT_CHARS) throw new VoiceCliError('text-too-long')
  const base = request.tempBase ?? defaultTempBase()
  mkdirSync(base, { recursive: true })
  const workDir = mkdtempSync(join(base, 'dsh-voice-tts-'))
  const wavPath = join(workDir, 'speech.wav')
  const timeoutMs = request.timeoutMs ?? synthesisTimeoutMs(text.length)
  try {
    const args = [
      '--task', 'tts',
      '--family', request.family,
      '--model', request.modelPath,
      ...(request.modelSpecDir !== undefined && request.modelSpecDir !== ''
        ? ['--model-spec-override', request.modelSpecDir]
        : []),
      ...request.backendArgs,
      '--text', text,
      '--out', wavPath,
    ]
    if (request.voiceId !== '') args.push('--voice-id', request.voiceId)
    if (request.language !== '' && request.language !== 'auto') args.push('--language', request.language)

    let stdout = ''
    let stderr = ''
    const outcome = await new Promise<{ code: number | null; signal: NodeJS.Signals | null; timedOut: boolean; cancelled: boolean; spawnError?: NodeJS.ErrnoException }>((resolve) => {
      let settled = false
      let timedOut = false
      let cancelled = false
      let child: ReturnType<typeof spawn>
      const finish = (value: { code: number | null; signal: NodeJS.Signals | null; timedOut: boolean; cancelled: boolean; spawnError?: NodeJS.ErrnoException }): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        request.signal?.removeEventListener('abort', onAbort)
        resolve(value)
      }
      const kill = (): void => {
        try { child.kill() } catch { /* already exited */ }
      }
      const onAbort = (): void => {
        cancelled = true
        kill()
      }
      try {
        child = spawn(request.cliPath, args, {
          cwd: dirname(request.cliPath),
          env: process.env,
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        })
      } catch (error) {
        resolve({ code: null, signal: null, timedOut: false, cancelled: false, spawnError: error as NodeJS.ErrnoException })
        return
      }
      const timer = setTimeout(() => {
        timedOut = true
        kill()
      }, timeoutMs)
      timer.unref?.()
      if (request.signal !== undefined) {
        if (request.signal.aborted) onAbort()
        else request.signal.addEventListener('abort', onAbort, { once: true })
      }
      child.stdout?.on('data', (chunk: Buffer) => { stdout = truncate(stdout + chunk.toString('utf8')) })
      child.stderr?.on('data', (chunk: Buffer) => { stderr = truncate(stderr + chunk.toString('utf8')) })
      child.on('error', (error: NodeJS.ErrnoException) => {
        finish({ code: null, signal: null, timedOut, cancelled, spawnError: error })
      })
      child.on('close', (code, signal) => {
        finish({ code, signal, timedOut, cancelled })
      })
    })

    if (outcome.cancelled || request.signal?.aborted) throw new VoiceCliError('cancelled')
    if (outcome.spawnError !== undefined) {
      const code = outcome.spawnError.code === 'ENOENT' ? 'cli-missing' : 'cli-failed'
      throw new VoiceCliError(code, 'could not start the audio.cpp CLI', truncate(String(outcome.spawnError)))
    }
    if (outcome.timedOut) throw new VoiceCliError('timeout', 'speech synthesis timed out')
    if (outcome.code !== 0 || outcome.signal !== null) {
      throw new VoiceCliError('cli-failed', 'audio.cpp CLI returned an error', truncate(`${stderr}\n${stdout}`))
    }
    let audio: Buffer
    try {
      audio = readFileSync(wavPath)
    } catch (error) {
      throw new VoiceCliError('cli-failed', 'audio.cpp CLI produced no speech file', truncate(String(error)))
    }
    // A usable answer is a WAV container; anything else (an error page, a
    // truncated write) must not reach the browser as playable audio.
    const isWav = audio.length >= 12
      && audio.toString('ascii', 0, 4) === 'RIFF'
      && audio.toString('ascii', 8, 12) === 'WAVE'
    if (!isWav || audio.length === 0) {
      throw new VoiceCliError('cli-failed', 'audio.cpp CLI produced no usable speech audio')
    }
    if (audio.length > MAX_TTS_AUDIO_BYTES) {
      throw new VoiceCliError('cli-failed', 'audio.cpp CLI produced unexpectedly large speech audio', `speech.wav is ${audio.length} bytes`)
    }
    return new Uint8Array(audio)
  } finally {
    try {
      rmSync(workDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 })
    } catch {
      // A leftover temp directory is harmless; the OS cleans it eventually.
    }
  }
}

/** Exposed for callers that only need to know whether a probe found a usable executable. */
export function cliExists(path: string): boolean {
  return path !== '' && existsSync(path)
}
