import { ownPage } from '../addons-host/pages'
import type { Deck } from './load'
import { makePortable, pagesIn } from './portable'

const escapeText = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')

/** Write a deck as HTML, only for the app itself and for AI. Loading the result gives the same deck again. */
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

/** The file to save: the same deck, which also opens in any browser without this app. */
export async function portableHtml(deck: Deck): Promise<string> {
  const html = deckToHtml(deck)
  const pages = await Promise.all(pagesIn(html).map(async (name) => [name, await ownPage(name)]))
  return makePortable(html, await playerKit(), Object.fromEntries(pages))
}

export const playerKit = async () => (await import('../addons-host/built/kit.json')).default
