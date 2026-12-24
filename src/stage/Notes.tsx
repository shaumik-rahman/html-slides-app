import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { type Deck, loadDeck } from '../deck/load'
import { deckToHtml } from '../deck/save'
import { InkLayer } from '../ink/InkLayer'
import type { Stroke } from '../ink/strokes'
import { SlideView } from './SlideView'
import { stepsOf } from './stage'

// The show and the notes window are two pages of the same site. They talk over a
// named channel, and the notes window keeps its own copy of the deck.
type Message =
  | { type: 'hello' }
  | { type: 'deck'; html: string }
  | { type: 'at'; index: number; revealed: number; ink?: Stroke[] }
  | { type: 'go'; to: 'next' | 'back' }

export const openNotes = (): string | undefined => {
  const name = `notes-${Math.random().toString(36).slice(2)}`
  return window.open(`/?notes=${name}`, name, 'width=1000,height=720') ? name : undefined
}

/** The show's side of the link. */
export function useNotesLink(name: string | undefined, deck: Deck, index: number, revealed: number, onGo: (to: 'next' | 'back') => void) {
  const channel = useRef<BroadcastChannel>(null)
  const latest = useRef({ deck, index, revealed, onGo })
  latest.current = { deck, index, revealed, onGo }
  const send = (m: Message) => channel.current?.postMessage(m)
  const sendDeck = () => send({ type: 'deck', html: deckToHtml(latest.current.deck, false) })
  const sendAt = () => {
    const { deck: d, index: i, revealed: r } = latest.current
    send({ type: 'at', index: i, revealed: r, ink: d.data.ink[d.slides[i].id] })
  }

  useEffect(() => {
    if (!name) return
    const c = (channel.current = new BroadcastChannel(name))
    c.onmessage = ({ data }: MessageEvent<Message>) => {
      if (data.type === 'hello') { sendDeck(); sendAt() }
      if (data.type === 'go') latest.current.onGo(data.to)
    }
    sendDeck()
    sendAt()
    return () => { c.close(); channel.current = null }
  }, [name])
  useEffect(sendDeck, [deck.slides, deck.sheet])
  useEffect(sendAt, [deck, index, revealed])
}

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
}

/** The second window: this slide, the next one, the notes and a timer. */
export function NotesWindow({ name }: { name: string }) {
  const [deck, setDeck] = useState<Deck>()
  const [at, setAt] = useState<{ index: number; revealed: number; ink?: Stroke[] }>({ index: 0, revealed: 0 })
  const [began, setBegan] = useState(Date.now)
  const [now, setNow] = useState(Date.now)
  const channel = useRef<BroadcastChannel>(null)

  useLayoutEffect(() => {
    document.title = 'Speaker notes'
    const c = (channel.current = new BroadcastChannel(name))
    c.onmessage = ({ data }: MessageEvent<Message>) => {
      if (data.type === 'deck') setDeck(loadDeck(data.html).deck)
      if (data.type === 'at') setAt(data)
    }
    c.postMessage({ type: 'hello' })
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => { clearInterval(timer); c.close() }
  }, [name])

  const go = (to: 'next' | 'back') => channel.current?.postMessage({ type: 'go', to })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const to = { ArrowRight: 'next', ArrowDown: 'next', PageDown: 'next', ' ': 'next', ArrowLeft: 'back', ArrowUp: 'back', PageUp: 'back' }[e.key]
      if (!to || (e.key === ' ' && e.target instanceof HTMLButtonElement)) return
      e.preventDefault()
      go(to as 'next' | 'back')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const slide = deck?.slides[at.index]
  if (!deck || !slide) return <main className="notes-window"><p>Waiting for the slides. Keep the presentation open in the other window.</p></main>
  const clicks = stepsOf(slide).length - at.revealed
  const notes = [...slide.children].find((e) => e.classList.contains('notes'))?.textContent?.trim()
  return (
    <main className="notes-window">
      <section className="now"><SlideView deck={deck} index={at.index} revealed={at.revealed}><InkLayer strokes={at.ink} /></SlideView></section>
      <section className="after">
        <h2>{clicks > 0 ? `${clicks} more ${clicks === 1 ? 'click' : 'clicks'} on this slide` : 'Next slide'}</h2>
        <div>{at.index + 1 < deck.slides.length ? <SlideView deck={deck} index={at.index + 1} /> : <p>This is the last slide.</p>}</div>
        <p className="time">{clock(now - began)}</p>
        <button onClick={() => { setBegan(Date.now()); setNow(Date.now()) }}>Start timer again</button>
      </section>
      <section className="words">{notes || <span className="quiet">No notes for this slide.</span>}</section>
      <nav>
        <button onClick={() => go('back')}>Back</button>
        <span>{at.index + 1} / {deck.slides.length}</span>
        <button className="primary" onClick={() => go('next')}>Next</button>
      </nav>
    </main>
  )
}
