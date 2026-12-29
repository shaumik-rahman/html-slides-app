// Makes a deck file open in any browser as well as in the app. Everything added
// carries data-player, and the app drops it again when it opens the file.
// This file runs in the app and in Node (scripts/portable.mjs), so it only works on text.

export interface FontFile {
  family: string
  weight: string
  style: string
  /** As in CSS. Empty for all letters. */
  range: string
  /** A copy on the computer to use instead. */
  local?: string
  /** woff2 in base64. */
  data: string
}

/** Made by scripts/build-addons.mjs. */
export interface PlayerKit {
  player: string
  fonts: FontFile[]
}

const PLAYER = /<(style|script)\b[^>]*\sdata-player\b[^>]*>[\s\S]*?<\/\1>\n?/g
const BANGLA_FONTS = ['Noto Sans Bengali', 'Noto Serif Bengali', 'Hind Siliguri', 'Kalpurush']

/** Leaves out pictures and code, whose text says nothing about the fonts. */
const readable = (html: string) =>
  html.replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/data:[\w/+.-]+[;,][^"')\s]*/g, '').replace(/&quot;/g, '"')

function pickFonts(html: string, fonts: FontFile[]): FontFile[] {
  const look = readable(html)
  const math = look.includes('data-math=')
  const families = new Set<string>()
  // In a list of fonts the browser takes the first with the letter, so one Bangla font for each list is enough.
  const known = [...new Set(fonts.map((f) => f.family))]
  for (const part of new Set(look.split(/[;{}<>]/).filter((p) => p.includes('font')))) {
    const named = known.filter((f) => part.includes(f)).sort((a, b) => part.indexOf(a) - part.indexOf(b))
    const bangla = named.find((f) => BANGLA_FONTS.includes(f))
    named.filter((f) => f === bangla || !BANGLA_FONTS.includes(f)).forEach((f) => families.add(f))
  }
  if (!/\.deck\s*{[^}]*font/.test(look)) ['Inter', 'Noto Sans Bengali'].forEach((f) => families.add(f))
  if (math) families.add('Noto Serif Bengali')

  const letters = new Set<number>()
  for (const c of new Set(look)) letters.add(c.codePointAt(0)!)
  for (const [, hex, number] of look.matchAll(/&#(?:x([\da-f]+)|(\d+));/gi)) letters.add(hex ? parseInt(hex, 16) : Number(number))
  if (/&(?!amp|lt|gt|nbsp)[a-z]+;/i.test(look)) letters.add(0x3b8) // a letter written by name, perhaps &theta;
  const covers = (range: string) => !range || range.split(',').some((r) => {
    const [from, to] = r.trim().replace(/^U\+/i, '').split('-').map((h) => parseInt(h, 16))
    return [...letters].some((l) => l > 32 && l >= from && l <= (to ?? from))
  })
  const italic = /italic|<(i|em)\b/.test(look)
  return fonts.filter((f) => {
    if (f.family.startsWith('KaTeX')) {
      return math && (/_(Main|Math|AMS|Size)/.test(f.family) || /\\(math(?!rm|bf|it|bb)|cal|frak|scr|text(sf|tt)|tt|sf)/.test(look))
    }
    return families.has(f.family) && covers(f.range) && (italic || f.style !== 'italic') && (f.weight !== '600' || /\b600\b/.test(look))
  })
}

/** The fonts that these slides need, written into the CSS itself. */
export const fontCss = (html: string, fonts: FontFile[]) =>
  pickFonts(html, fonts).map((f) =>
    `@font-face{font-family:"${f.family}";font-weight:${f.weight};font-style:${f.style};${f.range ? `unicode-range:${f.range};` : ''}src:${f.local ? `local("${f.local}"),` : ''}url(data:font/woff2;base64,${f.data}) format("woff2")}`,
  ).join('\n')

// Without scripts, as in some LMS editors, the slides still stand one below the other.
const PAGE = `
:where(.slide) { position: relative; width: 1920px; height: 1080px; overflow: hidden; background: #fff; }
:where(.slide > .block) { position: absolute; margin: 0; box-sizing: border-box; }
:where(.slide > .notes) { display: none; }
.has-player .deck { display: none; }
.has-player, .has-player body { height: 100%; margin: 0; overflow: hidden; background: #000; }
`

export const withoutPlayer = (html: string) => html.replace(PLAYER, '')

/** Which of the app's own add-on pages a deck uses. */
export const pagesIn = (html: string) =>
  ['calculator', 'model3d', 'gas-box'].filter((name) =>
    name === 'gas-box' ? html.includes('gas-box') : html.includes(`data-addon="${name}"`))

/** Add the player to a deck file. `pages` holds the add-on pages that `pagesIn` names. */
export function makePortable(file: string, kit: PlayerKit, pages: Record<string, string>): string {
  const html = withoutPlayer(file)
  const head = html.search(/<\/head>/i)
  const end = Math.max(html.lastIndexOf('</body>'), html.lastIndexOf('</BODY>'))
  if (head < 0 || end < head) throw new Error('This is not a whole deck file: it has no head or body.')
  const before = `<meta name="viewport" content="width=device-width, initial-scale=1">\n`
  return [
    html.slice(0, head),
    /<meta name="viewport"/i.test(html.slice(0, head)) ? '' : before,
    `<style data-player>\n${fontCss(html, kit.fonts)}${PAGE}</style>\n`,
    `<script data-player>document.documentElement.classList.add('has-player')</script>\n`,
    html.slice(head, end),
    `<script type="application/json" data-player id="player-pages">${JSON.stringify(pages).replace(/</g, '\\u003c')}</script>\n`,
    `<script data-player>${kit.player}</script>\n`,
    html.slice(end),
  ].join('')
}
