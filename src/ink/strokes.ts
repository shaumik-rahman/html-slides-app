import { getStroke } from 'perfect-freehand'

/** 'path' is what is left of a shape after part of it was rubbed out. */
export type Tool = 'pen' | 'highlighter' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'path'
/** x and y in slide pixels, and pressure from 0 to 1. */
export type Point = [number, number, number]

/** How the line is drawn. Without one, a pen line gets its width from pressure or speed; 'even' is a plain line. */
export type LineType = 'even' | 'dashed' | 'dotted' | 'dashdot'

export interface Stroke {
  tool: Tool
  color: string
  size: number
  points: Point[]
  /** The pressure came from a real pen. Otherwise line width follows speed. */
  pressure?: boolean
  line?: LineType
}

const TOOLS: Tool[] = ['pen', 'highlighter', 'line', 'arrow', 'rect', 'ellipse', 'path']
const LINES: LineType[] = ['even', 'dashed', 'dotted', 'dashdot']

/** Read saved ink, leaving out anything damaged. */
export function readInk(value: unknown): Record<string, Stroke[]> {
  if (!value || typeof value !== 'object') return {}
  const good = (s: Stroke) =>
    TOOLS.includes(s?.tool) && (s.line === undefined || LINES.includes(s.line)) && /^#[0-9a-f]{3,8}$/i.test(s.color) && Number.isFinite(s.size) &&
    Array.isArray(s.points) && s.points.length > 0 &&
    s.points.every((p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite))
  return Object.fromEntries(
    Object.entries(value)
      .map(([id, list]) => [id, Array.isArray(list) ? list.filter(good) : []] as const)
      .filter(([, list]) => list.length),
  )
}

const n = (v: number) => Math.round(v * 10) / 10

/** The stroke as SVG path data. Pens are filled outlines; everything else is drawn as a line. */
export function pathOf(s: Stroke, finished = true): string {
  const [x0, y0] = s.points[0]
  const [x1, y1] = s.points.at(-1)!
  switch (s.tool) {
    case 'pen': {
      if (s.line) return smooth(s.points)
      const outline = getStroke(s.points, {
        size: s.size, thinning: s.pressure ? 0.55 : 0.25, smoothing: 0.5, streamline: 0.35,
        simulatePressure: !s.pressure, last: finished,
      })
      if (outline.length < 3) return ''
      let d = `M${n(outline[0][0])} ${n(outline[0][1])}Q`
      outline.forEach(([x, y], i) => {
        const [a, b] = outline[(i + 1) % outline.length]
        d += `${n(x)} ${n(y)} ${n((x + a) / 2)} ${n((y + b) / 2)} `
      })
      return `${d}Z`
    }
    case 'highlighter':
      return smooth(s.points)
    case 'path':
      return `M${s.points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}`
    case 'line':
      return `M${n(x0)} ${n(y0)}L${n(x1)} ${n(y1)}`
    case 'arrow': {
      const [a, b] = wings(s)
      return `${shaft(s)}M${n(a[0])} ${n(a[1])}L${n(x1)} ${n(y1)}L${n(b[0])} ${n(b[1])}`
    }
    case 'rect':
      return `M${n(x0)} ${n(y0)}H${n(x1)}V${n(y1)}H${n(x0)}Z`
    case 'ellipse': {
      const rx = Math.abs(x1 - x0) / 2
      const ry = Math.abs(y1 - y0) / 2
      const cy = (y0 + y1) / 2
      return `M${n(Math.min(x0, x1))} ${n(cy)}a${n(rx)} ${n(ry)} 0 1 0 ${n(rx * 2)} 0a${n(rx)} ${n(ry)} 0 1 0 ${n(-rx * 2)} 0Z`
    }
  }
}

/** A soft line through the points. */
function smooth(points: Point[]): string {
  const [x0, y0] = points[0]
  const [x1, y1] = points.at(-1)!
  let d = `M${n(x0)} ${n(y0)}`
  if (points.length < 3) return `${d}L${n(x1 + 0.1)} ${n(y1)}`
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]
    const [a, b] = points[i + 1]
    d += `Q${n(x)} ${n(y)} ${n((x + a) / 2)} ${n((y + b) / 2)}`
  }
  return `${d}L${n(x1)} ${n(y1)}`
}

/** Lengths of the dashes and gaps in turn. The round ends make each dash one width longer. */
export function dashesOf({ line, size }: Stroke): number[] {
  const u = Math.max(size, 4)
  return line === 'dashed' ? [u * 3, u * 3] : line === 'dotted' ? [0.01, u * 2.4] : line === 'dashdot' ? [u * 3, u * 2.4, 0.01, u * 2.4] : []
}

/** An arrow's line. Its dashes are drawn one by one, so that the head stays whole. */
function shaft(s: Stroke): string {
  const [x0, y0] = s.points[0]
  const [x1, y1] = s.points.at(-1)!
  const dashes = dashesOf(s)
  const long = Math.hypot(x1 - x0, y1 - y0)
  if (!dashes.length || !long) return `M${n(x0)} ${n(y0)}L${n(x1)} ${n(y1)}`
  const at = (d: number) => `${n(x0 + ((x1 - x0) * d) / long)} ${n(y0 + ((y1 - y0) * d) / long)}`
  let d = ''
  for (let i = 0, from = 0; from < long; from += dashes[i++ % dashes.length]) {
    if (i % 2 === 0) d += `M${at(from)}L${at(Math.min(long, from + Math.max(0.2, dashes[i % dashes.length])))}`
  }
  return d
}

/** The two ends of an arrow's head. */
function wings(s: Stroke): [Point, Point] {
  const [x0, y0] = s.points[0]
  const [x1, y1] = s.points.at(-1)!
  const angle = Math.atan2(y1 - y0, x1 - x0)
  const head = Math.min(Math.max(28, s.size * 4), Math.hypot(x1 - x0, y1 - y0))
  const wing = (turn: number): Point => [x1 - head * Math.cos(angle + turn), y1 - head * Math.sin(angle + turn), 0.5]
  return [wing(0.5), wing(-0.5)]
}

export const widthOf = (s: Stroke) => (s.tool === 'highlighter' ? s.size * 4 : s.size)
export const HIGHLIGHT_OPACITY = 0.4

/** SVG attributes for a stroke, shared by the app, the PDF and the standalone file. */
export const lookOf = (s: Stroke) =>
  s.tool === 'pen' && !s.line
    ? { fill: s.color }
    : {
        fill: 'none', stroke: s.color, strokeWidth: widthOf(s), strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
        ...(s.tool !== 'arrow' && dashesOf(s).length && { strokeDasharray: dashesOf(s).map(n).map((v) => v || 0.1).join(' ') }),
        ...(s.tool === 'highlighter' && { opacity: HIGHLIGHT_OPACITY }),
      }

/** Does the eraser, moving from a to b, touch this stroke? */
export function touches(s: Stroke, a: Point, b: Point, radius: number): boolean {
  const reach = radius + widthOf(s) / 2
  const line = edgePoints(s)
  if (line.length === 1) return distance(line[0], a, b) < reach
  return line.some((p, i) => i > 0 && segmentsNear(line[i - 1], p, a, b, reach))
}

const STEP = 3

/**
 * Rub out only what the eraser covers while it moves from a to b. Returns the
 * pieces that are left, or the same stroke when it was not touched.
 */
export function cut(s: Stroke, a: Point, b: Point, radius: number): Stroke[] {
  if (!touches(s, a, b, radius)) return [s]
  // The new ends are round, so the middle line is cut a little further out.
  const reach = radius + widthOf(s) * 0.4
  const [tip] = s.points.slice(-1)
  const lines = s.tool === 'arrow' ? [s.points, [wings(s)[0], tip, wings(s)[1]]] : [s.tool === 'pen' ? firm(s) : edgePoints(s)]
  const pieces: Point[][] = []
  let changed = false
  for (const line of lines) {
    let piece: Point[] = []
    const end = () => { if (piece.length > 1 || (piece.length && line.length === 1)) pieces.push(piece); piece = [] }
    let before: Point | undefined
    line.forEach((p, i) => {
      const from = line[i - 1] ?? p
      const count = Math.max(1, Math.ceil(Math.hypot(p[0] - from[0], p[1] - from[1]) / STEP))
      for (let k = i ? 1 : count; k <= count; k++) {
        const t = k / count
        const at: Point = k === count ? p : [from[0] + (p[0] - from[0]) * t, from[1] + (p[1] - from[1]) * t, from[2] + (p[2] - from[2]) * t]
        if (distance(at, a, b) < reach) {
          changed = true
          if (before && piece.at(-1) !== before) piece.push(before)
          before = undefined
          end()
        } else {
          if (k === count || !piece.length) piece.push(at)
          before = at
        }
      }
    })
    end()
  }
  if (!changed) return [s]
  const kept = s.tool === 'pen' ? { ...s, pressure: true } : s.tool === 'highlighter' ? s : { ...s, tool: 'path' as const }
  return pieces.map((points) => ({ ...kept, points: points.map(([x, y, p]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(p * 100) / 100]) }))
}

/**
 * A pen line drawn without pressure gets its width from speed. Fix those widths
 * as pressure, so the pieces of a cut line stay as thick as they were.
 */
function firm(s: Stroke): Point[] {
  if (s.pressure) return s.points
  let now = 0.25
  return s.points.map((p, i) => {
    const q = s.points[i - 1] ?? p
    const speed = Math.min(1, Math.hypot(p[0] - q[0], p[1] - q[1]) / s.size)
    now = Math.min(1, now + (Math.min(1, 1 - speed) - now) * speed * 0.275)
    return [p[0], p[1], 0.5 - (0.25 / 0.55) * (0.5 - now)]
  })
}

/** The points along a stroke. An ellipse gets `parts` of them. */
export function edgePoints(s: Stroke, parts = 32): Point[] {
  if (s.tool !== 'rect' && s.tool !== 'ellipse') return s.points
  const [x0, y0] = s.points[0]
  const [x1, y1] = s.points.at(-1)!
  if (s.tool === 'rect') return [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], [x0, y0, 0]]
  return Array.from({ length: parts + 1 }, (_, i): Point => {
    const t = (i / parts) * 2 * Math.PI
    return [(x0 + x1) / 2 + ((x1 - x0) / 2) * Math.cos(t), (y0 + y1) / 2 + ((y1 - y0) / 2) * Math.sin(t), 0]
  })
}

function distance(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}

function segmentsNear(p: Point, q: Point, a: Point, b: Point, reach: number): boolean {
  const side = (o: Point, u: Point, v: Point) => (u[0] - o[0]) * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0])
  const cross = side(p, q, a) * side(p, q, b) < 0 && side(a, b, p) * side(a, b, q) < 0
  return cross || Math.min(distance(p, a, b), distance(q, a, b), distance(a, p, q), distance(b, p, q)) < reach
}

/** Writing as SVG text, for pages that React does not draw. */
export function inkSvg(strokes: Stroke[]): string {
  const paths = strokes.map((s) => {
    const look = Object.entries(lookOf(s)).map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${v}"`)
    return `<path d="${pathOf(s)}" ${look.join(' ')}/>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" style="position:absolute;left:0;top:0;width:1920px;height:1080px;z-index:2147483647;pointer-events:none">${paths.join('')}</svg>`
}
