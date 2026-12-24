import { useEffect, useRef, useState } from 'react'
import { SLIDE_H, SLIDE_W } from '../stage/styles'
import { InkLayer } from './InkLayer'
import { cut, HIGHLIGHT_OPACITY, pathOf, type Point, type Stroke, type Tool, touches, widthOf } from './strokes'

export type Mode = 'pointer' | 'eraser' | 'laser' | Exclude<Tool, 'path'>
/** `whole` rubs out a complete stroke at a touch; otherwise only what is under the eraser goes. */
export interface Eraser { whole: boolean; radius: number }

interface Props {
  mode: Mode
  color: string
  size: number
  eraser: Eraser
  /** Let fingers write even after a real pen was used. */
  fingers: boolean
  strokes: Stroke[]
  onChange: (strokes: Stroke[]) => void
  onPen: () => void
}

const TRAIL_MS = 450
const PEN_ERASER_BUTTON = 32

/** Shows the writing on a slide and takes new strokes. */
export function InkPad({ mode, color, size, eraser, fingers, strokes, onChange, onPen }: Props) {
  const pad = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  /** The writing as it is while the eraser is down. */
  const [draft, setDraft] = useState<Stroke[]>()
  const latest = useRef({ mode, color, size, eraser, fingers, strokes, onChange, onPen })
  latest.current = { mode, color, size, eraser, fingers, strokes, onChange, onPen }

  useEffect(() => {
    const el = pad.current!
    const ctx = canvas.current!.getContext('2d')!
    let active: { id: number; type: string; stroke?: Stroke; left?: Stroke[]; last: Point } | undefined
    let penSeen = false
    /** Where the eraser hovers, to show its size. */
    let hover: Point | undefined
    let trail: { at: number; p: Point }[] = []
    let frame = 0

    const pointOf = (e: PointerEvent): Point => {
      const box = el.getBoundingClientRect()
      const round = (v: number) => Math.round(v * 100) / 100
      return [
        round(((e.clientX - box.left) / box.width) * SLIDE_W),
        round(((e.clientY - box.top) / box.height) * SLIDE_H),
        round(e.pressure),
      ]
    }
    const paint = () => {
      frame = 0
      const { width } = el.getBoundingClientRect()
      const wide = Math.round(width * devicePixelRatio)
      const high = Math.round((wide * SLIDE_H) / SLIDE_W)
      if (ctx.canvas.width !== wide || ctx.canvas.height !== high) Object.assign(ctx.canvas, { width: wide, height: high })
      ctx.setTransform(wide / SLIDE_W, 0, 0, wide / SLIDE_W, 0, 0)
      ctx.clearRect(0, 0, SLIDE_W, SLIDE_H)
      const s = active?.stroke
      if (s) {
        const path = new Path2D(pathOf(s, false))
        ctx.globalAlpha = s.tool === 'highlighter' ? HIGHLIGHT_OPACITY : 1
        if (s.tool === 'pen') {
          ctx.fillStyle = s.color
          ctx.fill(path)
        } else {
          Object.assign(ctx, { strokeStyle: s.color, lineWidth: widthOf(s), lineCap: 'round', lineJoin: 'round' })
          ctx.stroke(path)
        }
        ctx.globalAlpha = 1
      }
      const ring = active ? active.left && active.last : hover
      if (ring) {
        ctx.beginPath()
        ctx.arc(ring[0], ring[1], latest.current.eraser.radius, 0, 7)
        // Dark and light together show on any slide.
        for (const [strokeStyle, lineWidth] of [['#000a', 6], ['#fff', 2.5]]) {
          Object.assign(ctx, { strokeStyle, lineWidth })
          ctx.stroke()
        }
      }
      const now = performance.now()
      trail = trail.filter((t) => now - t.at < TRAIL_MS)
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

    const ignored = (e: PointerEvent) => e.pointerType === 'touch' && penSeen && !latest.current.fingers
    const erase = (to: Point) => {
      const a = active!
      const { whole, radius } = latest.current.eraser
      const left = whole
        ? a.left!.filter((s) => !touches(s, a.last, to, radius))
        : a.left!.flatMap((s) => cut(s, a.last, to, radius))
      if (left.length === a.left!.length && left.every((s, i) => s === a.left![i])) return
      a.left = left
      setDraft(left)
    }
    const down = (e: PointerEvent) => {
      const now = latest.current
      if (now.mode === 'pointer') return
      e.preventDefault()
      if (e.pointerType === 'pen' && !penSeen) {
        penSeen = true
        now.onPen()
      }
      if (ignored(e) || (e.pointerType === 'mouse' && e.button !== 0)) return
      if (active) {
        // A palm often lands before the pen. The pen wins.
        if (!(e.pointerType === 'pen' && active.type === 'touch')) return
        active = undefined
        setDraft(undefined)
      }
      el.setPointerCapture(e.pointerId)
      const p = pointOf(e)
      active = { id: e.pointerId, type: e.pointerType, last: p }
      if (now.mode === 'eraser' || e.buttons & PEN_ERASER_BUTTON) {
        active.left = now.strokes
        erase(p)
      } else if (now.mode !== 'laser') {
        const real = e.pointerType === 'pen' && e.pressure > 0 && e.pressure !== 0.5
        active.stroke = { tool: now.mode, color: now.color, size: now.size, points: [p], ...(real && { pressure: true }) }
      }
      redraw()
    }
    const move = (e: PointerEvent) => {
      if (latest.current.mode === 'laser' && !ignored(e) && (!active || active.id === e.pointerId)) {
        trail.push({ at: performance.now(), p: pointOf(e) })
        redraw()
      }
      if (latest.current.mode === 'eraser' && !active && !ignored(e)) { hover = pointOf(e); redraw() }
      if (active?.id !== e.pointerId) return
      const all = e.getCoalescedEvents?.() ?? []
      for (const one of all.length ? all : [e]) {
        const p = pointOf(one)
        if (active.left) erase(p)
        else if (active.stroke) {
          const { tool, points } = active.stroke
          if (tool !== 'pen' && tool !== 'highlighter') active.stroke.points = [points[0], p]
          else if (Math.hypot(p[0] - active.last[0], p[1] - active.last[1]) < 0.8) continue
          else points.push(p)
        }
        active.last = p
      }
      redraw()
    }
    const up = (e: PointerEvent) => {
      if (active?.id !== e.pointerId) return
      const { stroke, left, last, type } = active
      active = undefined
      hover = left && type !== 'touch' ? last : undefined
      const { strokes: now, onChange: change } = latest.current
      if (left && left !== now) change(left)
      setDraft(undefined)
      const dot = stroke && stroke.points.length === 1
      if (stroke && !(dot && !['pen', 'highlighter'].includes(stroke.tool))) change([...now, stroke])
      redraw()
    }
    const cancel = (e: PointerEvent) => {
      if (active?.id !== e.pointerId) return
      active = undefined
      setDraft(undefined)
      redraw()
    }
    const leave = () => { hover = undefined; redraw() }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', cancel)
    el.addEventListener('pointerleave', leave)
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', cancel)
      el.removeEventListener('pointerleave', leave)
    }
  }, [])

  return (
    <div className="ink-pad" data-mode={mode} ref={pad} onContextMenu={(e) => mode !== 'pointer' && e.preventDefault()}>
      <InkLayer strokes={draft ?? strokes} />
      <canvas ref={canvas} />
    </div>
  )
}
