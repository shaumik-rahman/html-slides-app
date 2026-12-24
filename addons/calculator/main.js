import {
  c, CalcError, complexParts, CONSTANTS, CONVERSIONS, CURVES, decimal, dms, evaluate, evaluateBase, exact, factors,
  inBase, isC, roots, simultaneous, solve, statistics, VARS,
} from './engine.js'
import { draw, Editor, el } from './editor.js'

const $ = (selector) => document.querySelector(selector)
const NEW = () => ({
  mode: 'calc', angle: 'deg', out: 'exact', format: { kind: 'norm', n: 1 }, polar: false, base: 10,
  vars: {}, ans: 0, preAns: 0, past: [], row: [], tables: {}, data: {},
})
let s = NEW()
/** '', 'shift', 'alpha' or 'sto', for the next key only. */
let layer = ''
/** The screens on top of each other. The last one shows and takes the keys. */
let screens = []

const env = () => ({
  angle: s.angle, vars: s.vars, ans: s.ans, preAns: s.preAns, tables: s.tables, complex: s.mode === 'complex', store: true,
  round: (v) => { const { kind, n } = s.format; return Number(kind === 'fix' ? v.toFixed(n) : v.toPrecision(kind === 'sci' && n ? n : 10)) },
})
const save = () => HtmlSlides.save({ ...s, past: s.past.slice(-20) })

// ---------------------------------------------------------------- keys
// Each key: [name, label, action, shift label, shift action, alpha label, alpha action].
// "t:x" types x and "p:x" puts in a template.

const arrow = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`
const BOX = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3h8v6H8zM4 12h16M8 15h8v6H8z"/></svg>'
const HEAD = [
  ['Shift', 'SHIFT', 'shift'], ['Alpha', 'ALPHA', 'alpha'], ['Menu', 'MENU', 'menu', 'SETUP', 'setup'], ['On', 'ON', 'on'],
  ['Options', 'OPTN', 'optn'], ['Calc', 'CALC', 'calc', 'SOLVE', 'solve', '=', 't:='], ['Integral', '∫<sub>□</sub><sup>□</sup>', 'p:int', 'd/dx', 'p:diff'], ['x', '<i>x</i>', 't:x', 'Σ', 'p:sum'],
]
const ROUND = { Shift: 's', Alpha: 'a', Menu: 'w', On: 'w' }
const ROWS = [
  [['Fraction', BOX, 'p:frac', 'a b/c', 'p:mixed'], ['Square root', '√□', 'p:sqrt', '∛', 'cuberoot'], ['Squared', '<i>x</i>²', 'square', '<i>x</i>³ DEC', 'cube'],
    ['Power', '<i>x</i><sup>□</sup>', 'p:pow', 'ⁿ√ HEX', 'p:root'], ['Log to a base', 'log<sub>□</sub>□', 'p:logb', '10ˣ BIN', 'ten'], ['Natural log', 'ln', 't:ln(', 'eˣ OCT', 'exp']],
  [['Negative', '(−)', 't:(−)', 'log', 't:log(', 'A', 't:A'], ['Degrees, minutes, seconds', '° ′ ″', 'dms', 'FACT', 'fact', 'B', 't:B'], ['Inverse', '<i>x</i>⁻¹', 'inverse', '<i>x</i>!', 't:!', 'C', 't:C'],
    ['sin', 'sin', 't:sin(', 'sin⁻¹', 't:sin⁻¹(', 'D', 't:D'], ['cos', 'cos', 't:cos(', 'cos⁻¹', 't:cos⁻¹(', 'E', 't:E'], ['tan', 'tan', 't:tan(', 'tan⁻¹', 't:tan⁻¹(', 'F', 't:F']],
  [['Store', 'STO', 'sto', 'RECALL', 'recall'], ['Engineering form', 'ENG', 'eng', '←', 'engBack', '<i>i</i>', 't:i'], ['Open bracket', '(', 't:(', 'Abs', 'p:abs'],
    ['Close bracket', ')', 't:)', ',', 't:,', '<i>x</i>', 't:x'], ['Exact or decimal', 'S⇔D', 'sd', 'a b/c', 'mixed', '<i>y</i>', 't:y'], ['Add to memory', 'M+', 'mplus', 'M−', 'mminus', 'M', 't:M']],
  [],
  [['7', '7', 't:7', 'CONST', 'const'], ['8', '8', 't:8', 'CONV', 'conv'], ['9', '9', 't:9', 'RESET', 'reset'], ['Delete', 'DEL', 'del'], ['Clear', 'AC', 'ac']],
  [['4', '4', 't:4'], ['5', '5', 't:5'], ['6', '6', 't:6'], ['Times', '×', 't:×', 'nPr', 't:P', '', 't:GCD('], ['Divided by', '÷', 't:÷', 'nCr', 't:C#', '', 't:LCM(']],
  [['1', '1', 't:1'], ['2', '2', 't:2'], ['3', '3', 't:3'], ['Plus', '+', 't:+', 'Pol', 't:Pol(', '', 't:Int('], ['Minus', '−', 't:−', 'Rec', 't:Rec(', '', 't:Intg(']],
  [['0', '0', 't:0', 'Rnd', 't:Rnd('], ['Point', '.', 't:.', 'Ran#', 't:Ran#', 'RanInt', 't:RanInt('], ['Times ten to the power', '×10<sup><i>x</i></sup>', 't:EE', 'π', 't:π', '<i>e</i>', 't:e'],
    ['Answer', 'Ans', 't:Ans', '%', 't:%', '', 't:PreAns'], ['Equals', '=', '=', '≈', 'approx']],
]
const KINDS = { Shift: 'shift', Alpha: 'alpha', Delete: 'strong', Clear: 'strong' }
const WORDS = ['Answer', 'Times ten to the power']
const layerKeys = {}

function key([name, label, act, sLabel, sAct, aLabel, aAct]) {
  const button = el('button')
  const round = ROUND[name]
  if (!round) button.innerHTML = label
  button.setAttribute('aria-label', name)
  button.onpointerdown = (e) => e.preventDefault() // keep the focus where it is
  button.onclick = () => press(act, sAct, aAct)
  if (act === 'shift' || act === 'alpha') layerKeys[act] = button
  const above = el('span', 'above')
  above.setAttribute('aria-hidden', 'true')
  const [, yellow, blue] = sLabel?.match(/^(.*?)(?: (DEC|HEX|BIN|OCT))?$/) ?? []
  above.innerHTML = (round ? `<span class="${round}">${label}</span>` : '') + (yellow ? `<span class="s">${yellow}</span>` : '') + (blue ? `<span class="n">${blue}</span>` : '') + (aLabel ? `<span class="a">${aLabel}</span>` : '')
  if (above.textContent.length > 8) above.classList.add('long')
  return el('div', `key ${/^[\d.×÷+−=]$/.test(label) ? 'digit' : WORDS.includes(name) ? 'digit word' : KINDS[name] ?? ''}${round ? ' round' : ''}`, above, button)
}
function build() {
  const pad = el('div', 'pad')
  for (const [name, side, path] of [['Up', 'up', 'M6 15l6-6 6 6'], ['Down', 'down', 'M6 9l6 6 6-6'], ['Left', 'left', 'M15 6l-6 6 6 6'], ['Right', 'right', 'M9 6l6 6-6 6']]) {
    const b = el('button', side)
    b.innerHTML = arrow(path)
    b.setAttribute('aria-label', name)
    b.onpointerdown = (e) => e.preventDefault()
    b.onclick = () => press(side, side, side)
    pad.append(b)
  }
  pad.append(el('i'))
  const head = el('div', 'head', ...HEAD.map(key))
  head.children[1].after(pad)
  $('#keys').append(head, ...ROWS.map((row) => el('div', '', ...row.map(key))))
}

const HEX_KEYS = { 't:(−)': 'A', dms: 'B', inverse: 'C', 't:sin(': 'D', 't:cos(': 'E', 't:tan(': 'F' }
const BASE_KEYS = { square: 10, 'p:pow': 16, 'p:logb': 2, 't:ln(': 8 }

function press(act, sAct, aAct) {
  if (act === 'shift' || act === 'alpha') { layer = layer === act ? '' : act; return show() }
  const was = layer
  layer = ''
  let chosen = was === 'shift' ? sAct : was === 'alpha' ? aAct : act
  if (was === 'sto') {
    const name = [aAct, act].find((a) => a?.startsWith('t:') && VARS.includes(a.slice(2)))
    chosen = name && `store:${name.slice(2)}`
  }
  if (!was && s.mode === 'base' && screens.length === 1) {
    if (act in BASE_KEYS) chosen = `base:${BASE_KEYS[act]}`
    else if (s.base === 16 && act in HEX_KEYS) chosen = `t:${HEX_KEYS[act]}`
  }
  if (chosen) run(chosen)
  show()
}
const GLOBAL = {
  menu: () => open(menuScreen()), setup: () => open(setupScreen()), on: () => start(s.mode), optn: () => top().optn?.() ?? open(optionsScreen()),
  const: () => open(constantsScreen()), conv: () => open(conversionsScreen()), recall: () => open(recallScreen()), sto: () => { layer = 'sto' },
  reset: () => open(list('Clear everything?', [
    { label: 'Yes, clear variables and settings', act: () => { s = NEW(); start('calc'); save() } }, { label: 'No', act: back },
  ])),
}
function run(act) {
  if (act in GLOBAL) GLOBAL[act]()
  else top().key(act)
}

// ---------------------------------------------------------------- screens

const top = () => screens.at(-1)
const open = (screen) => { screens.push(screen) }
const back = () => { if (screens.length > 1) screens.pop() }
/** Put a token into whatever is being typed below the open lists. */
const insert = (act) => {
  while (screens.length > 1 && !top().types) screens.pop()
  top().key(act)
}

function typeInto(ed, act) {
  if (act.startsWith('t:')) ed.type(act.slice(2))
  else if (act.startsWith('p:')) ed.put(act.slice(2))
  else if (act === 'square') ed.put('pow', { 0: ['2'] })
  else if (act === 'cube') ed.put('pow', { 0: ['3'] })
  else if (act === 'inverse') ed.put('pow', { 0: ['−', '1'] })
  else if (act === 'cuberoot') ed.put('root', { 0: ['3'] })
  else if (act === 'ten') { ed.type('1', '0'); ed.put('pow') }
  else if (act === 'exp') { ed.type('e'); ed.put('pow') }
  else if (act === 'dms') ed.type('°')
  else if (act === 'del') ed.remove()
  else if (act === 'left') ed.move(-1)
  else if (act === 'right') ed.move(1)
  else return false
  return true
}

/** A row of the value, in the form asked for. */
function numberRow(v, how = {}) {
  if (how.dms) return dms(v) ?? decimal(v, s.format)
  if (how.eng !== undefined) return decimal(v, s.format, how.eng)
  return (how.exact && exact(v, how.mixed)) || decimal(v, s.format)
}
function valueNode(v, how = {}) {
  if (typeof v === 'number') return draw(numberRow(v, how))
  if (v.pair) return el('span', 'row', ...v.pair.flatMap(([k, n], i) => [i ? ',  ' : '', el('span', 'it', k), '=', draw(numberRow(n, how))]))
  if (isC(v)) {
    if (how.polar) {
      const { r, angle } = complexParts(v, s.angle)
      return draw([...numberRow(r, how), c('∠'), ...numberRow(angle, how)])
    }
    const im = numberRow(v.im, how)
    const unit = im.length === 1 && im[0].v === '1' ? [c('i')] : im.length === 2 && im[0].v === '−' && im[1].v === '1' ? [c('−'), c('i')] : [...im, c('i')]
    return draw([...(v.re ? numberRow(v.re, how) : []), ...(v.re && v.im > 0 ? [c('+')] : []), ...unit])
  }
  const rows = v.mat ?? [v.vec]
  const table = el('table', '', ...rows.map((r) => el('tr', '', ...r.map((n) => el('td', '', draw(numberRow(n, how)))))))
  return el('div', 'sheet', table)
}
const nearly = (row) => row?.some((n) => n.t !== 'c' || n.v === 'π') // more than a plain whole number
const canBeExact = (v) => (typeof v === 'number' ? [v] : isC(v) ? [v.re, v.im] : v.pair ? v.pair.map((p) => p[1]) : []).some((n) => nearly(exact(n)))

const errorScreen = (message) => ({
  draw: (view) => view.append(el('div', 'message', message, el('div', 'note', 'Press AC to clear, or ◀ ▶ to correct it'))),
  key(act) { back(); if (act === 'ac') top().key('ac') },
})
const attempt = (f) => {
  try { return f() } catch (e) {
    if (!(e instanceof CalcError) && !(e instanceof RangeError)) console.error(e)
    open(errorScreen(e instanceof CalcError ? e.message : 'Math ERROR'))
    return undefined
  }
}

/** The usual screen: a calculation above and its answer below. */
function inputScreen() {
  const ed = new Editor(s.row)
  let shown // { value, row?, exact, mixed, eng, dms, polar, note }
  let at = s.past.length
  const work = () => (s.mode === 'base' ? evaluateBase(ed.row, s.base, s.vars, typeof s.ans === 'number' ? s.ans : 0) : evaluate(ed.row, env()))
  const calculate = (how = {}) => attempt(() => {
    const value = work()
    shown = { value, exact: s.out === 'exact', polar: s.polar, ...how }
    if (JSON.stringify(s.past.at(-1)) !== JSON.stringify(ed.row)) s.past = [...s.past, structuredClone(ed.row)].slice(-20)
    at = s.past.length
    s.row = structuredClone(ed.row)
    if (!value.pair) [s.preAns, s.ans] = [s.ans, value]
    save()
    return value
  })
  const single = (v) => (typeof v === 'number' ? v : attempt(() => { throw new CalcError('Math ERROR') }))
  const vars = () => {
    const used = new Set(JSON.stringify(ed.row).match(/"v":"[A-FMxy]"/g)?.map((m) => m[5]))
    // The x inside ∫, d/dx and Σ belongs to them, but asking for it does no harm.
    return VARS.filter((v) => used.has(v))
  }
  const ask = (names, then) => {
    const [first, ...rest] = names
    if (!first) return then()
    open(prompt(first, s.vars[first] ?? 0, (v) => { s.vars[first] = v; ask(rest, then) }))
  }
  const solveIt = () => attempt(() => {
    const cut = ed.row.findIndex((n) => n.v === '=')
    const sides = cut < 0 ? [ed.row] : [ed.row.slice(0, cut), ed.row.slice(cut + 1)]
    const f = (x) => {
      const here = { ...env(), store: false, vars: { ...s.vars, x } }
      const [l, r] = sides.map((side) => evaluate(side, here))
      return l - (r ?? 0)
    }
    if (!vars().includes('x')) throw new CalcError('No x to solve for')
    ask([...vars().filter((v) => v !== 'x'), 'x'], () => attempt(() => {
      const x = solve(f, s.vars.x)
      s.vars.x = x
      ;[s.preAns, s.ans] = [s.ans, x]
      shown = { value: x, label: 'x =', note: `L − R = ${Number(f(x).toPrecision(3))}`, exact: s.out === 'exact' }
      save()
    }))
  })

  return {
    types: true,
    optn: undefined,
    get editing() { return ed.row },
    draw(view) {
      const line = el('div', 'line', draw(ed.row, shown ? undefined : ed))
      const answer = el('div', 'answer')
      if (shown?.note) answer.append(el('div', 'note', shown.note))
      if (shown) {
        const v = shown.value
        const node = shown.row ? draw(shown.row) : s.mode === 'base' && typeof v === 'number' ? el('span', '', inBase(Math.trunc(v), s.base)) : valueNode(v, shown)
        answer.append(shown.label ? el('span', 'row', el('span', 'it', shown.label), ' ', node) : node)
      }
      view.append(line, answer)
    },
    key(act) {
      if (act.startsWith('base:')) { s.base = Number(act.slice(5)); if (!shown) ed.load([]); return save() }
      if (act === 'ac') { shown = undefined; at = s.past.length; ed.load([]); s.row = []; return undefined }
      if (act === '=') return calculate()
      if (act === 'approx') return calculate({ exact: false })
      if (act === 'calc') return ask(vars(), () => calculate())
      if (act === 'solve') return solveIt()
      if (act.startsWith('store:') || act === 'mplus' || act === 'mminus') {
        const value = shown?.value ?? calculate()
        if (value === undefined) return undefined
        if (act.startsWith('store:') ? isC(value) : false) { /* complex numbers can be stored too */ } else if (single(value) === undefined) return undefined
        const name = act.startsWith('store:') ? act.slice(6) : 'M'
        s.vars[name] = act === 'mplus' ? (s.vars.M ?? 0) + value : act === 'mminus' ? (s.vars.M ?? 0) - value : value
        shown.note = act === 'mplus' ? 'added to M' : act === 'mminus' ? 'taken from M' : `→ ${name}`
        return save()
      }
      if (shown) {
        if (act === 'sd') { shown = { ...shown, row: undefined, dms: false, eng: undefined, mixed: false, exact: !(shown.exact && shown.eng === undefined && !shown.dms) }; return undefined }
        if (act === 'mixed') { shown = { ...shown, row: undefined, dms: false, eng: undefined, exact: true, mixed: !shown.mixed }; return undefined }
        if (act === 'eng' || act === 'engBack') { shown = { ...shown, row: undefined, dms: false, eng: act === 'eng' ? (shown.eng ?? 1) - 1 : (shown.eng ?? 0) + 1 }; return undefined }
        if (act === 'dms') { shown = { ...shown, row: undefined, dms: !shown.dms }; return undefined }
        if (act === 'fact') return attempt(() => { shown = { ...shown, row: factors(shown.value) } })
        if (act === 'polar' || act === 'plain') { shown = { ...shown, polar: act === 'polar' }; return undefined }
        if (act === 'left' || act === 'del') { shown = undefined; ed.load(ed.row); return undefined }
        if (act === 'right') { shown = undefined; ed.load(ed.row, true); return undefined }
        if (act !== 'up' && act !== 'down') {
          // An operator carries on from the answer; anything else starts afresh.
          const on = /^(t:([+−×÷·%!∠P°]|C#|EE|and|or|xor|xnor)|p:(frac|pow)|square|cube|inverse)$/.test(act) || CONVERSIONS.includes(act.slice(2))
          shown = undefined
          ed.load(on ? [c('Ans')] : [])
        }
      } else if (act === 'polar' || act === 'plain') { calculate({ polar: act === 'polar' }); return undefined }
      if (act === 'up' || act === 'down') {
        const by = act === 'up' ? -1 : 1
        if (!shown && ed.climb(by)) return undefined
        // On an answer, the last line is the one already showing.
        if (shown && at === s.past.length && by < 0) at--
        const to = s.past[at + by]
        if (to) { at += by; shown = undefined; ed.load(to) }
        return undefined
      }
      typeInto(ed, act)
      return undefined
    },
  }
}

/** Asks for one number. `=` alone keeps the value it has. */
function prompt(label, value, done, { formula, optional } = {}) {
  const ed = new Editor(formula ? value : [])
  return {
    types: true,
    draw(view) {
      const hint = formula ? (optional ? 'Press = to go on. It may stay empty.' : 'Press = to go on') : ed.row.length ? '' : 'Type a value, or press = to keep it'
      const now = !formula && !ed.row.length ? el('span', 'row', draw(decimal(value, s.format)), draw([], ed)) : draw(ed.row, ed)
      view.append(el('div', 'line', el('span', 'row', el('span', 'it', label), ' = ', now)), el('div', 'note', hint))
    },
    key(act) {
      if (act === 'ac') { if (ed.row.length) ed.load([]); else back(); return }
      if (act !== '=') { if (!((act === 'up' || act === 'down') && ed.climb(act === 'up' ? -1 : 1))) typeInto(ed, act); return }
      if (formula) { if (ed.row.length || optional) { back(); done(structuredClone(ed.row)) } return }
      const v = ed.row.length ? attempt(() => numeric(evaluate(ed.row, env()))) : value
      if (v !== undefined) { back(); done(v) }
    },
  }
}
const numeric = (v) => { if (typeof v !== 'number') throw new CalcError('Math ERROR'); return v }

/** Things to choose from, by touch, by arrows or by number. */
function list(title, items, { columns = 1, leave = back, icons } = {}) {
  let on = 0
  return {
    draw(view) {
      const box = el('div', icons ? 'list icons' : 'list')
      box.style.setProperty('--columns', columns)
      if (title) box.append(el('h2', '', title))
      items.forEach((item, i) => {
        const b = el('button', i === on ? 'on' : '')
        if (icons) { b.innerHTML = item.icon; b.append(el('small', '', item.key)); b.setAttribute('aria-label', item.label) }
        else b.append(el('span', '', item.label))
        if (item.detail) b.append(item.detail())
        b.onclick = () => { on = i; item.act?.(); show() }
        box.append(b)
      })
      view.append(box)
      if (icons) view.append(el('div', 'foot', `${items[on].key}:${items[on].label}`))
      requestAnimationFrame(() => box.querySelector('.on')?.scrollIntoView({ block: 'nearest' }))
    },
    key(act) {
      if (act === 'ac' || act === 'del') return leave()
      if (act === '=') return items[on].act?.()
      const by = { up: -columns, down: columns, left: columns > 1 ? -1 : -5, right: columns > 1 ? 1 : 5 }[act]
      if (by) on = Math.max(0, Math.min(items.length - 1, on + by))
      if (icons) {
        const at = items.findIndex((i) => act === (i.key === 'A' ? 't:(−)' : `t:${i.key}`) || act === `t:${i.key}`)
        if (at >= 0) items[on = at].act()
        return undefined
      }
      const n = Number(act.match(/^t:(\d)$/)?.[1])
      if (n && items[n - 1]) { on = n - 1; items[on].act?.() }
      return undefined
    },
  }
}
/** Answers with names, such as roots or averages. S⇔D changes how they are written. */
function results(title, pairs) {
  const how = { exact: s.out === 'exact' }
  const screen = list(title, pairs.map(([label, v]) => ({ label, detail: () => (typeof v === 'string' ? el('span', '', v) : valueNode(v, how)) })))
  const { key: move } = screen
  screen.key = (act) => { if (act === 'sd') how.exact = !how.exact; else if (act === '=') back(); else move(act) }
  return screen
}

/** A table of numbers to fill in or to read. */
function grid({ title, heads, side, cells, fixed, readOnly, done }) {
  const ed = new Editor()
  let [r, k] = [0, 0]
  const width = heads.length
  const commit = () => {
    if (!ed.row.length) return true
    const v = attempt(() => numeric(evaluate(ed.row, env())))
    if (v === undefined) return false
    cells[r] ??= []
    cells[r][k] = v
    ed.load([])
    save()
    return true
  }
  const next = () => {
    if (!fixed) { r++; return }
    if (++k < width) return
    k = 0
    if (r < cells.length - 1) r++
    else [r, k] = [cells.length - 1, width - 1]
  }
  return {
    types: !readOnly,
    draw(view) {
      const lines = fixed || readOnly ? cells : [...cells, []]
      const table = el('table', '', el('tr', '', el('th', '', ''), ...heads.map((h) => el('th', '', h))), ...lines.map((line, i) => el('tr', '', el('th', '', side?.[i] ?? String(i + 1)), ...heads.map((_, j) => {
        const v = line[j]
        const td = el('td', i === r && j === k ? 'on' : '', v === undefined ? '' : typeof v === 'string' ? v : draw(decimal(v, s.format)))
        td.onclick = () => { if (commit()) [r, k] = [i, j]; show() }
        return td
      }))))
      const at = lines[r]?.[k]
      const foot = readOnly ? el('div', 'answer', typeof at === 'number' ? valueNode(at, { exact: s.out === 'exact' }) : at ?? '')
        : el('div', 'line', ed.row.length ? draw(ed.row, ed) : el('span', 'note', title))
      view.append(el('div', 'sheet', table), foot)
      requestAnimationFrame(() => view.querySelector('td.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))
    },
    key(act) {
      if (act === 'ac') { if (ed.row.length) ed.load([]); else back(); return }
      if (act === '=') {
        if (readOnly) return
        if (ed.row.length) { if (commit()) next() } else attempt(done)
        return
      }
      const step = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }[act]
      if (step && !ed.row.length) {
        r = Math.max(0, Math.min(cells.length - (fixed || readOnly ? 1 : 0), r + step[0]))
        k = Math.max(0, Math.min(width - 1, k + step[1]))
      } else if (step && (act === 'up' || act === 'down')) { if (!ed.climb(step[0]) && commit()) r = Math.max(0, Math.min(cells.length - (fixed ? 1 : 0), r + step[0])) }
      else if (act === 'del' && !ed.row.length && !readOnly) { if (!fixed && cells[r]) cells.splice(r, 1) }
      else if (!readOnly) typeInto(ed, act)
    },
  }
}

// ---------------------------------------------------------------- modes

const MODES = {
  calc: 'Calculate', complex: 'Complex', base: 'Base-N', matrix: 'Matrix', vector: 'Vector', stats: 'Statistics', table: 'Table', equation: 'Equation/Func',
}
function start(mode) {
  if (s.mode !== mode) { s.row = []; if (typeof s.ans !== 'number') s.ans = 0 }
  s.mode = mode
  layer = ''
  screens = [HOME[mode]?.() ?? inputScreen()]
  if ((mode === 'matrix' || mode === 'vector') && !Object.keys(s.tables).some((k) => k.startsWith(mode === 'matrix' ? 'Mat' : 'Vct'))) open(optionsScreen())
}
const words = (...at) => at.map(([x, y, t]) => `<text x="${x}" y="${y}">${t}</text>`).join('')
const lines = (d) => `<path d="${d}"/>`
// The numbers are the ones students know. Distribution and Spreadsheet, 7 and 8, are not here.
const ICONS = {
  calc: ['1', words([8, 11, '×'], [24, 11, '÷'], [8, 22, '+'], [24, 22, '−'])], complex: ['2', words([9, 17, '<tspan font-style="italic">i</tspan>']) + lines('M28 5L17 19h13')],
  base: ['3', words([8, 11, '2'], [24, 11, '8'], [8, 22, '10'], [24, 22, '16'])], matrix: ['4', lines('M6 2H3v20h3M26 2h3v20h-3M10 5h4v5h-4zM18 5h4v5h-4zM10 14h4v5h-4zM18 14h4v5h-4z')],
  vector: ['5', lines('M6 20V4M3 7l3-3 3 3M6 20h20M23 17l3 3-3 3M6 20L20 6M15 6h5v5')], stats: ['6', lines('M3 21h26M6 21v-6h4v6M12 21V9h4v12M18 21V4h4v17M24 21v-9h3v9')],
  table: ['9', lines('M4 3h24v18H4zM4 9h24M4 15h24M12 3v18M20 3v18')], equation: ['A', words([16, 11, 'xy'], [16, 22, '=0'])],
}
const menuScreen = () => list('', Object.entries(MODES).map(([mode, label]) => ({ key: ICONS[mode][0], icon: `<svg viewBox="0 0 32 24" aria-hidden="true">${ICONS[mode][1]}</svg>`, label, act: () => { start(mode); save() } })), { columns: 4, icons: true })

const HOME = {
  stats: () => list('Statistics', [{ label: '1  One list of numbers', act: () => stats('one') },
    ...Object.entries(CURVES).map(([kind, { name }], i) => ({ label: `${i + 2}  ${name}`, act: () => stats(kind) }))], { leave: () => {} }),
  equation: () => list('Equation', [
    ...[2, 3, 4].map((n, i) => ({ label: `${i + 1}  ${n} unknowns`, act: () => unknowns(n) })),
    ...[2, 3, 4].map((n, i) => ({ label: `${i + 4}  Polynomial, x${'²³⁴'[i]}`, act: () => polynomial(n) })),
  ], { leave: () => {} }),
  table: () => {
    const go = () => {
      const d = s.data.table ?? { f: [], g: [], from: 1, to: 5, step: 1 }
      open(prompt('f(x)', d.f, (f) => open(prompt('g(x)', d.g, (g) => open(prompt('Start', d.from, (from) => open(prompt('End', d.to, (to) => open(prompt('Step', d.step, (step) => {
        s.data.table = { f, g, from, to, step }
        save()
        attempt(() => {
          const n = Math.floor((to - from) / step + 1e-9) + 1
          if (!(n >= 1)) throw new CalcError('Range ERROR')
          if (n > 45) throw new CalcError('Too many rows (45 at most)')
          const at = (row, x) => { try { return numeric(evaluate(row, { ...env(), store: false, vars: { ...s.vars, x } })) } catch (e) { if (e.message === 'Syntax ERROR') throw e; return 'ERROR' } }
          const cells = Array.from({ length: n }, (_, i) => { const x = Number((from + i * step).toPrecision(13)); return [x, at(f, x), ...(g.length ? [at(g, x)] : [])] })
          open(grid({ heads: ['x', 'f(x)', ...(g.length ? ['g(x)'] : [])], cells, readOnly: true }))
        })
      })))))), { formula: true, optional: true })), { formula: true }))
    }
    return list('Table of values', [{ label: '1  New table', act: go }], { leave: () => {} })
  },
}
function stats(kind) {
  const d = (s.data[kind === 'one' ? 'one' : 'two'] ??= [])
  const one = kind === 'one'
  open(grid({
    title: 'Fill the table, then press =', heads: one ? ['x', 'Freq'] : ['x', 'y', 'Freq'], cells: d,
    done() {
      const rows = d.map((r) => ({ x: r[0] ?? 0, y: one ? undefined : r[1] ?? 0, freq: r[one ? 1 : 2] ?? 1 }))
      if (rows.some((r) => !(Number.isInteger(r.freq) && r.freq >= 0))) throw new CalcError('Freq must be a whole number')
      open(results(one ? 'One list of numbers' : CURVES[kind].name, statistics(rows, kind)))
    },
  }))
}
const NAMES = ['x', 'y', 'z', 't']
function unknowns(n) {
  const cells = Array.from({ length: n }, () => Array(n + 1).fill(0))
  open(grid({
    title: `${NAMES.slice(0, n).map((v, i) => `${'abcd'[i]}${v}`).join(' + ')} = ${'abcde'[n]}`, heads: [...'abcde'].slice(0, n + 1), cells, fixed: true,
    done: () => open(results('Solution', simultaneous(cells).map((v, i) => [`${NAMES[i]} =`, v]))),
  }))
}
function polynomial(n) {
  const cells = [Array(n + 1).fill(0)]
  const power = (p) => (p > 1 ? `x${'²³⁴'[p - 2]}` : p ? 'x' : '')
  open(grid({
    title: `${[...'abcde'].slice(0, n + 1).map((k, i) => k + power(n - i)).join(' + ')} = 0`, heads: [...'abcde'].slice(0, n + 1), side: [''], cells, fixed: true,
    done() {
      const found = roots(cells[0])
      const pairs = found.map((v, i) => [found.length > 1 ? `x${'₁₂₃₄'[i]} =` : 'x =', v])
      if (n === 2) {
        const [a, b, k] = cells[0]
        const side = a > 0 ? 'minimum' : 'maximum'
        pairs.push([`x at ${side} =`, -b / (2 * a) + 0], [`y at ${side} =`, k - b ** 2 / (4 * a)])
      }
      open(results('Roots', pairs))
    },
  }))
}

function define(kind) {
  const matrix = kind === 'Mat'
  open(list(`Which ${matrix ? 'matrix' : 'vector'}?`, [...'ABCD'].map((k, i) => {
    const name = kind + k
    const now = s.tables[name]
    const edit = (rows, columns) => {
      const old = now?.mat ?? (now && [now.vec])
      const cells = Array.from({ length: rows }, (_, r) => Array.from({ length: columns }, (_, q) => old?.[r]?.[q] ?? 0))
      const keep = () => { s.tables[name] = matrix ? { mat: cells } : { vec: cells[0] }; save() }
      keep()
      screens.length = 1
      open(grid({ title: `${name}: type, then =`, heads: Array.from({ length: columns }, (_, q) => String(q + 1)), side: matrix ? undefined : [''], cells, fixed: true, done: () => { keep(); back() } }))
    }
    const size = now && (matrix ? `${now.mat.length} × ${now.mat[0].length}` : `${now.vec.length} numbers`)
    return {
      label: `${i + 1}  ${name}`, detail: size ? () => el('span', '', size) : undefined,
      act: () => open(matrix
        ? list('Rows × columns', [1, 2, 3, 4].flatMap((r) => [1, 2, 3, 4].map((q) => ({ label: `${r} × ${q}`, act: () => edit(r, q) }))), { columns: 4 })
        : list('How many numbers?', [2, 3].map((q) => ({ label: `${q}`, act: () => edit(1, q) })))),
    }
  })))
}

// ---------------------------------------------------------------- lists of things to insert

const pick = (...tokens) => tokens.map((t) => ({ label: t.replace(/\($/, ''), act: () => insert(`t:${t}`) }))
const numbered = (items) => items.map((item, i) => ({ ...item, label: `${i + 1}:${item.label}` }))
function optionsScreen() {
  const kind = { matrix: 'Mat', vector: 'Vct' }[s.mode]
  const items = {
    complex: [...pick('i', '∠', 'Arg(', 'Conjg(', 'ReP(', 'ImP('), { label: '▸ r∠θ', act: () => insert('polar') }, { label: '▸ a+bi', act: () => insert('plain') }],
    base: pick('and', 'or', 'xor', 'xnor', 'Not(', 'Neg('),
    matrix: [{ label: 'Set or change', act: () => define('Mat') }, ...pick('MatA', 'MatB', 'MatC', 'MatD', 'MatAns', 'Det(', 'Trn(', 'Identity(')],
    vector: [{ label: 'Set or change', act: () => define('Vct') }, ...pick('VctA', 'VctB', 'VctC', 'VctD', 'VctAns', '·', 'Angle(', 'UnitV(')],
  }[s.mode] ?? []
  const name = kind ? (kind === 'Mat' ? 'Matrix' : 'Vector') : MODES[s.mode]
  const hyperbolic = { label: 'Hyperbolic Func', act: () => open(list('', numbered(pick('sinh(', 'cosh(', 'tanh(', 'sinh⁻¹(', 'cosh⁻¹(', 'tanh⁻¹(')), { columns: 2 })) }
  if (!items.length) return list('', numbered([hyperbolic, ...pick('GCD(', 'LCM(', 'Int(', 'Intg(', 'PreAns')]), { columns: 2 })
  return list(name, [...items, ...(s.mode === 'base' ? [] : [hyperbolic])], { columns: 3 })
}
const constantsScreen = () => list('Constants', CONSTANTS.map(([v, , name]) => ({ label: name, detail: () => el('span', '', v), act: () => insert(`t:${v}`) })))
const conversionsScreen = () => list('Convert units', CONVERSIONS.map((v) => ({ label: v.replace('▸', ' ▸ '), act: () => insert(`t:${v}`) })), { columns: 2 })
const recallScreen = () => list('Stored values', VARS.map((v) => ({ label: `${v} =`, detail: () => valueNode(s.vars[v] ?? 0, { exact: s.out === 'exact' }), act: () => insert(`t:${v}`) })), { columns: 2 })

function setupScreen() {
  const set = (change) => () => { Object.assign(s, change); screens.length = 1; save() }
  const digits = (kind, from) => () => open(list('How many digits?', Array.from({ length: 10 }, (_, i) => ({ label: String(i + from), act: set({ format: { kind, n: i + from } }) })), { columns: 5 }))
  const { kind, n } = s.format
  const mark = (on, label) => `${label}${on ? '  ◂' : ''}`
  const choose = (title, items) => ({ label: title, act: () => open(list('', numbered(items))) })
  // In the order students know: SHIFT MENU 2 1 is degrees.
  return list('', numbered([
    choose('Input/Output', [{ label: mark(s.out === 'exact', 'MathI/MathO'), act: set({ out: 'exact' }) }, { label: mark(s.out === 'decimal', 'MathI/DecimalO'), act: set({ out: 'decimal' }) }]),
    choose('Angle Unit', [['deg', 'Degree'], ['rad', 'Radian'], ['gra', 'Gradian']].map(([angle, label]) => ({ label: mark(s.angle === angle, label), act: set({ angle }) }))),
    choose('Number Format', [
      { label: mark(kind === 'fix', kind === 'fix' ? `Fix ${n}` : 'Fix'), act: digits('fix', 0) }, { label: mark(kind === 'sci', kind === 'sci' ? `Sci ${n}` : 'Sci'), act: digits('sci', 1) },
      { label: mark(kind === 'norm' && n === 1, 'Norm 1'), act: set({ format: { kind: 'norm', n: 1 } }) }, { label: mark(kind === 'norm' && n === 2, 'Norm 2'), act: set({ format: { kind: 'norm', n: 2 } }) },
    ]),
    choose('Complex', [{ label: mark(!s.polar, 'a+bi'), act: set({ polar: false }) }, { label: mark(s.polar, 'r∠θ'), act: set({ polar: true }) }]),
  ]))
}

// ---------------------------------------------------------------- the display

function show() {
  for (const [name, button] of Object.entries(layerKeys)) button.setAttribute('aria-pressed', layer === name)
  const { kind, n } = s.format
  const status = [
    layer && el('span', 'flag', { shift: 'S', alpha: 'A', sto: 'STO' }[layer]),
    s.mode === 'base' ? el('span', '', { 2: 'BIN', 8: 'OCT', 10: 'DEC', 16: 'HEX' }[s.base]) : el('span', '', { deg: 'D', rad: 'R', gra: 'G' }[s.angle]),
    s.vars.M && el('span', '', 'M'), kind !== 'norm' && el('span', '', kind === 'fix' ? `FIX ${n}` : `SCI ${n}`), el('span', '', MODES[s.mode]),
  ]
  $('.status').replaceChildren(...status.filter(Boolean))
  const view = $('.view')
  view.replaceChildren()
  top().draw(view)
  // Long answers are written smaller; long lines follow the cursor.
  const answer = view.querySelector('.answer')
  if (answer) {
    const width = answer.firstChild && Math.max(...[...answer.children].map((e) => e.scrollWidth))
    if (width > answer.clientWidth) answer.style.fontSize = `${Math.max(0.5, answer.clientWidth / width) * parseFloat(getComputedStyle(answer).fontSize)}px`
  }
  const line = view.querySelector('.line')
  const caret = line?.querySelector('.caret')
  if (caret) {
    const [a, b] = [caret.getBoundingClientRect(), line.getBoundingClientRect()]
    if (a.right > b.right - 12) line.scrollLeft += a.right - b.right + 40
    if (a.bottom > b.bottom) line.scrollTop += a.bottom - b.bottom + 6
  }
}

const TYPED = {
  '*': 't:×', '/': 't:÷', '-': 't:−', '+': 't:+', '^': 'p:pow', '(': 't:(', ')': 't:)', ',': 't:,', '.': 't:.', '!': 't:!', '%': 't:%', '=': '=', Enter: '=',
  Backspace: 'del', Delete: 'del', Escape: 'ac', ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', x: 't:x', y: 't:y', p: 't:π', e: 't:e', i: 't:i',
}
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const digit = /^\d$/.test(e.key) ? e.key : '০১২৩৪৫৬৭৮৯'.indexOf(e.key)
  const hex = s.mode === 'base' && s.base === 16 && /^[a-f]$/i.test(e.key) && `t:${e.key.toUpperCase()}`
  const act = hex || (e.key.length === 1 && digit !== -1 ? `t:${digit}` : TYPED[e.key])
  if (!act) return
  e.preventDefault()
  layer = ''
  run(act)
  show()
})

// After a touch, a real keyboard types here too.
document.body.tabIndex = -1
addEventListener('pointerdown', () => { window.focus(); document.body.focus({ preventScroll: true }) })

build()
start('calc')
show()

HtmlSlides.start(({ params, state }) => {
  s = { ...NEW(), angle: params.angle === 'rad' ? 'rad' : 'deg' }
  // Decks saved with the first calculator hold { deg, ans }.
  if (state && 'deg' in state) Object.assign(s, { angle: state.deg === false ? 'rad' : 'deg', ans: Number(state.ans) || 0 })
  else if (state) Object.assign(s, state)
  try {
    start(s.mode)
    show()
  } catch {
    s = NEW()
    start('calc')
    show()
  }
})
