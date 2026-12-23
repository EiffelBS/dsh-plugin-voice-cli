/**
 * The copyable diagnostic assembled for bug reports.
 *
 * Everything below is read from the status the Host already computed for the
 * settings page — the configured program path and the version its probe
 * detected, the model catalog coverage, the resolved manager and Python
 * probes, and the models folder actually in use. No new probe runs and
 * nothing about recordings or transcriptions is ever included: only plugin
 * state (including the persistent-server mode and its current state) and
 * its prerequisites, in the user's language, so the person sharing
 * the report can read the preview and check the paths before pasting it.
 */
import { type VoiceCliStatus } from '../protocol.ts';
import type { Translate } from './VoiceButton.tsx';
/** Build the one-block diagnostic from a fetched status. Pure: no I/O, no new probes. */
export declare function buildDiagnosticReport(status: VoiceCliStatus, t: Translate): string;
