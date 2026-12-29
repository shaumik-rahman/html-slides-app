import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AddonFrame, AddonHands, AddonLayer } from '../addons-host/AddonLayer'
import { addBoard, BOARDS, setData } from '../deck/edit'
import logo from '../assets/udvash.png'
import { pace } from '../addons-host/pace'
import { blocksOf, type Deck } from '../deck/load'
import { placeAddons } from '../editor/geometry'
import type { History } from '../history'
import { type Eraser, InkPad, type Look, type Mode } from '../ink/InkPad'
import type { LineType, Stroke } from '../ink/strokes'
import { Icon, type IconName, useDismiss } from '../ui'
import { Floating } from './Floating'
import { GEO_NAMES, type Geo, type GeoKind, Geometry, guideAt, newGeo } from './Geometry'
import { useNotesLink } from './Notes'
import { type Palm, PalmSize, readPalm } from './PalmSize'
import { type SlideHandle, SlideView } from './SlideView'
import { Thumbnails } from './Thumbnails'
import { stepsOf } from './stage'
import { Timer } from './Timer'

interface Props {
  history: History<Deck>
  start: number
  /** Set when a notes window is open: its channel name. The show then starts in a window. */
  notes?: string
  shift: number
  onShift: (shift: number) => void
  onAddonState: (id: string, state: unknown) => void
  onExit: (index: number) => void
}

const SHIFT_STEP = 0.05
const SHIFT_MAX = 0.35
const ERASER_MIN = 8
const ERASER_MAX = 120
const COLORS = {
  '#e5383b': 'Red', '#ff8c1a': 'Orange', '#ffd60a': 'Yellow', '#a4de02': 'Lime', '#2bb673': 'Green', '#14b8a6': 'Teal',
  '#22d3ee': 'Sky', '#3a86ff': 'Blue', '#1e40af': 'Navy', '#8b5cf6': 'Purple', '#d946ef': 'Magenta', '#ff6fa8': 'Pink',
  '#ffc9a3': 'Peach', '#92400e': 'Brown', '#ffffff': 'White', '#cbd5e1': 'Light grey', '#64748b': 'Grey', '#111111': 'Black',
}
const LINE_TYPES: { line?: LineType; name: string }[] = [
  { name: 'Solid line' }, { line: 'dashed', name: 'Dashed line' }, { line: 'dotted', name: 'Dotted line' }, { line: 'dashdot', name: 'Dash and dot line' },
]
const DASHES: Record<LineType, string | undefined> = { even: undefined, dashed: '8 8', dotted: '0.1 7', dashdot: '9 7 0.1 7' }
/** Each of these keeps its own colour, thickness and line type. Shapes and the compass use the pen's. */
const LOOKS = { pen: { color: '#e5383b', size: 8 }, pencil: { color: '#64748b', size: 3, line: 'even' }, highlighter: { color: '#ffd60a', size: 8 } } satisfies Record<string, Look>
const GEO_ICONS: Record<GeoKind, IconName> = { ruler: 'ruler', square45: 'square45', square30: 'square30', protractor: 'protractor', compass: 'compass' }
/** A simulation goes on this long after the pen is lifted, so that it does not start and stop between letters. */
const PEN_REST_MS = 600
const SIZES = { 2: 'Very thin', 4: 'Thin', 8: 'Medium', 16: 'Thick', 28: 'Very thick' }
const SHAPES: { mode: Mode; name: string; icon: IconName }[] = [
  { mode: 'line', name: 'Line', icon: 'line' }, { mode: 'arrow', name: 'Arrow', icon: 'arrow' }, { mode: 'rect', name: 'Rectangle', icon: 'rect' },
  { mode: 'ellipse', name: 'Ellipse', icon: 'ellipse' }, { mode: 'laser', name: 'Laser pointer', icon: 'laser' },
]
const NONE: Stroke[] = []

// The side of the board people prefer is kept on this computer.
const readSide = () => (localStorage.getItem('toolbar-side') === 'left' ? 'left' : 'right')
const readEraser = (): Eraser => {
  try {
    const { whole, radius } = JSON.parse(localStorage.getItem('eraser') ?? '')
    if (radius >= ERASER_MIN && radius <= ERASER_MAX) return { whole: !!whole, radius }
  } catch { /* nothing kept yet */ }
  return { whole: true, radius: 24 }
}

export function Present({ history, start, notes, shift, onShift, onAddonState, onExit }: Props) {
  const deck = history.value
  const { slides } = deck
  const last = slides.length - 1
  const [at, setAt] = useState({ index: start, revealed: 0 })
  const [grid, setGrid] = useState(false)
  const [mode, setMode] = useState<Mode>('pointer')
  const [looks, setLooks] = useState<Record<keyof typeof LOOKS, Look>>(LOOKS)
  const [geometry, setGeometry] = useState<Geo[]>([])
  const [palm, setPalm] = useState(readPalm)
  const [sizing, setSizing] = useState(false)
  const [corner, setCorner] = useState(false)
  const [popup, setPopup] = useState<'pen' | 'geometry' | 'eraser' | 'shapes' | 'color' | 'board' | 'more'>()
  const [side, setSide] = useState(readSide)
  const [inkHidden, setInkHidden] = useState(false)
  const [penSeen, setPenSeen] = useState(false)
  const [fingers, setFingers] = useState(false)
  const [calculator, setCalculator] = useState(false)
  const [timer, setTimer] = useState(false)
  const [eraser, setEraser] = useState(readEraser)
  const [tools, setTools] = useState(true)
  const [full, setFull] = useState(!notes)
  const root = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const view = useRef<SlideHandle>(null)
  const firstStep = useRef(history.step)
  useDismiss(bar, !!popup, () => setPopup(undefined))

  const steps = (i: number) => stepsOf(slides[i]).length
  const index = Math.min(at.index, last)
  const revealed = Math.min(at.revealed, steps(index))
  const strokes = deck.data.ink[slides[index].id] ?? NONE
  const kind = mode === 'pencil' || mode === 'highlighter' ? mode : 'pen'
  const look = looks[kind]
  const { color, size } = look

  useLayoutEffect(() => placeAddons(view.current!), [deck, index, revealed, mode])

  // The logo keeps out of the way of anything a slide has in that corner, such as its own logo.
  useLayoutEffect(() => {
    const { stage, space } = view.current!
    const slide = space.getBoundingClientRect()
    setCorner(!blocksOf(slides[index]).some((b) => {
      const block = stage.block(b.id)
      if (!block) return false
      const words = document.createRange()
      words.selectNodeContents(block)
      const box = (b.dataset.type === 'text' ? words : block).getBoundingClientRect()
      return box.width > 0 && box.right > slide.left + slide.width * 0.8 && box.top < slide.top + slide.height * 0.12
    }))
  }, [slides, index])

  const resting = useRef(0)
  const busy = (on: boolean) => {
    clearTimeout(resting.current)
    if (on) pace.set('wait')
    else resting.current = window.setTimeout(() => pace.set(modeNow.current === 'pointer' ? 'run' : 'slow'), PEN_REST_MS)
  }
  const modeNow = useRef(mode)
  useEffect(() => {
    modeNow.current = mode
    if (pace.get() !== 'wait') pace.set(mode === 'pointer' ? 'run' : 'slow')
  }, [mode])
  useEffect(() => () => {
    clearTimeout(resting.current)
    pace.set('run')
  }, [])

  const go = (to: number, shown = 0) => setAt({ index: Math.max(0, Math.min(last, to)), revealed: shown })
  const next = () => {
    if (revealed < steps(index)) setAt({ index, revealed: revealed + 1 })
    else if (index < last) go(index + 1)
  }
  // Going back to an earlier slide shows it finished, as it was left.
  const back = () => {
    if (revealed > 0) setAt({ index, revealed: revealed - 1 })
    else if (index > 0) go(index - 1, steps(index - 1))
  }
  const exit = () => onExit(index)
  const setLook = (which: keyof typeof LOOKS, change: Partial<Look>) => setLooks((all) => ({ ...all, [which]: { ...all[which], ...change } }))
  const draw = (list: Stroke[]) => {
    setInkHidden(false)
    history.push(setData(history.get(), 'ink', slides[index].id, list.length ? list : undefined), index)
  }
  const drawNow = useRef(draw)
  drawNow.current = draw
  const strokesNow = useRef(strokes)
  strokesNow.current = strokes
  // Never a new function, so that writing on the slide does not draw the geometry box again.
  const drawShape = useCallback((s: Stroke) => drawNow.current([...strokesNow.current, s]), [])
  const board = (look: keyof typeof BOARDS) => {
    history.push(addBoard(history.get(), index, look), index)
    setAt({ index: index + 1, revealed: 0 })
    if (mode === 'pointer') setMode('pen')
    const now = looks.pen.color
    if (look.includes('black') ? now === '#111111' : now === '#ffffff' || now === '#ffd60a') setLook('pen', { color: LOOKS.pen.color })
  }
  // Undo in class must not reach edits made before the show.
  const canUndo = history.step > firstStep.current
  const undo = () => {
    if (!canUndo) return
    const where = history.undo()
    if (where !== undefined && where !== index) setAt({ index: where, revealed: stepsOf(history.get().slides[where] ?? slides[0]).length })
  }
  const redo = () => {
    const where = history.redo()
    if (where !== undefined && where !== index) setAt({ index: where, revealed: stepsOf(history.get().slides[where]).length })
  }
  const shiftBy = (by: number) => onShift(Math.max(-SHIFT_MAX, Math.min(SHIFT_MAX, Math.round((shift + by) * 100) / 100)))

  const latest = useRef({ next, back, exit, go, undo, redo, grid, shiftBy, notes })
  latest.current = { next, back, exit, go, undo, redo, grid, shiftBy, notes }

  useNotesLink(notes, deck, index, revealed, (message) => {
    if (message === 'next') latest.current.next()
    else latest.current.back()
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const now = latest.current
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase()
        if (key === 'z' && !e.shiftKey) now.undo()
        else if (key === 'y' || key === 'z') now.redo()
        else return
        e.preventDefault()
        return
      }
      if (e.altKey) return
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
        Home: () => now.go(0), End: () => now.go(Infinity),
        '[': () => now.shiftBy(-SHIFT_STEP), ']': () => now.shiftBy(SHIFT_STEP),
        v: () => setMode('pointer'), p: () => setMode('pen'), h: () => setMode('highlighter'), e: () => setMode('eraser'), l: () => setMode('laser'),
      }
      const chosen = act[e.key.length === 1 ? e.key.toLowerCase() : e.key]
      if (!chosen) return
      e.preventDefault()
      chosen()
    }
    const onFullscreen = () => {
      const on = !!document.fullscreenElement
      setFull(on)
      if (!on && !latest.current.notes) latest.current.exit()
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('fullscreenchange', onFullscreen)
    // If the browser refuses full screen, the show still fills the window.
    if (!latest.current.notes) root.current!.requestFullscreen().catch(() => {})
    root.current!.focus()
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('fullscreenchange', onFullscreen)
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [])

  // Take the focus back from the button, or from an add-on, so the space bar goes on moving the slides.
  const tap = (action: () => void) => () => {
    root.current!.focus()
    action()
  }
  const changeEraser = (change: Partial<Eraser>) => {
    const now = { ...eraser, ...change }
    localStorage.setItem('eraser', JSON.stringify(now))
    setEraser(now)
  }
  const pickColor = (c: string) => {
    setLook(kind, { color: c })
    if (['pointer', 'eraser', 'laser'].includes(mode)) setMode('pen')
  }
  const pick = (m: Mode) => tap(() => { setMode(m); setPopup(undefined) })
  const button = (name: string, icon: IconName, action: () => void, more: { on?: boolean; disabled?: boolean } = {}) => (
    <button onClick={tap(action)} aria-label={name} title={name} aria-pressed={more.on} disabled={more.disabled}><Icon name={icon} /></button>
  )
  const toggle = (which: typeof popup) => () => setPopup(popup === which ? undefined : which)
  /** The first press picks the tool, the next one opens its settings. */
  const writer = (name: string, m: 'pen' | 'pencil' | 'highlighter', icon: IconName) =>
    button(name, icon, () => {
      if (mode === m) toggle('pen')()
      else { setMode(m); setPopup(undefined) }
    }, { on: mode === m })
  const lineSettings = (
    <>
      {kind !== 'highlighter' && (
        <div className="lines">
          {LINE_TYPES.map(({ line, name }) => {
            // A pencil's plain line has the same thickness all along.
            const value = line ?? (kind === 'pencil' ? 'even' : undefined)
            return (
              <button key={name} aria-label={name} title={name} aria-pressed={look.line === value} onClick={tap(() => setLook(kind, { line: value }))}>
                <svg viewBox="0 0 48 12"><path d="M4 6h40" strokeDasharray={line && DASHES[line]} /></svg>
              </button>
            )
          })}
        </div>
      )}
      <div className="lines">
        {Object.entries(SIZES).map(([s, name]) => (
          <button key={s} aria-label={name} title={name} aria-pressed={size === Number(s)} onClick={tap(() => setLook(kind, { size: Number(s) }))}>
            <i className="weight" style={{ height: Number(s) }} />
          </button>
        ))}
      </div>
    </>
  )
  const changePalm = (now: Palm) => {
    localStorage.setItem('palm', JSON.stringify(now))
    setPalm(now)
  }
  const shape = SHAPES.find((s) => s.mode === mode)

  return (
    <div className="present" data-side={side} ref={root} tabIndex={-1}>
      <SlideView deck={deck} index={index} revealed={revealed} shift={shift} handle={view}>
        <div className="addons" data-live>
          <AddonLayer deck={deck} index={index} onState={onAddonState} />
        </div>
        <InkPad
          mode={mode} look={look} eraser={eraser} fingers={fingers} palm={palm.on ? palm.limit : 0}
          guide={(p, width) => guideAt(geometry, p, width)} onBusy={busy} strokes={inkHidden ? NONE : strokes}
          onChange={(list) => draw(inkHidden ? [...strokes, ...list] : list)}
          onPen={() => setPenSeen(true)}
        />
        {geometry.length > 0 && (
          <Geometry
            tools={geometry} writing={!['pointer', 'eraser', 'laser'].includes(mode)} look={look}
            onChange={setGeometry} onDraw={drawShape}
          />
        )}
        {mode !== 'pointer' && <AddonHands deck={deck} index={index} onUse={tap(() => setMode('pointer'))} />}
      </SlideView>

      <img className="logo" src={logo} alt="Udvash" data-free={corner} />

      <div className="present-tools" hidden={!tools} ref={bar} role="toolbar" aria-label="Writing tools" aria-orientation="vertical">
        {button('Pointer', 'pointer', () => setMode('pointer'), { on: mode === 'pointer' })}
        {writer('Pen', kind === 'pencil' ? 'pencil' : 'pen', kind === 'pencil' ? 'pencil' : 'pen')}
        {writer('Highlighter', 'highlighter', 'highlighter')}
        {button('Eraser', 'eraser', () => { setMode('eraser'); setPopup(popup === 'eraser' ? undefined : 'eraser') }, { on: mode === 'eraser' })}
        {button(shape ? `Shapes: ${shape.name}` : 'Shapes and laser', 'shapes', toggle('shapes'), { on: !!shape })}
        {button('Geometry box', 'geometry', toggle('geometry'), { on: geometry.length > 0 })}
        <button onClick={tap(toggle('color'))} aria-label="Colour" title="Colour">
          <i className="dot" style={{ background: color, width: 14 + size * 0.7, height: 14 + size * 0.7 }} />
        </button>
        {button('Undo', 'undo', undo, { disabled: !canUndo })}
        {button('Add a board page', 'board', toggle('board'))}
        {button('More', 'more', toggle('more'))}
        {popup && (
          <div className="popup" role="group">
            {popup === 'eraser' && (
              <>
                <div className="keys">
                  {button('Erase whole strokes', 'eraseStroke', () => changeEraser({ whole: true }), { on: eraser.whole })}
                  {button('Erase only what I rub', 'erasePixel', () => changeEraser({ whole: false }), { on: !eraser.whole })}
                </div>
                <div className="eraser-size">
                  <i style={{ width: 8 }} />
                  <input
                    type="range" min={ERASER_MIN} max={ERASER_MAX} step={4} value={eraser.radius} aria-label="Eraser size"
                    onChange={(e) => changeEraser({ radius: Number(e.target.value) })} onPointerUp={() => root.current!.focus()}
                  />
                  <i style={{ width: 26 }} />
                </div>
                <div className="keys">
                  {button('A palm swipe erases', 'palm', () => changePalm({ ...palm, on: !palm.on }), { on: palm.on })}
                  {button('Set the palm size for this board', 'palmSize', () => { setPopup(undefined); setSizing(true) })}
                </div>
              </>
            )}
            {popup === 'pen' && lineSettings}
            {popup === 'shapes' && (
              <>
                <div className="keys">
                  {SHAPES.map((s) => (
                    <button key={s.mode} aria-pressed={mode === s.mode} onClick={pick(s.mode)} aria-label={s.name} title={s.name}><Icon name={s.icon} /></button>
                  ))}
                </div>
                {lineSettings}
              </>
            )}
            {popup === 'geometry' && (
              <div className="keys">
                {(Object.keys(GEO_NAMES) as GeoKind[]).map((g) => {
                  const open = geometry.some((t) => t.kind === g)
                  return <Fragment key={g}>{button(GEO_NAMES[g], GEO_ICONS[g], () => {
                    setGeometry(open ? geometry.filter((t) => t.kind !== g) : [...geometry, newGeo(g)])
                    setPopup(undefined)
                  }, { on: open })}</Fragment>
                })}
                {button('Pencil', 'pencil', () => { setMode('pencil'); setPopup(undefined) }, { on: mode === 'pencil' })}
              </div>
            )}
            {popup === 'color' && (
              <>
                <div className="dots">
                  {Object.entries(COLORS).map(([c, name]) => (
                    <button key={c} aria-label={name} title={name} aria-pressed={color === c} onClick={tap(() => { pickColor(c); setPopup(undefined) })}>
                      <i className="dot" style={{ background: c }} />
                    </button>
                  ))}
                </div>
                <div>
                  <label className="any" title="Any other colour" aria-pressed={!(color in COLORS)}>
                    <input type="color" value={color} aria-label="Any other colour" onChange={(e) => pickColor(e.target.value)} />
                  </label>
                </div>
              </>
            )}
            {popup === 'board' && (
              <div className="keys">
                {Object.entries(BOARDS).map(([look, name]) => (
                  <button key={look} aria-label={name} title={name} onClick={tap(() => { setPopup(undefined); board(look as keyof typeof BOARDS) })}>
                    <i className="page" data-look={look} />
                  </button>
                ))}
              </div>
            )}
            {popup === 'more' && (
              <div className="keys">
                {button('Redo', 'redo', redo, { disabled: !history.canRedo })}
                {button('Clear writing on this slide', 'clear', () => { setPopup(undefined); draw([]) }, { disabled: !strokes.length })}
                {button(inkHidden ? 'Show writing' : 'Hide writing', inkHidden ? 'eyeOff' : 'eye', () => { setPopup(undefined); setInkHidden(!inkHidden) }, { on: inkHidden })}
                {button(timer ? 'Close timer' : 'Timer', 'timer', () => { setPopup(undefined); setTimer(!timer) }, { on: timer })}
                {button(calculator ? 'Close calculator' : 'Calculator', 'calculator', () => { setPopup(undefined); setCalculator(!calculator) }, { on: calculator })}
                {button(`Move tools to the ${side === 'left' ? 'right' : 'left'}`, side === 'left' ? 'toRight' : 'toLeft', () => {
                  const to = side === 'left' ? 'right' : 'left'
                  localStorage.setItem('toolbar-side', to)
                  setSide(to)
                  setPopup(undefined)
                })}
                {penSeen && button('Fingers also write', 'finger', () => setFingers(!fingers), { on: fingers })}
              </div>
            )}
          </div>
        )}
      </div>

      <nav className="present-bar" aria-label="Slide controls">
        {button('Move slide left', 'roomRight', () => shiftBy(-SHIFT_STEP), { disabled: shift <= -SHIFT_MAX })}
        {button('Move slide right', 'roomLeft', () => shiftBy(SHIFT_STEP), { disabled: shift >= SHIFT_MAX })}
        {button(tools ? 'Hide writing tools' : 'Show writing tools', 'tools', () => { setTools(!tools); if (tools) setMode('pointer') }, { on: tools })}
        <span className="gap" />
        {button('Back', 'back', back, { disabled: index === 0 && revealed === 0 })}
        <button onClick={tap(() => setGrid(true))} aria-label="All slides" className="counter">{index + 1} / {slides.length}</button>
        {button('Next', 'next', next, { disabled: index === last && revealed >= steps(last) })}
        {!full && button('Full screen', 'full', () => { root.current!.requestFullscreen().catch(() => {}) })}
        {button('Stop presenting', 'close', exit)}
      </nav>

      {calculator && <FloatingCalculator onClose={() => setCalculator(false)} />}
      {timer && <Timer corner={side === 'left' ? 'right' : 'left'} onClose={() => setTimer(false)} />}
      {sizing && <PalmSize onDone={(limit) => { if (limit) changePalm({ on: true, limit }); setSizing(false) }} />}
      {grid && (
        <div className="grid-overlay" role="dialog" aria-label="All slides">
          <header>
            <h2>All slides</h2>
            <button onClick={() => setGrid(false)}>Close</button>
          </header>
          <Thumbnails deck={deck} current={index} onPick={(i) => { go(i); setGrid(false); root.current!.focus() }} />
        </div>
      )}
    </div>
  )
}

const CALCULATOR = { kind: 'calculator', params: {} }
const CALCULATOR_SHAPE = 85 / 40
const CALCULATOR_KEY = 'calculator-width'

/** A calculator over the slide. It is not part of the deck and is not printed. */
function FloatingCalculator({ onClose }: { onClose: () => void }) {
  // Half the height of the screen, until someone chooses another size.
  const [width, setWidth] = useState(() => {
    const kept = Number(localStorage.getItem(CALCULATOR_KEY)) || innerHeight / 2 / CALCULATOR_SHAPE
    return Math.round(Math.min(Math.max(kept, 200), (innerHeight - 92) / CALCULATOR_SHAPE))
  })
  return (
    <Floating
      name="Calculator" width={width} shape={CALCULATOR_SHAPE} onClose={onClose}
      onResize={(w) => { setWidth(w); localStorage.setItem(CALCULATOR_KEY, String(w)) }}
    >
      <AddonFrame setup={CALCULATOR} />
    </Floating>
  )
}
