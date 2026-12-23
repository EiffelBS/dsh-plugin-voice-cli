export interface InstallLayoutOptions {
    /** Platform whose path rules apply; defaults to the Host platform. */
    platform?: NodeJS.Platform;
    /** Test seam: whether a brew prefix has an `opt/audio-cpp` or Cellar marker. */
    hasBrewMarker?: (prefix: string) => boolean;
    /** Test seam: versions present in `<prefix>/Cellar/audio-cpp`, newest first. */
    cellarVersions?: (prefix: string) => string[];
}
/**
 * Parse a Homebrew exec wrapper script (`exec "<target>" "$@"`) and return
 * the absolute program it launches, or undefined when the text is not such a
 * wrapper. Only quoted paths naming an audio.cpp program are accepted, so a
 * real ELF/Mach-O binary (which contains NUL bytes) can never match.
 * @param content - candidate wrapper script text.
 * @returns the wrapped program path, or undefined.
 */
export declare function unwrapExecWrapper(content: string): string | undefined;
/**
 * The brew prefix an installation belongs to, when it is provably Homebrew:
 * a Cellar/opt path segment always counts; a plain `<prefix>/bin` program
 * counts only when the matching opt or Cellar marker exists on disk.
 * @param cliPath - configured program path, any layout.
 * @param options - platform and test seams.
 * @returns the brew prefix, or undefined for portable installs.
 */
export declare function brewPrefixForCliPath(cliPath: string, options?: InstallLayoutOptions): string | undefined;
/**
 * Ordered folders that may hold `model_specs/`, `tools/`, or a `bin/` folder
 * for this program: its own folder first (portable layout), then the keg and
 * `libexec` parents, then the stable `opt` link and installed Cellar kegs.
 * @param cliPath - configured program path, any layout.
 * @param options - platform and test seams.
 * @returns de-duplicated candidate release roots, best first.
 */
export declare function installRootsForCli(cliPath: string, options?: InstallLayoutOptions): string[];
/**
 * Candidate roots derived from a program *folder* (for callers that only
 * know the folder beside the program, such as the legacy catalog lookup).
 * @param cliDir - folder that directly contains the program.
 * @param options - platform and test seams.
 * @returns the same candidates {@link installRootsForCli} would return.
 */
export declare function installRootsForCliDir(cliDir: string, options?: InstallLayoutOptions): string[];
/**
 * Plain candidate paths for files under every install root, in root order.
 * Callers filter by existence, so extra candidates are harmless misses.
 * @param cliPath - configured program path, any layout.
 * @param relativePaths - one relative path (segments) per candidate shape.
 * @param options - platform and test seams.
 * @returns de-duplicated absolute candidate paths, best first.
 */
export declare function installFileCandidates(cliPath: string, relativePaths: readonly (readonly string[])[], options?: InstallLayoutOptions): string[];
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
export declare function defaultModelsRootForCli(cliPath: string, options?: InstallLayoutOptions): string;
