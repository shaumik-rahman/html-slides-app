import { buildSheet, cssForSlide, baseCss, setCssForSlide } from './css'
import { blocksOf, cleanElement, type Deck, type DeckData, findBlock, newId } from './load'

/** Change one slide. The change gets a copy; the slide in `deck` stays as it was. */
export function editSlide(deck: Deck, index: number, change: (slide: HTMLElement) => void): Deck {
  const slide = deck.slides[index].cloneNode(true) as HTMLElement
  change(slide)
  return { ...deck, slides: deck.slides.with(index, slide) }
}

export function editBlock(deck: Deck, index: number, id: string, change: (block: HTMLElement) => void): Deck {
  return editSlide(deck, index, (slide) => {
    const block = findBlock(slide, id)
    if (block) change(block)
  })
}

export interface Place { left: number; top: number; width: number; height?: number }

/** Move or resize a block. Leave `height` out to let text keep growing by itself. */
export function placeBlock(block: HTMLElement, place: Place, resized: boolean) {
  const px = (n: number) => `${Math.round(n * 100) / 100}px`
  // A block held by its right or bottom edge would be stretched once left and top are set.
  if (block.style.right) block.style.right = 'auto'
  if (block.style.bottom) block.style.bottom = 'auto'
  block.style.left = px(place.left)
  block.style.top = px(place.top)
  if (!resized && block.style.width) return
  if (resized) block.style.boxSizing = 'border-box'
  block.style.width = px(place.width)
  if (place.height === undefined) return
  block.style.height = px(place.height)
  // Let the drawing or picture inside follow the new size.
  const inner = block.children.length === 1 ? block.firstElementChild : null
  if (inner instanceof SVGElement || inner?.localName === 'svg' || inner?.localName === 'img') {
    const style = (inner as HTMLElement | SVGElement).style
    style.width = '100%'
    style.height = '100%'
    if (inner.localName === 'img' && !style.objectFit) style.objectFit = 'contain'
  }
}

export function setText(block: HTMLElement, edited: HTMLElement) {
  block.replaceChildren(...cleanElement(edited.outerHTML).childNodes)
}

export function setPicture(block: HTMLElement, src: string) {
  let img = block.localName === 'img' ? block : block.querySelector('img')
  if (!img) {
    img = block.ownerDocument.createElement('img')
    img.style.cssText = 'width:100%;height:100%;object-fit:contain'
    block.replaceChildren(img)
  }
  img.setAttribute('src', src)
  img.removeAttribute('srcset')
  img.removeAttribute('data-asset')
}

type Style = Partial<Record<'left' | 'top' | 'width' | 'height' | 'rotate' | 'color' | 'background' | 'borderRadius' | 'fontFamily' | 'fontSize' | 'fontWeight' | 'fontStyle' | 'textAlign' | 'lineHeight', string>>

/** Set inline styles, which win over the deck's own CSS. An empty value takes the setting away. */
export const setStyle = (el: HTMLElement, style: Style) => void Object.assign(el.style, style)

/** New ids for blocks that were copied, so that each id is used once. */
export function freshIds(deck: Deck, slide: HTMLElement, blocks: HTMLElement[]) {
  const taken = new Set(deck.slides.flatMap((s) => [s, ...blocksOf(s)].map((e) => e.id)))
  for (const block of blocks) {
    do block.id = `${slide.id}-${newId().slice(2)}`
    while (taken.has(block.id))
    taken.add(block.id)
  }
}

/** Put blocks on a slide. `from` names the blocks they were copied from, whose add-on data goes along. */
export function insertBlocks(deck: Deck, index: number, blocks: HTMLElement[], from: string[] = []): Deck {
  const next = editSlide(deck, index, (slide) => {
    freshIds(deck, slide, blocks)
    const notes = [...slide.children].find((e) => e.classList.contains('notes'))
    blocks.forEach((b) => slide.insertBefore(b, notes ?? null))
  })
  const copied = <T>(record: Record<string, T>) => ({
    ...record,
    ...Object.fromEntries(from.flatMap((old, i) => (old in record ? [[blocks[i].id, record[old]]] : []))),
  })
  return { ...next, data: { ...deck.data, addons: copied(deck.data.addons), files: copied(deck.data.files) } }
}

export type Layer = 'front' | 'forward' | 'backward' | 'back'

/** Later blocks are drawn over earlier ones, so changing layers means changing the order. */
export function reorder(slide: HTMLElement, ids: string[], where: Layer) {
  const all = blocksOf(slide)
  const picked = all.filter((b) => ids.includes(b.id))
  const rest = all.filter((b) => !ids.includes(b.id))
  const first = all.indexOf(picked[0])
  const at = {
    front: rest.length, back: 0,
    forward: Math.min(rest.length, rest.filter((b) => all.indexOf(b) < first).length + 1),
    backward: Math.max(0, rest.filter((b) => all.indexOf(b) < first).length - 1),
  }[where]
  const order = rest.toSpliced(at, 0, ...picked)
  const after = document.createComment('')
  all.at(-1)!.after(after)
  order.forEach((b, i) => {
    // A z-index would win over the order. Set on every block, so the deck's own CSS cannot differ.
    b.style.zIndex = String(i + 1)
    slide.insertBefore(b, after)
  })
  after.remove()
}

export function setData<K extends 'addons' | 'files' | 'ink'>(deck: Deck, kind: K, id: string, value: DeckData[K][string] | undefined): Deck {
  const { [id]: _, ...rest } = deck.data[kind]
  return { ...deck, data: { ...deck.data, [kind]: value === undefined ? rest : { ...rest, [id]: value } } }
}

export const BOARDS = { white: 'White', black: 'Black', 'grid-white': 'White, grid', 'grid-black': 'Black, grid', lines: 'Lined' }

/** Add an empty page to write on after `index`. */
export function addBoard(deck: Deck, index: number, look: keyof typeof BOARDS): Deck {
  const slide = document.implementation.createHTMLDocument().createElement('section')
  slide.className = 'slide'
  slide.id = newId()
  slide.dataset.board = 'true'
  const dark = look.includes('black')
  const line = dark ? '#ffffff2e' : '#1b4b7a33'
  const across = `linear-gradient(${line} 2px, transparent 2px)`
  slide.style.background = dark ? '#000' : '#fff'
  if (look.startsWith('grid')) {
    slide.style.backgroundImage = `${across}, linear-gradient(90deg, ${line} 2px, transparent 2px)`
    slide.style.backgroundSize = '60px 60px'
  } else if (look === 'lines') {
    slide.style.backgroundImage = across
    slide.style.backgroundSize = '100% 90px'
  }
  return { ...deck, slides: deck.slides.toSpliced(index + 1, 0, slide) }
}

const without = <T>(record: Record<string, T>, ids: string[]) =>
  Object.fromEntries(Object.entries(record).filter(([id]) => !ids.includes(id)))

function forget(data: DeckData, slides: string[], blocks: string[]): DeckData {
  return { ...data, ink: without(data.ink, slides), addons: without(data.addons, blocks), files: without(data.files, blocks) }
}

export function deleteBlocks(deck: Deck, index: number, ids: string[]): Deck {
  const next = editSlide(deck, index, (slide) => ids.forEach((id) => findBlock(slide, id)?.remove()))
  return { ...next, data: forget(deck.data, [], ids) }
}

export function deleteSlide(deck: Deck, index: number): Deck {
  const slide = deck.slides[index]
  return {
    ...deck,
    slides: deck.slides.toSpliced(index, 1),
    data: forget(deck.data, [slide.id], blocksOf(slide).map((b) => b.id)),
  }
}

export function moveSlide(deck: Deck, from: number, to: number): Deck {
  return { ...deck, slides: deck.slides.toSpliced(from, 1).toSpliced(to, 0, deck.slides[from]) }
}

export function duplicateSlide(deck: Deck, index: number): Deck {
  const source = deck.slides[index]
  const copy = source.cloneNode(true) as HTMLElement
  copy.id = newId()
  const renamed = new Map([[source.id, copy.id]])
  blocksOf(copy).forEach((block, i) => {
    const id = `${copy.id}-b${i + 1}`
    renamed.set(block.id, id)
    block.id = id
  })
  const copied = <T>(record: Record<string, T>) => ({
    ...record,
    ...Object.fromEntries([...renamed].filter(([old]) => old in record).map(([old, id]) => [id, record[old]])),
  })
  const own = cssForSlide(deck.css, source.id)
  const css = own === baseCss(deck.css) ? deck.css : setCssForSlide(deck.css, copy.id, own)
  return {
    ...deck,
    css, sheet: css === deck.css ? deck.sheet : buildSheet(css),
    slides: deck.slides.toSpliced(index + 1, 0, copy),
    data: { ...deck.data, ink: copied(deck.data.ink), addons: copied(deck.data.addons), files: copied(deck.data.files) },
  }
}

/** Add a slide after `index`, with a title and text that look like the ones on that slide. */
export function addSlide(deck: Deck, index: number): Deck {
  const near = deck.slides[index]
  const slide = near.cloneNode(false) as HTMLElement
  slide.id = newId()
  if (slide.dataset.board) {
    slide.removeAttribute('data-board')
    slide.style.background = ''
  }
  const texts = blocksOf(near).filter((b) => b.dataset.type === 'text')
  const title = texts.find((b) => /^h[1-3]$/.test(b.localName)) ?? texts[0]
  const body = texts.find((b) => b !== title)
  const bangla = /^bn/.test(deck.shell.lang)
  const add = (like: HTMLElement | undefined, tag: string, name: string, style: string, words: string) => {
    const block = (like?.cloneNode(false) as HTMLElement | undefined) ?? slide.ownerDocument.createElement(tag)
    if (!like) block.style.cssText = `${style};font-family:"Inter","Noto Sans Bengali",sans-serif;line-height:1.6`
    block.classList.add('block')
    block.id = `${slide.id}-${name}`
    block.dataset.type = 'text'
    block.removeAttribute('data-step')
    block.textContent = words
    slide.append(block)
  }
  add(title, 'h1', 'title', 'left:120px;top:110px;width:1680px;font-size:84px', bangla ? 'শিরোনাম' : 'Title')
  add(body, 'p', 'body', 'left:120px;top:380px;width:1680px;font-size:40px', bangla ? 'এখানে লিখুন' : 'Text')
  return { ...deck, slides: deck.slides.toSpliced(index + 1, 0, slide) }
}
