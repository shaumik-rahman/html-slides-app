// Put at the start of every add-on page. It carries messages between the page
// and the app, so an add-on only needs the small HtmlSlides object.
;(() => {
  const tell = (message) => parent.postMessage({ slides: 1, ...message }, '*')
  let begin, picture, given
  const start = () => { if (begin && given) { const f = begin; begin = undefined; f(given) } }

  // Without this, a picture of a 3D canvas would come out blank.
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (kind, options) {
    return getContext.call(this, kind, /webgl/.test(kind) ? { ...options, preserveDrawingBuffer: true } : options)
  }

  // The app says how fast to draw. While it says 'wait', time stands still for the
  // page, so a moving picture goes on afterwards from where it was.
  const nextFrame = requestAnimationFrame.bind(window)
  const clock = performance.now.bind(performance)
  const SLOW_MS = 30
  let pace = 'run', lost = 0, stopped, asked = false, drawn = 0, count = 0
  let calls = new Map()
  const ask = () => { if (!asked && calls.size && pace !== 'wait') { asked = true; nextFrame(draw) } }
  const draw = (time) => {
    asked = false
    if (pace === 'wait') return
    if (pace === 'slow' && time - drawn < SLOW_MS) return ask()
    drawn = time
    const all = calls
    calls = new Map()
    for (const f of all.values()) try { f(Math.max(0, time - lost)) } catch (e) { reportError(e) }
    ask()
  }
  const setPace = (next) => {
    if (next === 'wait') stopped ??= clock()
    else if (stopped !== undefined) { lost += clock() - stopped; stopped = undefined }
    pace = next
    ask()
  }
  window.requestAnimationFrame = (f) => { calls.set(++count, f); ask(); return count }
  window.cancelAnimationFrame = (id) => { calls.delete(id) }
  performance.now = () => (stopped ?? clock()) - lost

  window.HtmlSlides = {
    /** Called once with { params, state, files }. `state` is whatever was last saved, or undefined. */
    start(f) { begin = f; start() },
    /** Keep this in the deck file. Must be plain data. */
    save(state) { tell({ type: 'state', state }) },
    /** Give a function that returns a PNG data URL, or a promise of one. */
    snapshot(f) { picture = f },
  }

  const load = (src) => new Promise((done, fail) => {
    const img = new Image()
    img.onload = () => done(img)
    img.onerror = fail
    img.src = src
  })
  // The whole page as it looks now, with its buttons and sliders.
  const whole = async () => {
    const copy = document.documentElement.cloneNode(true)
    const pairs = (names) => [...document.querySelectorAll(names)].map((e, i) => [e, copy.querySelectorAll(names)[i]])
    for (const [input, twin] of pairs('input, textarea, option')) {
      if (input.localName === 'textarea') twin.textContent = input.value
      else if (input.localName === 'option') twin.toggleAttribute('selected', input.selected)
      else { twin.setAttribute('value', input.value); twin.toggleAttribute('checked', input.checked) }
    }
    for (const [canvas, twin] of pairs('canvas')) {
      const img = document.createElement('img')
      for (const { name, value } of twin.attributes) if (name !== 'width' && name !== 'height') img.setAttribute(name, value)
      const look = getComputedStyle(canvas)
      for (const p of ['display', 'position', 'left', 'top', 'margin', 'width', 'height', 'border-radius', 'background']) img.style.setProperty(p, look.getPropertyValue(p))
      img.src = canvas.toDataURL()
      twin.replaceWith(img)
    }
    copy.querySelectorAll('script, meta, title').forEach((e) => e.remove())
    // The root of the picture is the SVG, not <html>.
    copy.querySelectorAll('style').forEach((e) => { e.textContent = e.textContent.replace(/:root/g, 'html') })
    copy.style.cssText += `;display:block;width:${innerWidth}px;height:${innerHeight}px;overflow:hidden`
    const text = new XMLSerializer().serializeToString(copy)
    const image = await load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${innerWidth}" height="${innerHeight}"><foreignObject width="${innerWidth}" height="${innerHeight}">${text}</foreignObject></svg>`)}`)
    const out = document.createElement('canvas')
    out.width = innerWidth * 2
    out.height = innerHeight * 2
    // Safari needs a moment for the pictures inside, so it is drawn twice.
    for (let i = 0; i < 2; i++) {
      out.getContext('2d').drawImage(image, 0, 0, out.width, out.height)
      await new Promise((done) => setTimeout(done, 120))
    }
    return out.toDataURL('image/png')
  }
  // If that fails: every canvas and SVG on the page where it stands.
  const guess = async () => {
    const out = document.createElement('canvas')
    out.width = innerWidth
    out.height = innerHeight
    const ctx = out.getContext('2d')
    const color = [document.body, document.documentElement].map((e) => getComputedStyle(e).backgroundColor).find((c) => !/^rgba\(.*, 0\)$/.test(c))
    ctx.fillStyle = color || '#fff'
    ctx.fillRect(0, 0, out.width, out.height)
    const parts = [...document.querySelectorAll('canvas, svg')].filter((e) => !e.parentElement.closest('svg') && e.getBoundingClientRect().width)
    if (!parts.length) return
    for (const e of parts) {
      const box = e.getBoundingClientRect()
      let image = e
      if (e.localName === 'svg') {
        const copy = e.cloneNode(true)
        copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
        copy.setAttribute('width', box.width)
        copy.setAttribute('height', box.height)
        image = await load('data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(copy)))
      }
      if (image.width) ctx.drawImage(image, box.x, box.y, box.width, box.height)
    }
    return out.toDataURL('image/png')
  }

  addEventListener('message', async ({ source, data }) => {
    if (source !== parent || !data || data.slides !== 1) return
    if (data.type === 'init') { given = data; start() }
    if (data.type === 'pace') setPace(data.pace)
    if (data.type === 'ping') tell({ type: 'pong' })
    if (data.type === 'snapshot') {
      let dataUrl
      try { dataUrl = await (picture ? picture() : whole().catch(guess)) } catch { /* the app shows a labelled box instead */ }
      tell({ type: 'snapshotResult', requestId: data.requestId, dataUrl })
    }
  })
  addEventListener('load', () => tell({ type: 'ready' }))
})()
