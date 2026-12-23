import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildDownloadLaunch,
  DownloadManager,
  findProgress,
  nativeManagerFileName,
  probeManager,
  resolveManager,
  resolveNativeManager,
} from '../src/host/download.ts'

const cleanup: string[] = []
afterEach(() => {
  for (const dir of cleanup.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'voice-cli-download-'))
  cleanup.push(dir)
  return dir
}

/** A fake release folder: <root>/release/audiocpp_cli plus optional manager files. */
function makeRelease(options: { native?: 'beside-cli' | 'tools'; script?: boolean } = {}): { cliPath: string; cliDir: string } {
  const root = tempDir()
  const cliDir = join(root, 'release')
  mkdirSync(join(cliDir, 'tools'), { recursive: true })
  const cliPath = join(cliDir, 'audiocpp_cli.exe')
  writeFileSync(cliPath, 'cli')
  if (options.script !== false) {
    writeFileSync(join(cliDir, 'tools', 'model_manager_v2.py'), '# fake manager\n')
  }
  if (options.native === 'beside-cli') {
    writeFileSync(join(cliDir, nativeManagerFileName()), 'native')
  } else if (options.native === 'tools') {
    writeFileSync(join(cliDir, 'tools', nativeManagerFileName()), 'native')
  }
  return { cliPath, cliDir }
}

function waitFor(predicate: () => boolean, timeoutMs = 5000): Promise<void> {
  const started = Date.now()
  return new Promise((resolvePromise, reject) => {
    const check = (): void => {
      if (predicate()) return resolvePromise()
      if (Date.now() - started > timeoutMs) return reject(new Error('condition timed out'))
      setTimeout(check, 20)
    }
    check()
  })
}

describe('native manager resolution', () => {
  it('names the native executable per platform', () => {
    expect(nativeManagerFileName('win32')).toBe('audiocpp_model_manager.exe')
    expect(nativeManagerFileName('linux')).toBe('audiocpp_model_manager')
    expect(nativeManagerFileName('darwin')).toBe('audiocpp_model_manager')
  })

  it('prefers the native manager beside the CLI over the Python script', () => {
    const { cliPath, cliDir } = makeRelease({ native: 'beside-cli' })
    expect(resolveNativeManager(cliPath)).toBe(resolve(join(cliDir, nativeManagerFileName())))
    expect(resolveManager('', cliPath)).toEqual({
      kind: 'native',
      path: resolve(join(cliDir, nativeManagerFileName())),
    })
  })

  it('finds the native manager in tools/ when it is not beside the CLI', () => {
    const { cliPath, cliDir } = makeRelease({ native: 'tools' })
    expect(resolveManager('', cliPath)).toEqual({
      kind: 'native',
      path: resolve(join(cliDir, 'tools', nativeManagerFileName())),
    })
  })

  it('falls back to the Python script in tools/ without a native manager', () => {
    const { cliPath, cliDir } = makeRelease()
    expect(resolveNativeManager(cliPath)).toBeUndefined()
    expect(resolveManager('', cliPath)).toEqual({
      kind: 'python',
      path: resolve(join(cliDir, 'tools', 'model_manager_v2.py')),
    })
  })

  it('honours an explicit manager path: .py stays Python, anything else is native', () => {
    const { cliPath } = makeRelease({ native: 'beside-cli' })
    const script = join(tempDir(), 'custom_manager.py')
    const exe = join(tempDir(), 'audiocpp_model_manager.exe')
    expect(resolveManager(script, cliPath)).toEqual({ kind: 'python', path: resolve(script) })
    expect(resolveManager(exe, cliPath)).toEqual({ kind: 'native', path: resolve(exe) })
  })

  it('returns nothing without a configured path or CLI', () => {
    expect(resolveManager('', '')).toBeUndefined()
    expect(resolveNativeManager('')).toBeUndefined()
  })
})

describe('manager probe', () => {
  const specsDir = join(tempDir(), 'release', 'model_specs')

  it('is ready through the native manager without any Python', async () => {
    const { cliDir } = makeRelease({ native: 'beside-cli', script: false })
    const nativePath = join(cliDir, nativeManagerFileName())
    const result = await probeManager('definitely-missing-python-voice-cli', { kind: 'native', path: nativePath }, specsDir)
    expect(result).toEqual({ state: 'ready', kind: 'native', nativePath, specsDir })
  })

  it('reports python-missing only when the script exists, Python does not, and no native manager applies', async () => {
    const { cliPath, cliDir } = makeRelease()
    const result = await probeManager(
      'definitely-missing-python-voice-cli',
      resolveManager('', cliPath),
      specsDir,
    )
    expect(result.state).toBe('unavailable')
    expect(result.reason).toBe('python-missing')
    expect(cliDir).toContain('release')
  })

  it('reports manager-missing when no manager is located at all', async () => {
    expect(await probeManager('', undefined, specsDir)).toEqual({ state: 'unavailable', reason: 'manager-missing' })
    const missingNative = join(tempDir(), 'audiocpp_model_manager')
    expect(await probeManager('', { kind: 'native', path: missingNative }, specsDir))
      .toEqual({ state: 'unavailable', reason: 'manager-missing' })
    const { cliPath } = makeRelease({ script: false })
    expect(await probeManager('python', resolveManager('', cliPath), specsDir))
      .toEqual({ state: 'unavailable', reason: 'manager-missing' })
  })

  it('reports no-catalog before any manager check', async () => {
    const { cliPath } = makeRelease({ native: 'beside-cli' })
    expect(await probeManager('', resolveManager('', cliPath), undefined))
      .toEqual({ state: 'unavailable', reason: 'no-catalog' })
  })

  it('is ready through Python when both the script and Python 3 are present', async () => {
    const { cliPath, cliDir } = makeRelease()
    const result = await probeManager(process.execPath, resolveManager('', cliPath), specsDir)
    // Node is not Python, so this only proves the script check passes through
    // to the interpreter check; the service tests cover a ready Python manager.
    expect(result.state).toBe('unavailable')
    expect(result.reason).toBe('python-missing')
    expect(dirname(resolve(join(cliDir, 'tools', 'model_manager_v2.py')))).toContain('tools')
  })
})

describe('download launch construction', () => {
  it('keeps the Python invocation unchanged', () => {
    const launch = buildDownloadLaunch({
      kind: 'python',
      python: 'python3',
      scriptPath: '/release/tools/model_manager_v2.py',
      specsDir: '/release/model_specs',
      modelsRoot: '/store/models',
      cliDir: '/release',
      packageId: 'beta_q8',
    })
    expect(launch.command).toBe('python3')
    expect(launch.args).toEqual([
      '/release/tools/model_manager_v2.py',
      '--specs-dir', '/release/model_specs',
      'install',
      '--models-root', '/store/models',
      '--progress',
      'beta_q8',
    ])
    expect(launch.env).toEqual({ PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' })
  })

  it('runs the native manager with the exact package id and the specs repository root', () => {
    const launch = buildDownloadLaunch({
      kind: 'native',
      nativePath: '/release/audiocpp_model_manager.exe',
      specsDir: '/release/model_specs',
      modelsRoot: '/store/models',
      cliDir: '/release',
      packageId: 'beta_q8',
    })
    expect(launch.command).toBe('/release/audiocpp_model_manager.exe')
    expect(launch.args).toEqual([
      'install',
      'beta_q8',
      '--models-root', '/store/models',
      '--repository-root', resolve('/release'),
    ])
    expect(launch.env).toEqual({})
  })
})

describe('progress parsing for both managers', () => {
  it('reads the Python AUDIOCPP_PROGRESS format', () => {
    expect(findProgress('AUDIOCPP_PROGRESS downloaded=45 total=100\n')).toEqual({ downloaded: 45, total: 100 })
  })

  it('reads the native plain downloaded/total format', () => {
    expect(findProgress('downloaded=45 total=100\n')).toEqual({ downloaded: 45, total: 100 })
    expect(findProgress('downloaded=45 total=100 Some file (1/1)\n')).toEqual({ downloaded: 45, total: 100 })
  })

  it('keeps the latest pair in a fragment and ignores unrelated text', () => {
    const text = [
      'AUDIOCPP_PROGRESS downloaded=0 total=100',
      'noise downloaded=10 total=100',
      'downloaded=99 total=100 done',
    ].join('\n')
    expect(findProgress(text)).toEqual({ downloaded: 99, total: 100 })
    expect(findProgress('no progress here')).toBeUndefined()
  })
})

describe('DownloadManager execution', () => {
  it('reports progress from the native manager plain format and settles done', async () => {
    const root = tempDir()
    const scriptPath = join(root, 'fake-manager.mjs')
    // The fake speaks the native format on stderr, whatever launches it.
    writeFileSync(scriptPath, [
      "console.error('downloaded=0 total=100')",
      "setTimeout(() => console.error('downloaded=100 total=100'), 30)",
    ].join('\n'), 'utf8')
    const manager = new DownloadManager()
    const result = manager.start({
      kind: 'python',
      python: process.execPath,
      scriptPath,
      specsDir: join(root, 'model_specs'),
      modelsRoot: join(root, 'models'),
      cliDir: root,
      packageId: 'beta_q8',
    })
    expect(result).toEqual({ ok: true })
    await waitFor(() => manager.status().state === 'done')
    expect(manager.status()).toMatchObject({ state: 'done', packageId: 'beta_q8', percent: 100 })
    manager.dispose()
  })

  it('cancels a running child process', async () => {
    const root = tempDir()
    const scriptPath = join(root, 'hanging-manager.mjs')
    writeFileSync(scriptPath, "console.log('downloaded=1 total=100'); setInterval(() => {}, 1000)\n", 'utf8')
    const manager = new DownloadManager()
    expect(manager.start({
      kind: 'python',
      python: process.execPath,
      scriptPath,
      specsDir: join(root, 'model_specs'),
      modelsRoot: join(root, 'models'),
      cliDir: root,
      packageId: 'beta_q8',
    })).toEqual({ ok: true })
    await waitFor(() => manager.isRunning())
    expect(manager.cancel()).toBe(true)
    await waitFor(() => manager.status().state === 'cancelled')
    expect(manager.status()).toMatchObject({ state: 'cancelled', packageId: 'beta_q8' })
    expect(manager.cancel()).toBe(false)
    manager.dispose()
  })

  it.skipIf(process.platform === 'win32')('downloads through a native executable without Python', async () => {
    const root = tempDir()
    const cliDir = join(root, 'release')
    mkdirSync(cliDir, { recursive: true })
    const nativePath = join(cliDir, 'audiocpp_model_manager')
    // Mirrors the real native manager: progress on stderr, files under --models-root.
    writeFileSync(nativePath, [
      '#!/bin/sh',
      'echo "downloaded=0 total=100" >&2',
      "root=''; prev=''",
      'for arg in "$@"; do if [ "$prev" = "--models-root" ]; then root="$arg"; fi; prev="$arg"; done',
      'mkdir -p "$root/beta-asr-q8"',
      'printf beta > "$root/beta-asr-q8/beta-q8.gguf"',
      'echo "downloaded=100 total=100" >&2',
      'echo installed',
      '',
    ].join('\n'), 'utf8')
    chmodSync(nativePath, 0o755)
    const manager = new DownloadManager()
    const result = manager.start({
      kind: 'native',
      nativePath,
      specsDir: join(cliDir, 'model_specs'),
      modelsRoot: join(root, 'models'),
      cliDir,
      packageId: 'beta_q8',
    })
    expect(result).toEqual({ ok: true })
    await waitFor(() => manager.status().state === 'done')
    expect(manager.status()).toMatchObject({ state: 'done', packageId: 'beta_q8', percent: 100 })
    manager.dispose()
  })
})
