/**
 * Feature-detected model downloads through audio.cpp's own Python manager.
 * The plugin never reimplements package resolution or downloads weights itself.
 */
import { spawn } from 'node:child_process'
import { statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { DownloadView, ManagerView } from '../protocol.ts'
import { captureCommand } from './cli.ts'

export interface PythonResolution {
  python: string
  version: string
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

/** Absolute manager script path for the current settings. */
export function resolveManagerScript(settingsManagerPath: string, cliPath: string): string {
  if (settingsManagerPath !== '') return resolve(settingsManagerPath)
  if (cliPath === '') return ''
  return resolve(join(dirname(resolve(cliPath)), 'tools', 'model_manager_v2.py'))
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** Probe whether Python and audio.cpp's model manager are usable for downloads. */
export async function probeManager(
  requestedPython: string,
  managerScript: string,
  specsDir: string | undefined,
): Promise<ManagerView & { python?: string; scriptPath?: string; specsDir?: string }> {
  if (specsDir === undefined) return { state: 'unavailable', reason: 'no-catalog' }
  if (managerScript === '' || !isFile(managerScript)) return { state: 'unavailable', reason: 'script-missing' }
  const python = await resolvePython(requestedPython)
  if (python === undefined) return { state: 'unavailable', reason: 'python-missing' }
  return {
    state: 'ready',
    pythonVersion: python.version,
    python: python.python,
    scriptPath: managerScript,
    specsDir,
  }
}

export interface DownloadStartContext {
  python: string
  scriptPath: string
  specsDir: string
  modelsRoot: string
  cliDir: string
  packageId: string
  label?: string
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
    const args = [
      context.scriptPath,
      '--specs-dir', context.specsDir,
      'install',
      '--models-root', context.modelsRoot,
      '--progress',
      context.packageId,
    ]
    let child: ReturnType<typeof spawn>
    try {
      child = spawn(context.python, args, {
        cwd: context.cliDir !== '' ? context.cliDir : dirname(context.scriptPath),
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' },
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
      let match: RegExpExecArray | null
      const pattern = /AUDIOCPP_PROGRESS downloaded=(\d+)\s+total=(\d+)/g
      let lastMatch: RegExpExecArray | null = null
      while ((match = pattern.exec(progressTail)) !== null) lastMatch = match
      if (lastMatch === null) return
      const downloaded = Number(lastMatch[1])
      const total = Number(lastMatch[2])
      if (!Number.isFinite(downloaded) || !Number.isFinite(total)) return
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
