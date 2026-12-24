import { expect, type Page, test } from '@playwright/test'
import { deck, drag, example, main, menu, open, saved, show, slide, tap, text } from './helpers'

const addon = (id: string, name: string, params = '{}', style = 'left:120px;top:200px;width:700px;height:760px') =>
  `<div class="block" id="${id}" data-type="addon" data-addon="${name}" data-params='${params}' style="${style}"></div>`
const withFile = (html: string, id: string, file: object, state?: unknown) =>
  html.replace('</main>', () => `</main><script type="application/json" id="deck-data">${JSON.stringify({ version: 1, ink: {}, addons: state ? { [id]: { state } } : {}, files: { [id]: file } }).replace(/</g, '\\u003c')}</script>`)
const present = (page: Page) => page.getByRole('button', { name: 'Present', exact: true }).click()
const frameOf = (page: Page, id: string) => show(page).locator(`[data-for="${id}"] iframe`)
const frame = (page: Page, id: string) => frameOf(page, id).contentFrame()

test('the calculator works by touch and keys, and remembers after saving', async ({ page }) => {
  await open(page, deck(slide('s1', addon('calc', 'calculator') + text('t', 'left:900px;top:200px;width:600px'))))
  await present(page)
  const calc = frame(page, 'calc')
  const run = async (keys: string[]) => {
    for (const k of keys) await tap(page, frameOf(page, 'calc'), calc.getByRole('button', { name: k, exact: true }))
    return calc.locator('#past li').last().locator('b').textContent()
  }
  expect(await run(['sin', '3', '0', ')', '='])).toBe('0.5')
  expect(await run(['×', '4', '='])).toBe('2')
  expect(await run(['√', '1', '6', ')', '+', '2', 'x²', '='])).toBe('8')
  expect(await run(['cos', '9', '0', ')', '='])).toBe('0')
  expect(await run(['log', '1', '0', '0', '0', ')', '='])).toBe('3')
  await calc.getByLabel('Calculation').fill('১২*3')
  await calc.getByLabel('Calculation').press('Enter')
  await expect(calc.locator('#past li').last().locator('b')).toHaveText('36')
  await calc.getByLabel('Calculation').fill('1/0')
  await calc.getByLabel('Calculation').press('Enter')
  await expect(calc.getByRole('status')).toHaveText('Check this calculation')
  await tap(page, frameOf(page, 'calc'), calc.getByRole('button', { name: 'Clear' }))
  await tap(page, frameOf(page, 'calc'), calc.getByRole('button', { name: 'Angles in degrees' }))
  await page.screenshot({ path: 'test-results/calculator.png' })
  await page.getByRole('button', { name: 'Stop presenting' }).click()
  await open(page, await saved(page))
  await present(page)
  await expect(frame(page, 'calc').locator('#past li').last().locator('b')).toHaveText('36')
  await expect(frame(page, 'calc').getByRole('button', { name: 'Angles in radians' })).toBeVisible()
})

test('an add-on that loops for ever loses nothing and can be started again', async ({ page }) => {
  const html = '<button onclick="setTimeout(() => { while (true); }, 300)">freeze</button><script>document.title="x"</script>'
  await open(page, withFile(deck(slide('s1', addon('sim', 'simulation') + text('t', 'left:900px;top:200px;width:600px', 'Still here'))), 'sim', { name: 'bad.html', data: html }))
  await present(page)
  await page.getByRole('button', { name: 'Pen', exact: true }).click()
  await drag(page, [700, 400], [900, 500])
  await page.keyboard.press('v')
  await tap(page, frameOf(page, 'sim'), frame(page, 'sim').getByRole('button', { name: 'freeze' }))
  await page.waitForTimeout(600)
  const quick = Date.now()
  await page.getByRole('button', { name: 'Pen', exact: true }).click()
  // A dot, because the test tool's own mouse (not a real one) cannot drag beside a frozen frame.
  await page.mouse.click(800, 600)
  await expect(show(page).locator('.ink-layer path')).toHaveCount(2)
  expect(Date.now() - quick).toBeLessThan(3000)
  await page.keyboard.press('v')
  await page.getByRole('button', { name: 'Start it again' }).click({ timeout: 20000 })
  await expect(frame(page, 'sim').getByRole('button', { name: 'freeze' })).toBeVisible()
  await page.getByRole('button', { name: 'Stop presenting' }).click()
  const out = await saved(page)
  expect(out).toContain('Still here')
  expect(JSON.parse(out.match(/id="deck-data">(.*)<\/script>/)![1]).ink.s1).toHaveLength(2)
})

test('a simulation cannot reach the app or the internet', async ({ page }) => {
  const html = `<p id="out"></p><script>
    const out = []
    try { parent.document.title; out.push('reached the app') } catch { out.push('app closed') }
    try { localStorage.x = 1; out.push('storage open') } catch { out.push('storage closed') }
    fetch('https://example.com').then(() => out.push('net open'), () => out.push('net closed')).then(() => { document.getElementById('out').textContent = out.join(', ') })
  </script>`
  await open(page, withFile(deck(slide('s1', addon('sim', 'simulation'))), 'sim', { name: 'a.html', data: html }))
  await present(page)
  await expect(frame(page, 'sim').locator('#out')).toHaveText('app closed, storage closed, net closed')
})

test('a simulation is pasted from the AI, runs, and saves its state', async ({ page }) => {
  await open(page, deck(slide('s1', text('t', 'left:100px;top:60px;width:600px'))))
  await menu(page, 'Insert', 'Your own simulation')
  await page.getByLabel('What it should show').fill('A swinging pendulum')
  await page.getByRole('button', { name: 'Copy request for AI' }).click()
  const request = await page.evaluate(() => navigator.clipboard.readText())
  expect(request).toContain('Simulation format, version 1')
  expect(request).toContain('A swinging pendulum')
  await page.getByLabel("Paste the AI's reply").fill('Here it is:\n```html\n<!DOCTYPE html><html><body><canvas width="300" height="200"></canvas><button>0</button><script>\nlet n = 0; const b = document.querySelector("button"); const g = document.querySelector("canvas").getContext("2d"); g.fillStyle = "red"; g.fillRect(0,0,300,200)\nHtmlSlides.start(({state}) => { n = state?.n ?? 0; b.textContent = n })\nb.onclick = () => { b.textContent = ++n; HtmlSlides.save({ n }) }\n</script></body></html>\n```\nEnjoy!')
  await page.getByRole('button', { name: 'Use this' }).click()
  // Try it in the editor.
  const box = main(page).locator('.addon')
  await expect(box.locator('iframe')).toBeVisible()
  await box.dblclick({ force: true })
  await tap(page, box.locator('iframe'), main(page).frameLocator('.addon iframe').getByRole('button'))
  await expect(main(page).frameLocator('.addon iframe').getByRole('button')).toHaveText('1')
  await page.keyboard.press('Escape')
  await present(page)
  await expect(show(page).frameLocator('.addon iframe').getByRole('button')).toHaveText('1')
  await page.getByRole('button', { name: 'Stop presenting' }).click()
  await open(page, await saved(page))
  await expect(main(page).frameLocator('.addon iframe').getByRole('button')).toHaveText('1')
})

test('built-in add-ons are pictures in the PDF', async ({ page }) => {
  await page.addInitScript(() => { window.print = () => { (window as any).printed = true } })
  await open(page, withFile(deck(
    slide('s1', addon('calc', 'calculator') + addon('gas', 'simulation', '{"src":"gas-box"}', 'left:900px;top:200px;width:960px;height:760px')) +
    slide('s2', addon('model', 'model3d', '{"autoRotate":false}', 'left:120px;top:120px;width:900px;height:800px') + addon('empty', 'model3d', '{"describe":"a pump"}', 'left:1100px;top:120px;width:600px;height:800px')),
  ), 'model', { name: 'cube.glb', data: cube() }))
  await present(page)
  await page.keyboard.press('ArrowRight')
  await expect(frame(page, 'model').locator('model-viewer')).toBeVisible()
  await page.waitForTimeout(2500)
  await expect(frame(page, 'model').locator('#error')).toBeHidden()
  await page.screenshot({ path: 'test-results/model.png' })
  await page.getByRole('button', { name: 'Stop presenting' }).click()
  await menu(page, 'File', 'Save as PDF')
  await page.getByRole('button', { name: 'Print 2 pages' }).click()
  await page.waitForFunction(() => (window as any).printed, undefined, { timeout: 25000 })
  for (const id of ['calc', 'gas', 'model']) await expect(page.locator(`#print-root #${id} img`)).toHaveCount(1)
  await expect(page.locator('#print-root #empty')).toContainText('a pump')
  await page.pdf({ path: 'test-results/addons.pdf', preferCSSPageSize: true, printBackground: true })
})

test('the calculator also floats over the slide', async ({ page }) => {
  await open(page, example)
  await present(page)
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('toolbar').getByRole('button', { name: 'Calculator' }).click()
  const calc = page.locator('.floating')
  await calc.frameLocator('iframe').getByRole('button', { name: '7', exact: true }).click()
  const before = (await calc.boundingBox())!
  await drag(page, [before.x + 60, before.y + 20], [before.x + 160, before.y + 70])
  expect((await calc.boundingBox())!.x).toBeCloseTo(before.x + 100, 0)
  await page.getByRole('button', { name: 'Close calculator' }).click()
  await expect(calc).toHaveCount(0)
})

test('after one visit the app opens and works without the internet', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: 'English' }).click()
  await present(page)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(frame(page, 's2-calc').getByRole('button', { name: '7', exact: true })).toBeVisible()
  await expect(frame(page, 's2-sim').getByRole('button', { name: 'Pause' })).toBeVisible()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'test-results/offline.png' })
})

/** The smallest useful GLB: one cube. */
function cube(): string {
  const p = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]].flat()
  const i = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3]
  const bin = Buffer.concat([Buffer.from(new Float32Array(p).buffer), Buffer.from(new Uint16Array(i).buffer)])
  const json = JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.9, 0.5, 0.1, 1], metallicFactor: 0 } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 96 }, { buffer: 0, byteOffset: 96, byteLength: 72 }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [-1, -1, -1], max: [1, 1, 1] },
      { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR' },
    ],
  })
  const text = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4))
  const head = Buffer.alloc(12)
  head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + bin.length, 8)
  const chunk = (type: number, data: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length); h.writeUInt32LE(type, 4); return Buffer.concat([h, data]) }
  return Buffer.concat([head, chunk(0x4e4f534a, text), chunk(0x004e4942, bin)]).toString('base64')
}
