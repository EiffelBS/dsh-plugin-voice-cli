/**
 * Feature-detected model downloads through audio.cpp's own model manager.
 * The native `audiocpp_model_manager` executable is preferred when the
 * release ships it (beside the CLI, or in its `tools/` folder); otherwise the
 * Python `tools/model_manager_v2.py` is used exactly as before. The plugin
 * never reimplements package resolution or downloads weights itself.
 */
import { spawn } from 'node:child_process'
import { statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { DownloadView, ManagerView } from '../protocol.ts'
import { captureCommand } from './cli.ts'
import { installFileCandidates } from './install-layout.ts'

export interface PythonResolution {
  python: string
  version: string
}

/** Which audio.cpp model manager a download would run through. */
export type ManagerKind = 'native' | 'python'

/** A located model manager: the native executable, or the Python script. */
export interface ManagerResolution {
  kind: ManagerKind
  /** Native executable path, or Python manager script path. */
  path: string
}

/** On-disk file name of the native manager for a platform. */
export function nativeManagerFileName(platform: string = process.platform): string {
  return platform === 'win32' ? 'audiocpp_model_manager.exe' : 'audiocpp_model_manager'
}

/** Resolve a Python 3 executable, trying the configured path or common command names. */
export async function resolvePython(requested: string): Promise<PythonResolution | undefined> {
  const candidates = requested !== ''
    ? [requested]
    : (process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python'])
  for (const candidate of candidates) {
    const result = await captureCommand(candidate, ['--version'], { timeoutMs: 5000 })
    if (result.errorCode !== undefined || result.timedOut) continue
    if (result.code !== 0) continue
    const version = /Python\s+(\d+\.\d+(?:\.\d+)?)/i.exec(result.stdout + '\n' + result.stderr)?.[1]
    if (version === undefined || Number(version.split('.')[0]) < 3) continue
    return { python: candidate, version }
  }
  return undefined
}

/**
 * Absolute manager script path for the current settings. Without an
 * explicit setting, the first `tools/model_manager_v2.py` found under any
 * install root wins (portable folder, Homebrew `libexec`, or keg); when
 * none exists yet, the legacy beside-the-program path is returned so the
 * probe can report the manager as missing.
 */
export function resolveManagerScript(settingsManagerPath: string, cliPath: string): string {
  if (settingsManagerPath !== '') return resolve(settingsManagerPath)
  if (cliPath === '') return ''
  for (const candidate of installFileCandidates(cliPath, [['tools', 'model_manager_v2.py']])) {
    if (isFile(candidate)) return resolve(candidate)
  }
  return resolve(join(dirname(resolve(cliPath)), 'tools', 'model_manager_v2.py'))
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/**
 * Ordered native-manager candidates for one program path: beside the
 * program first, then in `tools/`, then in a `bin/` folder under any
 * install root (the Homebrew keg layout), following symlinks and exec
 * wrappers. Exported for tests; existence is not checked here.
 */
export function nativeManagerCandidates(cliPath: string, platform: string = process.platform): string[] {
  if (cliPath === '') return []
  const name = nativeManagerFileName(platform)
  return installFileCandidates(cliPath, [[name], ['tools', name], ['bin', name]], { platform: platform as NodeJS.Platform })
}

/**
 * Locate the native `audiocpp_model_manager` beside the CLI first, then in
 * the release's `tools/` folder, then under any other install root (for
 * example a Homebrew keg's `libexec/bin`). Returns undefined when no
 * candidate exists.
 */
export function resolveNativeManager(cliPath: string, platform: string = process.platform): string | undefined {
  for (const candidate of nativeManagerCandidates(cliPath, platform)) {
    if (isFile(candidate)) return resolve(candidate)
  }
  return undefined
}

/**
 * Pick the model manager for the current settings. An explicitly configured
 * manager path always wins (a `.py` path stays a Python script, anything else
 * is treated as the native executable). Without an explicit path, the native
 * manager beside the CLI is preferred and the Python script in `tools/` is
 * the fallback, returned even when missing so the probe can report why.
 */
export function resolveManager(
  settingsManagerPath: string,
  cliPath: string,
  platform: string = process.platform,
): ManagerResolution | undefined {
  if (settingsManagerPath !== '') {
    const path = resolve(settingsManagerPath)
    return path.toLowerCase().endsWith('.py')
      ? { kind: 'python', path }
      : { kind: 'native', path }
  }
  if (cliPath === '') return undefined
  const native = resolveNativeManager(cliPath, platform)
  if (native !== undefined) return { kind: 'native', path: native }
  return { kind: 'python', path: resolveManagerScript('', cliPath) }
}

/** Probe result: the public manager view plus the launch details for a download. */
export type ManagerProbeInfo = ManagerView & {
  kind?: ManagerKind
  python?: string
  scriptPath?: string
  nativePath?: string
  specsDir?: string
}

/**
 * Probe whether a model manager is usable for downloads. The native manager
 * needs no Python. For the Python manager, the script must exist and a
 * Python 3 interpreter must be found.
 */
export async function probeManager(
  requestedPython: string,
  resolution: ManagerResolution | undefined,
  specsDir: string | undefined,
): Promise<ManagerProbeInfo> {
  if (specsDir === undefined) return { state: 'unavailable', reason: 'no-catalog' }
  if (resolution === undefined) return { state: 'unavailable', reason: 'manager-missing' }
  if (resolution.kind === 'native') {
    if (!isFile(resolution.path)) return { state: 'unavailable', reason: 'manager-missing' }
    return { state: 'ready', kind: 'native', nativePath: resolution.path, specsDir }
  }
  if (resolution.path === '' || !isFile(resolution.path)) return { state: 'unavailable', reason: 'manager-missing' }
  const python = await resolvePython(requestedPython)
  if (python === undefined) return { state: 'unavailable', reason: 'python-missing' }
  return {
    state: 'ready',
    kind: 'python',
    pythonVersion: python.version,
    python: python.python,
    scriptPath: resolution.path,
    specsDir,
  }
}

export interface DownloadStartContext {
  kind: ManagerKind
  python?: string
  scriptPath?: string
  nativePath?: string
  specsDir: string
  modelsRoot: string
  cliDir: string
  packageId: string
  label?: string
}

/** The child process a download runs: command, arguments, and extra environment. */
export interface DownloadLaunch {
  command: string
  args: string[]
  env: Record<string, string>
}

/**
 * Build the manager invocation for one package. Both managers take the exact
 * package ID and `--models-root`. The Python manager additionally reads
 * `--specs-dir` and needs `--progress` for machine-readable output; the
 * native manager embeds its catalog, accepts `--repository-root` instead
 * (the folder holding `model_specs/`, which keeps it on the same catalog the
 * settings page lists), and always reports progress.
 */
export function buildDownloadLaunch(context: DownloadStartContext): DownloadLaunch {
  if (context.kind === 'native') {
    return {
      command: context.nativePath ?? '',
      args: [
        'install',
        context.packageId,
        '--models-root', context.modelsRoot,
        '--repository-root', dirname(resolve(context.specsDir)),
      ],
      env: {},
    }
  }
  return {
    command: context.python ?? '',
    args: [
      context.scriptPath ?? '',
      '--specs-dir', context.specsDir,
      'install',
      '--models-root', context.modelsRoot,
      '--progress',
      context.packageId,
    ],
    env: { PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' },
  }
}

/**
 * Latest `downloaded=… total=…` pair in a text fragment. The Python manager
 * (with `--progress`) prefixes it with `AUDIOCPP_PROGRESS`; the native
 * manager prints the plain pair on stderr. Both are accepted.
 */
export function findProgress(text: string): { downloaded: number; total: number } | undefined {
  let last: { downloaded: number; total: number } | undefined
  const pattern = /\bdownloaded=(\d+)\s+total=(\d+)/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text)) !== null) {
    const downloaded = Number(match[1])
    const total = Number(match[2])
    if (Number.isFinite(downloaded) && Number.isFinite(total)) last = { downloaded, total }
  }
  return last
}

export type DownloadStartResult =
  | { ok: true }
  | { ok: false; error: 'busy' | 'spawn-failed' }

const PROGRESS_TAIL = 8192
const OUTPUT_TAIL = 8192

/** Owns at most one model-manager child process at a time. */
export class DownloadManager {
  private active: {
    child: ReturnType<typeof spawn>
    packageId: string
    label?: string
    cancelled: boolean
    timedOut: boolean
  } | undefined
  private last: DownloadView = { state: 'idle' }
  private lastOutput = ''

  constructor(
    private readonly options: { timeoutMs?: number; onSettled?: (outcome: DownloadView, output: string) => void } = {},
  ) {}

  status(): DownloadView {
    return { ...this.last }
  }

  /** Diagnostic tail from the last process, kept for Host logs. */
  diagnostics(): string {
    return this.lastOutput
  }

  isRunning(): boolean {
    return this.active !== undefined
  }

  start(context: DownloadStartContext): DownloadStartResult {
    if (this.active !== undefined) return { ok: false, error: 'busy' }
    const timeoutMs = this.options.timeoutMs ?? 30 * 60 * 1000
    const launch = buildDownloadLaunch(context)
    let child: ReturnType<typeof spawn>
    try {
      child = spawn(launch.command, launch.args, {
        cwd: context.cliDir !== '' ? context.cliDir : dirname(launch.command),
        env: { ...process.env, ...launch.env },
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      this.last = { state: 'failed', packageId: context.packageId, label: context.label, error: 'spawn-failed' }
      this.lastOutput = String(error)
      this.options.onSettled?.(this.status(), this.lastOutput)
      return { ok: false, error: 'spawn-failed' }
    }
    const active = { child, packageId: context.packageId, label: context.label, cancelled: false, timedOut: false }
    this.active = active
    this.last = { state: 'running', packageId: context.packageId, label: context.label, downloadedBytes: 0, totalBytes: 0 }
    let progressTail = ''
    let output = ''
    let spawnError = false
    const consume = (chunk: Buffer): void => {
      const text = chunk.toString('utf8')
      output = (output + text).slice(-OUTPUT_TAIL)
      progressTail = (progressTail + text).slice(-PROGRESS_TAIL)
      const progress = findProgress(progressTail)
      if (progress === undefined) return
      const { downloaded, total } = progress
      if (this.active !== active) return
      this.last = {
        ...this.last,
        downloadedBytes: downloaded,
        totalBytes: total,
        percent: total > 0 ? Math.max(0, Math.min(100, Math.floor((downloaded / total) * 100))) : undefined,
      }
    }
    child.stdout?.on('data', consume)
    child.stderr?.on('data', consume)
    const timer = setTimeout(() => {
      active.timedOut = true
      try { child.kill() } catch { /* already exited */ }
    }, timeoutMs)
    timer.unref?.()
    const settle = (code: number | null, signal: NodeJS.Signals | null): void => {
      if (this.active !== active) return
      clearTimeout(timer)
      this.active = undefined
      this.lastOutput = output
      let outcome: DownloadView
      if (active.cancelled) outcome = { state: 'cancelled', packageId: active.packageId, label: active.label }
      else if (active.timedOut) outcome = { state: 'failed', packageId: active.packageId, label: active.label, error: 'timeout' }
      else if (spawnError || code !== 0 || signal !== null) {
        outcome = {
          state: 'failed',
          packageId: active.packageId,
          label: active.label,
          error: spawnError ? 'spawn-failed' : 'download-failed',
        }
      } else {
        outcome = { state: 'done', packageId: active.packageId, label: active.label, percent: 100 }
      }
      this.last = outcome
      this.options.onSettled?.(this.status(), this.lastOutput)
    }
    child.on('error', () => {
      spawnError = true
      try { child.kill() } catch { /* not started */ }
      settle(null, null)
    })
    child.on('close', (code, signal) => { settle(code, signal) })
    return { ok: true }
  }

  /** Request cancellation of the active download. Returns false when idle. */
  cancel(): boolean {
    const active = this.active
    if (active === undefined) return false
    active.cancelled = true
    try { active.child.kill() } catch { /* already exited */ }
    return true
  }

  /** Stop any running child when the plugin unloads. */
  dispose(): void {
    this.cancel()
    this.last = { state: 'idle' }
  }
}
