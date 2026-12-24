/** Build a stylesheet for the shadow root from the deck's own CSS. */
export function buildSheet(css: string): { sheet: CSSStyleSheet; removedFonts: boolean } {
  let removedFonts = /@import/i.test(css)
  const sheet = new CSSStyleSheet()
  // Nothing may be fetched from other sites. replaceSync drops @import by itself.
  sheet.replaceSync(css.replace(/url\(\s*(['"]?)(?:https?:)?\/\/[^)]*\)/gi, 'url("")'))

  // Rules are changed in place, never turned back into text: browsers lose
  // values when they write out shorthands that contain var().
  const walk = (owner: CSSStyleSheet | CSSGroupingRule) => {
    for (let i = owner.cssRules.length - 1; i >= 0; i--) {
      const rule = owner.cssRules[i]
      if (rule instanceof CSSFontFaceRule) {
        owner.deleteRule(i)
        removedFonts = true
      } else if (rule instanceof CSSStyleRule) {
        const selector = toDeckSelector(rule.selectorText)
        if (selector !== rule.selectorText) rule.selectorText = selector
      } else if (rule instanceof CSSGroupingRule) {
        walk(rule)
      }
    }
  }
  walk(sheet)
  return { sheet, removedFonts }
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
