import DOMPurify from 'dompurify'
import { buildSheet } from './css'

export interface Problem {
  /** `fix`: the AI should correct it. `note`: the app already dealt with it. */
  kind: 'fix' | 'note'
  text: string
  slide?: number
}

export interface Deck {
  title: string
  /** The deck's CSS as written, kept for saving. */
  css: string
  sheet: CSSStyleSheet
  /** Cleaned `<main class="deck">`. A detached original: stages show copies of it. */
  main: HTMLElement
  /** Contents of the `deck-data` block (ink, add-on state), or null. */
  data: unknown
  problems: Problem[]
}

export const slidesOf = (main: ParentNode) => [...main.querySelectorAll<HTMLElement>('.slide')]
export const blocksOf = (slide: Element) =>
  [...slide.children].filter((el): el is HTMLElement => el.classList.contains('block'))

/** AI chats often wrap the file in a code fence with a sentence around it. */
export function unwrapReply(text: string): string {
  const fence = text.match(/```[\w-]*[ \t]*\r?\n([\s\S]*?)\r?\n?```/)
  if (fence && /<\w/.test(fence[1])) return fence[1]
  const start = text.search(/<!doctype|<html|<head|<style|<main|<section/i)
  return start > 0 ? text.slice(start) : text
}

/** Turn deck HTML into a clean Deck. Throws an Error with a plain message if it has no slides. */
export function loadDeck(text: string): Deck {
  const problems: Problem[] = []
  const note = (t: string) => problems.push({ kind: 'note', text: t })
  const fix = (t: string, slide?: number) => problems.push({ kind: 'fix', text: t, slide })

  // Parsing this way is inert: no script runs and nothing is fetched.
  const raw = new DOMParser().parseFromString(unwrapReply(text), 'text/html')

  let data: unknown = null
  const dataTag = raw.querySelector('script#deck-data')
  if (dataTag) {
    try {
      data = JSON.parse(dataTag.textContent ?? '')
    } catch {
      note('The saved notes and add-on data in this file are damaged and could not be read.')
    }
    dataTag.remove()
  }

  // CSS is collected before cleaning, because DOMPurify deletes a whole <style>
  // tag for something as harmless as "<main>" in a comment.
  const css = [...raw.querySelectorAll('style')].map((s) => s.textContent).join('\n')
  raw.querySelectorAll('style').forEach((s) => s.remove())
  const { sheet, removedFonts } = buildSheet(css)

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
  const shell = raw.createElement('main')
  for (const name of ['class', 'style', 'lang', 'dir']) {
    const value = source.getAttribute(name) ?? raw.documentElement.getAttribute(name)
    if (value) shell.setAttribute(name, value)
  }
  shell.classList.add('deck')
  shell.append(...source.childNodes)
  const main = DOMPurify.sanitize(shell.outerHTML, { RETURN_DOM_FRAGMENT: true })!
    .firstElementChild as HTMLElement

  let slides = slidesOf(main)
  if (!slides.length) {
    slides = [...main.querySelectorAll<HTMLElement>('section')].filter(
      (s) => !s.parentElement?.closest('section'),
    )
    slides.forEach((s) => s.classList.add('slide'))
    if (slides.length) fix('Slides are missing class="slide".')
  }
  if (!slides.length) {
    throw new Error(
      'No slides were found. Each slide should be a <section class="slide">. Copy the AI instructions, give them to the AI, and ask it to write the deck again.',
    )
  }
  main.replaceChildren(...slides)

  checkStructure(slides, fix, note)
  if (/\d(?:\.\d+)?v(?:w|h|min|max)\b/.test(css + main.outerHTML.replace(/data:[^"')]+/g, ''))) {
    fix('Sizes in vw or vh change with the window. Use px.')
  }

  return { title: raw.title.trim() || 'Untitled deck', css, sheet, main, data, problems }
}

const ADDONS = ['calculator', 'model3d', 'simulation']
const TYPES = ['text', 'image', 'shape', 'chart', 'math', 'addon']

function checkStructure(
  slides: HTMLElement[],
  fix: (t: string, slide?: number) => void,
  note: (t: string) => void,
) {
  const seen = new Set<string>()
  let named = 0
  const claimId = (el: HTMLElement, base: string, slide: number) => {
    if (el.id && !seen.has(el.id)) return void seen.add(el.id)
    if (el.id) fix(`The id "${el.id}" is used more than once.`, slide)
    let id = base
    for (let k = 2; seen.has(id) || slides[0].parentElement?.querySelector(`#${id}`); k++) id = `${base}-${k}`
    el.id = id
    seen.add(id)
    named++
  }

  slides.forEach((slide, i) => {
    const n = i + 1
    claimId(slide, `s${n}`, n)
    const loose = [...slide.children].filter(
      (el) => !el.classList.contains('block') && !el.classList.contains('notes'),
    )
    if (loose.length) {
      fix(`${count(loose.length, 'item')} directly inside the slide ${loose.length > 1 ? 'are' : 'is'} missing class="block", so the app cannot treat ${loose.length > 1 ? 'them' : 'it'} as movable.`, n)
    }
    blocksOf(slide).forEach((block, b) => {
      claimId(block, `${slide.id}-b${b + 1}`, n)
      const name = `"${block.id}"`
      if (!TYPES.includes(block.dataset.type ?? '')) fix(`Block ${name} needs a data-type: ${TYPES.join(', ')}.`, n)
      const missing = (['left', 'top', 'width'] as const).filter((p) => !block.style[p].endsWith('px'))
      if (missing.length) fix(`Block ${name} needs ${missing.join(', ')} in px in its style attribute.`, n)
      if (block.dataset.type === 'addon') {
        if (!ADDONS.includes(block.dataset.addon ?? '')) {
          fix(`Block ${name} asks for the add-on "${block.dataset.addon ?? ''}". Only ${ADDONS.join(', ')} exist.`, n)
        }
        try {
          JSON.parse(block.dataset.params ?? '{}')
        } catch {
          fix(`The data-params of block ${name} is not valid JSON.`, n)
        }
      }
    })
    const outside = [...slide.querySelectorAll('[src], [href], [style]')].some(
      (el) =>
        /^(https?:)?\/\//i.test(el.getAttribute('src') ?? '') ||
        (el.localName !== 'a' && /^(https?:)?\/\//i.test(el.getAttribute('href') ?? '')) ||
        /url\(\s*['"]?(https?:)?\/\//i.test(el.getAttribute('style') ?? ''),
    )
    if (outside) fix('Uses a picture from another website, which will be missing without internet.', n)
  })
  if (named) note(`Gave an id to ${count(named, 'slide or block', 'slides or blocks')} that had none of its own.`)
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
