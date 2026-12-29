import { memo, type PointerEvent, type ReactNode, type RefObject, useRef, useState } from 'react'
import { turn } from '../editor/geometry'
import type { Guide, Look } from '../ink/InkPad'
import { areaOf, drawStroke, liveCanvas } from '../ink/live'
import type { Point, Stroke } from '../ink/strokes'
import { Icon, type IconName } from '../ui'
import { SLIDE_H, SLIDE_W } from './styles'

export const GEO_NAMES = { ruler: 'Ruler', square45: 'Set square 45°', square30: 'Set square 30° and 60°', protractor: 'Protractor', compass: 'Compass' }
export type GeoKind = keyof typeof GEO_NAMES
/** x and y is the point it turns about: the 0 mark, the right angle, the centre or the needle. `size` is a length in slide pixels. */
export interface Geo { kind: GeoKind; x: number; y: number; angle: number; size: number }

/** One centimetre on every tool, in slide pixels. */
const CM = 60
const RULER_H = 120
/** The marks start this far from the end of the ruler, and leave room for its buttons after the last one. */
const RULER_PAD = 30
/** Inside this distance from an edge, a pen draws along the edge instead of moving the tool. */
const EDGE_IN = 28
const EDGE_OUT = 45
const LIMITS: Record<GeoKind, [number, number]> = { ruler: [8, 28], square45: [7, 15], square30: [9, 16], protractor: [5, 8], compass: [0.5, 14] }

const START: Record<GeoKind, Omit<Geo, 'kind'>> = {
  ruler: { x: 420, y: 520, angle: 0, size: 15 * CM },
  square45: { x: 620, y: 820, angle: 0, size: 9 * CM },
  square30: { x: 620, y: 820, angle: 0, size: 12 * CM },
  protractor: { x: 900, y: 760, angle: 0, size: 6.5 * CM },
  compass: { x: 800, y: 620, angle: 0, size: 4 * CM },
}
export const newGeo = (kind: GeoKind): Geo => ({ kind, ...START[kind] })

type XY = [number, number]
const legsOf = ({ kind, size }: Geo): XY => [size, kind === 'square45' ? size : size * Math.tan(Math.PI / 6)]
const cornersOf = (g: Geo): XY[] => {
  if (g.kind === 'ruler') return [[-RULER_PAD, 0], [g.size + RULER_PAD, 0], [g.size + RULER_PAD, RULER_H], [-RULER_PAD, RULER_H]]
  const [a, b] = legsOf(g)
  return [[0, 0], [0, -b], [a, 0]]
}
/** Straight edges to draw along, each going clockwise, so that the outside is on its left. */
const edgesOf = (g: Geo): [XY, XY][] => {
  if (g.kind === 'compass') return []
  if (g.kind === 'protractor') return [[[g.size, 0], [-g.size, 0]]]
  const c = cornersOf(g)
  return c.map((p, i) => [p, c[(i + 1) % c.length]])
}
const round = (v: number) => Math.round(v * 100) / 100
const outside = (g: Geo, [x, y]: XY): Point => {
  const [a, b] = turn(x, y, g.angle)
  return [round(g.x + a), round(g.y + b), 0.5]
}

/** The edge of the nearest tool, for a line of this width that starts at p. */
export function guideAt(tools: Geo[], p: Point, width: number): Guide | undefined {
  let best: { far: number; guide: Guide } | undefined
  /** `past` is how far the point lies beyond the end of the edge. */
  const offer = (away: number, past: number, guide: () => Guide) => {
    const far = Math.hypot(away, past)
    if (away > EDGE_OUT || away < -EDGE_IN || past > EDGE_OUT || (best && far >= best.far)) return
    best = { far, guide: guide() }
  }
  for (const g of tools) {
    const inside = (q: Point) => turn(q[0] - g.x, q[1] - g.y, -g.angle)
    const [px, py] = inside(p)
    for (const [a, b] of edgesOf(g)) {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1])
      const [ux, uy] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long]
      const along = ([x, y]: XY) => (x - a[0]) * ux + (y - a[1]) * uy
      // The line touches the edge from outside, as a pencil does.
      const at = (q: XY): Point => {
        const t = Math.max(0, Math.min(long, along(q)))
        return outside(g, [a[0] + t * ux + (uy * width) / 2, a[1] + t * uy - (ux * width) / 2])
      }
      offer((px - a[0]) * uy - (py - a[1]) * ux, Math.max(0, -along([px, py]), along([px, py]) - long), () => (q) => ({ points: [at([px, py]), at(inside(q))] }))
    }
    if (g.kind === 'protractor') {
      const angle = ([x, y]: XY) => {
        const d = (Math.atan2(-y, x) * 180) / Math.PI
        return d < -90 ? 180 : Math.max(0, d)
      }
      if (py < 0) offer(Math.hypot(px, py) - g.size, 0, () => (q) => ({
        round: true, points: arc(g, g.size + width / 2, -angle([px, py]), angle([px, py]) - angle(inside(q))),
      }))
    }
  }
  return best?.guide
}

/** Points on a circle about the tool's own centre. Angles are in degrees, clockwise. */
function arc(g: Geo, radius: number, from: number, by: number): Point[] {
  const steps = Math.max(1, Math.ceil(Math.abs(by) / 2))
  return Array.from({ length: steps + 1 }, (_, i) => outside(g, turn(radius, 0, from + (by * i) / steps)))
}

interface Props {
  tools: Geo[]
  /** A writing tool is on, so the edges belong to the pen. */
  writing: boolean
  look: Look
  onChange: (tools: Geo[]) => void
  onDraw: (stroke: Stroke) => void
}

/** The geometry box: tools that lie on the slide, can be moved, turned and sized, and guide the pen. */
export const Geometry = memo(({ tools, writing, look, onChange, onDraw }: Props) => {
  const space = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const live = useRef<ReturnType<typeof liveCanvas>>(undefined)
  const preview = (s?: Stroke) => {
    live.current ??= liveCanvas(canvas.current!)
    live.current.show(space.current!, s && areaOf(s), (ctx) => drawStroke(ctx, s!))
  }
  return (
    <div className="geometry" ref={space}>
      <canvas ref={canvas} hidden />
      {tools.map((g) => (
        <Tool
          key={g.kind} g={g} writing={writing} look={look} space={space} preview={preview} onDraw={onDraw}
          onChange={(next) => onChange(tools.flatMap((t) => (t !== g ? [t] : next ? [next] : [])))}
        />
      ))}
    </div>
  )
})

const clamp = (v: number, least: number, most: number) => Math.max(least, Math.min(most, v))
const degrees = (g: Geo, [x, y]: XY) => (Math.atan2(y - g.y, x - g.x) * 180) / Math.PI
const placeOf = (g: Geo) => `translate(${g.x}px, ${g.y}px) rotate(${g.angle}deg)`
/** Tools turn clockwise on screen, but angles in class count the other way. */
const labelOf = (g: Geo) => (g.kind === 'compass' ? `${(g.size / CM).toFixed(1)} cm` : `${Math.round((((360 - g.angle) % 360) + 360) % 360)}°`)
const labelAt = (g: Geo): XY => {
  if (g.kind === 'ruler') return [g.size / 2, 86]
  if (g.kind === 'protractor') return [0, -72]
  return g.kind === 'compass' ? [g.size / 2, 34] : [g.size * 0.3, -84]
}
const labelPlace = (g: Geo) => {
  const [x, y] = labelAt(g)
  return `translate(${x}px, ${y}px) rotate(${-g.angle}deg)`
}

interface ToolProps {
  g: Geo
  writing: boolean
  look: Look
  space: RefObject<HTMLDivElement | null>
  preview: (s?: Stroke) => void
  onDraw: (stroke: Stroke) => void
  /** Without a tool, it was closed. */
  onChange: (g?: Geo) => void
}

function Tool({ g, writing, look, space, preview, onDraw, onChange }: ToolProps) {
  const box = useRef<HTMLDivElement>(null)
  const label = useRef<HTMLElement>(null)
  /** Only a new size needs new marks. Place and angle go straight to the screen, and to the app at the end. */
  const [size, setSize] = useState(g.size)
  const now = useRef(g)
  const grab = useRef<{ id: number; to: (p: XY) => void; done?: () => void; last?: XY; frame: number; space: DOMRect }>(undefined)
  const place = (change: Partial<Geo>) => {
    const next = (now.current = { ...now.current, ...change })
    box.current!.style.transform = placeOf(next)
    label.current!.style.transform = labelPlace(next)
    const text = label.current!.firstElementChild!
    if (text.textContent !== labelOf(next)) text.textContent = labelOf(next)
  }

  const finish = (e: PointerEvent) => {
    const at = grab.current
    if (at?.id !== e.pointerId) return
    grab.current = undefined
    if (at.frame) {
      cancelAnimationFrame(at.frame)
      at.to(at.last!)
    }
    if (now.current !== g) onChange(now.current)
    at.done?.()
  }
  /** What makes a part of the tool react to dragging. */
  const drag = (start: (p: XY) => { move: (p: XY) => void; done?: () => void }) => ({
    onPointerDown: (e: PointerEvent) => {
      if (e.button || (grab.current && !e.isPrimary)) return
      e.currentTarget.setPointerCapture(e.pointerId)
      const rect = space.current!.getBoundingClientRect()
      now.current = g
      const { move, done } = start(pointIn(rect, e))
      grab.current = { id: e.pointerId, to: move, done, frame: 0, space: rect }
    },
    onPointerMove: (e: PointerEvent) => {
      const at = grab.current
      if (at?.id !== e.pointerId) return
      at.last = pointIn(at.space, e)
      // Boards report more points than the screen can show.
      at.frame ||= requestAnimationFrame(() => {
        at.frame = 0
        at.to(at.last!)
      })
    },
    onPointerUp: finish,
    // Also comes when the browser takes the pointer away.
    onLostPointerCapture: finish,
  })
  const moving = drag(([x, y]) => ({
    move: ([a, b]) => place({ x: clamp(g.x + a - x, 0, SLIDE_W), y: clamp(g.y + b - y, 0, SLIDE_H) }),
  }))
  const turning = drag((p) => ({
    move: (q) => {
      const raw = g.angle + degrees(g, q) - degrees(g, p)
      const step = Math.round(raw / 15) * 15
      place({ angle: (((Math.abs(raw - step) < 2 ? step : Math.round(raw)) % 360) + 360) % 360 })
    },
  }))
  const sizing = drag((p) => {
    const away = ([x, y]: XY) => Math.hypot(x - g.x, y - g.y)
    // A handle that sits part of the way out moves less than the end of the tool.
    const rate = g.kind === 'ruler' || g.kind === 'compass' ? 1 : g.size / away(p)
    const [least, most] = LIMITS[g.kind]
    const step = g.kind === 'compass' ? 0.1 : 0.5
    return {
      move: (q) => {
        const next = clamp(Math.round((g.size + (away(q) - away(p)) * rate) / CM / step) * step, least, most) * CM
        place({ size: next })
        setSize(next)
      },
    }
  })
  const drawing = drag((p) => {
    let last = degrees(g, p)
    let by = 0
    const make = (): Stroke => {
      const { color, size, line } = look
      return { tool: 'path', color, size, points: arc({ ...g, angle: 0 }, g.size, g.angle, by), ...(line && { line }) }
    }
    return {
      move: (q) => {
        const next = degrees(g, q)
        by = clamp(by + ((((next - last) % 360) + 540) % 360) - 180, -360, 360)
        last = next
        preview(make())
        place({ angle: g.angle + by })
      },
      done: () => {
        preview()
        if (Math.abs(by) > 0.5) onDraw(make())
      },
    }
  })

  const name = GEO_NAMES[g.kind].toLowerCase()
  // Pictures stand upright again when the tool is let go. A turned cross would look like a plus.
  const handle = (what: string, icon: IconName, [x, y]: XY, does: object, angle = g.angle) => (
    <g className="geo-handle" role="button" aria-label={what} transform={`translate(${x} ${y}) rotate(${-angle})`} {...does}>
      <title>{what}</title>
      <circle r="27" />
      <svg x="-17" y="-17" width="34" height="34"><Icon name={icon} /></svg>
    </g>
  )
  const parts: Parts = {
    close: (p) => handle(`Close ${name}`, 'close', p, { onClick: () => onChange() }),
    rotate: (p) => handle(`Turn ${name}`, 'restart', p, turning),
    resize: (p) => handle(`Resize ${name}`, 'resize', p, sizing, 0),
    pencil: (p) => handle('Draw with compass', 'pen', p, drawing),
  }
  return (
    <div className="geo" data-geo={g.kind} ref={box} style={{ transform: placeOf(g) }}>
      <svg>{shapeOf({ ...g, size }, name, writing, look.color, moving, parts)}</svg>
      <b className="geo-label" ref={label} style={{ transform: labelPlace({ ...g, size }) }}><i>{labelOf({ ...g, size })}</i></b>
    </div>
  )
}

const pointIn = (space: DOMRect, e: PointerEvent): XY =>
  [((e.clientX - space.left) / space.width) * SLIDE_W, ((e.clientY - space.top) / space.height) * SLIDE_H]

type Parts = Record<'close' | 'rotate' | 'resize' | 'pencil', (p: XY) => ReactNode>

/** The picture of a tool, before it is moved and turned. */
function shapeOf(g: Geo, name: string, writing: boolean, color: string, moving: object, { close, rotate, resize, pencil }: Parts): ReactNode {
  if (g.kind === 'compass') return compass(g.size, name, color, moving, { close, rotate, resize, pencil })
  let body: string
  let grip: string
  let marks: ReactNode
  let handles: ReactNode
  if (g.kind === 'protractor') {
    const r = g.size
    const [inner, half] = [r - EDGE_IN, Math.sqrt((r - EDGE_IN) ** 2 - EDGE_IN ** 2)]
    body = `M${-r} 0A${r} ${r} 0 0 1 ${r} 0Z`
    grip = `M${-half} ${-EDGE_IN}A${inner} ${inner} 0 0 1 ${half} ${-EDGE_IN}Z`
    marks = <DegreeMarks r={r} />
    const spot = (a: number) => turn(r * 0.6, 0, -a)
    handles = <>{rotate(spot(28))}{resize(spot(90))}{close(spot(152))}</>
  } else {
    const corners = cornersOf(g)
    body = `M${corners.map((c) => c.join(' ')).join('L')}Z`
    if (g.kind === 'ruler') {
      const w = g.size
      grip = `M${-RULER_PAD} ${EDGE_IN}H${w + RULER_PAD}V${RULER_H - EDGE_IN}H${-RULER_PAD}Z`
      marks = <CmMarks length={w} />
      handles = <>{close([22, 84])}{resize([w - 90, 84])}{rotate([w - 22, 84])}</>
    } else {
      const [a, b] = legsOf(g)
      // Draw the triangle in towards the middle of its inner circle.
      const r = (a + b - Math.hypot(a, b)) / 2
      const pull = (r - EDGE_IN) / r
      grip = `M${corners.map(([x, y]) => `${r + (x - r) * pull} ${-r + (y + r) * pull}`).join('L')}Z`
      marks = <><CmMarks length={a} up /><CmMarks length={b} up side /></>
      handles = <>{close([88, -84])}{rotate([a * 0.46, -84])}{resize([88, -84 - Math.max(66, b * 0.18)])}</>
    }
  }
  return (
    <>
      <path className="geo-body" d={body} />
      <path className="geo-grip" d={writing ? grip : body} aria-label={`Move ${name}`} {...moving} />
      {marks}
      {handles}
    </>
  )
}

/** Millimetre marks from 0. `side` runs them up the left edge, `up` draws them above the line. */
const CmMarks = memo(({ length, up, side }: { length: number; up?: boolean; side?: boolean }) => {
  const count = Math.floor(length / (CM / 10) + 0.001)
  let d = ''
  const numbers: ReactNode[] = []
  for (let i = 0; i <= count; i++) {
    const long = i % 10 === 0 ? 24 : i % 5 === 0 ? 17 : 10
    const at = round((i * CM) / 10)
    d += side ? `M0 ${-at}h${long}` : `M${at} 0v${up ? -long : long}`
    // Near the ends of a set square the numbers would run over its edges.
    if (i % 10 === 0 && (!up || (i > 0 && at < length - CM * (side ? 0.9 : 1.6)))) {
      numbers.push(<text key={i} x={side ? 38 : at} y={side ? -at : up ? -38 : 40}>{i / 10}</text>)
    }
  }
  return <g className="geo-marks"><path d={d} />{numbers}</g>
})

const DegreeMarks = memo(({ r }: { r: number }) => {
  let d = ''
  const numbers: ReactNode[] = []
  for (let a = 0; a <= 180; a++) {
    const [x, y] = turn(1, 0, -a)
    const long = a % 10 === 0 ? 24 : a % 5 === 0 ? 17 : 10
    d += `M${round(x * r)} ${round(y * r)}L${round(x * (r - long))} ${round(y * (r - long))}`
    if (a % 10 === 0 && a > 0 && a < 180) {
      const text = (far: number, value: number, quiet = false) => (
        <text key={`${a}${quiet}`} className={quiet ? 'quiet-mark' : undefined} transform={`translate(${round(x * far)} ${round(y * far)}) rotate(${90 - a})`}>{value}</text>
      )
      numbers.push(text(r - 40, a), text(r - 66, 180 - a, true))
    }
  }
  return <g className="geo-marks"><path d={`${d}M0 0v-26M-14 0h28M0 ${-r * 0.42}V${-r * 0.5}`} />{numbers}</g>
})

/** The needle stands at 0,0 and the pencil at the end of the opening. */
function compass(r: number, name: string, color: string, moving: object, { close, rotate, resize, pencil }: Parts): ReactNode {
  const leg = Math.max(340, r * 0.62)
  const top: XY = [r / 2, -Math.sqrt(leg ** 2 - (r / 2) ** 2)]
  // A point part of the way up one of the legs, moved outwards so that buttons do not cover each other.
  const on = (foot: number, part: number, out = 0): XY => [foot + (top[0] - foot) * part + out, top[1] * part]
  const legs = `M0 0L${top.join(' ')}L${r} 0`
  return (
    <>
      <path className="geo-leg" d={legs} />
      <path className="geo-leg-inner" d={legs} />
      <path className="geo-grip" d={`${legs}Z`} aria-label={`Move ${name}`} {...moving} />
      <path className="geo-needle" d="M-14 0h28M0 -14v28" />
      <circle className="geo-needle" r="5" />
      <circle cx={r} r="7" fill={color} stroke="#17231f" strokeWidth="2" />
      {rotate(top)}
      {close(on(0, 0.45, -24))}
      {resize(on(r, 0.62, 24))}
      {pencil(on(r, 0.28, 34))}
    </>
  )
}
