import type { ReactNode } from 'react';
import type { Translate } from './VoiceButton.tsx';
export interface ListenMessageButtonProps {
    /** Durable id of the finalized assistant message (unused: the text is resolved from the rendered message). */
    messageId?: string;
    /** Session owning the conversation, from the slot's standard props; the automatic reading is keyed by it. */
    sessionId?: string;
    openSettings?: () => boolean;
    t?: Translate;
}
export declare function ListenMessageButton(props: ListenMessageButtonProps): ReactNode;
