import type { NativeProgramPick } from '../protocol.ts';
export interface PickerCommandResult {
    code: number | null;
    stdout: string;
    stderr: string;
    spawnError?: NodeJS.ErrnoException;
}
/** One picker invocation: program, argument array, and extra environment. */
export interface PickerCommand {
    command: string;
    args: string[];
    env: Record<string, string>;
}
/**
 * macOS `osascript` invocation. The title and start folder travel as argv
 * after `--` and are read back as `item 1/2 of argv`, so a localized title
 * or a path with quotes can never break out of the AppleScript text.
 */
export declare function buildMacPickerCommand(title: string, startDir: string): PickerCommand;
/** Map an `osascript` result to a pick: exit 0 picks, -128/user-cancel cancels. */
export declare function interpretMacPickerResult(result: PickerCommandResult): NativeProgramPick;
/** `zenity` invocation; `--filename` ends with a slash so it opens as a folder. */
export declare function buildZenityPickerCommand(title: string, startDir: string): PickerCommand;
/** `kdialog` fallback invocation, used only when `zenity` cannot start at all. */
export declare function buildKdialogPickerCommand(title: string, startDir: string): PickerCommand;
/** zenity and kdialog both report a chosen file on stdout with exit 0, and 1 on cancel. */
export declare function interpretPosixPickerResult(result: PickerCommandResult): NativeProgramPick;
/**
 * Ask the host's operating system for an executable file. Returns unavailable,
 * never throws, when this is a remote/headless session or the dialog helper
 * cannot run, so the client can fall back to its in-app chooser.
 * @param options - current configured path and localized dialog title.
 * @returns the picked path, cancellation, or unavailability for fallback.
 */
export declare function pickNativeProgramFile(options?: {
    initialPath?: string;
    title?: string;
}): Promise<NativeProgramPick>;
