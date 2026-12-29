import DOMPurify from 'dompurify'
import { readInk, type Stroke } from '../ink/strokes'
import { buildSheet, cleanCss } from './css'

export interface Problem {
  /** `fix`: the AI should correct it. `note`: the app already dealt with it. */
  kind: 'fix' | 'note'
  text: string
  slide?: number
}

export interface AttachedFile {
  name: string
  /** Text for a simulation; base64 for a 3D model or picture. */
  data: string
}

/** What the app adds to a deck. Kept in one block at the end of the file. */
export interface DeckData {
  version: 1
  /** By slide id. */
  ink: Record<string, Stroke[]>
  /** What each add-on asked to have saved, by block id. */
  addons: Record<string, { state?: unknown }>
  /** What the person attached to an add-on, by block id. */
  files: Record<string, AttachedFile>
}

/**
 * A deck is never changed in place. An edit makes a new Deck that shares every
 * untouched slide with the old one, so undo only has to keep the old Decks.
 */
export interface Deck {
  readonly title: string
  readonly css: string
  readonly sheet: CSSStyleSheet
  /** The `<main class="deck">` tag without its slides. */
  readonly shell: HTMLElement
  /** Cleaned slides, detached from the page: stages show copies of them. */
  readonly slides: readonly HTMLElement[]
  readonly data: DeckData
}

export const blocksOf = (slide: Element) =>
  [...slide.children].filter((el): el is HTMLElement => el.classList.contains('block'))
export const findBlock = (slide: Element, id: string) => blocksOf(slide).find((b) => b.id === id)

/** AI chats often wrap the file in a code fence with a sentence around it. */
export function unwrapReply(text: string): string {
  if (/^\s*<(!doctype|html)/i.test(text)) return text // a whole file, which may hold code with ``` in it
  const fence = text.match(/```[\w-]*[ \t]*\r?\n([\s\S]*?)\r?\n?```/)
  if (fence && /<\w/.test(fence[1])) return fence[1]
  const start = text.search(/<!doctype|<html|<head|<style|<main|<section/i)
  return start > 0 ? text.slice(start) : text
}

/** Clean HTML and return its first element, detached and inert. */
export const cleanElement = (html: string) =>
  DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true })!.firstElementChild as HTMLElement

/** Turn deck HTML into a clean Deck. Throws an Error with a plain message if it has no slides. */
export function loadDeck(text: string): { deck: Deck; notes: Problem[] } {
  const notes: Problem[] = []
  const note = (t: string) => notes.push({ kind: 'note', text: t })

  // Parsing this way is inert: no script runs and nothing is fetched.
  const raw = new DOMParser().parseFromString(unwrapReply(text), 'text/html')

  // What the app itself added when it saved the file.
  raw.querySelectorAll('[data-player]').forEach((e) => e.remove())

  let saved: Partial<DeckData> = {}
  const dataTag = raw.querySelector('script#deck-data')
  if (dataTag) {
    try {
      saved = JSON.parse(dataTag.textContent ?? '') ?? {}
    } catch {
      note('The saved notes and add-on data in this file are damaged and could not be read.')
    }
    dataTag.remove()
  }

  // CSS is collected before cleaning, because DOMPurify deletes a whole <style>
  // tag for something as harmless as "<main>" in a comment.
  const { css, removedFonts } = cleanCss([...raw.querySelectorAll('style')].map((s) => s.textContent).join('\n'))
  raw.querySelectorAll('style').forEach((s) => s.remove())

  const scripts = raw.querySelectorAll('script').length
  const handlers = [...raw.querySelectorAll('*')].filter((el) =>
    [...el.attributes].some((a) => /^on/i.test(a.name)),
  ).length
  if (scripts) note(`Removed ${count(scripts, 'script')}. Slides may not contain code.`)
  if (handlers) note(`Removed click or other event code from ${count(handlers, 'element')}.`)
  if (removedFonts || raw.querySelector('link[href]')) {
    note('Removed links to outside fonts or stylesheets, so the deck works without internet.')
  }

  const source = raw.querySelector('main.deck') ?? raw.querySelector('.deck') ?? raw.body!
  const outer = raw.createElement('main')
  for (const name of ['class', 'style', 'lang', 'dir']) {
    const value = source.getAttribute(name) ?? raw.documentElement.getAttribute(name)
    if (value) outer.setAttribute(name, value)
  }
  outer.classList.add('deck')
  outer.append(...source.childNodes)
  const main = cleanElement(outer.outerHTML)

  let slides = [...main.querySelectorAll<HTMLElement>('.slide')]
  if (!slides.length) {
    slides = [...main.querySelectorAll<HTMLElement>('section')].filter(
      (s) => !s.parentElement?.closest('section'),
    )
    slides.forEach((s) => s.classList.add('slide'))
    if (slides.length) note('Added the missing class="slide" to every slide.')
  }
  if (!slides.length) {
    throw new Error(
      'No slides were found. Each slide should be a <section class="slide">. Copy the AI instructions, give them to the AI, and ask it to write the deck again.',
    )
  }
  main.replaceChildren()
  giveIds(slides, note)

  return {
    deck: {
      title: raw.title.trim() || 'Untitled deck',
      css, sheet: buildSheet(css), shell: main, slides,
      data: { ...saved, version: 1, ink: readInk(saved.ink), addons: record(saved.addons), files: record(saved.files) },
    },
    notes,
  }
}

const record = (value: any) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})

/** A short id that no earlier slide or block has had. */
export const newId = () => `s-${Math.random().toString(36).slice(2, 8)}`

function giveIds(slides: HTMLElement[], note: (t: string) => void) {
  const taken = new Set(slides.flatMap((s) => [s, ...blocksOf(s)]).map((el) => el.id))
  const seen = new Set<string>()
  let named = 0
  const claim = (el: HTMLElement, base: string) => {
    if (el.id && !seen.has(el.id)) return void seen.add(el.id)
    if (el.id) note(`The id "${el.id}" was used twice, so the second one got a new id.`)
    else named++
    let id = base
    for (let k = 2; taken.has(id); k++) id = `${base}-${k}`
    el.id = id
    taken.add(id)
    seen.add(id)
  }
  slides.forEach((slide, i) => {
    claim(slide, `s${i + 1}`)
    blocksOf(slide).forEach((block, b) => claim(block, `${slide.id}-b${b + 1}`))
  })
  if (named) note(`Gave an id to ${count(named, 'slide or block', 'slides or blocks')} that had none.`)
}

const ADDONS = ['calculator', 'model3d', 'simulation', 'phet']
const TYPES = ['text', 'image', 'shape', 'chart', 'math', 'addon']

/** Rule breaks that can be seen without drawing the slide. */
export function checkStructure(slide: HTMLElement): string[] {
  const found: string[] = []
  const loose = [...slide.children].filter(
    (el) => !el.classList.contains('block') && !el.classList.contains('notes'),
  )
  if (loose.length) {
    found.push(`${count(loose.length, 'item')} directly inside the slide ${loose.length > 1 ? 'are' : 'is'} missing class="block", so the app cannot treat ${loose.length > 1 ? 'them' : 'it'} as movable.`)
  }
  for (const block of blocksOf(slide)) {
    const name = `"${block.id}"`
    if (!TYPES.includes(block.dataset.type ?? '')) found.push(`Block ${name} needs a data-type: ${TYPES.join(', ')}.`)
    const missing = (['left', 'top', 'width'] as const).filter((p) => !block.style[p].endsWith('px'))
    if (missing.length) found.push(`Block ${name} needs ${missing.join(', ')} in px in its style attribute.`)
    if (block.dataset.type === 'addon') {
      if (!ADDONS.includes(block.dataset.addon ?? '')) {
        found.push(`Block ${name} asks for the add-on "${block.dataset.addon ?? ''}". Only ${ADDONS.join(', ')} exist.`)
      }
      try {
        JSON.parse(block.dataset.params ?? '{}')
      } catch {
        found.push(`The data-params of block ${name} is not valid JSON.`)
      }
    }
  }
  const outside = [...slide.querySelectorAll('[src], [href], [style]')].some(
    (el) =>
      /^(https?:)?\/\//i.test(el.getAttribute('src') ?? '') ||
      (el.localName !== 'a' && /^(https?:)?\/\//i.test(el.getAttribute('href') ?? '')) ||
      /url\(\s*['"]?(https?:)?\/\//i.test(el.getAttribute('style') ?? ''),
  )
  if (outside) found.push('Uses a picture from another website, which will be missing without internet.')
  return found
}

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
