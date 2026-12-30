import type { Deck } from '../deck/load'
import { fontCss } from '../deck/portable'
import { playerKit } from '../deck/save'
import { mathText, SLIDE_H, SLIDE_W } from '../stage/stage'
import { baseText, guardText } from '../stage/styles'
import { drawPages, type PageOptions } from './pages'

const SCALE = 2
const [WIDTH, HEIGHT] = [SLIDE_W * SCALE, SLIDE_H * SCALE]
// Characters that XML does not allow, even escaped.
const NOT_XML = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** One slide as an SVG picture that holds everything it needs. */
function svgOf(shell: HTMLElement, slide: HTMLElement, css: string): string {
  const box = document.createElement('div')
  box.style.cssText = `all:initial;display:block;position:relative;width:${SLIDE_W}px;height:${SLIDE_H}px;overflow:hidden`
  const style = document.createElement('style')
  style.textContent = css
  const main = shell.cloneNode(false) as HTMLElement
  main.append(slide.cloneNode(true))
  box.append(style, main)
  const inside = new XMLSerializer().serializeToString(box).replace(NOT_XML, '')
  // No viewBox: Safari does not scale what is positioned inside a foreignObject. The canvas scales it instead.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SLIDE_W}" height="${SLIDE_H}"><foreignObject width="${SLIDE_W}" height="${SLIDE_H}">${inside}</foreignObject></svg>`
}

/**
 * Safari says the picture has loaded before the fonts and pictures inside it
 * have, so it is drawn again until it stops changing.
 */
async function paint(svg: string, g: CanvasRenderingContext2D, small: CanvasRenderingContext2D) {
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await img.decode()
  let before = ''
  for (let same = 0, turn = 0; same < 2 && turn < 20; turn++) {
    g.fillStyle = '#fff'
    g.fillRect(0, 0, WIDTH, HEIGHT)
    g.drawImage(img, 0, 0, WIDTH, HEIGHT)
    small.drawImage(g.canvas, 0, 0, small.canvas.width, small.canvas.height)
    const now = small.canvas.toDataURL()
    same = now === before ? same + 1 : 0
    before = now
    await pause(80)
  }
}

const canvasOf = (width: number, height: number) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d')!
}

/** A PDF with one JPEG on each page, the size of a slide. */
function pdfOf(title: string, pictures: Uint8Array[]): Blob {
  const parts: BlobPart[] = []
  const starts: number[] = []
  let size = 0
  const add = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? Uint8Array.from(part, (c) => c.charCodeAt(0)) : part
    parts.push(bytes as Uint8Array<ArrayBuffer>)
    size += bytes.length
  }
  const object = (body: string, stream?: Uint8Array) => {
    starts.push(size)
    add(`${starts.length} 0 obj\n<<${body}${stream ? `/Length ${stream.length}` : ''}>>\n`)
    if (stream) { add('stream\n'); add(stream); add('\nendstream\n') }
    add('endobj\n')
  }
  // 96 pixels are 72 points.
  const [w, h] = [SLIDE_W * 0.75, SLIDE_H * 0.75]
  const name = [...`\ufeff${title}`].flatMap((c) => c.split('')).map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')
  add('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n')
  object('/Type/Catalog/Pages 2 0 R')
  object(`/Type/Pages/Count ${pictures.length}/Kids[${pictures.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}]`)
  object(`/Title<${name}>`)
  pictures.forEach((picture, i) => {
    const at = 4 + i * 3
    object(`/Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Contents ${at + 1} 0 R/Resources<</XObject<</P ${at + 2} 0 R>>>>`)
    object('', Uint8Array.from(`${w} 0 0 ${h} 0 0 cm /P Do`, (c) => c.charCodeAt(0)))
    object(`/Type/XObject/Subtype/Image/Width ${WIDTH}/Height ${HEIGHT}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode`, picture)
  })
  const table = size
  add(`xref\n0 ${starts.length + 1}\n0000000000 65535 f \n${starts.map((s) => `${String(s).padStart(10, '0')} 00000 n \n`).join('')}`)
  add(`trailer\n<</Size ${starts.length + 1}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${table}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}

/**
 * The deck as a PDF made here, without the print window. There the paper size
 * is the browser's or the printer's choice, which leaves white strips or cuts
 * slides off.
 */
export async function pdfFile(deck: Deck, options: PageOptions): Promise<Blob> {
  const root = document.createElement('div')
  root.id = 'print-root'
  document.body.append(root)
  try {
    const pages = await drawPages(root, deck, { ...options, onProgress: undefined })
    pages.forEach((p) => p.removeAttribute('data-app-off'))
    const { fonts: files } = await playerKit()
    const fonts = fontCss(`<style>${deck.css}</style>${pages.map((p) => p.outerHTML).join('')}`, files.filter((f) => !f.local))
    const css = [fonts, baseText, mathText, deck.css, guardText].join('\n')
    const g = canvasOf(WIDTH, HEIGHT)
    g.imageSmoothingQuality = 'high'
    const small = canvasOf(480, 270)
    const pictures: Uint8Array[] = []
    for (const page of pages) {
      options.onProgress?.(pictures.length, pages.length)
      await paint(svgOf(deck.shell, page, css), g, small)
      const jpeg = await new Promise<Blob | null>((done) => g.canvas.toBlob(done, 'image/jpeg', 0.92))
      if (!jpeg) throw new Error('This browser could not draw the slides')
      pictures.push(new Uint8Array(await jpeg.arrayBuffer()))
    }
    return pdfOf(deck.title, pictures)
  } finally {
    root.remove()
  }
}
