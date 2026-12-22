export interface ShortcutBindingLike {
    readonly code: string;
    readonly secondCode?: string;
    readonly modifiers: readonly string[];
}
export interface ShortcutContextLike {
    readonly modal: string | null;
    readonly region: 'page' | 'editable' | 'terminal';
    readonly target: Element | null;
}
export type ShortcutResolutionLike = {
    readonly status: 'handled';
    run(): void;
} | {
    readonly status: 'blocked';
    readonly reason: string;
} | {
    readonly status: 'pass';
};
export interface ShortcutCommandLike {
    readonly id: string;
    readonly label: () => string;
    readonly aliases: readonly string[];
    readonly defaults: Readonly<Record<string, ShortcutBindingLike>>;
    readonly regions: readonly string[];
    readonly modals: readonly string[];
    resolve(context: ShortcutContextLike): ShortcutResolutionLike;
}
export interface ShortcutsServiceLike {
    register(command: ShortcutCommandLike): () => void;
}
/** Build the command definitions; exposed for tests and the client entry. */
export declare function voiceShortcutCommands(labelFor?: (key: string) => string): ShortcutCommandLike[];
/** Register both shortcuts and return one disposer that removes them. */
export declare function registerVoiceShortcuts(shortcuts: ShortcutsServiceLike, labelFor?: (key: string) => string): () => void;
