/**
 * Quick options popup opened from the composer gear button: immediate
 * speech-model and reading-voice choices on top, the unchanged
 * recent-transcriptions history below, and a link to the full settings page.
 *
 * The choices read the same Host status as the settings page (installed
 * models, effective selections, automatic resolution) and save instantly —
 * these settings are volatile, so a change applies to the next dictation or
 * reading with no restart. Downloading or removing models stays on the full
 * page. While a dictation or a reading is running the caller keeps this
 * popup closed and passes `quickDisabled`, so a choice can never land
 * mid-run; a failed save is reported here, in place, without closing.
 */
import { useId } from 'react'
import type { CSSProperties, MouseEvent as ReactMouseEvent, ReactNode, RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { VoiceCliStatus } from '../protocol.ts'
import type { TranscriptionHistoryEntry } from './history.ts'
import { CheckIcon, CloseIcon, CopyIcon } from './icons.tsx'
import { groupModelsByFamily, modelSelectValue } from './model-selection.ts'
import type { Translate } from './VoiceButton.tsx'

export interface QuickOptionsPanelProps {
  t: Translate
  /** Latest Host status, or null while the first load is in flight or failed. */
  status: VoiceCliStatus | null
  quickLoading: boolean
  quickLoadFailed: boolean
  quickSaving: boolean
  /** Locale key for the save failure to show in the popup, or null. */
  quickSaveErrorKey: string | null
  /** True when opening the full settings page was refused by the shell. */
  quickSettingsFailed: boolean
  /** True while a dictation, a reading, or a lock makes changes unsafe. */
  quickDisabled: boolean
  onSpeechModelChange(modelId: string): void
  onReadingVoiceChange(ttsModelId: string): void
  onTtsVoiceChange(voiceId: string): void
  onRetryStatus(): void
  onOpenFullSettings(): void
  entries: readonly TranscriptionHistoryEntry[]
  copiedIndex: number | null
  confirmClear: boolean
  style: CSSProperties
  panelRef: RefObject<HTMLDivElement | null>
  closeRef: RefObject<HTMLButtonElement | null>
  onCopy(entry: TranscriptionHistoryEntry, index: number): void
  onRequestClear(): void
  onConfirmClear(): void
  onCancelClear(): void
  onClose(): void
}

function formatWhen(at: number): string {
  try {
    return new Date(at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })
  } catch {
    return ''
  }
}

export function QuickOptionsPanel(props: QuickOptionsPanelProps): ReactNode {
  const { t, entries, copiedIndex, confirmClear, style, panelRef, closeRef, status } = props
  const baseId = useId()
  // Mirror the composer's focus rule: a mouse press inside the panel must
  // not pull the caret out of the draft.
  const keepFocus = (event: ReactMouseEvent<HTMLButtonElement>): void => {
    event.preventDefault()
  }
  const selectsDisabled = props.quickDisabled || props.quickSaving || props.quickLoading || status === null || !status.editable
  const modelValue = status === null ? '' : modelSelectValue(status.settings.model, status.models)
  const currentModel = status === null || status.modelId === ''
    ? ''
    : (status.models.find(model => model.id === status.modelId)?.label ?? status.modelId)
  const explicitModelMissing = status !== null && status.settings.model !== '' && status.models.length > 0 && status.modelId === ''
  const ttsModelValue = status === null ? '' : modelSelectValue(status.settings.ttsModel, status.ttsModels)
  const currentTtsModel = status === null || status.ttsModelId === ''
    ? ''
    : (status.ttsModels.find(model => model.id === status.ttsModelId)?.label ?? status.ttsModelId)
  const explicitTtsMissing = status !== null && status.settings.ttsModel !== '' && status.ttsModels.length > 0 && status.ttsModelId === ''
  // Built-in voices of the reading model in effect (explicit when
  // installed, otherwise the automatic pick), exactly like the settings
  // page: the combo only appears when that model declares voices.
  const resolvedTtsModel = status === null
    ? undefined
    : (status.ttsModels.find(model => model.id === status.settings.ttsModel)
      ?? status.ttsModels.find(model => model.id === status.ttsModelId))
  const ttsVoices = resolvedTtsModel?.voices ?? []
  const ttsVoiceValue = status !== null && status.settings.ttsVoice !== '' && ttsVoices.includes(status.settings.ttsVoice)
    ? status.settings.ttsVoice
    : ''
  // Portalled to the body (like the program picker) so the panel escapes
  // the composer subtree's stacking context: shell session/context
  // popovers paint at the root and used to cover this popup.
  return createPortal(
    <div
      ref={panelRef}
      className="vc-historyPanel vc-quickPanel"
      style={style}
      role="dialog"
      aria-label={t('quickOptions')}
    >
      <div className="vc-historyHead">
        <span className="vc-historyTitle">{t('quickOptions')}</span>
        <button
          ref={closeRef}
          type="button"
          className="vc-round vc-historyClose"
          aria-label={t('dismiss')}
          title={t('dismiss')}
          onMouseDown={keepFocus}
          onClick={props.onClose}
        >
          <CloseIcon size={13} />
        </button>
      </div>

      <div className="vc-quickSection">
        {status === null && props.quickLoading && (
          <p className="vc-quickLoading" role="status">
            <span className="vc-spinner" aria-hidden="true" />
            <span>{t('settings.loading')}</span>
          </p>
        )}
        {status === null && props.quickLoadFailed && !props.quickLoading && (
          <>
            <p className="vc-errorText" role="alert">{t('settings.loadError')}</p>
            <div className="vc-quickRetry">
              <button
                type="button"
                className="vc-secondary"
                onMouseDown={keepFocus}
                onClick={props.onRetryStatus}
              >{t('settings.retry')}</button>
            </div>
          </>
        )}
        {status !== null && (
          <>
            <div className="vc-quickField">
              <label className="vc-quickLabel" htmlFor={`${baseId}-model`}>{t('settings.modelLabel')}</label>
              <select
                id={`${baseId}-model`}
                className="vc-select"
                value={modelValue}
                aria-busy={props.quickSaving || undefined}
                disabled={selectsDisabled || status.models.length === 0}
                onChange={(event) => props.onSpeechModelChange(event.target.value)}
              >
                <option value="">{t('settings.modelAuto')}</option>
                {groupModelsByFamily(status.models).map(group => (
                  <optgroup key={group.family} label={group.familyName}>
                    {group.models.map(model => (
                      <option key={model.id} value={model.id}>{model.label}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {explicitModelMissing && <p className="vc-errorText">{t('quickModelMissing')}</p>}
              {status.models.length === 0 && <p className="vc-help">{t('quickModelNone')}</p>}
              {status.autoModel && currentModel !== '' && (
                <p className="vc-help">{t('settings.modelAutoCurrent', { model: currentModel })}</p>
              )}
            </div>
            <div className="vc-quickField">
              <label className="vc-quickLabel" htmlFor={`${baseId}-tts-model`}>{t('settings.readingVoiceLabel')}</label>
              <select
                id={`${baseId}-tts-model`}
                className="vc-select"
                value={ttsModelValue}
                aria-busy={props.quickSaving || undefined}
                disabled={selectsDisabled || status.ttsModels.length === 0}
                onChange={(event) => props.onReadingVoiceChange(event.target.value)}
              >
                <option value="">{t('settings.readingVoiceAuto')}</option>
                {groupModelsByFamily(status.ttsModels).map(group => (
                  <optgroup key={group.family} label={group.familyName}>
                    {group.models.map(model => (
                      <option key={model.id} value={model.id}>{model.label}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {explicitTtsMissing && <p className="vc-errorText">{t('quickReadingVoiceMissing')}</p>}
              {status.ttsModels.length === 0 && <p className="vc-help">{t('quickReadingVoiceNone')}</p>}
              {status.ttsAutoModel && currentTtsModel !== '' && (
                <p className="vc-help">{t('settings.readingVoiceAutoCurrent', { model: currentTtsModel })}</p>
              )}
            </div>
            {ttsVoices.length > 0 && (
              <div className="vc-quickField">
                <label className="vc-quickLabel" htmlFor={`${baseId}-tts-voice`}>{t('settings.voiceLabel')}</label>
                <select
                  id={`${baseId}-tts-voice`}
                  className="vc-select"
                  value={ttsVoiceValue}
                  aria-busy={props.quickSaving || undefined}
                  disabled={selectsDisabled}
                  onChange={(event) => props.onTtsVoiceChange(event.target.value)}
                >
                  <option value="">{t('settings.voiceAuto')}</option>
                  {ttsVoices.map(voice => (
                    <option key={voice} value={voice}>{voice}</option>
                  ))}
                </select>
              </div>
            )}
            {!status.editable && <p className="vc-help">{t('settings.readOnly')}</p>}
            {props.quickSaving && <p className="vc-help" role="status">{t('settings.saving')}</p>}
            {props.quickSaveErrorKey !== null && (
              <p className="vc-errorText" role="alert">{t(props.quickSaveErrorKey)}</p>
            )}
            {props.quickSettingsFailed && (
              <p className="vc-errorText" role="alert">{t('setupManual')}</p>
            )}
            {props.quickLoadFailed && (
              <>
                <p className="vc-errorText" role="alert">{t('settings.loadError')}</p>
                <div className="vc-quickRetry">
                  <button
                    type="button"
                    className="vc-secondary"
                    onMouseDown={keepFocus}
                    onClick={props.onRetryStatus}
                  >{t('settings.retry')}</button>
                </div>
              </>
            )}
          </>
        )}
      </div>

      <div className="vc-quickHistory">
        <div className="vc-historyHead">
          <span className="vc-historyTitle">{t('history')}</span>
        </div>
        {entries.length === 0 ? (
          <p className="vc-historyEmpty">{t('historyEmpty')}</p>
        ) : (
          <>
            <p className="vc-historyLocal">{t('historyLocal')}</p>
            <ul className="vc-historyList">
              {entries.map((entry, index) => {
                const copied = copiedIndex === index
                return (
                  <li key={`${entry.at}:${index}`} className="vc-historyItem">
                    <button
                      type="button"
                      className="vc-historyRow"
                      aria-label={t('historyCopy')}
                      title={t('historyCopy')}
                      data-copied={copied ? 'true' : undefined}
                      onMouseDown={keepFocus}
                      onClick={() => props.onCopy(entry, index)}
                    >
                      <span className="vc-historyText">{entry.text}</span>
                      <span className="vc-historyMeta">
                        {copied
                          ? (
                            <>
                              <CheckIcon size={12} />
                              <span>{t('historyCopied')}</span>
                            </>
                          )
                          : formatWhen(entry.at)}
                      </span>
                      <span className="vc-historyCopyIcon" aria-hidden="true">
                        {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <div className="vc-historyFoot">
              {confirmClear ? (
                <>
                  <button
                    type="button"
                    className="vc-primary"
                    onMouseDown={keepFocus}
                    onClick={props.onConfirmClear}
                  >{t('historyClearConfirm')}</button>
                  <button
                    type="button"
                    className="vc-secondary"
                    onMouseDown={keepFocus}
                    onClick={props.onCancelClear}
                  >{t('cancel')}</button>
                </>
              ) : (
                <button
                  type="button"
                  className="vc-ghost vc-historyClear"
                  onMouseDown={keepFocus}
                  onClick={props.onRequestClear}
                >{t('historyClear')}</button>
              )}
            </div>
          </>
        )}
      </div>

      <div className="vc-quickFoot">
        <button
          type="button"
          className="vc-linkAction"
          onMouseDown={keepFocus}
          onClick={props.onOpenFullSettings}
        >{t('quickOpenFullSettings')}</button>
      </div>
    </div>,
    document.body,
  )
}
