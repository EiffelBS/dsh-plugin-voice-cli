import type { ReactNode } from 'react';
import type { Translate } from './VoiceButton.tsx';
export interface ProgramPickerProps {
    t: Translate;
    /** Current configured program or its folder; the Host resolves to a folder. */
    initialPath?: string;
    onPick: (path: string) => void;
    onClose: () => void;
}
/**
 * Modal folder-and-file browser for the audio.cpp CLI. Only folders and
 * executable candidates are listed; the executable itself is selected here
 * instead of asking the operator to pick its containing folder.
 * @param props - translator, initial program path, and pick/close callbacks.
 * @returns a document-body portalled modal dialog.
 */
export declare function ProgramPicker({ t, initialPath, onPick, onClose }: ProgramPickerProps): ReactNode;
