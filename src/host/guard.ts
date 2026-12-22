/**
 * Local-only browser fence for the plugin's HTTP routes.
 *
 * The plugin can persist a local executable path and launch that process, so
 * its routes are restricted to the machine running the Host. Only loopback
 * sockets with a loopback Host header qualify, and the request must carry a
 * browser same-origin signal (fetch metadata, matching Origin, or the Desktop
 * shell's forwarded browser-auth cookie).
 */
import type { IncomingMessage } from 'node:http'

function isIPv4Loopback(value: string): boolean {
  const parts = value.split('.')
  return parts.length === 4
    && parts[0] === '127'
    && parts.every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255)
}

export function isLoopbackAddress(address: string | undefined): boolean {
  if (address === undefined) return false
  const normalized = address.toLowerCase()
  if (normalized === '::1') return true
  if (normalized.startsWith('::ffff:')) return isIPv4Loopback(normalized.slice('::ffff:'.length))
  return isIPv4Loopback(normalized)
}

function isLoopbackHostname(hostname: string): boolean {
  if (hostname === 'localhost' || hostname === '[::1]') return true
  return isIPv4Loopback(hostname)
}

function hasBrowserAuthCookie(header: string | undefined): boolean {
  if (header === undefined) return false
  return header.split(';').some(segment => {
    const name = segment.split('=', 1)[0]?.trim() ?? ''
    return name === 'dsh-desktop-session' || name.startsWith('dsh-auth-')
  })
}

/** Whether one incoming request may access the Voice CLI routes. */
export function isTrustedLocalRequest(request: IncomingMessage): boolean {
  if (!isLoopbackAddress(request.socket.remoteAddress)) return false
  const hostHeader = request.headers.host
  if (typeof hostHeader !== 'string' || hostHeader === '') return false
  let hostUrl: URL
  try {
    hostUrl = new URL('http://' + hostHeader)
  } catch {
    return false
  }
  if (!isLoopbackHostname(hostUrl.hostname)) return false
  const site = request.headers['sec-fetch-site']
  if (site === 'cross-site') return false
  const origin = request.headers.origin
  if (origin !== undefined) {
    try {
      if (new URL(origin).host !== hostUrl.host) return false
    } catch {
      return false
    }
  }
  return site === 'same-origin' || origin !== undefined || hasBrowserAuthCookie(request.headers.cookie)
}
