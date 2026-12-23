#!/usr/bin/env node
/**
 * Spike bench for idea #259: audiocpp_cli one-shot vs audiocpp_server persistent.
 *
 * This is a measurement tool, not production code. It runs the real binaries
 * with the same arguments the plugin's one-shot path uses, then starts the
 * server binary found beside the CLI, drives POST /v1/audio/transcriptions
 * with multipart uploads, and reports timings plus lifecycle behaviour
 * (port conflict, kill/restart, model change by restart).
 *
 * Configuration comes from the environment so the same script runs on any
 * machine with an audio.cpp install:
 *
 *   SPIKE_CLI      path to audiocpp_cli[.exe]          (required)
 *   SPIKE_MODEL    path to the ASR GGUF                 (required)
 *   SPIKE_MODEL2   optional second GGUF (model change)  (default: none)
 *   SPIKE_FAMILY   model family                         (default: crisperwhisper)
 *   SPIKE_WAV      16 kHz mono PCM16 speech WAV         (required)
 *   SPIKE_BACKEND  backend name                         (default: cuda)
 *   SPIKE_DEVICE   device index                         (default: 0)
 *   SPIKE_RUNS     timed repetitions per mode           (default: 3)
 *   SPIKE_KEEP     keep the second server run too       (default: 1)
 *
 * The server binary is resolved beside SPIKE_CLI (audiocpp_server[.exe]).
 * Output is JSON on stdout; progress goes to stderr.
 */

import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

const log = (...args) => console.error('[spike]', ...args);

const cliPath = process.env.SPIKE_CLI ?? '';
const modelPath = process.env.SPIKE_MODEL ?? '';
const model2Path = process.env.SPIKE_MODEL2 ?? '';
const family = process.env.SPIKE_FAMILY ?? 'crisperwhisper';
const wavPath = process.env.SPIKE_WAV ?? '';
const backend = process.env.SPIKE_BACKEND ?? 'cuda';
const device = process.env.SPIKE_DEVICE ?? '0';
const runs = Math.max(1, Number(process.env.SPIKE_RUNS ?? 3) || 3);
const serverExeName = process.platform === 'win32' ? 'audiocpp_server.exe' : 'audiocpp_server';
const serverPath = process.env.SPIKE_SERVER ?? join(dirname(cliPath), serverExeName);

for (const [name, value] of [['SPIKE_CLI', cliPath], ['SPIKE_MODEL', modelPath], ['SPIKE_WAV', wavPath]]) {
  if (value === '' || !existsSync(value)) {
    console.error(`[spike] ${name} must point to an existing file (got: ${value || '(empty)'})`);
    process.exit(2);
  }
}
if (!existsSync(serverPath)) {
  console.error(`[spike] audiocpp_server not found beside the CLI: ${serverPath}`);
  process.exit(2);
}

const workDir = mkdtempSync(join(tmpdir(), 'voice-server-spike-'));
const wav = readFileSync(wavPath);

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function runProcess(file, args, { cwd, timeoutMs = 300000 } = {}) {
  const started = performance.now();
  return new Promise((resolve) => {
    // Capture through files, not pipes: some sandboxed shells forbid the
    // named pipes a piped stdio spawn needs (Windows spawn EPERM).
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const stdoutPath = join(workDir, `run-${stamp}.out`);
    const stderrPath = join(workDir, `run-${stamp}.err`);
    const stdoutFd = openSync(stdoutPath, 'w');
    const stderrFd = openSync(stderrPath, 'w');
    const readBack = (path) => {
      try { return readFileSync(path, 'utf8'); } catch { return ''; }
    };
    let timedOut = false;
    let child;
    try {
      child = spawn(file, args, { cwd, shell: false, windowsHide: true, stdio: ['ignore', stdoutFd, stderrFd] });
    } catch (error) {
      closeSync(stdoutFd);
      closeSync(stderrFd);
      resolve({ ms: performance.now() - started, code: null, stdout: '', stderr: String(error), timedOut, spawnError: String(error) });
      return;
    }
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill(); } catch { /* already gone */ }
    }, timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      try { closeSync(stdoutFd); } catch { /* already closed */ }
      try { closeSync(stderrFd); } catch { /* already closed */ }
      resolve({ ms: performance.now() - started, code: null, stdout: readBack(stdoutPath), stderr: readBack(stderrPath) + String(error), timedOut, spawnError: String(error) });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      try { closeSync(stdoutFd); } catch { /* already closed */ }
      try { closeSync(stderrFd); } catch { /* already closed */ }
      resolve({ ms: performance.now() - started, code, stdout: readBack(stdoutPath), stderr: readBack(stderrPath), timedOut });
    });
  });
}

/**
 * One-shot transcription with the exact argv shape src/host/cli.ts builds
 * (no --language: the plugin omits it for the auto/empty language case).
 */
async function oneShot(model) {
  const outTxt = join(workDir, `oneshot-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`);
  const result = await runProcess(cliPath, [
    '--task', 'asr',
    '--family', family,
    '--model', model,
    '--backend', backend,
    '--device', device,
    '--audio', wavPath,
    '--text-out', outTxt,
  ], { cwd: dirname(cliPath) });
  let text = '';
  try { text = readFileSync(outTxt, 'utf8').trim(); } catch { /* missing */ }
  return { ms: Math.round(result.ms), code: result.code, timedOut: result.timedOut, text, stderrTail: result.stderr.slice(-400) };
}

async function waitForHealth(port, timeoutMs = 120000) {
  const started = performance.now();
  const deadline = started + timeoutMs;
  let lastError = '';
  while (performance.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) });
      if (response.ok) {
        const body = await response.text().catch(() => '');
        return { ms: Math.round(performance.now() - started), body: body.slice(0, 500) };
      }
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`server did not become healthy within ${timeoutMs} ms (last: ${lastError})`);
}

async function listModels(port) {
  const response = await fetch(`http://127.0.0.1:${port}/v1/models`, { signal: AbortSignal.timeout(10000) });
  const text = await response.text();
  return { status: response.status, body: text.slice(0, 2000) };
}

async function transcribeViaServer(port, modelId, extra = {}) {
  const form = new FormData();
  form.append('model', modelId);
  if (extra.language) form.append('language', extra.language);
  form.append('file', new Blob([wav], { type: 'audio/wav' }), basename(wavPath));
  const started = performance.now();
  const controller = new AbortController();
  let abortTimer;
  if (extra.abortAfterMs !== undefined) {
    abortTimer = setTimeout(() => controller.abort(), extra.abortAfterMs);
  }
  try {
    const response = await fetch(`http://127.0.0.1:${port}/v1/audio/transcriptions`, {
      method: 'POST',
      body: form,
      signal: extra.signal ?? AbortSignal.any([controller.signal, AbortSignal.timeout(300000)]),
    });
    const text = await response.text();
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = undefined; }
    return {
      ms: Math.round(performance.now() - started),
      status: response.status,
      text: typeof parsed?.text === 'string' ? parsed.text.trim() : '',
      timing: parsed?.timing ?? null,
      rawTail: text.slice(0, 400),
    };
  } catch (error) {
    return { ms: Math.round(performance.now() - started), status: 0, text: '', timing: null, rawTail: String(error) };
  } finally {
    if (abortTimer !== undefined) clearTimeout(abortTimer);
  }
}

function startServer(model, port) {
  const args = [
    '--task', 'asr',
    '--model', model,
    '--family', family,
    '--backend', backend,
    '--device', device,
    '--host', '127.0.0.1',
    '--port', String(port),
    '--no-ui',
  ];
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const logPath = join(workDir, `server-${stamp}.log`);
  const logFd = openSync(logPath, 'w');
  const child = spawn(serverPath, args, {
    cwd: dirname(serverPath),
    shell: false,
    windowsHide: true,
    stdio: ['ignore', logFd, logFd],
  });
  const exited = new Promise((resolve) => {
    const settle = (value) => {
      try { closeSync(logFd); } catch { /* already closed */ }
      resolve(value);
    };
    child.once('error', (error) => settle({ code: null, error: String(error) }));
    child.once('close', (code, signal) => settle({ code, signal: signal ?? undefined }));
  });
  const logTail = (max = 8000) => {
    try { return readFileSync(logPath, 'utf8').slice(-max); } catch { return ''; }
  };
  return { child, exited, logTail, args };
}

async function stopServer(server, label) {
  const started = performance.now();
  if (server.child.exitCode === null && server.child.signalCode === null) {
    try { server.child.kill(); } catch { /* already gone */ }
  }
  const outcome = await Promise.race([
    server.exited,
    new Promise((resolve) => setTimeout(() => resolve({ code: 'still-running-after-10s' }), 10000)),
  ]);
  log(`${label}: stopped in ${Math.round(performance.now() - started)} ms ->`, JSON.stringify(outcome));
  return outcome;
}

async function serverSession({ label, model, port, modelIdHint }) {
  log(`${label}: starting ${basename(serverPath)} on port ${port} with ${basename(model)}`);
  const startedAt = performance.now();
  const server = startServer(model, port);
  const health = await waitForHealth(port).catch((error) => {
    throw new Error(`${label}: ${error.message}; server log tail:\n${server.logTail()}`);
  });
  const startupMs = Math.round(performance.now() - startedAt);
  const models = await listModels(port).catch((error) => ({ status: 0, body: String(error) }));
  log(`${label}: healthy after ${health.ms} ms (spawn-to-healthy ${startupMs} ms); /v1/models ${models.status}: ${models.body.slice(0, 300)}`);

  // Discover the registered model id from /v1/models when possible.
  let modelId = modelIdHint ?? '';
  try {
    const parsed = JSON.parse(models.body);
    const entries = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.data) ? parsed.data : []);
    const first = entries[0];
    if (first && typeof first.id === 'string') modelId = first.id;
  } catch { /* fall back to the hint / family */ }
  if (modelId === '') modelId = family;

  const requests = [];
  for (let index = 0; index < runs; index += 1) {
    const result = await transcribeViaServer(port, modelId);
    requests.push(result);
    log(`${label}: request ${index + 1} (${modelId}) -> ${result.ms} ms, HTTP ${result.status}, text=${JSON.stringify(result.text.slice(0, 80))}`);
  }

  // Robustness probes the production design depends on:
  // - an unknown model id must fail as an HTTP error, not hang or crash;
  // - an explicit language form field must be accepted;
  // - aborting a request client-side must leave the server usable.
  const unknownModel = await transcribeViaServer(port, 'no-such-model-for-spike');
  log(`${label}: unknown-model probe -> HTTP ${unknownModel.status} in ${unknownModel.ms} ms: ${unknownModel.rawTail.slice(0, 160)}`);
  const languageEn = await transcribeViaServer(port, modelId, { language: 'en' });
  log(`${label}: language=en probe -> HTTP ${languageEn.status} in ${languageEn.ms} ms, text=${JSON.stringify(languageEn.text.slice(0, 80))}`);
  const aborted = await transcribeViaServer(port, modelId, { abortAfterMs: 30 });
  const recovery = await transcribeViaServer(port, modelId);
  log(`${label}: abort probe -> status ${aborted.status} in ${aborted.ms} ms (${aborted.rawTail.slice(0, 120)}); recovery -> HTTP ${recovery.status} in ${recovery.ms} ms`);
  const probes = { unknownModel, languageEn, aborted, recovery };

  // Port-conflict probe: a second server on the same port must fail on its
  // own without disturbing the first (the plugin checks its own child's
  // liveness, never just the port's health).
  const intruder = startServer(model, port);
  const intruderOutcome = await Promise.race([
    intruder.exited,
    new Promise((resolve) => setTimeout(() => resolve({ code: 'still-running-after-8s' }), 8000)),
  ]);
  const intruderLogTail = intruder.logTail(2000);
  const stillHealthy = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(3000) })
    .then((response) => response.ok)
    .catch(() => false);
  if (intruder.child.exitCode === null && intruder.child.signalCode === null) {
    try { intruder.child.kill(); } catch { /* ignore */ }
    await intruder.exited.catch(() => undefined);
  }
  log(`${label}: port intruder -> ${JSON.stringify(intruderOutcome)}, first server still healthy=${stillHealthy}`);
  log(`${label}: port intruder log tail: ${intruderLogTail.slice(-400).replace(/\s+/g, ' ')}`);

  const stopOutcome = await stopServer(server, label);
  const portFree = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) })
    .then(() => false)
    .catch(() => true);

  return {
    label,
    model: basename(model),
    port,
    modelId,
    startupMs,
    healthMs: health.ms,
    healthBody: health.body,
    modelsStatus: models.status,
    modelsBody: models.body.slice(0, 1000),
    requests,
    medianMs: median(requests.map((request) => request.ms)),
    probes,
    portIntruder: intruderOutcome,
    portIntruderLogTail: intruderLogTail,
    firstServerStillHealthyAfterIntruder: stillHealthy,
    stopOutcome,
    portFreeAfterStop: portFree,
    serverLogTail: server.logTail().slice(-2000),
  };
}

async function main() {
  const report = {
    generatedAt: new Date().toISOString(),
    host: { platform: process.platform, arch: process.arch },
    cli: cliPath,
    server: serverPath,
    model: basename(modelPath),
    family,
    backend,
    device,
    wav: wavPath,
    wavBytes: wav.byteLength,
    runs,
  };

  const versions = {};
  for (const [name, file] of [['cli', cliPath], ['server', serverPath]]) {
    const version = await runProcess(file, ['--version'], { timeoutMs: 15000 });
    versions[name] = { code: version.code, output: (version.stdout + version.stderr).trim().slice(0, 500) };
  }
  report.versions = versions;

  log('one-shot runs...');
  const oneShots = [];
  for (let index = 0; index < runs; index += 1) {
    const result = await oneShot(modelPath);
    oneShots.push(result);
    log(`one-shot ${index + 1} -> ${result.ms} ms, code=${result.code}, text=${JSON.stringify(result.text.slice(0, 80))}`);
  }
  report.oneShot = {
    runs: oneShots,
    medianMs: median(oneShots.map((run) => run.ms)),
    model: basename(modelPath),
  };
  const referenceText = oneShots.find((run) => run.text !== '')?.text ?? '';

  const port = await freePort();
  const session1 = await serverSession({ label: 'server#1', model: modelPath, port });
  report.server1 = session1;
  report.server1.textMatchesOneShot = referenceText !== '' && session1.requests.some((request) => request.text === referenceText);

  // Restart on the same port (proves the port is released and a fresh server
  // serves again), then one request to price a cold start after restart.
  const session2 = await serverSession({ label: 'server#2-restart', model: modelPath, port });
  report.server2Restart = session2;
  report.server2Restart.textMatchesOneShot = referenceText !== '' && session2.requests.some((request) => request.text === referenceText);

  if (model2Path !== '') {
    if (!existsSync(model2Path)) {
      report.modelChange = { error: `SPIKE_MODEL2 not found: ${model2Path}` };
    } else {
      // Model change in the production design = restart pinned to the new
      // checkpoint. Price exactly that, plus the rejected foreign-model
      // request against the old pinned server shape.
      const changedPort = await freePort();
      const session3 = await serverSession({ label: 'server#3-model-change', model: model2Path, port: changedPort });
      report.modelChange = session3;
      report.modelChange.textMatchesOneShot = referenceText !== '' && session3.requests.some((request) => request.text === referenceText);
    }
  }

  report.summary = {
    oneShotMedianMs: report.oneShot.medianMs,
    serverFirstRequestMs: session1.requests[0]?.ms ?? null,
    serverWarmMedianMs: session1.medianMs,
    serverWarmMedianExcludingFirstMs: median(session1.requests.slice(1).map((request) => request.ms)) || session1.medianMs,
    parity: {
      oneShotVsServer1: report.server1.textMatchesOneShot,
      oneShotVsServer2: report.server2Restart.textMatchesOneShot,
    },
  };

  console.log(JSON.stringify(report, null, 2));
}

main()
  .catch((error) => {
    console.error('[spike] fatal:', error);
    process.exitCode = 1;
  })
  .finally(() => {
    try { rmSync(workDir, { recursive: true, force: true }); } catch { /* temp cleanup is best-effort */ }
  });
