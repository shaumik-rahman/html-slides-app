import { boundsOf, around, type Frame } from './geometry'

export type Handle = [number, number]
const ALL: Handle[] = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]
const SIDES: Handle[] = [[1, 0], [-1, 0]]
const NAMES: Record<string, string> = { '-1': 'left', 1: 'right', 0: '' }
const cursor = ([x, y]: Handle, angle: number) => {
  const direction = Math.round((Math.atan2(y, x) * 4) / Math.PI + angle / 45)
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][((direction % 4) + 4) % 4]
}

interface Props {
  frames: Frame[]
  /** Text that grows by itself is resized at its sides only. */
  sidesOnly: boolean
  guides: { x?: number; y?: number }
  marquee?: { left: number; top: number; right: number; bottom: number }
}

/** The outline and handles around what is selected. */
export function Gizmo({ frames, sidesOnly, guides, marquee }: Props) {
  const one = frames.length === 1 ? frames[0] : undefined
  const box = frames.length > 1 ? around(frames.map(boundsOf)) : undefined
  return (
    <div className="gizmo">
      {frames.map(({ cx, cy, w, h, angle }, i) => (
        <div
          key={i} className="outline"
          style={{ left: cx - w / 2, top: cy - h / 2, width: w, height: h, rotate: `${angle}deg` }}
        >
          {one && (
            <>
              <i className="stem" />
              <i className="handle turn" data-turn title="Turn" />
              {(sidesOnly ? SIDES : ALL).map(([x, y]) => (
                <i
                  key={`${x}${y}`} className="handle" data-handle={`${x},${y}`}
                  title={`Resize ${y < 0 ? 'top ' : y > 0 ? 'bottom ' : ''}${NAMES[x]}`.trim()}
                  style={{ left: `${(x + 1) * 50}%`, top: `${(y + 1) * 50}%`, cursor: cursor([x, y], angle) }}
                />
              ))}
            </>
          )}
        </div>
      ))}
      {box && <div className="outline group" style={{ left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top }} />}
      {guides.x !== undefined && <div className="guide" style={{ left: guides.x, top: 0, height: 1080 }} />}
      {guides.y !== undefined && <div className="guide" style={{ top: guides.y, left: 0, width: 1920 }} />}
      {marquee && <div className="marquee" style={{ left: marquee.left, top: marquee.top, width: marquee.right - marquee.left, height: marquee.bottom - marquee.top }} />}
    </div>
  )
}
