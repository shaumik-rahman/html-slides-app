// Throwaway page: shows how a smart board reports pen, finger and palm.
import '@fontsource/inter/latin-400.css'

const $ = <T extends Element>(q: string) => document.querySelector<T>(q)!
const canvas = $<HTMLCanvasElement>('canvas')
const ctx = canvas.getContext('2d')!
const live = $<HTMLElement>('#live')
const out = $<HTMLTextAreaElement>('#results')

const ASK: Record<string, string> = {
  pen: 'Write a few words with the pen.',
  finger: 'Write a few words with one finger.',
  palm: 'Rest your palm on the board and write with the pen.',
}
const COLOURS: Record<string, string> = { pen: '#0b5d45', touch: '#c0392b', mouse: '#2456b8' }

interface Tally { strokes: number; moves: number; points: number; pressure: number[]; size: number[]; together: number }
const seen: Record<string, Tally> = {}
const down = new Map<number, { x: number; y: number }>()
let part = 'pen'

const choose = (name: string) => {
  part = name
  $('#ask').textContent = ASK[name]
  document.querySelectorAll<HTMLElement>('[data-part]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.part === name)))
}
document.querySelectorAll<HTMLElement>('[data-part]').forEach((b) => (b.onclick = () => choose(b.dataset.part!)))
choose('pen')

const resize = () => {
  canvas.width = innerWidth * devicePixelRatio
  canvas.height = innerHeight * devicePixelRatio
  ctx.scale(devicePixelRatio, devicePixelRatio)
  ctx.lineCap = 'round'
}
addEventListener('resize', resize)
resize()

const record = (e: PointerEvent) => {
  const key = `${part}: reported as ${e.pointerType || 'unknown'}`
  const t = (seen[key] ??= { strokes: 0, moves: 0, points: 0, pressure: [9, 0], size: [9999, 0], together: 0 })
  const size = Math.max(e.width, e.height)
  t.pressure = [Math.min(t.pressure[0], e.pressure), Math.max(t.pressure[1], e.pressure)]
  t.size = [Math.min(t.size[0], size), Math.max(t.size[1], size)]
  t.together = Math.max(t.together, down.size)
  live.textContent = `Type: ${e.pointerType}\nPressure: ${e.pressure.toFixed(2)}\nContact size: ${e.width.toFixed(0)} × ${e.height.toFixed(0)}\nTouching at once: ${down.size}`
  return t
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId)
  down.set(e.pointerId, { x: e.clientX, y: e.clientY })
  record(e).strokes++
})
canvas.addEventListener('pointermove', (e) => {
  const from = down.get(e.pointerId)
  if (!from) return
  const t = record(e)
  const points = e.getCoalescedEvents()
  t.moves++
  t.points += points.length || 1
  for (const p of points.length ? points : [e]) {
    ctx.beginPath()
    ctx.strokeStyle = COLOURS[e.pointerType] ?? '#000'
    ctx.lineWidth = 2 + p.pressure * 8
    ctx.moveTo(from.x, from.y)
    ctx.lineTo(p.clientX, p.clientY)
    ctx.stroke()
    from.x = p.clientX
    from.y = p.clientY
  }
})
let cancelled = 0
const lift = (e: PointerEvent) => down.delete(e.pointerId)
canvas.addEventListener('pointerup', lift)
canvas.addEventListener('pointercancel', (e) => { cancelled++; lift(e) })
canvas.addEventListener('contextmenu', (e) => e.preventDefault())

$<HTMLElement>('#clear').onclick = () => {
  ctx.clearRect(0, 0, innerWidth, innerHeight)
  for (const key in seen) delete seen[key]
  cancelled = 0
  out.hidden = true
}
$<HTMLElement>('#copy').onclick = async (e) => {
  const lines = Object.entries(seen).map(([key, t]) =>
    `${key}; strokes ${t.strokes}; pressure ${t.pressure[0].toFixed(2)} to ${t.pressure[1].toFixed(2)}; contact ${t.size[0].toFixed(0)} to ${t.size[1].toFixed(0)} px; most at once ${t.together}; points per move ${(t.points / (t.moves || 1)).toFixed(1)}`,
  )
  out.value = [
    'Smart board pen test', ...(lines.length ? lines : ['Nothing recorded yet']),
    `Strokes cut off by the system: ${cancelled}`,
    `Screen ${screen.width} × ${screen.height} at ${devicePixelRatio}x; touch points ${navigator.maxTouchPoints}`,
    navigator.userAgent,
  ].join('\n')
  out.hidden = false
  const button = e.currentTarget as HTMLElement
  try {
    await navigator.clipboard.writeText(out.value)
    button.textContent = 'Copied'
  } catch {
    out.select()
    button.textContent = 'Copy the text below'
  }
  setTimeout(() => (button.textContent = 'Copy results'), 2500)
}
