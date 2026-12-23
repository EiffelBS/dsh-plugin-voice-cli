/** Open the host operating system's native file dialog for the audio.cpp executable. */
import { spawn } from 'node:child_process'
import { statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, resolve } from 'node:path'
import type { NativeProgramPick } from '../protocol.ts'

const PICKER_TIMEOUT_MS = 30 * 60 * 1000
const DEFAULT_TITLE = 'Choose the audio.cpp program'

export interface PickerCommandResult {
  code: number | null
  stdout: string
  stderr: string
  spawnError?: NodeJS.ErrnoException
}

/** Native dialogs only make sense in a local interactive desktop session. */
function hasLocalDesktop(env: NodeJS.ProcessEnv): boolean {
  if (env.SSH_CONNECTION !== undefined || env.SSH_CLIENT !== undefined || env.SSH_TTY !== undefined) return false
  if (process.platform === 'win32' || process.platform === 'darwin') return true
  if (process.platform === 'linux') return Boolean(env.DISPLAY || env.WAYLAND_DISPLAY)
  return false
}

/** Choose a useful starting folder and suggested file name from the saved CLI path. */
function resolveStart(initialPath: string): { directory: string; fileName: string } {
  const home = resolve(homedir())
  const defaultName = process.platform === 'win32' ? 'audiocpp_cli.exe' : 'audiocpp_cli'
  if (initialPath === '' || !isAbsolute(initialPath)) return { directory: home, fileName: defaultName }
  const target = resolve(initialPath)
  try {
    const info = statSync(target)
    if (info.isFile()) return { directory: dirname(target), fileName: basename(target) }
    if (info.isDirectory()) return { directory: target, fileName: defaultName }
  } catch {
    // The saved program may no longer exist; try its folder before settling on home.
  }
  const parent = dirname(target)
  try {
    if (statSync(parent).isDirectory()) return { directory: parent, fileName: basename(target) }
  } catch {
    // The saved folder is gone too; open home.
  }
  return { directory: home, fileName: defaultName }
}

function runPickerCommand(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv,
): Promise<PickerCommandResult> {
  return new Promise((resolveResult) => {
    let child: ReturnType<typeof spawn>
    try {
      child = spawn(command, args, {
        env: { ...process.env, ...env },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      resolveResult({ code: null, stdout: '', stderr: '', spawnError: error as NodeJS.ErrnoException })
      return
    }
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let stdout = ''
    let stderr = ''
    const finish = (result: PickerCommandResult): void => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      resolveResult(result)
    }
    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => { stdout += chunk })
    child.stderr?.on('data', (chunk: string) => { stderr += chunk })
    child.on('error', (error: NodeJS.ErrnoException) => {
      finish({ code: null, stdout, stderr, spawnError: error })
    })
    child.on('close', (code) => {
      finish({ code, stdout, stderr })
    })
    timer = setTimeout(() => {
      if (child.exitCode === null) child.kill()
    }, PICKER_TIMEOUT_MS)
    timer.unref?.()
  })
}

function windowsScript(): string {
  return [
    '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)',
    'Add-Type -AssemblyName System.Windows.Forms',
    '$dialog = New-Object System.Windows.Forms.OpenFileDialog',
    '$dialog.Title = $env:VOICE_CLI_PICKER_TITLE',
    "$dialog.Filter = '*.exe'",
    '$dialog.CheckFileExists = $true',
    '$dialog.CheckPathExists = $true',
    '$dialog.Multiselect = $false',
    '$dialog.RestoreDirectory = $true',
    '$start = $env:VOICE_CLI_PICKER_START',
    'if ($start -and (Test-Path -LiteralPath $start -PathType Container)) { $dialog.InitialDirectory = $start }',
    '$name = $env:VOICE_CLI_PICKER_FILE',
    'if ($name) { $dialog.FileName = $name }',
    '$owner = New-Object System.Windows.Forms.Form',
    '$owner.TopMost = $true',
    '$owner.ShowInTaskbar = $false',
    '$owner.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None',
    '$owner.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual',
    '$owner.Location = New-Object System.Drawing.Point(-30000, -30000)',
    '$owner.Opacity = 0',
    '$owner.Size = New-Object System.Drawing.Size(1, 1)',
    '$result = $dialog.ShowDialog($owner)',
    '$owner.Dispose()',
    'if ($result -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.FileName); exit 0 }',
    'exit 2',
  ].join('\n')
}

async function pickOnWindows(title: string, start: { directory: string; fileName: string }): Promise<NativeProgramPick> {
  const result = await runPickerCommand('powershell.exe', [
    '-NoProfile',
    '-STA',
    '-WindowStyle', 'Hidden',
    '-Command', windowsScript(),
  ], {
    VOICE_CLI_PICKER_TITLE: title,
    VOICE_CLI_PICKER_START: start.directory,
    VOICE_CLI_PICKER_FILE: start.fileName,
  })
  if (result.spawnError || result.code === null) return { outcome: 'unavailable' }
  if (result.code === 0) {
    const picked = result.stdout.trim()
    return picked !== '' ? { outcome: 'picked', path: picked } : { outcome: 'unavailable' }
  }
  return result.code === 2 ? { outcome: 'cancelled' } : { outcome: 'unavailable' }
}

/** One picker invocation: program, argument array, and extra environment. */
export interface PickerCommand {
  command: string
  args: string[]
  env: Record<string, string>
}

/**
 * macOS `osascript` invocation. The title and start folder travel as argv
 * after `--` and are read back as `item 1/2 of argv`, so a localized title
 * or a path with quotes can never break out of the AppleScript text.
 */
export function buildMacPickerCommand(title: string, startDir: string): PickerCommand {
  const script = [
    'on run argv',
    '  set promptText to item 1 of argv',
    '  set startDir to item 2 of argv',
    '  if startDir is "" then',
    '    set chosen to choose file with prompt promptText',
    '  else',
    '    set chosen to choose file with prompt promptText default location (POSIX file startDir)',
    '  end if',
    '  return POSIX path of chosen',
    'end run',
  ].join('\n')
  return { command: 'osascript', args: ['-e', script, '--', title, startDir], env: {} }
}

/** Map an `osascript` result to a pick: exit 0 picks, -128/user-cancel cancels. */
export function interpretMacPickerResult(result: PickerCommandResult): NativeProgramPick {
  if (result.spawnError || result.code === null) return { outcome: 'unavailable' }
  if (result.code === 0) {
    const picked = result.stdout.trim()
    return picked !== '' ? { outcome: 'picked', path: picked } : { outcome: 'unavailable' }
  }
  return /user cancel|-128/i.test(result.stderr) ? { outcome: 'cancelled' } : { outcome: 'unavailable' }
}

async function pickOnMac(title: string, start: { directory: string }): Promise<NativeProgramPick> {
  const invocation = buildMacPickerCommand(title, start.directory)
  const result = await runPickerCommand(invocation.command, invocation.args, invocation.env)
  return interpretMacPickerResult(result)
}

/** `zenity` invocation; `--filename` ends with a slash so it opens as a folder. */
export function buildZenityPickerCommand(title: string, startDir: string): PickerCommand {
  const startPath = startDir.endsWith('/') ? startDir : `${startDir}/`
  return {
    command: 'zenity',
    args: [
      '--file-selection',
      `--title=${title}`,
      `--filename=${startPath}`,
    ],
    env: {},
  }
}

/** `kdialog` fallback invocation, used only when `zenity` cannot start at all. */
export function buildKdialogPickerCommand(title: string, startDir: string): PickerCommand {
  return { command: 'kdialog', args: ['--getopenfilename', startDir, '--title', title], env: {} }
}

/** zenity and kdialog both report a chosen file on stdout with exit 0, and 1 on cancel. */
export function interpretPosixPickerResult(result: PickerCommandResult): NativeProgramPick {
  if (result.spawnError || result.code === null) return { outcome: 'unavailable' }
  if (result.code === 0) {
    const picked = result.stdout.trim()
    return picked !== '' ? { outcome: 'picked', path: picked } : { outcome: 'unavailable' }
  }
  return result.code === 1 ? { outcome: 'cancelled' } : { outcome: 'unavailable' }
}

async function pickOnLinux(title: string, start: { directory: string }): Promise<NativeProgramPick> {
  const zenityInvocation = buildZenityPickerCommand(title, start.directory)
  const zenity = await runPickerCommand(zenityInvocation.command, zenityInvocation.args, zenityInvocation.env)
  if (!zenity.spawnError) {
    return interpretPosixPickerResult(zenity)
  }
  const kdialogInvocation = buildKdialogPickerCommand(title, start.directory)
  const kdialog = await runPickerCommand(kdialogInvocation.command, kdialogInvocation.args, kdialogInvocation.env)
  return interpretPosixPickerResult(kdialog)
}

/**
 * Ask the host's operating system for an executable file. Returns unavailable,
 * never throws, when this is a remote/headless session or the dialog helper
 * cannot run, so the client can fall back to its in-app chooser.
 * @param options - current configured path and localized dialog title.
 * @returns the picked path, cancellation, or unavailability for fallback.
 */
export async function pickNativeProgramFile(options: {
  initialPath?: string
  title?: string
} = {}): Promise<NativeProgramPick> {
  if (!hasLocalDesktop(process.env)) return { outcome: 'unavailable' }
  const title = options.title?.trim() || DEFAULT_TITLE
  const start = resolveStart(options.initialPath?.trim() ?? '')
  try {
    if (process.platform === 'win32') return await pickOnWindows(title, start)
    if (process.platform === 'darwin') return await pickOnMac(title, start)
    if (process.platform === 'linux') return await pickOnLinux(title, start)
    return { outcome: 'unavailable' }
  } catch {
    return { outcome: 'unavailable' }
  }
}
