import { blocksOf, type Deck } from '../deck/load'
import { portableHtml } from '../deck/save'
import type { PageOptions } from './pages'

/** A copy to hand out: only the chosen slides, without the speaker notes. */
export function copyToShare(deck: Deck, { indexes, ink }: PageOptions): Deck {
  const slides = indexes.map((i) => {
    const slide = deck.slides[i].cloneNode(true) as HTMLElement
    slide.querySelectorAll('.notes').forEach((n) => n.remove())
    return slide
  })
  const blocks = new Set(slides.flatMap(blocksOf).map((b) => b.id))
  const kept = <T>(all: Record<string, T>, ids: Set<string>) =>
    Object.fromEntries(Object.entries(all).filter(([id]) => ids.has(id)))
  return {
    ...deck, slides,
    data: {
      version: 1,
      ink: ink ? kept(deck.data.ink, new Set(slides.map((s) => s.id))) : {},
      addons: kept(deck.data.addons, blocks), files: kept(deck.data.files, blocks),
    },
  }
}

export const standaloneHtml = (deck: Deck, options: PageOptions) => portableHtml(copyToShare(deck, options))
