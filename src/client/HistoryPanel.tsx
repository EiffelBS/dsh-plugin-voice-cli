/** Recent-transcriptions panel opened from the composer microphone cluster. */
import type { CSSProperties, MouseEvent as ReactMouseEvent, ReactNode, RefObject } from 'react'
import type { TranscriptionHistoryEntry } from './history.ts'
import { CheckIcon, CloseIcon, CopyIcon } from './icons.tsx'
import type { Translate } from './VoiceButton.tsx'

export interface HistoryPanelProps {
  t: Translate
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

export function HistoryPanel(props: HistoryPanelProps): ReactNode {
  const { t, entries, copiedIndex, confirmClear, style, panelRef, closeRef } = props
  // Mirror the composer's focus rule: a mouse press inside the panel must
  // not pull the caret out of the draft.
  const keepFocus = (event: ReactMouseEvent<HTMLButtonElement>): void => {
    event.preventDefault()
  }
  return (
    <div
      ref={panelRef}
      className="vc-historyPanel"
      style={style}
      role="dialog"
      aria-label={t('history')}
    >
      <div className="vc-historyHead">
        <span className="vc-historyTitle">{t('history')}</span>
        <button
          ref={closeRef}
          type="button"
          className="vc-round vc-historyClose"
          aria-label={t('historyClose')}
          title={t('historyClose')}
          onMouseDown={keepFocus}
          onClick={props.onClose}
        >
          <CloseIcon size={13} />
        </button>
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
  )
}
