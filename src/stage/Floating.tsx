import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../ui'

interface Props {
  name: string
  width: number
  height?: number
  /** Start in a top corner instead of the middle. */
  corner?: 'left' | 'right'
  onClose: () => void
  children: ReactNode
}

/** A small window over the show that can be dragged by its top edge. */
export function Floating({ name, width, height, corner, onClose, children }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState({ x: corner === 'left' ? 20 : corner ? innerWidth - width - 20 : (innerWidth - width) / 2, y: 20 })
  const from = useRef<{ x: number; y: number }>(undefined)
  useLayoutEffect(() => { if (!corner) setAt((p) => ({ ...p, y: Math.max(12, (innerHeight - box.current!.offsetHeight) / 2) })) }, [])
  return (
    <div className="floating" role="group" aria-label={name} ref={box} style={{ left: at.x, top: at.y, width, height }}>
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
        onPointerUp={() => { from.current = undefined }}
        onPointerCancel={() => { from.current = undefined }}
      >
        <i className="grip" />
        <button onClick={onClose} aria-label={`Close ${name.toLowerCase()}`} title="Close"><Icon name="close" /></button>
      </header>
      {children}
    </div>
  )
}
