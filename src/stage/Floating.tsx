import { type PointerEvent, type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../ui'

interface Props {
  name: string
  width: number
  /** Height over width of what is inside. With it, the window can be resized and keeps its shape. */
  shape?: number
  onResize?: (width: number) => void
  /** Start in a top corner instead of the middle. */
  corner?: 'left' | 'right'
  onClose: () => void
  children: ReactNode
}

const HEADER = 48
const SMALLEST = 200
/** Kept free below, so that the resize button stays on the screen. */
const BELOW = 36

/** A small window over the show that can be dragged by its top edge. */
export function Floating({ name, width, shape, onResize, corner, onClose, children }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState({ x: corner === 'left' ? 20 : corner ? innerWidth - width - 20 : (innerWidth - width) / 2, y: 20 })
  const from = useRef<{ x: number; y: number }>(undefined)
  const grab = useRef<number>(undefined)
  useLayoutEffect(() => { if (!corner) setAt((p) => ({ ...p, y: Math.max(12, (innerHeight - box.current!.offsetHeight) / 2) })) }, [])

  const resize = (to: number) => {
    const most = Math.min(innerWidth - 16, (innerHeight - 8 - BELOW - HEADER) / shape!)
    const next = Math.round(Math.max(Math.min(SMALLEST, most), Math.min(most, to)))
    // Stay on the screen while growing.
    setAt((p) => ({ x: Math.min(p.x, Math.max(8, innerWidth - next - 8)), y: Math.min(p.y, Math.max(8, innerHeight - HEADER - next * shape! - BELOW)) }))
    onResize!(next)
  }
  const done = () => { from.current = undefined; grab.current = undefined }
  const wide = (e: PointerEvent) => Math.max(e.clientX - at.x, (e.clientY - at.y - HEADER) / shape!)

  return (
    <div className="floating-place" ref={box} style={{ left: at.x, top: at.y, width, height: shape && HEADER + width * shape }}>
      <div className="floating" role="group" aria-label={name}>
        <header
          onPointerDown={(e) => {
            if ((e.target as Element).closest('button')) return
            e.currentTarget.setPointerCapture(e.pointerId)
            from.current = { x: e.clientX - at.x, y: e.clientY - at.y }
          }}
          onPointerMove={(e) => {
            if (!from.current) return
            setAt({
              x: Math.max(80 - width, Math.min(innerWidth - 100, e.clientX - from.current.x)),
              y: Math.max(0, Math.min(innerHeight - 60, e.clientY - from.current.y)),
            })
          }}
          onPointerUp={done}
          onPointerCancel={done}
        >
          {shape && (
            <span>
              <button onClick={() => resize(width / 1.15)} aria-label="Smaller" title="Smaller"><Icon name="minus" /></button>
              <button onClick={() => resize(width * 1.15)} aria-label="Bigger" title="Bigger"><Icon name="plus" /></button>
            </span>
          )}
          <i className="grip" />
          <button onClick={onClose} aria-label={`Close ${name.toLowerCase()}`} title="Close"><Icon name="close" /></button>
        </header>
        {children}
      </div>
      {shape && (
        <div
          className="resize" title="Drag to resize"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); grab.current = width - wide(e) }}
          onPointerMove={(e) => { if (grab.current !== undefined) resize(wide(e) + grab.current) }}
          onPointerUp={done}
          onPointerCancel={done}
        ><Icon name="corner" /></div>
      )}
    </div>
  )
}
