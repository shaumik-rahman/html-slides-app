import { type ReactNode, type Ref, useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react'
import type { Deck } from '../deck/load'
import { SLIDE_H, SLIDE_W, Stage } from './stage'

/** Direct access to the drawn slide, for editing it by hand. */
export interface SlideHandle {
  stage: Stage
  /** The 1920 × 1080 area. Its box on screen gives the current scale. */
  space: HTMLElement
}

interface Props {
  deck: Deck
  index: number
  revealed?: number
  /** Space to leave free at the left (above 0) or right (below 0), as a part of the width. */
  shift?: number
  handle?: Ref<SlideHandle>
  /** Layers over the slide, in slide pixels. */
  children?: ReactNode
}

/** One slide, scaled to fit its container. The slide itself is plain DOM; React never renders it. */
export function SlideView({ deck, index, revealed, shift = 0, handle, children }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const space = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage>(null)
  // Writing and add-on data also make a new Deck, but need no new drawing.
  const { slides, sheet, shell } = deck
  const drawing = useMemo(() => deck, [slides, sheet, shell])

  useLayoutEffect(() => {
    stage.current ??= new Stage(host.current!)
    stage.current.update(drawing, (i) => Math.abs(i - index) <= 1)
  }, [drawing, index])

  useLayoutEffect(() => stage.current!.show(index, revealed), [drawing, index, revealed])
  useImperativeHandle(handle, () => ({ stage: stage.current!, space: space.current! }), [])

  useLayoutEffect(() => {
    const el = box.current!
    const fit = () => {
      const { clientWidth: w, clientHeight: h } = el
      const free = Math.abs(shift) * w
      const scale = Math.min((w - free) / SLIDE_W, h / SLIDE_H)
      const rest = w - SLIDE_W * scale
      const x = shift > 0 ? Math.max(rest / 2, free) : Math.min(rest / 2, rest - free)
      const y = (h - SLIDE_H * scale) / 2
      space.current!.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
      space.current!.style.setProperty('--unit', `${1 / scale}px`)
    }
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => watch.disconnect()
  }, [shift])

  return (
    <div className="slide-view" ref={box}>
      <div className="slide-space" ref={space}>
        <div className="slide-host" ref={host} />
        {children}
      </div>
    </div>
  )
}
