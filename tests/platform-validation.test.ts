import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { findSpecsDirForCli, readCatalog } from '../src/host/catalog.ts'
import {
  brewPrefixForCliPath,
  defaultModelsRootForCli,
  installFileCandidates,
  installRootsForCli,
  unwrapExecWrapper,
} from '../src/host/install-layout.ts'
import { nativeManagerCandidates, resolveManager, resolveManagerScript, resolveNativeManager } from '../src/host/download.ts'
import {
  buildKdialogPickerCommand,
  buildMacPickerCommand,
  buildZenityPickerCommand,
  interpretMacPickerResult,
  interpretPosixPickerResult,
} from '../src/host/native-file-picker.ts'

const cleanup: string[] = []

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'voice-cli-platform-'))
  cleanup.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of cleanup.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Write a minimal ASR spec the catalog parser accepts. */
function writeSpec(dir: string): void {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'alpha_asr.json'), JSON.stringify({
    family: 'alpha_asr',
    display_name: 'Alpha ASR',
    category: 'asr',
    status: 'supported',
    voices: [], defaultVoice: '',
    tasks: ['asr'],
    languages: ['en'],
    options: { request: [] },
    packages: [{
      id: 'alpha_q8',
      display_name: 'Alpha ASR Q8',
      format: 'gguf',
      precision: 'q8_0',
      target_directory: 'Alpha-ASR-GGUF',
      files: ['alpha-q8.gguf'],
      default: true,
    }],
  }), 'utf8')
}

/**
 * A fake Homebrew prefix: <root>/Cellar/audio-cpp/0.9.9/libexec holding
 * bin/, model_specs/, and tools/, exactly as the upstream formula lays it
 * out. Returns the keg libexec folder and the real program path.
 */
function makeBrewFixture(): { root: string; libexec: string; cliPath: string } {
  const root = tempDir()
  const libexec = join(root, 'Cellar', 'audio-cpp', '0.9.9', 'libexec')
  const cliPath = join(libexec, 'bin', process.platform === 'win32' ? 'audiocpp_cli.exe' : 'audiocpp_cli')
  mkdirSync(join(libexec, 'bin'), { recursive: true })
  writeFileSync(cliPath, 'cli')
  writeSpec(join(libexec, 'model_specs'))
  mkdirSync(join(libexec, 'tools'), { recursive: true })
  writeFileSync(join(libexec, 'tools', 'model_manager_v2.py'), '# fake manager\n')
  return { root, libexec, cliPath }
}

describe('install layout derivation (POSIX paths, any host)', () => {
  it('keeps the portable folder first and derives parents only for bin/libexec folders', () => {
    expect(installRootsForCli('/tools/audio-v0.9.9/audiocpp_cli', { platform: 'darwin' })[0])
      .toBe('/tools/audio-v0.9.9')
    expect(installRootsForCli('/opt/homebrew/Cellar/audio-cpp/0.9.9/libexec/bin/audiocpp_cli', { platform: 'darwin' })).toEqual(
      expect.arrayContaining([
        '/opt/homebrew/Cellar/audio-cpp/0.9.9/libexec/bin',
        '/opt/homebrew/Cellar/audio-cpp/0.9.9/libexec',
        '/opt/homebrew/Cellar/audio-cpp/0.9.9',
        '/opt/homebrew/opt/audio-cpp/libexec',
        '/opt/homebrew/opt/audio-cpp',
      ]),
    )
    expect(installRootsForCli('/usr/local/Cellar/audio-cpp/0.10.0/bin/audiocpp_cli', { platform: 'darwin' })).toEqual(
      expect.arrayContaining([
        '/usr/local/Cellar/audio-cpp/0.10.0/bin',
        '/usr/local/Cellar/audio-cpp/0.10.0',
        '/usr/local/opt/audio-cpp/libexec',
      ]),
    )
  })

  it('routes a Homebrew bin wrapper to the stable opt link and installed kegs', () => {
    const roots = installRootsForCli('/opt/homebrew/bin/audiocpp_cli', {
      platform: 'darwin',
      cellarVersions: () => ['0.10.0', '0.9.9'],
    })
    expect(roots[0]).toBe('/opt/homebrew/bin')
    expect(roots).toEqual(expect.arrayContaining([
      '/opt/homebrew/opt/audio-cpp/libexec',
      '/opt/homebrew/Cellar/audio-cpp/0.10.0/libexec',
      '/opt/homebrew/Cellar/audio-cpp/0.9.9/libexec',
    ]))
    // Newest keg is offered before older ones.
    expect(roots.indexOf('/opt/homebrew/Cellar/audio-cpp/0.10.0/libexec'))
      .toBeLessThan(roots.indexOf('/opt/homebrew/Cellar/audio-cpp/0.9.9/libexec'))
  })

  it('deduplicates roots and ignores relative program paths', () => {
    const roots = installRootsForCli('/opt/homebrew/bin/audiocpp_cli', { platform: 'linux' })
    expect(new Set(roots).size).toBe(roots.length)
    expect(installRootsForCli('relative/audiocpp_cli', { platform: 'linux' })).toEqual([])
    expect(installRootsForCli('', { platform: 'linux' })).toEqual([])
  })

  it('builds manager candidates under every root, beside the program first', () => {
    const candidates = nativeManagerCandidates('/opt/homebrew/bin/audiocpp_cli', 'darwin')
    expect(candidates[0]).toBe('/opt/homebrew/bin/audiocpp_model_manager')
    expect(candidates).toContain('/opt/homebrew/bin/tools/audiocpp_model_manager')
    expect(candidates).toContain('/opt/homebrew/opt/audio-cpp/libexec/bin/audiocpp_model_manager')
    expect(nativeManagerCandidates('', 'darwin')).toEqual([])
    expect(installFileCandidates('/opt/homebrew/bin/audiocpp_cli', [['tools', 'model_manager_v2.py']], { platform: 'darwin' }))
      .toContain('/opt/homebrew/opt/audio-cpp/libexec/tools/model_manager_v2.py')
  })
})

describe('default models folder per layout', () => {
  it('uses <prefix>/var/audio-cpp/models for Cellar and opt program paths', () => {
    expect(defaultModelsRootForCli('/opt/homebrew/Cellar/audio-cpp/0.9.9/libexec/bin/audiocpp_cli', { platform: 'darwin' }))
      .toBe('/opt/homebrew/var/audio-cpp/models')
    expect(defaultModelsRootForCli('/opt/homebrew/opt/audio-cpp/libexec/bin/audiocpp_cli', { platform: 'darwin' }))
      .toBe('/opt/homebrew/var/audio-cpp/models')
    expect(defaultModelsRootForCli('/home/linuxbrew/.linuxbrew/Cellar/audio-cpp/1.0/libexec/bin/audiocpp_cli', { platform: 'linux' }))
      .toBe('/home/linuxbrew/.linuxbrew/var/audio-cpp/models')
  })

  it('treats a known brew bin wrapper as Homebrew only with a brew marker', () => {
    expect(defaultModelsRootForCli('/opt/homebrew/bin/audiocpp_cli', {
      platform: 'darwin',
      hasBrewMarker: () => true,
    })).toBe('/opt/homebrew/var/audio-cpp/models')
    // A manual copy in a brew `bin` folder without any audio-cpp keg keeps
    // the historical beside-the-program default.
    expect(defaultModelsRootForCli('/opt/homebrew/bin/audiocpp_cli', {
      platform: 'darwin',
      hasBrewMarker: () => false,
    })).toBe('/opt/homebrew/bin/models')
    expect(brewPrefixForCliPath('/opt/homebrew/bin/audiocpp_cli', { platform: 'darwin', hasBrewMarker: () => true }))
      .toBe('/opt/homebrew')
  })

  it('keeps models beside a portable program', () => {
    expect(defaultModelsRootForCli('/tools/audio/audiocpp_cli', { platform: 'linux' })).toBe('/tools/audio/models')
    expect(defaultModelsRootForCli('', { platform: 'linux' })).toBe('')
  })
})

describe('exec wrapper unwrapping', () => {
  it('reads the Homebrew write_exec_script form', () => {
    const script = '#!/bin/sh\nexec "/opt/homebrew/Cellar/audio-cpp/0.9.9/libexec/bin/audiocpp_cli" "$@"\n'
    expect(unwrapExecWrapper(script)).toBe('/opt/homebrew/Cellar/audio-cpp/0.9.9/libexec/bin/audiocpp_cli')
  })

  it('accepts the manager wrapper and single-quoted targets', () => {
    expect(unwrapExecWrapper("exec '/usr/local/Cellar/audio-cpp/1.0/libexec/bin/audiocpp_model_manager' \"$@\""))
      .toBe('/usr/local/Cellar/audio-cpp/1.0/libexec/bin/audiocpp_model_manager')
  })

  it('rejects binaries, oversized text, and unrelated exec lines', () => {
    expect(unwrapExecWrapper('not a script')).toBeUndefined()
    expect(unwrapExecWrapper('#!/bin/sh\nexec "/usr/bin/something_else" "$@"')).toBeUndefined()
    expect(unwrapExecWrapper(`\0 exec "/opt/homebrew/bin/audiocpp_cli"`)).toBeUndefined()
    expect(unwrapExecWrapper('x'.repeat(70 * 1024))).toBeUndefined()
    expect(unwrapExecWrapper('')).toBeUndefined()
  })
})

describe('Homebrew layout on disk', () => {
  it('finds model_specs, the native manager, and the Python fallback in a keg libexec', () => {
    const { root, libexec, cliPath } = makeBrewFixture()
    expect(findSpecsDirForCli(cliPath, '')).toBe(join(libexec, 'model_specs'))
    expect(readCatalog(cliPath, '').specsDir).toBe(join(libexec, 'model_specs'))
    expect(defaultModelsRootForCli(cliPath)).toBe(join(root, 'var', 'audio-cpp', 'models'))

    const managerName = process.platform === 'win32' ? 'audiocpp_model_manager.exe' : 'audiocpp_model_manager'
    writeFileSync(join(libexec, 'bin', managerName), 'native manager')
    expect(resolveNativeManager(cliPath)).toBe(join(libexec, 'bin', managerName))
    expect(resolveManager('', cliPath)).toEqual({ kind: 'native', path: join(libexec, 'bin', managerName) })
    // Without the native program, the keg's Python manager is the fallback,
    // not a tools folder beside the wrapper.
    rmSync(join(libexec, 'bin', managerName))
    expect(resolveManager('', cliPath)).toEqual({
      kind: 'python',
      path: join(libexec, 'tools', 'model_manager_v2.py'),
    })
    expect(resolveManagerScript('', cliPath)).toBe(join(libexec, 'tools', 'model_manager_v2.py'))
  })

  it('follows an exec wrapper in a bin folder to the real keg installation', () => {
    const { root, libexec, cliPath } = makeBrewFixture()
    const wrapperDir = join(root, 'homebrew-bin')
    mkdirSync(wrapperDir, { recursive: true })
    const wrapper = join(wrapperDir, process.platform === 'win32' ? 'audiocpp_cli.exe' : 'audiocpp_cli')
    writeFileSync(wrapper, `#!/bin/sh\nexec "${cliPath}" "$@"\n`, 'utf8')
    expect(findSpecsDirForCli(wrapper, '')).toBe(join(libexec, 'model_specs'))
    expect(defaultModelsRootForCli(wrapper)).toBe(join(root, 'var', 'audio-cpp', 'models'))
    expect(resolveManagerScript('', wrapper)).toBe(join(libexec, 'tools', 'model_manager_v2.py'))
  })

  it.skipIf(process.platform === 'win32')('follows the opt symlink to the keg libexec', () => {
    const { root, libexec, cliPath } = makeBrewFixture()
    const optLibexec = join(root, 'opt', 'audio-cpp', 'libexec')
    mkdirSync(join(root, 'opt', 'audio-cpp'), { recursive: true })
    symlinkSync(libexec, optLibexec, 'dir')
    const viaOpt = join(optLibexec, 'bin', 'audiocpp_cli')
    // Canonicalized through the symlink: compare against the real keg path
    // (macOS tmpdirs live under a /var -> /private/var symlink).
    expect(findSpecsDirForCli(viaOpt, '')).toBe(realpathSync(join(libexec, 'model_specs')))
    expect(findSpecsDirForCli(cliPath, '')).toBe(join(libexec, 'model_specs'))
  })

  it('still prefers a portable model_specs beside the program over every other layout', () => {
    const { root, libexec, cliPath } = makeBrewFixture()
    const portableDir = join(root, 'portable')
    writeSpec(join(portableDir, 'model_specs'))
    const portableCli = join(portableDir, 'audiocpp_cli')
    writeFileSync(portableCli, 'cli')
    expect(findSpecsDirForCli(portableCli, '')).toBe(join(portableDir, 'model_specs'))
    expect(findSpecsDirForCli(cliPath, '')).toBe(join(libexec, 'model_specs'))
    expect(defaultModelsRootForCli(portableCli)).toBe(join(portableDir, 'models'))
  })
})

describe('native picker commands (macOS and Linux)', () => {
  it('passes the macOS title and folder as argv, never interpolated into the script', () => {
    const invocation = buildMacPickerCommand('Choisir "le" programme', '/Users/tester/Audio Stuff')
    expect(invocation.command).toBe('osascript')
    expect(invocation.args[0]).toBe('-e')
    expect(invocation.args[2]).toBe('--')
    expect(invocation.args[3]).toBe('Choisir "le" programme')
    expect(invocation.args[4]).toBe('/Users/tester/Audio Stuff')
    const script = invocation.args[1] ?? ''
    expect(script).toContain('choose file with prompt promptText')
    expect(script).toContain('default location (POSIX file startDir)')
    expect(script).toContain('return POSIX path of chosen')
    expect(script).not.toContain('Choisir')
    expect(script).not.toContain('Audio Stuff')
  })

  it('maps macOS results: picked path, user cancel (-128), and failures', () => {
    expect(interpretMacPickerResult({ code: 0, stdout: '/opt/homebrew/bin/audiocpp_cli\n', stderr: '' }))
      .toEqual({ outcome: 'picked', path: '/opt/homebrew/bin/audiocpp_cli' })
    expect(interpretMacPickerResult({ code: 1, stdout: '', stderr: 'execution error: User canceled. (-128)' }))
      .toEqual({ outcome: 'cancelled' })
    expect(interpretMacPickerResult({ code: 1, stdout: '', stderr: 'no script language' }))
      .toEqual({ outcome: 'unavailable' })
    expect(interpretMacPickerResult({ code: null, stdout: '', stderr: '', spawnError: Object.assign(new Error('ENOENT'), { code: 'ENOENT' }) }))
      .toEqual({ outcome: 'unavailable' })
  })

  it('builds the zenity command with a folder filename and the kdialog fallback', () => {
    expect(buildZenityPickerCommand('Choose the program', '/home/tester/tools')).toEqual({
      command: 'zenity',
      args: ['--file-selection', '--title=Choose the program', '--filename=/home/tester/tools/'],
      env: {},
    })
    expect(buildZenityPickerCommand('Choose', '/home/tester/tools/').args[2]).toBe('--filename=/home/tester/tools/')
    expect(buildKdialogPickerCommand('Choose the program', '/home/tester/tools')).toEqual({
      command: 'kdialog',
      args: ['--getopenfilename', '/home/tester/tools', '--title', 'Choose the program'],
      env: {},
    })
  })

  it('maps zenity/kdialog results: exit 0 picks, exit 1 cancels, anything else is unavailable', () => {
    expect(interpretPosixPickerResult({ code: 0, stdout: '/home/tester/bin/audiocpp_cli\n', stderr: '' }))
      .toEqual({ outcome: 'picked', path: '/home/tester/bin/audiocpp_cli' })
    expect(interpretPosixPickerResult({ code: 1, stdout: '', stderr: '' })).toEqual({ outcome: 'cancelled' })
    expect(interpretPosixPickerResult({ code: 255, stdout: '', stderr: 'no display' })).toEqual({ outcome: 'unavailable' })
    expect(interpretPosixPickerResult({ code: 0, stdout: '  \n', stderr: '' })).toEqual({ outcome: 'unavailable' })
    expect(interpretPosixPickerResult({ code: null, stdout: '', stderr: '', spawnError: Object.assign(new Error('ENOENT'), { code: 'ENOENT' }) }))
      .toEqual({ outcome: 'unavailable' })
  })
})
