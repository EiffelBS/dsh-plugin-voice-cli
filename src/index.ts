/**
 * Host entry for dsh-plugin-voice-cli.
 *
 * It registers local HTTP routes that probe the user's audio.cpp CLI, list
 * installed ASR models, run one-shot transcription, and start optional model
 * downloads through audio.cpp's model manager. The browser half lives in
 * ./client and is served by the DSH Web shell through the dsh.client manifest.
 */
import type { ConfigSaveRequest } from './protocol.ts'
import { readSettings, parseSettingsPatch } from './host/config.ts'
import type { Config as PluginConfig } from './host/config.ts'
import { VoiceCliError } from './host/errors.ts'
import { makeVoiceCliRoutes, type RouteDefinition } from './host/routes.ts'
import { VoiceCliService } from './host/service.ts'

export { Config, DEFAULT_SETTINGS, parseSettingsPatch, readSettings } from './host/config.ts'
export type { Config as PluginConfig } from './host/config.ts'
export { VoiceCliService } from './host/service.ts'
export { makeVoiceCliRoutes } from './host/routes.ts'
export { candidateCliPaths, detectCli, probeCliVersion } from './host/detect-cli.ts'
export type { DetectedCli } from './host/detect-cli.ts'

export const inject = ['webServer']

interface ConfigEditorFace {
  edit(
    entry: unknown,
    change: (current: Record<string, unknown>) => Record<string, unknown>,
  ): Promise<void>
}

interface HostContext {
  webServer: {
    register(route: RouteDefinition): () => void
  }
  fiber?: {
    entry?: unknown
  }
  get(name: string): unknown
  effect(work: () => (() => void) | void, label?: string): void
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Mount the Host service and its routes for the duration of the plugin fiber.
 * @param ctx - Host plugin context.
 * @param config - resolved, volatile plugin configuration.
 */
export function apply(ctx: HostContext, config?: PluginConfig): void {
  const entry = ctx.fiber?.entry
  const configEditor = (): ConfigEditorFace | undefined => {
    const candidate = ctx.get('configEditor') as Partial<ConfigEditorFace> | undefined
    return candidate !== undefined && typeof candidate.edit === 'function'
      ? candidate as ConfigEditorFace
      : undefined
  }

  const service = new VoiceCliService({
    getSettings: () => readSettings(config),
    isEditable: () => entry !== undefined && configEditor() !== undefined,
  })

  const saveSettings = async (patch: ConfigSaveRequest): Promise<void> => {
    const editor = configEditor()
    if (editor === undefined || entry === undefined) {
      throw new VoiceCliError('config-unavailable', 'settings cannot be saved in this profile')
    }
    const validated = parseSettingsPatch(patch)
    if (!validated.ok) throw new VoiceCliError('invalid-request')
    try {
      await editor.edit(entry, current => ({ ...current, ...validated.patch }))
    } catch (error) {
      throw new VoiceCliError('config-save-failed', 'settings were not saved', describeError(error))
    }
  }

  ctx.effect(() => {
    const registered: Array<() => void> = []
    try {
      for (const route of makeVoiceCliRoutes(service, saveSettings)) {
        registered.push(ctx.webServer.register(route))
      }
    } catch (error) {
      for (const dispose of registered) {
        try { dispose() } catch { /* cleanup continues */ }
      }
      service.dispose()
      throw error
    }
    return () => {
      for (const dispose of registered) {
        try { dispose() } catch { /* cleanup continues */ }
      }
      service.dispose()
    }
  }, 'voice-cli: routes and service')
}

export type { ConfigSaveRequest }
