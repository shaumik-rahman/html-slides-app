import { type PointerEvent, type ReactNode, useEffect, useMemo, useRef } from 'react'
import { hold } from '../stage/swipe'
import { SLIDE_H, SLIDE_W } from '../stage/styles'
import { Icon, type IconName } from '../ui'
import { InkLayer } from './InkLayer'
import { type Area, join, liveCanvas } from './live'
import { boxOf, type Change, changed, limits, strokeAt, strokesIn } from './select'
import type { Point, Stroke } from './strokes'

interface Props {
  strokes: Stroke[]
  picked: Stroke[]
  onPick: (strokes: Stroke[]) => void
  /** `next` holds the new form of each stroke in `picked`, in the same order. */
  onChange: (next: Stroke[]) => void
  /** Buttons for what is selected. */
  children?: ReactNode
}

/** A finger is wide: a stroke this near to a tap, in slide pixels, is meant. */
const REACH = 22
/** Less than this is a tap and not a drag. */
const TREMBLE = 8
/** A selection is shown at least this large, so that its handles do not cover each other. */
const LEAST = 130
const MENU: [number, number] = [470, 84]
const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]] as const
const STILL: Change = { at: [0, 0], x: 0, y: 0, angle: 0, scale: 1 }

const around = ([x, y]: Point): Area => [x - 4, y - 4, x + 4, y + 4]
const clamp = (v: number, least: number, most: number) => Math.max(least, Math.min(most, v))
const frameOf = (strokes: Stroke[]): Area => {
  const [l, t, r, b] = boxOf(strokes)
  const [w, h] = [Math.max(0, LEAST - (r - l)) / 2 + 6, Math.max(0, LEAST - (b - t)) / 2 + 6]
  return [l - w, t - h, r + w, b + h]
}

/**
 * Picks writing by a tap or a line drawn around it. What is picked is a layer of
 * its own: while it is dragged only that layer moves, and nothing is drawn again.
 */
export function Selection({ strokes, picked, onPick, onChange, children }: Props) {
  const pad = useRef<HTMLDivElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const loop = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ id: number; add?: (p: Point) => void; move: (p: Point) => void; end: (keep: boolean) => void; last?: Point; frame: number; space: DOMRect }>(undefined)
  const frame = useMemo(() => (picked.length ? frameOf(picked) : undefined), [picked])

  const version = useRef(0)
  const key = useMemo(() => ++version.current, [picked])
  useEffect(() => hold.watch((on) => { if (on && drag.current) finishNow.current(drag.current.id, false) }), [])
  useEffect(() => () => cancelAnimationFrame(drag.current?.frame ?? 0), [])

  const pointOf = (e: PointerEvent, space: DOMRect): Point =>
    [((e.clientX - space.left) / space.width) * SLIDE_W, ((e.clientY - space.top) / space.height) * SLIDE_H, 0.5]
  const show = (c: Change) => {
    const [l, t] = frame!
    Object.assign(layer.current!.style, {
      transformOrigin: `${c.at[0] - l}px ${c.at[1] - t}px`,
      transform: `translate(${l + c.x}px, ${t + c.y}px) rotate(${c.angle}deg) scale(${c.scale})`,
    })
  }

  /** Move, turn or resize what is picked. `to` gives the change for where the finger is now. */
  const change = (to: (p: Point) => Change, tap?: () => void) => {
    let now = STILL
    return {
      move: (p: Point) => {
        now = to(p)
        pad.current!.dataset.busy = 'true'
        show(now)
      },
      end: (keep: boolean) => {
        delete pad.current!.dataset.busy
        const moved = now.x || now.y || now.angle || now.scale !== 1
        if (keep && moved) onChange(picked.map((s) => changed(s, now)))
        else {
          show(STILL)
          if (keep) tap?.()
        }
      },
    }
  }
  const lasso = (from: Point) => {
    const points = [from]
    const live = liveCanvas(loop.current!)
    let area: Area | undefined
    return {
      // Every point counts here, also those between two frames.
      add: (p: Point) => {
        points.push(p)
        area = join(area ?? around(from), around(p))
      },
      move: () => {
        live.show(pad.current!, area, (ctx) => {
          ctx.beginPath()
          for (const [x, y] of points) ctx.lineTo(x, y)
          Object.assign(ctx, { strokeStyle: '#3a86ff', lineWidth: 4, lineJoin: 'round' })
          ctx.setLineDash([12, 9])
          ctx.stroke()
        })
      },
      end: (keep: boolean) => {
        loop.current!.hidden = true
        if (keep) onPick(points.length > 2 ? strokesIn(strokes, points) : tapped(from))
      },
    }
  }
  const tapped = (p: Point) => {
    const hit = strokeAt(strokes, p, REACH)
    return hit ? [hit] : []
  }

  const down = (e: PointerEvent) => {
    if (e.button || hold.on) return
    if (drag.current) {
      if (!e.isPrimary) return
      finish(drag.current.id, false) // the end of the last one was lost
    }
    e.preventDefault()
    const space = pad.current!.getBoundingClientRect()
    const from = pointOf(e, space)
    const away = (p: Point) => Math.hypot(p[0] - from[0], p[1] - from[1])
    const grip = (e.target as Element).closest<HTMLElement>('[data-grip]')?.dataset.grip
    let started = !!grip
    let does: { add?: (p: Point) => void; move: (p: Point) => void; end: (keep: boolean) => void }
    if (frame && grip === 'turn') {
      const at: [number, number] = [(frame[0] + frame[2]) / 2, (frame[1] + frame[3]) / 2]
      const angle = (p: Point) => (Math.atan2(p[1] - at[1], p[0] - at[0]) * 180) / Math.PI
      does = change((p) => {
        const raw = (angle(p) - angle(from) + 540) % 360 - 180
        const step = Math.round(raw / 15) * 15
        return { ...STILL, at, angle: Math.abs(raw - step) < 2 ? step : raw }
      })
    } else if (frame && grip) {
      const [i, j] = CORNERS[Number(grip)]
      // The corner across stays where it is.
      const at: [number, number] = [frame[i ? 0 : 2], frame[j ? 1 : 3]]
      const [vx, vy] = [frame[i ? 2 : 0] - at[0], frame[j ? 3 : 1] - at[1]]
      const [least, most] = limits(picked, frame)
      does = change((p) => ({ ...STILL, at, scale: clamp(1 + ((p[0] - from[0]) * vx + (p[1] - from[1]) * vy) / (vx * vx + vy * vy), least, most) }))
    } else if (frame && from[0] > frame[0] && from[0] < frame[2] && from[1] > frame[1] && from[1] < frame[3]) {
      const [mx, my] = [(frame[0] + frame[2]) / 2, (frame[1] + frame[3]) / 2]
      // Its middle stays on the slide, so that it cannot be lost.
      does = change((p) => ({ ...STILL, x: clamp(p[0] - from[0], -mx, SLIDE_W - mx), y: clamp(p[1] - from[1], -my, SLIDE_H - my) }), () => onPick(tapped(from)))
    } else does = lasso(from)
    pad.current!.setPointerCapture(e.pointerId)
    drag.current = {
      id: e.pointerId, frame: 0, space, end: does.end, add: does.add,
      move: (p) => { if (started ||= away(p) > TREMBLE) does.move(p) },
    }
  }
  const move = (e: PointerEvent) => {
    const at = drag.current
    if (at?.id !== e.pointerId) return
    at.last = pointOf(e, at.space)
    at.add?.(at.last)
    at.frame ||= requestAnimationFrame(() => { at.frame = 0; at.move(at.last!) })
  }
  const finish = (id: number, keep: boolean) => {
    const at = drag.current
    if (at?.id !== id) return
    drag.current = undefined
    if (at.frame) { cancelAnimationFrame(at.frame); at.move(at.last!) }
    at.end(keep)
  }

  const finishNow = useRef(finish)
  finishNow.current = finish

  let chosen: ReactNode
  if (frame) {
    const [l, t, r, b] = frame
    const [w, h] = [r - l, b - t]
    const turnBelow = t < 90
    const x = clamp((l + r) / 2, MENU[0] / 2 + 8, SLIDE_W - MENU[0] / 2 - 8)
    // Under the selection, over it, or inside it when it fills the slide.
    const under = b + (turnBelow ? 90 : 34)
    const over = t - MENU[1] - (turnBelow ? 34 : 90)
    const y = under + MENU[1] < SLIDE_H - 8 ? under : over > 8 ? over : SLIDE_H - MENU[1] - 100
    const grip = (name: string, label: string, icon: IconName, left: number, top: number) => (
      <div
        className="pick-grip" key={name} data-grip={name} role="button" aria-label={label} title={label}
        // Handles stay on the slide, also when what is picked reaches over its edge.
        style={{ left: clamp(left + l, 26, SLIDE_W - 26) - l, top: clamp(top + t, 26, SLIDE_H - 26) - t }}
      ><Icon name={icon} /></div>
    )
    chosen = (
      <>
        <div className="picked" ref={layer} style={{ width: w, height: h, transform: `translate(${l}px, ${t}px)` }}>
          <InkLayer strokes={picked} area={frame} />
          <div className="edge" />
          {CORNERS.map(([i, j], n) => grip(String(n), `Resize from corner ${n + 1}`, i === j ? 'resizeDown' : 'resizeUp', i * w, j * h))}
          {grip('turn', 'Turn', 'restart', w / 2, turnBelow ? h + 56 : -56)}
        </div>
        <div className="picked-menu" role="group" aria-label="Selected writing" style={{ left: x, top: y }} onPointerDown={(e) => e.stopPropagation()}>{children}</div>
      </>
    )
  }
  return (
    <div
      className="selection" ref={pad} onPointerDown={down} onPointerMove={move}
      // The browser must not drag the pictures on the handles away.
      onDragStart={(e) => e.preventDefault()}
      onPointerUp={(e) => finish(e.pointerId, true)} onPointerCancel={(e) => finish(e.pointerId, false)}
      // Comes after every end, and also when the browser takes the pointer away without one.
      onLostPointerCapture={(e) => finish(e.pointerId, true)}
    >
      {/* A new layer for each selection: a dragged one is still moved until the new drawing is there. */}
      <div key={key}>{chosen}</div>
      <canvas ref={loop} hidden />
    </div>
  )
}
