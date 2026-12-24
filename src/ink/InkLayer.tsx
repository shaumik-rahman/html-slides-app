import { memo } from 'react'
import { SLIDE_H, SLIDE_W } from '../stage/styles'
import { lookOf, pathOf, type Stroke } from './strokes'

const Mark = memo(({ stroke }: { stroke: Stroke }) => <path d={pathOf(stroke)} {...lookOf(stroke)} />)

// A key that stays with its stroke, so rubbing out one does not redraw the rest.
const keys = new WeakMap<Stroke, number>()
let last = 0
const keyOf = (s: Stroke) => keys.get(s) ?? (keys.set(s, ++last), last)

/** Finished writing, drawn over the slide. */
export const InkLayer = memo(({ strokes }: { strokes?: Stroke[] }) =>
  strokes?.length ? (
    <svg className="ink-layer" viewBox={`0 0 ${SLIDE_W} ${SLIDE_H}`} aria-hidden="true">
      {strokes.map((s) => <Mark key={keyOf(s)} stroke={s} />)}
    </svg>
  ) : null,
)
