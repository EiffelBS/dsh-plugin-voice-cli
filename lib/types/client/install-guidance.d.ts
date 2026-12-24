/**
 * Guided-installation session prompts offered from the settings page when a
 * prerequisite is missing (Python 3 for model downloads, or the audio.cpp
 * program itself).
 *
 * The plugin never runs an installer itself: clicking a guided-install
 * button opens a new DSH session with the prompt below as an unsent draft
 * (see `startGuidedSession` in index.ts), so the user reviews and sends it,
 * and every install action then follows the normal DSH permission prompts.
 * When no session opener is available, the same prompt is offered as
 * copyable text instead — there is never a dead button.
 *
 * Prompt text stays in English on purpose: it is an instruction to the
 * agent, which answers in the user's language, and the commands, asset
 * names and URLs must stay exact. Only official channels are ever named:
 * python.org, the OS package managers, and the audio.cpp GitHub releases.
 */
/** Operating system the guided prompt is adapted to. */
export type GuidedInstallOs = 'windows' | 'macos' | 'linux' | 'unknown';
/** Which missing prerequisite a guided-install prompt covers. */
export type GuidedInstallTopic = 'python' | 'audio-cpp';
/**
 * Classify an operating system from a `navigator.platform`-like string,
 * falling back to the user agent. `darwin` is checked first because it
 * contains the substring `win`.
 */
export declare function detectClientOs(platform: string, userAgent: string): GuidedInstallOs;
/** Minimal navigator shape read for OS detection; the global one is used by default. */
export interface ClientOsNavigatorLike {
    platform?: string;
    userAgent?: string;
    userAgentData?: {
        platform?: string;
    };
}
/**
 * Detect the OS of the machine running this page. In the usual local setup
 * that is also the machine DSH and the opened session run on; the prompts
 * still ask the agent to confirm the OS before installing anything.
 */
export declare function clientOsFromNavigator(nav?: ClientOsNavigatorLike | null): GuidedInstallOs;
/**
 * Build the supervised-install prompt for one missing prerequisite and OS.
 * Unknown-OS prompts tell the agent to confirm the OS first and cover every
 * official route, so the same text is safe wherever it is pasted.
 */
export declare function buildGuidedInstallPrompt(topic: GuidedInstallTopic, os: GuidedInstallOs): string;
