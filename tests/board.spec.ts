import { expect, type Page, test } from '@playwright/test'
import { deck, drag, main, open, saved, show, slide, text } from './helpers'

const page1 = deck(slide('s1', text('a', 'left:200px;top:200px;width:500px')) + slide('s2', text('b', 'left:1500px;top:20px;width:400px', 'Words in the corner')))
const tool = (page: Page, name: string) => page.getByRole('toolbar').getByRole('button', { name, exact: true })
const paths = (page: Page) => show(page).locator('.ink-layer path')
const present = async (page: Page) => {
  // One slide pixel is one screen pixel here.
  await page.setViewportSize({ width: 1920, height: 1080 })
  await open(page, page1)
  await page.getByRole('button', { name: 'Present', exact: true }).click()
  await page.waitForTimeout(200)
}
type Finger = { id: number; x: number; y: number; size?: number }
/** Real touches, with the size a board reports. */
const hand = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', fingers: Finger[]) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: fingers.map(({ id, x, y, size = 20 }) => ({ id, x, y, radiusX: size / 2, radiusY: size / 2 })),
  })
  return {
    send,
    async swipe(size: number, from: [number, number], to: [number, number], id = 0) {
      await send('touchStart', [{ id, x: from[0], y: from[1], size }])
      for (let i = 1; i <= 10; i++) await send('touchMove', [{ id, x: from[0] + ((to[0] - from[0]) * i) / 10, y: from[1] + ((to[1] - from[1]) * i) / 10, size }])
      await send('touchEnd', [])
    },
  }
}

test('a palm swipe erases, a resting palm does nothing, and a finger writes', async ({ page }) => {
  await present(page)
  await tool(page, 'Pen').click()
  const h = await hand(page)
  await h.swipe(20, [300, 500], [1100, 500])
  await expect(paths(page)).toHaveCount(1)
  await h.swipe(100, [700, 380], [700, 640]) // the palm goes across
  await expect(paths(page)).toHaveCount(2)
  await tool(page, 'Undo').click()
  await expect(paths(page)).toHaveCount(1) // one swipe is one step
  await h.swipe(100, [700, 500], [715, 510]) // it only rests
  await expect(paths(page)).toHaveCount(1)
  // The palm rests and moves along with the hand while another point writes.
  await h.send('touchStart', [{ id: 0, x: 700, y: 520, size: 100 }])
  await h.send('touchStart', [{ id: 0, x: 700, y: 520, size: 100 }, { id: 1, x: 600, y: 700 }])
  for (let i = 1; i <= 8; i++) await h.send('touchMove', [{ id: 0, x: 700 + i * 20, y: 520, size: 100 }, { id: 1, x: 600 + i * 20, y: 700 }])
  await h.send('touchEnd', [])
  await expect(paths(page)).toHaveCount(2)
  // A board without sizes shows a palm as several touches together.
  const several = (y: number) => [0, 1, 2].map((id) => ({ id, x: 380 + id * 40, y, size: 2 }))
  await h.send('touchStart', several(400))
  for (let y = 420; y <= 600; y += 20) await h.send('touchMove', several(y))
  await h.send('touchEnd', [])
  await expect(paths(page)).toHaveCount(3)
  // Turned off, a wide touch writes like any other.
  await tool(page, 'Eraser').click()
  await tool(page, 'A palm swipe erases').click()
  await tool(page, 'Pen').click()
  await h.swipe(100, [300, 850], [700, 850])
  await expect(paths(page)).toHaveCount(4)
})

test('a touch that never ended does not stop the tools', async ({ page }) => {
  await present(page)
  await tool(page, 'Pen').click()
  await page.evaluate(async () => {
    const pad = document.querySelector('.present .ink-pad')!
    const send = (name: string, id: number, x: number, isPrimary = true) =>
      pad.dispatchEvent(new PointerEvent(name, { pointerId: id, pointerType: 'touch', isPrimary, clientX: x, clientY: 500, width: 10, height: 10, bubbles: true }))
    send('pointerdown', 50, 300)
    for (let x = 310; x < 500; x += 10) send('pointermove', 50, x)
    // Its end is lost here. The next touch must write all the same.
    await new Promise((done) => setTimeout(done, 100))
    send('pointerdown', 51, 700)
    for (let x = 710; x < 900; x += 10) send('pointermove', 51, x)
    send('pointerup', 51, 900)
  })
  await expect(paths(page)).toHaveCount(2)
})

test('the palm size is measured for a board', async ({ page }) => {
  await present(page)
  const h = await hand(page)
  await tool(page, 'Eraser').click()
  await tool(page, 'Set the palm size for this board').click()
  const box = page.getByRole('dialog', { name: 'Palm size' })
  await h.swipe(8, [900, 400], [905, 400])
  await expect(box).toContainText('palm')
  await page.waitForTimeout(150) // no hand is faster
  await h.swipe(32, [900, 400], [905, 400])
  await expect(box).toContainText('now erases')
  await box.getByRole('button', { name: 'Close' }).click()
  await tool(page, 'Pen').click()
  await h.swipe(8, [300, 500], [1100, 500])
  await h.swipe(24, [700, 400], [700, 640])
  await expect(paths(page)).toHaveCount(2)
})

test('the pen has presets and no line types, and the shapes button keeps the last shape', async ({ page }) => {
  await present(page)
  await tool(page, 'Pen').click()
  await expect(page.locator('.popup')).toHaveCount(0)
  await tool(page, 'Pen').click()
  await expect(tool(page, 'Dashed line')).toHaveCount(0)
  await tool(page, 'Width 2: 4').click()
  await tool(page, 'Colour 2: Blue').click()
  await drag(page, [300, 400], [1100, 420])
  await expect(paths(page).first()).toHaveAttribute('fill', '#3a86ff')
  const lines = ['Solid line', 'Dashed line', 'Dotted line', 'Dash and dot line']
  const shapes = ['Line', 'Arrow', 'Rectangle', 'Ellipse']
  await tool(page, 'Shapes: Line').click() // one touch is enough to draw
  for (const [i, name] of shapes.entries()) {
    await tool(page, `Shapes: ${shapes[Math.max(0, i - 1)]}`).click()
    await tool(page, lines[i]).click()
    await tool(page, name).click()
    await drag(page, [300 + i * 300, 700], [500 + i * 300, 850])
  }
  await tool(page, 'Geometry box').click()
  await tool(page, 'Pencil').click()
  await drag(page, [300, 950], [900, 960])
  await page.screenshot({ path: 'test-results/lines.png' })
  const dashed = '.ink-layer path[stroke-dasharray]'
  await expect(show(page).locator(dashed)).toHaveCount(2) // an arrow draws its own dashes
  await tool(page, 'Shapes: Ellipse').click()
  await tool(page, 'Shapes: Ellipse').click()
  await tool(page, 'Laser pointer').click()
  await tool(page, 'Pen').click()
  await page.keyboard.press('Escape')
  await open(page, await saved(page))
  await expect(main(page).locator(dashed)).toHaveCount(2)
  await expect(main(page).locator('.ink-layer path')).toHaveCount(6)
  await page.getByRole('button', { name: 'Present', exact: true }).click()
  await tool(page, 'Shapes: Ellipse').click() // also the next day, and never the laser
  await drag(page, [300, 500], [500, 600])
  await expect(paths(page)).toHaveCount(7)
  await expect(show(page).locator(dashed)).toHaveCount(3)
})

test('the geometry box guides the pen and draws circles', async ({ page }) => {
  await present(page)
  const add = async (name: string) => {
    await tool(page, 'Geometry box').click()
    await tool(page, name).click()
  }
  const last = async () => (await saveInk()).at(-1)
  const saveInk = () => page.evaluate(() => [...document.querySelectorAll('.present .ink-layer path')].map((p) => {
    const b = (p as SVGPathElement).getBBox()
    return { x: b.x, y: b.y, w: b.width, h: b.height, long: (p as SVGPathElement).getTotalLength() }
  }))
  const pull = async (name: string, to: [number, number]) => {
    const b = (await page.getByRole('button', { name, exact: true }).boundingBox())!
    await drag(page, [b.x + b.width / 2, b.y + b.height / 2], to)
  }
  await tool(page, 'Pen').click()
  await add('Ruler')
  // Drawn unevenly just above the ruler, the line comes out straight.
  await drag(page, [420, 500], [1020, 530])
  const line = (await last())!
  expect(line.h).toBeLessThan(0.5)
  expect(line.y).toBeCloseTo(516, 0)
  expect(line.w).toBeCloseTo(600, 0) // 10 cm
  // Turned to 30 degrees upwards, it sticks to the step. The next line follows.
  const turnAt = (await page.getByRole('button', { name: 'Turn ruler' }).boundingBox())!
  const [tx, ty] = [turnAt.x + turnAt.width / 2 - 420, turnAt.y + turnAt.height / 2 - 520]
  const a = -Math.PI / 6
  await pull('Turn ruler', [420 + tx * Math.cos(a) - ty * Math.sin(a), 520 + tx * Math.sin(a) + ty * Math.cos(a)])
  await expect(page.locator('[data-geo=ruler] .geo-label')).toHaveText('30°')
  await drag(page, [500, 460], [840, 255])
  const steep = (await last())!
  expect(steep.h / steep.w).toBeCloseTo(Math.tan(Math.PI / 6), 2)
  await page.screenshot({ path: 'test-results/geo-ruler.png' })
  await page.getByRole('button', { name: 'Close ruler' }).click()

  await add('Protractor')
  await drag(page, [900 + 400, 750], [900, 350]) // along the arc, 0 to 90 degrees
  const bow = (await last())!
  // It started a little above 0 degrees.
  expect(Math.abs(bow.w - 394)).toBeLessThan(6)
  expect(bow.h).toBeGreaterThan(380)
  expect(bow.h).toBeLessThan(396)
  await page.screenshot({ path: 'test-results/geo-protractor.png' })
  await page.getByRole('button', { name: 'Close protractor' }).click()

  await add('Compass')
  const grip = (await page.getByRole('button', { name: 'Draw with compass' }).boundingBox())!
  const [gx, gy] = [grip.x + grip.width / 2 - 800, grip.y + grip.height / 2 - 620]
  await page.mouse.move(800 + gx, 620 + gy)
  await page.mouse.down()
  for (let d = 10; d <= 370; d += 10) {
    const r = (d * Math.PI) / 180
    await page.mouse.move(800 + gx * Math.cos(r) - gy * Math.sin(r), 620 + gx * Math.sin(r) + gy * Math.cos(r))
  }
  await page.screenshot({ path: 'test-results/geo-compass.png' })
  await page.mouse.up()
  const circle = (await last())!
  expect(circle.w).toBeCloseTo(480, 0)
  expect(circle.h).toBeCloseTo(480, 0)
  expect(circle.long).toBeCloseTo(2 * Math.PI * 240, -1)
  await expect(paths(page)).toHaveCount(4)
  await page.getByRole('button', { name: 'Close compass' }).click()

  await add('Set square 45°')
  await add('Set square 30° and 60°')
  // The middle of a tool moves it, also while the pen is on.
  await drag(page, [900, 760], [1200, 700])
  await expect(paths(page)).toHaveCount(4)
  await page.screenshot({ path: 'test-results/geo-squares.png' })
  await tool(page, 'Undo').click()
  await expect(paths(page)).toHaveCount(3)
})

test('every tool stays on a small screen', async ({ page }) => {
  await present(page)
  for (const [width, height] of [[1280, 630], [1280, 720], [1366, 768], [1280, 790]]) {
    await page.setViewportSize({ width, height })
    for (const b of await page.locator('.present-tools > button').all()) expect((await b.boundingBox())!.y).toBeGreaterThanOrEqual(0)
    await tool(page, 'Eraser').click()
    const box = (await page.locator('.popup').boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual((await tool(page, 'Pen').boundingBox())!.x)
    await tool(page, 'Eraser').click()
    // The tallest menu.
    await tool(page, 'Shapes: Line').click()
    await tool(page, 'Shapes: Line').click()
    await tool(page, 'Change these presets').click()
    expect((await page.locator('.popup').boundingBox())!.y).toBeGreaterThanOrEqual(0)
    expect((await page.getByRole('navigation').boundingBox())!.x).toBeGreaterThanOrEqual(0)
    if (width === 1366) await page.screenshot({ path: 'test-results/small.png' })
    await tool(page, 'Pointer').click()
  }
})

test('the logo is in the corner of the app, but not over what a slide has there', async ({ page }) => {
  await page.goto('/')
  const right = async (where: string) => {
    const b = (await page.locator(`${where} .logo`).boundingBox())!
    expect(b.y).toBeLessThan(40)
    expect(page.viewportSize()!.width - b.x - b.width).toBeLessThan(40)
  }
  await right('.home')
  await page.screenshot({ path: 'test-results/logo-home.png' })
  await present(page)
  await right('.deck-screen > header')
  await right('.present')
  await expect(page.locator('.present > .logo')).toBeVisible()
  await page.screenshot({ path: 'test-results/logo-show.png' })
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.present > .logo')).toBeHidden()
  await page.keyboard.press('Escape')
  await page.screenshot({ path: 'test-results/logo-editor.png' })
})

test('moving and turning a geometry tool does not draw it again', async ({ page }) => {
  await present(page)
  await tool(page, 'Geometry box').click()
  await tool(page, 'Protractor').click()
  await page.evaluate(() => {
    const changes: string[] = (window as any).changes = []
    new MutationObserver((all) => all.forEach((m) => changes.push(m.attributeName ?? m.type)))
      .observe(document.querySelector('.present')!, { attributes: true, childList: true, subtree: true })
  })
  await page.mouse.move(900, 700)
  await page.mouse.down()
  await page.mouse.move(1000, 640, { steps: 12 })
  await page.waitForTimeout(100)
  // Only the place on the screen changes until it is let go.
  const changes: string[] = await page.evaluate(() => (window as any).changes)
  expect(new Set(changes)).toEqual(new Set(['style']))
  expect(changes.length).toBeLessThan(50)
  await page.mouse.up()
  // The pen follows the edge at its new place: the flat side is now at 760 - 60.
  await tool(page, 'Pen').click()
  await drag(page, [800, 712], [1200, 706])
  const line = (await paths(page).first().boundingBox())!
  expect(line.y + line.height / 2).toBeCloseTo(704, 0)
  expect(line.height).toBeLessThan(10)
})

const middle = async (page: Page, name: string): Promise<[number, number]> => {
  const box = (await tool(page, name).boundingBox())!
  return [box.x + box.width / 2, box.y + box.height / 2]
}
/** Touches at these moments, in ms from the first; timed in the browser's own events. */
const taps = async (page: Page, [x, y]: [number, number], ...gaps: number[]) => {
  const { send } = await hand(page)
  for (const gap of [0, ...gaps]) {
    if (gap) await page.waitForTimeout(gap)
    await send('touchStart', [{ id: 0, x: x + (gap ? 3 : 0), y }])
    await send('touchEnd', [])
  }
}

test('a touch that the board reports twice counts once', async ({ page }) => {
  await present(page)
  const settings = page.locator('.popup')
  const pen = await middle(page, 'Pen')
  // As two touches: the second would open the settings of the pen.
  await taps(page, pen, 20)
  await expect(tool(page, 'Pen')).toHaveAttribute('aria-pressed', 'true')
  await page.waitForTimeout(400)
  await expect(settings).toHaveCount(0)
  // A second touch that was meant does open them.
  await taps(page, pen)
  await expect(settings).toBeVisible()
  await page.waitForTimeout(400)
  // As a touch and a mouse: the second would close them again.
  await taps(page, pen)
  await expect(settings).toHaveCount(0)
  await page.waitForTimeout(300)
  await taps(page, pen)
  await page.mouse.click(...pen)
  await page.waitForTimeout(100)
  await expect(settings).toBeVisible()
  // Much later the mouse is a mouse again.
  await page.waitForTimeout(700)
  await page.mouse.click(...pen)
  await expect(settings).toHaveCount(0)
})

test('quick dots are written, but not twice when the board is also a mouse', async ({ page }) => {
  await present(page)
  await tool(page, 'Pen').click()
  await taps(page, [900, 500], 20)
  await expect(paths(page)).toHaveCount(2)
  await page.mouse.click(903, 500)
  await page.waitForTimeout(100)
  await expect(paths(page)).toHaveCount(2)
})

test('in the editor a trembling touch selects, and a double touch opens the text', async ({ page }) => {
  await open(page, page1)
  const box = (await main(page).locator('#a').boundingBox())!
  const at: [number, number] = [box.x + 40, box.y + box.height / 2]
  const typing = main(page).locator('[contenteditable]')
  await taps(page, at, 1)
  await page.waitForTimeout(600)
  await expect(typing).toHaveCount(0)
  await taps(page, at, 160)
  await expect(typing).toHaveCount(1)
})

test('presets can be changed, are kept, and the first three are at the bottom', async ({ page }) => {
  await present(page)
  const quick = page.getByRole('group', { name: 'Quick colours' })
  await expect(quick).toHaveCount(0)
  await tool(page, 'Pen').click()
  await expect(quick.getByRole('button')).toHaveCount(3)
  await quick.getByRole('button', { name: 'Write in Green' }).click()
  await drag(page, [300, 400], [900, 420])
  await expect(paths(page).last()).toHaveAttribute('fill', '#2bb673')
  await tool(page, 'Pen').click()
  await tool(page, 'Change these presets').click()
  await tool(page, 'Colour 1: Red').click()
  await tool(page, 'Purple').click()
  await expect(quick.getByRole('button', { name: 'Write in Purple' })).toHaveAttribute('aria-pressed', 'true')
  await tool(page, 'Width 5: 28').click()
  await page.getByRole('slider', { name: 'Line width' }).fill('50')
  await page.screenshot({ path: 'test-results/presets.png' })
  await page.keyboard.press('Escape') // the menu
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Present', exact: true }).click()
  await tool(page, 'Pen').click()
  await quick.getByRole('button', { name: 'Write in Purple' }).click()
  await tool(page, 'Pen').click()
  await expect(tool(page, 'Width 5: 50')).toBeVisible()
})

test('writing can be selected, moved, resized, turned, given a colour and deleted', async ({ page }) => {
  await present(page)
  await tool(page, 'Pen').click()
  await drag(page, [400, 500], [600, 500])
  await tool(page, 'Shapes: Line').click()
  await tool(page, 'Shapes: Line').click()
  await tool(page, 'Rectangle').click()
  await drag(page, [700, 450], [900, 550])
  await drag(page, [1300, 450], [1500, 550])
  await tool(page, 'Select writing').click()
  const chosen = page.locator('.picked .ink-layer path')
  const box = async (l = chosen.last()) => (await l.boundingBox())!
  const grip = async (name: string): Promise<[number, number]> => {
    const b = (await page.getByRole('button', { name, exact: true }).boundingBox())!
    return [b.x + b.width / 2, b.y + b.height / 2]
  }
  // Around the first two; the third stays out.
  await page.mouse.move(350, 400)
  await page.mouse.down()
  for (const [x, y] of [[1000, 400], [1000, 620], [350, 620], [350, 410]]) await page.mouse.move(x, y, { steps: 6 })
  await page.mouse.up()
  await expect(chosen).toHaveCount(2)
  await expect(paths(page)).toHaveCount(3) // none is drawn twice
  const before = await box()
  await drag(page, [650, 520], [750, 620])
  const moved = await box()
  expect(moved.x - before.x).toBeCloseTo(100, 0)
  expect(moved.y - before.y).toBeCloseTo(100, 0)
  // Twice as large, from the corner across.
  const [a, c] = [await grip('Resize from corner 1'), await grip('Resize from corner 3')]
  await drag(page, c, [c[0] * 2 - a[0], c[1] * 2 - a[1]])
  const large = await box()
  expect(large.width / moved.width).toBeCloseTo(2, 1)
  await expect(chosen.last()).toHaveAttribute('stroke-width', '16')
  await tool(page, 'Undo').click()
  await expect(chosen).toHaveCount(0)
  await expect(paths(page)).toHaveCount(3)
  // A tap picks one. Turned by a quarter, a rectangle stands upright.
  await page.mouse.click(800, 650)
  await expect(chosen).toHaveCount(1)
  const [mid, turn] = [await box(), await grip('Turn')]
  const at = [mid.x + mid.width / 2, mid.y + mid.height / 2]
  await drag(page, turn, [at[0] + (at[1] - turn[1]), at[1]])
  const up = await box()
  expect(up.height).toBeCloseTo(mid.width, 0)
  expect(up.width).toBeCloseTo(mid.height, 0)
  // Half a turn gives the same frame, and must not be shown turned twice.
  const t2 = await grip('Turn')
  await page.mouse.move(...t2)
  await page.mouse.down()
  await page.mouse.move(at[0] + 200, at[1], { steps: 5 })
  await page.mouse.move(at[0], at[1] + 200, { steps: 5 })
  await page.mouse.up()
  expect(await page.locator('.picked').evaluate((e) => (e as HTMLElement).style.transform)).not.toContain('rotate')
  await page.getByRole('button', { name: 'Make it Blue' }).click()
  await expect(chosen).toHaveAttribute('stroke', '#3a86ff')
  await page.screenshot({ path: 'test-results/selection.png' })
  await page.getByRole('button', { name: 'Delete selected writing' }).click()
  await expect(paths(page)).toHaveCount(2)
  await tool(page, 'Undo').click()
  await tool(page, 'Undo').click()
  await tool(page, 'Redo').click()
  await expect(paths(page)).toHaveCount(3)
  await expect(show(page).locator('.ink-layer path[stroke="#3a86ff"]')).toHaveCount(1)
})

test('three fingers change the slide without writing, and a palm does not', async ({ page }) => {
  await present(page)
  const { send } = await hand(page)
  const number = page.getByRole('button', { name: 'All slides' })
  const swipe = async (by: number, count = 3, size = 20) => {
    const f = (d: number) => Array.from({ length: count }, (_, id) => ({ id, x: 900 + id * 70 + d, y: 500 + (id % 2) * 40, size }))
    for (let i = 1; i <= count; i++) await send('touchStart', f(0).slice(0, i))
    for (let i = 1; i <= 8; i++) await send('touchMove', f((by * i) / 8))
    await send('touchEnd', [])
    await page.waitForTimeout(300)
  }
  await swipe(-300)
  await expect(number).toHaveText('2')
  await swipe(300)
  await expect(number).toHaveText('1')
  await tool(page, 'Pen').click()
  await swipe(-300)
  await expect(number).toHaveText('2')
  await expect(paths(page)).toHaveCount(0)
  await swipe(300)
  await swipe(-40) // too short
  await swipe(-300, 2)
  await swipe(-300, 4)
  await swipe(-300, 3, 100)
  await expect(number).toHaveText('1')
  // The pen writes again afterwards.
  const had = await paths(page).count()
  await send('touchStart', [{ id: 0, x: 300, y: 300 }])
  await send('touchMove', [{ id: 0, x: 500, y: 320 }])
  await send('touchEnd', [])
  await expect(paths(page)).toHaveCount(had + 1)
})

test('a slide can be deleted from all slides, and brought back', async ({ page }) => {
  await present(page)
  await page.keyboard.press('ArrowRight')
  const number = page.getByRole('button', { name: 'All slides' })
  await number.click()
  const all = page.getByRole('dialog')
  await all.getByRole('button', { name: 'Delete slide 1' }).click()
  await expect(all.locator('.thumbs li')).toHaveCount(1)
  await expect(all.getByRole('button', { name: /^Delete/ })).toHaveCount(0) // the last one stays
  await expect(show(page).locator('#b')).toBeAttached()
  await page.screenshot({ path: 'test-results/deleted.png' })
  await all.getByRole('button', { name: 'Bring it back' }).click()
  await expect(all.locator('.thumbs li')).toHaveCount(2)
  await all.getByRole('button', { name: 'Close' }).click()
  await expect(number).toHaveText('1')
})
