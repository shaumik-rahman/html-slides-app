import spec from '../../SLIDE_SPEC.md?raw'
import { buildSheet, cssForSlide, setCssForSlide } from './css'
import { blocksOf, type Deck, loadDeck } from './load'
import { deckToHtml } from './save'

export const instructions = `${spec}\n---\n\nWrite a slide deck in this format about the following (topic, audience, language, number of slides):\n`

// Pictures are far too long to send to an AI. Each is swapped for a short name
// made from its contents, so nothing has to be remembered to swap it back.
const EMBEDDED = /data:[\w.+-]+\/[^"'()\s<>]{300,}/g

function nameOf(data: string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < data.length; i++) {
    const c = data.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  return `img-${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`
}

function shorten(html: string): string {
  return html
    .replace(/<img\b[^>]*>/g, (tag) =>
      tag.replace(/ src="(data:[^"]{300,})"/, (_, data: string) => ` src="" data-asset="${nameOf(data)}"`),
    )
    .replace(EMBEDDED, (data) => `asset:${nameOf(data)}`)
}

/** Put the deck's pictures back into an AI's reply. Names it does not know are listed. */
function restore(reply: string, deck: Deck): { html: string; lost: string[] } {
  const pictures = new Map<string, string>()
  for (const [data] of deckToHtml(deck, false).matchAll(EMBEDDED)) pictures.set(nameOf(data), data)
  const lost = new Set<string>()
  const find = (name: string) => {
    if (!pictures.has(name)) lost.add(name)
    return pictures.get(name) ?? ''
  }
  const html = reply
    .replace(/<img\b[^>]*>/g, (tag) => {
      const name = tag.match(/ data-asset="([^"]*)"/)?.[1]
      if (!name) return tag
      const bare = tag.replace(/ data-asset="[^"]*"/, '').replace(/ src="[^"]*"/, '')
      return bare.replace(/^<img/, `<img src="${find(name)}"`)
    })
    .replace(/asset:(img-\w+)/g, (_, name: string) => find(name))
  return { html, lost: [...lost] }
}

export function slideForAi(deck: Deck, index: number): string {
  const slide = deck.slides[index]
  const css = cssForSlide(deck.css, slide.id)
  const html = shorten(deckToHtml({ ...deck, css, slides: [slide] }, false))
  return `${spec}\n---\n\nBelow is slide ${index + 1} of a deck in this format. Change it as described at the end. Return a complete HTML file that holds only this slide, and keep its id and the ids of all blocks that stay.\n\n\`\`\`html\n${html}\`\`\`\n\nWhat to change:\n`
}

export function deckForAi(deck: Deck): string {
  return `${spec}\n---\n\nBelow is my current deck in this format, with my own edits. Change it as described at the end. Return the complete HTML file with every slide, and keep the ids of all slides and blocks that stay.\n\n\`\`\`html\n${shorten(deckToHtml(deck, false))}\`\`\`\n\nWhat to change:\n`
}

const lostNote = (lost: string[]) =>
  lost.length ? `${lost.length === 1 ? 'One picture' : `${lost.length} pictures`} in the reply could not be matched, so an empty picture box is shown instead.` : ''

/** Swap one slide for the AI's version. Its id, and so its ink, stays. */
export function replaceSlide(deck: Deck, index: number, reply: string): { deck: Deck; note: string } {
  const old = deck.slides[index]
  const { html, lost } = restore(reply, deck)
  const { deck: incoming } = loadDeck(html)
  const match = incoming.slides.find((s) => s.id === old.id)
  if (!match && incoming.slides.length > 1) {
    throw new Error(`The reply has ${incoming.slides.length} slides, and none is this one. To bring in a whole deck, use "Update whole deck from AI".`)
  }
  const slide = match ?? incoming.slides[0]
  slide.id = old.id
  // A block id may not clash with one on another slide.
  const elsewhere = new Set(deck.slides.filter((s) => s !== old).flatMap((s) => [s, ...blocksOf(s)].map((e) => e.id)))
  blocksOf(slide).forEach((b, i) => {
    if (elsewhere.has(b.id)) b.id = `${old.id}-n${i + 1}-${Math.random().toString(36).slice(2, 5)}`
  })
  const css = setCssForSlide(deck.css, old.id, incoming.css)
  return {
    deck: { ...deck, css, sheet: css === deck.css ? deck.sheet : buildSheet(css), slides: deck.slides.with(index, slide) },
    note: lostNote(lost),
  }
}

export interface Update {
  incoming: Deck
  added: number[]
  changed: { index: number; hasInk: boolean }[]
  removed: { slide: HTMLElement; number: number; hasInk: boolean }[]
  note: string
}

/** Compare the AI's version of the whole deck with the current one. Changes nothing yet. */
export function planUpdate(deck: Deck, reply: string): Update {
  const { html, lost } = restore(reply, deck)
  const { deck: incoming } = loadDeck(html)
  const old = new Map(deck.slides.map((s) => [s.id, s]))
  const kept = new Set(incoming.slides.map((s) => s.id))
  const hasInk = (id: string) => id in deck.data.ink
  const added: number[] = []
  const changed: Update['changed'] = []
  incoming.slides.forEach((slide, index) => {
    const before = old.get(slide.id)
    if (!before) added.push(index)
    else if (squash(before) !== squash(slide)) changed.push({ index, hasInk: hasInk(slide.id) })
  })
  const removed = deck.slides
    .map((slide, i) => ({ slide, number: i + 1, hasInk: hasInk(slide.id) }))
    .filter(({ slide }) => !kept.has(slide.id) && !slide.hasAttribute('data-board'))
  const strangers = added.length === incoming.slides.length
  return {
    incoming, added, changed, removed,
    note: [strangers && 'None of these slides match your deck. This may be a different deck.', lostNote(lost)].filter(Boolean).join(' '),
  }
}

const squash = (slide: HTMLElement) => slide.outerHTML.replace(/\s+/g, ' ').replace(/> </g, '><').replace(/; ?"/g, '"')

/** Apply the update. Blank board pages, and removed slides in `keep`, stay after the slide they followed. */
export function applyUpdate(deck: Deck, { incoming }: Update, keep: Set<string>): Deck {
  const slides = [...incoming.slides]
  const here = new Set(slides.map((s) => s.id))
  deck.slides.forEach((slide, i) => {
    if (here.has(slide.id) || !(slide.hasAttribute('data-board') || keep.has(slide.id))) return
    const before = deck.slides.slice(0, i).findLast((s) => slides.some((n) => n.id === s.id))
    slides.splice(before ? slides.findIndex((s) => s.id === before.id) + 1 : 0, 0, slide)
  })
  const slideIds = new Set(slides.map((s) => s.id))
  const blockIds = new Set(slides.flatMap(blocksOf).map((b) => b.id))
  const pick = <T>(record: Record<string, T>, ids: Set<string>) =>
    Object.fromEntries(Object.entries(record).filter(([id]) => ids.has(id)))
  const { data } = deck
  return {
    ...incoming, slides,
    data: { ...data, ink: pick(data.ink, slideIds), addons: pick(data.addons, blockIds), files: pick(data.files, blockIds) },
  }
}
