import { cleanElement } from '../deck/load'

const FONT = `font-family:'Inter','Noto Sans Bengali',sans-serif`
const ACCENT = 'var(--accent, #1f8f6c)'
const INSIDE = `padding:20px;align-content:center;text-align:center;color:#fff;${FONT};font-size:40px;line-height:1.6`
const at = (w: number, h?: number, top = 540 - (h ?? 80) / 2) =>
  `left:${960 - w / 2}px;top:${top}px;width:${w}px${h ? `;height:${h}px` : ''}`

const tag = (type: string, style: string, inside = '', more = '') =>
  `<div class="block" data-type="${type}" style="${style}" ${more}>${inside}</div>`
const line = (head: string) =>
  `<svg width="100%" height="100%" style="overflow:visible;display:block" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"><line x1="0" y1="50%" x2="100%" y2="50%"/>${head}</svg>`

/** What the Insert menu offers, in the format of SLIDE_SPEC.md. */
export const NEW_BLOCKS = {
  text: { name: 'Text', html: tag('text', `${at(800)};${FONT};font-size:48px;line-height:1.6`, 'Text') },
  box: { name: 'Box', html: tag('shape', `${at(480, 300)};background:${ACCENT};border-radius:20px;${INSIDE}`) },
  ellipse: { name: 'Ellipse', html: tag('shape', `${at(360, 360)};background:${ACCENT};border-radius:50%;${INSIDE}`) },
  line: { name: 'Line', html: tag('shape', `${at(600, 40)};color:${ACCENT}`, line('')) },
  arrow: { name: 'Arrow', html: tag('shape', `${at(600, 40)};color:${ACCENT}`, line('<svg x="100%" y="50%" style="overflow:visible"><path d="M-30,-22L0,0L-30,22"/></svg>')) },
  equation: { name: 'Equation', html: tag('math', `${at(800, 160)};font-size:80px`, '', 'data-math="E = mc^2"') },
  calculator: { name: 'Calculator', html: tag('addon', at(256, 544), '', 'data-addon="calculator"') },
  gas: { name: 'Gas simulation', html: tag('addon', at(1200, 760), '', `data-addon="simulation" data-params='{"src":"gas-box"}'`) },
  simulation: { name: 'Your own simulation', html: tag('addon', at(1200, 760), '', 'data-addon="simulation"') },
  model3d: { name: '3D model', html: tag('addon', at(900, 760), '', 'data-addon="model3d"') },
  phet: { name: 'PhET simulation', html: tag('addon', at(1300, 800), '', 'data-addon="phet"') },
} as const
export type NewBlock = keyof typeof NEW_BLOCKS

export const makeBlock = (kind: NewBlock) => cleanElement(NEW_BLOCKS[kind].html)

export async function makePicture(src: string): Promise<HTMLElement> {
  const img = new Image()
  img.src = src
  await img.decode().catch(() => {})
  const { naturalWidth: w = 0, naturalHeight: h = 0 } = img
  const scale = w && h ? Math.min(1, 1400 / w, 840 / h) : 1
  const block = cleanElement(tag('image', at(Math.round((w || 800) * scale), Math.round((h || 600) * scale))))
  const picture = block.ownerDocument.createElement('img')
  picture.src = src
  picture.alt = ''
  picture.style.cssText = 'width:100%;height:100%;object-fit:contain'
  block.append(picture)
  return block
}

export function makeText(text: string): HTMLElement {
  const block = makeBlock('text')
  block.replaceChildren(
    ...text.replace(/\r/g, '').trim().split('\n').flatMap((l, i) => (i ? [block.ownerDocument.createElement('br'), l] : [l])),
  )
  return block
}

// Copied blocks travel on the ordinary clipboard, so they can go to another deck.
const MARK = 'data-html-slides-copy'

export const toClipboard = (blocks: HTMLElement[]) =>
  `<div ${MARK}="1">${blocks.map((b) => b.outerHTML).join('')}</div>`

export function fromClipboard(html: string): HTMLElement[] {
  if (!html.includes(MARK)) return []
  const found = new DOMParser().parseFromString(html, 'text/html').querySelector(`[${MARK}]`)
  return found ? ([...cleanElement(found.outerHTML).children] as HTMLElement[]) : []
}
