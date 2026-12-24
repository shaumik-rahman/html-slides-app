/** Drop what may not be fetched: outside fonts, stylesheets and pictures. */
export function cleanCss(css: string): { css: string; removedFonts: boolean } {
  const clean = css
    .replace(/@import\s+(?:url\([^)]*\)|"[^"]*"|'[^']*')[^;]*;/gi, '')
    .replace(/@font-face\s*{[^}]*}/gi, '')
  return {
    css: clean.replace(/url\(\s*(['"]?)(?:https?:)?\/\/[^)]*\)/gi, 'url("")').trim(),
    removedFonts: clean !== css,
  }
}

/** Build a stylesheet for the shadow root from the deck's own CSS. */
export function buildSheet(css: string): CSSStyleSheet {
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  // Rules are changed in place, never turned back into text: browsers lose
  // values when they write out shorthands that contain var().
  const walk = (owner: CSSStyleSheet | CSSGroupingRule) => {
    for (const rule of owner.cssRules) {
      if (rule instanceof CSSStyleRule) {
        const selector = toDeckSelector(rule.selectorText)
        if (selector !== rule.selectorText) rule.selectorText = selector
      } else if (rule instanceof CSSGroupingRule) {
        walk(rule)
      }
    }
  }
  walk(sheet)
  return sheet
}

/** `:root`, `html` and `body` do not exist inside the shadow root; `.deck` stands in for them. */
export function toDeckSelector(selector: string): string {
  let out = selector.replace(/(^|[\s,>+~(])(?::root|html|body)(?![\w-])/g, '$1.deck')
  let before
  do {
    before = out
    out = out.replace(/\.deck\s*[\s>]\s*(?=\.deck(?![\w-]))/g, '')
  } while (out !== before)
  return out
}

// One slide that the AI restyled carries its own copy of the CSS, with every
// selector limited to that slide, so the other slides keep their look.
const ownBlock = (id: string) => new RegExp(`\\n*/\\* only ${id} \\*/\\n([\\s\\S]*?)\\n/\\* end ${id} \\*/`)
const inside = (id: string) => `:is(#${id}, #${id} *)`
const instead = (id: string) => ` :is(#${id})`

export const baseCss = (css: string) =>
  css.replace(/\n*\/\* only (\S+) \*\/\n[\s\S]*?\n\/\* end \1 \*\//g, '')

/** The CSS that styles one slide: its own copy if it has one, else the deck's. */
export const cssForSlide = (css: string, id: string) =>
  css.match(ownBlock(id))?.[1].replaceAll(inside(id), '').replaceAll(instead(id), '') ?? baseCss(css)

export function setCssForSlide(css: string, id: string, own: string): string {
  const rest = css.replace(ownBlock(id), '')
  const flat = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').trim()
  if (!flat(own) || flat(own) === flat(baseCss(css))) return rest
  return `${rest}\n/* only ${id} */\n${limitTo(own.replace(/\/\*[\s\S]*?\*\//g, '').trim(), id)}\n/* end ${id} */`
}

/** Rewrite every selector so that it matches only on one slide. The rest of the text stays as it is. */
function limitTo(css: string, id: string): string {
  let out = ''
  let start = 0
  // Inside @keyframes and the like, what stands before a brace is not a selector.
  const inRules: boolean[] = [true]
  for (let i = 0; i < css.length; i++) {
    const c = css[i]
    if (c === '"' || c === "'") {
      for (i++; i < css.length && css[i] !== c; i++) if (css[i] === '\\') i++
    } else if (c === '(') {
      if (/url$/i.test(css.slice(i - 3, i)) && !/["']/.test(css[i + 1])) i = Math.max(i, css.indexOf(')', i))
    } else if (c === '{') {
      const head = css.slice(start, i)
      const isAt = head.trim().startsWith('@')
      out += inRules.at(-1) && !isAt ? limitSelector(head, id) : head
      inRules.push(isAt ? /^@(media|supports|layer|container)/i.test(head.trim()) : false)
      out += c
      start = i + 1
    } else if (c === '}' || c === ';') {
      if (c === '}' && inRules.length > 1) inRules.pop()
      out += css.slice(start, i + 1)
      start = i + 1
    }
  }
  return out + css.slice(start)
}

function limitSelector(text: string, id: string): string {
  const parts: string[] = ['']
  let depth = 0
  for (const c of text) {
    if (c === '(' || c === '[') depth++
    if (c === ')' || c === ']') depth--
    if (c === ',' && !depth) parts.push('')
    else parts[parts.length - 1] += c
  }
  return parts.map((part) => {
    const [, before, selector, after] = part.match(/^(\s*)([\s\S]*?)(\s*)$/)!
    // The deck itself holds every slide, so its variables and fonts go on the one slide.
    if (/^(?:(?::root|html|body|\.deck)[\s>]*)+$/.test(selector)) return `${before}${selector}${instead(id)}${after}`
    const [, element, pseudo] = selector.match(/^([\s\S]*?)(::[\w-]+(?:\([^)]*\))?|:(?:before|after|first-line|first-letter))?$/)!
    return `${before}${element}${inside(id)}${pseudo ?? ''}${after}`
  }).join(',')
}
