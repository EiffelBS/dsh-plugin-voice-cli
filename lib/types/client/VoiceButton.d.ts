import type { ReactNode } from 'react';
export type Translate = (key: string, params?: Record<string, string | number>) => string;
export interface ComposerInputActions {
    /** Capture the current draft cursor and revision for a later insertText call. */
    captureInsertion(): unknown;
    /** Insert text at the captured span; false means the draft changed. */
    insertText(text: string, span: unknown): boolean;
}
/** Standard DSH session-scope hook; only the draft revision is needed here. */
export type UseDraftState = <T>(selector: (state: {
    readonly draftRev: number;
}) => T) => T;
export interface VoiceButtonProps {
    sessionId?: string;
    inputActions: ComposerInputActions;
    useInput?: UseDraftState;
    locked?: boolean;
    onActiveChange?: (active: boolean) => void;
    openSettings?: () => boolean;
    t?: Translate;
}
/**
 * Slot entry wrapper: session-scope slots receive the standard useInput hook
 * from DSH; keep hook order stable while still letting component tests omit it.
 */
export declare function VoiceButton(props: VoiceButtonProps): ReactNode;
