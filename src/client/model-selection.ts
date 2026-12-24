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
import type { ConfigSaveRequest, ModelView, VoiceCliStatus } from '../protocol.ts'

export interface ModelGroup {
  family: string
  familyName: string
  models: ModelView[]
}

/** Group installed models by family, preserving the catalog order. */
export function groupModelsByFamily(models: readonly ModelView[]): ModelGroup[] {
  const groups = new Map<string, ModelGroup>()
  for (const model of models) {
    let group = groups.get(model.family)
    if (group === undefined) {
      group = { family: model.family, familyName: model.familyName, models: [] }
      groups.set(model.family, group)
    }
    group.models.push(model)
  }
  return [...groups.values()]
}

/**
 * Select value for a model picker: the explicitly chosen model when it is
 * installed, otherwise '' (the "Automatic" entry, whose resolution the Host
 * status already reports through the effective id).
 */
export function modelSelectValue(chosenId: string, models: readonly ModelView[]): string {
  return models.some(model => model.id === chosenId) ? chosenId : ''
}

/** The model a choice resolves to: the explicit pick, or the automatic pick. */
function resolvedModel(
  models: readonly ModelView[],
  chosenId: string,
  effectiveId: string,
  automatic: boolean,
): ModelView | undefined {
  if (chosenId !== '') return models.find(model => model.id === chosenId)
  return automatic ? models.find(model => model.id === effectiveId) : undefined
}

/**
 * Save patch for choosing a speech-recognition model. A stored dictation
 * language the newly resolved model cannot accept falls back to automatic,
 * exactly as on the settings page.
 */
export function speechModelPatch(status: VoiceCliStatus, modelId: string, language: string = status.settings.language): ConfigSaveRequest {
  const patch: ConfigSaveRequest = { model: modelId }
  const next = resolvedModel(status.models, modelId, status.modelId, status.autoModel)
  const languages = next?.acceptsLanguage ? next.languages : []
  if (language !== 'auto' && !languages.includes(language)) patch.language = 'auto'
  return patch
}

/**
 * Save patch for choosing a reading voice. Stored built-in voice or reading
 * language values the newly resolved model does not declare fall back to the
 * model's own defaults, exactly as on the settings page.
 */
export function readingVoicePatch(
  status: VoiceCliStatus,
  ttsModelId: string,
  voice: string = status.settings.ttsVoice,
  language: string = status.settings.ttsLanguage,
): ConfigSaveRequest {
  const patch: ConfigSaveRequest = { ttsModel: ttsModelId }
  const next = resolvedModel(status.ttsModels, ttsModelId, status.ttsModelId, status.ttsAutoModel)
  if (voice !== '' && !(next?.voices.includes(voice) ?? false)) patch.ttsVoice = ''
  if (language !== 'auto' && language !== ''
    && (next?.languages.length ?? 0) > 0
    && !(next?.languages.includes(language) ?? false)) {
    patch.ttsLanguage = 'auto'
  }
  return patch
}
