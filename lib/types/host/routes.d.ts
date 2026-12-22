/** HTTP routes exposed by the Host plugin under /api/voice-cli. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { type ConfigSaveRequest } from '../protocol.ts';
import type { VoiceCliService } from './service.ts';
/** Minimal route shape accepted by the DSH WebServer register() call. */
export interface RouteDefinition {
    kind: 'exact';
    path: string;
    auth: 'anonymous';
    handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;
}
/** Persistence callback implemented in the Host entry through ctx.configEditor. */
export type SaveSettings = (patch: ConfigSaveRequest) => Promise<void>;
/**
 * Build the four exact routes. Each handler owns its response lifecycle and
 * relies on the plugin's local browser fence rather than DSH peer auth.
 */
export declare function makeVoiceCliRoutes(service: VoiceCliService, saveSettings: SaveSettings): RouteDefinition[];
