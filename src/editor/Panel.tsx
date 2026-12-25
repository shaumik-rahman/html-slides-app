import { type ReactNode, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import addonSpec from '../../ADDON_SPEC.md?raw'
import { phetUrl } from '../addons-host/runner'
import { editBlock, editSlide, type Layer, placeBlock, reorder, setData, setPicture, setStyle } from '../deck/edit'
import { readPicture } from '../deck/files'
import { type Deck, findBlock } from '../deck/load'
import { DECK_FONTS } from '../fonts'
import { askFile, CopyButton } from '../ui'
import type { Align, EditorHandle } from './Editor'
import { boundsOf, frameOf } from './geometry'
import type { TextEdit } from './text'

interface Props {
  deck: Deck
  get: () => Deck
  index: number
  selected: string[]
  editor: EditorHandle | null
  typing?: TextEdit
  onEdit: (deck: Deck, key?: string) => void
  onError: (message: string) => void
}

const FAMILIES: Record<string, string> = {
  Inter: `"Inter", "Noto Sans Bengali", sans-serif`,
  'Source Serif 4': `"Source Serif 4", "Noto Serif Bengali", serif`,
  'JetBrains Mono': `"JetBrains Mono", "Noto Sans Bengali", monospace`,
  'Times New Roman + Kalpurush': `"Times New Roman", "Kalpurush", "Noto Sans Bengali", serif`,
  'Times New Roman + Hind Siliguri': `"Times New Roman", "Hind Siliguri", "Noto Sans Bengali", serif`,
}
const namesIn = (family: string) => family.split(',').map((f) => f.trim().replace(/["']/g, ''))
/** The choice that this font-family is, or else its first font. */
const fontOf = (family: string) => {
  const names = namesIn(family)
  return Object.keys(FAMILIES).find((k) => namesIn(FAMILIES[k]).join() === names.join()) ?? names[0]
}
const BASIC = ['#ffffff', '#000000', '#e5383b', '#f2b84b', '#2a9d5c', '#2f7de1']

/** The colours the deck already uses, then a few plain ones. */
function paletteOf(css: string): string[] {
  const used = (css.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) ?? []).map((c) =>
    c.length === 4 ? `#${[...c.slice(1)].map((d) => d + d).join('')}`.toLowerCase() : c.toLowerCase(),
  )
  return [...new Set([...used.slice(0, 40), ...BASIC])].slice(0, 12)
}

function toHex(color: string): string {
  const [r, g, b, a = 1] = (color.match(/[\d.]+/g) ?? []).map(Number)
  return a === 0 || b === undefined ? '' : `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
}

export function Panel(props: Props) {
  const { deck, get, index, selected, editor, typing, onEdit } = props
  const slide = deck.slides[index]
  const palette = useMemo(() => paletteOf(deck.css), [deck.css])
  const [look, setLook] = useState<Record<string, string>>({})
  const [place, setPlace] = useState({ x: 0, y: 0, w: 0, h: 0 })
  const blocks = selected.flatMap((id) => findBlock(slide, id) ?? [])
  const one = blocks.length === 1 ? blocks[0] : undefined
  const key = selected.join()

  useLayoutEffect(() => {
    const el = editor && selected[0] && editor.slide.stage.block(selected[0])
    if (!el) return
    const s = getComputedStyle(el)
    setLook({
      color: toHex(s.color), background: toHex(s.backgroundColor), size: String(Math.round(parseFloat(s.fontSize) * 10) / 10),
      align: s.textAlign, font: fontOf(s.fontFamily), radius: String(parseFloat(s.borderTopLeftRadius) || 0),
      line: String(Math.round((parseFloat(s.lineHeight) / parseFloat(s.fontSize)) * 100) / 100 || 1.5),
      bold: String(Number(s.fontWeight) >= 600), italic: String(s.fontStyle === 'italic'), rotate: String(parseFloat(s.rotate) || 0),
    })
    const f = frameOf(el, editor.slide.space)
    const b = boundsOf(f)
    setPlace({ x: b.left, y: b.top, w: f.w, h: f.h })
  }, [deck, index, key, editor])

  /** Change every selected block. */
  const change = (what: string, act: (block: HTMLElement) => void) => {
    editor?.finishText()
    onEdit(editSlide(get(), index, (s) => selected.forEach((id) => { const b = findBlock(s, id); if (b) act(b) })), `${what}:${key}`)
  }
  const types = new Set(blocks.map((b) => b.dataset.type))
  const wordy = blocks.some((b) => b.dataset.type === 'text' || b.dataset.type === 'math' || (b.dataset.type === 'shape' && !!b.textContent?.trim()))

  if (!blocks.length) return <SlidePanel {...props} palette={palette} />

  const moveTo = (part: Partial<typeof place>) => {
    if (!one || !editor) return
    editor.finishText()
    const el = editor.slide.stage.block(one.id)!
    const { left, top } = getComputedStyle(el)
    const f = frameOf(el, editor.slide.space)
    const w = part.w ?? f.w
    const h = part.h ?? f.h
    const b = boundsOf(f)
    // Turned blocks keep their middle, so that x and y stay what they were.
    const fixed = f.angle ? [(f.w - w) / 2, (f.h - h) / 2] : [0, 0]
    onEdit(editBlock(get(), index, one.id, (block) => placeBlock(block, {
      left: parseFloat(left) + (part.x === undefined ? 0 : part.x - b.left) + fixed[0],
      top: parseFloat(top) + (part.y === undefined ? 0 : part.y - b.top) + fixed[1],
      width: w, height: part.h === undefined && !one.style.height ? undefined : h,
    }, part.w !== undefined || part.h !== undefined)), `place:${one.id}`)
  }
  const layer = (where: Layer) => {
    editor?.finishText()
    onEdit(editSlide(get(), index, (s) => reorder(s, selected, where)))
  }
  const word = (command: string, style: () => void) => () => (typing ? typing.run(command) : style())

  return (
    <div className="panel">
      {wordy && (
        <Group title="Text">
          <div className="tools" data-keep-text>
            <Tool name="Bold" on={look.bold === 'true'} act={word('bold', () => change('bold', (b) => setStyle(b, { fontWeight: look.bold === 'true' ? '400' : '700' })))}><b>B</b></Tool>
            <Tool name="Italic" on={look.italic === 'true'} act={word('italic', () => change('italic', (b) => setStyle(b, { fontStyle: look.italic === 'true' ? 'normal' : 'italic' })))}><i>I</i></Tool>
            <Tool name="Superscript" disabled={!typing} act={() => typing!.run('superscript')}>x²</Tool>
            <Tool name="Subscript" disabled={!typing} act={() => typing!.run('subscript')}>x₂</Tool>
          </div>
          {!typing && types.has('text') && <p className="quiet">Double-click the text to change words.</p>}
          {!types.has('math') && (
            <label>Font
              <select value={FAMILIES[look.font] ? look.font : ''} onChange={(e) => change('font', (b) => setStyle(b, { fontFamily: FAMILIES[e.target.value] }))}>
                {!FAMILIES[look.font] && <option value="">{DECK_FONTS.includes(look.font) ? look.font : 'Deck font'}</option>}
                {Object.keys(FAMILIES).map((f) => <option key={f}>{f}</option>)}
              </select>
            </label>
          )}
          <div className="pair">
            <Num label="Size" value={Number(look.size)} min={8} onChange={(v) => change('size', (b) => setStyle(b, { fontSize: `${v}px` }))} />
            <Num label="Line height" value={Number(look.line)} min={0.8} step={0.1} onChange={(v) => change('line', (b) => setStyle(b, { lineHeight: String(v) }))} />
          </div>
          <div className="tools">
            {(['left', 'center', 'right'] as const).map((a) => (
              <Tool key={a} name={`Align text ${a}`} on={look.align === a || (a === 'left' && look.align === 'start')} act={() => change('align', (b) => setStyle(b, { textAlign: a }))}>
                <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={{ left: 'M4 6h16M4 12h10M4 18h13', center: 'M4 6h16M7 12h10M5.500 18h13', right: 'M4 6h16M10 12h10M7 18h13' }[a]} /></svg>
              </Tool>
            ))}
          </div>
        </Group>
      )}
      {one?.dataset.type === 'math' && (
        <Group title="Equation">
          <label>LaTeX
            <textarea
              id="latex" rows={4} spellCheck={false} value={one.dataset.math ?? ''}
              onChange={(e) => onEdit(editBlock(get(), index, one.id, (b) => { b.dataset.math = e.target.value }), `math:${one.id}`)}
            />
          </label>
        </Group>
      )}
      {(wordy || types.has('shape')) && (
        <Group title="Colour">
          <Color
            label={typing ? 'Selected words' : types.has('shape') && !wordy ? 'Line' : 'Text'} value={look.color} palette={palette} keepText
            onChange={(c) => (typing ? typing.run('foreColor', c) : change('color', (b) => setStyle(b, { color: c })))}
          />
          {!typing && <Color label="Fill" value={look.background} palette={palette} none onChange={(c) => change('fill', (b) => setStyle(b, { background: c || 'none' }))} />}
          {!typing && types.has('shape') && <Num label="Round corners" value={Number(look.radius)} min={0} onChange={(v) => change('radius', (b) => setStyle(b, { borderRadius: `${v}px` }))} />}
        </Group>
      )}
      {one?.dataset.type === 'image' && <PicturePanel {...props} block={one} />}
      {one?.dataset.type === 'addon' && <AddonPanel {...props} block={one} />}
      <Group title="Position">
        {one && (
          <div className="pair">
            <Num label="X" value={place.x} onChange={(x) => moveTo({ x })} />
            <Num label="Y" value={place.y} onChange={(y) => moveTo({ y })} />
            <Num label="Width" value={place.w} min={4} onChange={(w) => moveTo({ w })} />
            <Num label="Height" value={place.h} min={4} onChange={(h) => moveTo({ h })} />
            <Num label="Turn" value={Number(look.rotate)} onChange={(v) => change('turn', (b) => setStyle(b, { rotate: v ? `${v}deg` : '' }))} />
            <Num
              label="Show on click" value={Number(one.dataset.step) || 0} min={0}
              onChange={(v) => change('step', (b) => { if (v > 0) b.dataset.step = String(Math.round(v)); else delete b.dataset.step })}
            />
          </div>
        )}
        <div className="tools wrap">
          {(['left', 'center', 'right', 'top', 'middle', 'bottom'] as Align[]).map((a) => (
            <Tool key={a} name={one ? `Move to ${a} of slide` : `Line up ${a}`} act={() => { editor?.finishText(); editor?.align(a) }}>
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ALIGN[a]} /></svg>
            </Tool>
          ))}
        </div>
      </Group>
      <Group title="Order">
        <div className="tools wrap">
          <button onClick={() => layer('front')}>To front</button>
          <button onClick={() => layer('forward')}>Forward</button>
          <button onClick={() => layer('backward')}>Backward</button>
          <button onClick={() => layer('back')}>To back</button>
        </div>
      </Group>
      <div className="tools wrap">
        <button onClick={() => { editor?.finishText(); editor?.duplicate() }}>Duplicate</button>
        <button onClick={() => { editor?.finishText(); editor?.remove() }}>Delete</button>
      </div>
    </div>
  )
}

const ALIGN: Record<Align, string> = {
  left: 'M4 3v18M8 7h12M8 16h7', center: 'M12 3v18M5 7h14M8 16h8', right: 'M20 3v18M4 7h12M9 16h7',
  top: 'M3 4h18M7 8v12M16 8v7', middle: 'M3 12h18M7 5v14M16 8v8', bottom: 'M3 20h18M7 4v12M16 9v7',
}

function SlidePanel({ deck, get, index, onEdit, palette }: Props & { palette: string[] }) {
  const slide = deck.slides[index]
  const notes = [...slide.children].find((e) => e.classList.contains('notes'))
  const ink = deck.data.ink[slide.id]
  return (
    <div className="panel">
      <p className="quiet">Click something on the slide to change it.</p>
      <Group title="Slide">
        <Color
          label="Background" value={toHex(slide.style.backgroundColor)} palette={palette}
          onChange={(c) => onEdit(editSlide(get(), index, (s) => { s.style.background = c }), `background:${slide.id}`)}
        />
        {ink && <button onClick={() => onEdit(setData(get(), 'ink', slide.id, undefined))}>Clear writing on this slide</button>}
      </Group>
      <Group title="Speaker notes">
        <textarea
          aria-label="Speaker notes" rows={6} value={notes?.textContent ?? ''} placeholder="Only you see these."
          onChange={(e) =>
            onEdit(editSlide(get(), index, (s) => {
              let aside = [...s.children].find((c) => c.classList.contains('notes'))
              if (!aside) {
                aside = s.ownerDocument.createElement('aside')
                aside.className = 'notes'
                s.append(aside)
              }
              aside.textContent = e.target.value
            }), `notes:${slide.id}`)}
        />
      </Group>
    </div>
  )
}

function PicturePanel({ get, index, block, onEdit, onError }: Props & { block: HTMLElement }) {
  const img = block.localName === 'img' ? block : block.querySelector('img')
  const replace = async () => {
    const file = await askFile('image/*')
    if (!file) return
    try {
      const src = await readPicture(file)
      onEdit(editBlock(get(), index, block.id, (b) => setPicture(b, src)))
    } catch (e) {
      onError((e as Error).message)
    }
  }
  return (
    <Group title="Picture">
      <button id="replace-picture" onClick={replace}>{img?.getAttribute('src') ? 'Replace picture' : 'Choose picture'}</button>
      <label>Description
        <input
          value={img?.getAttribute('alt') ?? ''}
          onChange={(e) => onEdit(editBlock(get(), index, block.id, (b) => (b.localName === 'img' ? b : b.querySelector('img'))?.setAttribute('alt', e.target.value)), `alt:${block.id}`)}
        />
      </label>
    </Group>
  )
}

const MAX_MODEL = 40_000_000

function AddonPanel({ deck, get, index, block, onEdit, onError }: Props & { block: HTMLElement }) {
  const kind = block.dataset.addon
  const file = deck.data.files[block.id]
  const [pasted, setPasted] = useState('')
  useEffect(() => setPasted(''), [block.id])
  let params: Record<string, unknown> = {}
  try {
    params = JSON.parse(block.dataset.params ?? '{}') ?? {}
  } catch { /* shown in the report */ }
  const setParams = (next: Record<string, unknown>, key?: string) =>
    onEdit(editBlock(get(), index, block.id, (b) => { b.dataset.params = JSON.stringify(next) }), key)
  const attach = (name: string, data: string) =>
    onEdit(setData(setData(get(), 'addons', block.id, undefined), 'files', block.id, { name, data }))

  const attachPage = (name: string, text: string) => {
    const html = text.match(/```[\w-]*\s*\n([\s\S]*?)\n?```/)?.[1] ?? text
    if (!/<(html|body|script|canvas|svg|div)\b/i.test(html)) return onError('That does not look like an HTML page. Paste the whole reply from the AI.')
    if (/<(script|link|img)\b[^>]*(src|href)\s*=\s*["']?(https?:)?\/\//i.test(html)) {
      onError('This simulation loads parts from another website, which is not allowed here, so it may not work. Ask the AI to put everything in one file.')
    }
    attach(name, html)
    setPasted('')
  }
  const pickModel = async () => {
    const f = await askFile('.glb,model/gltf-binary')
    if (!f) return
    const buffer = new Uint8Array(await f.arrayBuffer())
    if (String.fromCharCode(...buffer.slice(0, 4)) !== 'glTF') return onError(`"${f.name}" is not a GLB file. Export the model as GLB and try again.`)
    if (buffer.length > MAX_MODEL) return onError(`"${f.name}" is ${Math.round(buffer.length / 1e6)} MB. Use a model under ${MAX_MODEL / 1e6} MB, or the deck becomes too slow to save.`)
    let text = ''
    for (let i = 0; i < buffer.length; i += 32768) text += String.fromCharCode(...buffer.subarray(i, i + 32768))
    attach(f.name, btoa(text))
  }

  if (kind === 'calculator') {
    return (
      <Group title="Calculator">
        <label>Angles
          <select value={String(params.angle ?? 'deg')} onChange={(e) => { setParams({ ...params, angle: e.target.value }) }}>
            <option value="deg">Degrees</option><option value="rad">Radians</option>
          </select>
        </label>
        <p className="quiet">It works on the slide. Drag its Move tab to move it.</p>
      </Group>
    )
  }
  if (kind === 'model3d') {
    return (
      <Group title="3D model">
        {!!params.describe && !file && <p>Wanted: {String(params.describe)}</p>}
        {file && <p>{file.name}</p>}
        <button onClick={pickModel}>{file ? 'Replace GLB file' : 'Choose GLB file'}</button>
        <p className="quiet">The model is saved inside the deck. {file && 'Drag it to turn it, or drag its Move tab to move it.'}</p>
      </Group>
    )
  }
  if (kind === 'phet') {
    const bad = !!params.url && !phetUrl(params.url)
    return (
      <Group title="PhET simulation">
        <label>Address of the simulation
          <input value={String(params.url ?? '')} placeholder="https://phet.colorado.edu/sims/html/…" onChange={(e) => setParams({ ...params, url: e.target.value.trim() }, `phet:${block.id}`)} />
        </label>
        {bad && <p className="warn">Open the simulation on the PhET website, then copy the address, which ends in .html.</p>}
        <p className="quiet">Needs the internet. In the PDF it is a labelled box, unless you add a picture of it.</p>
        <button onClick={async () => {
          const f = await askFile('image/*')
          if (f) await readPicture(f).then((src) => attach(f.name, src), (e: Error) => onError(e.message))
        }}>{file ? 'Replace picture for PDF' : 'Add picture for PDF'}</button>
      </Group>
    )
  }
  if (params.src === 'gas-box' && !file) {
    return <Group title="Simulation"><p>Gas in a box, built in.</p><p className="quiet">It works on the slide. Drag its Move tab to move it.</p></Group>
  }
  return (
    <Group title="Simulation">
      <label>What it should show
        <textarea rows={3} value={String(params.describe ?? '')} onChange={(e) => setParams({ ...params, describe: e.target.value }, `describe:${block.id}`)} />
      </label>
      <CopyButton text={() => `${addonSpec}\n---\n\nWrite this simulation. It is shown ${Math.round(parseFloat(block.style.width) || 960)} px wide and ${Math.round(parseFloat(block.style.height) || 680)} px high.\n\n${params.describe ?? ''}\n`}>Copy request for AI</CopyButton>
      <label>Paste the AI's reply
        <textarea rows={3} spellCheck={false} value={pasted} onChange={(e) => setPasted(e.target.value)} />
      </label>
      <div className="tools wrap">
        <button className="primary" disabled={!pasted.trim()} onClick={() => attachPage('pasted simulation', pasted)}>Use this</button>
        <button onClick={async () => { const f = await askFile('.html,.htm'); if (f) attachPage(f.name, await f.text()) }}>Choose HTML file</button>
      </div>
      {file && <p className="quiet">Now running: {file.name}. It works on the slide. Drag its Move tab to move it.</p>}
    </Group>
  )
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section><h2>{title}</h2>{children}</section>
)

const Tool = ({ name, on, disabled, act, children }: { name: string; on?: boolean; disabled?: boolean; act: () => void; children: ReactNode }) => (
  <button
    aria-label={name} title={name} aria-pressed={on} disabled={disabled}
    onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={act}
  >{children}</button>
)

function Num({ label, value, min, step = 1, onChange }: { label: string; value: number; min?: number; step?: number; onChange: (value: number) => void }) {
  const [text, setText] = useState<string>()
  const shown = String(Math.round((value || 0) * 100) / 100)
  return (
    <label>{label}
      <input
        type="number" min={min} step={step} value={text ?? shown}
        onChange={(e) => {
          setText(e.target.value)
          const v = e.target.valueAsNumber
          if (Number.isFinite(v) && (min === undefined || v >= min)) onChange(v)
        }}
        onBlur={() => setText(undefined)}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
      />
    </label>
  )
}

function Color({ label, value, palette, none, keepText, onChange }: {
  label: string
  value: string
  palette: string[]
  /** Offer no colour at all. */
  none?: boolean
  /** Leave the words that are selected on the slide selected. */
  keepText?: boolean
  onChange: (color: string) => void
}) {
  return (
    <div className="color" data-keep-text={keepText || undefined}>
      <span>{label}</span>
      <div>
        {none && <button className="swatch none" aria-label={`${label}: none`} title="None" onClick={() => onChange('')} />}
        {palette.map((c) => (
          <button
            key={c} className="swatch" style={{ background: c }} aria-label={`${label}: ${c}`} aria-pressed={value === c}
            onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => onChange(c)}
          />
        ))}
        <input type="color" aria-label={`${label}: other`} value={value || '#000000'} onChange={(e) => onChange(e.target.value)} />
      </div>
    </div>
  )
}
