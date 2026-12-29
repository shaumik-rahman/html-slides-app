// The program inside every saved deck, for when the file is opened without the
// app. It shows the slides with the same code as the app. Keep it small.
import { AddonRunner, canRun, phetUrl, setupOf } from './addons-host/runner'
import { blocksOf, loadDeck } from './deck/load'
import { placeAddons } from './editor/geometry'
import { inkSvg } from './ink/strokes'
import { ADDON_NAMES, SLIDE_H, SLIDE_W, Stage, stepsOf } from './stage/stage'

const BAR = 44
const LOOK = `
:root { --bar: ${BAR}px; }
.view { position: fixed; inset: 0 0 var(--bar); overflow: hidden; }
.slide-space { position: absolute; left: 0; top: 0; width: ${SLIDE_W}px; height: ${SLIDE_H}px; transform-origin: 0 0; overflow: hidden; touch-action: pan-y pinch-zoom; }
.addon { position: absolute; overflow: hidden; }
.addon[hidden] { display: none; }
.addon iframe { display: block; width: 100%; height: 100%; border: 0; color-scheme: normal; }
.addon .credit { position: absolute; left: 0; right: 0; bottom: 0; margin: 0; padding: 2px 12px; background: #fff; color: #333; font: 18px sans-serif; }
.addon:has(.credit) iframe { height: calc(100% - 32px); }
.ink { position: absolute; inset: 0; pointer-events: none; }
nav { position: fixed; touch-action: manipulation; inset: auto 0 0; height: var(--bar); display: flex; align-items: center; justify-content: center; gap: 8px; color: #fff; font: 15px system-ui, sans-serif; }
nav span { min-width: 72px; text-align: center; font-variant-numeric: tabular-nums; }
nav button { width: 56px; height: 100%; padding: 0; border: 0; background: none; color: inherit; cursor: pointer; }
nav button:hover { background: #ffffff22; }
nav button:disabled { opacity: .3; cursor: default; }
nav svg { width: 22px; height: 22px; display: block; margin: auto; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
`

function play() {
  const pages: Record<string, string> = JSON.parse(document.getElementById('player-pages')?.textContent || '{}')
  const { deck } = loadDeck(document.documentElement.outerHTML)
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, name = '') =>
    Object.assign(document.createElement(tag), { className: name })
  const view = make('div', 'view')
  const space = make('div', 'slide-space')
  view.append(space)
  const host = make('div')
  const layer = make('div', 'addons')
  const ink = make('div', 'ink')
  space.append(host, layer, ink)
  const stage = new Stage(host)

  const nav = make('nav')
  const button = (label: string, path: string, act: () => void) => {
    const b = make('button')
    b.setAttribute('aria-label', label)
    b.title = label
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
    b.onclick = act
    return b
  }
  const place = make('span')
  const backButton = button('Back', 'M15 5l-7 7 7 7', back)
  const nextButton = button('Next', 'M9 5l7 7-7 7', next)
  nav.append(backButton, place, nextButton)
  if (document.fullscreenEnabled) {
    nav.append(button('Full screen', 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', () => {
      if (document.fullscreenElement) document.exitFullscreen()
      else document.documentElement.requestFullscreen().catch(() => {})
    }))
  }

  const last = deck.slides.length - 1
  let at = Math.max(0, Math.min(last, (Number(location.hash.slice(1)) || 1) - 1))
  let shown = 0
  let drawn = -1
  let runners: AddonRunner[] = []

  function startAddons() {
    runners.forEach((r) => r.stop())
    runners = []
    layer.replaceChildren()
    for (const block of blocksOf(deck.slides[at]).filter((b) => b.dataset.type === 'addon')) {
      const setup = setupOf(deck, block)
      if (!canRun(setup)) continue // the labelled box stays
      const box = make('div', 'addon')
      box.dataset.for = block.id
      box.dataset.runs = 'true'
      const frame = make('iframe')
      frame.title = ADDON_NAMES[setup.kind]
      box.append(frame)
      layer.append(box)
      if (setup.kind === 'phet') {
        frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups')
        frame.allow = 'fullscreen'
        frame.src = phetUrl(setup.params.url)!
        const credit = make('p', 'credit')
        credit.textContent = 'PhET Interactive Simulations, University of Colorado Boulder, https://phet.colorado.edu'
        box.append(credit)
        continue
      }
      const page = setup.kind === 'simulation' ? setup.file?.data ?? pages['gas-box'] : pages[setup.kind]
      // What a simulation saves is kept until the page is closed.
      if (page) runners.push(new AddonRunner(frame, page, setup, { state: (state) => { deck.data.addons[block.id] = { state } } }))
    }
  }

  function draw() {
    if (drawn !== at) stage.update(deck, (i) => Math.abs(i - at) <= 1)
    stage.show(at, shown)
    if (drawn !== at) {
      startAddons()
      const strokes = deck.data.ink[deck.slides[at].id]
      ink.innerHTML = strokes ? inkSvg(strokes) : ''
    }
    drawn = at
    placeAddons({ stage, space })
    place.textContent = `${at + 1} / ${last + 1}`
    backButton.disabled = !at && !shown
    nextButton.disabled = at === last && shown >= stepsOf(deck.slides[at]).length
    try {
      history.replaceState(null, '', `#${at + 1}`)
    } catch { /* some frames have no address of their own */ }
  }
  function next() {
    if (shown < stepsOf(deck.slides[at]).length) shown++
    else if (at < last) { at++; shown = 0 }
    draw()
  }
  function back() {
    if (shown > 0) shown--
    else if (at > 0) { at--; shown = stepsOf(deck.slides[at]).length }
    draw()
  }
  function fit() {
    // Not innerWidth, which on phones grows with whatever is wider than the screen.
    const { clientWidth: width, clientHeight: height } = view
    const scale = Math.min(width / SLIDE_W, height / SLIDE_H)
    space.style.transform = `translate(${(width - SLIDE_W * scale) / 2}px, ${(height - SLIDE_H * scale) / 2}px) scale(${scale})`
  }

  const look = make('style')
  look.textContent = LOOK
  // From here on the drawn copy stands in for the page's own slides and styles.
  document.querySelectorAll('style:not([data-player])').forEach((s) => s.remove())
  document.head.append(look)
  document.body.replaceChildren(view, nav)
  fit()
  draw()

  addEventListener('resize', fit)
  addEventListener('hashchange', () => {
    const to = Number(location.hash.slice(1)) - 1
    if (!deck.slides[to] || to === at) return
    at = to
    shown = 0
    draw()
  })
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) {
      if (e.key === ' ' && e.target instanceof HTMLButtonElement) return
      next()
    } else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) back()
    else return
    e.preventDefault()
  })
  let from: PointerEvent | undefined
  space.addEventListener('pointerdown', (e) => { from = e.pointerType === 'touch' && e.isPrimary ? e : undefined })
  space.addEventListener('pointercancel', () => { from = undefined })
  // Otherwise the browser lets the page glide after a swipe, and a tap that stops the gliding is not a click.
  space.addEventListener('touchmove', (e) => {
    const touch = e.touches[0]
    if (from && e.touches.length === 1 && e.cancelable && Math.abs(touch.clientX - from.clientX) > Math.abs(touch.clientY - from.clientY)) e.preventDefault()
  }, { passive: false })
  space.addEventListener('pointerup', (e) => {
    if (!from || !e.isPrimary) return
    const dx = e.clientX - from.clientX
    if (Math.abs(dx) > 40 && Math.abs(dx) > 2 * Math.abs(e.clientY - from.clientY)) (dx < 0 ? next : back)()
    from = undefined
  })
}

try {
  play()
} catch (e) {
  // Too old a browser: leave the plain slides, one below the other.
  document.documentElement.classList.remove('has-player')
  console.error(e)
}
