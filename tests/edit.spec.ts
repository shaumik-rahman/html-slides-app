import { expect, test } from '@playwright/test'
import { deck, drag, main, menu, middle, open, plain, saved, slide, text } from './helpers'

const two = deck(
  slide('s1', text('a', 'left:200px;top:200px;width:500px', 'First words') + text('b', 'left:900px;top:600px;width:500px', 'Second words') + '<aside class="notes">Say hello</aside>') +
  slide('s2', text('c', 'left:200px;top:200px;width:500px', 'Other slide')),
)

for (const [width, height] of [[1000, 700], [1440, 900], [2560, 1440]]) {
  test(`a dragged block stays under the pointer at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await open(page, two)
    const from = await middle(page, 'a')
    const grip: [number, number] = [from[0] - 20, from[1] + 5]
    await page.keyboard.down('Control') // no snapping
    await page.mouse.move(...grip)
    await page.mouse.down()
    await page.mouse.move(grip[0] + 57, grip[1] + 33, { steps: 5 })
    const during = await middle(page, 'a')
    expect(during[0] - from[0]).toBeCloseTo(57, 0)
    expect(during[1] - from[1]).toBeCloseTo(33, 0)
    await page.mouse.up()
    await page.keyboard.up('Control')
    const after = await middle(page, 'a')
    expect(after[0]).toBeCloseTo(during[0], 0)
    expect(after[1]).toBeCloseTo(during[1], 0)
  })
}

test('save and reload give the same slides', async ({ page }) => {
  await open(page, two)
  await drag(page, await middle(page, 'a'), [700, 500])
  await main(page).locator('#b').dblclick()
  await page.keyboard.press('Control+a')
  await page.keyboard.type('Changed & <kept>')
  const first = await saved(page)
  expect(first).toContain('Changed &amp; &lt;kept&gt;')
  const box = await main(page).locator('#a').boundingBox()
  await open(page, first)
  expect(await main(page).locator('#a').boundingBox()).toEqual(box)
  await page.keyboard.press('PageDown')
  await page.keyboard.press('PageUp')
  await drag(page, await middle(page, 'a'), [720, 520])
  await page.keyboard.press('Control+z')
  expect(await saved(page)).toBe(first)
})

test('twenty mixed edits and twenty undos give the first deck back', async ({ page }) => {
  await open(page, two)
  const panel = page.locator('.side')
  await drag(page, await middle(page, 'a'), [700, 500])                                  // 1
  await page.keyboard.press('ArrowRight')                                                 // 2
  await page.keyboard.press('Control+d')                                                  // 3
  await page.keyboard.press('Delete')                                                     // 4
  await main(page).locator('#b').click()
  await panel.getByLabel('Bold').click()                                                  // 5
  await panel.getByLabel('Size').fill('60')                                               // 6
  await panel.getByLabel('Text: #e5383b').click()                                         // 7
  await panel.getByLabel('Fill: #f2b84b').click()                                         // 8
  await panel.getByRole('button', { name: 'To back' }).click()                            // 9
  await panel.getByLabel('Turn').fill('30')                                               // 10
  await panel.getByLabel('Move to left of slide').click()                                 // 11
  await menu(page, 'Insert', 'Arrow')                                                     // 12
  await menu(page, 'Insert', 'Equation')                                                  // 13
  await panel.getByLabel('LaTeX').fill('F = ma')                                          // 14
  await page.getByRole('button', { name: 'Copy this slide' }).click()                     // 15
  await page.getByRole('button', { name: 'Move slide down' }).click()                     // 16
  await page.getByRole('button', { name: 'Delete this slide' }).click()                   // 17
  await page.getByRole('button', { name: 'Add a slide' }).click()
  await page.getByRole('menuitem', { name: 'Board page: black, grid' }).click()           // 18
  await page.getByLabel('Speaker notes').fill('Remember')                                 // 19
  await main(page).click({ position: { x: 5, y: 5 } })
  await page.getByRole('button', { name: 'Slide 1', exact: true }).click()
  await main(page).locator('#b').dblclick()
  await page.keyboard.type(' more')
  await page.keyboard.press('Escape')                                                     // 20
  const undo = page.getByRole('button', { name: 'Undo' })
  for (let i = 0; i < 20; i++) await undo.click()
  await expect(undo).toBeDisabled()
  await expect(page.locator('.title span')).toBeEmpty()
  for (let i = 0; i < 20; i++) await page.keyboard.press('Control+y')
  await expect(main(page).locator('#b')).toContainText('more')
  for (let i = 0; i < 20; i++) await page.keyboard.press('Control+z')
  await page.locator('.deck-screen').focus().catch(() => {})
  const back = await saved(page)
  await open(page, two)
  expect(plain(back)).toBe(plain(await saved(page)))
})

test('Bangla typed through an input method is stored exactly, and undo keeps letters whole', async ({ page, context }) => {
  await open(page, two)
  const words = 'ক্ষুদ্র পদার্থবিজ্ঞান, শক্তি ও বৃদ্ধি'
  const cdp = await context.newCDPSession(page)
  await main(page).locator('#a').dblclick()
  await page.keyboard.press('Control+a')
  for (const word of words.split(' ')) {
    // An input method shows unfinished letters first, then puts in the finished word.
    for (let i = 1; i < word.length; i++) await cdp.send('Input.imeSetComposition', { text: word.slice(0, i), selectionStart: i, selectionEnd: i })
    await cdp.send('Input.insertText', { text: word })
    await cdp.send('Input.insertText', { text: ' ' })
  }
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Escape')
  await expect(main(page).locator('#a')).toHaveText(words)
  expect(await saved(page)).toContain(`>${words}</p>`)
  await page.keyboard.press('Control+z')
  await expect(main(page).locator('#a')).toHaveText('First words')
  await page.keyboard.press('Control+y')
  await expect(main(page).locator('#a')).toHaveText(words)
})

test('an unfinished Bangla letter is kept when saving in the middle of it', async ({ page, context }) => {
  await open(page, two)
  const cdp = await context.newCDPSession(page)
  await main(page).locator('#a').dblclick()
  await page.keyboard.press('Control+a')
  await cdp.send('Input.imeSetComposition', { text: 'ক্ষু', selectionStart: 4, selectionEnd: 4 })
  expect(await saved(page)).toContain('>ক্ষু</p>')
})

test('words can be made bold, raised and coloured, and paste comes in plain', async ({ page }) => {
  await open(page, two)
  await main(page).locator('#a').dblclick()
  await page.keyboard.press('Control+a')
  await page.keyboard.type('x2 big')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+ArrowRight')
  await page.getByLabel('Superscript').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Control+Shift+ArrowLeft')
  await page.getByLabel('Bold').click()
  await page.getByLabel('Selected words: #e5383b').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.evaluate(async () => {
    await navigator.clipboard.write([new ClipboardItem({
      'text/html': new Blob(['<h1 style="color:red">pasted</h1>'], { type: 'text/html' }), 'text/plain': new Blob(['pasted\nlines'], { type: 'text/plain' }),
    })])
  })
  await page.keyboard.press('Control+v')
  await page.keyboard.press('Escape')
  const html = await main(page).locator('#a').innerHTML()
  expect(html).toContain('x<sup>2</sup>')
  expect(html).toMatch(/<b\b[^>]*>.*big.*<\/b>/)
  expect(html).toContain('rgb(229, 56, 59)')
  expect(html).toMatch(/<br>pasted<br>lines(<\/b>)?$/)
  const again = await saved(page)
  await open(page, again)
  expect(await main(page).locator('#a').innerHTML()).toBe(html)
})

test('blocks can be resized, turned and selected together', async ({ page }) => {
  await open(page, deck(slide('s1',
    '<div class="block" id="box" data-type="shape" style="left:400px;top:300px;width:400px;height:200px;background:#123456"></div>' + text('b', 'left:1100px;top:600px;width:500px'))))
  const el = main(page).locator('#box')
  await el.click()
  const before = (await el.boundingBox())!
  const corner = page.locator('[data-handle="1,1"]')
  const at = async (l: typeof corner): Promise<[number, number]> => { const b = (await l.boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] }
  let from = await at(corner)
  await drag(page, from, [from[0] + 60, from[1] + 40], 'Control')
  let now = (await el.boundingBox())!
  expect(now.x).toBeCloseTo(before.x, 0)
  expect(now.width - before.width).toBeCloseTo(60, 0)
  expect(now.height - before.height).toBeCloseTo(40, 0)
  // Turn it a quarter, then pull the side that is now at the bottom.
  await page.getByLabel('Turn').fill('90')
  now = (await el.boundingBox())!
  from = await at(page.locator('[data-handle="1,0"]'))
  expect(from[1]).toBeCloseTo(now.y + now.height, 0)
  await drag(page, from, [from[0], from[1] + 50], 'Control')
  const longer = (await el.boundingBox())!
  expect(longer.height - now.height).toBeCloseTo(50, 0)
  expect(longer.y).toBeCloseTo(now.y, 0)
  expect(longer.x).toBeCloseTo(now.x, 0)
  // Two at once.
  await main(page).locator('#b').click({ modifiers: ['Shift'] })
  await expect(page.locator('.gizmo .outline:not(.group)')).toHaveCount(2)
  const b = await middle(page, 'b')
  await drag(page, b, [b[0] - 40, b[1] - 30], 'Control')
  expect((await el.boundingBox())!.x).toBeCloseTo(longer.x - 40, 0)
  expect((await middle(page, 'b'))[0]).toBeCloseTo(b[0] - 40, 0)
  await page.getByLabel('Line up top').click()
  expect((await main(page).locator('#b').boundingBox())!.y).toBeCloseTo((await el.boundingBox())!.y, 0)
  // A box drawn around things selects them.
  await page.keyboard.press('Escape')
  const s = (await main(page).locator('#s1').boundingBox())!
  await drag(page, [s.x + 4, s.y + 4], [s.x + s.width - 4, s.y + s.height - 4])
  await expect(page.locator('.gizmo .outline:not(.group)')).toHaveCount(2)
})

test('a moved block sticks to the middle of the slide', async ({ page }) => {
  await open(page, two)
  const s = (await main(page).locator('#s1').boundingBox())!
  const from = await middle(page, 'a')
  await page.mouse.move(...from)
  await page.mouse.down()
  await page.mouse.move(s.x + s.width / 2 + 3, from[1] + 60, { steps: 6 })
  await expect(page.locator('.guide').first()).toBeVisible()
  await page.mouse.up()
  expect((await middle(page, 'a'))[0]).toBeCloseTo(s.x + s.width / 2, 1)
})

test('blocks are copied to another slide, and the drag order of slides works', async ({ page }) => {
  await open(page, two)
  await main(page).locator('#a').click()
  await page.keyboard.press('Control+c')
  await page.getByRole('button', { name: 'Slide 2', exact: true }).click()
  await page.keyboard.press('Control+v')
  await expect(main(page).locator('#s2 .block')).toHaveCount(2)
  await expect(main(page).locator('#s2')).toContainText('First words')
  await page.getByRole('button', { name: 'Slide 2', exact: true }).dragTo(page.getByRole('button', { name: 'Slide 1', exact: true }))
  await expect(page.locator('.thumbs li').first().locator('#s2')).toHaveCount(1)
})

test('a large photo is made smaller and stored in the deck', async ({ page }) => {
  await open(page, two)
  const photo = await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 4000; c.height = 3000
    const g = c.getContext('2d')!
    for (let i = 0; i < 4000; i++) { g.fillStyle = `hsl(${i % 360} 80% ${30 + (i % 50)}%)`; g.fillRect(Math.random() * 4000, Math.random() * 3000, 200, 200) }
    return c.toDataURL('image/jpeg', 0.95).split(',')[1]
  })
  const chooser = page.waitForEvent('filechooser')
  await menu(page, 'Insert', 'Picture')
  await (await chooser).setFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo, 'base64') })
  const img = main(page).locator('#s1 img')
  await expect(img).toBeVisible()
  expect(await img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1920)

  // The same photo goes to the AI as a short name and comes back.
  await menu(page, 'AI', 'Copy this slide for AI')
  await expect(page.getByRole('status').first()).toContainText('copied')
  const message = await page.evaluate(() => navigator.clipboard.readText())
  expect(message.length).toBeLessThan(12000)
  const sent = message.slice(message.lastIndexOf('```html\n') + 8, message.lastIndexOf('```'))
  const src = await img.getAttribute('src')
  await menu(page, 'AI', 'Replace this slide from AI')
  await page.getByLabel('Deck HTML').fill('Sure!\n```html\n' + sent.replace('First words', 'New words') + '```')
  await page.getByRole('button', { name: 'Replace slide' }).click()
  await expect(main(page).locator('#a')).toHaveText('New words')
  expect(await img.getAttribute('src')).toBe(src)
  await page.keyboard.press('Control+z')
  await expect(main(page).locator('#a')).toHaveText('First words')
})

test('updating the deck from AI shows the differences and keeps writing', async ({ page }) => {
  const ink = '{"version":1,"ink":{"s1":[{"tool":"pen","color":"#ff0000","size":8,"points":[[100,100,0.5],[300,300,0.5]]}],"s2":[{"tool":"line","color":"#ff0000","size":8,"points":[[100,100,0.5],[300,300,0.5]]}]},"addons":{},"files":{}}'
  await open(page, two.replace('</main>', `<section class="slide" id="bp" data-board="true" style="background:#000"></section></main><script type="application/json" id="deck-data">${ink}</script>`))
  await menu(page, 'AI', 'Update whole deck from AI')
  await page.getByLabel('Deck HTML').fill(deck(slide('s1', text('a', 'left:200px;top:200px;width:500px', 'Better words')) + slide('s9', text('z', 'left:200px;top:200px;width:500px', 'Brand new'))))
  await page.getByRole('button', { name: 'Show what changes' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Changed: slide 1')
  await expect(dialog).toContainText('New: slide 2')
  await expect(dialog).toContainText('You wrote on slide 1')
  await expect(dialog.getByRole('checkbox', { name: /Other slide.*has your writing/ })).toBeChecked()
  await dialog.getByRole('button', { name: 'Update deck' }).click()
  await expect(page.locator('.thumbs li')).toHaveCount(4) // s1, the kept s2, the board page, s9
  const html = await saved(page)
  expect([...html.matchAll(/<section[^>]* id="(\w+)"/g)].map((m) => m[1])).toEqual(['s1', 's2', 'bp', 's9'])
  expect(html).toContain('Better words')
  const data = JSON.parse(html.match(/id="deck-data">(.*)<\/script>/)![1])
  expect(Object.keys(data.ink)).toEqual(['s1', 's2'])
  await page.keyboard.press('Control+z')
  await expect(page.locator('.thumbs li')).toHaveCount(3)
})

test('the look of one slide from AI does not change the others', async ({ page }) => {
  await open(page, two)
  await menu(page, 'AI', 'Replace this slide from AI')
  await page.getByLabel('Deck HTML').fill(deck(slide('s1', text('a', 'left:200px;top:200px;width:500px', 'Restyled')), '.deck{--c:rgb(1,2,3)} .deck .block{color:var(--c);font-size:70px} .deck p::before, .deck h1{content:"{,}"} @keyframes k{from{top:0}to{top:1px}} @media print{.deck .block{top:0}}'))
  await page.getByRole('button', { name: 'Replace slide' }).click()
  await expect(main(page).locator('#a')).toHaveCSS('color', 'rgb(1, 2, 3)')
  await expect(main(page).locator('#a')).toHaveCSS('font-size', '70px')
  await page.keyboard.press('PageDown')
  await expect(main(page).locator('#c')).toHaveCSS('font-size', '40px')
  const html = await saved(page)
  await open(page, html)
  await expect(main(page).locator('#a')).toHaveCSS('font-size', '70px')
  expect(await main(page).locator('#a').evaluate((e) => getComputedStyle(e, '::before').content)).toBe('"{,}"')
  // The AI gets that slide's own CSS back as it wrote it.
  await menu(page, 'AI', 'Copy this slide for AI')
  await expect(page.getByRole('status').first()).toContainText('copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('.deck{--c:rgb(1,2,3)} .deck .block{color:var(--c);font-size:70px} .deck p::before, .deck h1{content:"{,}"} @keyframes k{from{top:0}to{top:1px}}')
})

test('unsaved work is kept on this computer and never opened without asking', async ({ page }) => {
  await open(page, two)
  await drag(page, await middle(page, 'a'), [700, 500])
  await expect(page.getByRole('status').first()).toContainText('A copy is kept')
  const box = await main(page).locator('#a').boundingBox()
  await page.reload()
  await expect(page.getByLabel('Unsaved work')).toContainText('T')
  await page.getByLabel('Unsaved work').getByRole('button', { name: 'Open' }).click()
  await expect(main(page).locator('#a')).toBeVisible()
  expect(await main(page).locator('#a').boundingBox()).toEqual(box)
  await saved(page)
  await page.getByRole('button', { name: 'Close deck' }).click()
  await expect(page.getByRole('heading', { name: 'Open a slide deck' })).toBeVisible()
  await expect(page.getByLabel('Unsaved work')).toHaveCount(0)
  await open(page, two)
  await main(page).locator('#a').click()
  await page.keyboard.press('Delete')
  await page.getByRole('button', { name: 'Close deck' }).click()
  page.on('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Clear decks from this computer' }).click()
  await expect(page.getByLabel('Unsaved work')).toHaveCount(0)
})

test('Save writes to the opened file, and asks if the file changed meanwhile', async ({ page }) => {
  // The browser's own file window cannot be tested, so a private file stands in for the chosen one.
  await page.goto('/')
  await page.evaluate(async (html) => {
    const root = await navigator.storage.getDirectory()
    const handle = await root.getFileHandle('lesson.html', { create: true })
    const w = await handle.createWritable(); await w.write(html); await w.close()
    ;(handle as any).queryPermission ??= async () => 'granted'
    ;(window as any).file = handle
    ;(window as any).showOpenFilePicker = async () => [handle]
  }, two)
  const read = () => page.evaluate(async () => (await (window as any).file.getFile()).text())
  await page.getByRole('button', { name: 'Choose a file' }).click()
  await main(page).locator('#a').click()
  await page.keyboard.press('Delete')
  await page.keyboard.press('Control+s')
  await expect(page.getByRole('status').first()).toHaveText('Saved to lesson.html')
  expect(await read()).not.toContain('First words')
  await page.waitForTimeout(20)
  await page.evaluate(async () => { const w = await (window as any).file.createWritable(); await w.write('changed elsewhere'); await w.close() })
  await page.keyboard.press('Control+z')
  const asked = page.waitForEvent('dialog')
  const pressing = page.keyboard.press('Control+s')
  const question = await asked
  expect(question.message()).toContain('was changed outside this app')
  await question.dismiss()
  await pressing
  expect(await read()).toBe('changed elsewhere')
})

test('a deck that ignores the format becomes movable and looks the same', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 })
  await open(page, `<!DOCTYPE html><html><head><title>Loose</title><style>
    section{display:flex;flex-direction:column;justify-content:center;padding:96px;background:#101820;color:#fff;font-family:Inter,sans-serif}
    h1{font-size:5vw;line-height:100px;margin:0 0 40px} .row{display:flex;gap:40px} .card{flex:1;background:#24425c;border-radius:20px;padding:40px} .card p{font-size:36px;color:#f2b84b;margin:0}
  </style></head><body><section id="s1"><h1>Free form</h1><div class="row"><div class="card"><p>One <b>card</b></p></div><div class="card"><p>Two</p></div></div></section></body></html>`)
  const slideBox = async () => (await main(page).locator('#s1').boundingBox())!
  // The report below the slide changes the scale, so compare parts of the slide's width.
  const spots = async (...names: string[]) => {
    const s = await slideBox()
    return Promise.all(names.map(async (n) => {
      const b = (await main(page).locator(n).first().boundingBox())!
      return [(b.x - s.x) / s.width, (b.y - s.y) / s.width]
    }))
  }
  const before = await spots('.card', '.card p')
  await page.getByRole('button', { name: 'Make every piece movable' }).click()
  await expect(main(page).locator('#s1 > .block')).toHaveCount(5)
  await expect(page.getByRole('button', { name: 'Make every piece movable' })).toHaveCount(0)
  await expect(main(page).locator('#s1')).toHaveCSS('background-color', 'rgb(16, 24, 32)')
  await expect(main(page).locator('#s1 > h1')).toHaveCSS('font-size', '96px')
  await expect(main(page).locator('#s1 > p').first()).toHaveCSS('color', 'rgb(242, 184, 75)')
  const after = await spots('#s1 > div', '#s1 > p')
  before.flat().forEach((v, i) => expect(after.flat()[i]).toBeCloseTo(v, 2))
  await page.waitForTimeout(900)
  await expect(page.getByLabel('Deck check')).not.toContainText('to fix')
  await page.screenshot({ path: 'test-results/tidy.png' })
})
