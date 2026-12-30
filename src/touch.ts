/**
 * Some boards report one touch twice: as a touch and again as a mouse, or as
 * two touches because the finger trembles as it lands. This drops the second.
 *
 * It must be called before anything else listens. Its source is also put into
 * the page of every add-on, so it may use nothing from outside itself.
 */
export function oneTouch() {
  /** A press this near to the last one is at the same place. */
  const NEAR = 40
  /** A board that also acts as a mouse does so within this time. */
  const TWIN_MS = 600
  /** No hand lifts and lands again this fast. */
  const BOUNCE_MS = 80
  /** A mouse button can be pressed again sooner than a finger can. */
  const MOUSE_MS = 40
  /** On a button, a second touch this soon was not meant. */
  const BUTTON_MS = 250
  const BUTTONS = 'button, summary, [role="menuitem"], input[type="checkbox"], label.check'

  let last: { id: number; type: string; button: boolean; x: number; y: number; at: number; end?: { x: number; y: number; at: number } } | undefined
  const dropped = new Set<number>()
  /** What sort of pointer was dropped last, until a real press comes. */
  let ghost: string | undefined

  const isGhost = (e: PointerEvent, on: Element | null): boolean => {
    if (!last) return false
    const near = (p: { x: number; y: number }) => Math.hypot(e.clientX - p.x, e.clientY - p.y) <= NEAR
    if (!near(last) && !(last.end && near(last.end))) return false
    const lifted = last.end ? e.timeStamp - last.end.at : 0
    if (e.pointerType !== last.type) return (e.pointerType === 'mouse' || last.type === 'mouse') && lifted < TWIN_MS
    // Small quick marks, such as the dots of a colon, are real.
    if (!last.end || on?.closest('.ink-pad:not([data-mode="pointer"])')) return false
    const button = last.button || !!on?.closest(BUTTONS)
    if (e.pointerType === 'mouse') return button && lifted < MOUSE_MS
    return lifted < BOUNCE_MS || (button && !on?.closest('[data-quick]') && e.timeStamp - last.at < BUTTON_MS)
  }
  const drop = (e: Event) => {
    e.stopImmediatePropagation()
    if (e.cancelable) e.preventDefault()
  }

  addEventListener('pointerdown', (e) => {
    const on = e.target instanceof Element ? e.target : null
    if (isGhost(e, on)) {
      dropped.add(e.pointerId)
      ghost = e.pointerType
      return drop(e)
    }
    dropped.delete(e.pointerId)
    ghost = undefined
    last = { id: e.pointerId, type: e.pointerType, button: !!on?.closest(BUTTONS), x: e.clientX, y: e.clientY, at: e.timeStamp }
  }, true)
  addEventListener('pointermove', (e) => { if (dropped.has(e.pointerId) && e.buttons) drop(e) }, true)
  for (const name of ['pointerup', 'pointercancel'] as const) {
    addEventListener(name, (e) => {
      if (dropped.has(e.pointerId)) drop(e)
      else if (last?.id === e.pointerId) last.end = { x: e.clientX, y: e.clientY, at: e.timeStamp }
    }, true)
  }
  for (const name of ['mousedown', 'mouseup', 'click', 'dblclick'] as const) {
    addEventListener(name, (e) => {
      if (!ghost || !e.detail) return // a click with no detail comes from the keyboard or from code
      const { pointerId } = e as PointerEvent
      const byTouch = (e as { sourceCapabilities?: { firesTouchEvents: boolean } }).sourceCapabilities?.firesTouchEvents
      if (pointerId !== undefined && pointerId >= 0 ? dropped.has(pointerId) : !(ghost === 'mouse' && byTouch)) drop(e)
    }, true)
  }
}
