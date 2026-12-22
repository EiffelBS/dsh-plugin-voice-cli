import type { ReactNode } from 'react';
export type Translate = (key: string, params?: Record<string, string | number>) => string;
export interface ComposerInputActions {
    /** Capture the current draft cursor for a later insertText call. */
    captureInsertion(): unknown;
    /** Insert text at the captured span; false means the draft changed. */
    insertText(text: string, span: unknown): boolean;
}
export interface VoiceButtonProps {
    sessionId?: string;
    inputActions: ComposerInputActions;
    locked?: boolean;
    onActiveChange?: (active: boolean) => void;
    openSettings?: () => boolean;
    t?: Translate;
}
/** Render the microphone trigger or its expanded recording and feedback toolbar. */
export declare function VoiceButton(props: VoiceButtonProps): ReactNode;
