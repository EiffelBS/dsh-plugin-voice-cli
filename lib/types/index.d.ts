/**
 * Host entry for dsh-plugin-voice-cli.
 *
 * It registers local HTTP routes that probe the user's audio.cpp CLI, list
 * installed ASR models, run one-shot transcription, and start optional model
 * downloads through audio.cpp's model manager. The browser half lives in
 * ./client and is served by the DSH Web shell through the dsh.client manifest.
 */
import type { ConfigSaveRequest } from './protocol.ts';
import type { Config as PluginConfig } from './host/config.ts';
import { type RouteDefinition } from './host/routes.ts';
export { Config, DEFAULT_SETTINGS, parseSettingsPatch, readSettings } from './host/config.ts';
export type { Config as PluginConfig } from './host/config.ts';
export { VoiceCliService } from './host/service.ts';
export { makeVoiceCliRoutes } from './host/routes.ts';
export { candidateCliPaths, detectCli, probeCliVersion } from './host/detect-cli.ts';
export type { DetectedCli } from './host/detect-cli.ts';
export declare const inject: string[];
interface HostContext {
    webServer: {
        register(route: RouteDefinition): () => void;
    };
    fiber?: {
        entry?: unknown;
    };
    get(name: string): unknown;
    effect(work: () => (() => void) | void, label?: string): void;
}
/**
 * Mount the Host service and its routes for the duration of the plugin fiber.
 * @param ctx - Host plugin context.
 * @param config - resolved, volatile plugin configuration.
 */
export declare function apply(ctx: HostContext, config?: PluginConfig): void;
export type { ConfigSaveRequest };
