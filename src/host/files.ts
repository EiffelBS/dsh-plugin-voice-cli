/** Read-only directory listing for choosing the audio.cpp executable in the plugin UI. */
import { accessSync, constants as fsConstants, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import type { PickerEntry, PickerListing, PickerRoot } from '../protocol.ts'

/** Upper bound on entries returned per folder. */
export const MAX_PICKER_ENTRIES = 500

function isProgramFile(path: string, name: string): boolean {
  if (process.platform === 'win32') return /\.(?:exe|com|bat|cmd)$/i.test(name)
  try {
    accessSync(path, fsConstants.X_OK)
    return true
  } catch {
    return false
  }
}

function pickerRoots(): PickerRoot[] {
  if (process.platform !== 'win32') return [{ name: '/', path: '/' }]
  const roots: PickerRoot[] = []
  for (let code = 67; code <= 90; code += 1) {
    const root = `${String.fromCharCode(code)}:\\`
    try {
      if (statSync(root).isDirectory()) roots.push({ name: root, path: root })
    } catch {
      // Drive letters without mounted media are omitted.
    }
  }
  return roots
}

function programPriority(name: string): number {
  return /^audiocpp_cli(?:\.exe)?$/i.test(name) ? 0 : 1
}

/**
 * List one folder for the program chooser. Missing requested paths fall back
 * to the host account's home so opening with an old configured path still
 * shows a usable starting point. Only folders and program candidates are
 * returned; hidden names are omitted.
 * @param requested - absolute folder (or program path, whose folder is listed).
 * @returns one listing level with roots and navigation target.
 */
export function listPickerDirectory(requested: string): PickerListing {
  const home = resolve(homedir())
  if (requested !== '' && !isAbsolute(requested)) throw new Error('picker path must be absolute')
  let target = requested === '' ? home : resolve(requested)
  try {
    const info = statSync(target)
    if (!info.isDirectory()) target = info.isFile() ? dirname(target) : home
  } catch {
    target = home
  }

  const dirents = readdirSync(target, { withFileTypes: true })
  const entries: PickerEntry[] = []
  for (const entry of dirents) {
    if (entry.name.startsWith('.')) continue
    const full = join(target, entry.name)
    let info: ReturnType<typeof statSync>
    try {
      info = statSync(full)
    } catch {
      continue
    }
    if (info.isDirectory()) {
      entries.push({ name: entry.name, path: full, kind: 'directory' })
    } else if (info.isFile() && isProgramFile(full, entry.name)) {
      entries.push({ name: entry.name, path: full, kind: 'file' })
    }
  }
  entries.sort((left, right) => {
    const kindOrder = Number(left.kind === 'file') - Number(right.kind === 'file')
    if (kindOrder !== 0) return kindOrder
    if (left.kind === 'file') {
      const priorityOrder = programPriority(left.name) - programPriority(right.name)
      if (priorityOrder !== 0) return priorityOrder
    }
    return left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
  })
  const truncated = entries.length > MAX_PICKER_ENTRIES
  if (truncated) entries.length = MAX_PICKER_ENTRIES
  const parentPath = dirname(target)
  return {
    path: target,
    parent: parentPath === target ? null : parentPath,
    home,
    roots: pickerRoots(),
    entries,
    truncated,
  }
}
