import { memo } from 'react'
import { SLIDE_H, SLIDE_W } from '../stage/styles'
import type { Area } from './live'
import { lookOf, pathOf, type Stroke } from './strokes'

const Mark = memo(({ stroke }: { stroke: Stroke }) => <path d={pathOf(stroke)} {...lookOf(stroke)} />)

// A key that stays with its stroke, so rubbing out one does not redraw the rest.
const keys = new WeakMap<Stroke, number>()
let last = 0
const keyOf = (s: Stroke) => keys.get(s) ?? (keys.set(s, ++last), last)

const WHOLE: Area = [0, 0, SLIDE_W, SLIDE_H]

/** Finished writing, drawn over the slide. With an `area`, a picture of only that part. */
export const InkLayer = memo(({ strokes, area: [l, t, r, b] = WHOLE }: { strokes?: Stroke[]; area?: Area }) =>
  strokes?.length ? (
    <svg className="ink-layer" viewBox={`${l} ${t} ${r - l} ${b - t}`} style={{ width: r - l, height: b - t }} aria-hidden="true">
      {strokes.map((s) => <Mark key={keyOf(s)} stroke={s} />)}
    </svg>
  ) : null,
)
