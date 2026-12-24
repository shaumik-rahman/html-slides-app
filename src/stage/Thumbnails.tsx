import { memo, useEffect, useRef } from 'react'
import type { Deck } from '../deck/load'
import { SlideView } from './SlideView'

const Still = memo(SlideView)

interface Props {
  deck: Deck
  count: number
  current: number
  onPick: (index: number) => void
}

export function Thumbnails({ deck, count, current, onPick }: Props) {
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [current])

  return (
    <ol className="thumbs" ref={list}>
      {Array.from({ length: count }, (_, i) => (
        <li key={i}>
          <button onClick={() => onPick(i)} aria-label={`Slide ${i + 1}`} aria-current={i === current || undefined}>
            <span>{i + 1}</span>
            <Still deck={deck} index={i} still />
          </button>
        </li>
      ))}
    </ol>
  )
}
