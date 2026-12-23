/**
 * audio.cpp inference CLI adapter: capability probes and one-shot transcription.
 * Every process is spawned without a shell and receives argv entries as data.
 */
import { spawn } from 'node:child_process'
import { accessSync, constants as fsConstants, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { MAX_RECORDING_SECONDS } from '../protocol.ts'
import { VoiceCliError } from './errors.ts'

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

/** Exposed for callers that only need to know whether a probe found a usable executable. */
export function cliExists(path: string): boolean {
  return path !== '' && existsSync(path)
}
