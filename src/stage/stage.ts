import katex from 'katex'
import katexCss from 'katex/dist/katex.min.css?inline'
import { type Deck, slidesOf } from '../deck/load'

export const SLIDE_W = 1920
export const SLIDE_H = 1080

const sheetFrom = (css: string) => {
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  return sheet
}

// Defaults a deck may override.
const base = sheetFrom(`
  :host { all: initial; display: block; }
  .deck { font-family: "Inter", "Noto Sans Bengali", sans-serif; }
  .slide { background: #fff; }
  .block { margin: 0; box-sizing: border-box; }
  [data-type="math"] { text-align: center; }
  .app-placeholder {
    width: 100%; height: 100%; min-height: 120px; box-sizing: border-box; padding: 32px;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px;
    border: 4px dashed currentColor; border-radius: 16px; opacity: .65; text-align: center;
    font: 400 32px/1.6 "Inter", "Noto Sans Bengali", sans-serif;
  }
  .app-placeholder b { font-size: 40px; }
`)

// Rules a deck may not break, whatever its own CSS says.
const guard = sheetFrom(`
  .deck {
    display: block !important; position: relative !important; margin: 0 !important; padding: 0 !important;
    width: ${SLIDE_W}px !important; height: ${SLIDE_H}px !important; min-height: 0 !important;
    max-width: none !important; transform: none !important; overflow: hidden !important;
  }
  .slide {
    display: block !important; position: absolute !important; inset: 0 !important; margin: 0 !important;
    width: ${SLIDE_W}px !important; height: ${SLIDE_H}px !important; min-height: 0 !important;
    max-width: none !important; box-sizing: border-box !important; overflow: hidden !important;
    transform: none !important; opacity: 1 !important; visibility: inherit !important;
  }
  .slide[data-app-off] { display: none !important; }
  .slide > .block { position: absolute !important; }
  .notes { display: none !important; }
  [data-app-wait] { visibility: hidden !important; }
  .katex-display { margin: 0 !important; text-align: inherit !important; }
  .katex-display > .katex { text-align: inherit !important; }
  .katex .brahmic_fallback { font-family: "Noto Serif Bengali", serif !important; }
`)
const math = sheetFrom(katexCss.replace(/@font-face\s*{[^}]*}/g, ''))

const ADDON_NAMES: Record<string, string> = {
  calculator: 'Calculator', model3d: '3D model', simulation: 'Simulation',
}

/** Shows a deck inside a Shadow DOM, so deck and app styles cannot touch each other. */
export class Stage {
  readonly slides: HTMLElement[]

  /** With `only`, the other slides are left empty: enough for a thumbnail. */
  constructor(host: HTMLElement, deck: Deck, only?: number) {
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
    root.adoptedStyleSheets = [base, math, deck.sheet, guard]
    const main = document.importNode(deck.main, only === undefined)
    if (only !== undefined) {
      slidesOf(deck.main).forEach((s, i) => main.append(document.importNode(s, i === only)))
    }
    this.slides = slidesOf(main)
    this.slides.forEach(draw)
    root.replaceChildren(main)
    main.addEventListener('click', (e) => {
      const link = (e.target as Element).closest('a')
      if (!link) return
      e.preventDefault() // never navigate away from the app
      if (/^https?:/.test(link.href)) window.open(link.href, '_blank', 'noopener')
    })
  }

  /** Show one slide with its first `revealed` clicks played. */
  show(index: number, revealed = Infinity) {
    this.slides.forEach((s, i) => s.toggleAttribute('data-app-off', i !== index))
    const slide = this.slides[index]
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

function draw(slide: HTMLElement) {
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
    if (!img.getAttribute('src')) img.replaceWith(placeholder('Picture needed', img.alt))
  })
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
