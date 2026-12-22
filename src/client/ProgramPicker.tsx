/** In-app chooser for selecting the audio.cpp executable file. */
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { PickerEntry, PickerListing } from '../protocol.ts'
import { listPickerFiles } from './api.ts'
import { CloseIcon, FileIcon, FolderIcon } from './icons.tsx'
import type { Translate } from './VoiceButton.tsx'

export interface ProgramPickerProps {
  t: Translate
  /** Current configured program or its folder; the Host resolves to a folder. */
  initialPath?: string
  onPick: (path: string) => void
  onClose: () => void
}

function activeRootPath(listing: PickerListing): string {
  const lower = listing.path.toLowerCase()
  return listing.roots.find(root => lower.startsWith(root.path.toLowerCase()))?.path ?? listing.roots[0]?.path ?? ''
}

/**
 * Modal folder-and-file browser for the audio.cpp CLI. Only folders and
 * executable candidates are listed; the executable itself is selected here
 * instead of asking the operator to pick its containing folder.
 * @param props - translator, initial program path, and pick/close callbacks.
 * @returns a document-body portalled modal dialog.
 */
export function ProgramPicker({ t, initialPath = '', onPick, onClose }: ProgramPickerProps): ReactNode {
  const [listing, setListing] = useState<PickerListing | null>(null)
  const [pathInput, setPathInput] = useState(initialPath)
  const [selected, setSelected] = useState<PickerEntry | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const dialog = useRef<HTMLDivElement>(null)
  const requestId = useRef(0)
  const titleId = useId()

  const load = useCallback(async (requested: string): Promise<void> => {
    const id = ++requestId.current
    setLoading(true)
    setError(false)
    try {
      const next = await listPickerFiles(requested)
      if (id !== requestId.current) return
      setListing(next)
      setPathInput(next.path)
      setSelected(null)
    } catch {
      if (id === requestId.current) setError(true)
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    void load(initialPath)
    dialog.current?.focus()
    return () => { previous?.focus() }
  }, [initialPath, load])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const root = dialog.current
      if (root === null) return
      const focusable = [...root.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled)')]
        .filter(element => element.getClientRects().length > 0)
      if (focusable.length === 0) {
        event.preventDefault()
        root.focus()
        return
      }
      const first = focusable[0]!
      const last = focusable[focusable.length - 1]!
      const active = document.activeElement
      if (event.shiftKey) {
        if (active === first || !root.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last || !root.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => { document.removeEventListener('keydown', onKeyDown, true) }
  }, [onClose])

  const submitPath = (): void => {
    const value = pathInput.trim()
    if (value !== '' && !loading) void load(value)
  }

  const activeRoot = listing === null ? '' : activeRootPath(listing)
  const canChoose = selected !== null && !loading
  const showEmpty = listing !== null && listing.entries.length === 0

  return createPortal(
    <div
      className="vc-pickerOverlay"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <div
        ref={dialog}
        className="vc-pickerDialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-shortcut-modal="voice-cli-program-picker"
      >
        <div className="vc-pickerHeader">
          <h3 id={titleId} className="vc-pickerTitle">{t('filePicker.title')}</h3>
          <button type="button" className="vc-iconButton" aria-label={t('dismiss')} title={t('dismiss')} onClick={onClose}>
            <CloseIcon size={14} />
          </button>
        </div>
        <div className="vc-pickerPathRow">
          <input
            className="vc-input"
            type="text"
            value={pathInput}
            aria-label={t('filePicker.pathLabel')}
            title={t('filePicker.pathLabel')}
            onChange={(event) => setPathInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                submitPath()
              }
            }}
            disabled={loading && listing === null}
            spellCheck={false}
            autoComplete="off"
          />
          <button
            type="button"
            className="vc-iconButton"
            aria-label={t('filePicker.up')}
            title={t('filePicker.up')}
            onClick={() => { if (listing?.parent) void load(listing.parent) }}
            disabled={loading || !listing?.parent}
          >
            <span className="vc-arrowGlyph" aria-hidden="true">↑</span>
          </button>
          {listing !== null && listing.roots.length > 1 && (
            <select
              className="vc-select vc-pickerDrive"
              aria-label={t('filePicker.drive')}
              value={activeRoot}
              onChange={(event) => { void load(event.target.value) }}
              disabled={loading}
            >
              {listing.roots.map(root => <option key={root.path} value={root.path}>{root.name}</option>)}
            </select>
          )}
        </div>
        <div className="vc-pickerScroll">
          {loading && listing === null && (
            <p className="vc-pickerEmpty" role="status">{t('filePicker.loading')}</p>
          )}
          {error && listing === null && (
            <div className="vc-pickerEmpty">
              <p className="vc-errorText" role="alert">{t('filePicker.loadError')}</p>
              <button type="button" className="vc-secondary" onClick={() => { void load(pathInput) }}>
                {t('settings.retry')}
              </button>
            </div>
          )}
          {showEmpty && !error && (
            <p className="vc-pickerEmpty">{loading ? t('filePicker.loading') : t('filePicker.empty')}</p>
          )}
          {listing !== null && listing.entries.length > 0 && (
            <ul className="vc-fileList">
              {listing.entries.map(entry => (
                <li key={entry.path}>
                  <button
                    type="button"
                    className="vc-fileRow"
                    data-kind={entry.kind}
                    aria-pressed={entry.kind === 'file' ? selected?.path === entry.path : undefined}
                    onClick={() => {
                      if (entry.kind === 'directory') void load(entry.path)
                      else setSelected(entry)
                    }}
                    onDoubleClick={() => { if (entry.kind === 'file') onPick(entry.path) }}
                    disabled={loading}
                  >
                    {entry.kind === 'directory' ? <FolderIcon size={15} /> : <FileIcon size={15} />}
                    <span className="vc-fileName">{entry.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {listing !== null && listing.truncated && <p className="vc-help vc-pickerNotice">{t('filePicker.truncated')}</p>}
        {error && listing !== null && <p className="vc-errorText vc-pickerNotice" role="alert">{t('filePicker.loadError')}</p>}
        <div className="vc-pickerFooter">
          <button type="button" className="vc-secondary" onClick={onClose}>{t('cancel')}</button>
          <button type="button" className="vc-primary" onClick={() => { if (canChoose && selected) onPick(selected.path) }} disabled={!canChoose}>
            {t('filePicker.choose')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
