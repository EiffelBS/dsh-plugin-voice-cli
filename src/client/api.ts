/** Same-origin browser client for the /api/voice-cli Host routes. */
import {
  API_PREFIX,
  isApiError,
  type CliDetectOutcome,
  type ConfigSaveRequest,
  type NativeProgramPick,
  type PickerListing,
  type VoiceCliStatus,
} from '../protocol.ts'

export class ApiFailure extends Error {
  readonly code: string
  readonly status: number

  constructor(code: string, status = 0, message?: string) {
    super(message ?? code)
    this.name = 'ApiFailure'
    this.code = code
    this.status = status
  }
}

async function payloadOf(response: Response): Promise<Record<string, unknown> | undefined> {
  try {
    const text = await response.text()
    if (text.trim() === '') return undefined
    const parsed: unknown = JSON.parse(text)
    return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : undefined
  } catch {
    return undefined
  }
}

function failureOf(response: Response, payload: Record<string, unknown> | undefined): ApiFailure {
  if (isApiError(payload)) return new ApiFailure(payload.error.code, response.status, payload.error.message)
  if (response.status === 403) return new ApiFailure('forbidden', response.status)
  return new ApiFailure('network', response.status, `request failed with status ${response.status}`)
}

async function fetchOrThrow(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { cache: 'no-store', ...init })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    const aborted = typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError'
    if (aborted) throw error
    throw new ApiFailure('network')
  }
}

/** Read the full preflight/settings status. */
export async function fetchStatus(refresh = false, signal?: AbortSignal): Promise<VoiceCliStatus> {
  const url = `${API_PREFIX}/status${refresh ? '?refresh=1' : ''}`
  const response = await fetchOrThrow(url, { method: 'GET', ...(signal === undefined ? {} : { signal }) })
  const payload = await payloadOf(response)
  if (!response.ok) throw failureOf(response, payload)
  if (payload === undefined || !('settings' in payload) || !('cli' in payload)) {
    throw new ApiFailure('network', response.status)
  }
  return payload as unknown as VoiceCliStatus
}

/** Persist changed fields through the Host's config editor. */
export async function saveSettings(patch: ConfigSaveRequest): Promise<void> {
  const response = await fetchOrThrow(`${API_PREFIX}/config`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(patch),
  })
  const payload = await payloadOf(response)
  if (!response.ok || payload?.ok !== true) throw failureOf(response, payload)
}

/** List one folder level for the in-app audio.cpp program chooser. */
export async function listPickerFiles(path: string): Promise<PickerListing> {
  const response = await fetchOrThrow(`${API_PREFIX}/picker/files`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path }),
  })
  const payload = await payloadOf(response)
  if (!response.ok || payload?.ok !== true || typeof payload.path !== 'string' || !Array.isArray(payload.entries)) {
    throw failureOf(response, payload)
  }
  return payload as unknown as PickerListing
}

/** Ask the local Host to open the operating system's native executable picker. */
export async function pickProgramFile(initialPath: string, title: string): Promise<NativeProgramPick> {
  const response = await fetchOrThrow(`${API_PREFIX}/picker/native`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ initialPath, title }),
  })
  const payload = await payloadOf(response)
  if (!response.ok || payload?.ok !== true) throw failureOf(response, payload)
  if (payload.outcome === 'picked' && typeof payload.path === 'string' && payload.path !== '') {
    return { outcome: 'picked', path: payload.path }
  }
  if (payload.outcome === 'cancelled' || payload.outcome === 'unavailable') return { outcome: payload.outcome }
  throw failureOf(response, payload)
}

/** Ask the Host to search again for a verified audio.cpp program. */
export async function detectCli(): Promise<CliDetectOutcome> {
  const response = await fetchOrThrow(`${API_PREFIX}/cli/detect`, { method: 'POST' })
  const payload = await payloadOf(response)
  if (!response.ok || payload?.ok !== true) throw failureOf(response, payload)
  if (payload.outcome === 'found' && typeof payload.path === 'string' && payload.path !== ''
    && typeof payload.version === 'string' && payload.version !== '') {
    return { outcome: 'found', path: payload.path, version: payload.version }
  }
  if (payload.outcome === 'not-found') return { outcome: 'not-found' }
  throw failureOf(response, payload)
}

/**
 * Ask the Host to synthesize one text locally with the selected reading
 * voice and return the WAV audio as a Blob. The request never leaves this
 * machine: the Host routes it to the local audio.cpp CLI and returns the
 * generated audio bytes (played through a local object URL, never a URL
 * fetch).
 */
export async function speakText(text: string, signal?: AbortSignal): Promise<Blob> {
  const response = await fetchOrThrow(`${API_PREFIX}/speak`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
    ...(signal === undefined ? {} : { signal }),
  })
  if (!response.ok) {
    const payload = await payloadOf(response)
    throw failureOf(response, payload)
  }
  return response.blob()
}

/** Send one 16 kHz mono PCM16 WAV recording and return the transcript. */
export async function transcribeWav(audio: Blob, signal: AbortSignal): Promise<string> {
  const response = await fetchOrThrow(`${API_PREFIX}/transcribe`, {
    method: 'POST',
    headers: { 'content-type': 'audio/wav' },
    body: audio,
    signal,
  })
  const payload = await payloadOf(response)
  if (!response.ok || payload?.ok !== true) throw failureOf(response, payload)
  if (typeof payload.text !== 'string') throw new ApiFailure('network', response.status)
  return payload.text
}

/** Ask the Host to start downloading one package from its computed catalog. */
export async function startDownload(packageId: string): Promise<void> {
  const response = await fetchOrThrow(`${API_PREFIX}/download`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ packageId }),
  })
  const payload = await payloadOf(response)
  if (!response.ok || payload?.ok !== true) throw failureOf(response, payload)
}

/** Ask the Host to stop the active model download. */
export async function cancelDownload(): Promise<boolean> {
  const response = await fetchOrThrow(`${API_PREFIX}/download/cancel`, { method: 'POST' })
  const payload = await payloadOf(response)
  if (!response.ok || payload?.ok !== true) throw failureOf(response, payload)
  return payload.cancelled === true
}

/**
 * Ask the Host to remove one installed model's files. Only the package id
 * travels; the Host resolves and confines the deletion itself. Returns the
 * number of bytes freed.
 */
export async function removeModel(modelId: string): Promise<number> {
  const response = await fetchOrThrow(`${API_PREFIX}/model/remove`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ modelId }),
  })
  const payload = await payloadOf(response)
  if (!response.ok || payload?.ok !== true) throw failureOf(response, payload)
  return typeof payload.freedBytes === 'number' && Number.isFinite(payload.freedBytes) && payload.freedBytes >= 0
    ? payload.freedBytes
    : 0
}

/** Extract a stable failure code from unknown errors thrown by API helpers. */
export function failureCode(error: unknown): string {
  if (error instanceof ApiFailure) return error.code
  if (typeof error === 'object' && error !== null && typeof (error as { code?: unknown }).code === 'string') {
    return (error as { code: string }).code
  }
  return 'network'
}
