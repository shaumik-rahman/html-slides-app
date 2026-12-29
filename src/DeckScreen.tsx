import { useCallback, useEffect, useRef, useState } from 'react'
import logo from './assets/udvash.png'
import { type Opened, PasteDialog } from './App'
import { applyUpdate, deckForAi, instructions, planUpdate, replaceSlide, slideForAi, type Update } from './deck/ai'
import { checkDeck, fixRequest } from './deck/check'
import { addBoard, addSlide, BOARDS, deleteSlide, duplicateSlide, insertBlocks, moveSlide, setData } from './deck/edit'
import { readPicture, saveFile } from './deck/files'
import { type Deck, type Problem } from './deck/load'
import { deckToHtml, portableHtml } from './deck/save'
import { dropDraft, putDraft } from './deck/store'
import { needsTidy, tidyDeck } from './deck/tidy'
import { makeBlock, makePicture, NEW_BLOCKS, type NewBlock } from './editor/blocks'
import { Editor, type EditorHandle } from './editor/Editor'
import { Panel } from './editor/Panel'
import type { TextEdit } from './editor/text'
import { useHistory } from './history'
import { printDeck, printsWrong, readRange } from './print/pages'
import { openNotes } from './stage/Notes'
import { Present } from './stage/Present'
import { Thumbnails } from './stage/Thumbnails'
import { askFile, CopyButton, copyText, Dialog, Icon, isTyping, Menu } from './ui'

const AUTOSAVE_MS = 1500
/** Longer in a show, because copying a big deck can hold up the pen for a moment. */
const AUTOSAVE_SHOW_MS = 6000
const BIG = 20_000_000

interface Props {
  opened: Opened
  onOpen: () => void
  onPaste: () => void
  onClose: () => void
  onError: (message: string) => void
}

export function DeckScreen({ opened, onOpen, onPaste, onClose, onError }: Props) {
  const history = useHistory<Deck>(opened.deck)
  const deck = history.value
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<string[]>([])
  const [typing, setTyping] = useState<TextEdit>()
  const [presenting, setPresenting] = useState<{ notes?: string }>()
  const [shift, setShift] = useState(0)
  const [problems, setProblems] = useState<Problem[]>(opened.notes)
  const [dialog, setDialog] = useState<'replace' | 'update' | 'pdf' | 'single'>()
  const [plan, setPlan] = useState<Update>()
  const [message, setMessage] = useState('')
  const [spot, setSpot] = useState(opened.spot)
  const [size, setSize] = useState(0)
  // What the file holds. Undefined if there is no file with this deck yet.
  const [saved, setSaved] = useState<Deck | undefined>(opened.unsaved ? undefined : opened.deck)
  const [kept, setKept] = useState<Deck>()
  const editor = useRef<EditorHandle>(null)
  const [ready, setReady] = useState<EditorHandle | null>(null)
  useEffect(() => setReady(editor.current), [])

  const at = Math.min(index, deck.slides.length - 1)
  const { get, push, amend } = history

  const go = useCallback((to: number) => {
    editor.current?.finishText()
    setSelected([])
    setIndex(Math.max(0, Math.min(get().slides.length - 1, to)))
  }, [get])
  const edit = useCallback((next: Deck, key?: string) => push(next, at, key), [push, at])
  /** An edit to the list of slides. `to` is the slide to show after it. */
  const editSlides = (change: (deck: Deck) => Deck, to: number) => {
    editor.current?.finishText()
    push(change(get()), at)
    setSelected([])
    setIndex(to)
  }
  const step = (move: () => number | undefined) => {
    editor.current?.finishText()
    const where = move()
    if (where === undefined) return
    const now = get()
    const to = Math.min(where, now.slides.length - 1)
    setIndex(to)
    setSelected((ids) => (to === at ? ids.filter((id) => now.slides[to].querySelector(`:scope > [id="${CSS.escape(id)}"]`)) : []))
  }
  const undo = () => step(history.undo)
  const redo = () => step(history.redo)
  const addonState = useCallback((id: string, state: unknown) => {
    if (JSON.stringify(get().data.addons[id]?.state) === JSON.stringify(state)) return
    amend((d) => setData(d, 'addons', id, { state }))
  }, [amend, get])

  // Check again a moment after each change. Only slides that changed are measured.
  const { slides, sheet } = deck
  useEffect(() => {
    let current = true
    const timer = setTimeout(async () => {
      const found = await checkDeck(get())
      if (current) setProblems([...found, ...opened.notes])
    }, saved === deck ? 0 : 700)
    return () => { current = false; clearTimeout(timer) }
  }, [slides, sheet])

  // Keep a copy of unsaved work in this browser.
  const spotRef = useRef(spot)
  spotRef.current = spot
  const keep = useCallback(async (d: Deck) => {
    const html = deckToHtml(d)
    setSize(html.length)
    try {
      await putDraft({ id: opened.draftId, title: d.title, savedAt: Date.now(), html, spot: spotRef.current })
      setKept(d)
    } catch {
      onError('This browser could not keep a recovery copy, perhaps because the disk is full. Save the deck to a file soon.')
    }
  }, [opened.draftId, onError])
  const dirty = deck !== saved
  const autosave = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    if (!dirty) {
      dropDraft(opened.draftId).catch(() => {})
      return
    }
    autosave.current = setTimeout(() => keep(deck), presenting ? AUTOSAVE_SHOW_MS : AUTOSAVE_MS)
    return () => clearTimeout(autosave.current)
  }, [deck, dirty, keep, opened.draftId, presenting])
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      editor.current?.finishText()
      const now = get()
      if (now === saved || now === kept) return
      keep(now)
      e.preventDefault()
    }
    window.addEventListener('beforeunload', leave)
    return () => window.removeEventListener('beforeunload', leave)
  }, [get, saved, kept, keep])

  const tell = (text: string) => {
    setMessage(text)
    setTimeout(() => setMessage((m) => (m === text ? '' : m)), 5000)
  }
  const attempt = async (work: () => Promise<void> | void) => {
    try {
      await work()
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
    }
  }
  const save = (as = false) => attempt(async () => {
    editor.current?.finishText()
    const now = get()
    // Without the player the deck still opens in the app, so a missing file must not stop a save.
    const plain = deckToHtml(now)
    const html = await portableHtml(now, plain).catch(() => undefined)
    setSize(plain.length)
    const to = await saveFile(html ?? plain, as ? { name: spot.name } : spot)
    if (!to) return
    clearTimeout(autosave.current)
    setSpot(to)
    setSaved(now)
    tell(`${to.handle ? 'Saved to' : 'Downloaded as'} ${to.name}${html ? '' : '. It opens in this app only. Reload the app and save again to open it elsewhere.'}`)
  })
  const leave = async (then: () => void) => {
    editor.current?.finishText()
    clearTimeout(autosave.current)
    if (get() !== saved) await keep(get())
    then()
  }
  const present = (withNotes = false) => {
    editor.current?.finishText()
    const notes = withNotes ? openNotes() : undefined
    if (withNotes && !notes) return onError('The browser blocked the notes window. Allow pop-ups for this site, then try again.')
    setSelected([])
    setPresenting({ notes })
  }
  const insert = (kind: NewBlock) => {
    editor.current?.finishText()
    const block = makeBlock(kind)
    edit(insertBlocks(get(), at, [block]))
    setSelected([block.id])
  }
  const insertPicture = (file?: File) => attempt(async () => {
    const chosen = file ?? (await askFile('image/*'))
    if (!chosen) return
    const block = await makePicture(await readPicture(chosen))
    edit(insertBlocks(get(), at, [block]))
    setSelected([block.id])
  })
  const copyForAi = async (text: string, what: string) => {
    if (await copyText(text)) tell(`${what} copied. Paste it into Claude or Gemini and say what to change at the end.`)
    else onError('The browser blocked copying. Allow clipboard access for this site, then try again.')
  }
  const tidy = () => attempt(async () => {
    editor.current?.finishText()
    edit(await tidyDeck(get()))
    tell('Every piece can now be moved. Check the slides, and press Undo if something looks wrong.')
  })

  const latest = useRef({ undo, redo, save, go, at, insertPicture })
  latest.current = { undo, redo, save, go, at, insertPicture }
  useEffect(() => {
    if (presenting) return
    const onKey = (e: KeyboardEvent) => {
      const now = latest.current
      const command = (e.ctrlKey || e.metaKey) && !e.altKey
      const key = e.key.toLowerCase()
      if (command && key === 's') {
        e.preventDefault()
        now.save(e.shiftKey)
        return
      }
      if (e.defaultPrevented || document.querySelector('dialog[open]') || isTyping(e.composedPath()[0])) return
      if (command && (key === 'z' || key === 'y')) {
        e.preventDefault()
        if (key === 'y' || e.shiftKey) now.redo()
        else now.undo()
        return
      }
      const move = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 }[e.key]
      if (!move || command) return
      e.preventDefault()
      now.go(now.at + move)
    }
    const drop = (e: DragEvent) => {
      const file = e.dataTransfer?.files[0]
      if (file?.type.startsWith('image/')) latest.current.insertPicture(file)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('drop', drop)
    }
  }, [presenting])

  const count = deck.slides.length
  const status = !dirty ? '' : kept === deck ? 'Not saved to a file. A copy is kept on this computer.' : 'Unsaved changes'
  const notes: Problem[] = size > BIG
    ? [{ kind: 'note', text: `This deck is ${Math.round(size / 1e6)} MB. Saving and opening will be slow. Smaller pictures or 3D models would help.` }]
    : []

  return (
    <div
      className="deck-screen"
      onPointerDownCapture={(e) => {
        const el = e.target as Element
        if (typing && !el.closest('.edit-area') && !el.closest('[data-keep-text]')) editor.current?.finishText()
      }}
    >
      <header>
        <button onClick={() => leave(onClose)}>Close deck</button>
        <div className="title"><h1>{deck.title}</h1><span role="status">{message || status}</span></div>
        <div className="pair-buttons">
          <button onClick={undo} disabled={!history.canUndo && !typing} aria-label="Undo" title="Undo (Ctrl+Z)"><Icon name="undo" /></button>
          <button onClick={redo} disabled={!history.canRedo} aria-label="Redo" title="Redo (Ctrl+Y)"><Icon name="redo" /></button>
        </div>
        <Menu label="Insert" items={[
          ...(['text', 'box', 'ellipse', 'line', 'arrow'] as const).map((k) => ({ name: NEW_BLOCKS[k].name, act: () => insert(k) })),
          { name: 'Picture', act: () => insertPicture() },
          { name: NEW_BLOCKS.equation.name, act: () => insert('equation') },
          null,
          ...(['calculator', 'gas', 'simulation', 'model3d', 'phet'] as const).map((k) => ({ name: NEW_BLOCKS[k].name, act: () => insert(k) })),
        ]} />
        <Menu label="AI" items={[
          { name: 'Copy this slide for AI', act: () => copyForAi(slideForAi(get(), at), 'Slide') },
          { name: 'Replace this slide from AI', act: () => setDialog('replace') },
          null,
          { name: 'Copy whole deck for AI', act: () => copyForAi(deckForAi(get()), 'Deck') },
          { name: 'Update whole deck from AI', act: () => setDialog('update') },
          null,
          { name: 'Copy AI instructions', act: () => copyForAi(instructions, 'Instructions') },
        ]} />
        <Menu label="File" items={[
          { name: 'Save', hint: 'Ctrl+S', act: () => save() },
          { name: 'Save as', act: () => save(true) },
          null,
          { name: 'Save as PDF', act: () => setDialog('pdf') },
          { name: 'Export a copy to share', act: () => setDialog('single') },
          null,
          { name: 'Open another deck', act: () => leave(onOpen) },
          { name: 'Paste another deck', act: () => leave(onPaste) },
        ]} />
        <button onClick={() => save()} disabled={!dirty && !typing}>Save</button>
        <button onClick={() => present(true)}>Present with notes</button>
        <button className="primary" onClick={() => present()}>Present</button>
        <img className="logo" src={logo} alt="Udvash" />
      </header>

      <aside>
        <Thumbnails deck={deck} current={at} onPick={go} onMove={(from, to) => editSlides((d) => moveSlide(d, from, to), to)} />
        <div className="slide-tools" role="group" aria-label="Slides">
          <Menu label={<Icon name="plus" />} name="Add a slide" className="upward" items={[
            { name: 'Slide with title and text', act: () => editSlides((d) => addSlide(d, at), at + 1) },
            null,
            ...Object.entries(BOARDS).map(([look, name]) => ({
              name: `Board page: ${name.toLowerCase()}`, act: () => editSlides((d) => addBoard(d, at, look as keyof typeof BOARDS), at + 1),
            })),
          ]} />
          <button aria-label="Copy this slide" title="Copy this slide" onClick={() => editSlides((d) => duplicateSlide(d, at), at + 1)}><Icon name="copy" /></button>
          <button aria-label="Move slide up" title="Move slide up" disabled={at === 0} onClick={() => editSlides((d) => moveSlide(d, at, at - 1), at - 1)}><Icon name="up" /></button>
          <button aria-label="Move slide down" title="Move slide down" disabled={at === count - 1} onClick={() => editSlides((d) => moveSlide(d, at, at + 1), at + 1)}><Icon name="down" /></button>
          <button aria-label="Delete this slide" title="Delete this slide" disabled={count === 1} onClick={() => editSlides((d) => deleteSlide(d, at), Math.min(at, count - 2))}><Icon name="trash" /></button>
        </div>
      </aside>

      <main>
        <Editor
          handle={editor} deck={deck} get={get} index={at} selected={selected} live={!presenting}
          onSelect={setSelected} onEdit={edit} onAddonState={addonState} onTyping={setTyping} onError={onError}
          onOpenBlock={(id) => {
            setSelected([id])
            requestAnimationFrame(() => document.querySelector<HTMLElement>('#latex, #replace-picture')?.focus())
          }}
          onPasteDeck={(html) => attempt(() => setPlan(planUpdate(get(), html)))}
        />
      </main>
      <aside className="side">
        <Panel deck={deck} get={get} index={at} selected={selected} editor={ready} typing={typing} onEdit={edit} onError={onError} />
      </aside>
      <Report
        problems={[...problems, ...notes]}
        onGo={go} onTidy={needsTidy(deck) ? tidy : undefined}
      />

      {presenting && (
        <Present
          history={history} start={at} notes={presenting.notes} shift={shift} onShift={setShift} onAddonState={addonState}
          onExit={(i) => { setIndex(i); setPresenting(undefined) }}
        />
      )}
      {dialog === 'replace' && (
        <PasteDialog
          title={`Replace slide ${at + 1} from AI`} action="Replace slide" onClose={() => setDialog(undefined)}
          about="Paste the AI's whole reply. Your writing on the slide stays, and Undo brings the old slide back."
          onText={(text) => attempt(() => {
            const { deck: next, note } = replaceSlide(get(), at, text)
            edit(next)
            setSelected([])
            tell(note || `Slide ${at + 1} replaced.${next.data.ink[next.slides[at].id] ? ' Check that your writing still fits.' : ''}`)
          })}
        />
      )}
      {dialog === 'update' && (
        <PasteDialog
          title="Update whole deck from AI" action="Show what changes" onClose={() => setDialog(undefined)}
          about="Paste the AI's whole reply. Nothing changes until you have seen the differences."
          onText={(text) => attempt(() => setPlan(planUpdate(get(), text)))}
        />
      )}
      {plan && (
        <UpdateDialog
          plan={plan} onClose={() => setPlan(undefined)}
          onApply={(keepIds) => {
            editor.current?.finishText()
            edit(applyUpdate(get(), plan, keepIds))
            setPlan(undefined)
            setSelected([])
            tell('Deck updated. Press Undo to go back.')
          }}
        />
      )}
      {(dialog === 'pdf' || dialog === 'single') && (
        <ExportDialog deck={deck} kind={dialog} onError={onError} onClose={() => setDialog(undefined)} />
      )}
    </div>
  )
}

function UpdateDialog({ plan, onApply, onClose }: { plan: Update; onApply: (keep: Set<string>) => void; onClose: () => void }) {
  const [keep, setKeep] = useState(() => new Set(plan.removed.filter((r) => r.hasInk).map((r) => r.slide.id)))
  const { added, changed, removed, note, incoming } = plan
  const list = (numbers: number[]) => numbers.map((i) => i + 1).join(', ')
  const marked = changed.filter((c) => c.hasInk).map((c) => c.index)
  return (
    <Dialog title="Update this deck?" onClose={onClose}>
      {note && <p className="warn">{note}</p>}
      {!added.length && !changed.length && !removed.length && <p>The slides are the same as before.</p>}
      <ul>
        {changed.length > 0 && <li>Changed: slide {list(changed.map((c) => c.index))}</li>}
        {added.length > 0 && <li>New: slide {list(added)}</li>}
        {removed.length > 0 && <li>Not in the AI's reply: {removed.length === 1 ? '1 slide' : `${removed.length} slides`}</li>}
      </ul>
      {marked.length > 0 && <p>You wrote on slide {list(marked)}. The writing stays, but check that it still fits.</p>}
      {removed.length > 0 && (
        <fieldset>
          <legend>Tick the slides to keep</legend>
          {removed.map((r) => (
            <label key={r.slide.id}>
              <input
                type="checkbox" checked={keep.has(r.slide.id)}
                onChange={(e) => {
                  const next = new Set(keep)
                  if (e.target.checked) next.add(r.slide.id)
                  else next.delete(r.slide.id)
                  setKeep(next)
                }}
              />
              Slide {r.number}: {r.slide.querySelector('.block')?.textContent?.trim().slice(0, 60) || 'no title'}{r.hasInk && ' (has your writing)'}
            </label>
          ))}
        </fieldset>
      )}
      <p className="quiet">The new deck has {incoming.slides.length} slides, plus any you keep. Undo brings the old deck back.</p>
      <div className="row">
        <button className="primary" onClick={() => onApply(keep)}>Update deck</button>
        <button onClick={onClose}>Cancel</button>
      </div>
    </Dialog>
  )
}

function ExportDialog({ deck, kind, onError, onClose }: { deck: Deck; kind: 'pdf' | 'single'; onError: (m: string) => void; onClose: () => void }) {
  const [ink, setInk] = useState(true)
  const [boards, setBoards] = useState(true)
  const [range, setRange] = useState('')
  const [progress, setProgress] = useState('')
  const prints = kind === 'pdf' && !printsWrong
  const picked = readRange(range, deck.slides.length)
  const indexes = picked?.filter((i) => boards || !deck.slides[i].dataset.board) ?? []
  const run = async () => {
    setProgress('Preparing…')
    const options = { indexes, ink, onProgress: (done: number, of: number) => setProgress(`Preparing slide ${Math.min(done + 1, of)} of ${of}…`) }
    try {
      if (prints) await printDeck(deck, options)
      else {
        const file = kind === 'pdf'
          ? await (await import('./print/pdf')).pdfFile(deck, options)
          : new Blob([await (await import('./print/standalone')).standaloneHtml(deck, options)], { type: 'text/html' })
        const link = document.createElement('a')
        link.href = URL.createObjectURL(file)
        link.download = `${deck.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'slides'}${kind === 'pdf' ? '.pdf' : ' (to share).html'}`
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
      }
      onClose()
    } catch (e) {
      onError(`The export stopped: ${e instanceof Error ? e.message : e}`)
      onClose()
    }
  }
  return (
    <Dialog title={kind === 'pdf' ? 'Save as PDF' : 'Export a copy to share'} onClose={onClose}>
      <p>{kind === 'pdf' && !prints
        ? 'You get a PDF file with one slide on each page.'
        : prints
        ? 'The browser\'s print window opens next. Choose "Save as PDF" there.'
        : 'You get one HTML file for students or an LMS. It opens in any browser, with working simulations, and leaves out your speaker notes.'}</p>
      <label className="check"><input type="checkbox" checked={ink} onChange={(e) => setInk(e.target.checked)} /> Include my writing</label>
      <label className="check"><input type="checkbox" checked={boards} onChange={(e) => setBoards(e.target.checked)} /> Include board pages</label>
      <label>Slides
        <input value={range} onChange={(e) => setRange(e.target.value)} placeholder={`All, or for example 1-3, ${Math.min(7, deck.slides.length)}`} aria-invalid={!picked} />
      </label>
      {!picked && <p className="warn">Write slide numbers from 1 to {deck.slides.length}, such as 1-3, 5.</p>}
      <div className="row">
        <button className="primary" disabled={!indexes.length || !!progress} onClick={run}>{progress || (prints ? `Print ${indexes.length} ${indexes.length === 1 ? 'page' : 'pages'}` : kind === 'pdf' ? `Save ${indexes.length} ${indexes.length === 1 ? 'page' : 'pages'}` : 'Export')}</button>
        <button onClick={onClose}>Cancel</button>
      </div>
    </Dialog>
  )
}

function Report({ problems, onGo, onTidy }: { problems: Problem[]; onGo: (index: number) => void; onTidy?: () => void }) {
  const [closed, setClosed] = useState(false)
  const fixes = problems.filter((p) => p.kind === 'fix')
  const notes = problems.filter((p) => p.kind === 'note')
  if (!problems.length) return null
  return (
    <section className="report" aria-label="Deck check">
      <div className="report-head">
        <h2>{!fixes.length ? 'Good to know' : fixes.length === 1 ? '1 thing to fix' : `${fixes.length} things to fix`}</h2>
        {fixes.length > 0 && <CopyButton text={fixRequest(problems)}>Copy fix request</CopyButton>}
        {onTidy && <button onClick={onTidy}>Make every piece movable</button>}
        <button className="link" onClick={() => setClosed(!closed)}>{closed ? 'Show' : 'Hide'}</button>
      </div>
      {!closed && (
        <>
          {fixes.length > 0 && (
            <>
              <p className="quiet">You can present the deck as it is, fix it here, or paste the fix request into the same AI chat.</p>
              <ul>
                {fixes.map((p, i) => (
                  <li key={i}>
                    {p.slide && <button className="link" onClick={() => onGo(p.slide! - 1)}>Slide {p.slide}</button>} {p.text}
                  </li>
                ))}
              </ul>
            </>
          )}
          {notes.length > 0 && <ul>{notes.map((p, i) => <li key={i}>{p.text}</li>)}</ul>}
        </>
      )}
    </section>
  )
}
