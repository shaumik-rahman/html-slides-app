import { pictureOf } from '../addons-host/runner'
import { setupOf } from '../addons-host/AddonLayer'
import { blocksOf, type Deck } from '../deck/load'
import { fontsReady } from '../fonts'
import { inkSvg } from '../ink/strokes'
import { ADDON_NAMES, Stage } from '../stage/stage'

export interface PageOptions {
  /** Which slides, by position. */
  indexes: number[]
  ink: boolean
  onProgress?: (done: number, of: number) => void
}

/**
 * Draw slides into `root`, one page each, with every step shown, add-ons as
 * pictures and the writing on top. Resolves when everything on them has loaded.
 */
export async function drawPages(root: HTMLElement, deck: Deck, { indexes, ink, onProgress }: PageOptions): Promise<HTMLElement[]> {
  await fontsReady
  const pages: HTMLElement[] = []
  for (const index of indexes) {
    onProgress?.(pages.length, indexes.length)
    const page = document.createElement('div')
    page.className = 'print-page'
    const host = document.createElement('div')
    host.className = 'slide-host'
    page.append(host)
    root.append(page)
    const stage = new Stage(host)
    stage.update(deck, (i) => i === index)
    stage.show(index)
    const slide = stage.shown!

    for (const block of blocksOf(slide).filter((b) => b.dataset.type === 'addon')) {
      const setup = setupOf(deck, block)
      const picture =
        setup.kind === 'phet' && setup.file?.data.startsWith('data:image/') ? setup.file.data
        : await pictureOf(setup, block.offsetWidth, block.offsetHeight)
      if (!picture) continue // the labelled box stays
      const img = document.createElement('img')
      img.src = picture
      img.alt = ADDON_NAMES[setup.kind]
      img.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block'
      block.replaceChildren(img)
    }
    const strokes = deck.data.ink[slide.id]
    if (ink && strokes) slide.insertAdjacentHTML('beforeend', inkSvg(strokes))
    await Promise.allSettled([...slide.querySelectorAll('img')].map((img) => img.decode()))
    pages.push(slide)
  }
  onProgress?.(indexes.length, indexes.length)
  return pages
}

/** Safari does not print on the page size that a page asks for. */
export const printsWrong = /^((?!chrom|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent)

/** Open the browser's print window with one slide on each page. */
export async function printDeck(deck: Deck, options: PageOptions) {
  const root = document.createElement('div')
  root.id = 'print-root'
  document.body.append(root)
  const title = document.title
  const tidy = () => {
    window.removeEventListener('afterprint', tidy)
    document.title = title
    root.remove()
  }
  try {
    await drawPages(root, deck, options)
  } catch (e) {
    tidy()
    throw e
  }
  document.title = deck.title // the browser offers this as the file name
  window.addEventListener('afterprint', tidy)
  window.print()
}

/** "1-3, 7" as positions. Undefined if it cannot be read. */
export function readRange(text: string, count: number): number[] | undefined {
  const latin = text.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x9e6)).replace(/[–—]/g, '-')
  if (!latin.trim()) return Array.from({ length: count }, (_, i) => i)
  const out = new Set<number>()
  for (const part of latin.split(',').map((p) => p.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/)
    if (!m) return undefined
    const from = Number(m[1])
    const to = Number(m[2] ?? m[1])
    if (from < 1 || to < from || to > count) return undefined
    for (let i = from; i <= to; i++) out.add(i - 1)
  }
  return out.size ? [...out].sort((a, b) => a - b) : undefined
}
