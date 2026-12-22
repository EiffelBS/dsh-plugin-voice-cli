/**
 * Local-only browser fence for the plugin's HTTP routes.
 *
 * The plugin can persist a local executable path and launch that process, so
 * its routes are restricted to the machine running the Host. Only loopback
 * sockets with a loopback Host header qualify, and the request must carry a
 * browser same-origin signal (fetch metadata, matching Origin, or the Desktop
 * shell's forwarded browser-auth cookie).
 */
import type { IncomingMessage } from 'node:http';
export declare function isLoopbackAddress(address: string | undefined): boolean;
/** Whether one incoming request may access the Voice CLI routes. */
export declare function isTrustedLocalRequest(request: IncomingMessage): boolean;
