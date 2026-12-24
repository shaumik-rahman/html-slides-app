import type { SlideHandle } from '../stage/SlideView'
import { SLIDE_W } from '../stage/styles'

/** Where a block is drawn, in slide pixels. The angle is in degrees, around the centre. */
export interface Frame { cx: number; cy: number; w: number; h: number; angle: number }
export interface Bounds { left: number; top: number; right: number; bottom: number }

export function toSlide(space: HTMLElement, clientX: number, clientY: number): [number, number] {
  const box = space.getBoundingClientRect()
  const scale = box.width / SLIDE_W
  return [(clientX - box.left) / scale, (clientY - box.top) / scale]
}

export const angleOf = (el: Element): number => {
  const style = getComputedStyle(el)
  const m = new DOMMatrix(style.transform)
  return (parseFloat(style.rotate) || 0) + (Math.atan2(m.b, m.a) * 180) / Math.PI
}

export function frameOf(el: HTMLElement, space: HTMLElement): Frame {
  // The middle of the box on screen is the middle of the block, however it is turned.
  const box = el.getBoundingClientRect()
  const [cx, cy] = toSlide(space, box.left + box.width / 2, box.top + box.height / 2)
  const style = getComputedStyle(el)
  // Computed sizes leave out padding and border unless the box counts them in.
  const size = (inner: string, fallback: number, edges: string[]) =>
    parseFloat(inner)
      ? parseFloat(inner) + (style.boxSizing === 'border-box' ? 0 : edges.reduce((sum, e) => sum + (parseFloat(style.getPropertyValue(e)) || 0), 0))
      : fallback
  const edges = (a: string, b: string) => [`padding-${a}`, `padding-${b}`, `border-${a}-width`, `border-${b}-width`]
  return {
    cx, cy, angle: angleOf(el),
    w: size(style.width, el.offsetWidth, edges('left', 'right')), h: size(style.height, el.offsetHeight, edges('top', 'bottom')),
  }
}

export const turn = (x: number, y: number, degrees: number): [number, number] => {
  const a = (degrees * Math.PI) / 180
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]
}

export function boundsOf({ cx, cy, w, h, angle }: Frame): Bounds {
  const a = (angle * Math.PI) / 180
  const x = (Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a))) / 2
  const y = (Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a))) / 2
  return { left: cx - x, top: cy - y, right: cx + x, bottom: cy + y }
}

export const around = (all: Bounds[]): Bounds => ({
  left: Math.min(...all.map((b) => b.left)), top: Math.min(...all.map((b) => b.top)),
  right: Math.max(...all.map((b) => b.right)), bottom: Math.max(...all.map((b) => b.bottom)),
})

/** The nearest line that one of the edges can stick to: how far to move, and the line. */
export function snap(edges: number[], lines: number[], reach: number): { by: number; line?: number } {
  let best: { by: number; line?: number } = { by: 0 }
  let near = reach
  for (const line of lines) {
    for (const edge of edges) {
      if (Math.abs(line - edge) < near) {
        near = Math.abs(line - edge)
        best = { by: line - edge, line }
      }
    }
  }
  return best
}

/** Put each running add-on exactly over its block. */
export function placeAddons({ stage, space }: SlideHandle) {
  space.querySelectorAll<HTMLElement>('.addon[data-for]').forEach((box) => {
    const block = stage.block(box.dataset.for!)
    block?.toggleAttribute('data-app-live', box.dataset.runs === 'true')
    box.hidden = !block || block.hasAttribute('data-app-wait')
    if (!block) return
    const { cx, cy, w, h, angle } = frameOf(block, space)
    Object.assign(box.style, { left: `${cx - w / 2}px`, top: `${cy - h / 2}px`, width: `${w}px`, height: `${h}px`, rotate: `${angle}deg` })
  })
}
