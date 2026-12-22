import type { NativeProgramPick } from '../protocol.ts';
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
