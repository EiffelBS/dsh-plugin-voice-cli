import type { ReactNode } from 'react';
import { type UseChatLike, type UseSessionLike } from './assistant-auto-read.ts';
/**
 * Fixed position for the quick-options popup, clamped so the whole panel
 * stays inside the viewport: horizontally against either edge, and
 * vertically so its top (combos first) never leaves the screen even when
 * the composer button sits high in the window.
 */
export declare function quickPanelPosition(buttonRect: {
    readonly right: number;
    readonly top: number;
}, viewport: {
    readonly width: number;
    readonly height: number;
}): {
    left: number;
    bottom: number;
};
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
    /** Standard chat-store selector hook; drives the automatic assistant-reply reading. */
    useChat?: UseChatLike;
    /** Standard session selector hook; its open state gates the finalization observer. */
    useSession?: UseSessionLike;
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
