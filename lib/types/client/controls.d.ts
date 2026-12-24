/** DOM and command bridges between the composer activity and window shortcuts. */
export interface VoiceControl {
    /** Start recording when idle, or stop when already recording. */
    toggleDictation(): void;
    /**
     * Push-to-talk press: start recording only. A press while a dictation is
     * already starting or recording is ignored, so key repeat and a second
     * press never toggle it off. `mainKeyCode` is the KeyboardEvent.code of
     * the pressed chord's main key, when the shortcut layer could capture
     * it; the matching release is reported through releaseDictation.
     */
    pressDictation?(mainKeyCode?: string): void;
    /**
     * Push-to-talk release of `mainKeyCode`: stop recording and transcribe.
     * Idle controls ignore it, and when the main key is known a release of
     * any other key is ignored too (modifiers may come up first).
     */
    releaseDictation?(mainKeyCode?: string): void;
    /** Whether this control currently uses hold-to-talk shortcut behaviour. */
    isPushToTalk?(): boolean;
    /** Undo the last inserted dictation when it is still the latest edit. */
    undoLastTranscription(): void;
    /** Whether the last dictation can currently be undone. */
    canUndo(): boolean;
}
/** True when a KeyboardEvent.code is a pure chord modifier, never its main key. */
export declare function isModifierKeyCode(code: string): boolean;
/** Register one mounted composer activity root for shortcut targeting. */
export declare function registerVoiceControl(root: HTMLElement, control: VoiceControl): () => void;
/**
 * Resolve the activity that belongs to the conversation receiving keyboard input.
 * With a surrounding conversation occurrence, its own mounted control wins. Outside
 * one, an unambiguous single visible control may handle the shortcut.
 */
export declare function voiceControlForTarget(target: Element | null): VoiceControl | undefined;
/**
 * Every registered control, for push-to-talk release forwarding: a release
 * is only meaningful to the one control that is recording, and every other
 * control ignores it, so broadcasting a keyup never disturbs idle composers.
 */
export declare function allVoiceControls(): VoiceControl[];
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
/**
 * The draft editor's current text, one line per top-level block (paragraph,
 * heading, list), for read-aloud. Falls back to the editor's plain text
 * content when it holds no block children. Returns '' when there is no
 * editor or the draft is empty.
 */
export declare function draftTextOf(editor: HTMLElement | null): string;
/**
 * The assistant prose belonging to the message whose action row carries
 * `anchor`, for read-aloud from the assistant-actions slot.
 *
 * That slot receives only the durable message id — the message text itself
 * is not part of its owner props — so the text is read from the rendered
 * message around the anchor: climb from the turn tail (`[data-turn-tail]`)
 * to the smallest ancestor that holds prose but no other turn tail, and
 * collect its outermost prose elements (paragraphs, headings, list items,
 * quotes) outside the tail. Returns '' when no prose can be found, in
 * which case the caller explains instead of reading something wrong.
 *
 * Only the final reply is read — never the turn's thinking or tool-call
 * process blocks (the shell's own copy action likewise keeps only text
 * blocks). The tail element itself is the reply container, so its prose
 * wins first; the ancestor fallback additionally skips every process
 * subtree, feature-detected from the shell's turn-process markers and
 * reasoning/thinking/tool module classes. Returns '' when no reply prose
 * can be found, in which case the caller explains instead of reading
 * something wrong.
 */
export declare function assistantTextForAction(anchor: HTMLElement | null): string;
/**
 * The turn number of the rendered turn tail carrying `anchor`, from the
 * shell's `data-turn-tail` marker. Used to match a finalized-turn hint from
 * the conversation store to the Listen action rendered for that turn.
 * Returns null outside a turn tail or when the marker carries no number.
 */
export declare function assistantTurnOf(anchor: Element | null): number | null;
/** Copy text to the clipboard, with a textarea fallback for older engines. */
export declare function copyTextToClipboard(text: string): Promise<boolean>;
/**
 * Ask the focused Lexical editor to undo its latest edit. The synthetic
 * keyboard event follows Lexical's own undo chord without invoking another
 * plugin's shortcut or touching browser history.
 */
export declare function dispatchEditorUndo(editor: HTMLElement): boolean;
