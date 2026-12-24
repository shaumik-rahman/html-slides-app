// The whole program inside an exported deck. Keep it small.
import { buildSheet } from '../deck/css'
import { baseText, guardText, SLIDE_H, SLIDE_W } from '../stage/styles'

const $ = (id: string) => document.getElementById(id)!
const deck = JSON.parse($('deck').textContent!) as { shell: string; slides: string[]; css: string; math: string }

const sheet = (css: string) => {
  const s = new CSSStyleSheet()
  s.replaceSync(css)
  return s
}
const root = $('slide').attachShadow({ mode: 'open' })
root.adoptedStyleSheets = [sheet(baseText), sheet(deck.math), buildSheet(deck.css), sheet(guardText)]
root.innerHTML = deck.shell
root.firstElementChild!.innerHTML = deck.slides.join('')
const slides = [...root.firstElementChild!.children]

const stepOf = (el: Element) => Number((el as HTMLElement).dataset.step) || 0
const stepsOf = (slide: Element) =>
  [...new Set([...slide.querySelectorAll('[data-step]')].map(stepOf))].filter((n) => n > 0).sort((a, b) => a - b)

let at = Math.min(slides.length, Math.max(1, Number(location.hash.slice(1)) || 1)) - 1
let shown = 0
function draw() {
  slides.forEach((s, i) => s.toggleAttribute('data-app-off', i !== at))
  const now = stepsOf(slides[at]).slice(0, shown)
  slides[at].querySelectorAll('[data-step]').forEach((el) => el.toggleAttribute('data-app-wait', stepOf(el) > 0 && !now.includes(stepOf(el))))
  $('full').textContent = `${at + 1} / ${slides.length}`
  history.replaceState(null, '', `#${at + 1}`)
}
function next() {
  if (shown < stepsOf(slides[at]).length) shown++
  else if (at < slides.length - 1) { at++; shown = 0 }
  draw()
}
function back() {
  if (shown > 0) shown--
  else if (at > 0) { at--; shown = stepsOf(slides[at]).length }
  draw()
}
function fit() {
  const scale = Math.min(innerWidth / SLIDE_W, innerHeight / SLIDE_H)
  $('slide').style.transform = `translate(${(innerWidth - SLIDE_W * scale) / 2}px, ${(innerHeight - SLIDE_H * scale) / 2}px) scale(${scale})`
}
$('next').onclick = next
$('back').onclick = back
$('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
addEventListener('resize', fit)
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) next()
  else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) back()
  else return
  e.preventDefault()
})
fit()
draw()
