import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ChildProcess } from 'node:child_process'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AudioServerError,
  PersistentAudioServer,
  parseServerModels,
  probeServerVersion,
  resolveServerPath,
  sameModelPath,
  serverExecutableName,
  type AudioServerDeps,
  type AudioServerTranscribeRequest,
} from '../src/host/server.ts'
import { VoiceCliError } from '../src/host/errors.ts'

const cleanup: string[] = []
afterEach(() => {
  vi.restoreAllMocks()
  for (const dir of cleanup.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'voice-cli-server-'))
  cleanup.push(dir)
  return dir
}

/** Minimal ChildProcess stand-in: records kills and closes on a microtask. */
class FakeChild extends EventEmitter {
  exitCode: number | null = null
  signalCode: NodeJS.Signals | null = null
  pid = 4242
  stdout = new EventEmitter()
  stderr = new EventEmitter()
  readonly killSignals: string[] = []

  kill(signal?: NodeJS.Signals): boolean {
    const name = String(signal ?? 'SIGTERM')
    this.killSignals.push(name)
    if (this.exitCode === null) {
      queueMicrotask(() => {
        if (this.exitCode !== null) return
        this.exitCode = signal === 'SIGKILL' ? 0 : null
        this.signalCode = (name === 'SIGKILL' ? 'SIGKILL' : 'SIGTERM') as NodeJS.Signals
        this.emit('close', this.exitCode, this.signalCode)
      })
    }
    return true
  }

  die(code = 1): void {
    if (this.exitCode !== null) return
    this.exitCode = code
    this.emit('close', code, null)
  }
}

interface FakeServer {
  deps: AudioServerDeps
  children: FakeChild[]
  spawnArgs: Array<{ file: string; args: readonly string[]; cwd: string }>
  transcriptionForms: FormData[]
  probeCalls: () => number
  setNow: (value: number) => void
  mode: {
    healthOk: boolean
    modelsPath: string | undefined
    transcriptionStatus: number
    transcriptionText: string
    transcriptionHangs: boolean
  }
}

function fakeResponse(status: number, body: string): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
  } as unknown as Response
}

function makeFakeServer(cliDir: string, modelPath: string): FakeServer {
  const children: FakeChild[] = []
  const spawnArgs: FakeServer['spawnArgs'] = []
  const transcriptionForms: FormData[] = []
  let probes = 0
  // Fake clock offset over real time, so startup deadlines still advance
  // while cooldown windows can be jumped by whole minutes.
  let nowOffset = 1_000_000 - Date.now()
  const mode: FakeServer['mode'] = {
    healthOk: true,
    modelsPath: modelPath,
    transcriptionStatus: 200,
    transcriptionText: 'Bonjour le monde',
    transcriptionHangs: false,
  }

  const fetchFn = (async (url: string | URL, init?: { signal?: AbortSignal | null; body?: unknown }) => {
    const href = String(url)
    if (href.endsWith('/health')) {
      if (!mode.healthOk) throw new Error('connect ECONNREFUSED')
      return fakeResponse(200, 'ok')
    }
    if (href.endsWith('/v1/models')) {
      const entries = mode.modelsPath === undefined
        ? [{ id: 'someone-else', loaded: true }]
        : [{ id: 'voice-cli', path: mode.modelsPath, loaded: true, family: 'crisperwhisper' }]
      return fakeResponse(200, JSON.stringify({ object: 'list', data: entries }))
    }
    if (href.endsWith('/v1/audio/transcriptions')) {
      transcriptionForms.push(init?.body as FormData)
      if (mode.transcriptionHangs) {
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
        })
      }
      return fakeResponse(mode.transcriptionStatus, JSON.stringify({ text: mode.transcriptionText }))
    }
    throw new Error(`unexpected fetch ${href}`)
  }) as typeof fetch

  const deps: AudioServerDeps = {
    spawnProcess: (file, args, cwd) => {
      spawnArgs.push({ file, args, cwd })
      const child = new FakeChild()
      children.push(child)
      return child as unknown as ChildProcess
    },
    fetchFn,
    findFreePort: async () => 18081 + children.length,
    probeVersion: async () => {
      probes += 1
      return '0.9.7'
    },
    now: () => Date.now() + nowOffset,
    startupTimeoutMs: 400,
  }

  return {
    deps,
    children,
    spawnArgs,
    transcriptionForms,
    probeCalls: () => probes,
    setNow: (value) => { nowOffset = value - Date.now() },
    mode,
  }
}

function fixture() {
  const root = tempDir()
  const cliDir = join(root, 'release')
  mkdirSync(cliDir, { recursive: true })
  const exe = serverExecutableName()
  const cliPath = join(cliDir, process.platform === 'win32' ? 'audiocpp_cli.exe' : 'audiocpp_cli')
  const serverPath = join(cliDir, exe)
  const modelPath = join(root, 'model-q4_k.gguf')
  const model2Path = join(root, 'model-q8_0.gguf')
  writeFileSync(cliPath, 'cli')
  writeFileSync(serverPath, 'server')
  writeFileSync(modelPath, 'weights')
  writeFileSync(model2Path, 'weights 2')
  return { root, cliDir, cliPath, serverPath, modelPath, model2Path }
}

function requestFor(fixtureValue: ReturnType<typeof fixture>, overrides: Partial<AudioServerTranscribeRequest> = {}): AudioServerTranscribeRequest {
  return {
    cliPath: fixtureValue.cliPath,
    modelPath: fixtureValue.modelPath,
    family: 'crisperwhisper',
    backendArgs: ['--backend', 'cuda', '--device', '0'],
    language: 'fr',
    audio: new Uint8Array([1, 2, 3, 4]),
    ...overrides,
  }
}

describe('audio.cpp server resolution helpers', () => {
  it('names the server executable per platform and finds it beside the CLI', () => {
    expect(serverExecutableName('win32')).toBe('audiocpp_server.exe')
    expect(serverExecutableName('linux')).toBe('audiocpp_server')
    const fx = fixture()
    expect(resolveServerPath(fx.cliPath)).toBe(fx.serverPath)
    expect(resolveServerPath('')).toBe('')
    expect(resolveServerPath(join(fx.root, 'nowhere', 'audiocpp_cli.exe'))).toBe('')
  })

  it('parses /v1/models entries and rejects malformed bodies', () => {
    expect(parseServerModels('{"data":[{"id":"voice-cli","path":"E:/m.gguf","loaded":true},{"id":""}]}'))
      .toEqual([{ id: 'voice-cli', path: 'E:/m.gguf', loaded: true }])
    expect(parseServerModels('not json')).toEqual([])
    expect(parseServerModels('{"nope":[]}')).toEqual([])
  })

  it('compares model paths under platform case rules', () => {
    expect(sameModelPath('E:/Models/M.gguf', 'e:/models/m.gguf', 'win32')).toBe(true)
    expect(sameModelPath('/opt/Models/M.gguf', '/opt/models/m.gguf', 'linux')).toBe(false)
    expect(sameModelPath('/a/m.gguf', '/a/m.gguf', 'linux')).toBe(true)
  })

  it('requires the audio.cpp version line from --version probes', async () => {
    // Node reports its own version, never an audio.cpp one.
    expect(await probeServerVersion(process.execPath)).toBeUndefined()
  })
})

describe('PersistentAudioServer', () => {
  it('starts once, verifies the model, and reuses the warm child across dictations', async () => {
    const fx = fixture()
    const fake = makeFakeServer(fx.cliDir, fx.modelPath)
    const server = new PersistentAudioServer(fake.deps)

    expect(await server.transcribe(requestFor(fx))).toBe('Bonjour le monde')
    expect(await server.transcribe(requestFor(fx, { language: '' }))).toBe('Bonjour le monde')

    expect(fake.children).toHaveLength(1)
    expect(fake.probeCalls()).toBe(1)
    expect(server.state()).toBe('ready')
    const started = fake.spawnArgs[0]!
    expect(started.file).toBe(fx.serverPath)
    expect(started.args).toEqual(expect.arrayContaining([
      '--task', 'asr',
      '--model', fx.modelPath,
      '--family', 'crisperwhisper',
      '--model-id', 'voice-cli',
      '--backend', 'cuda',
      '--device', '0',
      '--host', '127.0.0.1',
      '--no-ui',
      // Default (ten minutes) still pins the intent explicitly.
      '--idle-unload-ms', '600000',
      '--max-loaded-models', '1',
    ]))
    expect(fake.transcriptionForms).toHaveLength(2)
    const first = fake.transcriptionForms[0]!
    expect(first.get('model')).toBe('voice-cli')
    expect(first.get('language')).toBe('fr')
    const file = first.get('file') as File
    expect(file.name).toBe('recording.wav')
    // The auto-language dictation sends no language field at all.
    expect(fake.transcriptionForms[1]!.get('language')).toBeNull()

    server.dispose()
    expect(fake.children[0]!.killSignals).toContain('SIGTERM')
  })

  it('passes the chosen idle-unload step to the server and restarts when it changes', async () => {
    const fx = fixture()
    const fake = makeFakeServer(fx.cliDir, fx.modelPath)
    const server = new PersistentAudioServer(fake.deps)

    await server.transcribe(requestFor(fx, { idleUnloadMs: 60_000 }))
    expect(fake.spawnArgs[0]!.args).toEqual(expect.arrayContaining([
      '--idle-unload-ms', '60000',
      '--max-loaded-models', '1',
    ]))

    // Same step: the warm child is reused.
    await server.transcribe(requestFor(fx, { idleUnloadMs: 60_000 }))
    expect(fake.children).toHaveLength(1)

    // A different step is a different pinned configuration: restart.
    await server.transcribe(requestFor(fx, { idleUnloadMs: 300_000 }))
    expect(fake.children).toHaveLength(2)
    expect(fake.children[0]!.killSignals.length).toBeGreaterThan(0)
    expect(fake.spawnArgs[1]!.args).toEqual(expect.arrayContaining(['--idle-unload-ms', '300000']))
    server.dispose()
  })

  it('normalizes an off-step idle unload to the ten-minute default', async () => {
    const fx = fixture()
    const fake = makeFakeServer(fx.cliDir, fx.modelPath)
    const server = new PersistentAudioServer(fake.deps)
    await server.transcribe(requestFor(fx, { idleUnloadMs: 45_000 }))
    expect(fake.spawnArgs[0]!.args).toEqual(expect.arrayContaining(['--idle-unload-ms', '600000']))
    server.dispose()
  })

  it('restarts when the warm child dies and when the model changes', async () => {
    const fx = fixture()
    const fake = makeFakeServer(fx.cliDir, fx.modelPath)
    const server = new PersistentAudioServer(fake.deps)
    await server.transcribe(requestFor(fx))
    fake.children[0]!.die()
    await vi.waitFor(() => expect(server.state()).toBe('stopped'))

    await server.transcribe(requestFor(fx))
    expect(fake.children).toHaveLength(2)

    // Model change: the pinned child is stopped and a new one starts.
    fake.mode.modelsPath = fx.model2Path
    await server.transcribe(requestFor(fx, { modelPath: fx.model2Path }))
    expect(fake.children).toHaveLength(3)
    expect(fake.children[1]!.killSignals.length).toBeGreaterThan(0)
    expect(fake.spawnArgs[2]!.args).toContain(fx.model2Path)
    expect(server.state()).toBe('ready')
    server.dispose()
  })

  it('kills a server that never becomes healthy and cools down before retrying', async () => {
    const fx = fixture()
    const fake = makeFakeServer(fx.cliDir, fx.modelPath)
    fake.mode.healthOk = false
    const server = new PersistentAudioServer(fake.deps)

    await expect(server.transcribe(requestFor(fx))).rejects.toBeInstanceOf(AudioServerError)
    expect(fake.children).toHaveLength(1)
    expect(fake.children[0]!.killSignals.length).toBeGreaterThan(0)
    expect(server.state()).toBe('failed')

    // Within the cooldown the failure is remembered: no new probe or spawn.
    await expect(server.transcribe(requestFor(fx))).rejects.toBeInstanceOf(AudioServerError)
    expect(fake.probeCalls()).toBe(1)
    expect(fake.children).toHaveLength(1)

    // After the cooldown a healthy world is retried from scratch.
    fake.mode.healthOk = true
    fake.setNow(1_000_000 + 61_000)
    expect(await server.transcribe(requestFor(fx))).toBe('Bonjour le monde')
    expect(fake.children).toHaveLength(2)
    server.dispose()
  })

  it('rejects a server that reports a different model than it was started with', async () => {
    const fx = fixture()
    const fake = makeFakeServer(fx.cliDir, join(fx.root, 'other.gguf'))
    const server = new PersistentAudioServer(fake.deps)
    const failure = await server.transcribe(requestFor(fx)).then(
      () => { throw new Error('should have failed') },
      (error: unknown) => error,
    )
    expect(failure).toBeInstanceOf(AudioServerError)
    expect((failure as AudioServerError).technical).toContain('other.gguf')
    expect(fake.children[0]!.killSignals.length).toBeGreaterThan(0)
    expect(server.state()).toBe('failed')
  })

  it('recycles the server after an HTTP error and after an empty transcript', async () => {
    const fx = fixture()
    const fake = makeFakeServer(fx.cliDir, fx.modelPath)
    const server = new PersistentAudioServer(fake.deps)

    fake.mode.transcriptionStatus = 500
    await expect(server.transcribe(requestFor(fx))).rejects.toBeInstanceOf(AudioServerError)
    expect(fake.children[0]!.killSignals.length).toBeGreaterThan(0)
    expect(server.state()).toBe('failed')

    fake.mode.transcriptionStatus = 200
    fake.mode.transcriptionText = '   '
    fake.setNow(1_000_000 + 61_000)
    await expect(server.transcribe(requestFor(fx))).rejects.toBeInstanceOf(AudioServerError)
    expect(fake.children).toHaveLength(2)
    expect(fake.children[1]!.killSignals.length).toBeGreaterThan(0)
    server.dispose()
  })

  it('propagates caller cancellation without recycling the warm server', async () => {
    const fx = fixture()
    const fake = makeFakeServer(fx.cliDir, fx.modelPath)
    const server = new PersistentAudioServer(fake.deps)
    await server.transcribe(requestFor(fx))

    const before = new AbortController()
    before.abort()
    await expect(server.transcribe(requestFor(fx, { signal: before.signal })))
      .rejects.toMatchObject({ code: 'cancelled' })

    fake.mode.transcriptionHangs = true
    const during = new AbortController()
    const pending = server.transcribe(requestFor(fx, { signal: during.signal }))
    await vi.waitFor(() => expect(fake.transcriptionForms.length).toBe(2))
    during.abort()
    await expect(pending).rejects.toBeInstanceOf(VoiceCliError)
    await expect(pending).rejects.toMatchObject({ code: 'cancelled' })
    expect(fake.children).toHaveLength(1)
    expect(fake.children[0]!.killSignals).toEqual([])
    expect(server.state()).toBe('ready')

    fake.mode.transcriptionHangs = false
    expect(await server.transcribe(requestFor(fx))).toBe('Bonjour le monde')
    expect(fake.children).toHaveLength(1)
    server.dispose()
  })

  it('times out a hung transcription, recycles the server, and cools down', async () => {
    const fx = fixture()
    const fake = makeFakeServer(fx.cliDir, fx.modelPath)
    fake.mode.transcriptionHangs = true
    const server = new PersistentAudioServer(fake.deps)
    await expect(server.transcribe(requestFor(fx, { timeoutMs: 60 })))
      .rejects.toBeInstanceOf(AudioServerError)
    expect(fake.children[0]!.killSignals.length).toBeGreaterThan(0)
    expect(server.state()).toBe('failed')
    server.dispose()
  })

  it('fails fast when no server program sits beside the CLI', async () => {
    const fx = fixture()
    const fake = makeFakeServer(fx.cliDir, fx.modelPath)
    const server = new PersistentAudioServer(fake.deps)
    const orphanCli = join(fx.root, 'elsewhere', 'audiocpp_cli.exe')
    await expect(server.transcribe(requestFor(fx, { cliPath: orphanCli })))
      .rejects.toBeInstanceOf(AudioServerError)
    expect(fake.children).toHaveLength(0)
    expect(fake.probeCalls()).toBe(0)
  })

  it('stop() kills the warm child and returns to stopped; dispose kills a starting child', async () => {
    const fx = fixture()
    const fake = makeFakeServer(fx.cliDir, fx.modelPath)
    const server = new PersistentAudioServer(fake.deps)
    await server.transcribe(requestFor(fx))
    await server.stop()
    expect(fake.children[0]!.killSignals).toContain('SIGTERM')
    expect(server.state()).toBe('stopped')

    fake.mode.healthOk = false
    const pending = server.transcribe(requestFor(fx, { modelPath: fx.model2Path }))
    await vi.waitFor(() => expect(fake.children.length).toBe(2))
    server.dispose()
    await expect(pending).rejects.toBeInstanceOf(AudioServerError)
    expect(fake.children[1]!.killSignals.length).toBeGreaterThan(0)
  })
})
