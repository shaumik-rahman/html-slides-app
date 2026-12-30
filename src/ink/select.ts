import { type Area, areaOf, join } from './live'
import { edgePoints, type Point, type Stroke, touches, widthOf } from './strokes'

/** Moves by x and y, and turns (in degrees) and grows around the point `at`. */
export interface Change { at: [number, number]; x: number; y: number; angle: number; scale: number }

export const boxOf = (strokes: Stroke[]): Area => strokes.map(areaOf).reduce<Area | undefined>(join, undefined)!

/** The topmost stroke at a point. */
export const strokeAt = (strokes: Stroke[], p: Point, reach: number) => strokes.findLast((s) => touches(s, p, p, reach))

/** The strokes that lie mostly inside a line drawn around them. */
export function strokesIn(strokes: Stroke[], loop: Point[]): Stroke[] {
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of loop) { l = Math.min(l, x); t = Math.min(t, y); r = Math.max(r, x); b = Math.max(b, y) }
  const inside = ([x, y]: Point) => {
    if (x < l || x > r || y < t || y > b) return false
    let odd = false
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const [[x0, y0], [x1, y1]] = [loop[i], loop[j]]
      if (y0 > y !== y1 > y && x < ((x1 - x0) * (y - y0)) / (y1 - y0) + x0) odd = !odd
    }
    return odd
  }
  return strokes.filter((s) => {
    const points = edgePoints(s)
    // A long line has only its ends, and its middle counts too.
    const all = points.length > 2 ? points : [...points, points[0].map((v, i) => (v + points.at(-1)![i]) / 2) as Point]
    return all.filter(inside).length > all.length * 0.6
  })
}

const round = (v: number) => Math.round(v * 100) / 100

export function changed(s: Stroke, { at: [cx, cy], x, y, angle, scale }: Change): Stroke {
  const [cos, sin] = [Math.cos((angle * Math.PI) / 180) * scale, Math.sin((angle * Math.PI) / 180) * scale]
  // These two only know straight sides, so a turned one becomes a line along its edge.
  const loose = angle !== 0 && (s.tool === 'rect' || s.tool === 'ellipse')
  const points = (loose ? edgePoints(s, 96) : s.points).map(([px, py, p]): Point => [
    round(cx + x + (px - cx) * cos - (py - cy) * sin), round(cy + y + (px - cx) * sin + (py - cy) * cos), p,
  ])
  return { ...s, ...(loose && { tool: 'path' as const }), size: scale === 1 ? s.size : Math.max(0.5, round(s.size * scale)), points }
}

/** How far a selection can shrink and grow. */
export const limits = (strokes: Stroke[], [l, t, r, b]: Area) => {
  const thin = Math.min(...strokes.map((s) => widthOf(s)))
  return [Math.min(1, Math.max(0.1, 0.5 / thin, 24 / Math.max(r - l, b - t))), 12]
}
