// Builds each folder in addons/ into one self-contained HTML file for the app,
// and the small viewer that goes into a deck exported as a single file.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { build } from 'vite'

const out = 'src/addons-host/built'
mkdirSync(out, { recursive: true })

/** Bundle one script and everything it uses, ready to stand inside a script tag. */
async function bundle(entry) {
  const [result] = [await build({
    configFile: false, logLevel: 'warn', publicDir: false, define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, lib: { entry, formats: ['iife'], name: 'addon' } },
  })].flat()
  return result.output[0].code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--')
}

writeFileSync(`${out}/viewer.js`, await bundle('src/print/viewer.ts'))
for (const { name } of readdirSync('addons', { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('_'))) {
  const html = readFileSync(`addons/${name}/index.html`, 'utf8')
  const page = await Promise.all(
    [...html.matchAll(/<script src="\.\/([\w.-]+)"><\/script>/g)].map(async ([tag, file]) =>
      [tag, `<script>${await bundle(`addons/${name}/${file}`)}</script>`]),
  )
  // A function, so that "$&" inside the code is not taken as a pattern.
  writeFileSync(`${out}/${name}.html`, page.reduce((all, [tag, code]) => all.replace(tag, () => code), html))
}
