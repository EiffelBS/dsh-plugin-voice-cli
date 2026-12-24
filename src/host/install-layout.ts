/**
 * Where an audio.cpp installation keeps its program, model catalog, and
 * model manager, across three layouts:
 *
 * - Portable release archive: everything sits in one folder beside
 *   `audiocpp_cli` (`model_specs/`, `tools/`, `models/`).
 * - A direct Homebrew keg path, for example
 *   `<prefix>/Cellar/audio-cpp/0.9.9/libexec/bin/audiocpp_cli`, with
 *   `model_specs/` and `tools/` in the `libexec` folder.
 * - The Homebrew command in `<prefix>/bin/audiocpp_cli`. That entry is a
 *   small exec wrapper script (and `<prefix>/opt/audio-cpp` is a symlink to
 *   the current keg), so the real program folder is only found by following
 *   the wrapper target, the symlink, or the `opt` link — never by assuming
 *   `model_specs` sits beside the wrapper.
 *
 * Every filesystem probe here is best-effort: a missing file simply removes
 * that seed, and callers fall back to the portable layout beside the
 * configured program path exactly as before.
 */
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { posix, win32 } from 'node:path'

export interface InstallLayoutOptions {
  /** Platform whose path rules apply; defaults to the Host platform. */
  platform?: NodeJS.Platform
  /** Test seam: whether a brew prefix has an `opt/audio-cpp` or Cellar marker. */
  hasBrewMarker?: (prefix: string) => boolean
  /** Test seam: versions present in `<prefix>/Cellar/audio-cpp`, newest first. */
  cellarVersions?: (prefix: string) => string[]
}

/** Brew prefixes whose `bin/audiocpp_cli` is a keg wrapper when a marker exists. */
const KNOWN_BREW_PREFIXES = ['/opt/homebrew', '/usr/local', '/home/linuxbrew/.linuxbrew']

const MAX_WRAPPER_BYTES = 64 * 1024

type PathApi = typeof posix | typeof win32

function pathApiFor(platform: NodeJS.Platform): PathApi {
  return platform === 'win32' ? win32 : posix
}

function normalizeAbsolute(api: PathApi, value: string): string {
  return api.isAbsolute(value) ? api.normalize(value) : api.resolve(value)
}

function dedupe(values: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of values) {
    if (value === '' || seen.has(value)) continue
    seen.add(value)
    result.push(value)
  }
  return result
}

function compareVersionsDescending(left: string, right: string): number {
  const parse = (version: string): number[] => version.split(/[^0-9]+/).filter(part => part !== '').map(part => Number(part))
  const a = parse(left)
  const b = parse(right)
  const length = Math.max(a.length, b.length)
  for (let index = 0; index < length; index += 1) {
    const difference = (b[index] ?? 0) - (a[index] ?? 0)
    if (difference !== 0) return difference
  }
  return right.localeCompare(left)
}

/**
 * Parse a Homebrew exec wrapper script (`exec "<target>" "$@"`) and return
 * the absolute program it launches, or undefined when the text is not such a
 * wrapper. Only quoted paths naming an audio.cpp program are accepted, so a
 * real ELF/Mach-O binary (which contains NUL bytes) can never match.
 * @param content - candidate wrapper script text.
 * @returns the wrapped program path, or undefined.
 */
export function unwrapExecWrapper(content: string): string | undefined {
  if (content === '' || content.length > MAX_WRAPPER_BYTES || content.includes('\0')) return undefined
  const patterns = [
    /(?:^|[\s;])exec\s+(?:"([^"]+)"|'([^']+)'|([^\s;"']+))/gm,
    /["']((?:\/|[A-Za-z]:[\\/])[^"']+)["']/g,
  ]
  for (const pattern of patterns) {
    let match: RegExpExecArray | null
    while ((match = pattern.exec(content)) !== null) {
      const candidate = (match[1] ?? match[2] ?? match[3] ?? '').trim()
      if (candidate === '' || !(candidate.startsWith('/') || /^[A-Za-z]:[\\/]/.test(candidate))) continue
      const name = candidate.slice(Math.max(candidate.lastIndexOf('/'), candidate.lastIndexOf('\\')) + 1)
      if (/^audiocpp_(?:cli|model_manager)(?:\.exe)?$/.test(name)) return candidate
    }
  }
  return undefined
}

function wrapperTargetOf(path: string): string | undefined {
  try {
    const info = statSync(path)
    if (!info.isFile() || info.size > MAX_WRAPPER_BYTES) return undefined
    return unwrapExecWrapper(readFileSync(path, 'utf8'))
  } catch {
    return undefined
  }
}

function realpathOf(path: string): string | undefined {
  try {
    return realpathSync(path)
  } catch {
    return undefined
  }
}

/**
 * Canonical form of a root that passes through a Homebrew `opt/audio-cpp`
 * symlink: resolve the link itself to the Cellar keg it points at, so the
 * opt spelling and the Cellar spelling collapse to one candidate (and the
 * Cellar path, which survives `brew upgrade` reasoning, is what callers
 * report). Roots without an opt segment, and unresolved links, pass through.
 */
function canonicalOptRoot(root: string, api: PathApi, useFs: boolean): string {
  if (!useFs) return root
  const segments = root.split(api.sep)
  const index = segments.findIndex((segment, position) => segment === 'opt' && segments[position + 1] === 'audio-cpp')
  if (index < 0) return root
  // The symlink may sit at the opt link itself (real Homebrew) or one level
  // below it (an `opt/audio-cpp/libexec` link): resolving the root itself
  // covers both spellings whenever the target is a Cellar keg.
  const resolvedRoot = realpathOf(root)
  if (resolvedRoot !== undefined && resolvedRoot.split(api.sep).includes('Cellar')) return resolvedRoot
  const link = segments.slice(0, index + 2).join(api.sep) || api.sep
  const real = realpathOf(link)
  if (real === undefined) return root
  const suffix = segments.slice(index + 2)
  return suffix.length > 0 ? api.join(real, ...suffix) : real
}

/**
 * Seed file paths for one configured program: as written, realpath, wrapper
 * target. Filesystem seeds are skipped when a caller asks about another
 * platform's paths, so pure path derivation stays deterministic in tests.
 */
function seedPathsFor(cliPath: string, api: PathApi, useFs: boolean): string[] {
  if (cliPath === '' || !api.isAbsolute(cliPath)) return []
  const seeds: string[] = []
  const asWritten = normalizeAbsolute(api, cliPath)
  seeds.push(asWritten)
  if (!useFs) return seeds
  const real = realpathOf(asWritten)
  if (real !== undefined) seeds.push(normalizeAbsolute(api, real))
  for (const seed of [...seeds]) {
    const target = wrapperTargetOf(seed)
    if (target !== undefined) seeds.push(normalizeAbsolute(api, target))
  }
  return dedupe(seeds)
}

/** Parent folders that may be the release root for one program file path. */
function rootsFromFilePath(filePath: string, api: PathApi): string[] {
  const dir = api.dirname(filePath)
  const roots = [dir]
  const dirName = api.basename(dir)
  if (dirName === 'bin' || dirName === 'libexec') {
    const parent = api.dirname(dir)
    if (parent !== dir) {
      roots.push(parent)
      if (api.basename(parent) === 'libexec') {
        const keg = api.dirname(parent)
        if (keg !== parent) roots.push(keg)
      }
    }
  }
  return roots
}

interface BrewPrefix {
  prefix: string
  /** True when the path itself proves Homebrew (a Cellar or opt segment). */
  certain: boolean
}

function brewPrefixFromPath(filePath: string, api: PathApi): BrewPrefix | undefined {
  const segments = filePath.split(api.sep)
  const joinSegments = (count: number): string => {
    const joined = segments.slice(0, count).join(api.sep)
    return joined === '' && filePath.startsWith(api.sep) ? api.sep : joined
  }
  // Scan every position: `/opt/homebrew/opt/audio-cpp/...` also contains an
  // unrelated leading `opt` (the Apple-silicon brew prefix itself).
  for (let index = 1; index < segments.length - 1; index += 1) {
    if (segments[index] === 'Cellar' && segments[index + 1] === 'audio-cpp') {
      return { prefix: joinSegments(index), certain: true }
    }
  }
  for (let index = 1; index < segments.length - 1; index += 1) {
    if (segments[index] === 'opt' && segments[index + 1] === 'audio-cpp') {
      return { prefix: joinSegments(index), certain: true }
    }
  }
  const dir = api.dirname(filePath)
  if (api.basename(dir) === 'bin') {
    const prefix = api.dirname(dir)
    if (KNOWN_BREW_PREFIXES.includes(prefix)) return { prefix, certain: false }
  }
  return undefined
}

function defaultHasBrewMarker(prefix: string, api: PathApi): boolean {
  try {
    return existsSync(api.join(prefix, 'opt', 'audio-cpp')) || existsSync(api.join(prefix, 'Cellar', 'audio-cpp'))
  } catch {
    return false
  }
}

function defaultCellarVersions(prefix: string, api: PathApi): string[] {
  try {
    const entries = readdirSync(api.join(prefix, 'Cellar', 'audio-cpp'), { withFileTypes: true })
    return entries
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort(compareVersionsDescending)
  } catch {
    return []
  }
}

/**
 * The brew prefix an installation belongs to, when it is provably Homebrew:
 * a Cellar/opt path segment always counts; a plain `<prefix>/bin` program
 * counts only when the matching opt or Cellar marker exists on disk.
 * @param cliPath - configured program path, any layout.
 * @param options - platform and test seams.
 * @returns the brew prefix, or undefined for portable installs.
 */
export function brewPrefixForCliPath(cliPath: string, options: InstallLayoutOptions = {}): string | undefined {
  const platform = options.platform ?? process.platform
  const api = pathApiFor(platform)
  const hasMarker = options.hasBrewMarker ?? ((prefix: string) => defaultHasBrewMarker(prefix, api))
  for (const seed of seedPathsFor(cliPath, api, platform === process.platform)) {
    const found = brewPrefixFromPath(seed, api)
    if (found === undefined) continue
    if (found.certain || hasMarker(found.prefix)) return found.prefix
  }
  return undefined
}

/**
 * Ordered folders that may hold `model_specs/`, `tools/`, or a `bin/` folder
 * for this program: its own folder first (portable layout), then the keg and
 * `libexec` parents, then the stable `opt` link and installed Cellar kegs.
 * @param cliPath - configured program path, any layout.
 * @param options - platform and test seams.
 * @returns de-duplicated candidate release roots, best first.
 */
export function installRootsForCli(cliPath: string, options: InstallLayoutOptions = {}): string[] {
  const platform = options.platform ?? process.platform
  const api = pathApiFor(platform)
  const seeds = seedPathsFor(cliPath, api, platform === process.platform)
  const roots: string[] = []
  const prefixes: string[] = []
  for (const seed of seeds) {
    roots.push(...rootsFromFilePath(seed, api))
    const found = brewPrefixFromPath(seed, api)
    if (found !== undefined && !prefixes.includes(found.prefix)) prefixes.push(found.prefix)
  }
  const cellarVersions = options.cellarVersions ?? ((prefix: string) => defaultCellarVersions(prefix, api))
  for (const prefix of prefixes) {
    roots.push(api.join(prefix, 'opt', 'audio-cpp', 'libexec'))
    roots.push(api.join(prefix, 'opt', 'audio-cpp'))
    for (const version of cellarVersions(prefix)) {
      roots.push(api.join(prefix, 'Cellar', 'audio-cpp', version, 'libexec'))
      roots.push(api.join(prefix, 'Cellar', 'audio-cpp', version))
    }
  }
  const useFs = platform === process.platform
  return dedupe(roots.map(root => normalizeAbsolute(api, canonicalOptRoot(normalizeAbsolute(api, root), api, useFs))))
}

/**
 * Candidate roots derived from a program *folder* (for callers that only
 * know the folder beside the program, such as the legacy catalog lookup).
 * @param cliDir - folder that directly contains the program.
 * @param options - platform and test seams.
 * @returns the same candidates {@link installRootsForCli} would return.
 */
export function installRootsForCliDir(cliDir: string, options: InstallLayoutOptions = {}): string[] {
  if (cliDir === '') return []
  const platform = options.platform ?? process.platform
  const api = pathApiFor(platform)
  const synthetic = api.join(normalizeAbsolute(api, cliDir), platform === 'win32' ? 'audiocpp_cli.exe' : 'audiocpp_cli')
  return installRootsForCli(synthetic, options)
}

/**
 * Plain candidate paths for files under every install root, in root order.
 * Callers filter by existence, so extra candidates are harmless misses.
 * @param cliPath - configured program path, any layout.
 * @param relativePaths - one relative path (segments) per candidate shape.
 * @param options - platform and test seams.
 * @returns de-duplicated absolute candidate paths, best first.
 */
export function installFileCandidates(
  cliPath: string,
  relativePaths: readonly (readonly string[])[],
  options: InstallLayoutOptions = {},
): string[] {
  const platform = options.platform ?? process.platform
  const api = pathApiFor(platform)
  const candidates: string[] = []
  for (const root of installRootsForCli(cliPath, options)) {
    for (const relative of relativePaths) {
      candidates.push(api.join(root, ...relative))
    }
  }
  return dedupe(candidates)
}

/**
 * Folder the plugin should use for models when none is configured. Portable
 * installs keep `models` beside the program. Homebrew installs use
 * `<prefix>/var/audio-cpp/models`, the folder the formula points the tools
 * at, so models survive `brew upgrade` instead of living in a versioned keg
 * or beside the `bin` wrapper.
 * @param cliPath - configured program path, any layout.
 * @param options - platform and test seams.
 * @returns the default models folder, or an empty string without a program.
 */
export function defaultModelsRootForCli(cliPath: string, options: InstallLayoutOptions = {}): string {
  if (cliPath === '') return ''
  const platform = options.platform ?? process.platform
  const api = pathApiFor(platform)
  const prefix = brewPrefixForCliPath(cliPath, options)
  if (prefix !== undefined) return api.join(prefix, 'var', 'audio-cpp', 'models')
  return api.join(api.dirname(normalizeAbsolute(api, cliPath)), 'models')
}
