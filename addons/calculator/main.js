import { create, all } from 'mathjs/number'

const math = create(all)
const evaluate = math.evaluate
// Expressions only: these could redefine the calculator from inside an expression.
const blocked = Object.fromEntries(
  ['import', 'createUnit', 'evaluate', 'parse', 'simplify', 'derivative'].map((name) => [name, () => { throw new Error('Not available') }]),
)
math.import(blocked, { override: true })

const $ = (id) => document.getElementById(id)
const entry = $('entry')
let deg = true
let ans = 0
let past = []

const KEYS = [
  ['deg', 'mode'], ['(', '('], [')', ')'], ['Ans', 'Ans'], ['⌫', 'back', 'Delete last'], ['C', 'clear', 'Clear'],
  ['sin', 'sin('], ['cos', 'cos('], ['tan', 'tan('], ['7', '7'], ['8', '8'], ['9', '9'],
  ['sin⁻¹', 'asin('], ['cos⁻¹', 'acos('], ['tan⁻¹', 'atan('], ['4', '4'], ['5', '5'], ['6', '6'],
  ['ln', 'ln('], ['log', 'log('], ['√', '√('], ['1', '1'], ['2', '2'], ['3', '3'],
  ['x²', '^2'], ['xʸ', '^'], ['π', 'π'], ['0', '0'], ['.', '.'], ['EXP', 'E'],
  ['e', 'e'], ['n!', '!'], ['÷', '÷'], ['×', '×'], ['−', '−'], ['+', '+'],
]

const BANGLA = '০১২৩৪৫৬৭৮৯'
const readable = (text) =>
  text.replace(/[০-৯]/g, (d) => BANGLA.indexOf(d)).replaceAll('×', '*').replaceAll('÷', '/').replaceAll('−', '-').replaceAll('√', 'sqrt').replaceAll('π', 'pi')

function work(text) {
  const factor = deg ? Math.PI / 180 : 1
  // 180° and the like must give 0, not 0.00000000000000012.
  const neat = (v) => (Math.abs(v) < 1e-15 ? 0 : v)
  const tan = (x) => {
    if (Math.abs(Math.cos(x * factor)) < 1e-15) throw new Error('No value')
    return neat(Math.tan(x * factor))
  }
  const value = evaluate(readable(text), {
    Ans: ans, ans,
    sin: (x) => neat(Math.sin(x * factor)), cos: (x) => neat(Math.cos(x * factor)), tan,
    asin: (x) => Math.asin(x) / factor, acos: (x) => Math.acos(x) / factor, atan: (x) => Math.atan(x) / factor,
    ln: Math.log, log: Math.log10,
  })
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('No value')
  return value
}
const show = (value) => math.format(value, { precision: 10, lowerExp: -6, upperExp: 12 }).replace('-', '−').replace(/e([+-])/, (_, s) => (s === '+' ? 'E' : 'E−')).replace('−−', '−')

function save() {
  HtmlSlides.save({ deg, ans, past: past.slice(-30), entry: entry.value })
}
function draw() {
  $('past').replaceChildren(...past.map(({ text, value }) => {
    const li = document.createElement('li')
    const button = document.createElement('button')
    const result = document.createElement('b')
    result.textContent = show(value)
    button.append(`${text} = `, result)
    button.onclick = () => insert(show(value))
    li.append(button)
    return li
  }))
  $('past').scrollTop = 1e9
  const mode = $('keys').firstChild
  mode.textContent = deg ? 'deg' : 'rad'
  mode.setAttribute('aria-label', deg ? 'Angles in degrees' : 'Angles in radians')
}
function hint() {
  let text = ''
  try {
    if (/[^\d.]/.test(entry.value)) text = `= ${show(work(entry.value))}`
  } catch { /* still typing */ }
  $('hint').textContent = text
}
function insert(text) {
  const from = entry.selectionStart ?? entry.value.length
  // An operator at the start carries on from the last answer.
  const lead = !entry.value && /^[\^!÷×−+]/.test(text) && past.length ? 'Ans' : ''
  entry.setRangeText(lead + text, from, entry.selectionEnd ?? from, 'end')
  hint()
}
function equals() {
  if (!entry.value.trim()) return
  try {
    ans = work(entry.value)
    past.push({ text: entry.value, value: ans })
    entry.value = ''
    hint()
    draw()
    save()
  } catch {
    $('hint').textContent = 'Check this calculation'
  }
}
function press(action) {
  if (action === 'mode') { deg = !deg; draw(); hint(); save() }
  else if (action === 'clear') { if (!entry.value) { past = []; draw() } entry.value = ''; hint(); save() }
  else if (action === 'back') {
    const at = entry.selectionStart ?? entry.value.length
    const word = entry.value.slice(0, at).match(/(a?(?:sin|cos|tan)\(|ln\(|log\(|√\(|Ans|[\s\S])$/)?.[0] ?? ''
    entry.setRangeText('', at - word.length, entry.selectionEnd ?? at, 'end')
    hint()
  } else insert(action)
}

for (const [label, action, name] of KEYS) {
  const button = document.createElement('button')
  button.textContent = label
  if (name) button.setAttribute('aria-label', name)
  if (/^[\d.]$/.test(label)) button.className = 'digit'
  button.onpointerdown = (e) => e.preventDefault()
  button.onclick = () => press(action)
  $('keys').append(button)
}
const equal = document.createElement('button')
equal.textContent = '='
equal.className = 'equals'
equal.style.gridColumn = '1 / -1'
equal.onpointerdown = (e) => e.preventDefault()
equal.onclick = equals
$('keys').append(equal)

entry.addEventListener('input', hint)
entry.addEventListener('keydown', (e) => {
  const swap = { '*': '×', '/': '÷', '-': '−' }[e.key]
  if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); equals() }
  else if (e.key === 'Escape') press('clear')
  else if (swap && !e.ctrlKey && !e.metaKey) { e.preventDefault(); insert(swap) }
})
draw()

HtmlSlides.start(({ params, state }) => {
  deg = state ? state.deg !== false : params.angle !== 'rad'
  ans = state?.ans ?? 0
  past = state?.past ?? []
  entry.value = state?.entry ?? ''
  draw()
  hint()
})

HtmlSlides.snapshot(() => {
  const c = document.createElement('canvas')
  c.width = innerWidth * 2
  c.height = innerHeight * 2
  const g = c.getContext('2d')
  g.scale(2, 2)
  g.fillStyle = '#17231f'
  g.fillRect(0, 0, innerWidth, innerHeight)
  const text = (el, words, align) => {
    const box = el.getBoundingClientRect()
    if (box.top < $('past').getBoundingClientRect().top - 1) return
    const style = getComputedStyle(el)
    g.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    g.fillStyle = style.color
    g.textAlign = align
    g.textBaseline = 'middle'
    g.fillText(words, align === 'center' ? box.x + box.width / 2 : box.right - 8, box.y + box.height / 2, box.width - 8)
  }
  const plate = (el) => {
    const box = el.getBoundingClientRect()
    g.fillStyle = getComputedStyle(el).backgroundColor
    g.beginPath()
    g.roundRect(box.x, box.y, box.width, box.height, 10)
    g.fill()
  }
  document.querySelectorAll('#past button').forEach((b) => text(b, b.textContent, 'right'))
  plate(entry)
  text(entry, entry.value, 'right')
  text($('hint'), $('hint').textContent, 'right')
  document.querySelectorAll('#keys button').forEach((b) => { plate(b); text(b, b.textContent, 'center') })
  return c.toDataURL('image/png')
})
