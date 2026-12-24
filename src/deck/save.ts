import type { Deck } from './load'

const escapeText = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')

/** Write a deck as one HTML file. Loading the result gives the same deck again. */
export function deckToHtml(deck: Deck, withData = true): string {
  const shell = deck.shell.cloneNode(false) as HTMLElement
  shell.textContent = '\u0000'
  const [open, close] = shell.outerHTML.split('\u0000')
  const lang = shell.lang ? ` lang="${shell.lang.replace(/[^\w-]/g, '')}"` : ''
  const { ink, addons, files } = deck.data
  const hasData = withData && [ink, addons, files].some((d) => Object.keys(d).length)
  return [
    '<!DOCTYPE html>', `<html${lang}>`, '<head>', '<meta charset="utf-8">',
    `<title>${escapeText(deck.title)}</title>`, '<style>', deck.css, '</style>', '</head>', '<body>',
    open, ...deck.slides.map((s) => s.outerHTML), close,
    ...(hasData
      ? [`<script type="application/json" id="deck-data">${JSON.stringify(deck.data).replace(/</g, '\\u003c')}</script>`]
      : []),
    '</body>', '</html>', '',
  ].join('\n')
}
