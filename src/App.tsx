import { useCallback, useEffect, useRef, useState } from 'react'
import spec from '../SLIDE_SPEC.md?raw'
import banglaSample from '../samples/bangla-pressure.html?raw'
import { instructions } from './deck/ai'
import { canPick, type FileSpot, pickFile } from './deck/files'
import { type Deck, loadDeck, type Problem } from './deck/load'
import { clearDrafts, type Draft, dropDraft, listDrafts } from './deck/store'
import { DeckScreen } from './DeckScreen'
import logo from './assets/udvash.png'
import { CopyButton, Dialog, isTyping } from './ui'
import { useUpdate } from './update'

const englishSample = spec.match(/```html\n([\s\S]*?)```/)![1]

export interface Opened {
  /** New for every opened deck, so nothing carries over from the last one. */
  key: number
  deck: Deck
  notes: Problem[]
  spot: FileSpot
  draftId: string
  /** The deck holds work that is in no file yet. */
  unsaved: boolean
}

const looksLikeDeck = (text: string) => /<(section|main|html)\b/i.test(text)

export function App() {
  const [opened, setOpened] = useState<Opened>()
  const [error, setError] = useState('')
  const [pasting, setPasting] = useState(false)
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const count = useRef(0)

  const open = useCallback((text: string, from: { spot?: FileSpot; draftId?: string; unsaved?: boolean } = {}) => {
    setError('')
    try {
      const { deck, notes } = loadDeck(text)
      const name = `${deck.title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'slides'}.html`
      setOpened({
        key: ++count.current, deck, notes, spot: from.spot ?? { name },
        draftId: from.draftId ?? crypto.randomUUID(), unsaved: from.unsaved ?? false,
      })
      setPasting(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])
  const openFile = useCallback(async (file?: File, handle?: FileSystemFileHandle) => {
    if (!file) return
    if (/\.html?$/i.test(file.name) || file.type === 'text/html') {
      open(await file.text(), { spot: { name: file.name, handle, modified: handle && file.lastModified } })
    } else setError(`"${file.name}" is not an HTML file. Choose the .html file the AI gave you.`)
  }, [open])
  const choose = useCallback(async () => {
    if (!canPick()) return input.current!.click()
    try {
      const picked = await pickFile()
      if (picked) await openFile(picked.file, picked.handle)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [openFile])

  const isOpen = useRef(false)
  isOpen.current = !!opened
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
    const drop = async (e: DragEvent) => {
      if (!hasFile(e)) return
      e.preventDefault()
      setDragging(false)
      const file = e.dataTransfer?.files[0]
      if (isOpen.current && file?.type.startsWith('image/')) return // the open deck takes pictures
      // The handle lets Save write to this same file. It must be asked for before anything is awaited.
      const item = e.dataTransfer?.items[0] as (DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> }) | undefined
      const handle = await item?.getAsFileSystemHandle?.().catch(() => null)
      openFile(file, handle?.kind === 'file' ? (handle as FileSystemFileHandle) : undefined)
    }
    const paste = (e: ClipboardEvent) => {
      if (isOpen.current || isTyping(e.target)) return
      const text = e.clipboardData?.getData('text/plain') ?? ''
      if (looksLikeDeck(text)) open(text, { unsaved: true })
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
  }, [open, openFile])

  return (
    <>
      <input
        ref={input} type="file" accept=".html,.htm,text/html" hidden
        onChange={(e) => { openFile(e.target.files?.[0]); e.target.value = '' }}
      />
      {opened ? (
        <DeckScreen
          key={opened.key} opened={opened} onOpen={choose} onPaste={() => setPasting(true)}
          onClose={() => { setOpened(undefined); setError('') }} onError={setError}
        />
      ) : (
        <Home
          onChoose={choose} onPaste={() => setPasting(true)} onSample={(html) => open(html)}
          onDraft={(d) => open(d.html, { spot: d.spot, draftId: d.id, unsaved: true })}
        />
      )}
      {error && (
        <div className="toast" role="alert">
          <p>{error}</p>
          <button onClick={() => setError('')}>Close</button>
        </div>
      )}
      {pasting && (
        <PasteDialog title="Paste the AI's reply" action="Open deck" onText={(text) => open(text, { unsaved: true })} onClose={() => setPasting(false)} />
      )}
      {dragging && <div className="drop-hint">Drop the file to open it</div>}
    </>
  )
}

function Home({ onChoose, onPaste, onSample, onDraft }: {
  onChoose: () => void
  onPaste: () => void
  onSample: (html: string) => void
  onDraft: (draft: Draft) => void
}) {
  const [drafts, setDrafts] = useState<Draft[]>([])
  const refresh = () => listDrafts().then(setDrafts, () => {})
  useEffect(() => { refresh() }, [])
  const update = useUpdate()
  return (
    <main className="home">
      <img className="logo" src={logo} alt="Udvash" />
      <section className="home-open">
        <h1>Open a slide deck</h1>
        <p>Drop the HTML file from your AI anywhere on this page, or choose how to open it.</p>
        <div className="row">
          <button className="primary" onClick={onChoose}>Choose a file</button>
          <button onClick={onPaste}>Paste HTML</button>
        </div>
        <p className="quiet">
          Or try a sample:{' '}
          <button className="link" onClick={() => onSample(englishSample)}>English</button>{' '}
          <button className="link" lang="bn" onClick={() => onSample(banglaSample)}>বাংলা</button>
        </p>
      </section>
      <section className="home-ai">
        <h2>No deck yet?</h2>
        <p>Copy the instructions, paste them into Claude or Gemini, and add your topic at the end. Bring the HTML it writes back here.</p>
        <CopyButton text={instructions}>Copy AI instructions</CopyButton>
      </section>
      {drafts.length > 0 && (
        <section className="drafts" aria-label="Unsaved work">
          <h2>Unsaved work on this computer</h2>
          <p className="quiet">Anyone who uses this computer can open these. Save your deck to a file, then clear it here.</p>
          <ul>
            {drafts.map((d) => (
              <li key={d.id}>
                <span><b>{d.title}</b> <time>{new Date(d.savedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</time></span>
                <button onClick={() => onDraft(d)}>Open</button>
                <button onClick={() => { if (confirm(`Delete the unsaved copy of "${d.title}"? This cannot be undone.`)) dropDraft(d.id).then(refresh) }}>Delete</button>
              </li>
            ))}
          </ul>
          <button onClick={() => { if (confirm('Delete every unsaved copy on this computer? This cannot be undone.')) clearDrafts().then(refresh) }}>
            Clear decks from this computer
          </button>
        </section>
      )}
      <footer>
        <span>Decks stay on this computer. Nothing is uploaded.</span>
        {update && <button className="link" onClick={update}>A new version is ready. Load it</button>}
        <a href="/pen-test.html">Test a smart board pen</a>
      </footer>
    </main>
  )
}

export function PasteDialog({ title, about, action, onText, onClose }: {
  title: string
  about?: string
  action: string
  onText: (text: string) => void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{about ?? 'Paste all of it. Any text around the HTML is ignored.'}</p>
      <textarea className="tall" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-label="Deck HTML" autoFocus />
      <div className="row">
        <button className="primary" disabled={!text.trim()} onClick={() => { onClose(); onText(text) }}>{action}</button>
        <button onClick={onClose}>Cancel</button>
      </div>
    </Dialog>
  )
}
