/** Bounded HTTP body helpers and JSON responses for the Voice CLI routes. */
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http'
import type { VoiceCliErrorCode } from '../protocol.ts'

const MAX_JSON_BODY = 32 * 1024

export class BodyTooLargeError extends Error {
  constructor() {
    super('request body too large')
    this.name = 'BodyTooLargeError'
  }
}

/** Read at most limit bytes from a request, failing with BodyTooLargeError. */
export async function readRequestBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = chunk as Buffer
    size += buffer.length
    if (size > limit) throw new BodyTooLargeError()
    chunks.push(buffer)
  }
  return Buffer.concat(chunks)
}

export async function readJsonBody(req: IncomingMessage, limit = MAX_JSON_BODY): Promise<unknown> {
  const raw = (await readRequestBody(req, limit)).toString('utf8')
  return JSON.parse(raw) as unknown
}

const JSON_HEADERS: OutgoingHttpHeaders = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
}

export function writeJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: OutgoingHttpHeaders = {},
): void {
  if (res.writableEnded || res.destroyed) return
  res.writeHead(status, { ...JSON_HEADERS, ...headers })
  res.end(JSON.stringify(body))
}

export function writeApiError(
  res: ServerResponse,
  status: number,
  code: VoiceCliErrorCode,
  headers: OutgoingHttpHeaders = {},
): void {
  writeJson(res, status, { ok: false, error: { code } }, headers)
}
