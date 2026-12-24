/** Window shortcuts contributed to DSH's editable keyboard command catalog. */
import { allVoiceControls, isModifierKeyCode, voiceControlForTarget } from './controls.ts'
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

/**
 * Tracks physically held keys so a push-to-talk press can name the main
 * key of its chord. DSH's shortcut command fires on keydown and reports
 * no key, so the capture-phase window listener below records the code
 * first; the main key is the most recent non-modifier still held. When
 * nothing non-modifier is held (the capture missed the press), the main
 * key stays unknown and the control falls back to any main-key release.
 */
export interface DictationKeyTracker {
  recordDown(code: string): void
  recordUp(code: string): void
  mainKeyCode(): string | undefined
  clearDown(): void
}

export function createDictationKeyTracker(): DictationKeyTracker {
  const down = new Set<string>()
  return {
    recordDown(code) {
      if (code !== '') down.add(code)
    },
    recordUp(code) {
      down.delete(code)
    },
    mainKeyCode() {
      let main: string | undefined
      for (const code of down) {
        if (!isModifierKeyCode(code)) main = code
      }
      return main
    },
    clearDown() {
      down.clear()
    },
  }
}

/** Build the command definitions; exposed for tests and the client entry. */
export function voiceShortcutCommands(
  labelFor: (key: string) => string = defaultLabel,
  tracker?: DictationKeyTracker,
): ShortcutCommandLike[] {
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
        // Push-to-talk: the DSH command fires on press, so it only ever
        // starts. The matching release is forwarded separately (see
        // registerVoiceShortcuts) and stops the recording there.
        if (control.isPushToTalk?.() === true && typeof control.pressDictation === 'function') {
          const mainKeyCode = tracker?.mainKeyCode()
          return { status: 'handled', run: () => { control.pressDictation?.(mainKeyCode) } }
        }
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
  const tracker = createDictationKeyTracker()
  const disposers: Array<() => void> = []
  try {
    for (const command of voiceShortcutCommands(labelFor, tracker)) {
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
  // Observe keydowns in the capture phase so the main key of a chord is
  // known when DSH runs the command on the same press, and forward every
  // keyup as a possible push-to-talk release. Only the recording control
  // acts on a release; idle controls ignore it. Listening never alters
  // the events themselves.
  const view = typeof window === 'undefined' ? undefined : window
  const onKeyDown = (event: KeyboardEvent): void => { tracker.recordDown(event.code) }
  const onKeyUp = (event: KeyboardEvent): void => {
    tracker.recordUp(event.code)
    for (const control of allVoiceControls()) control.releaseDictation?.(event.code)
  }
  const onBlur = (): void => { tracker.clearDown() }
  view?.addEventListener('keydown', onKeyDown, true)
  view?.addEventListener('keyup', onKeyUp, true)
  view?.addEventListener('blur', onBlur)
  return () => {
    view?.removeEventListener('keydown', onKeyDown, true)
    view?.removeEventListener('keyup', onKeyUp, true)
    view?.removeEventListener('blur', onBlur)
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
