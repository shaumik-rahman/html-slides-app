// Builds each folder in addons/ into one self-contained HTML file for the app,
// and the player and fonts that go into every saved deck.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { build } from 'vite'

const out = 'src/addons-host/built'
mkdirSync(out, { recursive: true })

/** Bundle one script and everything it uses, ready to stand inside a script tag. */
async function bundle(entry, plugins = []) {
  const [result] = [await build({
    plugins, configFile: false, logLevel: 'warn', publicDir: false, define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, lib: { entry, formats: ['iife'], name: 'addon' } },
  })].flat()
  return result.output[0].code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--')
}

// The player gets its fonts from the kit below, so those in KaTeX's CSS would only be there twice.
const noFonts = {
  name: 'no-fonts', enforce: 'pre',
  load: (id) => (/katex\.min\.css/.test(id) ? readFileSync('node_modules/katex/dist/katex.min.css', 'utf8').replace(/@font-face\s*{[^}]*}/g, '') : undefined),
}

/** Every @font-face of the CSS files that src/fonts.ts names. */
function fontFiles() {
  // Phones have no Times New Roman. Tinos has the same widths, so lines break in the same places.
  const standIn = ['latin', 'greek'].flatMap((l) => ['400', '700', '400-italic'].map((w) => `@fontsource/tinos/${l}-${w}.css`))
  const named = [...readFileSync('src/fonts.ts', 'utf8').matchAll(/^import '(.+\.css)'/gm)].map((m) => m[1])
  return [...named, ...standIn].flatMap((name) => {
    const path = name.startsWith('.') ? join('src', name) : join('node_modules', name)
    return [...readFileSync(path, 'utf8').matchAll(/@font-face\s*{([^}]*)}/g)].map(([, rule]) => {
      const get = (p) => rule.match(new RegExp(`(?:^|[;\\s])${p}:\\s*([^;]+)`))?.[1].trim().replace(/^["']|["']$/g, '') ?? ''
      const tinos = get('font-family') === 'Tinos'
      const [weight, style] = [get('font-weight') || '400', get('font-style') || 'normal']
      return {
        family: tinos ? 'Times New Roman' : get('font-family'), weight, style, range: get('unicode-range'),
        ...(tinos && { local: `Times New Roman${weight === '700' ? ' Bold' : style === 'italic' ? ' Italic' : ''}` }),
        data: readFileSync(join(dirname(path), rule.match(/url\(["']?([^"')]+\.woff2)/)[1])).toString('base64'),
      }
    })
  })
}

writeFileSync(`${out}/kit.json`, JSON.stringify({ player: await bundle('src/player.ts', [noFonts]), fonts: fontFiles() }))
for (const { name } of readdirSync('addons', { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('_'))) {
  const html = readFileSync(`addons/${name}/index.html`, 'utf8')
  const page = await Promise.all(
    [...html.matchAll(/<script src="\.\/([\w.-]+)"><\/script>/g)].map(async ([tag, file]) =>
      [tag, `<script>${await bundle(`addons/${name}/${file}`)}</script>`]),
  )
  // A function, so that "$&" inside the code is not taken as a pattern.
  writeFileSync(`${out}/${name}.html`, page.reduce((all, [tag, code]) => all.replace(tag, () => code), html))
}
