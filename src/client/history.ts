/** Local, bounded history of finished transcriptions (this browser only, never uploaded). */

export interface TranscriptionHistoryEntry {
  readonly text: string
  readonly at: number
}

export interface HistoryStorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const TRANSCRIPTION_HISTORY_LIMIT = 20
export const TRANSCRIPTION_HISTORY_KEY = 'dsh-plugin-voice-cli:transcriptions:v1'

let memoryEntries: TranscriptionHistoryEntry[] = []

function defaultStorage(): HistoryStorageLike | undefined {
  try {
    if (typeof window === 'undefined') return undefined
    return window.localStorage
  } catch {
    return undefined
  }
}

function sanitize(parsed: unknown): TranscriptionHistoryEntry[] {
  if (!Array.isArray(parsed)) return []
  const entries: TranscriptionHistoryEntry[] = []
  for (const candidate of parsed) {
    if (typeof candidate !== 'object' || candidate === null) continue
    const { text, at } = candidate as { text?: unknown; at?: unknown }
    if (typeof text !== 'string' || text.trim() === '') continue
    if (typeof at !== 'number' || !Number.isFinite(at)) continue
    entries.push({ text, at })
    if (entries.length >= TRANSCRIPTION_HISTORY_LIMIT) break
  }
  return entries
}

/** Read the stored history, newest first. Storage stays authoritative when it answers; the in-memory copy only covers unavailable storage. */
export function loadHistory(storage: HistoryStorageLike | undefined = defaultStorage()): TranscriptionHistoryEntry[] {
  if (storage !== undefined) {
    try {
      const raw = storage.getItem(TRANSCRIPTION_HISTORY_KEY)
      memoryEntries = raw !== null ? sanitize(safeParse(raw)) : []
      return [...memoryEntries]
    } catch {
      /* fall through to the in-memory copy */
    }
  }
  return [...memoryEntries]
}

function safeParse(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return undefined
  }
}

function saveHistory(entries: readonly TranscriptionHistoryEntry[], storage: HistoryStorageLike | undefined): void {
  memoryEntries = [...entries]
  if (storage === undefined) return
  try {
    storage.setItem(TRANSCRIPTION_HISTORY_KEY, JSON.stringify(memoryEntries))
  } catch {
    /* private mode or full storage: the history stays in memory for this session */
  }
}

/**
 * Remember one finished transcription. Consecutive duplicates only refresh
 * their date, and the list never grows past the bound.
 */
export function addToHistory(
  text: string,
  storage: HistoryStorageLike | undefined = defaultStorage(),
  now: number = Date.now(),
): TranscriptionHistoryEntry[] {
  const trimmed = text.trim()
  const current = loadHistory(storage)
  if (trimmed === '') return current
  const entry: TranscriptionHistoryEntry = { text: trimmed, at: now }
  const next = current[0]?.text === trimmed
    ? [entry, ...current.slice(1)]
    : [entry, ...current]
  const bounded = next.slice(0, TRANSCRIPTION_HISTORY_LIMIT)
  saveHistory(bounded, storage)
  return bounded
}

/** Forget every stored transcription, in storage and in memory alike. */
export function clearHistory(storage: HistoryStorageLike | undefined = defaultStorage()): void {
  memoryEntries = []
  if (storage === undefined) return
  try {
    storage.removeItem(TRANSCRIPTION_HISTORY_KEY)
  } catch {
    /* the in-memory copy is already clear */
  }
}
