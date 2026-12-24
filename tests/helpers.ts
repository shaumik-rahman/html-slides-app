import { expect, type Locator, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

export const spec = readFileSync('SLIDE_SPEC.md', 'utf8')
export const example = spec.match(/```html\n([\s\S]*?)```/)![1]

export const deck = (body: string, css = '', more = '') =>
  `<!DOCTYPE html><html><head><title>T</title><style>.deck .slide{background:#fff} .deck .block{position:absolute;font-family:"Inter","Noto Sans Bengali",sans-serif;font-size:40px;line-height:1.6}${css}</style></head><body><main class="deck">${body}</main>${more}</body></html>`
export const text = (id: string, style: string, words = 'Words', more = '') =>
  `<p class="block" id="${id}" data-type="text" style="${style}" ${more}>${words}</p>`
export const slide = (id: string, inside: string) => `<section class="slide" id="${id}">${inside}</section>`

export const main = (page: Page) => page.locator('.deck-screen > main')
export const show = (page: Page) => page.locator('.present > .slide-view')

/** Open as a file, the way a saved deck is opened. */
export async function open(page: Page, html: string, name = 'deck.html') {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/html', buffer: Buffer.from(html) })
  await expect(page.locator('.deck-screen')).toBeVisible()
}

/** Save by download, and return the file's text. */
export async function saved(page: Page): Promise<string> {
  await page.evaluate(() => { delete (window as any).showSaveFilePicker })
  const download = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  return readFileSync(await (await download).path(), 'utf8')
}

/** Without what differs between two saves of equal decks. */
export const plain = (html: string) => html.replace(/\s+/g, ' ')

export async function drag(page: Page, from: [number, number], to: [number, number], key?: string) {
  await page.mouse.move(...from)
  if (key) await page.keyboard.down(key)
  await page.mouse.down()
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 })
  await page.mouse.move(...to, { steps: 4 })
  await page.mouse.up()
  if (key) await page.keyboard.up(key)
}

export async function middle(page: Page, id: string, where = main(page)): Promise<[number, number]> {
  const b = (await where.locator(`#${id}`).boundingBox())!
  return [b.x + b.width / 2, b.y + b.height / 2]
}
export const menu = async (page: Page, name: string, item: string) => {
  await page.getByRole('button', { name, exact: true }).click()
  await page.getByRole('menuitem', { name: item, exact: false }).first().click()
}

/**
 * Click something inside an add-on with the real mouse. Playwright's own click
 * misses in a frame that is scaled, as every add-on on a slide is.
 */
export async function tap(page: Page, frame: Locator, target: Locator) {
  await expect(target).toBeVisible()
  const outer = (await frame.boundingBox())!
  const inner = await target.evaluate((el) => {
    const b = el.getBoundingClientRect()
    return { x: (b.x + b.width / 2) / innerWidth, y: (b.y + b.height / 2) / innerHeight }
  })
  await page.mouse.click(outer.x + outer.width * inner.x, outer.y + outer.height * inner.y)
}
