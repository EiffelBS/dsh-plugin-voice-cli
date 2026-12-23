/** DOM and command bridges between the composer activity and window shortcuts. */
export interface VoiceControl {
    /** Start recording when idle, or stop when already recording. */
    toggleDictation(): void;
    /** Undo the last inserted dictation when it is still the latest edit. */
    undoLastTranscription(): void;
    /** Whether the last dictation can currently be undone. */
    canUndo(): boolean;
}
/** Register one mounted composer activity root for shortcut targeting. */
export declare function registerVoiceControl(root: HTMLElement, control: VoiceControl): () => void;
/**
 * Resolve the activity that belongs to the conversation receiving keyboard input.
 * With a surrounding conversation occurrence, its own mounted control wins. Outside
 * one, an unambiguous single visible control may handle the shortcut.
 */
export declare function voiceControlForTarget(target: Element | null): VoiceControl | undefined;
/** Find the Lexical draft editor that shares a composer with this activity. */
export declare function findDraftEditor(anchor: Element | null): HTMLElement | null;
/** Focus the draft editor without scrolling the conversation. */
export declare function focusDraftEditor(editor: HTMLElement | null): void;
/**
 * The selected range inside the draft editor, in draft coordinates, or null
 * when there is no usable selection. Draft coordinates join paragraphs with
 * a newline, which DOM ranges do not count, so each preceding paragraph
 * adds one. Editors holding reference chips or other non-editable nodes are
 * refused outright: their DOM text length does not match draft coordinates,
 * and the caller's captured caret span stays authoritative there.
 */
export declare function editorSelectionRange(editor: HTMLElement): {
    start: number;
    end: number;
} | null;
/** Copy text to the clipboard, with a textarea fallback for older engines. */
export declare function copyTextToClipboard(text: string): Promise<boolean>;
/**
 * Ask the focused Lexical editor to undo its latest edit. The synthetic
 * keyboard event follows Lexical's own undo chord without invoking another
 * plugin's shortcut or touching browser history.
 */
export declare function dispatchEditorUndo(editor: HTMLElement): boolean;
