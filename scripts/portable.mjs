// Adds the player to deck files that were not saved by the app, for example
// ones written by a script, so that they open in any browser. Changes the files in place.
//   node scripts/portable.mjs "deck.html" ...
// With --share it leaves the file alone and writes "deck (to share).html" beside it, without
// the speaker notes. Writing on the slides stays; the app's own export can leave that out too.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { makePortable, pagesIn, withoutPlayer } from '../src/deck/portable.ts'

const built = join(import.meta.dirname, '../src/addons-host/built')
const kit = JSON.parse(readFileSync(join(built, 'kit.json'), 'utf8'))
const share = process.argv.includes('--share')
for (const file of process.argv.slice(2).filter((a) => a !== '--share')) {
  let html = withoutPlayer(readFileSync(file, 'utf8'))
  if (share) html = html.replace(/<aside\b[^>]*\bclass="notes"[^>]*>[\s\S]*?<\/aside>\n?/g, '')
  const pages = Object.fromEntries(pagesIn(html).map((name) => [name, readFileSync(join(built, `${name}.html`), 'utf8')]))
  const out = makePortable(html, kit, pages)
  const to = share ? file.replace(/(\.html?)?$/i, ' (to share).html') : file
  writeFileSync(to, out)
  console.log(`${to}: ${(html.length / 1e6).toFixed(1)} MB, now ${(out.length / 1e6).toFixed(1)} MB`)
}
