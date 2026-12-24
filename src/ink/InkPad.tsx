import { useEffect, useRef, useState } from 'react'
import { SLIDE_H, SLIDE_W } from '../stage/styles'
import { InkLayer } from './InkLayer'
import { HIGHLIGHT_OPACITY, pathOf, type Point, type Stroke, type Tool, touches, widthOf } from './strokes'

export type Mode = 'pointer' | 'eraser' | 'laser' | Tool

interface Props {
  mode: Mode
  color: string
  size: number
  /** Let fingers write even after a real pen was used. */
  fingers: boolean
  strokes: Stroke[]
  onChange: (strokes: Stroke[]) => void
  onPen: () => void
}

const ERASER = 22
const TRAIL_MS = 450
const PEN_ERASER_BUTTON = 32

/** Shows the writing on a slide and takes new strokes. */
export function InkPad({ mode, color, size, fingers, strokes, onChange, onPen }: Props) {
  const pad = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [erased, setErased] = useState<Set<Stroke>>()
  const latest = useRef({ mode, color, size, fingers, strokes, onChange, onPen })
  latest.current = { mode, color, size, fingers, strokes, onChange, onPen }

  useEffect(() => {
    const el = pad.current!
    const ctx = canvas.current!.getContext('2d')!
    let active: { id: number; type: string; stroke?: Stroke; gone?: Set<Stroke>; last: Point } | undefined
    let penSeen = false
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
      if (active?.gone) {
        ctx.beginPath()
        ctx.arc(active.last[0], active.last[1], ERASER, 0, 7)
        Object.assign(ctx, { strokeStyle: '#888', lineWidth: 3 })
        ctx.stroke()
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
      const hit = latest.current.strokes.filter((s) => !a.gone!.has(s) && touches(s, a.last, to, ERASER))
      if (!hit.length) return
      hit.forEach((s) => a.gone!.add(s))
      setErased(new Set(a.gone))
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
        setErased(undefined)
      }
      el.setPointerCapture(e.pointerId)
      const p = pointOf(e)
      active = { id: e.pointerId, type: e.pointerType, last: p }
      if (now.mode === 'eraser' || e.buttons & PEN_ERASER_BUTTON) {
        active.gone = new Set()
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
      if (active?.id !== e.pointerId) return
      const all = e.getCoalescedEvents?.() ?? []
      for (const one of all.length ? all : [e]) {
        const p = pointOf(one)
        if (active.gone) erase(p)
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
      const { stroke, gone } = active
      active = undefined
      const { strokes: now, onChange: change } = latest.current
      if (gone?.size) change(now.filter((s) => !gone.has(s)))
      setErased(undefined)
      const dot = stroke && stroke.points.length === 1
      if (stroke && !(dot && !['pen', 'highlighter'].includes(stroke.tool))) change([...now, stroke])
      redraw()
    }
    const cancel = (e: PointerEvent) => {
      if (active?.id !== e.pointerId) return
      active = undefined
      setErased(undefined)
      redraw()
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', cancel)
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', cancel)
    }
  }, [])

  return (
    <div className="ink-pad" data-mode={mode} ref={pad} onContextMenu={(e) => mode !== 'pointer' && e.preventDefault()}>
      <InkLayer strokes={strokes} hidden={erased} />
      <canvas ref={canvas} />
    </div>
  )
}
