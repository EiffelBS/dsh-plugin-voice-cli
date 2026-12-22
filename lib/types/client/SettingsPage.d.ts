import type { ReactNode } from 'react';
import type { Translate } from './VoiceButton.tsx';
export interface SettingsPageProps {
    t?: Translate;
    view?: string;
    /** Active DSH locale id, used for native language names. */
    getLocaleId?: () => string;
    /** Open DSH's built-in keyboard shortcuts dialog; returns whether it was opened. */
    openShortcuts?: () => boolean;
}
/** Render the plugin's own settings card in the Plugins page bundle detail view. */
export declare function SettingsPage(props: SettingsPageProps): ReactNode;
