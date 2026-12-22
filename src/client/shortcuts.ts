/** Window shortcuts contributed to DSH's editable keyboard command catalog. */
import { voiceControlForTarget } from './controls.ts'
import { en } from './locales.ts'

export interface ShortcutBindingLike {
  readonly code: string
  readonly secondCode?: string
  readonly modifiers: readonly string[]
}

export interface ShortcutContextLike {
  readonly modal: string | null
  readonly region: 'page' | 'editable' | 'terminal'
  readonly target: Element | null
}

export type ShortcutResolutionLike =
  | { readonly status: 'handled'; run(): void }
  | { readonly status: 'blocked'; readonly reason: string }
  | { readonly status: 'pass' }

export interface ShortcutCommandLike {
  readonly id: string
  readonly label: () => string
  readonly aliases: readonly string[]
  readonly defaults: Readonly<Record<string, ShortcutBindingLike>>
  readonly regions: readonly string[]
  readonly modals: readonly string[]
  resolve(context: ShortcutContextLike): ShortcutResolutionLike
}

export interface ShortcutsServiceLike {
  register(command: ShortcutCommandLike): () => void
  /** Runtime registry behind DSH's shortcut service, feature-detected below. */
  readonly registry?: {
    invoke(id: string, context: ShortcutContextLike): void
  }
}

const DICTATE_DEFAULTS: Readonly<Record<string, ShortcutBindingLike>> = {
  'desktop:macos': { code: 'Space', modifiers: ['primary', 'shift'] },
  'desktop:windows': { code: 'Space', modifiers: ['primary', 'shift'] },
  'desktop:linux': { code: 'KeyD', modifiers: ['primary', 'shift'] },
  'web:macos': { code: 'Space', modifiers: ['primary', 'shift'] },
  'web:windows': { code: 'Space', modifiers: ['primary', 'shift'] },
}

const UNDO_DEFAULTS: Readonly<Record<string, ShortcutBindingLike>> = {
  'desktop:macos': { code: 'KeyZ', modifiers: ['primary', 'alt'] },
  'desktop:windows': { code: 'KeyZ', modifiers: ['primary', 'alt'] },
  'desktop:linux': { code: 'KeyU', modifiers: ['primary', 'alt'] },
  'web:macos': { code: 'KeyZ', modifiers: ['primary', 'alt'] },
  'web:windows': { code: 'KeyZ', modifiers: ['primary', 'alt'] },
}

function defaultLabel(key: string): string {
  return (en as Record<string, string>)[key] ?? key
}

/** Build the command definitions; exposed for tests and the client entry. */
export function voiceShortcutCommands(labelFor: (key: string) => string = defaultLabel): ShortcutCommandLike[] {
  return [
    {
      id: 'voiceCli.toggleDictation',
      label: () => labelFor('shortcut.dictate'),
      aliases: ['voice dictation', 'dictate', 'microphone', 'speech to text', 'transcription'],
      defaults: DICTATE_DEFAULTS,
      regions: ['page', 'editable'],
      modals: [],
      resolve(context) {
        if (context.modal !== null || context.region === 'terminal') return { status: 'pass' }
        const control = voiceControlForTarget(context.target)
        if (control === undefined) return { status: 'pass' }
        return { status: 'handled', run: () => { control.toggleDictation() } }
      },
    },
    {
      id: 'voiceCli.undoLastTranscription',
      label: () => labelFor('shortcut.undo'),
      aliases: ['undo dictation', 'undo transcription', 'remove transcription'],
      defaults: UNDO_DEFAULTS,
      regions: ['page', 'editable'],
      modals: [],
      resolve(context) {
        if (context.modal !== null || context.region === 'terminal') return { status: 'pass' }
        const control = voiceControlForTarget(context.target)
        if (control === undefined) return { status: 'pass' }
        if (!control.canUndo()) return { status: 'blocked', reason: labelFor('undoUnavailable') }
        return { status: 'handled', run: () => { control.undoLastTranscription() } }
      },
    },
  ]
}

/** Register both shortcuts and return one disposer that removes them. */
export function registerVoiceShortcuts(
  shortcuts: ShortcutsServiceLike,
  labelFor: (key: string) => string = defaultLabel,
): () => void {
  const disposers: Array<() => void> = []
  try {
    for (const command of voiceShortcutCommands(labelFor)) {
      disposers.push(shortcuts.register(command))
    }
  } catch (error) {
    // The registry has no unregister-by-id API: roll back the commands that
    // did register so a rejected default or conflict cannot leave a stale id.
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch { /* continue releasing earlier registrations */ }
    }
    throw error
  }
  return () => {
    for (const dispose of disposers) {
      try { dispose() } catch { /* continue removing the other command */ }
    }
  }
}

/**
 * Open DSH's built-in keyboard shortcuts dialog through the menu-invocation
 * path of its command registry. DSH 0.3.0-rc.4 publishes no service method for
 * opening the dialog, so the registry is optional and feature-detected; a
 * future release without it leaves the inline path hint in place.
 */
export function openShortcutReference(shortcuts: ShortcutsServiceLike): boolean {
  const registry = shortcuts.registry
  if (registry === undefined || typeof registry.invoke !== 'function') return false
  const active = typeof document === 'undefined' ? null : document.activeElement
  const target = typeof Element !== 'undefined' && active instanceof Element ? active : null
  try {
    registry.invoke('shortcuts.open', { modal: null, region: 'page', target })
    return true
  } catch {
    return false
  }
}
