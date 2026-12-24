import type { ReactNode } from 'react';
import type { Translate } from './VoiceButton.tsx';
export interface SettingsPageProps {
    t?: Translate;
    view?: string;
    /** Active DSH locale id, used for native language names. */
    getLocaleId?: () => string;
    /** Open DSH's built-in keyboard shortcuts dialog; returns whether it was opened. */
    openShortcuts?: () => boolean;
    /** DSH's adaptive directory picker rendered by the slot renderer. */
    renderFactorySlot?: RenderDirectoryPicker;
    /** Whether DSH registered its adaptive directory picker factory. */
    canBrowseDirectories?: () => boolean;
    /**
     * Open a new DSH session with `prompt` as its unsent draft, for a guided
     * prerequisite installation. Returns false when this DSH composition has
     * no session opener; the settings page then offers the same prompt as
     * copyable text instead of a dead button.
     */
    startGuidedSession?: (prompt: string) => boolean;
}
/**
 * Human-readable byte size for model footprints and free space: the number
 * a person decides with, shown with its unit. Binary units, one decimal.
 */
export declare function formatByteSize(bytes: number, localeId: string): string;
/** Owner conversation passed to DSH's `directory.browser` Component Factory. */
export interface DirectoryPickerOwnerProps {
    open: boolean;
    busy: boolean;
    onPicked: (path: string) => void;
    onCancel: () => void;
    onError: (message: string) => void;
}
export type RenderDirectoryPicker = (name: 'directory.browser', props: DirectoryPickerOwnerProps, options?: {
    fallback?: ReactNode;
}) => ReactNode;
/** Render the plugin's own settings card in the Plugins page bundle detail view. */
export declare function SettingsPage(props: SettingsPageProps): ReactNode;
