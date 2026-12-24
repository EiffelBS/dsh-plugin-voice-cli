import type { ReactNode } from 'react';
import { type UseChatLike, type UseSessionLike } from './assistant-auto-read.ts';
export interface AssistantFinalizationObserverProps {
    sessionId?: string;
    useChat: UseChatLike;
    useSession: UseSessionLike;
}
export declare function AssistantFinalizationObserver(props: AssistantFinalizationObserverProps): ReactNode;
