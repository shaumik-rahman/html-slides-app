// Adds the player to deck files that were not saved by the app, for example
// ones written by a script, so that they open in any browser. Changes the files in place.
//   node scripts/portable.mjs "deck.html" ...
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { makePortable, pagesIn, withoutPlayer } from '../src/deck/portable.ts'

const built = join(import.meta.dirname, '../src/addons-host/built')
const kit = JSON.parse(readFileSync(join(built, 'kit.json'), 'utf8'))
for (const file of process.argv.slice(2)) {
  const html = withoutPlayer(readFileSync(file, 'utf8'))
  const pages = Object.fromEntries(pagesIn(html).map((name) => [name, readFileSync(join(built, `${name}.html`), 'utf8')]))
  const out = makePortable(html, kit, pages)
  writeFileSync(file, out)
  console.log(`${file}: ${(html.length / 1e6).toFixed(1)} MB, now ${(out.length / 1e6).toFixed(1)} MB`)
}
