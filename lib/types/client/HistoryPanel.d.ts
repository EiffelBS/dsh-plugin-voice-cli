/** Recent-transcriptions panel opened from the composer microphone cluster. */
import type { CSSProperties, ReactNode, RefObject } from 'react';
import type { TranscriptionHistoryEntry } from './history.ts';
import type { Translate } from './VoiceButton.tsx';
export interface HistoryPanelProps {
    t: Translate;
    entries: readonly TranscriptionHistoryEntry[];
    copiedIndex: number | null;
    confirmClear: boolean;
    style: CSSProperties;
    panelRef: RefObject<HTMLDivElement | null>;
    closeRef: RefObject<HTMLButtonElement | null>;
    onCopy(entry: TranscriptionHistoryEntry, index: number): void;
    onRequestClear(): void;
    onConfirmClear(): void;
    onCancelClear(): void;
    onClose(): void;
}
export declare function HistoryPanel(props: HistoryPanelProps): ReactNode;
