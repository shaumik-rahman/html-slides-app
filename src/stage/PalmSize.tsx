import { useRef, useState } from 'react'
import { SLIDE_W } from './styles'

/** `limit` is the width, in slide pixels, from which a touch counts as a palm. */
export interface Palm { on: boolean; limit: number }

/** About 5 cm on a 75 inch board, where a fingertip is about 2 cm. */
const USUAL: Palm = { on: true, limit: 55 }

export const readPalm = (): Palm => {
  try {
    const { on, limit } = JSON.parse(localStorage.getItem('palm') ?? '')
    if (limit >= 5 && limit <= 1000) return { on: !!on, limit }
  } catch { /* nothing kept yet */ }
  return USUAL
}

const STEPS = ['Touch here with one finger.', 'Now put your palm here, then lift it.']

/** Measures a finger and a palm, because boards report the size of a touch differently. */
export function PalmSize({ onDone }: { onDone: (limit?: number) => void }) {
  const [step, setStep] = useState(0)
  const [answer, setAnswer] = useState('')
  const finger = useRef(0)
  const widest = useRef(0)
  const together = useRef(new Set<number>())
  const most = useRef(0)
  const limit = useRef<number>(undefined)

  const feel = (e: React.PointerEvent) => {
    widest.current = Math.max(widest.current, (Math.max(e.width, e.height) * SLIDE_W) / innerWidth)
  }
  const lift = (e: React.PointerEvent) => {
    if (!together.current.delete(e.pointerId) || together.current.size) return
    const size = widest.current
    widest.current = 0
    if (step === 0) {
      finger.current = size
      most.current = 0
      setStep(1)
      return
    }
    if (size > finger.current * 1.5 && size > 8) {
      // Halfway between the two, by proportion.
      limit.current = Math.round(Math.sqrt(Math.max(finger.current, 4) * size))
      setAnswer('Done. A palm swipe now erases on this board.')
    } else if (most.current >= 3) setAnswer('This board shows a palm as several touches. A palm swipe already erases.')
    else setAnswer('This board does not tell a palm from a finger. Use the eraser button instead.')
    setStep(2)
  }
  return (
    <div className="palm-size" role="dialog" aria-label="Palm size">
      <div
        onPointerDown={(e) => {
          if (step === 2) return
          together.current.add(e.pointerId)
          most.current = Math.max(most.current, together.current.size)
          feel(e)
        }}
        onPointerMove={feel} onPointerUp={lift} onPointerCancel={lift}
      >
        <p>{answer || STEPS[step]}</p>
      </div>
      <button onClick={() => onDone(limit.current)}>{step === 2 ? 'Close' : 'Cancel'}</button>
    </div>
  )
}
