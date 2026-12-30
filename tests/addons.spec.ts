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
  const press = async (...keys: string[]) => {
    for (const k of keys) await tap(page, frameOf(page, 'calc'), calc.getByRole('button', { name: k, exact: true }))
  }
  const answer = calc.locator('.answer')
  await press('1', 'Fraction', '2', 'Right', 'Plus', 'Square root', '1', '6', 'Right', 'Equals')
  await expect(answer.locator('.stack')).toHaveText('92')
  await press('Exact or decimal')
  await expect(answer).toHaveText('4.5')
  await press('Times', '4', 'Equals')
  await expect(answer).toHaveText('18')
  await press('sin', '3', '0', 'Equals', 'Exact or decimal')
  await expect(answer).toHaveText('0.5')
  await press('Shift', 'sin', '1', 'Equals')
  await expect(answer).toHaveText('90')
  await press('Store', 'Negative', 'Clear', 'Alpha', 'Negative', 'Minus', '1', 'Equals')
  await expect(answer).toHaveText('89')
  await press('Clear', '1', 'Divided by', '0', 'Equals')
  await expect(calc.getByText('Math ERROR')).toBeVisible()
  await press('Clear')
  await calc.locator('body').press('5')
  for (const k of ['*', '3', 'Enter']) await calc.locator('body').press(k)
  await expect(answer).toHaveText('15')
  await page.screenshot({ path: 'test-results/calculator.png' })
  await press('Menu', 'Negative', '4', '1', 'Equals', 'Negative', '5', 'Equals', '6', 'Equals', 'Equals')
  await expect(calc.locator('.list button').first()).toContainText('3')
  await press('Shift', 'Menu', '2', '2')
  await press('Menu', '1')
  await page.getByRole('button', { name: 'Stop presenting' }).click()
  await open(page, await saved(page))
  await present(page)
  await expect(frame(page, 'calc').locator('.status')).toContainText('R')
  await tap(page, frameOf(page, 'calc'), frame(page, 'calc').getByRole('button', { name: 'Up' }))
  await tap(page, frameOf(page, 'calc'), frame(page, 'calc').getByRole('button', { name: 'Equals' }))
  await expect(frame(page, 'calc').locator('.answer')).toHaveText('15')
})

test('sliders move in the editor, in the show and while a pen is on', async ({ page }) => {
  await open(page, deck(slide('s1', addon('gas', 'simulation', '{"src":"gas-box"}', 'left:300px;top:200px;width:1200px;height:760px'))))
  const pull = async (where: 'edit' | 'show', id: string) => {
    const box = (where === 'edit' ? main(page) : show(page)).locator('.addon iframe')
    const outer = (await box.boundingBox())!
    const [x, y, w] = await box.contentFrame().locator(id).evaluate((el: HTMLInputElement) => {
      const b = el.getBoundingClientRect()
      const part = (Number(el.value) - Number(el.min)) / (Number(el.max) - Number(el.min))
      return [(b.x + 8 + (b.width - 16) * part) / innerWidth, (b.y + b.height / 2) / innerHeight, b.width / innerWidth]
    })
    await drag(page, [outer.x + outer.width * x, outer.y + outer.height * y], [outer.x + outer.width * (x + w * 0.3), outer.y + outer.height * y])
    return Number(await box.contentFrame().locator(id).inputValue())
  }
  const block = main(page).locator('#gas')
  await page.waitForTimeout(500)
  const before = (await block.boundingBox())!
  expect(await pull('edit', '#temp')).toBeGreaterThan(400)
  expect((await block.boundingBox())!.x).toBeCloseTo(before.x, 1)
  // A press inside selects it, and its tab moves it, also across itself.
  await expect(page.locator('.gizmo .outline')).toHaveCount(1)
  const tab = (await main(page).locator('.addon .tab').boundingBox())!
  await drag(page, [tab.x + 20, tab.y + 10], [tab.x + 80, tab.y + 60], 'Control')
  expect((await block.boundingBox())!.x).toBeCloseTo(before.x + 60, 0)
  await page.screenshot({ path: 'test-results/addon-tab.png' })
  await present(page)
  await page.waitForTimeout(500)
  expect(await pull('show', '#vol')).toBeGreaterThan(70)
  await page.getByRole('toolbar').getByRole('button', { name: 'Pen' }).click()
  await page.screenshot({ path: 'test-results/addon-hand.png' })
  await page.getByRole('button', { name: 'Use this' }).click()
  await expect(page.getByRole('button', { name: 'Use this' })).toHaveCount(0)
  expect(await pull('show', '#count')).toBeGreaterThan(120)
  await expect(show(page).locator('.ink-layer path')).toHaveCount(0)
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
  // The pages are gone once the PDF is made, so look at them as they go.
  await page.addInitScript(() => {
    new MutationObserver((all) => all.forEach(({ removedNodes: [n] }) => {
      if ((n as HTMLElement)?.id === 'print-root') (window as any).pages = [...(n as HTMLElement).querySelectorAll('.slide-host')].map((h) => h.shadowRoot?.innerHTML ?? h.innerHTML).join('')
    })).observe(document, { childList: true, subtree: true })
  })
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
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save 2 pages' }).click()
  await (await download).saveAs('test-results/addons.pdf')
  const pictures = await page.evaluate(() => {
    const doc = new DOMParser().parseFromString((window as any).pages, 'text/html')
    return ['calc', 'gas', 'model', 'empty'].map((id) => doc.querySelectorAll(`#${id} img`).length)
  })
  expect(pictures).toEqual([1, 1, 1, 0])
})

test('the calculator also floats over the slide', async ({ page }) => {
  await open(page, example)
  await present(page)
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('toolbar').getByRole('button', { name: 'Calculator' }).click()
  const calc = page.locator('.floating')
  await calc.frameLocator('iframe').getByRole('button', { name: '7', exact: true }).click()
  const before = (await calc.boundingBox())!
  await drag(page, [before.x + 124, before.y + 20], [before.x + 224, before.y + 70])
  expect((await calc.boundingBox())!.x).toBeCloseTo(before.x + 100, 0)
  await page.getByRole('button', { name: 'Close calculator' }).click()
  await expect(calc).toHaveCount(0)
})

test('the floating calculator starts at half the screen and can be resized', async ({ page }) => {
  await open(page, deck(slide('s1', text('t', 'left:100px;top:100px'))))
  await present(page)
  const start = async () => {
    await page.getByRole('button', { name: 'More' }).click()
    await page.getByRole('toolbar').getByRole('button', { name: 'Calculator' }).click()
  }
  await start()
  const calc = page.locator('.floating')
  const size = async () => (await calc.boundingBox())!
  const first = await size()
  expect(Math.abs(first.height - 48 - page.viewportSize()!.height / 2) / first.height).toBeLessThan(0.15)
  await page.getByRole('button', { name: 'Bigger' }).click()
  expect((await size()).width).toBeCloseTo(first.width * 1.15, -1)
  const grip = (await page.locator('.resize').boundingBox())!
  const before = await size()
  await drag(page, [grip.x + 20, grip.y + 20], [grip.x + 60, grip.y + 60])
  const after = await size()
  expect(after.width).toBeGreaterThan(before.width + 15)
  expect((after.height - 48) / after.width).toBeCloseTo(85 / 40, 1)
  // Never larger than the screen, and the size is kept for next time.
  for (let i = 0; i < 12; i++) await page.getByRole('button', { name: 'Bigger' }).click()
  const most = await size()
  expect(most.y).toBeGreaterThanOrEqual(0)
  expect(most.y + most.height).toBeLessThanOrEqual(page.viewportSize()!.height)
  await page.screenshot({ path: 'test-results/calculator-big.png' })
  await page.getByRole('button', { name: 'Close calculator' }).click()
  await start()
  expect((await size()).width).toBeCloseTo(most.width, 0)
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

test('a simulation waits while the pen is down, then goes on from the same place', async ({ page }) => {
  const html = `<canvas></canvas><p id="n">0</p><script>
    let time = 0, last = 0, jump = 0
    requestAnimationFrame(function f(now) {
      if (last) { time += now - last; jump = Math.max(jump, now - last) }
      last = now
      n.textContent = Math.round(time); n.dataset.jump = Math.round(jump)
      requestAnimationFrame(f)
    })
  </script>`
  await open(page, withFile(deck(slide('s1', addon('sim', 'simulation'))), 'sim', { name: 'a.html', data: html }))
  await present(page)
  const n = frame(page, 'sim').locator('#n')
  const time = async () => Number(await n.textContent())
  const first = await time()
  await page.waitForTimeout(400)
  expect(await time()).toBeGreaterThan(first)
  await page.getByRole('button', { name: 'Pen', exact: true }).click()
  await page.mouse.move(700, 400)
  await page.mouse.down()
  await page.mouse.move(760, 430, { steps: 3 })
  await page.waitForTimeout(200)
  const held = await time()
  await page.waitForTimeout(1500)
  expect(await time()).toBe(held)
  await page.mouse.up()
  await page.waitForTimeout(1400)
  expect(await time()).toBeGreaterThan(held + 200)
  expect(Number(await n.getAttribute('data-jump'))).toBeLessThan(700)
})

test('the calculator takes fast typing by touch, but a trembling finger types once', async ({ page }) => {
  await open(page, deck(slide('s1', addon('calc', 'calculator'))))
  await present(page)
  const one = frame(page, 'calc').getByRole('button', { name: '1', exact: true })
  await expect(one).toBeVisible()
  // What the browser sends for real touches.
  await one.evaluate(async (b) => {
    const { x, y } = b.getBoundingClientRect()
    let pointerId = 10
    for (const wait of [130, 130, 15, 300]) {
      pointerId++
      for (const name of ['pointerdown', 'pointerup', 'click']) {
        b.dispatchEvent(new PointerEvent(name, { pointerId, pointerType: 'touch', clientX: x + 9, clientY: y + 9, detail: name === 'click' ? 1 : 0, bubbles: true, cancelable: true }))
      }
      await new Promise((done) => setTimeout(done, wait))
    }
  })
  await tap(page, frameOf(page, 'calc'), frame(page, 'calc').getByRole('button', { name: 'Equals', exact: true }))
  await expect(frame(page, 'calc').locator('.answer')).toHaveText('111')
})
