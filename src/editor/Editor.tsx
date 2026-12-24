import { type PointerEvent as ReactPointerEvent, type Ref, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { AddonLayer } from '../addons-host/AddonLayer'
import { readPicture } from '../deck/files'
import { deleteBlocks, editBlock, editSlide, insertBlocks, type Place, placeBlock, reorder, setText } from '../deck/edit'
import { blocksOf, type Deck, findBlock } from '../deck/load'
import { InkLayer } from '../ink/InkLayer'
import type { SlideHandle } from '../stage/SlideView'
import { SlideView } from '../stage/SlideView'
import { SLIDE_H, SLIDE_W } from '../stage/styles'
import { isTyping } from '../ui'
import { makePicture, makeText, fromClipboard, toClipboard } from './blocks'
import { around, type Bounds, boundsOf, type Frame, frameOf, placeAddons, snap, toSlide, turn } from './geometry'
import { Gizmo, type Handle } from './Gizmo'
import { TextEdit } from './text'

export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

export interface EditorHandle {
  slide: SlideHandle
  /** Store what is being typed, and stop typing. */
  finishText(): void
  startText(id: string): void
  align(where: Align): void
  duplicate(): void
  remove(): void
}

interface Props {
  deck: Deck
  /** The newest deck, also before React has drawn it. */
  get: () => Deck
  index: number
  selected: string[]
  /** False while presenting, so that add-ons do not run twice. */
  live: boolean
  onSelect: (ids: string[]) => void
  onEdit: (deck: Deck, key?: string) => void
  onAddonState: (id: string, state: unknown) => void
  onTyping: (edit: TextEdit | undefined) => void
  /** Double click on something that is changed in the side panel. */
  onOpenBlock: (id: string) => void
  onPasteDeck: (html: string) => void
  onError: (message: string) => void
  handle: Ref<EditorHandle>
}

interface Start { id: string; el: HTMLElement; css: string; left: number; top: number; frame: Frame }

const SNAP = 8
const MIN = 16
const CLICK = 4

export function Editor(props: Props) {
  const { deck, index, selected, live, onAddonState, handle } = props
  const slide = useRef<SlideHandle>(null)
  const area = useRef<HTMLDivElement>(null)
  const typing = useRef<{ edit: TextEdit; id: string; index: number }>(undefined)
  const cancelDrag = useRef<() => void>(undefined)
  const [frames, setFrames] = useState<Frame[]>([])
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({})
  const [marquee, setMarquee] = useState<Bounds>()
  const [isText, setIsText] = useState(false)
  const latest = useRef(props)
  latest.current = props

  const measure = useCallback(() => {
    const { stage, space } = slide.current!
    setFrames(latest.current.selected.flatMap((id) => {
      const el = stage.block(id)
      return el ? [frameOf(el, space)] : []
    }))
    placeAddons(slide.current!)
  }, [])
  useLayoutEffect(measure, [measure, deck, index, selected, live])
  // A press inside an add-on never reaches this page, but the focus goes there.
  useEffect(() => {
    const onBlur = () => setTimeout(() => {
      const inside = document.activeElement?.closest<HTMLElement>('.addon[data-for]')
      const id = inside && area.current?.contains(inside) && inside.dataset.for
      const now = latest.current
      if (id && !(now.selected.length === 1 && now.selected[0] === id)) now.onSelect([id])
    })
    window.addEventListener('blur', onBlur)
    return () => window.removeEventListener('blur', onBlur)
  }, [])

  const finishText = useCallback(() => {
    const now = typing.current
    if (!now) return
    typing.current = undefined
    setIsText(false)
    latest.current.onTyping(undefined)
    const after = now.edit.finish()
    if (after) latest.current.onEdit(editBlock(latest.current.get(), now.index, now.id, (b) => setText(b, after)))
    else measure()
  }, [measure])

  const startText = useCallback((id: string, point?: { x: number; y: number }) => {
    const el = slide.current!.stage.block(id)
    if (!el || !holdsText(el)) return
    finishText()
    latest.current.onSelect([id])
    const edit = new TextEdit(el, point)
    typing.current = { edit, id, index: latest.current.index }
    // The box grows while typing.
    el.addEventListener('input', measure)
    setIsText(true)
    latest.current.onTyping(edit)
  }, [finishText, measure])

  const starts = (ids: string[]): Start[] =>
    ids.flatMap((id) => {
      const el = slide.current!.stage.block(id)
      if (!el) return []
      const { left, top } = getComputedStyle(el)
      return [{ id, el, css: el.style.cssText, left: parseFloat(left) || 0, top: parseFloat(top) || 0, frame: frameOf(el, slide.current!.space) }]
    })

  /** Move blocks and store it. `by` gives each block its own distance. */
  const moveBy = (by: (s: Start) => [number, number], key?: string, all = starts(latest.current.selected)) => {
    const now = latest.current
    if (!all.length) return
    now.onEdit(editSlide(now.get(), now.index, (target) => {
      for (const s of all) {
        const [dx, dy] = by(s)
        placeBlock(findBlock(target, s.id)!, { left: s.left + dx, top: s.top + dy, width: s.frame.w }, false)
      }
    }), key)
  }
  const align = (where: Align) => {
    const all = starts(latest.current.selected)
    const box = all.length > 1 ? around(all.map((s) => boundsOf(s.frame))) : { left: 0, top: 0, right: SLIDE_W, bottom: SLIDE_H }
    moveBy(({ frame }) => {
      const b = boundsOf(frame)
      switch (where) {
        case 'left': return [box.left - b.left, 0]
        case 'right': return [box.right - b.right, 0]
        case 'center': return [(box.left + box.right - b.left - b.right) / 2, 0]
        case 'top': return [0, box.top - b.top]
        case 'bottom': return [0, box.bottom - b.bottom]
        case 'middle': return [0, (box.top + box.bottom - b.top - b.bottom) / 2]
      }
    })
  }
  const picked = () => blocksOf(latest.current.get().slides[latest.current.index]).filter((b) => latest.current.selected.includes(b.id))
  const add = (blocks: HTMLElement[], from: string[] = [], offset = 0) => {
    const now = latest.current
    if (offset) {
      blocks.forEach((b) => {
        b.style.left = `${(parseFloat(b.style.left) || 0) + offset}px`
        b.style.top = `${(parseFloat(b.style.top) || 0) + offset}px`
      })
    }
    now.onEdit(insertBlocks(now.get(), now.index, blocks, from))
    now.onSelect(blocks.map((b) => b.id))
  }
  const duplicate = () => {
    const old = picked()
    if (old.length) add(old.map((b) => b.cloneNode(true) as HTMLElement), old.map((b) => b.id), 40)
  }
  const remove = () => {
    const now = latest.current
    if (!now.selected.length) return
    now.onEdit(deleteBlocks(now.get(), now.index, now.selected))
    now.onSelect([])
  }

  useImperativeHandle(handle, () => ({ slide: slide.current!, finishText, startText, align, duplicate, remove }))

  // Follow one press until it ends. `move` gets the distance in slide pixels.
  const follow = (e: ReactPointerEvent, move: (dx: number, dy: number, e: PointerEvent) => void, end: (moved: boolean) => void, undo: () => void) => {
    const { space } = slide.current!
    const [x0, y0] = toSlide(space, e.clientX, e.clientY)
    let moved = false
    // Otherwise the add-ons would swallow the movement when the pointer crosses them.
    area.current!.toggleAttribute('data-dragging', true)
    const stop = () => {
      area.current?.removeAttribute('data-dragging')
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', cancel)
      cancelDrag.current = undefined
      setGuides({})
      setMarquee(undefined)
    }
    const onMove = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return
      if (!moved && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < CLICK) return
      moved = true
      const [x, y] = toSlide(space, m.clientX, m.clientY)
      move(x - x0, y - y0, m)
    }
    const onUp = (u: PointerEvent) => {
      if (u.pointerId !== e.pointerId) return
      stop()
      end(moved)
    }
    const cancel = () => { stop(); undo(); measure() }
    cancelDrag.current = cancel
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', cancel)
  }

  const reach = () => (SNAP * SLIDE_W) / slide.current!.space.getBoundingClientRect().width
  const linesFor = (ids: string[]) => {
    const { stage, space } = slide.current!
    const others = blocksOf(stage.shown!).filter((b) => !ids.includes(b.id)).map((b) => boundsOf(frameOf(b, space)))
    return {
      x: [0, 60, SLIDE_W / 2, SLIDE_W - 60, SLIDE_W, ...others.flatMap((b) => [b.left, (b.left + b.right) / 2, b.right])],
      y: [0, 60, SLIDE_H / 2, SLIDE_H - 60, SLIDE_H, ...others.flatMap((b) => [b.top, (b.top + b.bottom) / 2, b.bottom])],
    }
  }
  const restore = (all: Start[]) => () => all.forEach((s) => { s.el.style.cssText = s.css })

  const drag = (e: ReactPointerEvent, ids: string[], clicked: () => void) => {
    const all = starts(ids)
    const box = around(all.map((s) => boundsOf(s.frame)))
    const lines = linesFor(ids)
    let by: [number, number] = [0, 0]
    follow(e, (dx, dy, m) => {
      if (m.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0)
      const free = m.ctrlKey || m.metaKey
      const x = free ? { by: 0 } : snap([box.left + dx, (box.left + box.right) / 2 + dx, box.right + dx], lines.x, reach())
      const y = free ? { by: 0 } : snap([box.top + dy, (box.top + box.bottom) / 2 + dy, box.bottom + dy], lines.y, reach())
      by = [dx + x.by, dy + y.by]
      all.forEach((s) => placeBlock(s.el, { left: s.left + by[0], top: s.top + by[1], width: s.frame.w }, false))
      setGuides({ x: x.line, y: y.line })
      measure()
    }, (moved) => (moved ? moveBy(() => by, undefined, all) : clicked()), restore(all))
  }

  const resize = (e: ReactPointerEvent, [hx, hy]: Handle) => {
    const [s] = starts(latest.current.selected)
    if (!s) return
    const { frame } = s
    const growing = growsAlone(s.el)
    const isPicture = s.el.dataset.type === 'image'
    const lines = linesFor([s.id])
    let place: Place | undefined
    follow(e, (dx, dy, m) => {
      const [lx, ly] = turn(dx, dy, -frame.angle)
      let w = frame.w + hx * lx
      let h = frame.h + hy * ly
      const guide: { x?: number; y?: number } = {}
      if (!frame.angle && !m.ctrlKey && !m.metaKey) {
        const edgeX = frame.cx + hx * (w - frame.w / 2)
        const edgeY = frame.cy + hy * (h - frame.h / 2)
        const x = hx ? snap([edgeX], lines.x, reach()) : { by: 0 }
        const y = hy ? snap([edgeY], lines.y, reach()) : { by: 0 }
        w += hx * x.by
        h += hy * y.by
        guide.x = x.line
        guide.y = y.line
      }
      w = Math.max(MIN, w)
      h = Math.max(MIN, h)
      // Corners of a picture keep its shape; Shift does the opposite.
      if (hx && hy && isPicture !== m.shiftKey) {
        const scale = Math.max(w / frame.w, h / frame.h)
        w = frame.w * scale
        h = frame.h * scale
      }
      const [mx, my] = turn((hx * (w - frame.w)) / 2, (hy * (h - frame.h)) / 2, frame.angle)
      place = { left: s.left + mx - (w - frame.w) / 2, top: s.top + my - (h - frame.h) / 2, width: w, height: growing ? undefined : h }
      placeBlock(s.el, place, true)
      setGuides(guide)
      measure()
    }, () => {
      const now = latest.current
      if (place) now.onEdit(editBlock(now.get(), now.index, s.id, (b) => placeBlock(b, place!, true)))
    }, restore([s]))
  }

  const rotate = (e: ReactPointerEvent) => {
    const [s] = starts(latest.current.selected)
    if (!s) return
    const { cx, cy, angle } = s.frame
    const [x0, y0] = toSlide(slide.current!.space, e.clientX, e.clientY)
    const own = parseFloat(getComputedStyle(s.el).rotate) || 0
    let value: string | undefined
    follow(e, (dx, dy, m) => {
      const by = ((Math.atan2(y0 + dy - cy, x0 + dx - cx) - Math.atan2(y0 - cy, x0 - cx)) * 180) / Math.PI
      let to = angle + by
      const near = Math.round(to / 15) * 15
      if (m.shiftKey || (Math.abs(near - to) < 3 && !m.ctrlKey)) to = near
      const next = ((((own + to - angle + 180) % 360) + 360) % 360) - 180
      value = Math.abs(next) < 0.05 ? '' : `${Math.round(next * 10) / 10}deg`
      s.el.style.rotate = value
      measure()
    }, () => {
      const now = latest.current
      if (value !== undefined) now.onEdit(editBlock(now.get(), now.index, s.id, (b) => { b.style.rotate = value! }))
    }, restore([s]))
  }

  const blockAt = (x: number, y: number): HTMLElement | undefined => {
    const { stage } = slide.current!
    for (const el of stage.root.elementsFromPoint(x, y)) {
      const block = el.closest<HTMLElement>('.slide > .block')
      if (block) return block
    }
    return undefined
  }

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    if (typing.current) {
      if (e.nativeEvent.composedPath().includes(typing.current.edit.el)) return
      finishText()
    }
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const grip = (e.target as Element).closest<HTMLElement>('[data-handle], [data-turn]')
    if (grip?.dataset.handle) return resize(e, grip.dataset.handle.split(',').map(Number) as Handle)
    if (grip) return rotate(e)

    const { onSelect } = latest.current
    const now = latest.current.selected
    const tab = (e.target as Element).closest('.addon .tab')?.closest<HTMLElement>('[data-for]')
    const hit = tab ? slide.current!.stage.block(tab.dataset.for!) : blockAt(e.clientX, e.clientY)
    if (hit && e.shiftKey) {
      onSelect(now.includes(hit.id) ? now.filter((id) => id !== hit.id) : [...now, hit.id])
      return
    }
    if (hit && (now.includes(hit.id) || !coversSlide(hit))) {
      const ids = now.includes(hit.id) ? now : [hit.id]
      if (ids !== now) onSelect(ids)
      return drag(e, ids, () => onSelect([hit.id]))
    }
    // An empty place, or a picture behind everything: draw a box around what to select.
    const { stage, space } = slide.current!
    const [x0, y0] = toSlide(space, e.clientX, e.clientY)
    const all = blocksOf(stage.shown!).filter((b) => !coversSlide(b)).map((b) => ({ id: b.id, b: boundsOf(frameOf(b, space)) }))
    let ids: string[] = []
    follow(e, (dx, dy) => {
      const box = { left: Math.min(x0, x0 + dx), top: Math.min(y0, y0 + dy), right: Math.max(x0, x0 + dx), bottom: Math.max(y0, y0 + dy) }
      ids = all.filter(({ b }) => b.left < box.right && b.right > box.left && b.top < box.bottom && b.bottom > box.top).map((a) => a.id)
      setMarquee(box)
    }, (moved) => onSelect(moved ? ids : hit ? [hit.id] : []), () => {})
  }

  const doubleClick = (e: React.MouseEvent) => {
    if (typing.current) return
    const hit = blockAt(e.clientX, e.clientY)
    if (!hit) return
    if (holdsText(hit)) startText(hit.id, { x: e.clientX, y: e.clientY })
    else latest.current.onOpenBlock(hit.id)
  }

  const actions = useRef({ moveBy, duplicate, remove, add, picked, startText, finishText })
  actions.current = { moveBy, duplicate, remove, add, picked, startText, finishText }

  useEffect(() => {
    if (!live) return
    const busy = (e: Event) => typing.current || isTyping(e.composedPath()[0]) || document.querySelector('dialog[open]')
    const onKey = (e: KeyboardEvent) => {
      const now = latest.current
      const act = actions.current
      if (typing.current) {
        // Escape first ends a letter that is still being composed.
        if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); act.finishText() }
        return
      }
      if (e.key === 'Escape' && cancelDrag.current) return cancelDrag.current()
      if (busy(e)) return
      const command = e.ctrlKey || e.metaKey
      const far = e.shiftKey ? 50 : 5
      const step = { ArrowLeft: [-far, 0], ArrowRight: [far, 0], ArrowUp: [0, -far], ArrowDown: [0, far] }[e.key] as [number, number] | undefined
      if (command && e.key === 'a') now.onSelect(blocksOf(now.get().slides[now.index]).map((b) => b.id))
      else if (!now.selected.length) return
      else if (step && !command) act.moveBy(() => step, `nudge ${now.selected}`)
      else if (e.key === 'Delete' || e.key === 'Backspace') act.remove()
      else if (command && e.key.toLowerCase() === 'd') act.duplicate()
      else if (command && (e.key === ']' || e.key === '[')) {
        now.onEdit(editSlide(now.get(), now.index, (s) => reorder(s, now.selected, e.key === ']' ? 'forward' : 'backward')))
      } else if ((e.key === 'Enter' || e.key === 'F2') && now.selected.length === 1 && !(e.target instanceof HTMLButtonElement)) act.startText(now.selected[0])
      else if (e.key === 'Escape') now.onSelect([])
      else return
      e.preventDefault()
      e.stopImmediatePropagation() // the arrow keys also change slides when nothing is selected
    }
    const onCopy = (e: ClipboardEvent) => {
      const act = actions.current
      const blocks = act.picked()
      if (busy(e) || !blocks.length) return
      e.preventDefault()
      e.clipboardData!.setData('text/html', toClipboard(blocks))
      e.clipboardData!.setData('text/plain', blocks.map((b) => b.textContent?.trim()).filter(Boolean).join('\n'))
      if (e.type === 'cut') act.remove()
    }
    const onPaste = async (e: ClipboardEvent) => {
      if (busy(e)) return
      const now = latest.current
      const act = actions.current
      const data = e.clipboardData!
      const text = data.getData('text/plain')
      const blocks = fromClipboard(data.getData('text/html'))
      const picture = [...data.files].find((f) => f.type.startsWith('image/'))
      if (blocks.length) {
        e.preventDefault()
        act.add(blocks, blocks.map((b) => b.id), 40)
      } else if (/<(section|main|html)\b/i.test(text)) {
        e.preventDefault()
        now.onPasteDeck(text)
      } else if (picture) {
        e.preventDefault()
        try {
          act.add([await makePicture(await readPicture(picture))])
        } catch (error) {
          now.onError((error as Error).message)
        }
      } else if (text.trim()) {
        e.preventDefault()
        act.add([makeText(text)])
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('copy', onCopy)
    window.addEventListener('cut', onCopy)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('copy', onCopy)
      window.removeEventListener('cut', onCopy)
      window.removeEventListener('paste', onPaste)
    }
  }, [live])

  const single = selected.length === 1 ? slide.current?.stage.block(selected[0]) : undefined
  return (
    <div
      className="edit-area" ref={area} data-typing={isText || undefined}
      onPointerDown={down} onDoubleClick={doubleClick}
      onMouseDown={(e) => { if (!typing.current) e.preventDefault() }}
      onDragStart={(e) => e.preventDefault()}
      onClickCapture={(e) => { if (!(e.target as Element).closest('.stuck')) { e.preventDefault(); e.stopPropagation() } }}
    >
      <SlideView deck={deck} index={index} handle={slide}>
        {live && (
          <div className="addons">
            <AddonLayer deck={deck} index={index} onState={onAddonState} movable />
          </div>
        )}
        <InkLayer strokes={deck.data.ink[deck.slides[index].id]} />
        <Gizmo frames={frames} sidesOnly={!!single && growsAlone(single)} guides={guides} marquee={marquee} />
      </SlideView>
    </div>
  )
}

const holdsText = (el: HTMLElement) =>
  el.dataset.type === 'text' || (el.dataset.type === 'shape' && !el.querySelector('svg, img'))
const growsAlone = (el: HTMLElement) => el.dataset.type === 'text' && (!el.style.height || el.style.height === 'auto')
const coversSlide = (el: HTMLElement) => el.offsetWidth >= SLIDE_W * 0.95 && el.offsetHeight >= SLIDE_H * 0.95
