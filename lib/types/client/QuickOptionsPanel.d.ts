import type { CSSProperties, ReactNode, RefObject } from 'react';
import type { VoiceCliStatus } from '../protocol.ts';
import type { TranscriptionHistoryEntry } from './history.ts';
import type { Translate } from './VoiceButton.tsx';
export interface QuickOptionsPanelProps {
    t: Translate;
    /** Latest Host status, or null while the first load is in flight or failed. */
    status: VoiceCliStatus | null;
    quickLoading: boolean;
    quickLoadFailed: boolean;
    quickSaving: boolean;
    /** Locale key for the save failure to show in the popup, or null. */
    quickSaveErrorKey: string | null;
    /** True when opening the full settings page was refused by the shell. */
    quickSettingsFailed: boolean;
    /** True while a dictation, a reading, or a lock makes changes unsafe. */
    quickDisabled: boolean;
    onSpeechModelChange(modelId: string): void;
    onReadingVoiceChange(ttsModelId: string): void;
    onTtsVoiceChange(voiceId: string): void;
    onRetryStatus(): void;
    onOpenFullSettings(): void;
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
export declare function QuickOptionsPanel(props: QuickOptionsPanelProps): ReactNode;
