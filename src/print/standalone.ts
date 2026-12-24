import viewer from '../addons-host/built/viewer.js?raw'
import type { Deck } from '../deck/load'
import { mathText } from '../stage/stage'
import { drawPages, type PageOptions } from './pages'

const dataUrl = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(reader.result as string)
    reader.onerror = () => fail(reader.error)
    reader.readAsDataURL(blob)
  })

/** The app's fonts that this deck needs, written into the CSS itself. */
export async function fontCss(look: string, words: string): Promise<string> {
  const letters = [...new Set(words)].map((c) => c.codePointAt(0)!)
  const rules = [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => r instanceof CSSFontFaceRule)
  const wanted = rules.filter(({ style }) => {
    const family = style.getPropertyValue('font-family').replace(/["']/g, '')
    if (family.startsWith('KaTeX')) return words.includes('\u0001')
    if (family !== 'Inter' && !family.startsWith('Noto') && !look.includes(family)) return false
    const ranges = style.getPropertyValue('unicode-range')
    if (!ranges) return true
    return ranges.split(',').some((range) => {
      const [from, to] = range.trim().replace(/^U\+/i, '').split('-').map((h) => parseInt(h, 16))
      return letters.some((l) => l > 32 && l >= from && l <= (to ?? from))
    })
  })
  const css = await Promise.all(wanted.map(async (rule) => {
    const base = rule.parentStyleSheet?.href ?? location.href
    const url = rule.style.getPropertyValue('src').match(/url\(["']?([^"')]+)["']?\)/)?.[1]
    if (!url) return ''
    const data = await dataUrl(await (await fetch(new URL(url, base))).blob())
    const keep = ['font-family', 'font-weight', 'font-style', 'unicode-range'].map((p) => [p, rule.style.getPropertyValue(p)]).filter(([, v]) => v)
    return `@font-face{${keep.map(([p, v]) => `${p}:${v}`).join(';')};src:url(${data}) format("woff2")}`
  }))
  return css.join('\n')
}

const inScript = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')

/** The deck and its writing as one web page that needs neither this app nor the internet. */
export async function standaloneHtml(deck: Deck, options: PageOptions): Promise<string> {
  const root = document.createElement('div')
  root.id = 'print-root'
  document.body.append(root)
  try {
    const pages = await drawPages(root, deck, options)
    const shell = deck.shell.cloneNode(false) as HTMLElement
    pages.forEach((p) => p.removeAttribute('data-app-off'))
    const slides = pages.map((p) => p.outerHTML)
    const hasMath = pages.some((p) => p.querySelector('.katex'))
    const words = pages.map((p) => p.textContent).join('') + (hasMath ? '\u0001' : '')
    const fonts = await fontCss(deck.css + slides.join('').replace(/data:[^"')]+/g, ''), words)
    const data = { shell: shell.outerHTML, slides, css: deck.css, math: hasMath ? mathText : '' }
    const title = deck.title.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    return `<!DOCTYPE html>
<html lang="${shell.lang.replace(/[^\w-]/g, '') || 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
${fonts}
html, body { height: 100%; margin: 0; overflow: hidden; background: #000; }
#slide { position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; transform-origin: 0 0; }
nav { position: fixed; right: 12px; bottom: 12px; display: flex; gap: 6px; opacity: .6; }
nav:hover { opacity: 1; }
nav button { min-width: 56px; height: 56px; border: 1px solid #ffffff55; border-radius: 8px; background: #17231f; color: #fff; font: 20px system-ui, sans-serif; cursor: pointer; }
@media print { nav { display: none; } }
</style>
</head>
<body>
<div id="slide"></div>
<nav><button id="back" aria-label="Back">←</button><button id="full" aria-label="Full screen"></button><button id="next" aria-label="Next">→</button></nav>
<script type="application/json" id="deck">${inScript(data)}</script>
<script>${viewer}</script>
</body>
</html>
`
  } finally {
    root.remove()
  }
}
