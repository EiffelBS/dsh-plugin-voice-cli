/**
 * audio.cpp model catalog and installed-package discovery.
 *
 * The release ships model_specs/*.json describing every family and package.
 * A package is usable for dictation here when it is an ASR package with a
 * single GGUF file. Installed packages are detected from the actual GGUF file
 * at the location described by the spec's target_directory.
 */
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmdirSync, rmSync, statSync, statfsSync, type Stats } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { ModelView } from '../protocol.ts'
import { VoiceCliError } from './errors.ts'
import { defaultModelsRootForCli, installRootsForCli, installRootsForCliDir } from './install-layout.ts'

type RawSpec = {
  family?: unknown
  display_name?: unknown
  description?: unknown
  category?: unknown
  status?: unknown
  tasks?: unknown
  languages?: unknown
  packages?: unknown
  options?: unknown
}

type RawPackage = {
  id?: unknown
  display_name?: unknown
  format?: unknown
  precision?: unknown
  target_directory?: unknown
  files?: unknown
  strip_prefix?: unknown
  default?: unknown
  size_bytes?: unknown
  download_size_bytes?: unknown
  total_size_bytes?: unknown
  installed_size_bytes?: unknown
  size?: unknown
  download?: unknown
}

export interface SpecPackage {
  id: string
  displayName: string
  format: string
  precision: string
  targetDirectory: string
  packageFiles: string[]
  modelRelativePath: string
  isDefault: boolean
  /** Size announced by the catalog for this package, when the spec carries one. */
  sizeBytes: number | null
}

export interface SpecFamily {
  family: string
  displayName: string
  description: string
  status: string
  languages: string[]
  acceptsLanguage: boolean
  packages: SpecPackage[]
}

export interface InstalledModel extends ModelView {
  /** Absolute path to the single GGUF checkpoint. */
  path: string
  targetDirectory: string
  packageFiles: string[]
}

export interface Catalog {
  /** Directory the specs were read from, or undefined when none was found. */
  specsDir: string | undefined
  families: SpecFamily[]
  /** Installed, compatible ASR packages, sorted for display. */
  models: InstalledModel[]
  /** Default downloadable package per family when it is not installed yet. */
  downloads: ModelView[]
}

/** Family preference for automatic selection; small, fast multilingual models first. */
const FAMILY_PREFERENCE = [
  'parakeet_tdt',
  'qwen3_asr',
  'crisperwhisper',
  'cohere_asr2',
  'cohere_asr',
  'nemotron_asr',
  'voxtral_realtime',
  'granite5asr',
  'canary_asr',
  'sense_asr',
]

function familyRank(family: string): number {
  const index = FAMILY_PREFERENCE.indexOf(family)
  return index === -1 ? FAMILY_PREFERENCE.length : index
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim() !== '').map(item => item.trim())
}

function acceptsLanguageOption(options: unknown): boolean {
  if (typeof options !== 'object' || options === null) return false
  const request = (options as { request?: unknown }).request
  if (!Array.isArray(request)) return false
  return request.some(entry => typeof entry === 'object' && entry !== null
    && (entry as { name?: unknown }).name === 'language')
}

function isSafeRelativePath(value: string): boolean {
  if (value === '' || isAbsolute(value)) return false
  const normalized = value.replace(/\\/g, '/')
  if (/^[A-Za-z]:/.test(normalized) || normalized.startsWith('/')) return false
  return !normalized.split('/').some(segment => segment === '..')
}

function resolveUnder(root: string, ...parts: string[]): string | undefined {
  if (root === '') return undefined
  const base = resolve(root)
  const target = resolve(base, ...parts)
  const rel = relative(base, target)
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return undefined
  return target
}

function stripInstallPrefix(file: string, prefix: string): string {
  const normalized = file.replace(/\\/g, '/').replace(/^\.\//, '')
  const cleanPrefix = prefix.replace(/\\/g, '/').replace(/\/+$/, '')
  if (cleanPrefix !== '' && normalized.startsWith(cleanPrefix + '/')) return normalized.slice(cleanPrefix.length + 1)
  return normalized
}

function positiveByteCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : null
}

/**
 * Size a spec announces for one package, when it carries one at all.
 * Current audio.cpp specs rarely declare sizes, so this stays opportunistic:
 * only a plausible positive number counts, and anything else is reported as
 * unknown rather than guessed.
 */
function announcedSizeBytes(pkg: RawPackage): number | null {
  for (const value of [pkg.size_bytes, pkg.download_size_bytes, pkg.total_size_bytes, pkg.installed_size_bytes, pkg.size]) {
    const size = positiveByteCount(value)
    if (size !== null) return size
  }
  if (typeof pkg.download === 'object' && pkg.download !== null) {
    const download = pkg.download as Record<string, unknown>
    for (const value of [download.size_bytes, download.download_size_bytes, download.total_size_bytes, download.size]) {
      const size = positiveByteCount(value)
      if (size !== null) return size
    }
  }
  return null
}

function firstExistingDir(candidates: string[]): string | undefined {
  const seen = new Set<string>()
  for (const candidate of candidates) {
    const normalized = resolve(candidate)
    if (seen.has(normalized)) continue
    seen.add(normalized)
    try {
      if (statSync(normalized).isDirectory()) return normalized
    } catch {
      // Candidate is simply absent; try the next layout.
    }
  }
  return undefined
}

/**
 * Find the model_specs directory from the folder beside the program.
 * A portable release keeps it there; a Homebrew install keeps it in the
 * keg's `libexec` folder, reached through the `opt` link, the Cellar, or
 * the exec wrapper target (see install-layout.ts). A shared model store
 * sometimes keeps a sibling copy one level above the models folder.
 */
export function findSpecsDir(cliDir: string, modelsRoot: string): string | undefined {
  const candidates: string[] = []
  if (cliDir !== '') candidates.push(join(cliDir, 'model_specs'))
  if (cliDir !== '') {
    for (const root of installRootsForCliDir(cliDir)) candidates.push(join(root, 'model_specs'))
  }
  if (modelsRoot !== '') {
    candidates.push(join(dirname(resolve(modelsRoot)), 'model_specs'))
    candidates.push(join(resolve(modelsRoot), 'model_specs'))
  }
  return firstExistingDir(candidates)
}

/**
 * Find the model_specs directory for a configured program path, following
 * symlinks and Homebrew exec wrappers to the real installation folder
 * before falling back to the legacy beside-the-program and model-store
 * locations.
 */
export function findSpecsDirForCli(cliPath: string, modelsRoot: string): string | undefined {
  if (cliPath === '') return findSpecsDir('', modelsRoot)
  const resolvedCli = resolve(cliPath)
  const candidates: string[] = []
  for (const root of installRootsForCli(resolvedCli)) candidates.push(join(root, 'model_specs'))
  const legacy = findSpecsDir(dirname(resolvedCli), modelsRoot)
  return firstExistingDir(candidates) ?? legacy
}

/** Parse one family spec into compatible packages. Exported for unit tests. */
export function parseSpec(raw: unknown): SpecFamily | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const spec = raw as RawSpec
  const family = text(spec.family)
  if (family === '') return undefined
  const tasks = stringList(spec.tasks)
  if (!tasks.includes('asr') || text(spec.category) !== 'asr') return undefined
  const packages: SpecPackage[] = []
  if (!Array.isArray(spec.packages)) return undefined
  for (const item of spec.packages) {
    if (typeof item !== 'object' || item === null) continue
    const pkg = item as RawPackage
    const id = text(pkg.id)
    const targetDirectory = text(pkg.target_directory)
    if (id === '' || targetDirectory === '' || !isSafeRelativePath(targetDirectory)) continue
    if (!Array.isArray(pkg.files)) continue
    const stripped: string[] = []
    for (const file of pkg.files) {
      if (typeof file !== 'string') continue
      const rel = stripInstallPrefix(file, text(pkg.strip_prefix))
      if (rel !== '' && isSafeRelativePath(rel)) stripped.push(rel)
    }
    const ggufs = stripped.filter(file => file.toLowerCase().endsWith('.gguf'))
    if (ggufs.length !== 1) continue
    packages.push({
      id,
      displayName: text(pkg.display_name),
      format: text(pkg.format) || 'gguf',
      precision: text(pkg.precision),
      targetDirectory,
      packageFiles: stripped,
      modelRelativePath: ggufs[0]!,
      isDefault: pkg.default === true,
      sizeBytes: announcedSizeBytes(pkg),
    })
  }
  const languages = stringList(spec.languages).filter(lang => lang !== 'auto')
  return {
    family,
    displayName: text(spec.display_name) || family,
    description: text(spec.description),
    status: text(spec.status),
    languages,
    acceptsLanguage: acceptsLanguageOption(spec.options),
    packages,
  }
}

function labelFor(family: SpecFamily, pkg: SpecPackage): string {
  if (pkg.displayName !== '') return pkg.displayName
  const precision = pkg.precision === '' ? '' : ` ${pkg.precision.toUpperCase()}`
  return `${family.displayName}${precision}`
}

function installedSize(path: string): number | null {
  try {
    const stat = statSync(path)
    if (!stat.isFile() || stat.size <= 0) return null
    return stat.size
  } catch {
    return null
  }
}

/**
 * Bytes a package occupies in the models folder: the regular files the
 * spec declares for it that are actually present, measured with stat.
 * Falls back to the checkpoint alone when no declared file can be sized.
 */
function packageInstalledSize(modelsRoot: string, pkg: SpecPackage, checkpointSize: number): number {
  let total = 0
  for (const rel of pkg.packageFiles) {
    const path = resolveUnder(modelsRoot, pkg.targetDirectory, rel)
    if (path === undefined) continue
    try {
      const stat = statSync(path)
      if (stat.isFile()) total += stat.size
    } catch {
      // A missing companion file contributes nothing to the occupied size.
    }
  }
  return total > 0 ? total : checkpointSize
}

/** Read all specs in a directory, ignoring malformed entries. */
export function readSpecs(specsDir: string): SpecFamily[] {
  let entries: string[]
  try {
    entries = readdirSync(specsDir).filter(name => name.toLowerCase().endsWith('.json')).sort()
  } catch {
    return []
  }
  const families: SpecFamily[] = []
  for (const entry of entries) {
    try {
      const raw: unknown = JSON.parse(readFileSync(join(specsDir, entry), 'utf8'))
      const family = parseSpec(raw)
      if (family !== undefined) families.push(family)
    } catch {
      // A broken or unrelated spec never blocks the remaining catalog.
    }
  }
  return families
}

function toView(model: InstalledModel | (ModelView & { path?: undefined })): ModelView {
  return {
    id: model.id,
    family: model.family,
    familyName: model.familyName,
    label: model.label,
    precision: model.precision,
    sizeBytes: model.sizeBytes,
    languages: model.languages,
    acceptsLanguage: model.acceptsLanguage,
    status: model.status,
  }
}

/** Build installed models and downloadable packages for the current folders. */
export function readCatalog(cliPath: string, modelsRootSetting: string): Catalog {
  const cliDir = cliPath === '' ? '' : dirname(resolve(cliPath))
  const modelsRoot = modelsRootSetting !== ''
    ? resolve(modelsRootSetting)
    : (cliPath === '' ? '' : defaultModelsRootForCli(cliPath))
  const specsDir = findSpecsDirForCli(cliPath, modelsRoot)
  if (specsDir === undefined) {
    return { specsDir: undefined, families: [], models: [], downloads: [] }
  }
  const families = readSpecs(specsDir)
  const installed: InstalledModel[] = []
  const downloads: ModelView[] = []
  for (const family of families) {
    let familyInstalled = false
    const compatible: SpecPackage[] = []
    for (const pkg of family.packages) {
      const modelPath = modelsRoot === '' ? undefined : resolveUnder(modelsRoot, pkg.targetDirectory, pkg.modelRelativePath)
      const checkpointSize = modelPath === undefined ? null : installedSize(modelPath)
      const size = checkpointSize === null || modelPath === undefined
        ? null
        : packageInstalledSize(modelsRoot, pkg, checkpointSize)
      const view: ModelView = {
        id: pkg.id,
        family: family.family,
        familyName: family.displayName,
        label: labelFor(family, pkg),
        precision: pkg.precision,
        sizeBytes: size,
        languages: family.languages,
        acceptsLanguage: family.acceptsLanguage,
        status: family.status,
      }
      if (modelPath !== undefined && checkpointSize !== null && size !== null) {
        installed.push({ ...view, path: modelPath, targetDirectory: pkg.targetDirectory, packageFiles: pkg.packageFiles })
        familyInstalled = true
      } else {
        compatible.push(pkg)
      }
    }
    // Once a family has an installed checkpoint, do not advertise another
    // precision of the same family as a suggested download.
    if (!familyInstalled && compatible.length > 0) {
      const chosenDownload = compatible.find(pkg => pkg.isDefault) ?? compatible[0]!
      downloads.push({
        id: chosenDownload.id,
        family: family.family,
        familyName: family.displayName,
        label: labelFor(family, chosenDownload),
        precision: chosenDownload.precision,
        sizeBytes: chosenDownload.sizeBytes,
        languages: family.languages,
        acceptsLanguage: family.acceptsLanguage,
        status: family.status,
      })
    }
  }
  const compareInstalled = (a: ModelView, b: ModelView): number => {
    const byFamily = a.familyName.localeCompare(b.familyName) || a.family.localeCompare(b.family)
    if (byFamily !== 0) return byFamily
    const bySize = (a.sizeBytes ?? Number.MAX_SAFE_INTEGER) - (b.sizeBytes ?? Number.MAX_SAFE_INTEGER)
    return bySize !== 0 ? bySize : a.id.localeCompare(b.id)
  }
  installed.sort(compareInstalled)
  downloads.sort((a, b) => {
    const rank = familyRank(a.family) - familyRank(b.family)
    if (rank !== 0) return rank
    const frA = a.languages.includes('fr') ? 0 : 1
    const frB = b.languages.includes('fr') ? 0 : 1
    if (frA !== frB) return frA - frB
    return a.familyName.localeCompare(b.familyName) || a.id.localeCompare(b.id)
  })
  return {
    specsDir,
    families,
    models: installed,
    downloads: downloads.map(view => toView(view)),
  }
}

/** Pick a recommended installed model: preferred family first, then the smallest package. */
export function chooseAutomaticModel(models: readonly InstalledModel[]): InstalledModel | undefined {
  const sorted = [...models].sort((a, b) => {
    const rank = familyRank(a.family) - familyRank(b.family)
    if (rank !== 0) return rank
    const size = (a.sizeBytes ?? Number.MAX_SAFE_INTEGER) - (b.sizeBytes ?? Number.MAX_SAFE_INTEGER)
    return size !== 0 ? size : a.id.localeCompare(b.id)
  })
  return sorted[0]
}

/** Public helper used by the service to map protocol views back to files. */
export function viewOf(model: InstalledModel): ModelView {
  return toView(model)
}

/** True when the directory exists; kept here so callers do not re-import fs. */
export function directoryExists(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/** True when a file path exists; exported for small probes and tests. */
export function fileExists(path: string): boolean {
  return path !== '' && existsSync(path)
}

/** A package as the Host resolved it from the catalog, for removal. */
export interface InstalledPackageRef {
  id: string
  targetDirectory: string
  packageFiles: readonly string[]
}

function isStrictlyInside(base: string, target: string): boolean {
  const rel = relative(base, target)
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

/**
 * Free bytes on the volume holding `path`, measured with statfs. A folder
 * that does not exist yet is measured through its nearest existing ancestor
 * (the volume the folder will live on). Null when nothing can be measured.
 */
export function freeSpaceBytesForPath(path: string): number | null {
  if (path === '') return null
  let current = resolve(path)
  for (;;) {
    try {
      const stats = statfsSync(current, { bigint: true })
      const free = stats.bsize * stats.bfree
      if (free < 0n) return null
      return free > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(free)
    } catch {
      const parent = dirname(current)
      if (parent === current) return null
      current = parent
    }
  }
}

/**
 * Remove one installed package's files from the models folder and return
 * the bytes freed. Only the files the catalog declares for this package
 * (plus the manager's per-package marker) are deleted: sibling precisions
 * sharing the same folder keep their files, and folders are removed only
 * once nothing else remains in them.
 *
 * Confinement is strict and Host-side: the package is re-resolved under
 * the models folder, every target is validated before anything is
 * deleted, and symlink escapes are refused. No client-supplied path ever
 * reaches the filesystem through here.
 */
export function deleteInstalledPackageFiles(modelsRoot: string, pkg: InstalledPackageRef): number {
  if (modelsRoot === '' || !isSafeRelativePath(pkg.targetDirectory)) throw new VoiceCliError('forbidden', 'refusing to remove a package outside the models folder')
  const base = resolve(modelsRoot)
  const packageDir = resolveUnder(base, pkg.targetDirectory)
  if (packageDir === undefined || !isStrictlyInside(base, packageDir)) throw new VoiceCliError('forbidden', 'refusing to remove a package outside the models folder')
  let realBase: string
  let realPackageDir: string
  try {
    realBase = realpathSync(base)
  } catch {
    throw new VoiceCliError('model-missing', 'the models folder is missing')
  }
  try {
    realPackageDir = realpathSync(packageDir)
  } catch {
    throw new VoiceCliError('model-missing', 'the installed package folder is missing')
  }
  if (!isStrictlyInside(realBase, realPackageDir)) throw new VoiceCliError('forbidden', 'refusing to remove a package outside the models folder')

  const relatives = [...new Set(pkg.packageFiles)]
  if (/^[a-z0-9_]{1,128}$/.test(pkg.id)) relatives.push(`.audiocpp-package-${pkg.id}.json`)
  const targets: { absolute: string; size: number }[] = []
  for (const rel of relatives) {
    if (!isSafeRelativePath(rel)) throw new VoiceCliError('forbidden', 'refusing to remove a package outside the models folder')
    const absolute = resolveUnder(packageDir, rel)
    if (absolute === undefined || !isStrictlyInside(packageDir, absolute)) throw new VoiceCliError('forbidden', 'refusing to remove a package outside the models folder')
    let info: Stats
    try {
      info = lstatSync(absolute)
    } catch {
      continue
    }
    if (info.isDirectory() && !info.isSymbolicLink()) throw new VoiceCliError('forbidden', 'refusing to remove a package outside the models folder')
    let real: string
    try {
      real = realpathSync(absolute)
    } catch {
      continue
    }
    if (!isStrictlyInside(realBase, real)) throw new VoiceCliError('forbidden', 'refusing to remove a package outside the models folder')
    targets.push({ absolute, size: info.isFile() ? info.size : 0 })
  }

  let freed = 0
  for (const target of targets) {
    rmSync(target.absolute, { force: true })
    freed += target.size
  }
  // Drop folders left empty, deepest first, never the models folder itself.
  const dirs = new Set<string>()
  const collectUpToBase = (start: string): void => {
    let dir = start
    while (dir !== base && isStrictlyInside(base, dir)) {
      dirs.add(dir)
      dir = dirname(dir)
    }
  }
  for (const target of targets) collectUpToBase(dirname(target.absolute))
  collectUpToBase(packageDir)
  for (const candidate of [...dirs].sort((a, b) => b.length - a.length)) {
    try {
      rmdirSync(candidate)
    } catch {
      // The folder still holds another package's files; keep it.
    }
  }
  return freed
}
