// The line being typed: where the cursor can stand, how keys change it, and how it is drawn.
import { c } from './engine.js'

const PARTS = { frac: 2, mixed: 3, pow: 1, sqrt: 1, root: 2, logb: 2, abs: 1, int: 3, diff: 2, sum: 3 }
/** Which parts stand above each other, from the top. */
const COLUMN = { frac: [0, 1], mixed: [1, 2], logb: [1, 0], int: [2, 0, 1], sum: [2, 0, 1], root: [0, 1], diff: [0, 1] }
const solid = (n) => n.t === 'c' && /^([\d.πeiθ]|[A-FMxy]|Ans|PreAns|EE)$/.test(n.v)

export class Editor {
  constructor(row = []) { this.load(row) }
  load(row, atStart) {
    this.row = structuredClone(row)
    this.in = this.row
    this.i = atStart ? 0 : this.row.length
  }
  /** Every place the cursor can stand, in reading order. */
  places(row = this.row, out = [], path = []) {
    for (let i = 0; i <= row.length; i++) {
      out.push({ row, i, path })
      if (i < row.length && row[i].t !== 'c') row[i].a.forEach((r, k) => this.places(r, out, [...path, { node: row[i], k, row, at: i }]))
    }
    return out
  }
  get path() { return this.places().find((p) => p.row === this.in)?.path ?? [] }
  go({ row, i }) { this.in = row; this.i = i }
  move(by) {
    const all = this.places()
    const at = all.findIndex((p) => p.row === this.in && p.i === this.i)
    this.go(all[(at + by + all.length) % all.length])
  }
  /** Up or down between the parts of a fraction and the like. False if there is nowhere to go. */
  climb(by) {
    for (const { node, k, row, at } of this.path.reverse()) {
      if (node.t === 'pow' && by > 0) { this.go({ row, i: at + 1 }); return true }
      const column = COLUMN[node.t]
      const next = column?.[column.indexOf(k) + by]
      if (column?.includes(k) && next !== undefined) { this.go({ row: node.a[next], i: node.a[next].length }); return true }
    }
    return false
  }
  type(...keys) { this.in.splice(this.i, 0, ...keys.map(c)); this.i += keys.length }
  /** Put in a template. `fill` gives parts that are already known. */
  put(t, fill = {}) {
    const node = { t, a: Array.from({ length: PARTS[t] }, (_, k) => (fill[k] ?? []).map(c)) }
    if (t === 'frac') {
      // What stands just before becomes the top, as on the real one.
      let from = this.i
      let open = 0
      while (from > 0) {
        const n = this.in[from - 1]
        if (n.v === ')') open++
        else if (open && n.t === 'c' && n.v.endsWith('(')) open--
        else if (!open && !(solid(n) || n.t !== 'c')) break
        from--
        if (!open && n.t === 'frac') { from++; break }
      }
      if (!open) { node.a[0] = this.in.splice(from, this.i - from); this.i = from }
    }
    this.in.splice(this.i, 0, node)
    const empty = node.a.findIndex((r) => !r.length)
    if (empty < 0) this.i++
    else this.go({ row: node.a[empty], i: 0 })
  }
  remove() {
    if (this.i > 0) {
      const n = this.in[this.i - 1]
      if (n.t !== 'c' && n.a.some((r) => r.length)) {
        const last = n.a.at(-1)
        this.go({ row: last, i: last.length })
      } else this.in.splice(--this.i, 1)
      return
    }
    const outer = this.path.at(-1)
    if (!outer) return
    const { node, k, row, at } = outer
    const before = node.a.slice(0, k).flat()
    row.splice(at, 1, ...node.a.flat())
    this.go({ row, i: at + before.length })
  }
}

// ---------------------------------------------------------------- drawing

const el = (name, className, ...inside) => {
  const e = document.createElement(name)
  if (className) e.className = className
  e.append(...inside)
  return e
}
export { el }
const SHOWN = { EE: '×10', '(−)': '−', P: '𝐏', 'C#': '𝐂', '°': '°', or: ' or ', and: ' and ', xor: ' xor ', xnor: ' xnor ' }
const ITALIC = /^[xyeirθ]$/

/** A row as elements. `cursor` is the editor whose cursor should show. */
export function draw(row, cursor) {
  const out = el('span', 'row')
  const caret = () => { const e = el('i', 'caret'); out.append(e) }
  row.forEach((n, i) => {
    if (cursor?.in === row && cursor.i === i) caret()
    out.append(n.t === 'c' ? letter(n.v) : shape(n, cursor))
  })
  if (cursor?.in === row && cursor.i === row.length) caret()
  if (!row.length && row !== cursor?.row) out.classList.add('empty')
  return out
}
function letter(v) {
  const e = el('span', ITALIC.test(v) ? 'it' : /^[+−×÷·=]$/.test(v) ? 'op' : '', SHOWN[v] ?? v)
  return e
}
function tick() {
  const e = document.createElement('div')
  e.innerHTML = '<svg class="tick" viewBox="0 0 24 24" preserveAspectRatio="none" aria-label="√"><path d="M1 14L6 12L12 23L24 0"/></svg>'
  return e.firstChild
}
function shape(n, cursor) {
  const [p, q, r] = n.a.map((row) => draw(row, cursor))
  const stack = (...kids) => el('span', 'stack', ...kids)
  switch (n.t) {
    case 'frac': return stack(el('span', 'top', p), el('span', '', q))
    case 'mixed': return el('span', 'row', p, stack(el('span', 'top', q), el('span', '', r)))
    case 'pow': return el('sup', '', p)
    case 'ten': return el('span', 'row', '×10', el('sup', '', p))
    case 'sqrt': return el('span', 'row', tick(), el('span', 'bar', p))
    case 'root': return el('span', 'row', el('sup', 'index', p), tick(), el('span', 'bar', q))
    case 'logb': return el('span', 'row', 'log', el('sub', '', p), '(', q, ')')
    case 'abs': return el('span', 'abs', p)
    case 'int': return el('span', 'row', el('span', 'big', '∫'), el('span', 'limits', el('small', '', r), el('small', '', q)), p, el('span', 'it', 'dx'))
    case 'diff': return el('span', 'row', stack(el('span', 'top', 'd'), el('span', '', 'dx')), '(', p, ')', el('sub', '', 'x=', q))
    case 'sum': return el('span', 'row', stack(el('small', '', r), el('span', 'big', 'Σ'), el('small', '', 'x=', q)), '(', p, ')')
  }
  return el('span')
}
