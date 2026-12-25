import katex from 'katex'
import { BANGLA_FONTS, DECK_FONTS, fontsReady } from '../fonts'
import { SLIDE_H, SLIDE_W, Stage } from '../stage/stage'
import { blocksOf, checkStructure, type Deck, type Problem } from './load'

const BANGLA = /[\u0980-\u09ff]/
const MARGIN = 60

interface Finding { problems: string[]; oddFonts: Set<string>; plainBangla: boolean }

// A slide is never changed in place, so what was measured stays true until its CSS changes.
const measured = new WeakMap<CSSStyleSheet, WeakMap<HTMLElement, Finding>>()

/** Lay slides out at full size, off screen, and measure what only shows up once they are drawn. */
export async function checkDeck(deck: Deck): Promise<Problem[]> {
  const known = measured.get(deck.sheet) ?? new WeakMap<HTMLElement, Finding>()
  measured.set(deck.sheet, known)

  if (deck.slides.some((s) => !known.has(s))) {
    const host = document.createElement('div')
    host.style.cssText = `position:fixed;left:-10000px;top:0;width:${SLIDE_W}px;height:${SLIDE_H}px;visibility:hidden`
    document.body.append(host)
    try {
      await fontsReady
      const stage = new Stage(host)
      stage.update(deck, (i) => !known.has(deck.slides[i]))
      await Promise.allSettled(
        stage.slides.flatMap((s) => [...s.querySelectorAll('img')].map((img) => img.decode())),
      )
      deck.slides.forEach((slide, i) => {
        if (!known.has(slide)) known.set(slide, checkSlide(stage.slides[i], checkStructure(slide)))
      })
    } finally {
      host.remove()
    }
  }

  const problems: Problem[] = []
  const fix = (text: string, slide?: number) => problems.push({ kind: 'fix', text, slide })
  const found = deck.slides.map((s) => known.get(s)!)
  found.forEach((f, i) => f.problems.forEach((text) => fix(text, i + 1)))
  if (/\d(?:\.\d+)?v(?:w|h|min|max)\b/.test(deck.css.replace(/data:[^"')]+/g, ''))) {
    fix('Sizes in vw or vh change with the window. Use px.')
  }
  for (const font of new Set(found.flatMap((f) => [...f.oddFonts]))) {
    fix(`Uses the font ${font}, which is not one of the app's fonts, so text may look different on another computer.`)
  }
  if (looksLikeBijoy(deck)) {
    fix('Some text looks like Bangla typed in Bijoy (SutonnyMJ). Rewrite it in Unicode Bangla.')
  }
  if (found.some((f) => f.plainBangla)) {
    fix('Some Bangla text has no Bangla font set. Add "Noto Sans Bengali" or "Noto Serif Bengali" to its font-family.')
  }
  return problems
}

interface Box { left: number; top: number; right: number; bottom: number }

function checkSlide(slide: HTMLElement, problems: string[]): Finding {
  const oddFonts = new Set<string>()
  let plainBangla = false
  const fix = (text: string) => problems.push(text)
  const origin = slide.getBoundingClientRect()
  const local = (r: Box): Box => ({
    left: r.left - origin.left, top: r.top - origin.top, right: r.right - origin.left, bottom: r.bottom - origin.top,
  })
  const written: { id: string; box: Box; slack: number }[] = []

  for (const el of slide.querySelectorAll<HTMLElement>('[data-math]')) {
    try {
      katex.renderToString(el.dataset.math ?? '', { strict: false })
    } catch {
      fix(`The equation in "${el.closest('.block')?.id ?? el.id}" is not valid LaTeX: ${el.dataset.math}`)
    }
  }

  for (const block of blocksOf(slide)) {
    const type = block.dataset.type
    const box = local(block.getBoundingClientRect())
    const texts = type === 'addon' ? [] : textNodes(block)
    let content = box
    let slack = 2

    if (type === 'math') {
      // The direct children, whatever KaTeX calls them: it has renamed its classes before.
      const parts = [...block.querySelectorAll('.katex-html > *')].map((e) => local(e.getBoundingClientRect()))
      slack = parseFloat(getComputedStyle(block).fontSize) * 0.2
      if (parts.length) content = union(parts)
      if (content.right - content.left > box.right - box.left + 2) {
        fix(`The equation "${block.id}" is wider than its block. Widen the block or use a smaller font.`)
      }
    } else if (texts.length && type !== 'chart') {
      const range = document.createRange()
      const rects: Box[] = []
      let smallest = Infinity
      let tight = false
      for (const t of texts) {
        const style = getComputedStyle(t.parentElement!)
        const size = parseFloat(style.fontSize)
        smallest = Math.min(smallest, size)
        // Line boxes are often taller than the letters in them.
        slack = Math.max(slack, size * 0.35)
        range.selectNodeContents(t)
        rects.push(...[...range.getClientRects()].map(local))
        const families = style.fontFamily.split(',').map((f) => f.trim().replace(/^["']|["']$/g, ''))
        if (!DECK_FONTS.includes(families[0])) oddFonts.add(families[0])
        if (BANGLA.test(t.data)) {
          if (!families.some((f) => BANGLA_FONTS.includes(f))) plainBangla = true
          if (parseFloat(style.lineHeight) < size * 1.25) tight = true
        }
      }
      if (rects.length) content = union(rects)
      if (smallest < 32) fix(`Text in "${block.id}" is ${Math.round(smallest)} px. Use at least 32 px so it can be read across a room.`)
      if (tight) fix(`Bangla lines in "${block.id}" are too close together. Use a line-height of at least 1.3 for titles and 1.6 for body text.`)
      if (block.style.height && content.bottom > box.bottom + slack) {
        fix(`Text in "${block.id}" is taller than its block by ${Math.round(content.bottom - box.bottom)} px.`)
      }
      if (content.right > box.right + slack) fix(`Text in "${block.id}" is wider than its block.`)
    }

    const words = texts.length > 0 && type !== 'chart' || type === 'math'
    const reach = words ? union([content, { ...box, right: content.right, bottom: content.bottom }]) : box
    const over = Math.max(-reach.left, -reach.top, reach.right - SLIDE_W, reach.bottom - SLIDE_H)
    // Shapes and pictures may run off the slide on purpose; words and add-ons may not.
    if (words || type === 'addon' || type === 'chart') {
      if (over > slack) fix(`"${block.id}" runs off the slide by ${Math.round(over)} px.`)
      else if (over + MARGIN > slack + 1) fix(`"${block.id}" is closer than ${MARGIN} px to the edge of the slide.`)
    } else if (box.left >= SLIDE_W || box.top >= SLIDE_H || box.right <= 0 || box.bottom <= 0) {
      fix(`"${block.id}" is completely outside the slide.`)
    }
    if (type === 'text' || type === 'math') written.push({ id: block.id, box: content, slack })
  }

  written.forEach((a, i) => {
    for (const b of written.slice(i + 1)) {
      const wide = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left)
      const tall = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top)
      if (wide > 2 && tall > Math.max(a.slack, b.slack)) fix(`"${a.id}" and "${b.id}" overlap.`)
    }
  })
  return { problems, oddFonts, plainBangla }
}

function textNodes(root: Element): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, (t) =>
    t.nodeValue?.trim() && !t.parentElement?.closest('.katex, .app-placeholder')
      ? NodeFilter.FILTER_ACCEPT
      : NodeFilter.FILTER_REJECT,
  )
  const out: Text[] = []
  while (walker.nextNode()) out.push(walker.currentNode as Text)
  return out
}

const union = (boxes: Box[]): Box => ({
  left: Math.min(...boxes.map((b) => b.left)), top: Math.min(...boxes.map((b) => b.top)),
  right: Math.max(...boxes.map((b) => b.right)), bottom: Math.max(...boxes.map((b) => b.bottom)),
})

/** Bijoy stores Bangla as Latin letters mixed with signs that never touch letters in English. */
export const isBijoy = (text: string) =>
  (text.match(/[A-Za-z][†‡©¨¯«ª]|[†‡©¨¯«ª][A-Za-z]/g)?.length ?? 0) > 5

const looksLikeBijoy = (deck: Deck) =>
  /Sutonny|Bijoy/i.test(deck.css) ||
  deck.slides.some((s) => s.querySelector('[style*="Sutonny" i], [style*="Bijoy" i]') || isBijoy(s.textContent ?? ''))

export function fixRequest(problems: Problem[]): string {
  const lines = problems
    .filter((p) => p.kind === 'fix')
    .map((p, i) => `${i + 1}. ${p.slide ? `Slide ${p.slide}: ` : ''}${p.text}`)
  return `The slide deck you wrote has the problems below. Fix them and return the complete corrected HTML file and nothing else. Follow the slide format instructions, keep every slide and block id the same, and change nothing that is not needed for these fixes.\n\n${lines.join('\n')}\n`
}
