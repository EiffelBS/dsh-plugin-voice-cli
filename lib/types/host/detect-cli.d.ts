/** One verified audio.cpp program and the version it reported. */
export interface DetectedCli {
    path: string;
    version: string;
}
export interface CliDetectionOptions {
    /** Platform to enumerate for; defaults to the Host platform. */
    platform?: NodeJS.Platform;
    /** Environment to read PATH from; defaults to the Host process env. */
    env?: NodeJS.ProcessEnv;
    /** Home folder for the ~/.local/bin candidate; defaults to the Host home. */
    homeDir?: string;
    /** Test seam: whether a candidate file exists and can be executed. */
    isExecutableFile?: (path: string) => boolean;
    /** Test seam: the `--version` check for one candidate file. */
    probeVersion?: (path: string) => Promise<string | undefined>;
}
/** Executable file name for the audio.cpp CLI on one platform. */
export declare function cliExecutableName(platform?: NodeJS.Platform): string;
/** Common POSIX folders checked after PATH, in order. */
export declare function commonCliDirs(homeDir: string): string[];
/**
 * Ordered, de-duplicated absolute candidate paths for the CLI.
 *
 * PATH entries are taken from the given environment (the Host process PATH
 * in production, which on Windows can differ from a terminal's PATH). Empty
 * and relative entries are skipped: an empty entry would mean the current
 * folder, and running a program found there by surprise is never safe.
 */
export declare function candidateCliPaths(options?: CliDetectionOptions): string[];
/** Whether a path is an existing file that this platform can execute directly. */
export declare function isExecutableFile(path: string, platform?: NodeJS.Platform): boolean;
/**
 * The verification half of the regular CLI probe: run `--version` without a
 * shell and accept the candidate only when it exits cleanly and reports an
 * audio.cpp version. Returns the reported version, or undefined.
 */
export declare function probeCliVersion(path: string): Promise<string | undefined>;
/**
 * Find the first candidate, in documented order, that passes `--version`.
 * Returns undefined when no candidate is verified; never guesses.
 */
export declare function detectCli(options?: CliDetectionOptions): Promise<DetectedCli | undefined>;
