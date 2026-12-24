/**
 * Model-choice rules shared by the settings page and the composer's quick
 * options popup.
 *
 * Both surfaces read the same Host status (`models`, `ttsModels`, and the
 * effective selections `modelId`/`ttsModelId` with their automatic flags), so
 * the grouping, the "Automatic" value, and the dependent resets (dictation
 * language, reading voice/language) live here exactly once. The settings page
 * applies a patch to its unsaved draft; the popup sends the same patch as an
 * immediate save.
 */
import type { ConfigSaveRequest, ModelView, VoiceCliStatus } from '../protocol.ts';
export interface ModelGroup {
    family: string;
    familyName: string;
    models: ModelView[];
}
/** Group installed models by family, preserving the catalog order. */
export declare function groupModelsByFamily(models: readonly ModelView[]): ModelGroup[];
/**
 * Select value for a model picker: the explicitly chosen model when it is
 * installed, otherwise '' (the "Automatic" entry, whose resolution the Host
 * status already reports through the effective id).
 */
export declare function modelSelectValue(chosenId: string, models: readonly ModelView[]): string;
/**
 * Save patch for choosing a speech-recognition model. A stored dictation
 * language the newly resolved model cannot accept falls back to automatic,
 * exactly as on the settings page.
 */
export declare function speechModelPatch(status: VoiceCliStatus, modelId: string, language?: string): ConfigSaveRequest;
/**
 * Save patch for choosing a reading voice. Stored built-in voice or reading
 * language values the newly resolved model does not declare fall back to the
 * model's own defaults, exactly as on the settings page.
 */
export declare function readingVoicePatch(status: VoiceCliStatus, ttsModelId: string, voice?: string, language?: string): ConfigSaveRequest;
