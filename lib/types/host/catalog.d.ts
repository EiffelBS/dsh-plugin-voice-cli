import type { ModelView } from '../protocol.ts';
export interface SpecPackage {
    id: string;
    displayName: string;
    format: string;
    precision: string;
    targetDirectory: string;
    packageFiles: string[];
    modelRelativePath: string;
    isDefault: boolean;
    /** Size announced by the catalog for this package, when the spec carries one. */
    sizeBytes: number | null;
}
export interface SpecFamily {
    family: string;
    displayName: string;
    description: string;
    status: string;
    languages: string[];
    acceptsLanguage: boolean;
    packages: SpecPackage[];
}
export interface InstalledModel extends ModelView {
    /** Absolute path to the single GGUF checkpoint. */
    path: string;
    targetDirectory: string;
    packageFiles: string[];
}
export interface Catalog {
    /** Directory the specs were read from, or undefined when none was found. */
    specsDir: string | undefined;
    families: SpecFamily[];
    /** Installed, compatible ASR packages, sorted for display. */
    models: InstalledModel[];
    /** Default downloadable package per family when it is not installed yet. */
    downloads: ModelView[];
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
/** Parse one family spec into compatible packages. Exported for unit tests. */
export declare function parseSpec(raw: unknown): SpecFamily | undefined;
/** Read all specs in a directory, ignoring malformed entries. */
export declare function readSpecs(specsDir: string): SpecFamily[];
/** Build installed models and downloadable packages for the current folders. */
export declare function readCatalog(cliPath: string, modelsRootSetting: string): Catalog;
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
