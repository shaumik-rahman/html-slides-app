import { fontsReady } from '../fonts'
import { frameOf } from '../editor/geometry'
import { Stage, undraw } from '../stage/stage'
import { SLIDE_H, SLIDE_W } from '../stage/styles'
import { buildSheet } from './css'
import { blocksOf, type Deck } from './load'

// What a piece looked like is written onto it, because the rules that gave it
// that look often name the boxes it is taken out of.
const TEXT = [
  'color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-align',
  'text-transform', 'text-decoration-line', 'text-shadow', 'white-space', 'list-style-type',
]
const BOX = [
  'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat', 'border-top', 'border-right', 'border-bottom', 'border-left',
  'border-radius', 'box-shadow', 'opacity', 'object-fit',
]
const INNER = ['display', 'padding', 'margin', 'gap', 'flex-direction', 'align-items', 'justify-content', 'grid-template-columns', 'vertical-align', 'width', 'height']

const copyStyle = (from: Element, to: HTMLElement | SVGElement, names: string[]) => {
  const style = getComputedStyle(from)
  for (const name of names) to.style.setProperty(name, style.getPropertyValue(name))
}

const hasOwnText = (el: Element) => [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue!.trim())
const isWhole = (el: Element) =>
  hasOwnText(el) || /^(p|h[1-6]|ul|ol|dl|table|img|svg|figure|blockquote|pre)$/.test(el.localName) || el.hasAttribute('data-math') || el.hasAttribute('data-addon')
const isPainted = (el: Element) => {
  const s = getComputedStyle(el)
  return (
    !/^rgba\(.*, 0\)$/.test(s.backgroundColor) || s.backgroundImage !== 'none' || s.boxShadow !== 'none' ||
    ['Top', 'Right', 'Bottom', 'Left'].some((side) => parseFloat(s.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0)
  )
}
const typeOf = (el: Element) =>
  el.hasAttribute('data-math') ? 'math' : el.hasAttribute('data-addon') ? 'addon'
  : el.localName === 'img' || (el.localName === 'figure' && el.querySelector('img')) ? 'image'
  : el.localName === 'svg' ? 'chart' : 'text'

const isGood = (slide: HTMLElement) =>
  [...slide.children].every((el) =>
    el.classList.contains('notes') ||
    (el.classList.contains('block') && (el as HTMLElement).dataset.type && ['left', 'top', 'width'].every((p) => (el as HTMLElement).style.getPropertyValue(p).endsWith('px'))),
  )

export const needsTidy = (deck: Deck) => deck.slides.some((s) => !isGood(s))

/** Turn slides that ignore the format into movable blocks that look the same. */
export async function tidyDeck(deck: Deck): Promise<Deck> {
  await fontsReady
  // Sizes that follow the window were meant for a window the size of the slide.
  const fixed = (css: string) =>
    css.replace(/(-?\d*\.?\d+)(vw|vh|vmin|vmax)\b/g, (_, n: string, unit: string) =>
      `${Math.round(Number(n) * (unit === 'vw' || unit === 'vmax' ? SLIDE_W : SLIDE_H)) / 100}px`)
  const css = fixed(deck.css)
  const source: Deck = { ...deck, css, sheet: css === deck.css ? deck.sheet : buildSheet(css) }

  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${SLIDE_W}px;height:${SLIDE_H}px;visibility:hidden`
  document.body.append(host)
  try {
    const stage = new Stage(host)
    stage.update(source)
    await Promise.allSettled(stage.slides.flatMap((s) => [...s.querySelectorAll('img')].map((i) => i.decode())))
    const slides = deck.slides.map((slide, i) => {
      if (isGood(slide)) return slide
      stage.show(i)
      return tidySlide(slide, stage.slides[i], host)
    })
    return { ...source, slides }
  } finally {
    host.remove()
  }
}

function tidySlide(source: HTMLElement, drawn: HTMLElement, space: HTMLElement): HTMLElement {
  const slide = source.cloneNode(false) as HTMLElement
  const taken = new Set([slide.id, ...blocksOf(source).map((b) => b.id)])
  let count = 0
  const add = (from: HTMLElement, block: HTMLElement, type: string) => {
    const { cx, cy, w, h, angle } = frameOf(from, space)
    if (w < 1 || h < 1) return
    let id = from.classList.contains('block') ? from.id : ''
    while (!id || (id !== from.id && taken.has(id))) id = `${slide.id}-t${++count}`
    taken.add(id)
    // Text gets a little spare width, so rounding never moves a word to a new line.
    const spare = type === 'text' ? 2 : 0
    block.id = id
    block.className = [...from.classList].filter((c) => !/^katex|^app-/.test(c) && c !== 'block').concat('block').join(' ')
    block.dataset.type = type
    const px = (v: number) => `${Math.round(v * 10) / 10}px`
    Object.assign(block.style, {
      position: 'absolute', margin: '0', right: 'auto', bottom: 'auto', transform: 'none', boxSizing: 'border-box',
      maxWidth: 'none', left: px(cx - w / 2), top: px(cy - h / 2), width: px(w + spare),
      height: type === 'text' ? 'auto' : px(h), rotate: Math.abs(angle) > 0.05 ? `${angle}deg` : 'none',
    })
    slide.append(block)
  }
  const walk = (el: HTMLElement) => {
    if (el.classList.contains('notes') || getComputedStyle(el).display === 'none') return
    if (isWhole(el)) {
      const block = undraw(el)
      const [olds, news] = [[...el.querySelectorAll<HTMLElement>('*')], [...block.querySelectorAll<HTMLElement>('*')]]
      copyStyle(el, block, [...TEXT, ...BOX, 'padding', 'display', 'gap', 'align-items', 'justify-content', 'flex-direction'])
      if (/^inline/.test(block.style.display)) block.style.display = 'block'
      // Only where nothing was drawn inside do the old and new pieces match one to one.
      if (olds.length === news.length && el.localName !== 'svg') {
        olds.forEach((old, i) => {
          if (old.closest('svg')) return
          copyStyle(old, news[i], [...TEXT, ...BOX])
          if (!/^inline$/.test(getComputedStyle(old).display)) copyStyle(old, news[i], INNER.filter((n) => old.localName === 'img' || (n !== 'width' && n !== 'height')))
        })
      }
      return add(el, block, typeOf(el))
    }
    if (isPainted(el)) {
      const box = document.createElement('div')
      copyStyle(el, box, BOX)
      const block = undraw(box)
      add(el, block, 'shape')
      block.className = 'block' // its old class may bring back the padding and layout
    }
    ;[...el.children].forEach((child) => { if (child instanceof HTMLElement || child instanceof SVGElement) walk(child as HTMLElement) })
  }
  ;[...drawn.children].forEach((child) => walk(child as HTMLElement))
  const notes = [...source.children].find((e) => e.classList.contains('notes'))
  if (notes) slide.append(notes.cloneNode(true))
  return slide
}
