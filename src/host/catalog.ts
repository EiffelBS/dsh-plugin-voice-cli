/**
 * audio.cpp model catalog and installed-package discovery.
 *
 * The release ships model_specs/*.json describing every family and package.
 * A package is usable for dictation here when it is an ASR package with a
 * single GGUF file. Installed packages are detected from the actual GGUF file
 * at the location described by the spec's target_directory.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { ModelView } from '../protocol.ts'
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
      const size = modelPath === undefined ? null : installedSize(modelPath)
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
      if (modelPath !== undefined && size !== null) {
        installed.push({ ...view, path: modelPath })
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
        sizeBytes: null,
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
