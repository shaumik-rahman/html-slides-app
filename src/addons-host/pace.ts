/**
 * How fast add-ons may draw. Writing over a running simulation lags on a slow
 * board, so it slows down while a writing tool is chosen and waits while the
 * pen is down.
 */
export type Pace = 'run' | 'slow' | 'wait'

let now: Pace = 'run'
const listeners = new Set<(pace: Pace) => void>()

export const pace = {
  get: () => now,
  set(next: Pace) {
    if (next === now) return
    now = next
    listeners.forEach((f) => f(next))
  },
  watch(f: (pace: Pace) => void) {
    listeners.add(f)
    return () => { listeners.delete(f) }
  },
}
