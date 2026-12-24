import { useLayoutEffect, useRef } from 'react'
import type { Deck } from '../deck/load'
import { SLIDE_H, SLIDE_W, Stage } from './stage'

interface Props {
  deck: Deck
  index: number
  revealed?: number
  /** Draw only this slide. Used for thumbnails. */
  still?: boolean
}

/** One slide, scaled to fit its container. The slide itself is plain DOM; React never renders it. */
export function SlideView({ deck, index, revealed, still = false }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage>(null)
  const only = still ? index : undefined

  useLayoutEffect(() => {
    stage.current = new Stage(host.current!, deck, only)
  }, [deck, only])

  useLayoutEffect(() => stage.current!.show(index, revealed), [deck, index, revealed])

  useLayoutEffect(() => {
    const el = box.current!
    const fit = () => {
      const scale = Math.min(el.clientWidth / SLIDE_W, el.clientHeight / SLIDE_H)
      const x = (el.clientWidth - SLIDE_W * scale) / 2
      const y = (el.clientHeight - SLIDE_H * scale) / 2
      host.current!.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
    }
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  return (
    <div className="slide-view" ref={box}>
      <div className="slide-host" ref={host} />
    </div>
  )
}
