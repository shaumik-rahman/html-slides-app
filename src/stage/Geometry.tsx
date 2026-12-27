import { type PointerEvent, type ReactNode, useRef, useState } from 'react'
import { turn } from '../editor/geometry'
import type { Guide, Look } from '../ink/InkPad'
import { lookOf, pathOf, type Point, type Stroke } from '../ink/strokes'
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
export function Geometry({ tools, writing, look, onChange, onDraw }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const grab = useRef<{ id: number; move: (p: XY) => void; done?: () => void }>(undefined)
  const [drawn, setDrawn] = useState<Stroke>()

  const at = (e: PointerEvent): XY => {
    const box = svg.current!.getBoundingClientRect()
    return [((e.clientX - box.left) / box.width) * SLIDE_W, ((e.clientY - box.top) / box.height) * SLIDE_H]
  }
  /** What makes a part of a tool react to dragging. */
  const drag = (start: (p: XY) => { move: (p: XY) => void; done?: () => void }) => ({
    onPointerDown: (e: PointerEvent) => {
      if (e.button || (grab.current && !e.isPrimary)) return
      e.currentTarget.setPointerCapture(e.pointerId)
      grab.current = { id: e.pointerId, ...start(at(e)) }
    },
    onPointerMove: (e: PointerEvent) => { if (grab.current?.id === e.pointerId) grab.current.move(at(e)) },
    onLostPointerCapture: (e: PointerEvent) => {
      if (grab.current?.id !== e.pointerId) return
      const { done } = grab.current
      grab.current = undefined
      done?.()
    },
  })
  const set = (g: Geo, change: Partial<Geo>) => onChange(tools.map((t) => (t.kind === g.kind ? { ...t, ...change } : t)))
  const clamp = (v: number, least: number, most: number) => Math.max(least, Math.min(most, v))
  const degrees = (g: Geo, [x, y]: XY) => (Math.atan2(y - g.y, x - g.x) * 180) / Math.PI

  const moving = (g: Geo) => drag(([x, y]) => ({
    move: ([a, b]) => set(g, { x: clamp(g.x + a - x, 0, SLIDE_W), y: clamp(g.y + b - y, 0, SLIDE_H) }),
  }))
  const turning = (g: Geo) => drag((p) => ({
    move: (q) => {
      const raw = g.angle + degrees(g, q) - degrees(g, p)
      const step = Math.round(raw / 15) * 15
      set(g, { angle: (((Math.abs(raw - step) < 2 ? step : Math.round(raw)) % 360) + 360) % 360 })
    },
  }))
  const sizing = (g: Geo) => drag((p) => {
    const away = ([x, y]: XY) => Math.hypot(x - g.x, y - g.y)
    // A handle that sits part of the way out moves less than the end of the tool.
    const rate = g.kind === 'ruler' || g.kind === 'compass' ? 1 : g.size / away(p)
    const [least, most] = LIMITS[g.kind]
    const step = g.kind === 'compass' ? 0.1 : 0.5
    return { move: (q) => set(g, { size: clamp(Math.round((g.size + (away(q) - away(p)) * rate) / CM / step) * step, least, most) * CM }) }
  })
  const drawing = (g: Geo) => drag((p) => {
    let last = degrees(g, p)
    let by = 0
    const make = (): Stroke => {
      const { color, size, line } = look
      return { tool: 'path', color, size, points: arc({ ...g, angle: 0 }, g.size, g.angle, by), ...(line && { line }) }
    }
    return {
      move: (q) => {
        const now = degrees(g, q)
        by = clamp(by + ((((now - last) % 360) + 540) % 360) - 180, -360, 360)
        last = now
        setDrawn(make())
        set(g, { angle: g.angle + by })
      },
      done: () => {
        setDrawn(undefined)
        if (Math.abs(by) > 0.5) onDraw(make())
      },
    }
  })

  const handle = (name: string, icon: IconName, [x, y]: XY, does: object, angle = 0) => (
    <g className="geo-handle" role="button" aria-label={name} transform={`translate(${x} ${y}) rotate(${-angle})`} {...does}>
      <title>{name}</title>
      <circle r="27" />
      <svg x="-17" y="-17" width="34" height="34"><Icon name={icon} /></svg>
    </g>
  )
  const closing = (g: Geo) => ({ onClick: () => onChange(tools.filter((t) => t !== g)) })

  const draw = (g: Geo) => {
    const name = GEO_NAMES[g.kind].toLowerCase()
    const close = (p: XY) => handle(`Close ${name}`, 'close', p, closing(g), g.angle)
    const rotate = (p: XY) => handle(`Turn ${name}`, 'restart', p, turning(g), g.angle)
    const resize = (p: XY) => handle(`Resize ${name}`, 'resize', p, sizing(g))
    // Tools turn clockwise on screen, but angles in class count the other way.
    const label = ([x, y]: XY, text = `${Math.round((360 - g.angle) % 360)}°`) => (
      <text className="geo-label" transform={`translate(${x} ${y}) rotate(${-g.angle})`}>{text}</text>
    )
    if (g.kind === 'compass') return <Compass g={g} name={name} color={look.color} moving={moving(g)} drawing={drawing(g)} rotate={rotate} resize={resize} close={close} label={label} handle={handle} />
    let body: string
    let grip: string
    let marks: ReactNode
    let parts: ReactNode
    if (g.kind === 'protractor') {
      const r = g.size
      const [inner, half] = [r - EDGE_IN, Math.sqrt((r - EDGE_IN) ** 2 - EDGE_IN ** 2)]
      body = `M${-r} 0A${r} ${r} 0 0 1 ${r} 0Z`
      grip = `M${-half} ${-EDGE_IN}A${inner} ${inner} 0 0 1 ${half} ${-EDGE_IN}Z`
      marks = <DegreeMarks r={r} />
      const spot = (a: number): XY => { const [x, y] = turn(r * 0.6, 0, -a); return [x, y] }
      parts = <>{rotate(spot(28))}{resize(spot(90))}{close(spot(152))}{label([0, -72])}</>
    } else {
      const corners = cornersOf(g)
      body = `M${corners.map((c) => c.join(' ')).join('L')}Z`
      if (g.kind === 'ruler') {
        const w = g.size
        grip = `M${-RULER_PAD} ${EDGE_IN}H${w + RULER_PAD}V${RULER_H - EDGE_IN}H${-RULER_PAD}Z`
        marks = <CmMarks length={w} />
        parts = <>{close([22, 84])}{label([w / 2, 86])}{resize([w - 90, 84])}{rotate([w - 22, 84])}</>
      } else {
        const [a, b] = legsOf(g)
        // Draw the triangle in towards the middle of its inner circle.
        const r = (a + b - Math.hypot(a, b)) / 2
        const pull = (r - EDGE_IN) / r
        grip = `M${corners.map(([x, y]) => `${r + (x - r) * pull} ${-r + (y + r) * pull}`).join('L')}Z`
        marks = <><CmMarks length={a} up /><CmMarks length={b} up side /></>
        parts = <>{close([88, -84])}{label([a * 0.3, -84])}{rotate([a * 0.46, -84])}{resize([88, -84 - Math.max(66, b * 0.18)])}</>
      }
    }
    return (
      <>
        <path className="geo-body" d={body} />
        <path className="geo-grip" d={writing ? grip : body} aria-label={`Move ${name}`} {...moving(g)} />
        {marks}
        {parts}
      </>
    )
  }

  return (
    <svg className="geometry" viewBox={`0 0 ${SLIDE_W} ${SLIDE_H}`} ref={svg}>
      {drawn && <path d={pathOf(drawn)} {...lookOf(drawn)} />}
      {tools.map((g) => <g key={g.kind} data-geo={g.kind} transform={`translate(${g.x} ${g.y}) rotate(${g.angle})`}>{draw(g)}</g>)}
    </svg>
  )
}

/** Millimetre marks from 0. `side` runs them up the left edge, `up` draws them above the line. */
function CmMarks({ length, up, side }: { length: number; up?: boolean; side?: boolean }) {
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
}

function DegreeMarks({ r }: { r: number }) {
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
}

interface CompassProps {
  g: Geo
  name: string
  color: string
  moving: object
  drawing: object
  rotate: (p: XY) => ReactNode
  resize: (p: XY) => ReactNode
  close: (p: XY) => ReactNode
  label: (p: XY, text: string) => ReactNode
  handle: (name: string, icon: IconName, p: XY, does: object, angle?: number) => ReactNode
}

/** The needle stands at 0,0 and the pencil at the end of the opening. */
function Compass({ g, name, color, moving, drawing, rotate, resize, close, label, handle }: CompassProps) {
  const r = g.size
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
      {handle('Draw with compass', 'pen', on(r, 0.28, 34), drawing, g.angle)}
      {label([r / 2, 34], `${(r / CM).toFixed(1)} cm`)}
    </>
  )
}
