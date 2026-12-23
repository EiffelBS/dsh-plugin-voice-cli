/**
 * Automatic discovery of the audio.cpp CLI on the Host machine.
 *
 * The search order is fixed and documented: first the Host process PATH,
 * then the common POSIX install folders. On Windows the portable releases
 * can be unpacked anywhere, so there is no folder that can be enumerated
 * without guessing; Windows detection therefore relies on PATH alone.
 * Every existing candidate must still pass the same `--version` check used
 * by the regular CLI probe before it is offered, and no candidate is ever
 * run through a shell.
 */
import { accessSync, constants as fsConstants, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { posix, win32 } from 'node:path'
import { captureCommand, parseVersionOutput } from './cli.ts'

/** One verified audio.cpp program and the version it reported. */
export interface DetectedCli {
  path: string
  version: string
}

export interface CliDetectionOptions {
  /** Platform to enumerate for; defaults to the Host platform. */
  platform?: NodeJS.Platform
  /** Environment to read PATH from; defaults to the Host process env. */
  env?: NodeJS.ProcessEnv
  /** Home folder for the ~/.local/bin candidate; defaults to the Host home. */
  homeDir?: string
  /** Test seam: whether a candidate file exists and can be executed. */
  isExecutableFile?: (path: string) => boolean
  /** Test seam: the `--version` check for one candidate file. */
  probeVersion?: (path: string) => Promise<string | undefined>
}

const VERSION_TIMEOUT_MS = 8000

function pathApi(platform: NodeJS.Platform): typeof posix | typeof win32 {
  return platform === 'win32' ? win32 : posix
}

/** Executable file name for the audio.cpp CLI on one platform. */
export function cliExecutableName(platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32' ? 'audiocpp_cli.exe' : 'audiocpp_cli'
}

/** Common POSIX folders checked after PATH, in order. */
export function commonCliDirs(homeDir: string): string[] {
  return [
    '/opt/homebrew/bin',
    '/usr/local/bin',
    '/home/linuxbrew/.linuxbrew/bin',
    posix.join(homeDir, '.local', 'bin'),
  ]
}

function stripQuotes(value: string): string {
  const trimmed = value.trim()
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).trim()
  }
  return trimmed
}

/**
 * Ordered, de-duplicated absolute candidate paths for the CLI.
 *
 * PATH entries are taken from the given environment (the Host process PATH
 * in production, which on Windows can differ from a terminal's PATH). Empty
 * and relative entries are skipped: an empty entry would mean the current
 * folder, and running a program found there by surprise is never safe.
 */
export function candidateCliPaths(options: CliDetectionOptions = {}): string[] {
  const platform = options.platform ?? process.platform
  const api = pathApi(platform)
  const env = options.env ?? process.env
  const exeName = cliExecutableName(platform)
  const pathValue = platform === 'win32' ? (env.PATH ?? env.Path ?? '') : (env.PATH ?? '')
  const separator = platform === 'win32' ? ';' : ':'
  const dirs: string[] = []
  for (const rawEntry of pathValue.split(separator)) {
    const entry = stripQuotes(rawEntry)
    if (entry === '' || !api.isAbsolute(entry)) continue
    dirs.push(entry)
  }
  if (platform !== 'win32') {
    dirs.push(...commonCliDirs(options.homeDir ?? homedir()))
  }
  const candidates: string[] = []
  const seen = new Set<string>()
  for (const dir of dirs) {
    const candidate = api.resolve(api.join(dir, exeName))
    const key = platform === 'win32' ? candidate.toLowerCase() : candidate
    if (seen.has(key)) continue
    seen.add(key)
    candidates.push(candidate)
  }
  return candidates
}

/** Whether a path is an existing file that this platform can execute directly. */
export function isExecutableFile(path: string, platform: NodeJS.Platform = process.platform): boolean {
  try {
    if (!statSync(path).isFile()) return false
  } catch {
    return false
  }
  if (platform === 'win32') return true
  try {
    accessSync(path, fsConstants.X_OK)
    return true
  } catch {
    return false
  }
}

/**
 * The verification half of the regular CLI probe: run `--version` without a
 * shell and accept the candidate only when it exits cleanly and reports an
 * audio.cpp version. Returns the reported version, or undefined.
 */
export async function probeCliVersion(path: string): Promise<string | undefined> {
  const result = await captureCommand(path, ['--version'], { timeoutMs: VERSION_TIMEOUT_MS })
  if (result.timedOut || result.errorCode !== undefined || result.code !== 0) return undefined
  return parseVersionOutput(result.stdout + '\n' + result.stderr).version
}

/**
 * Find the first candidate, in documented order, that passes `--version`.
 * Returns undefined when no candidate is verified; never guesses.
 */
export async function detectCli(options: CliDetectionOptions = {}): Promise<DetectedCli | undefined> {
  const platform = options.platform ?? process.platform
  const executable = options.isExecutableFile ?? ((path: string) => isExecutableFile(path, platform))
  const probe = options.probeVersion ?? probeCliVersion
  for (const candidate of candidateCliPaths(options)) {
    if (!executable(candidate)) continue
    const version = await probe(candidate)
    if (version !== undefined && version !== '') return { path: candidate, version }
  }
  return undefined
}
