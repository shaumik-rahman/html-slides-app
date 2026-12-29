import { SLIDE_H, SLIDE_W } from '../stage/styles'
import { dashesOf, HIGHLIGHT_OPACITY, pathOf, type Stroke, widthOf } from './strokes'

/** Left, top, right and bottom, in slide pixels. */
export type Area = [number, number, number, number]

/** What is being drawn is shown at this many dots across the slide at most. */
const MOST = 1920
/** The canvas grows in steps of this size, so that it is not made anew for every point. */
const STEP = 240

export const join = (a: Area | undefined, b: Area): Area =>
  a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b

const size = ([l, t, r, b]: Area) => (r - l) * (b - t)

/**
 * A canvas for what changes on every frame. It covers only the part of the slide
 * in use: showing a new full 4K picture for each point makes a pen lag.
 */
export function liveCanvas(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  let box: Area | undefined
  let sharp = 1
  return {
    /** `space` is the element that covers the slide. Without an area there is nothing to show. */
    show(space: Element, area: Area | undefined, draw: (ctx: CanvasRenderingContext2D) => void) {
      canvas.hidden = !area
      if (!area) {
        box = undefined
        return
      }
      const [l, t, r, b] = area
      let next: Area = [
        Math.max(0, Math.floor(l / STEP) * STEP), Math.max(0, Math.floor(t / STEP) * STEP),
        Math.min(SLIDE_W, Math.ceil(r / STEP) * STEP), Math.min(SLIDE_H, Math.ceil(b / STEP) * STEP),
      ]
      if (next[2] <= next[0] || next[3] <= next[1]) return // all of it is off the slide
      // Stay as large as before, unless that has become far too much.
      if (box && size(join(box, next)) <= 4 * size(next)) next = join(box, next)
      if (!box || next.some((v, i) => v !== box![i])) {
        if (!box) sharp = Math.min(MOST, space.getBoundingClientRect().width * devicePixelRatio) / SLIDE_W
        box = next
        const [w, h] = [next[2] - next[0], next[3] - next[1]]
        Object.assign(canvas.style, { left: `${next[0]}px`, top: `${next[1]}px`, width: `${w}px`, height: `${h}px` })
        canvas.width = Math.round(w * sharp)
        canvas.height = Math.round(h * sharp)
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(sharp, 0, 0, sharp, -box![0] * sharp, -box![1] * sharp)
      draw(ctx)
    },
  }
}

export function areaOf(s: Stroke): Area {
  // An arrow's head reaches further than its line.
  const edge = widthOf(s) + (s.tool === 'arrow' ? Math.max(28, s.size * 4) : 2)
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of s.points) {
    if (x < l) l = x
    if (x > r) r = x
    if (y < t) t = y
    if (y > b) b = y
  }
  return [l - edge, t - edge, r + edge, b + edge]
}

export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  const path = new Path2D(pathOf(s, false))
  ctx.globalAlpha = s.tool === 'highlighter' ? HIGHLIGHT_OPACITY : 1
  if (s.tool === 'pen' && !s.line) {
    ctx.fillStyle = s.color
    ctx.fill(path)
  } else {
    Object.assign(ctx, { strokeStyle: s.color, lineWidth: widthOf(s), lineCap: 'round', lineJoin: 'round' })
    ctx.setLineDash(s.tool === 'arrow' ? [] : dashesOf(s))
    ctx.stroke(path)
    ctx.setLineDash([])
  }
  ctx.globalAlpha = 1
}
