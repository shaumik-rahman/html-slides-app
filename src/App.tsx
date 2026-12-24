import { useEffect, useMemo, useRef, useState } from 'react'
import spec from '../SLIDE_SPEC.md?raw'
import banglaSample from '../samples/bangla-pressure.html?raw'
import { checkLayout, fixRequest } from './deck/check'
import { type Deck, loadDeck, type Problem, slidesOf } from './deck/load'
import { Present } from './stage/Present'
import { SlideView } from './stage/SlideView'
import { Thumbnails } from './stage/Thumbnails'

const englishSample = spec.match(/```html\n([\s\S]*?)```/)![1]
const instructions = `${spec}\n---\n\nWrite a slide deck in this format about the following (topic, audience, language, number of slides):\n`

export function App() {
  const [deck, setDeck] = useState<Deck | null>(null)
  const [problems, setProblems] = useState<Problem[]>([])
  const [error, setError] = useState('')
  const [pasting, setPasting] = useState(false)
  const [dragging, setDragging] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const turn = useRef(0)

  const open = async (text: string) => {
    const mine = ++turn.current
    setError('')
    try {
      const loaded = loadDeck(text)
      setDeck(loaded)
      setProblems(loaded.problems)
      setPasting(false)
      const measured = await checkLayout(loaded)
      if (mine === turn.current) setProblems([...loaded.problems, ...measured])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  const openFile = async (file?: File) => {
    if (!file) return
    if (/\.html?$/i.test(file.name) || file.type === 'text/html') await open(await file.text())
    else setError(`"${file.name}" is not an HTML file. Choose the .html file the AI gave you.`)
  }

  const act = useRef({ open, openFile })
  useEffect(() => {
    act.current = { open, openFile }
  })
  useEffect(() => {
    const hasFile = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const over = (e: DragEvent) => {
      if (!hasFile(e)) return
      e.preventDefault()
      setDragging(true)
    }
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false)
    }
    const drop = (e: DragEvent) => {
      if (!hasFile(e)) return
      e.preventDefault()
      setDragging(false)
      act.current.openFile(e.dataTransfer?.files[0])
    }
    const paste = (e: ClipboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement) return
      const text = e.clipboardData?.getData('text/plain') ?? ''
      if (/<(section|main|html)\b/i.test(text)) act.current.open(text)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
      window.removeEventListener('paste', paste)
    }
  }, [])

  return (
    <>
      <input
        ref={picker} type="file" accept=".html,.htm,text/html" hidden
        onChange={(e) => { openFile(e.target.files?.[0]); e.target.value = '' }}
      />
      {deck ? (
        <DeckScreen
          deck={deck} problems={problems}
          onOpen={() => picker.current!.click()} onPaste={() => setPasting(true)}
          onClose={() => { turn.current++; setDeck(null); setError('') }}
        />
      ) : (
        <main className="home">
          <section className="home-open">
            <h1>Open a slide deck</h1>
            <p>Drop the HTML file from your AI anywhere on this page, or choose how to open it.</p>
            <div className="row">
              <button className="primary" onClick={() => picker.current!.click()}>Choose a file</button>
              <button onClick={() => setPasting(true)}>Paste HTML</button>
            </div>
            <p className="quiet">
              Or try a sample:{' '}
              <button className="link" onClick={() => open(englishSample)}>English</button>{' '}
              <button className="link" lang="bn" onClick={() => open(banglaSample)}>বাংলা</button>
            </p>
          </section>
          <section className="home-ai">
            <h2>No deck yet?</h2>
            <p>Copy the instructions, paste them into Claude or Gemini, and add your topic at the end. Bring the HTML it writes back here.</p>
            <CopyButton text={instructions}>Copy AI instructions</CopyButton>
          </section>
          <footer>
            <span>Decks stay on this computer. Nothing is uploaded.</span>
            <a href="/pen-test.html">Test a smart board pen</a>
          </footer>
        </main>
      )}
      {error && (
        <div className="toast" role="alert">
          <p>{error}</p>
          <button onClick={() => setError('')}>Close</button>
        </div>
      )}
      {pasting && <PasteDialog onOpen={open} onClose={() => setPasting(false)} />}
      {dragging && <div className="drop-hint">Drop the file to open it</div>}
    </>
  )
}

function DeckScreen({ deck, problems, onOpen, onPaste, onClose }: {
  deck: Deck
  problems: Problem[]
  onOpen: () => void
  onPaste: () => void
  onClose: () => void
}) {
  const slides = useMemo(() => slidesOf(deck.main), [deck])
  const [index, setIndex] = useState(0)
  const [presenting, setPresenting] = useState(false)
  const at = Math.min(index, slides.length - 1)
  useEffect(() => setIndex(0), [deck])

  useEffect(() => {
    if (presenting) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || document.querySelector('dialog[open]')) return
      const move = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 }[e.key]
      if (!move) return
      e.preventDefault()
      setIndex((i) => Math.max(0, Math.min(slides.length - 1, i + move)))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [presenting, slides])

  return (
    <div className="deck-screen">
      <header>
        <button onClick={onClose}>Close deck</button>
        <h1>{deck.title}</h1>
        <button onClick={onPaste}>Paste HTML</button>
        <button onClick={onOpen}>Open another</button>
        <button className="primary" onClick={() => setPresenting(true)}>Present</button>
      </header>
      <aside><Thumbnails deck={deck} count={slides.length} current={at} onPick={setIndex} /></aside>
      <main>
        <SlideView deck={deck} index={at} />
      </main>
      <Report problems={problems} onGo={setIndex} />
      {presenting && (
        <Present deck={deck} slides={slides} start={at} onExit={(i) => { setIndex(i); setPresenting(false) }} />
      )}
    </div>
  )
}

function Report({ problems, onGo }: { problems: Problem[]; onGo: (index: number) => void }) {
  const fixes = problems.filter((p) => p.kind === 'fix')
  const notes = problems.filter((p) => p.kind === 'note')
  if (!problems.length) return null
  return (
    <section className="report" aria-label="Deck check">
      {fixes.length > 0 && (
        <>
          <div className="report-head">
            <h2>{fixes.length === 1 ? '1 thing to fix' : `${fixes.length} things to fix`}</h2>
            <CopyButton text={fixRequest(problems)}>Copy fix request</CopyButton>
          </div>
          <p className="quiet">You can present the deck as it is, or paste the fix request into the same AI chat.</p>
          <ul>
            {fixes.map((p, i) => (
              <li key={i}>
                {p.slide && <button className="link" onClick={() => onGo(p.slide! - 1)}>Slide {p.slide}</button>} {p.text}
              </li>
            ))}
          </ul>
        </>
      )}
      {notes.length > 0 && (
        <>
          <h2>Changed when opening</h2>
          <ul>{notes.map((p, i) => <li key={i}>{p.text}</li>)}</ul>
        </>
      )}
    </section>
  )
}

function PasteDialog({ onOpen, onClose }: { onOpen: (text: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [text, setText] = useState('')
  useEffect(() => dialog.current!.showModal(), [])
  return (
    <dialog ref={dialog} onClose={onClose}>
      <h2>Paste the AI's reply</h2>
      <p>Paste all of it. Any text around the HTML is ignored.</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-label="Deck HTML" autoFocus />
      <div className="row">
        <button className="primary" disabled={!text.trim()} onClick={() => { onClose(); onOpen(text) }}>Open deck</button>
        <button onClick={onClose}>Cancel</button>
      </div>
    </dialog>
  )
}

function CopyButton({ text, children }: { text: string; children: string }) {
  const [state, setState] = useState('')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setState('Copied')
    } catch {
      setState('Copying was blocked')
    }
    setTimeout(() => setState(''), 2000)
  }
  return <button onClick={copy} aria-live="polite">{state || children}</button>
}
