import { memo, useEffect, useLayoutEffect, useRef } from 'react'
import type { Deck } from '../deck/load'
import { InkLayer } from '../ink/InkLayer'
import { Icon } from '../ui'
import { SLIDE_W, Stage } from './stage'

interface StillProps { deck: Deck; index: number }

/** A small picture of one slide. Redrawn only when that slide changes. */
const Still = memo(
  ({ deck, index }: StillProps) => {
    const host = useRef<HTMLDivElement>(null)
    const box = useRef<HTMLDivElement>(null)
    const stage = useRef<Stage>(null)
    useLayoutEffect(() => {
      stage.current ??= new Stage(host.current!)
      stage.current.update(deck, (i) => i === index)
      stage.current.show(index)
    })
    // Not done in CSS: dividing two lengths there goes wrong in Safari.
    useLayoutEffect(() => {
      const el = box.current!
      const fit = () => { (el.firstElementChild as HTMLElement).style.transform = `scale(${el.clientWidth / SLIDE_W})` }
      fit()
      const watch = new ResizeObserver(fit)
      watch.observe(el)
      return () => watch.disconnect()
    }, [])
    return (
      <div className="still" ref={box}>
        <div className="slide-space">
          <div className="slide-host" ref={host} />
          <InkLayer strokes={deck.data.ink[deck.slides[index].id]} />
        </div>
      </div>
    )
  },
  (a, b) => {
    const [before, after] = [a.deck.slides[a.index], b.deck.slides[b.index]]
    return (
      a.index === b.index && before === after && a.deck.slides.length === b.deck.slides.length &&
      a.deck.sheet === b.deck.sheet && a.deck.shell === b.deck.shell &&
      a.deck.data.ink[before.id] === b.deck.data.ink[after.id]
    )
  },
)

interface Props {
  deck: Deck
  current: number
  onPick: (index: number) => void
  onMove?: (from: number, to: number) => void
  onDelete?: (index: number) => void
}

export function Thumbnails({ deck, current, onPick, onMove, onDelete }: Props) {
  const list = useRef<HTMLOListElement>(null)
  const dragged = useRef<number>(undefined)
  useEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [current])

  return (
    <ol className="thumbs" ref={list}>
      {deck.slides.map((slide, i) => (
        <li
          key={slide.id}
          draggable={!!onMove}
          onDragStart={(e) => { dragged.current = i; e.dataTransfer.effectAllowed = 'move' }}
          onDragEnd={() => { dragged.current = undefined }}
          onDragOver={(e) => { if (dragged.current !== undefined) e.preventDefault() }}
          onDrop={(e) => {
            if (dragged.current === undefined) return
            e.preventDefault()
            if (dragged.current !== i) onMove!(dragged.current, i)
          }}
        >
          <button onClick={() => onPick(i)} aria-label={`Slide ${i + 1}`} aria-current={i === current || undefined}>
            <span>{i + 1}</span>
            <Still deck={deck} index={i} />
          </button>
          {onDelete && deck.slides.length > 1 && (
            <button className="delete" onClick={() => onDelete(i)} aria-label={`Delete slide ${i + 1}`} title={`Delete slide ${i + 1}`}><Icon name="trash" /></button>
          )}
        </li>
      ))}
    </ol>
  )
}
