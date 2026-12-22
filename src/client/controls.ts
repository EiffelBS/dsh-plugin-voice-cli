/** DOM and command bridges between the composer activity and window shortcuts. */

export interface VoiceControl {
  /** Start recording when idle, or stop when already recording. */
  toggleDictation(): void
  /** Undo the last inserted dictation when it is still the latest edit. */
  undoLastTranscription(): void
  /** Whether the last dictation can currently be undone. */
  canUndo(): boolean
}

const controls = new Map<HTMLElement, VoiceControl>()

/** Register one mounted composer activity root for shortcut targeting. */
export function registerVoiceControl(root: HTMLElement, control: VoiceControl): () => void {
  controls.set(root, control)
  return () => {
    if (controls.get(root) === control) controls.delete(root)
  }
}

function isVisible(root: HTMLElement): boolean {
  if (!root.isConnected) return false
  const view = root.ownerDocument.defaultView
  if (view === null) return false
  const style = view.getComputedStyle(root)
  if (style.display === 'none' || style.visibility === 'hidden') return false
  const rects = root.getClientRects()
  if (rects.length > 0) return true
  const bounds = root.getBoundingClientRect()
  return bounds.width > 0 || bounds.height > 0
}

/**
 * Resolve the activity that belongs to the conversation receiving keyboard input.
 * With a surrounding conversation occurrence, its own mounted control wins. Outside
 * one, an unambiguous single visible control may handle the shortcut.
 */
export function voiceControlForTarget(target: Element | null): VoiceControl | undefined {
  const visible = [...controls].filter(([root]) => isVisible(root))
  if (visible.length === 0) return undefined
  const occurrence = target?.closest('[data-conversation-session]') ?? null
  if (occurrence !== null) return visible.find(([root]) => occurrence.contains(root))?.[1]
  return visible.length === 1 ? visible[0]?.[1] : undefined
}

/** Find the Lexical draft editor that shares a composer with this activity. */
export function findDraftEditor(anchor: Element | null): HTMLElement | null {
  if (anchor === null) return null
  const document = anchor.ownerDocument
  let node: Element | null = anchor.parentElement
  while (node !== null && node !== document.body && node !== document.documentElement) {
    const candidates = node.querySelectorAll<HTMLElement>('[role="textbox"][contenteditable="true"], [contenteditable="true"][role="textbox"]')
    for (const candidate of candidates) {
      if (candidate === anchor || candidate.contains(anchor)) continue
      if (candidate.matches('[disabled], [aria-disabled="true"], [inert]')) continue
      return candidate
    }
    if (node.matches('[data-conversation-session], [data-conversation-region]')) break
    node = node.parentElement
  }
  return null
}

/** Focus the draft editor without scrolling the conversation. */
export function focusDraftEditor(editor: HTMLElement | null): void {
  if (editor === null || !editor.isConnected) return
  try {
    editor.focus({ preventScroll: true })
  } catch {
    try { editor.focus() } catch { /* focus is best-effort */ }
  }
}

function isApple(editor: HTMLElement): boolean {
  const platform = editor.ownerDocument.defaultView?.navigator.platform ?? ''
  return /mac|iphone|ipad|ipod/i.test(platform)
}

/**
 * Ask the focused Lexical editor to undo its latest edit. The synthetic
 * keyboard event follows Lexical's own undo chord without invoking another
 * plugin's shortcut or touching browser history.
 */
export function dispatchEditorUndo(editor: HTMLElement): boolean {
  const view = editor.ownerDocument.defaultView
  if (view === null) return false
  const apple = isApple(editor)
  const init = {
    key: 'z',
    code: 'KeyZ',
    keyCode: 90,
    which: 90,
    ctrlKey: !apple,
    metaKey: apple,
    altKey: false,
    shiftKey: false,
    bubbles: true,
    cancelable: true,
  } as KeyboardEventInit
  const event = new view.KeyboardEvent('keydown', init)
  editor.dispatchEvent(event)
  return event.defaultPrevented
}
