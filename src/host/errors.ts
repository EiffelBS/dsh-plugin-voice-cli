/** Error type carrying a wire error code without leaking internals to the UI. */
import type { VoiceCliErrorCode } from '../protocol.ts'

export class VoiceCliError extends Error {
  readonly code: VoiceCliErrorCode
  /** Diagnostic detail retained for Host logs, never rendered as default UI text. */
  readonly technical: string | undefined

  constructor(code: VoiceCliErrorCode, message?: string, technical?: string) {
    super(message ?? code)
    this.name = 'VoiceCliError'
    this.code = code
    this.technical = technical
  }
}
