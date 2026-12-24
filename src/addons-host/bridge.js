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
  // Draws every canvas and SVG on the page where it stands. Enough for most simulations.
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
    if (data.type === 'ping') tell({ type: 'pong' })
    if (data.type === 'snapshot') {
      let dataUrl
      try { dataUrl = await (picture ? picture() : guess()) } catch { /* the app shows a labelled box instead */ }
      tell({ type: 'snapshotResult', requestId: data.requestId, dataUrl })
    }
  })
  addEventListener('load', () => tell({ type: 'ready' }))
})()
