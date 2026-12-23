/** Local, bounded history of finished transcriptions (this browser only, never uploaded). */
export interface TranscriptionHistoryEntry {
    readonly text: string;
    readonly at: number;
}
export interface HistoryStorageLike {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}
export declare const TRANSCRIPTION_HISTORY_LIMIT = 20;
export declare const TRANSCRIPTION_HISTORY_KEY = "dsh-plugin-voice-cli:transcriptions:v1";
/** Read the stored history, newest first. Storage stays authoritative when it answers; the in-memory copy only covers unavailable storage. */
export declare function loadHistory(storage?: HistoryStorageLike | undefined): TranscriptionHistoryEntry[];
/**
 * Remember one finished transcription. Consecutive duplicates only refresh
 * their date, and the list never grows past the bound.
 */
export declare function addToHistory(text: string, storage?: HistoryStorageLike | undefined, now?: number): TranscriptionHistoryEntry[];
/** Forget every stored transcription, in storage and in memory alike. */
export declare function clearHistory(storage?: HistoryStorageLike | undefined): void;
