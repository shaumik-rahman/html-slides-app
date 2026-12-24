import { useEffect, useRef, useState } from 'react'
import type { Deck } from '../deck/load'
import { SlideView } from './SlideView'
import { Thumbnails } from './Thumbnails'
import { stepsOf } from './stage'

interface Props {
  deck: Deck
  slides: HTMLElement[]
  start: number
  onExit: (index: number) => void
}

export function Present({ deck, slides, start, onExit }: Props) {
  const [at, setAt] = useState({ index: start, revealed: 0 })
  const [grid, setGrid] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const last = slides.length - 1
  const steps = (i: number) => stepsOf(slides[i]).length

  const next = () =>
    setAt((p) =>
      p.revealed < steps(p.index) ? { ...p, revealed: p.revealed + 1 }
      : p.index < last ? { index: p.index + 1, revealed: 0 }
      : p,
    )
  // Going back to an earlier slide shows it finished, as it was left.
  const back = () =>
    setAt((p) =>
      p.revealed > 0 ? { ...p, revealed: p.revealed - 1 }
      : p.index > 0 ? { index: p.index - 1, revealed: steps(p.index - 1) }
      : p,
    )
  const exit = () => onExit(at.index)

  const latest = useRef({ next, back, exit, grid })
  useEffect(() => {
    latest.current = { next, back, exit, grid }
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const now = latest.current
      if (e.key === 'Escape') {
        e.preventDefault()
        if (now.grid) setGrid(false)
        else now.exit()
        return
      }
      // Space and Enter press a focused button; let them do that.
      if (now.grid || (e.target instanceof HTMLButtonElement && /^( |Enter)$/.test(e.key))) return
      const act: Record<string, () => void> = {
        ArrowRight: now.next, ArrowDown: now.next, PageDown: now.next, ' ': now.next, Enter: now.next,
        ArrowLeft: now.back, ArrowUp: now.back, PageUp: now.back,
        Home: () => setAt({ index: 0, revealed: 0 }),
        End: () => setAt({ index: last, revealed: 0 }),
      }
      if (!act[e.key]) return
      e.preventDefault()
      act[e.key]()
    }
    const onFullscreen = () => {
      if (!document.fullscreenElement) latest.current.exit()
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('fullscreenchange', onFullscreen)
    // If the browser refuses full screen, the show still fills the window.
    root.current!.requestFullscreen().catch(() => {})
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('fullscreenchange', onFullscreen)
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [last])

  // Leave no button focused after a tap, so the space bar goes on moving the slides.
  const tap = (action: () => void) => (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur()
    action()
  }
  const atStart = at.index === 0 && at.revealed === 0
  const atEnd = at.index === last && at.revealed >= steps(last)

  return (
    <div className="present" ref={root}>
      <SlideView deck={deck} index={at.index} revealed={at.revealed} />
      <nav className="present-bar" aria-label="Slide controls">
        <button onClick={tap(back)} disabled={atStart} aria-label="Back">←</button>
        <button onClick={tap(() => setGrid(true))} aria-label="All slides" className="counter">
          {at.index + 1} / {slides.length}
        </button>
        <button onClick={tap(next)} disabled={atEnd} aria-label="Next">→</button>
        <button onClick={tap(exit)} aria-label="Stop presenting">✕</button>
      </nav>
      {grid && (
        <div className="grid-overlay" role="dialog" aria-label="All slides">
          <header>
            <h2>All slides</h2>
            <button onClick={() => setGrid(false)}>Close</button>
          </header>
          <Thumbnails
            deck={deck} count={slides.length} current={at.index}
            onPick={(index) => { setAt({ index, revealed: 0 }); setGrid(false) }}
          />
        </div>
      )}
    </div>
  )
}
