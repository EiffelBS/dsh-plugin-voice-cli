/** Bounded HTTP body helpers and JSON responses for the Voice CLI routes. */
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http';
import type { VoiceCliErrorCode } from '../protocol.ts';
export declare class BodyTooLargeError extends Error {
    constructor();
}
/** Read at most limit bytes from a request, failing with BodyTooLargeError. */
export declare function readRequestBody(req: IncomingMessage, limit: number): Promise<Buffer>;
export declare function readJsonBody(req: IncomingMessage, limit?: number): Promise<unknown>;
export declare function writeJson(res: ServerResponse, status: number, body: unknown, headers?: OutgoingHttpHeaders): void;
export declare function writeApiError(res: ServerResponse, status: number, code: VoiceCliErrorCode, headers?: OutgoingHttpHeaders): void;
