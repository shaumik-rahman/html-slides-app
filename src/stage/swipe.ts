/** The three fingers land within this time, or it is not a swipe. */
const LAND_MS = 350
const WHOLE_MS = 1500
/** How far they go, as a part of the width of the show. */
const FAR = 0.06

/** While three fingers are down together, none of them writes or picks. */
const watchers = new Set<(on: boolean) => void>()
export const hold = {
  on: false,
  set(on: boolean) {
    if (on === hold.on) return
    hold.on = on
    watchers.forEach((f) => f(on))
  },
  watch(f: (on: boolean) => void) {
    watchers.add(f)
    return () => { watchers.delete(f) }
  },
}
/** The hand that holds a pen can touch with several points. */
const PEN_MS = 1000

interface Swipe {
  onSwipe: (to: 'next' | 'back') => void
  /** False while a touch is more likely a hand that rests or wipes. */
  allowed: (touches: Touch[]) => boolean
}

/**
 * Three fingers that go left or right together. Touch events are used and not
 * pointer events, because they can also stop the browser from zooming.
 */
export function watchSwipe(el: HTMLElement, { onSwipe, allowed }: Swipe) {
  let first = 0
  let from: Map<number, Touch> | undefined
  let penAt = -Infinity

  const start = (e: TouchEvent) => {
    if (e.touches.length === e.changedTouches.length) first = e.timeStamp
    from = undefined
    if (e.touches.length > 3) return hold.set(false) // a palm
    if (e.touches.length < 3 || e.timeStamp - first > LAND_MS || e.timeStamp - penAt < PEN_MS || !allowed([...e.touches])) return
    if (e.cancelable) e.preventDefault()
    from = new Map([...e.touches].map((t) => [t.identifier, t]))
    hold.set(true)
  }
  const move = (e: TouchEvent) => {
    if (!hold.on) return
    if (e.cancelable) e.preventDefault()
    if (!from) return
    if (e.timeStamp - first > WHOLE_MS || e.touches.length !== 3) { from = undefined; return }
    const by = [...e.touches].map((t) => {
      const was = from!.get(t.identifier)
      return was ? [t.clientX - was.clientX, t.clientY - was.clientY] : [0, 0]
    })
    const [x, y] = [0, 1].map((k) => by.reduce((sum, v) => sum + v[k], 0) / 3)
    // Up or down is no swipe: a board that does not tell sizes shows a wiping palm like this.
    if (Math.abs(y) > el.clientWidth * 0.02 && Math.abs(y) > Math.abs(x)) return hold.set(false)
    if (Math.abs(x) < el.clientWidth * FAR || Math.abs(x) < Math.abs(y) * 1.5) return
    from = undefined // one swipe is one slide
    // Every finger went along, so it is no hand that turns on the board.
    if (by.every((v) => v[0] * Math.sign(x) > Math.abs(x) * 0.4)) onSwipe(x < 0 ? 'next' : 'back')
  }
  const end = (e: TouchEvent) => {
    from = undefined
    if (!e.touches.length) hold.set(false)
  }
  const pen = (e: PointerEvent) => { if (e.pointerType === 'pen') penAt = e.timeStamp }
  const on = { passive: false, capture: true }
  el.addEventListener('touchstart', start, on)
  el.addEventListener('touchmove', move, on)
  el.addEventListener('touchend', end, on)
  el.addEventListener('touchcancel', end, on)
  el.addEventListener('pointerdown', pen, true)
  el.addEventListener('pointerup', pen, true)
  return () => {
    hold.set(false)
    el.removeEventListener('pointerdown', pen, true)
    el.removeEventListener('pointerup', pen, true)
    el.removeEventListener('touchstart', start, on)
    el.removeEventListener('touchmove', move, on)
    el.removeEventListener('touchend', end, on)
    el.removeEventListener('touchcancel', end, on)
  }
}
