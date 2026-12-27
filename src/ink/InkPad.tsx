import { useEffect, useRef, useState } from 'react'
import { SLIDE_H, SLIDE_W } from '../stage/styles'
import { InkLayer } from './InkLayer'
import { cut, dashesOf, HIGHLIGHT_OPACITY, type LineType, pathOf, type Point, type Stroke, type Tool, touches, widthOf } from './strokes'

export type Mode = 'pointer' | 'eraser' | 'laser' | 'pencil' | Exclude<Tool, 'path'>
/** `whole` rubs out a complete stroke at a touch; otherwise only what is under the eraser goes. */
export interface Eraser { whole: boolean; radius: number }
export interface Look { color: string; size: number; line?: LineType }
/** Follows the edge of a ruler or protractor: the line drawn so far, for where the pen is now. */
export type Guide = (p: Point) => { points: Point[]; round?: boolean }

interface Props {
  mode: Mode
  look: Look
  eraser: Eraser
  /** Let fingers write even while a real pen is in use. */
  fingers: boolean
  /** A touch at least this wide, in slide pixels, is a palm. 0 turns palms off. */
  palm: number
  /** The edge to draw along, if a line of this width that starts here is next to one. */
  guide?: (p: Point, width: number) => Guide | undefined
  strokes: Stroke[]
  onChange: (strokes: Stroke[]) => void
  onPen: () => void
  /** The pen or a palm went down, or everything is up again. */
  onBusy?: (busy: boolean) => void
}

const TRAIL_MS = 450
const PEN_ERASER_BUTTON = 32
/** The line being drawn is shown at this width at most. More would hold up a 4K board. */
const CANVAS_MAX = 1920
/** For this long after a pen was near, a touch is taken for the hand that holds it. */
const PEN_NEAR_MS = 3000
/** A palm often starts as a small touch and grows. */
const PALM_GROWS_MS = 300
/** A palm that only rests moves less than this. */
const PALM_REST = 40
/** Boards that do not tell the size of a touch report a palm as several close together. */
const PALM_POINTS = 3
const PALM_SPREAD = 280
const PALM_RADIUS = [45, 150]

interface Rub { left: Stroke[]; last: Point }

/** Shows the writing on a slide and takes new strokes. */
export function InkPad(props: Props) {
  const { mode, strokes } = props
  const pad = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  /** The writing as it is while the eraser is down. */
  const [draft, setDraft] = useState<Stroke[]>()
  const latest = useRef(props)
  latest.current = props

  useEffect(() => {
    const el = pad.current!
    const ctx = canvas.current!.getContext('2d')!
    let active: { id: number; type: string; at: number; stroke?: Stroke; guide?: Guide; rub?: Rub; last: Point } | undefined
    /** A hand on the board. `rests` means that it only lies there while the pen writes. */
    let palm: { ids: Set<number>; from: Point; radius: number; rests: boolean; rub?: Rub } | undefined
    const fingersDown = new Map<number, { p: Point; size: number }>()
    let penSeen = false
    let penAt = -Infinity
    /** Where the eraser hovers, to show its size. */
    let hover: Point | undefined
    let trail: { at: number; p: Point }[] = []
    let frame = 0
    let busy = false

    const tellBusy = () => {
      const now = !!active || !!palm?.rub
      if (now !== busy) latest.current.onBusy?.(busy = now)
    }
    const pointOf = (e: PointerEvent): Point => {
      const box = el.getBoundingClientRect()
      const round = (v: number) => Math.round(v * 100) / 100
      return [
        round(((e.clientX - box.left) / box.width) * SLIDE_W),
        round(((e.clientY - box.top) / box.height) * SLIDE_H),
        round(e.pressure),
      ]
    }
    const sizeOf = (e: PointerEvent) => (Math.max(e.width, e.height) * SLIDE_W) / el.getBoundingClientRect().width

    const paint = () => {
      frame = 0
      const s = active?.stroke
      const { radius } = latest.current.eraser
      const ring = palm?.rub ? { p: palm.rub.last, r: palm.radius } : active ? active.rub && { p: active.last, r: radius } : hover && { p: hover, r: radius }
      const now = performance.now()
      trail = trail.filter((t) => now - t.at < TRAIL_MS)
      // Even an empty canvas costs time when it lies over a moving simulation.
      ctx.canvas.hidden = !s && !ring && !trail.length
      if (ctx.canvas.hidden) return
      const wide = Math.min(CANVAS_MAX, Math.round(el.getBoundingClientRect().width * devicePixelRatio))
      const high = Math.round((wide * SLIDE_H) / SLIDE_W)
      if (ctx.canvas.width !== wide || ctx.canvas.height !== high) Object.assign(ctx.canvas, { width: wide, height: high })
      ctx.setTransform(wide / SLIDE_W, 0, 0, wide / SLIDE_W, 0, 0)
      ctx.clearRect(0, 0, SLIDE_W, SLIDE_H)
      if (s) {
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
      if (ring) {
        ctx.beginPath()
        ctx.arc(ring.p[0], ring.p[1], ring.r, 0, 7)
        // Dark and light together show on any slide.
        for (const [strokeStyle, lineWidth] of [['#000a', 6], ['#fff', 2.5]]) {
          Object.assign(ctx, { strokeStyle, lineWidth })
          ctx.stroke()
        }
      }
      trail.forEach(({ at, p }, i) => {
        const fresh = 1 - (now - at) / TRAIL_MS
        ctx.beginPath()
        ctx.moveTo(...((trail[i - 1]?.p ?? p).slice(0, 2) as [number, number]))
        ctx.lineTo(p[0], p[1])
        Object.assign(ctx, { strokeStyle: `rgb(255 40 40 / ${fresh})`, lineWidth: 4 + 14 * fresh, lineCap: 'round' })
        ctx.stroke()
      })
      if (trail.length) redraw()
    }
    const redraw = () => { frame ||= requestAnimationFrame(paint) }

    const erase = (rub: Rub, to: Point, { whole, radius }: Eraser) => {
      const left = whole
        ? rub.left.filter((s) => !touches(s, rub.last, to, radius))
        : rub.left.flatMap((s) => cut(s, rub.last, to, radius))
      rub.last = to
      if (left.length === rub.left.length && left.every((s, i) => s === rub.left[i])) return
      rub.left = left
      setDraft(left)
    }
    /** Another stroke may end before React has drawn this one, so the new list is kept at once. */
    const commit = (list: Stroke[]) => {
      latest.current = { ...latest.current, strokes: list }
      latest.current.onChange(list)
    }
    const drop = () => {
      active = undefined
      setDraft(undefined)
    }
    /** Keep what the pen or eraser did. */
    const finish = () => {
      if (!active) return
      const { stroke, rub, last, type } = active
      active = undefined
      hover = rub && type !== 'touch' ? last : undefined
      const now = latest.current.strokes
      if (rub && rub.left !== now) commit(rub.left)
      setDraft(undefined)
      const dot = stroke && stroke.points.length === 1
      if (stroke && !(dot && !['pen', 'highlighter'].includes(stroke.tool))) commit([...now, stroke])
    }

    /** The touches that make a palm together with this one, if it is one. */
    const palmAt = (id: number): number[] | undefined => {
      const { palm: limit, mode } = latest.current
      const one = fingersDown.get(id)
      if (!limit || !one || mode === 'laser') return
      const near = [...fingersDown].filter(([, t]) => Math.hypot(t.p[0] - one.p[0], t.p[1] - one.p[1]) < PALM_SPREAD)
      if (near.length >= PALM_POINTS) return near.map(([i]) => i)
      return one.size >= limit ? [id] : undefined
    }
    const placeOf = (ids: Iterable<number>): { p: Point; radius: number } => {
      const all = [...ids].flatMap((i) => fingersDown.get(i) ?? [])
      const mid = (k: 0 | 1) => (Math.min(...all.map((t) => t.p[k])) + Math.max(...all.map((t) => t.p[k]))) / 2
      const p: Point = [mid(0), mid(1), 0]
      const reach = Math.max(...all.map((t) => Math.hypot(t.p[0] - p[0], t.p[1] - p[1]) + t.size / 2))
      return { p, radius: Math.max(PALM_RADIUS[0], Math.min(PALM_RADIUS[1], reach)) }
    }
    const palmDown = (ids: Iterable<number>, rests: boolean, from?: Point) => {
      const { p, radius } = placeOf(ids)
      palm = { ids: new Set(ids), from: from ?? p, radius, rests }
    }
    const palmMove = () => {
      if (!palm || palm.rests) return
      const { p, radius } = placeOf(palm.ids)
      if (!palm.rub && Math.hypot(p[0] - palm.from[0], p[1] - palm.from[1]) < PALM_REST) return
      palm.rub ??= { left: latest.current.strokes, last: palm.from }
      palm.radius = Math.max(palm.radius, radius)
      erase(palm.rub, p, { whole: false, radius: palm.radius })
    }
    const palmUp = (keep: boolean) => {
      const rub = palm?.rub
      palm = undefined
      if (!rub) return
      if (keep && rub.left !== latest.current.strokes) commit(rub.left)
      setDraft(undefined)
    }
    /** True if this touch belongs to a palm, and so must not write. */
    const palmTook = (e: PointerEvent): boolean => {
      const ids = palmAt(e.pointerId)
      if (palm) {
        if (ids && !palm.rests) {
          const all = new Set([...palm.ids, ...ids])
          // The middle of the hand jumps when another part of it lands.
          if (palm.rub) Object.assign(palm, { ids: all }).rub!.last = placeOf(all).p
          else palmDown(all, false)
        }
        if (ids || palm.rub) return true
        palm.rests = true // the hand lies on the board while this point writes
        return false
      }
      if (!ids) return false
      if (active && (ids.includes(active.id) || performance.now() - active.at < PALM_GROWS_MS)) drop()
      palmDown(ids, !!active)
      return true
    }
    /** The hand that holds a real pen must not write or wipe. */
    const ignored = (e: PointerEvent) =>
      e.pointerType === 'touch' && !latest.current.fingers && (active?.type === 'pen' || performance.now() - penAt < PEN_NEAR_MS)

    const down = (e: PointerEvent) => {
      const now = latest.current
      if (now.mode === 'pointer') return
      e.preventDefault()
      // The browser calls the first touch of its kind "primary". If an earlier one still
      // seems to be down, its end was lost, and waiting for it would stop every tool.
      if (e.isPrimary && e.pointerType === 'touch') {
        fingersDown.clear()
        palmUp(true)
      }
      if (active && (active.id === e.pointerId || (e.isPrimary && active.type === e.pointerType))) finish()
      if (e.pointerType === 'pen') {
        penAt = performance.now()
        if (!penSeen) now.onPen()
        penSeen = true
        palmUp(false)
      }
      if (ignored(e) || (e.pointerType === 'mouse' && e.button !== 0)) return tellBusy()
      const p = pointOf(e)
      if (e.pointerType === 'touch') {
        fingersDown.set(e.pointerId, { p, size: sizeOf(e) })
        if (palmTook(e)) {
          redraw()
          return tellBusy()
        }
      }
      if (active) {
        // A palm often lands before the pen. The pen wins.
        if (!(e.pointerType === 'pen' && active.type === 'touch')) return
        drop()
      }
      try { el.setPointerCapture(e.pointerId) } catch { /* it is already gone */ }
      active = { id: e.pointerId, type: e.pointerType, at: performance.now(), last: p }
      if (now.mode === 'eraser' || e.buttons & PEN_ERASER_BUTTON) {
        active.rub = { left: now.strokes, last: p }
        erase(active.rub, p, now.eraser)
      } else if (now.mode !== 'laser') {
        const { color, size, line } = now.look
        const tool = now.mode === 'pencil' ? 'pen' : now.mode
        const real = e.pointerType === 'pen' && e.pressure > 0 && e.pressure !== 0.5
        active.stroke = { tool, color, size, points: [p], ...(real && { pressure: true }), ...(line && tool !== 'highlighter' && { line }) }
        if (tool === 'pen' || tool === 'highlighter' || tool === 'line') active.guide = now.guide?.(p, widthOf(active.stroke))
      }
      redraw()
      tellBusy()
    }
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'pen') penAt = performance.now()
      const { mode, eraser } = latest.current
      if (mode === 'laser' && !ignored(e) && (!active || active.id === e.pointerId)) {
        trail.push({ at: performance.now(), p: pointOf(e) })
        redraw()
      }
      if (mode === 'eraser' && !active && !palm && !ignored(e)) { hover = pointOf(e); redraw() }
      const finger = fingersDown.get(e.pointerId)
      if (finger) {
        finger.p = pointOf(e)
        finger.size = Math.max(finger.size, sizeOf(e))
        if (active?.id === e.pointerId && !palm && performance.now() - active.at < PALM_GROWS_MS) {
          const ids = palmAt(e.pointerId)
          if (ids) {
            const from = active.stroke?.points[0]
            drop()
            palmDown(ids, false, from)
          }
        }
        if (palm?.ids.has(e.pointerId)) {
          palmMove()
          redraw()
          return tellBusy()
        }
      }
      if (active?.id !== e.pointerId) return
      const all = e.getCoalescedEvents?.() ?? []
      for (const one of all.length ? all : [e]) {
        const p = pointOf(one)
        if (active.rub) erase(active.rub, p, eraser)
        else if (active.stroke && active.guide) {
          const { points, round } = active.guide(p)
          active.stroke.points = points
          if (active.stroke.tool !== 'highlighter') active.stroke.tool = round ? 'path' : 'line'
        } else if (active.stroke) {
          const { tool, points } = active.stroke
          if (tool !== 'pen' && tool !== 'highlighter') active.stroke.points = [points[0], p]
          else if (Math.hypot(p[0] - active.last[0], p[1] - active.last[1]) < 0.8) continue
          else points.push(p)
        }
        active.last = p
      }
      redraw()
    }
    const end = (e: PointerEvent, keep: boolean) => {
      fingersDown.delete(e.pointerId)
      if (palm?.ids.delete(e.pointerId)) {
        if (!palm.ids.size) palmUp(true)
        else if (palm.rub) palm.rub.last = placeOf(palm.ids).p
      }
      if (active?.id === e.pointerId) {
        if (keep) finish()
        else drop()
      }
      redraw()
      tellBusy()
    }
    const on: Record<string, (e: PointerEvent) => void> = {
      pointerdown: down,
      pointermove: move,
      pointerup: (e) => end(e, true),
      pointercancel: (e) => end(e, false),
      // Comes after every end, and also when the browser takes the pointer away without one.
      lostpointercapture: (e) => end(e, true),
      pointerleave: () => { hover = undefined; redraw() },
    }
    for (const name in on) el.addEventListener(name, on[name] as EventListener)
    redraw()
    return () => {
      cancelAnimationFrame(frame)
      if (busy) latest.current.onBusy?.(false)
      for (const name in on) el.removeEventListener(name, on[name] as EventListener)
    }
  }, [])

  return (
    <div className="ink-pad" data-mode={mode} ref={pad} onContextMenu={(e) => mode !== 'pointer' && e.preventDefault()}>
      <InkLayer strokes={draft ?? strokes} />
      <canvas ref={canvas} hidden />
    </div>
  )
}
