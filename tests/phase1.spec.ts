import { expect, type Page, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

const spec = readFileSync('SLIDE_SPEC.md', 'utf8')
const example = spec.match(/```html\n([\s\S]*?)```/)![1]
const bangla = readFileSync('samples/bangla-pressure.html', 'utf8')

const paste = async (page: Page, html: string) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Paste HTML' }).click()
  await page.getByLabel('Deck HTML').fill(html)
  await page.getByRole('button', { name: 'Open deck' }).click()
}
const deck = (body: string, css = '') =>
  `<!DOCTYPE html><html><head><title>T</title><style>.deck .block{position:absolute;font-family:"Inter","Noto Sans Bengali",sans-serif;font-size:40px;line-height:1.6}${css}</style></head><body><main class="deck">${body}</main></body></html>`
const text = (id: string, style: string, words = 'Words', more = '') =>
  `<p class="block" id="${id}" data-type="text" style="${style}" ${more}>${words}</p>`
const main = (page: Page) => page.locator('.deck-screen > main')
const report = (page: Page) => page.getByLabel('Deck check')

for (const [width, height] of [[1366, 768], [3840, 2160]]) {
  test(`the spec example presents correctly at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await paste(page, example)
    await expect(main(page).locator('#s1-title')).toBeVisible()
    await page.waitForTimeout(500)
    await expect(report(page)).toHaveCount(0)
    await page.getByRole('button', { name: 'Present', exact: true }).click()
    const show = page.locator('.present > .slide-view')
    const scale = Math.min(width / 1920, height / 1080)
    // Full screen may change the window, so measure against the real one.
    const box = (await show.locator('#s1-title').boundingBox())!
    const slide = (await show.locator('#s1').boundingBox())!
    expect(slide.width).toBeCloseTo(1920 * scale, 0)
    expect(box.x - slide.x).toBeCloseTo(120 * scale, 0)
    expect(box.y - slide.y).toBeCloseTo(110 * scale, 0)
    await expect(show.locator('#s1-eq')).toBeHidden()
    await page.keyboard.press('ArrowRight')
    await expect(show.locator('#s1-eq .katex').first()).toBeVisible()
    await page.screenshot({ path: `test-results/example-${width}.png` })
    await page.keyboard.press('ArrowRight')
    await expect(show.locator('#s2-calc')).toContainText('Calculator')
    await page.keyboard.press('ArrowLeft')
    await expect(show.locator('#s1-eq')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.present')).toHaveCount(0)
  })
}

test('scripts and event code are removed and styling survives', async ({ page }) => {
  let ran = false
  await page.exposeFunction('ran', () => (ran = true))
  await paste(page, deck(
    `<section class="slide" id="s1"><script>ran()</script>${text('a', 'left:100px;top:100px;width:600px', 'Hi', 'onclick="ran()"')}<img src="x" onerror="ran()" class="block" id="i" data-type="image" style="left:100px;top:400px;width:100px"></section>`,
    '/* <main> in a comment */ .deck .block{color:rgb(1,2,3)}',
  ))
  const p = main(page).locator('#a')
  await expect(p).toHaveCSS('color', 'rgb(1, 2, 3)')
  await p.click()
  expect(await p.getAttribute('onclick')).toBeNull()
  await expect(report(page)).toContainText('Removed 1 script')
  await expect(report(page)).toContainText('Removed click or other event code from 2 elements')
  expect(ran).toBe(false)
})

test('deck and app styles cannot affect each other', async ({ page }) => {
  await paste(page, example)
  const button = page.getByRole('button', { name: 'Present', exact: true })
  const before = await button.evaluate((b) => getComputedStyle(b).cssText + getComputedStyle(b).font)
  await page.getByRole('button', { name: 'Close deck' }).click()
  await paste(page, deck(
    `<section class="slide" id="s1">${text('a', 'left:100px;top:100px;width:600px')}<h1 class="block" id="h" data-type="text" style="left:100px;top:300px;width:900px;font-size:80px">Title</h1></section>`,
    'button,header,*{color:red!important;font-size:99px} :root{--c:rgb(9,8,7)} html body .slide{background:var(--c)}',
  ))
  await expect(main(page).locator('#s1')).toHaveCSS('background-color', 'rgb(9, 8, 7)')
  expect(await button.evaluate((b) => getComputedStyle(b).cssText + getComputedStyle(b).font)).toBe(before)
  // The app's own h1 rules must not reach the slide.
  await expect(main(page).locator('#h')).toHaveCSS('letter-spacing', 'normal')
  await expect(main(page).locator('#h')).toHaveCSS('white-space', 'normal')
})

test('layout faults are listed and copied as a fix request', async ({ page }) => {
  await paste(page, deck(`<section class="slide" id="s1">
    ${text('over1', 'left:100px;top:100px;width:600px')}${text('over2', 'left:100px;top:110px;width:600px')}
    ${text('off', 'left:1700px;top:500px;width:600px', 'These words run off the side of the slide')}
    ${text('tiny', 'left:100px;top:700px;width:600px;font-size:14px')}
    ${text('tall', 'left:900px;top:100px;width:200px;height:60px', 'far too many words for this block')}
    <div class="block" id="eq" data-type="math" data-math="\\frac{1" style="left:900px;top:700px;width:300px"></div>
    <div class="block" id="add" data-type="addon" data-addon="clock" style="left:900px;top:800px;width:300px;height:100px"></div>
    <div class="block" id="loose" data-type="shape">x</div>
  </section>`))
  for (const words of ['"over1" and "over2" overlap', '"off" runs off the slide', '"tiny" is 14 px', '"tall" is taller', 'not valid LaTeX', 'add-on "clock"', '"loose" needs left, top, width']) {
    await expect(report(page)).toContainText(words)
  }
  await page.getByRole('button', { name: 'Copy fix request' }).click()
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toContain('Slide 1: ')
  expect(copied).toContain('keep every slide and block id the same')
})

test('an equation that does not fit is reported, and one that fits is not', async ({ page }) => {
  const eq = (id: string, top: number, size: number) =>
    `<div class="block" id="${id}" data-type="math" style="left:100px;top:${top}px;width:1720px;height:150px;font-size:${size}px" data-math="\\sum \\vec F = 0 \\;\\Rightarrow\\; \\vec a = 0 \\;\\Rightarrow\\; \\vec v = \\text{constant}"></div>`
  await paste(page, deck(`<section class="slide" id="s1">${eq('fits', 100, 60)}${eq('wide', 400, 92)}${eq('off', 700, 120)}</section>`))
  await expect(report(page)).toContainText('The equation "wide" is wider than its block')
  await expect(report(page)).toContainText('"off" runs off the slide')
  await expect(report(page)).not.toContainText('"fits"')
})

test('lecture fonts are the ones used, also in an exported file', async ({ page, context }) => {
  const stack = (f: string) => `"Times New Roman","${f}","Noto Sans Bengali",serif`
  await paste(page, deck(
    `<section class="slide" id="s1">${text('h', 'left:100px;top:100px;width:1500px;font-weight:700;font-size:80px', 'নিউটনের দ্বিতীয় সূত্র')}${text('b', 'left:100px;top:400px;width:1500px', 'ভরবেগের পরিবর্তনের হার প্রযুক্ত বলের সমানুপাতিক। ক্ষুদ্র')}</section>`,
    `.deck #h{font-family:${stack('Hind Siliguri')}} .deck #b{font-family:${stack('Kalpurush')}}`,
  ))
  await expect(main(page).locator('#h')).toBeVisible()
  await page.waitForFunction(() => [...document.fonts].every((f) => f.status === 'loaded'))
  await expect(report(page)).toHaveCount(0)
  const cdp = await context.newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  for (const [id, family] of [['h', 'Hind Siliguri'], ['b', 'Kalpurush']]) {
    await (await main(page).locator(`#${id}`).elementHandle())!.evaluate((el) => ((window as any).target = el))
    const { result } = await cdp.send('Runtime.evaluate', { expression: 'window.target' })
    await cdp.send('DOM.getDocument')
    const { nodeId } = await cdp.send('DOM.requestNode', { objectId: result.objectId! })
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
    // The spaces come from Times New Roman or what stands in for it.
    expect(fonts.filter((f) => f.isCustomFont).map((f) => f.familyName)).toEqual([expect.stringContaining(family)])
  }
  await page.screenshot({ path: 'test-results/lecture-fonts.png' })
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Export a copy to share' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const html = readFileSync(await (await download).path(), 'utf8')
  expect(html).toMatch(/font-family:\s*["']?Kalpurush/)
  expect(html).toMatch(/font-family:\s*["']?Hind Siliguri/)
})

test('the Bangla sample is clean and uses the bundled fonts with the internet off', async ({ page, context }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/')
  await page.waitForFunction(() => [...document.fonts].every((f) => f.status === 'loaded'))
  await context.setOffline(true)
  await page.getByRole('button', { name: 'বাংলা' }).click()
  await expect(main(page).locator('#s1-title')).toBeVisible()
  await page.waitForTimeout(500)
  await expect(report(page)).toHaveCount(0)
  const cdp = await context.newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const handle = await main(page).locator('#s1-title').elementHandle()
  await handle!.evaluate((el) => ((window as any).target = el))
  const { result } = await cdp.send('Runtime.evaluate', { expression: 'window.target' })
  await cdp.send('DOM.getDocument')
  const { nodeId } = await cdp.send('DOM.requestNode', { objectId: result.objectId! })
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
  expect(fonts.map((f) => f.familyName)).toEqual(['Noto Sans Bengali'])
  await page.getByRole('button', { name: 'Present', exact: true }).click()
  await page.keyboard.press('ArrowRight')
  await page.screenshot({ path: 'test-results/bangla-1.png' })
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.screenshot({ path: 'test-results/bangla-2.png' })
  await page.keyboard.press('End')
  await page.screenshot({ path: 'test-results/bangla-3.png' })
})

test('Bijoy text is reported', async ({ page }) => {
  await paste(page, deck(`<section class="slide" id="s1">${text('a', 'left:100px;top:100px;width:600px;font-family:SutonnyMJ', 'Avwg evsjvq')}</section>`))
  await expect(report(page)).toContainText('Bijoy')
})

test('an AI reply with a code fence and chatter opens', async ({ page }) => {
  await paste(page, `Here is your deck!\n\n\`\`\`html\n${example}\`\`\`\nLet me know if you want changes.`)
  await expect(page.getByRole('heading', { name: 'Ideal gases' })).toBeVisible()
})

test('a file can be picked or dropped, and a page without slides is explained', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles({ name: 'deck.html', mimeType: 'text/html', buffer: Buffer.from(bangla) })
  await expect(page.getByRole('heading', { name: 'তাপমাত্রা ও গ্যাসের চাপ' })).toBeVisible()
  await page.getByRole('button', { name: 'Close deck' }).click()
  await page.evaluate((html) => {
    const data = new DataTransfer()
    data.items.add(new File([html], 'x.html', { type: 'text/html' }))
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
  }, example)
  await expect(page.getByRole('heading', { name: 'Ideal gases' })).toBeVisible()
  await paste(page, '<p>hello</p>')
  await expect(page.getByRole('alert')).toContainText('No slides were found')
})

test('on-screen buttons, thumbnails and copied instructions work', async ({ page }) => {
  await page.goto('/')
  await page.screenshot({ path: 'test-results/home.png' })
  await page.getByRole('button', { name: 'Copy AI instructions' }).click()
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(spec.trim())
  await page.getByRole('button', { name: 'বাংলা' }).click()
  await page.getByRole('button', { name: 'Slide 2' }).click()
  await expect(main(page).locator('#s2-title')).toBeVisible()
  await page.screenshot({ path: 'test-results/deck.png' })
  await page.getByRole('button', { name: 'Present', exact: true }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.keyboard.press(' ') // the tapped button must not swallow the space bar
  await page.keyboard.press(' ')
  await expect(page.getByRole('button', { name: 'All slides' })).toHaveText('3')
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled()
  await page.getByRole('button', { name: 'All slides' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Slide 1', exact: true }).click()
  await expect(page.locator('.present #s1-title').first()).toBeVisible()
  await page.getByRole('button', { name: 'Stop presenting' }).click()
  await expect(page.locator('.present')).toHaveCount(0)
})

test('the pen test page records what touched it', async ({ page }) => {
  await page.goto('/pen-test.html')
  await page.mouse.move(300, 400)
  await page.mouse.down()
  await page.mouse.move(500, 450, { steps: 5 })
  await page.mouse.up()
  await page.getByRole('button', { name: 'Copy results' }).click()
  await expect(page.getByLabel('Results')).toHaveValue(/pen: reported as mouse; strokes 1;/)
  await page.screenshot({ path: 'test-results/pen.png' })
})
