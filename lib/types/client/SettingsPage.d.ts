import type { ReactNode } from 'react';
import type { Translate } from './VoiceButton.tsx';
export interface SettingsPageProps {
    t?: Translate;
    view?: string;
    /** Active DSH locale id, used for native language names. */
    getLocaleId?: () => string;
}
/** Render the plugin's own settings card in the Plugins page bundle detail view. */
export declare function SettingsPage(props: SettingsPageProps): ReactNode;
