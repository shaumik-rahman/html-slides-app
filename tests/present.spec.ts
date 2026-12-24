import { expect, type Page, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { deck, drag, example, main, menu, open, saved, show, slide, text } from './helpers'

const two = deck(
  slide('s1', text('a', 'left:200px;top:200px;width:900px', 'First slide words') + '<aside class="notes">Ask the class</aside>') +
  slide('s2', text('c', 'left:200px;top:200px;width:500px', 'Other slide')),
)
const present = async (page: Page) => {
  await page.getByRole('button', { name: 'Present', exact: true }).click()
  await expect(show(page)).toBeVisible()
  await page.waitForTimeout(200)
}
const tool = (page: Page, name: string) => page.getByRole('toolbar').getByRole('button', { name })
const boxOf = async (page: Page, selector: string) => (await show(page).locator(selector).first().boundingBox())!

test('the slide moves aside for the teacher without being cut off', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await open(page, two)
  await present(page)
  const whole = await boxOf(page, '#s1')
  const right = page.getByRole('button', { name: 'Move slide right' })
  const left = page.getByRole('button', { name: 'Move slide left' })
  for (let i = 0; i < 4; i++) await right.click()
  let now = await boxOf(page, '#s1')
  expect(now.x).toBeCloseTo(whole.width * 0.2, 0)
  expect(now.x + now.width).toBeCloseTo(whole.width, 0)
  expect(now.width / now.height).toBeCloseTo(16 / 9, 2)
  await page.screenshot({ path: 'test-results/shift.png' })
  await page.keyboard.press('ArrowRight') // it stays for the next slide
  expect((await boxOf(page, '#s2')).x).toBeCloseTo(now.x, 0)
  for (let i = 0; i < 4; i++) await left.click()
  expect((await boxOf(page, '#s2')).width).toBeCloseTo(whole.width, 0)
  for (let i = 0; i < 9; i++) if (await left.isEnabled()) await left.click()
  now = await boxOf(page, '#s2')
  expect(now.x).toBeCloseTo(0, 0)
  expect(now.width).toBeCloseTo(whole.width * 0.65, 0)
})

test('writing stays in place when the slide moves, the window changes and the deck is reopened', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await open(page, two)
  await present(page)
  await tool(page, 'Pen').click()
  const a = await boxOf(page, '#a')
  await drag(page, [a.x, a.y + a.height], [a.x + a.width, a.y + a.height])
  const offset = async (where = show(page)) => {
    const s = (await where.locator('.slide').first().boundingBox())!
    const i = (await where.locator('.ink-layer path').first().boundingBox())!
    return [(i.x - s.x) / s.width, (i.y - s.y) / s.width, i.width / s.width]
  }
  const same = async (where = show(page)) => {
    const now = await offset(where)
    first.forEach((v, i) => expect(now[i]).toBeCloseTo(v, 3))
  }
  const first = await offset()
  await page.getByRole('button', { name: 'Move slide right' }).click()
  await page.getByRole('button', { name: 'Move slide right' }).click()
  await same()
  // Writing on the moved slide also lands under the pointer.
  const b = await boxOf(page, '#s1')
  await drag(page, [b.x + 100, b.y + 400], [b.x + 300, b.y + 500])
  const line = (await show(page).locator('.ink-layer path').nth(1).boundingBox())!
  expect(Math.abs(line.x - (b.x + 100))).toBeLessThan(6)
  expect(Math.abs(line.y + line.height - (b.y + 500))).toBeLessThan(6)
  await page.setViewportSize({ width: 1100, height: 800 })
  await page.waitForTimeout(100)
  await same()
  await page.keyboard.press('Escape')
  await same(main(page))
  await open(page, await saved(page))
  await same(main(page))
})

test('every tool draws, the eraser takes one stroke, and undo stops at the start of the show', async ({ page }) => {
  await open(page, two)
  await main(page).locator('#a').click()
  await page.keyboard.press('ArrowDown') // an edit made before the show
  await present(page)
  const s = await boxOf(page, '#s1')
  const at = (x: number, y: number): [number, number] => [s.x + s.width * x, s.y + s.height * y]
  const paths = show(page).locator('.ink-layer path')
  await tool(page, 'Pen').click()
  await drag(page, at(0.1, 0.5), at(0.4, 0.5))
  await tool(page, 'Highlighter').click()
  await drag(page, at(0.1, 0.6), at(0.4, 0.6))
  for (const [i, name] of ['Line', 'Arrow', 'Rectangle', 'Ellipse'].entries()) {
    await tool(page, 'Shapes').click()
    await tool(page, name).click()
    await drag(page, at(0.1 + i * 0.2, 0.7), at(0.2 + i * 0.2, 0.85))
  }
  await expect(paths).toHaveCount(6)
  await tool(page, 'Shapes').click()
  await tool(page, 'Laser pointer').click()
  await drag(page, at(0.1, 0.2), at(0.5, 0.4))
  await expect(paths).toHaveCount(6)
  await page.screenshot({ path: 'test-results/ink.png' })
  await tool(page, 'Eraser').click()
  await drag(page, at(0.25, 0.45), at(0.25, 0.55))
  await expect(paths).toHaveCount(5)
  for (let i = 0; i < 7; i++) await tool(page, 'Undo').click()
  await expect(paths).toHaveCount(0)
  await expect(tool(page, 'Undo')).toBeDisabled()
  await tool(page, 'More').click()
  await tool(page, 'Redo').click()
  await expect(paths).toHaveCount(1)
  await tool(page, 'Hide writing').click()
  await expect(paths).toHaveCount(0)
  await tool(page, 'More').click()
  await tool(page, 'Show writing').click()
  await tool(page, 'More').click()
  await tool(page, 'Clear writing').click()
  await expect(paths).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(paths).toHaveCount(1)
})

test('once a pen is used, a palm or finger draws nothing', async ({ page }) => {
  await open(page, two)
  await present(page)
  await tool(page, 'Pen').click()
  const stroke = (type: string, id: number, keepDown = false) => page.evaluate(([type, id, keepDown]) => {
    const pad = document.querySelector('.present .ink-pad')!
    pad.setPointerCapture = () => {}
    const send = (name: string, x: number) => pad.dispatchEvent(new PointerEvent(name, { pointerId: id as number, pointerType: type as string, clientX: x, clientY: 300, pressure: name === 'pointerup' ? 0 : 0.4, bubbles: true, buttons: 1 }))
    send('pointerdown', 300)
    for (let x = 310; x < 500; x += 10) send('pointermove', x)
    if (!keepDown) send('pointerup', 500)
  }, [type, id, keepDown] as const)
  const paths = show(page).locator('.ink-layer path')
  await stroke('touch', 5)
  await expect(paths).toHaveCount(1) // many boards report a pen as touch
  await stroke('touch', 6, true) // a palm rests first, then the pen writes
  await stroke('pen', 7)
  await expect(paths).toHaveCount(2)
  await stroke('touch', 8)
  await page.waitForTimeout(50)
  await expect(paths).toHaveCount(2)
  await tool(page, 'More').click()
  await tool(page, 'Fingers also write').click()
  await page.keyboard.press('Escape')
  await stroke('touch', 9)
  await expect(paths).toHaveCount(3)
})

test('board pages are added in the show and can be written on', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await open(page, two)
  await present(page)
  for (const b of await page.locator('.present-tools > button, .present-bar > button').all()) {
    const box = (await b.boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(56)
    expect(box.y).toBeGreaterThanOrEqual(0)
  }
  await tool(page, 'Add a board page').click()
  await tool(page, 'Black, grid').click()
  await expect(page.getByRole('button', { name: 'All slides' })).toHaveText('2 / 3')
  await expect(tool(page, 'Pen')).toHaveAttribute('aria-pressed', 'true')
  await drag(page, [300, 300], [600, 400])
  await page.screenshot({ path: 'test-results/board.png' })
  await tool(page, 'More').click()
  await tool(page, 'Move tools to the left').click()
  expect((await page.locator('.present-tools').boundingBox())!.x).toBeLessThan(40)
  await page.getByRole('button', { name: 'Hide writing tools' }).click()
  await expect(page.locator('.present-tools')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(main(page).locator('[data-board]')).toBeVisible()
  const html = await saved(page)
  await open(page, html)
  await expect(page.locator('.thumbs li')).toHaveCount(3)
})

test('the PDF has one page per slide, selectable text and the writing in place', async ({ page }) => {
  const ink = '{"version":1,"ink":{"s1":[{"tool":"rect","color":"#ff0000","size":4,"points":[[200,200,0.5],[1100,264,0.5]]}]}}'
  await page.addInitScript(() => { window.print = () => { (window as any).printed = true } })
  await open(page, two.replace('</main>', `<section class="slide" id="bp" data-board="true" style="background:#000"></section></main><script type="application/json" id="deck-data">${ink}</script>`))
  const pdf = async (name: string) => {
    await page.waitForFunction(() => (window as any).printed)
    const file = await page.pdf({ path: `test-results/${name}.pdf`, preferCSSPageSize: true, printBackground: true })
    await page.evaluate(() => { (window as any).printed = false; window.dispatchEvent(new Event('afterprint')) })
    await expect(page.locator('#print-root')).toHaveCount(0)
    return file.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g)!.length
  }
  await menu(page, 'File', 'Save as PDF')
  await page.getByRole('button', { name: 'Print 3 pages' }).click()
  expect(await pdf('all')).toBe(3)
  await menu(page, 'File', 'Save as PDF')
  await page.getByLabel('Include board pages').uncheck()
  await page.getByLabel('Include my writing').uncheck()
  await page.getByRole('button', { name: 'Print 2 pages' }).click()
  expect(await pdf('plain')).toBe(2)
  await menu(page, 'File', 'Save as PDF')
  await page.getByRole('textbox', { name: 'Slides' }).fill('2-9')
  await expect(page.getByText('Write slide numbers from 1 to 3')).toBeVisible()
  await page.getByRole('textbox', { name: 'Slides' }).fill('২-3')
  await expect(page.getByRole('button', { name: 'Print 2 pages' })).toBeEnabled()
})

test('the exported file opens by itself, offline, with steps and writing', async ({ page, context }) => {
  await open(page, example.replace('</main>', '</main><script type="application/json" id="deck-data">{"version":1,"ink":{"s1":[{"tool":"pen","color":"#ff0000","size":10,"points":[[100,900,0.5],[600,950,0.5]]}]}}</script>'))
  const download = page.waitForEvent('download')
  await menu(page, 'File', 'Export to open without this app')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const html = readFileSync(await (await download).path(), 'utf8')
  const other = await context.newPage()
  await context.setOffline(true)
  const errors: string[] = []
  other.on('pageerror', (e) => errors.push(e.message))
  await other.setContent(html)
  await expect(other.locator('#s1-title')).toBeVisible()
  await expect(other.locator('#s1-eq')).toBeHidden()
  await other.keyboard.press('ArrowRight')
  await expect(other.locator('#s1-eq .katex').first()).toBeVisible()
  await expect(other.locator('#s1 > svg path')).toBeVisible()
  await other.waitForFunction(() => document.fonts.check('40px "Source Serif 4"') && document.fonts.size > 3)
  await other.screenshot({ path: 'test-results/single-1.png' })
  await other.keyboard.press('ArrowRight')
  await expect(other.locator('#s2-calc img')).toBeVisible()
  await expect(other.locator('#s2-sim img')).toBeVisible()
  await other.screenshot({ path: 'test-results/single-2.png' })
  expect(errors).toEqual([])
})

test('the notes window follows the show and can move it', async ({ page, context }) => {
  await open(page, two)
  const popup = context.waitForEvent('page')
  await page.getByRole('button', { name: 'Present with notes' }).click()
  const notes = await popup
  await expect(notes.locator('.words').getByText('Ask the class')).toBeVisible()
  await notes.getByRole('button', { name: 'Next' }).click()
  await expect(show(page).locator('#c')).toBeVisible()
  await expect(notes.getByText('This is the last slide.')).toBeVisible()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(notes.locator('.words').getByText('Ask the class')).toBeVisible()
  await notes.screenshot({ path: 'test-results/notes.png' })
})
