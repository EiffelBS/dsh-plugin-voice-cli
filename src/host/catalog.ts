/**
 * audio.cpp model catalog and installed-package discovery.
 *
 * The release ships model_specs/*.json describing every family and package.
 * A package is usable for dictation here when its family is an ASR family
 * (category `asr` with an `asr` task), the package declares the GGUF format,
 * and its whole declared file set is installable by the audio.cpp model
 * manager. Single-GGUF packages are admitted as before; a package carrying
 * several GGUF files is admitted only for a mono-task ASR family whose spec
 * `sources` declare how the runtime combines the files — every required
 * file/tensor other than the standalone GGUF itself must be one of the
 * declared package files, never a guessed naming convention. A package is
 * detected as installed when every declared file is present, non-empty, at
 * the location described by the spec's target_directory.
 *
 * Speech-detection (VAD) families — specs whose tasks include `vad` — are
 * parsed by the same package rules and tracked apart from ASR models
 * (Catalog.vadModels/vadDownloads): they trim silence around dictations and
 * are never offered as speech-recognition models.
 *
 * Reading-voice (TTS) families are admitted only when the spec is a
 * mono-task `tts` family whose packages are single-GGUF and installable by
 * the same rules, and whose request options never require a reference
 * voice: a reading voice must work from the text alone, so cloning and
 * multi-task families (where `tts` may mean "clone this reference") stay
 * unlisted. Their built-in voices are read from the spec's `voice_id`
 * request option (or its `ui.builtin_voices`) and tracked apart from ASR
 * models (Catalog.ttsModels/ttsDownloads).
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
  sources?: unknown
  options?: unknown
  ui?: unknown
  capabilities?: unknown
  package_defaults?: unknown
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
  /** Entry GGUF relative to targetDirectory: the file handed to the CLI as --model. */
  modelRelativePath: string
  /**
   * The spec's GGUF source names the package files explicitly (no `$gguf`
   * standalone root): the entry GGUF comes from upstream without an embedded
   * model spec, so the runtime only loads it when the catalog folder is
   * passed with `--model-spec-override`.
   */
  entryDeclaredBySpec: boolean
  isDefault: boolean
  /** Size announced by the catalog for this package, when the spec carries one. */
  sizeBytes: number | null
  /**
   * Effective download kind from the spec (`packages[].download.kind`, else
   * `package_defaults.download.kind`), or '' when the spec declares none.
   * Only snapshot kinds are installable by the model managers today.
   */
  downloadKind: string
  /** Whether a manager can actually install this package by download. */
  downloadable: boolean
}

export interface SpecFamily {
  family: string
  displayName: string
  description: string
  status: string
  languages: string[]
  acceptsLanguage: boolean
  packages: SpecPackage[]
  /**
   * Built-in voices declared by the spec (`voice_id` request option enum,
   * falling back to `ui.builtin_voices`). Empty when the family declares
   * none — including every ASR/VAD family and single-voice TTS families
   * whose voice is baked into the weights.
   */
  voices: string[]
  /** The spec's declared default voice, or empty when it declares none. */
  defaultVoice: string
}

export interface InstalledModel extends ModelView {
  /** Absolute path to the package's entry GGUF checkpoint. */
  path: string
  targetDirectory: string
  packageFiles: string[]
  /** See SpecPackage.entryDeclaredBySpec. */
  entryDeclaredBySpec: boolean
}

export interface Catalog {
  /** Directory the specs were read from, or undefined when none was found. */
  specsDir: string | undefined
  families: SpecFamily[]
  /** Installed, compatible ASR packages, sorted for display. */
  models: InstalledModel[]
  /** Default downloadable package per family when it is not installed yet. */
  downloads: ModelView[]
  /** Installed speech-detection (VAD) packages, in trim-preference order. */
  vadModels: InstalledModel[]
  /** Default downloadable VAD package per VAD family, in trim-preference order. */
  vadDownloads: ModelView[]
  /** Installed reading-voice (TTS) packages, in reading-preference order. */
  ttsModels: InstalledModel[]
  /** Default downloadable reading voice per TTS family, in reading-preference order. */
  ttsDownloads: ModelView[]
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

function requestOptionsOf(spec: RawSpec): Array<Record<string, unknown>> {
  if (typeof spec.options !== 'object' || spec.options === null) return []
  const request = (spec.options as { request?: unknown }).request
  if (!Array.isArray(request)) return []
  return request.filter((entry): entry is Record<string, unknown> =>
    typeof entry === 'object' && entry !== null && !Array.isArray(entry))
}

/**
 * Built-in voices a spec declares for read-aloud: the `ui` block's
 * `builtin_voices`/`default_voice` when present (the list the binary
 * accepts), otherwise the `voice_id` request option's enum and default.
 * A blend expression (`a+b`) is never a declared voice — only exact
 * listed entries are offered, so a stored selection always names one
 * real packaged voice.
 */
function specVoices(spec: RawSpec): { voices: string[]; defaultVoice: string } {
  // The spec's curated `ui.builtin_voices` list wins: it matches the voice
  // table the binary actually accepts. The `voice_id` request enum can be
  // far larger (hundreds of case/language variants for KittenTTS) with ids
  // the binary rejects as unknown, which silently fell back to the default
  // voice. The enum remains the fallback for families without a ui list.
  if (typeof spec.ui === 'object' && spec.ui !== null) {
    const ui = spec.ui as { builtin_voices?: unknown; default_voice?: unknown }
    const voices = stringList(ui.builtin_voices)
    if (voices.length > 0) {
      const declaredDefault = text(ui.default_voice)
      return {
        voices,
        defaultVoice: declaredDefault !== '' && voices.includes(declaredDefault) ? declaredDefault : voices[0]!,
      }
    }
  }
  const voiceOption = requestOptionsOf(spec).find(entry => entry.name === 'voice_id')
  if (voiceOption !== undefined) {
    const voices = stringList(voiceOption.values)
    if (voices.length > 0) {
      const declaredDefault = text(voiceOption.default)
      return {
        voices,
        defaultVoice: declaredDefault !== '' && voices.includes(declaredDefault) ? declaredDefault : voices[0]!,
      }
    }
  }
  return { voices: [], defaultVoice: '' }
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

/** Join POSIX-style segments, returning undefined when the result escapes its base. */
function joinPosix(...parts: string[]): string | undefined {
  const segments: string[] = []
  for (const part of parts) {
    for (const segment of part.replace(/\\/g, '/').split('/')) {
      if (segment === '' || segment === '.') continue
      if (segment === '..') return undefined
      segments.push(segment)
    }
  }
  return segments.join('/')
}

/**
 * Required refs of one `files`/`tensors` map in a spec source, in declaration
 * order. Entries are plain strings or `{ source, prefix? }` objects; anything
 * else makes the map malformed (undefined), so a multi-GGUF package is never
 * admitted on a half-understood declaration.
 */
function sourceRefs(value: unknown): string[] | undefined {
  if (value === undefined) return []
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const refs: string[] = []
  for (const entry of Object.values(value)) {
    if (typeof entry === 'string') {
      refs.push(entry)
    } else if (typeof entry === 'object' && entry !== null && !Array.isArray(entry)) {
      const source = (entry as { source?: unknown }).source
      if (typeof source !== 'string') return undefined
      refs.push(source)
    } else {
      return undefined
    }
  }
  return refs
}

type ParsedRef = { rootValue: string; path: string }

function parseSourceRef(ref: string, roots: Record<string, string>): ParsedRef | undefined {
  const split = ref.indexOf(':')
  if (split <= 0) return undefined
  const rootValue = roots[ref.slice(0, split)]
  if (rootValue === undefined) return undefined
  return { rootValue, path: ref.slice(split + 1).replace(/\\/g, '/') }
}

/** The first GGUF source of a spec (the one the runtime selects for a GGUF package), parsed. */
function ggufSource(spec: RawSpec): { roots: Record<string, string>; fileRefs: string[]; tensorRefs: string[] } | undefined {
  if (!Array.isArray(spec.sources)) return undefined
  let source: Record<string, unknown> | undefined
  for (const item of spec.sources) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue
    const candidate = item as Record<string, unknown>
    if (text(candidate.format).toLowerCase() === 'gguf') {
      source = candidate
      break
    }
  }
  if (source === undefined) return undefined
  if (typeof source.roots !== 'object' || source.roots === null || Array.isArray(source.roots)) return undefined
  const roots: Record<string, string> = {}
  for (const [name, value] of Object.entries(source.roots)) {
    if (typeof value !== 'string') return undefined
    roots[name] = value.replace(/\\/g, '/')
  }
  const fileRefs = sourceRefs(source.files)
  const tensorRefs = sourceRefs(source.tensors)
  if (fileRefs === undefined || tensorRefs === undefined) return undefined
  return { roots, fileRefs, tensorRefs }
}

/**
 * Whether the spec's GGUF source lays the package out as explicit files
 * (no `$gguf` standalone root). Such entry GGUFs ship without an embedded
 * model spec, so transcription must pass the catalog folder explicitly.
 */
function declaresExplicitEntry(spec: RawSpec): boolean {
  const source = ggufSource(spec)
  return source !== undefined && !Object.values(source.roots).includes('$gguf')
}

/**
 * Entry GGUF declared by a spec's GGUF source, for a package carrying several
 * GGUF files. The runtime hands every required file/tensor to the family code
 * resolved from the `--model` file's folder, so the entry must be a GGUF the
 * source explicitly names as a tensor file, and every other required ref
 * (outside the standalone-GGUF root, which the entry file itself satisfies)
 * must resolve to a declared package file. Candidates are tried from the
 * last declared tensor GGUF backwards — in the families declaring this
 * shape the final tensor is the main (decoder) weights file, which is also
 * the file upstream documents as `--model`. Returns undefined when the spec
 * declares no such source: the package then asks for files or resolution
 * rules outside its own manifest and stays unlisted rather than half-backed.
 */
function declaredEntryPoint(spec: RawSpec, packageFiles: string[]): string | undefined {
  const source = ggufSource(spec)
  if (source === undefined) return undefined
  const { roots, fileRefs, tensorRefs } = source
  const required: ParsedRef[] = []
  for (const ref of [...fileRefs, ...tensorRefs]) {
    const parsed = parseSourceRef(ref, roots)
    if (parsed === undefined) return undefined
    required.push(parsed)
  }
  const candidates: string[] = []
  for (const ref of tensorRefs) {
    const parsed = parseSourceRef(ref, roots)!
    if (parsed.rootValue === '$gguf') continue
    if (parsed.path.toLowerCase().endsWith('.gguf') && !candidates.includes(parsed.path)) candidates.push(parsed.path)
  }
  if (candidates.length === 0) return undefined
  const declared = new Set(packageFiles)
  for (const candidate of [...candidates].reverse()) {
    if (!declared.has(candidate)) continue
    const entryDir = candidate.includes('/') ? candidate.slice(0, candidate.lastIndexOf('/')) : ''
    const satisfied = required.every((ref) => {
      if (ref.rootValue === '$gguf') return ref.path === ''
      const resolved = joinPosix(entryDir, ref.rootValue === '.' ? '' : ref.rootValue, ref.path)
      return resolved !== undefined && declared.has(resolved)
    })
    if (satisfied) return candidate
  }
  return undefined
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

/**
 * Parse one family spec into compatible packages. Exported for unit tests.
 *
 * A package is compatible when it declares the GGUF format (or, with no format
 * declared, ships at least one `.gguf` file) and every file it declares is a
 * safe relative path the model manager can install under `target_directory`
 * after `strip_prefix`. A package with several GGUF files additionally needs
 * a mono-task ASR family and a spec `sources` declaration that resolves its
 * entry GGUF (see declaredEntryPoint); otherwise it stays unlisted.
 */
/**
 * Compatible packages of one spec, shared by the ASR and VAD parsers. A
 * package carrying several GGUF files is admitted only when the caller
 * allows it (`allowMultiGguf`: mono-task ASR families, and VAD families,
 * whose runtime entry point the spec `sources` declaration must still
 * resolve in full — see declaredEntryPoint).
 */
/** Download kinds the model managers can actually install today. */
const SUPPORTED_DOWNLOAD_KINDS: ReadonlySet<string> = new Set(['huggingface_snapshot', 'modelscope_snapshot'])

/**
 * Effective download kind of one package: its own `download.kind`, else the
 * spec's `package_defaults.download.kind`, else '' (undeclared, as in older
 * catalogs). Packages declared with any other kind — notably 'unsupported',
 * used when only a local conversion is approved — cannot be downloaded by
 * either manager and must not be offered as downloads.
 */
function effectiveDownloadKind(spec: RawSpec, pkg: RawPackage): string {
  const own = (typeof pkg.download === 'object' && pkg.download !== null)
    ? text((pkg.download as Record<string, unknown>).kind)
    : ''
  if (own !== '') return own
  const defaults = (typeof spec.package_defaults === 'object' && spec.package_defaults !== null)
    ? spec.package_defaults as Record<string, unknown>
    : {}
  const defaultDownload = (typeof defaults.download === 'object' && defaults.download !== null)
    ? defaults.download as Record<string, unknown>
    : {}
  return text(defaultDownload.kind)
}

function isSupportedDownloadKind(kind: string): boolean {
  return kind === '' || SUPPORTED_DOWNLOAD_KINDS.has(kind)
}

function parseSpecPackages(spec: RawSpec, allowMultiGguf: boolean): SpecPackage[] | undefined {
  const packages: SpecPackage[] = []
  if (!Array.isArray(spec.packages)) return undefined
  for (const item of spec.packages) {
    if (typeof item !== 'object' || item === null) continue
    const pkg = item as RawPackage
    const id = text(pkg.id)
    const targetDirectory = text(pkg.target_directory)
    if (id === '' || targetDirectory === '' || !isSafeRelativePath(targetDirectory)) continue
    const declaredFormat = text(pkg.format).toLowerCase()
    if (declaredFormat !== '' && declaredFormat !== 'gguf') continue
    if (!Array.isArray(pkg.files) || pkg.files.length === 0) continue
    const stripPrefix = text(pkg.strip_prefix)
    const cleanPrefix = stripPrefix.replace(/\\/g, '/').replace(/\/+$/, '')
    const stripped: string[] = []
    const seen = new Set<string>()
    let installable = true
    for (const file of pkg.files) {
      if (typeof file !== 'string') { installable = false; break }
      // The manager rejects any file outside its declared strip prefix, so a
      // package carrying one cannot be installed completely; exclude it whole
      // instead of silently dropping the offending file.
      const normalized = file.replace(/\\/g, '/').replace(/^\.\//, '')
      if (cleanPrefix !== '' && !normalized.startsWith(cleanPrefix + '/')) { installable = false; break }
      const rel = stripInstallPrefix(file, stripPrefix)
      if (rel === '' || !isSafeRelativePath(rel)) { installable = false; break }
      if (!seen.has(rel)) {
        seen.add(rel)
        stripped.push(rel)
      }
    }
    if (!installable || stripped.length === 0) continue
    const ggufs = stripped.filter(file => file.toLowerCase().endsWith('.gguf'))
    if (ggufs.length === 0) continue
    let entry = ggufs[0]!
    if (ggufs.length > 1) {
      if (!allowMultiGguf) continue
      const declared = declaredEntryPoint(spec, stripped)
      if (declared === undefined) continue
      entry = declared
    }
    const downloadKind = effectiveDownloadKind(spec, pkg)
    packages.push({
      id,
      displayName: text(pkg.display_name),
      format: text(pkg.format) || 'gguf',
      precision: text(pkg.precision),
      targetDirectory,
      packageFiles: stripped,
      modelRelativePath: entry,
      entryDeclaredBySpec: declaresExplicitEntry(spec),
      isDefault: pkg.default === true,
      sizeBytes: announcedSizeBytes(pkg),
      downloadKind,
      downloadable: isSupportedDownloadKind(downloadKind),
    })
  }
  return packages
}

function familyView(spec: RawSpec, packages: SpecPackage[]): SpecFamily {
  const family = text(spec.family)
  const languages = stringList(spec.languages).filter(lang => lang !== 'auto')
  const { voices, defaultVoice } = specVoices(spec)
  return {
    family,
    displayName: text(spec.display_name) || family,
    description: text(spec.description),
    status: text(spec.status),
    languages,
    acceptsLanguage: acceptsLanguageOption(spec.options),
    packages,
    voices,
    defaultVoice,
  }
}

export function parseSpec(raw: unknown): SpecFamily | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const spec = raw as RawSpec
  if (text(spec.family) === '') return undefined
  const tasks = stringList(spec.tasks)
  if (!tasks.includes('asr') || text(spec.category) !== 'asr') return undefined
  const monoTaskAsr = tasks.length === 1 && tasks[0] === 'asr'
  const packages = parseSpecPackages(spec, monoTaskAsr)
  return packages === undefined ? undefined : familyView(spec, packages)
}

/**
 * Parse one speech-detection (VAD) family spec into compatible packages.
 * Same installability rules as ASR packages; a multi-GGUF package needs a
 * spec `sources` declaration resolving its entry GGUF. The families the
 * current catalog ships (PulseVAD, FireRed VAD, GigaAM VAD) are all
 * single-GGUF, offline-readable through `--task vad --segments-out`.
 */
export function parseVadSpec(raw: unknown): SpecFamily | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const spec = raw as RawSpec
  if (text(spec.family) === '') return undefined
  const tasks = stringList(spec.tasks)
  if (!tasks.includes('vad')) return undefined
  const packages = parseSpecPackages(spec, true)
  return packages === undefined ? undefined : familyView(spec, packages)
}

/**
 * Parse one reading-voice (TTS) family spec into compatible packages.
 *
 * Only families that read from the text alone are admitted: the spec's
 * tasks must be exactly `tts` (mono-task), its category must be `tts` when
 * declared, no request option may be required under a reference-voice
 * name, and every admitted package is a single-GGUF package the manager
 * can install whole (`allowMultiGguf: false`) — the same discipline as
 * single-GGUF ASR packages, applied to the families whose runtime needs
 * nothing beyond `--text`. Kokoro, Supertonic, Piper, and KittenTTS are
 * the families this admits in current catalogs; cloning families (F5-TTS,
 * Chatterbox, …) declare extra tasks or required reference inputs and
 * stay unlisted.
 */
export function parseTtsSpec(raw: unknown): SpecFamily | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const spec = raw as RawSpec
  if (text(spec.family) === '') return undefined
  const tasks = stringList(spec.tasks)
  if (tasks.length !== 1 || tasks[0] !== 'tts') return undefined
  const category = text(spec.category)
  if (category !== '' && category !== 'tts') return undefined
  const requiresReference = requestOptionsOf(spec).some(entry =>
    entry.required === true
    && typeof entry.name === 'string'
    && ['voice_ref', 'reference_text', 'ref_audio', 'reference_audio', 'voice_samples', 'speaker_ref', 'speaker_refs', 'reference_voice'].includes(entry.name.toLowerCase()))
  if (requiresReference) return undefined
  // Multi-speaker families (VibeVoice in current catalogs) declare no
  // required option yet still read only from speaker-labeled text plus
  // reference WAVs per speaker — never from plain text alone.
  const capabilities = (typeof spec.capabilities === 'object' && spec.capabilities !== null
    ? (spec.capabilities as { tts?: unknown }).tts
    : undefined)
  if (Array.isArray(capabilities)
    && capabilities.some(cap => typeof cap === 'string'
      && ['multi_speaker', 'speaker_reference', 'voice_cloning'].includes(cap.toLowerCase()))) {
    return undefined
  }
  const packages = parseSpecPackages(spec, false)
  return packages === undefined ? undefined : familyView(spec, packages)
}

/** VAD family preference for trim detection: the tiny PulseVAD student first. */
const VAD_FAMILY_PREFERENCE = ['pulsevad', 'firered_vad', 'gigaam_vad']

function vadFamilyRank(family: string): number {
  const index = VAD_FAMILY_PREFERENCE.indexOf(family)
  return index === -1 ? VAD_FAMILY_PREFERENCE.length : index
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
 * Whether a package is completely installed: every file the spec declares
 * for it is present as a non-empty regular file at its expected location
 * under the models folder. Returns the entry checkpoint path and the total
 * occupied size (every declared file measured with stat) when complete.
 * A package missing even one companion file is not installed — listing it
 * would offer a model the CLI cannot load.
 */
function installedPackage(modelsRoot: string, pkg: SpecPackage): { path: string; sizeBytes: number } | undefined {
  if (modelsRoot === '') return undefined
  const entryPath = resolveUnder(modelsRoot, pkg.targetDirectory, pkg.modelRelativePath)
  if (entryPath === undefined) return undefined
  let total = 0
  for (const rel of pkg.packageFiles) {
    const path = resolveUnder(modelsRoot, pkg.targetDirectory, rel)
    const size = path === undefined ? null : installedSize(path)
    if (size === null) return undefined
    total += size
  }
  return { path: entryPath, sizeBytes: total }
}

/** Read all specs in a directory with one parser, ignoring malformed entries. */
function readSpecsWith(specsDir: string, parse: (raw: unknown) => SpecFamily | undefined): SpecFamily[] {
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
      const family = parse(raw)
      if (family !== undefined) families.push(family)
    } catch {
      // A broken or unrelated spec never blocks the remaining catalog.
    }
  }
  return families
}

/** Read all ASR family specs in a directory, ignoring malformed entries. */
export function readSpecs(specsDir: string): SpecFamily[] {
  return readSpecsWith(specsDir, parseSpec)
}

/** Read all speech-detection (VAD) family specs in a directory, ignoring malformed entries. */
export function readVadSpecs(specsDir: string): SpecFamily[] {
  return readSpecsWith(specsDir, parseVadSpec)
}

/** Read all reading-voice (TTS) family specs in a directory, ignoring malformed entries. */
export function readTtsSpecs(specsDir: string): SpecFamily[] {
  return readSpecsWith(specsDir, parseTtsSpec)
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
    voices: model.voices,
    defaultVoice: model.defaultVoice,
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
    return { specsDir: undefined, families: [], models: [], downloads: [], vadModels: [], vadDownloads: [], ttsModels: [], ttsDownloads: [] }
  }
  const families = readSpecs(specsDir)
  const installed: InstalledModel[] = []
  const downloads: ModelView[] = []
  for (const family of families) {
    let familyInstalled = false
    const compatible: SpecPackage[] = []
    for (const pkg of family.packages) {
      const found = installedPackage(modelsRoot, pkg)
      const view: ModelView = {
        id: pkg.id,
        family: family.family,
        familyName: family.displayName,
        label: labelFor(family, pkg),
        precision: pkg.precision,
        sizeBytes: found?.sizeBytes ?? null,
        languages: family.languages,
        acceptsLanguage: family.acceptsLanguage,
        status: family.status,
        voices: family.voices,
        defaultVoice: family.defaultVoice,
      }
      if (found !== undefined) {
        installed.push({ ...view, path: found.path, targetDirectory: pkg.targetDirectory, packageFiles: pkg.packageFiles, entryDeclaredBySpec: pkg.entryDeclaredBySpec })
        familyInstalled = true
      } else {
        compatible.push(pkg)
      }
    }
    // Once a family has an installed package, do not advertise another
    // precision of the same family as a suggested download.
    const downloadable = compatible.filter(pkg => pkg.downloadable)
    const chosenDownload = downloadable.find(pkg => pkg.isDefault) ?? downloadable[0]
    if (!familyInstalled && chosenDownload !== undefined) {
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
        voices: family.voices,
        defaultVoice: family.defaultVoice,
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
  // Speech-detection (VAD) families share the same specs folder and package
  // rules; they are tracked separately so they never appear as ASR models.
  const vadFamilies = readVadSpecs(specsDir)
  const vadInstalled: InstalledModel[] = []
  const vadDownloads: ModelView[] = []
  for (const family of vadFamilies) {
    let familyInstalled = false
    const compatible: SpecPackage[] = []
    for (const pkg of family.packages) {
      const found = installedPackage(modelsRoot, pkg)
      if (found !== undefined) {
        vadInstalled.push({
          id: pkg.id,
          family: family.family,
          familyName: family.displayName,
          label: labelFor(family, pkg),
          precision: pkg.precision,
          sizeBytes: found.sizeBytes,
          languages: family.languages,
          acceptsLanguage: family.acceptsLanguage,
          status: family.status,
          voices: family.voices,
          defaultVoice: family.defaultVoice,
          path: found.path,
          targetDirectory: pkg.targetDirectory,
          packageFiles: pkg.packageFiles,
          entryDeclaredBySpec: pkg.entryDeclaredBySpec,
        })
        familyInstalled = true
      } else {
        compatible.push(pkg)
      }
    }
    const downloadable = compatible.filter(pkg => pkg.downloadable)
    const chosenDownload = downloadable.find(pkg => pkg.isDefault) ?? downloadable[0]
    if (!familyInstalled && chosenDownload !== undefined) {
      vadDownloads.push({
        id: chosenDownload.id,
        family: family.family,
        familyName: family.displayName,
        label: labelFor(family, chosenDownload),
        precision: chosenDownload.precision,
        sizeBytes: chosenDownload.sizeBytes,
        languages: family.languages,
        acceptsLanguage: family.acceptsLanguage,
        status: family.status,
        voices: family.voices,
        defaultVoice: family.defaultVoice,
      })
    }
  }
  vadInstalled.sort((a, b) => {
    const rank = vadFamilyRank(a.family) - vadFamilyRank(b.family)
    if (rank !== 0) return rank
    const bySize = (a.sizeBytes ?? Number.MAX_SAFE_INTEGER) - (b.sizeBytes ?? Number.MAX_SAFE_INTEGER)
    return bySize !== 0 ? bySize : a.id.localeCompare(b.id)
  })
  vadDownloads.sort((a, b) => {
    const rank = vadFamilyRank(a.family) - vadFamilyRank(b.family)
    return rank !== 0 ? rank : a.familyName.localeCompare(b.familyName) || a.id.localeCompare(b.id)
  })
  // Reading-voice (TTS) families share the same specs folder and package
  // rules; they are tracked separately so they never appear as ASR models
  // (and the reverse holds), and only mono-task, text-only families reach
  // this list (see parseTtsSpec).
  const ttsFamilies = readTtsSpecs(specsDir)
  const ttsInstalled: InstalledModel[] = []
  const ttsDownloadsList: ModelView[] = []
  for (const family of ttsFamilies) {
    let familyInstalled = false
    const compatible: SpecPackage[] = []
    for (const pkg of family.packages) {
      const found = installedPackage(modelsRoot, pkg)
      const view: ModelView = {
        id: pkg.id,
        family: family.family,
        familyName: family.displayName,
        label: labelFor(family, pkg),
        precision: pkg.precision,
        sizeBytes: found?.sizeBytes ?? null,
        languages: family.languages,
        acceptsLanguage: family.acceptsLanguage,
        status: family.status,
        voices: family.voices,
        defaultVoice: family.defaultVoice,
      }
      if (found !== undefined) {
        ttsInstalled.push({ ...view, path: found.path, targetDirectory: pkg.targetDirectory, packageFiles: pkg.packageFiles, entryDeclaredBySpec: pkg.entryDeclaredBySpec })
        familyInstalled = true
      } else {
        compatible.push(pkg)
      }
    }
    const downloadable = compatible.filter(pkg => pkg.downloadable)
    const chosenDownload = downloadable.find(pkg => pkg.isDefault) ?? downloadable[0]
    if (!familyInstalled && chosenDownload !== undefined) {
      ttsDownloadsList.push({
        id: chosenDownload.id,
        family: family.family,
        familyName: family.displayName,
        label: labelFor(family, chosenDownload),
        precision: chosenDownload.precision,
        sizeBytes: chosenDownload.sizeBytes,
        languages: family.languages,
        acceptsLanguage: family.acceptsLanguage,
        status: family.status,
        voices: family.voices,
        defaultVoice: family.defaultVoice,
      })
    }
  }
  ttsInstalled.sort((a, b) => {
    const rank = ttsFamilyRank(a.family) - ttsFamilyRank(b.family)
    if (rank !== 0) return rank
    const size = (a.sizeBytes ?? Number.MAX_SAFE_INTEGER) - (b.sizeBytes ?? Number.MAX_SAFE_INTEGER)
    return size !== 0 ? size : a.id.localeCompare(b.id)
  })
  ttsDownloadsList.sort((a, b) => {
    const rank = ttsFamilyRank(a.family) - ttsFamilyRank(b.family)
    return rank !== 0 ? rank : a.familyName.localeCompare(b.familyName) || a.id.localeCompare(b.id)
  })
  return {
    specsDir,
    families,
    models: installed,
    downloads: downloads.map(view => toView(view)),
    vadModels: vadInstalled,
    vadDownloads: vadDownloads.map(view => toView(view)),
    ttsModels: ttsInstalled,
    ttsDownloads: ttsDownloadsList.map(view => toView(view)),
  }
}

/**
 * Pick the speech-detection model for silence trimming: preferred family
 * first (the tiny PulseVAD student), then the smallest installed package.
 */
export function chooseVadModel(models: readonly InstalledModel[]): InstalledModel | undefined {
  const sorted = [...models].sort((a, b) => {
    const rank = vadFamilyRank(a.family) - vadFamilyRank(b.family)
    if (rank !== 0) return rank
    const size = (a.sizeBytes ?? Number.MAX_SAFE_INTEGER) - (b.sizeBytes ?? Number.MAX_SAFE_INTEGER)
    return size !== 0 ? size : a.id.localeCompare(b.id)
  })
  return sorted[0]
}

/**
 * Reading-voice family preference for automatic selection: Kokoro first
 * (small, many built-in voices including French), then Supertonic
 * (multilingual preset voices), Piper, and KittenTTS.
 */
const TTS_FAMILY_PREFERENCE = ['kokoro_tts', 'supertonic', 'piper_tts', 'kitten_tts']

function ttsFamilyRank(family: string): number {
  const index = TTS_FAMILY_PREFERENCE.indexOf(family)
  return index === -1 ? TTS_FAMILY_PREFERENCE.length : index
}

/** Pick a recommended installed reading voice: preferred family first, then the smallest package. */
export function chooseAutomaticTtsModel(models: readonly InstalledModel[]): InstalledModel | undefined {
  const sorted = [...models].sort((a, b) => {
    const rank = ttsFamilyRank(a.family) - ttsFamilyRank(b.family)
    if (rank !== 0) return rank
    const size = (a.sizeBytes ?? Number.MAX_SAFE_INTEGER) - (b.sizeBytes ?? Number.MAX_SAFE_INTEGER)
    return size !== 0 ? size : a.id.localeCompare(b.id)
  })
  return sorted[0]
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
