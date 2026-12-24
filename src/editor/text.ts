import { undraw } from '../stage/stage'

type CaretFinder = (x: number, y: number, options: { shadowRoots: Node[] }) => { offsetNode: Node; offset: number } | null

function caretAt(el: HTMLElement, { x, y }: { x: number; y: number }): Range | undefined {
  const find = (document as unknown as { caretPositionFromPoint?: CaretFinder }).caretPositionFromPoint
  const spot = find?.call(document, x, y, { shadowRoots: [el.getRootNode()] })
  if (!spot || !el.contains(spot.offsetNode)) return undefined
  const range = document.createRange()
  range.setStart(spot.offsetNode, spot.offset)
  return range
}

/** Typing inside one block on the slide. Nothing is stored until `finish`. */
export class TextEdit {
  private before: string
  private range?: Range

  constructor(readonly el: HTMLElement, point?: { x: number; y: number }) {
    // A drawn equation inside a sentence is one unbreakable letter.
    el.querySelectorAll<HTMLElement>('[data-math], svg').forEach((e) => e.setAttribute('contenteditable', 'false'))
    this.before = undraw(el).innerHTML
    el.contentEditable = 'true'
    el.spellcheck = false
    el.focus({ preventScroll: true })
    el.addEventListener('keydown', this.key)
    el.addEventListener('paste', this.paste)
    el.addEventListener('drop', this.drop)
    document.addEventListener('selectionchange', this.remember)
    const at = point && caretAt(el, point)
    if (at) this.select(at)
    else {
      const all = document.createRange()
      all.selectNodeContents(el)
      this.select(all)
    }
  }

  private get selection(): Selection | null {
    const root = this.el.getRootNode() as ShadowRoot & { getSelection?: () => Selection | null }
    return root.getSelection?.() ?? document.getSelection()
  }

  private select(range: Range) {
    this.selection?.removeAllRanges()
    this.selection?.addRange(range)
  }

  private remember = () => {
    const s = this.selection
    if (s?.rangeCount && this.el.contains(s.getRangeAt(0).startContainer)) this.range = s.getRangeAt(0).cloneRange()
  }

  /** A paragraph or heading cannot hold another paragraph, so Enter makes a line break there. */
  private get single() { return /^(p|h[1-6]|figcaption|blockquote|span)$/.test(this.el.localName) }

  private key = (e: KeyboardEvent) => {
    if (e.isComposing) return
    const command = (e.ctrlKey || e.metaKey) && !e.altKey
    if (command && e.key === '.') { e.preventDefault(); this.run('superscript') }
    else if (command && e.key === ',') { e.preventDefault(); this.run('subscript') }
    else if (e.key === 'Enter' && this.single) { e.preventDefault(); document.execCommand('insertLineBreak') }
  }

  private paste = (e: ClipboardEvent) => {
    e.preventDefault()
    e.stopPropagation()
    this.insert(e.clipboardData?.getData('text/plain') ?? '')
  }

  private drop = (e: DragEvent) => {
    e.preventDefault()
    this.insert(e.dataTransfer?.getData('text/plain') ?? '')
  }

  private insert(text: string) {
    text.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach((line, i) => {
      if (i) document.execCommand('insertLineBreak')
      if (line) document.execCommand('insertText', false, line)
    })
  }

  /** Bold, italic, superscript, subscript, or foreColor with a value, for the selected words. */
  run(command: string, value?: string) {
    if (this.range && this.el.getRootNode() !== document && !this.el.matches(':focus')) {
      this.el.focus({ preventScroll: true })
      this.select(this.range)
    }
    // Bold as a tag, colour as a style: what an AI would also write.
    document.execCommand('styleWithCSS', false, String(command === 'foreColor'))
    document.execCommand(command, false, value)
  }

  /** Stop typing. Returns the block as it should be stored, or undefined if nothing changed. */
  finish(): HTMLElement | undefined {
    const { el } = this
    el.removeEventListener('keydown', this.key)
    el.removeEventListener('paste', this.paste)
    el.removeEventListener('drop', this.drop)
    document.removeEventListener('selectionchange', this.remember)
    el.blur() // also ends a letter that is still being composed
    el.removeAttribute('contenteditable')
    el.removeAttribute('spellcheck')
    el.querySelectorAll('[contenteditable]').forEach((e) => e.removeAttribute('contenteditable'))
    const after = undraw(el)
    this.selection?.removeAllRanges()
    return after.innerHTML === this.before ? undefined : after
  }
}
