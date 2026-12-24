import { memo } from 'react'
import { SLIDE_H, SLIDE_W } from '../stage/styles'
import { lookOf, pathOf, type Stroke } from './strokes'

const Mark = memo(({ stroke }: { stroke: Stroke }) => <path d={pathOf(stroke)} {...lookOf(stroke)} />)

/** Finished writing, drawn over the slide. */
export const InkLayer = memo(({ strokes, hidden }: { strokes?: Stroke[]; hidden?: Set<Stroke> }) =>
  strokes?.length ? (
    <svg className="ink-layer" viewBox={`0 0 ${SLIDE_W} ${SLIDE_H}`} aria-hidden="true">
      {strokes.map((s, i) => !hidden?.has(s) && <Mark key={i} stroke={s} />)}
    </svg>
  ) : null,
)
