/** DOM and command bridges between the composer activity and window shortcuts. */

export interface VoiceControl {
  /** Start recording when idle, or stop when already recording. */
  toggleDictation(): void
  /**
   * Push-to-talk press: start recording only. A press while a dictation is
   * already starting or recording is ignored, so key repeat and a second
   * press never toggle it off. `mainKeyCode` is the KeyboardEvent.code of
   * the pressed chord's main key, when the shortcut layer could capture
   * it; the matching release is reported through releaseDictation.
   */
  pressDictation?(mainKeyCode?: string): void
  /**
   * Push-to-talk release of `mainKeyCode`: stop recording and transcribe.
   * Idle controls ignore it, and when the main key is known a release of
   * any other key is ignored too (modifiers may come up first).
   */
  releaseDictation?(mainKeyCode?: string): void
  /** Whether this control currently uses hold-to-talk shortcut behaviour. */
  isPushToTalk?(): boolean
  /** Undo the last inserted dictation when it is still the latest edit. */
  undoLastTranscription(): void
  /** Whether the last dictation can currently be undone. */
  canUndo(): boolean
}

/** KeyboardEvent.code values that only modify a chord instead of carrying it. */
const MODIFIER_KEY_CODES: ReadonlySet<string> = new Set([
  'AltLeft', 'AltRight', 'AltGraph',
  'ControlLeft', 'ControlRight',
  'MetaLeft', 'MetaRight',
  'ShiftLeft', 'ShiftRight',
])

/** True when a KeyboardEvent.code is a pure chord modifier, never its main key. */
export function isModifierKeyCode(code: string): boolean {
  return MODIFIER_KEY_CODES.has(code)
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

/**
 * Every registered control, for push-to-talk release forwarding: a release
 * is only meaningful to the one control that is recording, and every other
 * control ignores it, so broadcasting a keyup never disturbs idle composers.
 */
export function allVoiceControls(): VoiceControl[] {
  return [...controls.values()]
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

/**
 * The selected range inside the draft editor, in draft coordinates, or null
 * when there is no usable selection. Draft coordinates join paragraphs with
 * a newline, which DOM ranges do not count, so each preceding paragraph
 * adds one. Editors holding reference chips or other non-editable nodes are
 * refused outright: their DOM text length does not match draft coordinates,
 * and the caller's captured caret span stays authoritative there.
 */
export function editorSelectionRange(editor: HTMLElement): { start: number; end: number } | null {
  const view = editor.ownerDocument.defaultView
  const selection = view?.getSelection()
  if (selection === undefined || selection === null || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (range.collapsed) return null
  if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return null
  if (editor.querySelector('[contenteditable="false"]') !== null) return null
  const start = draftOffsetOf(editor, range.startContainer, range.startOffset)
  const end = draftOffsetOf(editor, range.endContainer, range.endOffset)
  if (start === null || end === null || start >= end) return null
  return { start, end }
}

function draftOffsetOf(editor: HTMLElement, container: Node, offset: number): number | null {
  const document = editor.ownerDocument
  const probe = document.createRange()
  try {
    probe.setStart(editor, 0)
    probe.setEnd(container, offset)
  } catch {
    return null
  }
  const textLength = probe.toString().length
  let blockIndex: number
  if (container === editor) {
    blockIndex = offset
  } else {
    let node: Node = container
    while (node.parentNode !== null && node.parentNode !== editor) node = node.parentNode
    if (node.parentNode !== editor) return null
    blockIndex = [...editor.childNodes].indexOf(node as ChildNode)
    if (blockIndex < 0) return null
  }
  // One newline joins each pair of paragraphs before the point.
  return textLength + blockIndex
}

/**
 * The draft editor's current text, one line per top-level block (paragraph,
 * heading, list), for read-aloud. Falls back to the editor's plain text
 * content when it holds no block children. Returns '' when there is no
 * editor or the draft is empty.
 */
export function draftTextOf(editor: HTMLElement | null): string {
  if (editor === null || !editor.isConnected) return ''
  const blocks: string[] = []
  for (const child of [...editor.childNodes]) {
    const text = (child.textContent ?? '').replace(/\s+/g, ' ').trim()
    if (text !== '') blocks.push(text)
  }
  if (blocks.length > 0) return blocks.join('\n')
  return (editor.textContent ?? '').replace(/\s+/g, ' ').trim()
}

/**
 * The assistant prose belonging to the message whose action row carries
 * `anchor`, for read-aloud from the assistant-actions slot.
 *
 * That slot receives only the durable message id — the message text itself
 * is not part of its owner props — so the text is read from the rendered
 * message around the anchor: climb from the turn tail (`[data-turn-tail]`)
 * to the smallest ancestor that holds prose but no other turn tail, and
 * collect its outermost prose elements (paragraphs, headings, list items,
 * quotes) outside the tail. Returns '' when no prose can be found, in
 * which case the caller explains instead of reading something wrong.
 *
 * Only the final reply is read — never the turn's thinking or tool-call
 * process blocks (the shell's own copy action likewise keeps only text
 * blocks). The tail element itself is the reply container, so its prose
 * wins first; the ancestor fallback additionally skips every process
 * subtree, feature-detected from the shell's turn-process markers and
 * reasoning/thinking/tool module classes. Returns '' when no reply prose
 * can be found, in which case the caller explains instead of reading
 * something wrong.
 */
export function assistantTextForAction(anchor: HTMLElement | null): string {
  if (anchor === null || !anchor.isConnected) return ''
  const tail = anchor.closest('[data-turn-tail]')
  if (tail === null) return ''
  const tailText = proseTextOf(tail, anchor)
  if (tailText !== '') return tailText
  let container: HTMLElement | null = tail.parentElement
  let plainRoot: HTMLElement | null = null
  while (container !== null && container !== anchor.ownerDocument.body) {
    if (container.querySelectorAll('[data-turn-tail]').length > 1) break
    plainRoot = container
    const text = proseTextOf(container, tail)
    if (text !== '') return text
    container = container.parentElement
  }
  // In the live chat the reply body is a preceding sibling of the tail
  // inside the multi-turn timeline column: the climb above stops at that
  // column, so read the sibling region between the previous turn's tail
  // and this one as its own scope.
  const siblings = precedingTurnSiblings(tail)
  if (siblings.length > 0) {
    const siblingText = proseOfRoots(siblings, anchor)
    if (siblingText !== '') return siblingText
  }
  // Bare-text replies (no prose elements) can sit either inside the tail
  // or in the markdown body beside it, while the tail's own action row
  // carries metadata text (usage, clock time) that must never be read.
  if (plainRoot !== null) {
    const plainText = plainTextOf(plainRoot, anchor, tail)
    if (plainText !== '') return plainText
  }
  if (siblings.length > 0) {
    const plainText = plainTextOfRoots([...siblings, tail], anchor, tail)
    if (plainText !== '') return plainText
  }
  return ''
}

/**
 * The turn number of the rendered turn tail carrying `anchor`, from the
 * shell's `data-turn-tail` marker. Used to match a finalized-turn hint from
 * the conversation store to the Listen action rendered for that turn.
 * Returns null outside a turn tail or when the marker carries no number.
 */
export function assistantTurnOf(anchor: Element | null): number | null {
  const tail = anchor?.closest('[data-turn-tail]')
  if (tail === null || tail === undefined) return null
  const turn = Number(tail.getAttribute('data-turn-tail'))
  return Number.isInteger(turn) && turn >= 0 ? turn : null
}

/**
 * Sibling subtrees of this turn that precede its tail inside the first
 * ancestor holding several turn tails (the timeline column), stopping at
 * the previous turn's tail. These carry the markdown reply body and the
 * process narration in document order.
 */
function precedingTurnSiblings(tail: Element): Element[] {
  let child: Element = tail
  let parent: Element | null = tail.parentElement
  while (parent !== null && parent !== tail.ownerDocument.body
    && parent.querySelectorAll('[data-turn-tail]').length <= 1) {
    child = parent
    parent = parent.parentElement
  }
  if (parent === null || parent === tail.ownerDocument.body) return []
  const siblings: Element[] = []
  let previous: Element | null = child.previousElementSibling
  while (previous !== null) {
    if (previous.hasAttribute('data-turn-tail') || previous.querySelector('[data-turn-tail]') !== null) break
    siblings.unshift(previous)
    previous = previous.previousElementSibling
  }
  return siblings
}

function proseOfRoots(roots: readonly Element[], exclude: Element): string {
  const candidates = roots.flatMap(root => [...root.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, blockquote')])
    .filter(candidate => !exclude.contains(candidate) && !isProcessProse(candidate))
  const blocks: string[] = []
  for (const candidate of candidates) {
    if (candidates.some(other => other !== candidate && other.contains(candidate))) continue
    const text = spokenText(textExcludingCode(candidate))
    if (text !== '') blocks.push(text)
  }
  return blocks.join('\n').trim()
}

/**
 * Text of an element with inline-code and code-block subtrees removed:
 * paths, commands, and identifiers in `code` formatting are meant to be
 * seen, not heard letter by letter.
 */
function textExcludingCode(element: Element): string {
  const pieces: string[] = []
  const visit = (node: Node): void => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) {
        pieces.push(child.textContent ?? '')
        continue
      }
      if (child.nodeType !== 1) continue
      const childElement = child as Element
      if (childElement.tagName === 'CODE' || childElement.tagName === 'PRE') continue
      visit(childElement)
    }
  }
  visit(element)
  return pieces.join('')
}

/**
 * Tidy read-aloud text after code removal: collapse whitespace, drop
 * empty brackets the removed span may leave behind, and pull closing
 * punctuation back against the preceding word.
 */
function spokenText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\(\s*\)/g, '')
    .replace(/\[\s*\]/g, '')
    .replace(/\s+([,.)\]])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Plain-text fallback for replies the shell renders without prose block
 * elements (a short greeting can be a bare text node beside the tail):
 * every text node of the given roots that is neither inside a button nor
 * inside a process subtree (thinking/tool calls) nor inside our own
 * action span nor inside the tail's action row (whose usage/clock
 * metadata is not reply text), joined in document order.
 */
function plainTextOf(container: Element, anchor: Element, tail: Element): string {
  return plainTextOfRoots([container], anchor, tail)
}

function plainTextOfRoots(roots: readonly Element[], anchor: Element, tail: Element): string {
  const pieces: string[] = []
  // Our own action span (it carries a <style> block whose CSS text must
  // never be read) is skipped as a whole subtree.
  const ownRoot = anchor.closest('.vc-listenAction')
  const visit = (node: Node): void => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) {
        const text = (child.textContent ?? '').replace(/\s+/g, ' ').trim()
        if (text !== '') pieces.push(text)
        continue
      }
      if (child.nodeType !== 1) continue
      const element = child as Element
      if (element === ownRoot || element === anchor || anchor.contains(element)) continue
      if (element.tagName === 'BUTTON' || element.tagName === 'STYLE' || element.tagName === 'SCRIPT') continue
      if (element.tagName === 'CODE' || element.tagName === 'PRE') continue
      if (element.closest('[data-turn-process], [data-turn-process-messages], [data-turn-process-tool-calls], [data-turn-process-subagents]') !== null) continue
      // The tail's action row (copy/like/share, token usage, clock time)
      // lives inside the tail; metadata there is never reply text.
      if (element !== tail && tail.contains(element)
        && typeof element.className === 'string'
        && element.className.toLowerCase().includes('actions')) continue
      visit(element)
    }
  }
  for (const root of roots) visit(root)
  return spokenText(pieces.join(' '))
}

/**
 * Whether a prose candidate belongs to the turn's process narration
 * (thinking/reasoning or tool calls) rather than the final reply.
 * Feature-detected from the shell's markers: `data-turn-process*`
 * containers, or a reasoning/thinking/tool module class on an ancestor
 * (hashed CSS-module class names keep those words as suffixes).
 */
function isProcessProse(candidate: Element): boolean {
  if (candidate.closest('[data-turn-process], [data-turn-process-messages], [data-turn-process-tool-calls], [data-turn-process-subagents]') !== null) {
    return true
  }
  let ancestor: Element | null = candidate
  while (ancestor !== null) {
    const tokens = typeof ancestor.className === 'string' ? ancestor.className.toLowerCase().split(/\s+/) : []
    if (tokens.some(token => token.includes('reasoning') || token.includes('thinking')
      || token.includes('toolcall') || token.includes('tool-call'))) {
      return true
    }
    ancestor = ancestor.parentElement
  }
  return false
}

function proseTextOf(container: Element, exclude: Element): string {
  const candidates = [...container.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, blockquote')]
    .filter(candidate => !exclude.contains(candidate) && !isProcessProse(candidate))
  const blocks: string[] = []
  for (const candidate of candidates) {
    // Outermost prose elements only: a candidate inside another candidate
    // is already covered by its ancestor's text.
    if (candidates.some(other => other !== candidate && other.contains(candidate))) continue
    const text = spokenText(textExcludingCode(candidate))
    if (text !== '') blocks.push(text)
  }
  return blocks.join('\n').trim()
}

/** Copy text to the clipboard, with a textarea fallback for older engines. */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText !== undefined) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* fall through to the textarea path */
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    area.setSelectionRange(0, text.length)
    const copied = document.execCommand('copy')
    area.remove()
    return copied
  } catch {
    return false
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
