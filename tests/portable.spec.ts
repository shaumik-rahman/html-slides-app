import { expect, test } from '@playwright/test'
import { deck, example, main, open, plain, saved, slide, text } from './helpers'

const three = deck(
  slide('a', text('a1', 'left:100px;top:100px;width:900px', 'প্রথম') + text('a2', 'left:100px;top:400px;width:900px', 'Second', 'data-step="1"')) +
  slide('b', text('b1', 'left:100px;top:100px;width:900px', 'Slide b') + '<aside class="notes">For the teacher</aside>') +
  slide('c', text('c1', 'left:100px;top:100px;width:900px', 'Slide c')),
)
const at = 'http://deck.test/deck.html'

test('a saved deck opens by itself, offline, and again in the app', async ({ page, context }) => {
  await open(page, example)
  const html = await saved(page)
  expect(html).toContain('Ask what happens') // the notes stay in the teacher's own file

  const other = await context.newPage()
  const errors: string[] = []
  other.on('pageerror', (e) => errors.push(e.message))
  await context.route(at, (r) => r.fulfill({ contentType: 'text/html', body: html }))
  await context.setOffline(true)
  await other.goto(at)
  await expect(other.locator('#s1-title')).toBeVisible()
  await expect(other.locator('#s1-eq')).toBeHidden()
  await expect(other.locator('.notes').first()).toBeHidden()
  await other.keyboard.press('ArrowRight')
  await expect(other.locator('#s1-eq .katex').first()).toBeVisible()
  await other.getByRole('button', { name: 'Next' }).click()
  await expect(other.frameLocator('[data-for="s2-calc"] iframe').getByRole('button').first()).toBeVisible()
  await expect(other.frameLocator('[data-for="s2-sim"] iframe').locator('canvas').first()).toBeVisible()
  await expect(other.getByRole('button', { name: 'Next' })).toBeDisabled()
  expect(errors).toEqual([])
  await context.setOffline(false)

  await open(page, html)
  await expect(main(page).locator('#s1-title')).toBeVisible()
  await expect(page.locator('.report')).toHaveCount(0)
  expect(plain(await saved(page))).toBe(plain(html))
})

test('a saved deck works in a frame of another site, by touch', async ({ page, browser }) => {
  await open(page, three)
  const html = await saved(page)
  const phone = await browser.newContext({ viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true })
  await phone.route(at, (r) => r.fulfill({ contentType: 'text/html', body: html }))
  await phone.route('http://lms.test/', (r) => r.fulfill({
    contentType: 'text/html',
    body: `<meta name="viewport" content="width=device-width"><body style="margin:0"><iframe src="${at}" sandbox="allow-scripts" style="width:100%;height:264px;border:0"></iframe>`,
  }))
  const lms = await phone.newPage()
  await lms.goto('http://lms.test/')
  const frame = lms.frameLocator('iframe')
  await expect(frame.locator('#a1')).toBeVisible()
  await expect(frame.locator('#a2')).toBeHidden()
  const box = (await frame.locator('.slide-space').boundingBox())!
  expect(box.width).toBeCloseTo(390, 0)
  const cdp = await phone.newCDPSession(lms)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: 100 }] })
  // At the speed of a hand: Chrome ignores a tap right after a finger that jumps.
  const swipe = async (from: number, to: number) => {
    await touch('touchStart', from)
    for (let i = 1; i <= 10; i++) {
      await lms.waitForTimeout(16)
      await touch('touchMove', from + ((to - from) * i) / 10)
    }
    await lms.waitForTimeout(30)
    await touch('touchEnd')
    await lms.waitForTimeout(200)
  }
  await swipe(300, 100)
  await expect(frame.locator('#a2')).toBeVisible()
  await swipe(300, 100)
  await expect(frame.locator('#b1')).toBeVisible()
  await swipe(100, 300)
  await expect(frame.locator('#a2')).toBeVisible()
  await frame.getByRole('button', { name: 'Next' }).tap()
  await expect(frame.locator('#b1')).toBeVisible()
  await lms.screenshot({ path: 'test-results/embedded.png' })
  // On its own, the wide slides must not make the phone zoom out.
  await lms.goto(at)
  await expect(lms.locator('#a1')).toBeVisible()
  expect((await lms.locator('.slide-space').boundingBox())!.width).toBeCloseTo(390, 0)
  await phone.close()
})

test('without scripts the slides stand one below the other', async ({ page, browser }) => {
  await open(page, three)
  const html = await saved(page)
  const bare = await browser.newContext({ javaScriptEnabled: false })
  const other = await bare.newPage()
  await other.setContent(html)
  await expect(other.locator('#a1')).toBeVisible()
  expect((await other.locator('#c').boundingBox())!.y).toBeGreaterThan(2100)
  await bare.close()
})
