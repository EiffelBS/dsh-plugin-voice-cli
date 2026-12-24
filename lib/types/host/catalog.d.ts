import type { ModelView } from '../protocol.ts';
export interface SpecPackage {
    id: string;
    displayName: string;
    format: string;
    precision: string;
    targetDirectory: string;
    packageFiles: string[];
    /** Entry GGUF relative to targetDirectory: the file handed to the CLI as --model. */
    modelRelativePath: string;
    /**
     * The spec's GGUF source names the package files explicitly (no `$gguf`
     * standalone root): the entry GGUF comes from upstream without an embedded
     * model spec, so the runtime only loads it when the catalog folder is
     * passed with `--model-spec-override`.
     */
    entryDeclaredBySpec: boolean;
    isDefault: boolean;
    /** Size announced by the catalog for this package, when the spec carries one. */
    sizeBytes: number | null;
    /**
     * Effective download kind from the spec (`packages[].download.kind`, else
     * `package_defaults.download.kind`), or '' when the spec declares none.
     * Only snapshot kinds are installable by the model managers today.
     */
    downloadKind: string;
    /** Whether a manager can actually install this package by download. */
    downloadable: boolean;
}
export interface SpecFamily {
    family: string;
    displayName: string;
    description: string;
    status: string;
    languages: string[];
    acceptsLanguage: boolean;
    packages: SpecPackage[];
    /**
     * Built-in voices declared by the spec (`voice_id` request option enum,
     * falling back to `ui.builtin_voices`). Empty when the family declares
     * none — including every ASR/VAD family and single-voice TTS families
     * whose voice is baked into the weights.
     */
    voices: string[];
    /** The spec's declared default voice, or empty when it declares none. */
    defaultVoice: string;
}
export interface InstalledModel extends ModelView {
    /** Absolute path to the package's entry GGUF checkpoint. */
    path: string;
    targetDirectory: string;
    packageFiles: string[];
    /** See SpecPackage.entryDeclaredBySpec. */
    entryDeclaredBySpec: boolean;
}
export interface Catalog {
    /** Directory the specs were read from, or undefined when none was found. */
    specsDir: string | undefined;
    families: SpecFamily[];
    /** Installed, compatible ASR packages, sorted for display. */
    models: InstalledModel[];
    /** Default downloadable package per family when it is not installed yet. */
    downloads: ModelView[];
    /** Installed speech-detection (VAD) packages, in trim-preference order. */
    vadModels: InstalledModel[];
    /** Default downloadable VAD package per VAD family, in trim-preference order. */
    vadDownloads: ModelView[];
    /** Installed reading-voice (TTS) packages, in reading-preference order. */
    ttsModels: InstalledModel[];
    /** Default downloadable reading voice per TTS family, in reading-preference order. */
    ttsDownloads: ModelView[];
}
/**
 * Find the model_specs directory from the folder beside the program.
 * A portable release keeps it there; a Homebrew install keeps it in the
 * keg's `libexec` folder, reached through the `opt` link, the Cellar, or
 * the exec wrapper target (see install-layout.ts). A shared model store
 * sometimes keeps a sibling copy one level above the models folder.
 */
export declare function findSpecsDir(cliDir: string, modelsRoot: string): string | undefined;
/**
 * Find the model_specs directory for a configured program path, following
 * symlinks and Homebrew exec wrappers to the real installation folder
 * before falling back to the legacy beside-the-program and model-store
 * locations.
 */
export declare function findSpecsDirForCli(cliPath: string, modelsRoot: string): string | undefined;
export declare function parseSpec(raw: unknown): SpecFamily | undefined;
/**
 * Parse one speech-detection (VAD) family spec into compatible packages.
 * Same installability rules as ASR packages; a multi-GGUF package needs a
 * spec `sources` declaration resolving its entry GGUF. The families the
 * current catalog ships (PulseVAD, FireRed VAD, GigaAM VAD) are all
 * single-GGUF, offline-readable through `--task vad --segments-out`.
 */
export declare function parseVadSpec(raw: unknown): SpecFamily | undefined;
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
export declare function parseTtsSpec(raw: unknown): SpecFamily | undefined;
/** Read all ASR family specs in a directory, ignoring malformed entries. */
export declare function readSpecs(specsDir: string): SpecFamily[];
/** Read all speech-detection (VAD) family specs in a directory, ignoring malformed entries. */
export declare function readVadSpecs(specsDir: string): SpecFamily[];
/** Read all reading-voice (TTS) family specs in a directory, ignoring malformed entries. */
export declare function readTtsSpecs(specsDir: string): SpecFamily[];
/** Build installed models and downloadable packages for the current folders. */
export declare function readCatalog(cliPath: string, modelsRootSetting: string): Catalog;
/**
 * Pick the speech-detection model for silence trimming: preferred family
 * first (the tiny PulseVAD student), then the smallest installed package.
 */
export declare function chooseVadModel(models: readonly InstalledModel[]): InstalledModel | undefined;
/** Pick a recommended installed reading voice: preferred family first, then the smallest package. */
export declare function chooseAutomaticTtsModel(models: readonly InstalledModel[]): InstalledModel | undefined;
/** Pick a recommended installed model: preferred family first, then the smallest package. */
export declare function chooseAutomaticModel(models: readonly InstalledModel[]): InstalledModel | undefined;
/** Public helper used by the service to map protocol views back to files. */
export declare function viewOf(model: InstalledModel): ModelView;
/** True when the directory exists; kept here so callers do not re-import fs. */
export declare function directoryExists(path: string): boolean;
/** True when a file path exists; exported for small probes and tests. */
export declare function fileExists(path: string): boolean;
/** A package as the Host resolved it from the catalog, for removal. */
export interface InstalledPackageRef {
    id: string;
    targetDirectory: string;
    packageFiles: readonly string[];
}
/**
 * Free bytes on the volume holding `path`, measured with statfs. A folder
 * that does not exist yet is measured through its nearest existing ancestor
 * (the volume the folder will live on). Null when nothing can be measured.
 */
export declare function freeSpaceBytesForPath(path: string): number | null;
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
export declare function deleteInstalledPackageFiles(modelsRoot: string, pkg: InstalledPackageRef): number;
