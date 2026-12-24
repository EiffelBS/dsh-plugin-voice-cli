import type { ReactNode } from 'react';
import type { Translate } from './VoiceButton.tsx';
export interface ListenMessageButtonProps {
    /** Durable id of the finalized assistant message (unused: the text is resolved from the rendered message). */
    messageId?: string;
    openSettings?: () => boolean;
    t?: Translate;
}
export declare function ListenMessageButton(props: ListenMessageButtonProps): ReactNode;
