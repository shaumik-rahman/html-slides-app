import katex from 'katex'
import katexCss from 'katex/dist/katex.min.css?inline'
import { blocksOf, type Deck } from '../deck/load'
import { baseText, guardText, SLIDE_H, SLIDE_W } from './styles'

export { SLIDE_H, SLIDE_W }

const sheetFrom = (css: string) => {
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  return sheet
}

const base = sheetFrom(baseText)
const guard = sheetFrom(guardText)
export const mathText = katexCss.replace(/@font-face\s*{[^}]*}/g, '')
const math = sheetFrom(mathText)

export const ADDON_NAMES: Record<string, string> = {
  calculator: 'Calculator', model3d: '3D model', simulation: 'Simulation', phet: 'PhET simulation',
}

/** Shows a deck inside a Shadow DOM, so deck and app styles cannot touch each other. */
export class Stage {
  slides: HTMLElement[] = []
  /** The slide being shown. */
  shown?: HTMLElement
  readonly root: ShadowRoot
  private drawn = new Map<HTMLElement, HTMLElement>()

  constructor(host: HTMLElement) {
    this.root = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
  }

  /**
   * Draw the deck. Slides that have not changed keep their elements. Those that
   * `wanted` leaves out are empty, which is enough to keep their place in the order.
   */
  update(deck: Deck, wanted: (index: number) => boolean = () => true) {
    const drawn = new Map<HTMLElement, HTMLElement>()
    this.slides = deck.slides.map((source, i) => {
      if (!wanted(i)) return document.importNode(source, false)
      const slide = this.drawn.get(source) ?? draw(document.importNode(source, true))
      drawn.set(source, slide)
      return slide
    })
    this.drawn = drawn
    const main = document.importNode(deck.shell, false)
    this.slides.forEach((s) => s.removeAttribute('data-app-off'))
    main.append(...this.slides)
    main.addEventListener('click', (e) => {
      const link = (e.target as Element).closest('a')
      if (!link) return
      e.preventDefault() // never navigate away from the app
      if (/^https?:/.test(link.href)) window.open(link.href, '_blank', 'noopener')
    })
    this.root.adoptedStyleSheets = [base, math, deck.sheet, guard]
    this.root.replaceChildren(main)
    // Some decks hide every slide until a script picks one.
    for (const slide of drawn.values()) {
      if (!slide.hasAttribute('data-app-off') && getComputedStyle(slide).display === 'none') slide.setAttribute('data-app-show', '')
    }
  }

  /** The drawn block with this id on the slide being shown. */
  block(id: string): HTMLElement | undefined {
    return this.shown && blocksOf(this.shown).find((b) => b.id === id)
  }

  /** Show one slide with its first `revealed` clicks played. */
  show(index: number, revealed = Infinity) {
    this.slides.forEach((s, i) => s.toggleAttribute('data-app-off', i !== index))
    const slide = (this.shown = this.slides[index])
    const shown = new Set(stepsOf(slide).slice(0, revealed))
    slide.querySelectorAll<HTMLElement>('[data-step]').forEach((el) => {
      el.toggleAttribute('data-app-wait', !shown.has(stepNumber(el)))
    })
  }
}

const stepNumber = (el: HTMLElement) => Number(el.dataset.step) || 0

/** The distinct step numbers on a slide in order. 1, 2, 5 means three clicks. */
export const stepsOf = (slide: Element) =>
  [...new Set([...slide.querySelectorAll<HTMLElement>('[data-step]')].map(stepNumber))]
    .filter((n) => n > 0)
    .sort((a, b) => a - b)

function draw(slide: HTMLElement): HTMLElement {
  slide.querySelectorAll<HTMLElement>('[data-math]').forEach((el) => {
    katex.render(el.dataset.math ?? '', el, {
      displayMode: el.classList.contains('block'),
      throwOnError: false,
      strict: false,
    })
  })
  slide.querySelectorAll<HTMLElement>('[data-type="addon"]').forEach((el) => {
    let about = ''
    try {
      about = String(JSON.parse(el.dataset.params ?? '{}').describe ?? '')
    } catch { /* already reported when the deck was loaded */ }
    el.replaceChildren(placeholder(ADDON_NAMES[el.dataset.addon ?? ''] ?? 'Unknown add-on', about))
  })
  slide.querySelectorAll('img').forEach((img) => {
    if (img.getAttribute('src')) return
    const box = placeholder('Picture needed', img.alt)
    if (img.classList.contains('block')) {
      // The picture is the block itself, so the box takes its place.
      box.classList.add(...img.classList)
      box.id = img.id
      box.style.cssText = img.style.cssText
      box.dataset.type = 'image'
      img.replaceWith(box)
    } else {
      img.toggleAttribute('data-app-gone', true)
      img.after(box)
    }
  })
  return slide
}

/** A copy of a drawn element without anything that drawing or editing added. */
export function undraw(el: HTMLElement): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement
  copy.querySelectorAll('.app-placeholder').forEach((e) => e.remove())
  copy.querySelectorAll('[data-math]').forEach((e) => e.replaceChildren())
  for (const e of [copy, ...copy.querySelectorAll('*')]) {
    for (const name of ['data-app-gone', 'data-app-wait', 'data-app-live', 'contenteditable', 'spellcheck']) e.removeAttribute(name)
  }
  return copy
}

function placeholder(title: string, about: string) {
  const box = document.createElement('div')
  box.className = 'app-placeholder'
  const name = document.createElement('b')
  name.textContent = title
  box.append(name)
  if (about) box.append(about)
  return box
}
