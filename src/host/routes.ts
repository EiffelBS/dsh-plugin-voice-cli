/** HTTP routes exposed by the Host plugin under /api/voice-cli. */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isAbsolute } from 'node:path'
import {
  API_PREFIX,
  MAX_PATH_LENGTH,
  MAX_TTS_AUDIO_BYTES,
  MAX_TTS_TEXT_CHARS,
  MAX_UPLOAD_BYTES,
  type ConfigSaveRequest,
  type SpeakRequest,
  type VoiceCliErrorCode,
} from '../protocol.ts'
import { parseSettingsPatch } from './config.ts'
import { VoiceCliError } from './errors.ts'
import { listPickerDirectory } from './files.ts'
import { isTrustedLocalRequest } from './guard.ts'
import { BodyTooLargeError, readJsonBody, readRequestBody, writeApiError, writeJson } from './http.ts'
import { pickNativeProgramFile } from './native-file-picker.ts'
import type { VoiceCliService } from './service.ts'

/** Minimal route shape accepted by the DSH WebServer register() call. */
export interface RouteDefinition {
  kind: 'exact'
  path: string
  auth: 'anonymous'
  handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>
}

/** Persistence callback implemented in the Host entry through ctx.configEditor. */
export type SaveSettings = (patch: ConfigSaveRequest) => Promise<void>

function errorStatus(code: VoiceCliErrorCode): number {
  switch (code) {
    case 'invalid-request':
    case 'invalid-audio':
    case 'audio-too-long':
    case 'text-too-long':
      return 400
    case 'forbidden':
      return 403
    case 'unknown-package':
      return 404
    case 'method-not-allowed':
      return 405
    case 'request-too-large':
      return 413
    case 'empty':
      return 422
    case 'busy':
    case 'download-busy':
    case 'insufficient-disk-space':
    case 'model-active':
    case 'config-save-failed':
      return 409
    case 'cancelled':
      return 499
    case 'timeout':
      return 504
    case 'internal':
      return 500
    default:
      return 503
  }
}

function methodNotAllowed(res: ServerResponse, allow: string): void {
  writeApiError(res, 405, 'method-not-allowed', { allow })
}

function guard(req: IncomingMessage, res: ServerResponse): boolean {
  if (isTrustedLocalRequest(req)) return true
  writeApiError(res, 403, 'forbidden')
  return false
}

/**
 * Build the exact routes. Each handler owns its response lifecycle and
 * relies on the plugin's local browser fence rather than DSH peer auth.
 */
export function makeVoiceCliRoutes(service: VoiceCliService, saveSettings: SaveSettings): RouteDefinition[] {
  const route = (
    path: string,
    handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>,
  ): RouteDefinition => ({ kind: 'exact', path: `${API_PREFIX}${path}`, auth: 'anonymous', handler })

  return [
    route('/status', async (req, res) => {
      if (!guard(req, res)) return
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET')
      try {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1')
        const refresh = url.searchParams.get('refresh') === '1'
        writeJson(res, 200, await service.status(refresh))
      } catch (error) {
        console.warn('[dsh-plugin-voice-cli] status failed:', error)
        writeApiError(res, 500, 'internal')
      }
    }),

    route('/config', async (req, res) => {
      if (!guard(req, res)) return
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      let input: unknown
      try {
        input = await readJsonBody(req)
      } catch (error) {
        if (error instanceof BodyTooLargeError) return writeApiError(res, 413, 'request-too-large')
        return writeApiError(res, 400, 'invalid-request')
      }
      const parsed = parseSettingsPatch(input)
      if (!parsed.ok) return writeApiError(res, 400, 'invalid-request')
      if (service.isDownloading()) return writeApiError(res, 409, 'download-busy')
      try {
        await saveSettings(parsed.patch)
        service.refresh()
        writeJson(res, 200, { ok: true })
      } catch (error) {
        if (error instanceof VoiceCliError) {
          if (error.technical !== undefined) {
            console.warn(`[dsh-plugin-voice-cli] saving settings failed (${error.code}): ${error.technical}`)
          }
          return writeApiError(res, errorStatus(error.code), error.code)
        }
        console.warn('[dsh-plugin-voice-cli] saving settings failed:', error)
        writeApiError(res, 500, 'config-save-failed')
      }
    }),

    route('/picker/files', async (req, res) => {
      if (!guard(req, res)) return
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      let input: unknown
      try {
        input = await readJsonBody(req, 4096)
      } catch (error) {
        if (error instanceof BodyTooLargeError) return writeApiError(res, 413, 'request-too-large')
        return writeApiError(res, 400, 'invalid-request')
      }
      if (typeof input !== 'object' || input === null || Array.isArray(input)) return writeApiError(res, 400, 'invalid-request')
      const rawPath = (input as { path?: unknown }).path
      const requested = rawPath === undefined ? '' : typeof rawPath === 'string' ? rawPath.trim() : null
      if (requested === null || requested.length > MAX_PATH_LENGTH || (requested !== '' && !isAbsolute(requested))) {
        return writeApiError(res, 400, 'invalid-request')
      }
      try {
        writeJson(res, 200, { ok: true, ...listPickerDirectory(requested) })
      } catch {
        writeApiError(res, 400, 'invalid-request')
      }
    }),

    route('/picker/native', async (req, res) => {
      if (!guard(req, res)) return
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      let input: unknown
      try {
        input = await readJsonBody(req, 4096)
      } catch (error) {
        if (error instanceof BodyTooLargeError) return writeApiError(res, 413, 'request-too-large')
        return writeApiError(res, 400, 'invalid-request')
      }
      if (typeof input !== 'object' || input === null || Array.isArray(input)) return writeApiError(res, 400, 'invalid-request')
      const rawInitial = (input as { initialPath?: unknown }).initialPath
      const rawTitle = (input as { title?: unknown }).title
      const initialPath = rawInitial === undefined ? '' : typeof rawInitial === 'string' ? rawInitial.trim() : null
      const title = rawTitle === undefined ? '' : typeof rawTitle === 'string' ? rawTitle.trim() : null
      if (initialPath === null || title === null || initialPath.length > MAX_PATH_LENGTH || title.length > 200) {
        return writeApiError(res, 400, 'invalid-request')
      }
      const result = await pickNativeProgramFile({ initialPath, title })
      writeJson(res, 200, { ok: true, ...result })
    }),

    route('/cli/detect', async (req, res) => {
      if (!guard(req, res)) return
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      try {
        const found = await service.detectCli(true)
        writeJson(res, 200, found === undefined
          ? { ok: true, outcome: 'not-found' }
          : { ok: true, outcome: 'found', path: found.path, version: found.version })
      } catch (error) {
        console.warn('[dsh-plugin-voice-cli] CLI detection failed:', error)
        writeApiError(res, 500, 'internal')
      }
    }),

    route('/transcribe', async (req, res) => {
      if (!guard(req, res)) return
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      const contentType = (req.headers['content-type'] ?? '').toLowerCase()
      if (!contentType.startsWith('audio/wav') && !contentType.startsWith('application/octet-stream')) {
        return writeApiError(res, 400, 'invalid-audio')
      }
      let audio: Buffer
      try {
        // Bounded global upload cap (see protocol.ts): sized so the longest
        // recording option (10 minutes, about 18.3 MiB of PCM16) fits, while
        // the per-recording duration check in the service enforces the
        // configured 2/5/10-minute limit with an intelligible error.
        audio = await readRequestBody(req, MAX_UPLOAD_BYTES)
      } catch (error) {
        if (error instanceof BodyTooLargeError) return writeApiError(res, 413, 'request-too-large')
        return writeApiError(res, 400, 'invalid-request')
      }
      const controller = new AbortController()
      const onClose = (): void => {
        if (!res.writableEnded) controller.abort()
      }
      res.on('close', onClose)
      try {
        const text = await service.transcribe(audio, controller.signal)
        writeJson(res, 200, { ok: true, text })
      } catch (error) {
        if (error instanceof VoiceCliError) {
          writeApiError(res, errorStatus(error.code), error.code)
        } else {
          console.warn('[dsh-plugin-voice-cli] transcribe failed:', error)
          writeApiError(res, 500, 'internal')
        }
      } finally {
        res.off('close', onClose)
      }
    }),

    route('/speak', async (req, res) => {
      if (!guard(req, res)) return
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      let input: unknown
      try {
        // The text itself is capped again in the service; this bound only
        // keeps the JSON body finite (the longest admitted text in its
        // widest UTF-8 form, plus JSON string escaping headroom).
        input = await readJsonBody(req, MAX_TTS_TEXT_CHARS * 6 + 1024)
      } catch (error) {
        if (error instanceof BodyTooLargeError) return writeApiError(res, 413, 'request-too-large')
        return writeApiError(res, 400, 'invalid-request')
      }
      if (typeof input !== 'object' || input === null || Array.isArray(input)) return writeApiError(res, 400, 'invalid-request')
      const text = (input as Partial<SpeakRequest>).text
      if (typeof text !== 'string') return writeApiError(res, 400, 'invalid-request')
      const controller = new AbortController()
      const onClose = (): void => {
        if (!res.writableEnded) controller.abort()
      }
      res.on('close', onClose)
      try {
        const audio = await service.speak(text, controller.signal)
        if (res.writableEnded || res.destroyed) return
        if (audio.byteLength > MAX_TTS_AUDIO_BYTES) {
          return writeApiError(res, 500, 'internal')
        }
        res.writeHead(200, {
          'content-type': 'audio/wav',
          'content-length': String(audio.byteLength),
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'no-referrer',
        })
        res.end(Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength))
      } catch (error) {
        if (error instanceof VoiceCliError) {
          writeApiError(res, errorStatus(error.code), error.code)
        } else {
          console.warn('[dsh-plugin-voice-cli] speak failed:', error)
          writeApiError(res, 500, 'internal')
        }
      } finally {
        res.off('close', onClose)
      }
    }),

    route('/download', async (req, res) => {
      if (!guard(req, res)) return
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      let input: unknown
      try {
        input = await readJsonBody(req, 4096)
      } catch (error) {
        if (error instanceof BodyTooLargeError) return writeApiError(res, 413, 'request-too-large')
        return writeApiError(res, 400, 'invalid-request')
      }
      if (typeof input !== 'object' || input === null || Array.isArray(input)) return writeApiError(res, 400, 'invalid-request')
      const packageId = (input as { packageId?: unknown }).packageId
      if (typeof packageId !== 'string' || !/^[a-z0-9_]{1,128}$/.test(packageId)) return writeApiError(res, 400, 'invalid-request')
      try {
        const started = await service.startDownload(packageId)
        if (!started.ok) {
          return started.error === 'busy'
            ? writeApiError(res, 409, 'download-busy')
            : writeApiError(res, 503, 'download-unavailable')
        }
        writeJson(res, 200, { ok: true })
      } catch (error) {
        if (error instanceof VoiceCliError) {
          if (error.technical !== undefined) {
            console.warn(`[dsh-plugin-voice-cli] download failed to start (${error.code}): ${error.technical}`)
          }
          return writeApiError(res, errorStatus(error.code), error.code)
        }
        console.warn('[dsh-plugin-voice-cli] download failed to start:', error)
        writeApiError(res, 500, 'internal')
      }
    }),

    route('/download/cancel', async (req, res) => {
      if (!guard(req, res)) return
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      writeJson(res, 200, { ok: true, cancelled: service.cancelDownload() })
    }),

    route('/model/remove', async (req, res) => {
      if (!guard(req, res)) return
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      let input: unknown
      try {
        input = await readJsonBody(req, 4096)
      } catch (error) {
        if (error instanceof BodyTooLargeError) return writeApiError(res, 413, 'request-too-large')
        return writeApiError(res, 400, 'invalid-request')
      }
      if (typeof input !== 'object' || input === null || Array.isArray(input)) return writeApiError(res, 400, 'invalid-request')
      const modelId = (input as { modelId?: unknown }).modelId
      if (typeof modelId !== 'string' || !/^[a-z0-9_]{1,128}$/.test(modelId)) return writeApiError(res, 400, 'invalid-request')
      try {
        const freedBytes = service.removeInstalledModel(modelId)
        writeJson(res, 200, { ok: true, freedBytes })
      } catch (error) {
        if (error instanceof VoiceCliError) {
          if (error.technical !== undefined) {
            console.warn(`[dsh-plugin-voice-cli] model removal refused (${error.code}): ${error.technical}`)
          }
          return writeApiError(res, errorStatus(error.code), error.code)
        }
        console.warn('[dsh-plugin-voice-cli] model removal failed:', error)
        writeApiError(res, 500, 'internal')
      }
    }),
  ]
}
