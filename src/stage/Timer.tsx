import { useEffect, useRef, useState } from 'react'
import { Icon } from '../ui'
import { Floating } from './Floating'

const ADD = { '+10 s': 10, '+1 min': 60, '+5 min': 300 }
const MAX = 5999

/** Three short beeps. Silent where the browser does not allow sound. */
function ring() {
  try {
    const audio = new AudioContext()
    for (const at of [0, 0.35, 0.7]) {
      const tone = audio.createOscillator()
      const loud = audio.createGain()
      tone.frequency.value = 880
      loud.gain.setValueAtTime(0.25, audio.currentTime + at)
      loud.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + at + 0.28)
      tone.connect(loud).connect(audio.destination)
      tone.start(audio.currentTime + at)
      tone.stop(audio.currentTime + at + 0.3)
    }
    setTimeout(() => audio.close(), 1500)
  } catch { /* no sound */ }
}

/** Counts down from the time that was added, or up from 0:00 when none was. */
export function Timer({ corner, onClose }: { corner: 'left' | 'right'; onClose: () => void }) {
  /** Seconds to count down from. 0 counts up. */
  const [set, setSet] = useState(0)
  /** Seconds that passed before the last start. */
  const [passed, setPassed] = useState(0)
  const [since, setSince] = useState<number>()
  const [, redraw] = useState(0)
  const rang = useRef(false)

  // Taken from the clock, so a busy page cannot make it run slow.
  const spent = passed + (since === undefined ? 0 : (performance.now() - since) / 1000)
  const over = set > 0 && spent >= set
  const shown = set ? Math.max(0, Math.ceil(set - spent - 0.02)) : Math.floor(spent)

  useEffect(() => {
    if (since === undefined) return
    const id = setInterval(() => redraw((n) => n + 1), 100)
    return () => clearInterval(id)
  }, [since])
  useEffect(() => {
    if (!over) { rang.current = false; return }
    if (rang.current) return
    rang.current = true
    setSince(undefined)
    setPassed(set)
    ring()
  }, [over, set])

  const started = since !== undefined || spent > 0
  const add = (seconds: number) => {
    // Counting up and then adding time starts a fresh countdown.
    if (!set) { setPassed(0); if (since !== undefined) setSince(performance.now()) }
    setSet(Math.min(MAX, (over ? spent : set) + seconds))
  }
  const toggle = () => {
    if (since === undefined) setSince(performance.now())
    else { setPassed(spent); setSince(undefined) }
  }
  return (
    <Floating name="Timer" width={340} corner={corner} onClose={onClose}>
      <div className="timer" data-over={over || undefined}>
        <output role="timer" aria-label="Time">{Math.floor(shown / 60)}:{String(shown % 60).padStart(2, '0')}</output>
        <div>{Object.entries(ADD).map(([name, seconds]) => <button key={name} onClick={() => add(seconds)}>{name}</button>)}</div>
        <div>
          <button className="go" onClick={toggle} disabled={over} aria-label={since === undefined ? 'Start' : 'Pause'} title={since === undefined ? 'Start' : 'Pause'}>
            <Icon name={since === undefined ? 'play' : 'pause'} />
          </button>
          <button
            onClick={() => { if (!started) setSet(0); setPassed(0); setSince(undefined) }}
            disabled={!started && !set} aria-label={started ? 'Back to the start' : 'Set to zero'} title={started ? 'Back to the start' : 'Set to zero'}
          ><Icon name="restart" /></button>
        </div>
      </div>
    </Floating>
  )
}
