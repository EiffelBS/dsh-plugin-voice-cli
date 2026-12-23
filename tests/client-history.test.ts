import { beforeEach, describe, expect, it } from 'vitest'
import {
  addToHistory,
  clearHistory,
  loadHistory,
  TRANSCRIPTION_HISTORY_KEY,
  TRANSCRIPTION_HISTORY_LIMIT,
  type HistoryStorageLike,
} from '../src/client/history.ts'

function memoryStorage(): HistoryStorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value) },
    removeItem: (key) => { data.delete(key) },
  }
}

beforeEach(() => {
  clearHistory(undefined)
})

describe('transcription history storage', () => {
  it('stores newest first and survives a reload through the same storage', () => {
    const storage = memoryStorage()
    addToHistory('premier texte', storage, 1000)
    const next = addToHistory('deuxième texte', storage, 2000)
    expect(next.map(entry => entry.text)).toEqual(['deuxième texte', 'premier texte'])
    expect(loadHistory(storage).map(entry => entry.at)).toEqual([2000, 1000])
    expect(JSON.parse(storage.data.get(TRANSCRIPTION_HISTORY_KEY) ?? '[]')).toHaveLength(2)
  })

  it('bounds the history to the newest entries', () => {
    const storage = memoryStorage()
    for (let index = 0; index < TRANSCRIPTION_HISTORY_LIMIT + 5; index += 1) {
      addToHistory(`texte ${index}`, storage, index)
    }
    const entries = loadHistory(storage)
    expect(entries).toHaveLength(TRANSCRIPTION_HISTORY_LIMIT)
    expect(entries[0]?.text).toBe(`texte ${TRANSCRIPTION_HISTORY_LIMIT + 4}`)
    expect(entries.at(-1)?.text).toBe('texte 5')
  })

  it('refreshes the date instead of duplicating a consecutive repeat', () => {
    const storage = memoryStorage()
    addToHistory('même texte', storage, 1000)
    addToHistory('même texte', storage, 3000)
    addToHistory('autre texte', storage, 4000)
    const refreshed = addToHistory('autre texte', storage, 5000)
    expect(refreshed).toEqual([
      { text: 'autre texte', at: 5000 },
      { text: 'même texte', at: 3000 },
    ])
  })

  it('ignores blank transcriptions', () => {
    const storage = memoryStorage()
    expect(addToHistory('   ', storage, 1000)).toEqual([])
    expect(storage.data.has(TRANSCRIPTION_HISTORY_KEY)).toBe(false)
  })

  it('reads corrupt storage as an empty history and drops malformed entries', () => {
    const storage = memoryStorage()
    storage.data.set(TRANSCRIPTION_HISTORY_KEY, 'pas du json')
    expect(loadHistory(storage)).toEqual([])
    storage.data.set(TRANSCRIPTION_HISTORY_KEY, JSON.stringify([
      { text: 'valide', at: 42 },
      { text: '', at: 43 },
      { text: 'sans date' },
      { text: 12, at: 44 },
      'rien',
      null,
    ]))
    expect(loadHistory(storage)).toEqual([{ text: 'valide', at: 42 }])
  })

  it('clears storage completely and stays cleared', () => {
    const storage = memoryStorage()
    addToHistory('à oublier', storage, 1000)
    clearHistory(storage)
    expect(storage.data.has(TRANSCRIPTION_HISTORY_KEY)).toBe(false)
    expect(loadHistory(storage)).toEqual([])
    expect(addToHistory('neuf', storage, 2000)).toEqual([{ text: 'neuf', at: 2000 }])
  })

  it('keeps working in memory when storage throws', () => {
    const broken: HistoryStorageLike = {
      getItem: () => { throw new Error('unavailable') },
      setItem: () => { throw new Error('quota') },
      removeItem: () => { throw new Error('unavailable') },
    }
    expect(addToHistory('en mémoire', broken, 1000)).toEqual([{ text: 'en mémoire', at: 1000 }])
    expect(loadHistory(broken)).toEqual([{ text: 'en mémoire', at: 1000 }])
    clearHistory(broken)
    expect(loadHistory(broken)).toEqual([])
  })
})
