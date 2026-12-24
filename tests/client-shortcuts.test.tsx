// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  dispatchEditorUndo,
  findDraftEditor,
  focusDraftEditor,
  isModifierKeyCode,
  registerVoiceControl,
  voiceControlForTarget,
  type VoiceControl,
} from '../src/client/controls.ts'
import {
  openShortcutReference,
  registerVoiceShortcuts,
  voiceShortcutCommands,
  createDictationKeyTracker,
  type ShortcutCommandLike,
} from '../src/client/shortcuts.ts'

afterEach(() => {
  document.body.innerHTML = ''
})

function makeRoot(): HTMLElement {
  const root = document.createElement('span')
  Object.defineProperty(root, 'getClientRects', { value: () => [{ width: 28, height: 28 }] })
  return root
}

function makeOccurrence(id: string): { occurrence: HTMLElement; root: HTMLElement; target: HTMLElement } {
  const occurrence = document.createElement('section')
  occurrence.setAttribute('data-conversation-session', id)
  const root = makeRoot()
  const target = document.createElement('div')
  occurrence.append(root, target)
  document.body.append(occurrence)
  return { occurrence, root, target }
}

function fakeControl(overrides: Partial<VoiceControl> = {}): VoiceControl & {
  toggleDictation: ReturnType<typeof vi.fn>
  pressDictation: ReturnType<typeof vi.fn>
  releaseDictation: ReturnType<typeof vi.fn>
  isPushToTalk: ReturnType<typeof vi.fn>
  undoLastTranscription: ReturnType<typeof vi.fn>
  canUndo: ReturnType<typeof vi.fn>
} {
  return {
    toggleDictation: vi.fn(),
    pressDictation: vi.fn(),
    releaseDictation: vi.fn(),
    isPushToTalk: vi.fn(() => false),
    undoLastTranscription: vi.fn(),
    canUndo: vi.fn(() => true),
    ...overrides,
  } as VoiceControl & {
    toggleDictation: ReturnType<typeof vi.fn>
    pressDictation: ReturnType<typeof vi.fn>
    releaseDictation: ReturnType<typeof vi.fn>
    isPushToTalk: ReturnType<typeof vi.fn>
    undoLastTranscription: ReturnType<typeof vi.fn>
    canUndo: ReturnType<typeof vi.fn>
  }
}

describe('voice CLI shortcut commands', () => {
  it('registers two editable commands with non-conflicting defaults and unregisters both', () => {
    const registered: ShortcutCommandLike[] = []
    const disposed: string[] = []
    const shortcuts = {
      register(command: ShortcutCommandLike) {
        registered.push(command)
        return () => { disposed.push(command.id) }
      },
    }
    const dispose = registerVoiceShortcuts(shortcuts, key => `label:${key}`)
    expect(registered.map(command => command.id)).toEqual(['voiceCli.toggleDictation', 'voiceCli.undoLastTranscription'])
    expect(registered[0]?.label()).toBe('label:shortcut.dictate')
    expect(registered[1]?.label()).toBe('label:shortcut.undo')
    expect(registered[0]?.defaults['desktop:windows']).toEqual({ code: 'Space', modifiers: ['primary', 'shift'] })
    expect(registered[0]?.defaults['web:windows']).toEqual({ code: 'Space', modifiers: ['primary', 'shift'] })
    expect(registered[1]?.defaults['desktop:windows']).toEqual({ code: 'KeyZ', modifiers: ['primary', 'alt'] })
    expect(registered[1]?.defaults['web:macos']).toEqual({ code: 'KeyZ', modifiers: ['primary', 'alt'] })
    expect(registered[0]?.regions).toEqual(['page', 'editable'])
    expect(registered[0]?.modals).toEqual([])
    expect(registered[0]?.aliases).toContain('dictate')
    expect(registered[1]?.aliases).toContain('undo transcription')
    dispose()
    expect(disposed).toEqual(['voiceCli.toggleDictation', 'voiceCli.undoLastTranscription'])
  })

  it('rolls back the first command when registering the second one fails', () => {
    const active = new Set<string>()
    const disposed: string[] = []
    const shortcuts = {
      register(command: ShortcutCommandLike) {
        if (command.id === 'voiceCli.undoLastTranscription') throw new Error('Reserved shortcut default: ' + command.id)
        active.add(command.id)
        return () => {
          if (!active.delete(command.id)) return
          disposed.push(command.id)
        }
      },
    }
    expect(() => registerVoiceShortcuts(shortcuts)).toThrow('Reserved shortcut default: voiceCli.undoLastTranscription')
    expect([...active]).toEqual([])
    expect(disposed).toEqual(['voiceCli.toggleDictation'])
  })

  it('routes shortcuts to the conversation occurrence that owns the focused target', () => {
    const first = makeOccurrence('first')
    const second = makeOccurrence('second')
    const controlA = fakeControl()
    const controlB = fakeControl()
    const unregisterA = registerVoiceControl(first.root, controlA)
    const unregisterB = registerVoiceControl(second.root, controlB)
    const [dictate, undo] = voiceShortcutCommands(key => key)

    const resolvedA = dictate!.resolve({ modal: null, region: 'editable', target: first.target })
    expect(resolvedA.status).toBe('handled')
    if (resolvedA.status === 'handled') resolvedA.run()
    expect(controlA.toggleDictation).toHaveBeenCalledTimes(1)
    expect(controlB.toggleDictation).not.toHaveBeenCalled()

    const resolvedB = undo!.resolve({ modal: null, region: 'page', target: second.target })
    expect(resolvedB.status).toBe('handled')
    if (resolvedB.status === 'handled') resolvedB.run()
    expect(controlB.undoLastTranscription).toHaveBeenCalledTimes(1)
    expect(controlA.undoLastTranscription).not.toHaveBeenCalled()

    // Outside any conversation occurrence, two visible controls are ambiguous.
    const outside = document.createElement('button')
    document.body.append(outside)
    expect(dictate!.resolve({ modal: null, region: 'page', target: outside }).status).toBe('pass')
    expect(dictate!.resolve({ modal: null, region: 'page', target: null }).status).toBe('pass')

    // Modals and terminals never start dictation or undo.
    expect(dictate!.resolve({ modal: 'settings', region: 'editable', target: first.target }).status).toBe('pass')
    expect(dictate!.resolve({ modal: null, region: 'terminal', target: first.target }).status).toBe('pass')

    unregisterB()
    const single = dictate!.resolve({ modal: null, region: 'page', target: outside })
    expect(single.status).toBe('handled')
    if (single.status === 'handled') single.run()
    expect(controlA.toggleDictation).toHaveBeenCalledTimes(2)

    controlA.canUndo.mockReturnValue(false)
    const blocked = undo!.resolve({ modal: null, region: 'page', target: outside })
    expect(blocked.status).toBe('blocked')
    if (blocked.status === 'blocked') expect(blocked.reason).toBe('undoUnavailable')

    unregisterA()
  })

  it('tracks the held main key of a chord, ignoring pure modifiers', () => {
    const tracker = createDictationKeyTracker()
    expect(isModifierKeyCode('ShiftLeft')).toBe(true)
    expect(isModifierKeyCode('Space')).toBe(false)
    tracker.recordDown('ControlLeft')
    tracker.recordDown('ShiftLeft')
    expect(tracker.mainKeyCode()).toBeUndefined()
    tracker.recordDown('Space')
    expect(tracker.mainKeyCode()).toBe('Space')
    // Key repeat of the held main key keeps the same answer.
    tracker.recordDown('Space')
    expect(tracker.mainKeyCode()).toBe('Space')
    // A modifier coming up first does not lose the main key.
    tracker.recordUp('ShiftLeft')
    expect(tracker.mainKeyCode()).toBe('Space')
    tracker.recordUp('Space')
    expect(tracker.mainKeyCode()).toBeUndefined()
    tracker.recordDown('KeyD')
    tracker.clearDown()
    expect(tracker.mainKeyCode()).toBeUndefined()
  })

  it('starts push-to-talk on press with the captured main key and forwards the release', () => {
    const occurrence = makeOccurrence('ptt')
    const control = fakeControl({ isPushToTalk: vi.fn(() => true) })
    const unregister = registerVoiceControl(occurrence.root, control)
    const registered: ShortcutCommandLike[] = []
    const dispose = registerVoiceShortcuts({
      register(command: ShortcutCommandLike) {
        registered.push(command)
        return () => undefined
      },
    }, key => key)
    const dictate = registered[0]!

    window.dispatchEvent(new window.KeyboardEvent('keydown', { code: 'ControlLeft', bubbles: true }))
    window.dispatchEvent(new window.KeyboardEvent('keydown', { code: 'ShiftLeft', bubbles: true }))
    window.dispatchEvent(new window.KeyboardEvent('keydown', { code: 'Space', bubbles: true }))
    const resolved = dictate.resolve({ modal: null, region: 'editable', target: occurrence.target })
    expect(resolved.status).toBe('handled')
    if (resolved.status === 'handled') resolved.run()
    expect(control.pressDictation).toHaveBeenCalledWith('Space')
    expect(control.toggleDictation).not.toHaveBeenCalled()

    // Every keyup is forwarded; the control decides whether it is the release.
    window.dispatchEvent(new window.KeyboardEvent('keyup', { code: 'ShiftLeft', bubbles: true }))
    window.dispatchEvent(new window.KeyboardEvent('keyup', { code: 'Space', bubbles: true }))
    expect(control.releaseDictation).toHaveBeenCalledWith('ShiftLeft')
    expect(control.releaseDictation).toHaveBeenCalledWith('Space')

    // Disposing removes the window listeners as well as the commands.
    dispose()
    control.releaseDictation.mockClear()
    window.dispatchEvent(new window.KeyboardEvent('keyup', { code: 'Space', bubbles: true }))
    expect(control.releaseDictation).not.toHaveBeenCalled()
    unregister()
  })

  it('keeps toggle routing when push-to-talk is off', () => {
    const occurrence = makeOccurrence('toggle')
    const control = fakeControl()
    const unregister = registerVoiceControl(occurrence.root, control)
    const [dictate] = voiceShortcutCommands(key => key, createDictationKeyTracker())
    window.dispatchEvent(new window.KeyboardEvent('keydown', { code: 'Space', bubbles: true }))
    const resolved = dictate!.resolve({ modal: null, region: 'editable', target: occurrence.target })
    expect(resolved.status).toBe('handled')
    if (resolved.status === 'handled') resolved.run()
    expect(control.toggleDictation).toHaveBeenCalledTimes(1)
    expect(control.pressDictation).not.toHaveBeenCalled()
    window.dispatchEvent(new window.KeyboardEvent('keyup', { code: 'Space', bubbles: true }))
    unregister()
  })
})

describe('composer editor helpers', () => {
  it('finds and focuses the draft editor that shares the composer with the activity', () => {
    const composer = document.createElement('div')
    const editor = document.createElement('div')
    editor.setAttribute('role', 'textbox')
    editor.setAttribute('contenteditable', 'true')
    editor.tabIndex = 0
    const toolbar = document.createElement('div')
    const activity = document.createElement('span')
    toolbar.append(activity)
    composer.append(editor, toolbar)
    document.body.append(composer)

    expect(findDraftEditor(null)).toBeNull()
    expect(findDraftEditor(activity)).toBe(editor)
    focusDraftEditor(editor)
    expect(document.activeElement).toBe(editor)
    focusDraftEditor(null)
  })

  it('sends the editor an undo chord without Alt or Shift', () => {
    const editor = document.createElement('div')
    document.body.append(editor)
    let seen: KeyboardEvent | null = null
    editor.addEventListener('keydown', (event) => {
      event.preventDefault()
      seen = event as KeyboardEvent
    })
    expect(dispatchEditorUndo(editor)).toBe(true)
    expect(seen).not.toBeNull()
    const key = seen as unknown as KeyboardEvent
    expect(key.key).toBe('z')
    expect(key.code).toBe('KeyZ')
    expect(key.ctrlKey || key.metaKey).toBe(true)
    expect(key.altKey).toBe(false)
    expect(key.shiftKey).toBe(false)
    expect(key.defaultPrevented).toBe(true)
  })

  it('reports an unhandled undo chord without claiming success', () => {
    const editor = document.createElement('div')
    document.body.append(editor)
    expect(dispatchEditorUndo(editor)).toBe(false)
  })

  it('unregisters a control without disturbing a later registration on the same root', () => {
    const occurrence = makeOccurrence('one')
    const first = fakeControl()
    const second = fakeControl()
    const unregisterFirst = registerVoiceControl(occurrence.root, first)
    const unregisterSecond = registerVoiceControl(occurrence.root, second)
    unregisterFirst()
    expect(voiceControlForTarget(occurrence.target)).toBe(second)
    unregisterSecond()
    expect(voiceControlForTarget(occurrence.target)).toBeUndefined()
  })

  it('opens the DSH keyboard shortcuts dialog through menu invocation', () => {
    const invoke = vi.fn()
    expect(openShortcutReference({ register: () => () => {}, registry: { invoke } })).toBe(true)
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(invoke.mock.calls[0]?.[0]).toBe('shortcuts.open')
    expect(invoke.mock.calls[0]?.[1]).toMatchObject({ modal: null, region: 'page' })
    expect(invoke.mock.calls[0]?.[1]?.target).toBe(document.activeElement)
  })

  it('reports when the shortcut dialog cannot be opened', () => {
    expect(openShortcutReference({ register: () => () => {} })).toBe(false)
    expect(openShortcutReference({
      register: () => () => {},
      registry: { invoke: () => { throw new Error('unavailable') } },
    })).toBe(false)
  })
})
