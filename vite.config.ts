import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Writes sw.js, which keeps every file of this build on the computer so the app opens offline. */
const offline = (): Plugin => ({
  name: 'offline',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const files = Object.values(bundle)
    // Chrome uses woff2, so the older font copies are not worth keeping.
    const names = files.map((f) => f.fileName).filter((f) => !/\.(woff|ttf)$|^pen-test/.test(f))
    const hash = createHash('sha256')
    for (const f of files) hash.update(f.fileName).update(f.type === 'chunk' ? f.code : f.source)
    const extra = readdirSync('public').filter((f) => f !== 'sw.js')
    for (const f of extra) hash.update(readFileSync(`public/${f}`))
    const list = ['/', ...[...names, ...extra].filter((f) => f !== 'index.html').map((f) => `/${f}`)]
    const source = readFileSync('src/sw.js', 'utf8')
      .replace('__VERSION__', hash.digest('hex').slice(0, 12))
      .replace('__FILES__', JSON.stringify(list))
    this.emitFile({ type: 'asset', fileName: 'sw.js', source })
  },
})

export default defineConfig({
  plugins: [react(), offline()],
  build: { chunkSizeWarningLimit: 2000, rollupOptions: { input: ['index.html', 'pen-test.html'] } },
})
