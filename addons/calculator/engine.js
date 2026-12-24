// Reads what was typed and works it out.
//
// An expression is a row: an array of nodes. A plain node is { t: 'c', v } for one
// key press, such as a digit or "sin(". A template is { t, a: [row, ...] }:
//   frac [top, bottom]   mixed [whole, top, bottom]   pow [exponent]   sqrt [x]   root [n, x]
//   logb [base, x]   abs [x]   int [f, from, to]   diff [f, at]   sum [f, from, to]
//
// A value is a number, { re, im }, { mat: rows }, { vec: list } or { pair: [[name, number], ...] }.

export class CalcError extends Error {}
const mathError = () => { throw new CalcError('Math ERROR') }
const syntaxError = () => { throw new CalcError('Syntax ERROR') }
const sizeError = () => { throw new CalcError('Dimension ERROR') }

export const c = (v) => ({ t: 'c', v })
export const VARS = ['A', 'B', 'C', 'D', 'E', 'F', 'M', 'x', 'y']
export const isC = (v) => typeof v === 'object' && 'im' in v

// CODATA 2022
export const CONSTANTS = [
  ['h', 6.62607015e-34, 'Planck constant'], ['ħ', 1.054571817e-34, 'Reduced Planck constant'], ['c₀', 299792458, 'Speed of light'],
  ['ε₀', 8.8541878188e-12, 'Electric constant'], ['μ₀', 1.25663706127e-6, 'Magnetic constant'], ['G', 6.6743e-11, 'Gravitational constant'],
  ['g', 9.80665, 'Standard gravity'], ['e⁻', 1.602176634e-19, 'Elementary charge'], ['mₑ', 9.1093837139e-31, 'Electron mass'],
  ['mₚ', 1.67262192595e-27, 'Proton mass'], ['mₙ', 1.67492750056e-27, 'Neutron mass'], ['u', 1.66053906892e-27, 'Atomic mass unit'],
  ['Nₐ', 6.02214076e23, 'Avogadro constant'], ['k', 1.380649e-23, 'Boltzmann constant'], ['R', 8.314462618, 'Molar gas constant'],
  ['F₀', 96485.33212, 'Faraday constant'], ['σ', 5.670374419e-8, 'Stefan–Boltzmann constant'], ['R∞', 10973731.568157, 'Rydberg constant'],
  ['a₀', 5.29177210544e-11, 'Bohr radius'], ['α', 7.2973525643e-3, 'Fine-structure constant'], ['b', 2.897771955e-3, 'Wien displacement constant'],
  ['atm', 101325, 'Standard atmosphere'], ['T₀', 273.15, '0 °C in kelvin'],
]
const CONSTANT = Object.fromEntries(CONSTANTS)

const UNITS = [
  ['in', 'cm', 2.54], ['ft', 'm', 0.3048], ['yd', 'm', 0.9144], ['mile', 'km', 1.609344], ['n mile', 'm', 1852], ['acre', 'm²', 4046.8564224],
  ['gal(US)', 'L', 3.785411784], ['gal(UK)', 'L', 4.54609], ['oz', 'g', 28.349523125], ['lb', 'kg', 0.45359237], ['km/h', 'm/s', 1 / 3.6],
  ['atm', 'Pa', 101325], ['mmHg', 'Pa', 133.322387415], ['kgf/cm²', 'Pa', 98066.5], ['lbf/in²', 'kPa', 6.894757293168], ['kgf', 'N', 9.80665],
  ['lbf', 'N', 4.4482216152605], ['hp', 'kW', 0.745699871582], ['kgf·m', 'J', 9.80665], ['cal', 'J', 4.184], ['eV', 'J', 1.602176634e-19],
]
export const CONVERSIONS = [...UNITS.flatMap(([a, b]) => [`${a}▸${b}`, `${b}▸${a}`]), '°F▸°C', '°C▸°F']
const CONVERT = Object.fromEntries(UNITS.flatMap(([a, b, k]) => [[`${a}▸${b}`, (x) => x * k], [`${b}▸${a}`, (x) => x / k]]))
CONVERT['°F▸°C'] = (x) => (x - 32) / 1.8
CONVERT['°C▸°F'] = (x) => x * 1.8 + 32

// ---------------------------------------------------------------- arithmetic

const real = (v) => (typeof v === 'number' ? v : isC(v) && v.im === 0 ? v.re : mathError())
const pairOf = (v) => (typeof v === 'number' ? v : isC(v) ? v : mathError())
const cx = (v) => (typeof v === 'number' ? { re: v, im: 0 } : v)
const scalar = (v) => typeof v === 'number' || isC(v)
/** A finished number: whole parts that should be zero are zero, and nothing is out of range. */
const fit = (n) => {
  if (Number.isNaN(n) || Math.abs(n) >= 1e100) mathError()
  return Math.abs(n) < 1e-99 ? 0 : n
}
const tidy = (z) => {
  const size = Math.hypot(z.re, z.im)
  const [re, im] = [z.re, z.im].map((p) => (Math.abs(p) < size * 1e-14 ? 0 : fit(p)))
  return im === 0 ? re : { re, im }
}
/** 0.1 + 0.2 − 0.3 is 0, not 0.00000000000000006. */
const sum2 = (a, b) => {
  const r = a + b
  return fit(Math.abs(r) < 2e-15 * Math.max(Math.abs(a), Math.abs(b)) ? 0 : r)
}
const same = (a, b) => (a.length === b.length && a[0]?.length === b[0]?.length) || sizeError()

export function add(a, b) {
  if (a.mat && b.mat) return same(a.mat, b.mat) && { mat: a.mat.map((r, i) => r.map((v, j) => sum2(v, b.mat[i][j]))) }
  if (a.vec && b.vec) return same(a.vec, b.vec) && { vec: a.vec.map((v, i) => sum2(v, b.vec[i])) }
  if (typeof a === 'number' && typeof b === 'number') return sum2(a, b)
  if (!scalar(a) || !scalar(b)) mathError()
  const [p, q] = [cx(a), cx(b)]
  return tidy({ re: sum2(p.re, q.re), im: sum2(p.im, q.im) })
}
export const neg = (a) => mul(-1, a)
export function mul(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return fit(a * b) + 0
  if (a.mat && b.mat) {
    if (a.mat[0].length !== b.mat.length) sizeError()
    return { mat: a.mat.map((r) => b.mat[0].map((_, j) => r.reduce((s, v, k) => sum2(s, v * b.mat[k][j]), 0))) }
  }
  if (a.vec && b.vec) {
    same(a.vec, b.vec)
    const [x, y, z = 0] = a.vec
    const [u, v, w = 0] = b.vec
    return { vec: [sum2(y * w, -z * v), sum2(z * u, -x * w), sum2(x * v, -y * u)] }
  }
  if (typeof b === 'number' && !scalar(a)) return mul(b, a)
  if (typeof a === 'number' && b.mat) return { mat: b.mat.map((r) => r.map((v) => a * v)) }
  if (typeof a === 'number' && b.vec) return { vec: b.vec.map((v) => a * v) }
  if (!scalar(a) || !scalar(b)) mathError()
  const [p, q] = [cx(a), cx(b)]
  return tidy({ re: sum2(p.re * q.re, -p.im * q.im), im: sum2(p.re * q.im, p.im * q.re) })
}
export function div(a, b) {
  if (typeof b === 'number') {
    if (b === 0) mathError()
    if (typeof a === 'number') return fit(a / b) + 0
    if (isC(a)) return tidy({ re: a.re / b, im: a.im / b })
    return a.mat ? { mat: a.mat.map((r) => r.map((v) => v / b)) } : { vec: a.vec.map((v) => v / b) }
  }
  if (!isC(b) || !scalar(a)) mathError()
  const d = b.re ** 2 + b.im ** 2
  const p = cx(a)
  return tidy({ re: (p.re * b.re + p.im * b.im) / d, im: (p.im * b.re - p.re * b.im) / d })
}

/** x to the power 1/n for a whole n, exact where the answer is whole. */
function wholeRoot(x, n) {
  if (x < 0 && n % 2 === 0) mathError()
  const r = n === 2 ? Math.sqrt(x) : n === 3 ? Math.cbrt(x) : Math.sign(x) * Math.abs(x) ** (1 / n)
  return Math.round(r) ** n === x ? Math.round(r) : r
}
export function pow(a, b, complex) {
  if (a.mat) {
    const n = real(b)
    if (n === -1) return inverse(a)
    if (n === 2) return mul(a, a)
    if (n === 3) return mul(a, mul(a, a))
    mathError()
  }
  if (typeof a === 'number' && typeof b === 'number') {
    if (a === 0 && b <= 0) mathError()
    if (a >= 0 || Number.isInteger(b)) {
      const f = !Number.isInteger(b) && fraction(b, 1000)
      return fit(f && f[0] === 1 ? wholeRoot(a, f[1]) : a ** b)
    }
    const f = fraction(b, 1000)
    if (f && f[1] % 2) return fit(wholeRoot(a, f[1]) ** f[0])
    if (!complex) mathError()
  }
  if (!scalar(a) || !scalar(b)) mathError()
  const z = cx(a)
  if (typeof b === 'number' && Number.isInteger(b) && Math.abs(b) <= 100) {
    let out = 1
    for (let i = 0; i < Math.abs(b); i++) out = mul(out, z)
    return b < 0 ? div(1, out) : out
  }
  const [r, t] = [Math.hypot(z.re, z.im), Math.atan2(z.im, z.re)]
  if (r === 0) return 0
  const w = cx(b)
  const size = Math.exp(w.re * Math.log(r) - w.im * t)
  const turn = w.im * Math.log(r) + w.re * t
  return tidy({ re: size * Math.cos(turn), im: size * Math.sin(turn) })
}

export function det({ mat }) {
  if (mat.length !== mat[0].length) sizeError()
  const m = mat.map((r) => [...r])
  let d = 1
  for (let i = 0; i < m.length; i++) {
    const p = pivot(m, i)
    if (Math.abs(m[p][i]) < 1e-13) return 0
    if (p !== i) { [m[p], m[i]] = [m[i], m[p]]; d = -d }
    d *= m[i][i]
    for (let j = i + 1; j < m.length; j++) reduce(m, j, i)
  }
  return neat(d)
}
const pivot = (m, i) => m.reduce((best, r, j) => (j > i && Math.abs(r[i]) > Math.abs(m[best][i]) ? j : best), i)
const reduce = (m, j, i) => {
  const k = m[j][i] / m[i][i]
  for (let q = i; q < m[j].length; q++) m[j][q] = q === i ? 0 : sum2(m[j][q], -k * m[i][q])
}
/** Removes the last digits that elimination spoils, so that 2 is not 1.9999999999999998. */
export const neat = (v, digits = 14) => Number(v.toPrecision(digits)) + 0

function inverse(a) {
  const n = a.mat.length
  if (det(a) === 0) mathError()
  const m = a.mat.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))])
  eliminate(m, n)
  return { mat: m.map((r) => r.slice(n).map((v) => neat(v))) }
}
function eliminate(m, n) {
  for (let i = 0; i < n; i++) {
    const p = pivot(m, i)
    ;[m[p], m[i]] = [m[i], m[p]]
    if (Math.abs(m[i][i]) < 1e-12) return false
    const k = m[i][i]
    m[i] = m[i].map((v) => v / k)
    for (let j = 0; j < n; j++) if (j !== i) reduce(m, j, i)
  }
  return true
}

const EXACT_SIN = { 0: 0, 30: 0.5, 90: 1, 150: 0.5, 180: 0, 210: -0.5, 270: -1, 330: -0.5 }
const PER_TURN = { deg: 360, rad: 2 * Math.PI, gra: 400 }
/** Sine of x plus `ahead` degrees. Exact at the angles where the answer is 0, ½ or 1. */
const sinOf = (x, unit, ahead = 0) => {
  const degrees = (x / PER_TURN[unit]) * 360
  const turn = ((((degrees + ahead) % 360) + 360) % 360)
  const near = Math.round(turn)
  if (x !== 0 && Math.abs(degrees) < 1e-9 && !ahead) return Math.sin((degrees / 180) * Math.PI)
  if (Math.abs(turn - near) < 1e-12 * Math.max(1, Math.abs(degrees)) && near % 360 in EXACT_SIN) return EXACT_SIN[near % 360]
  const r = unit === 'rad' ? x : ((degrees % 360) / 180) * Math.PI
  return ahead ? Math.cos(r) : Math.sin(r)
}
const cosOf = (x, unit) => sinOf(x, unit, 90)
const tanOf = (x, unit) => {
  const under = cosOf(x, unit)
  return under === 0 ? mathError() : sinOf(x, unit) / under
}
const fromRad = (r, unit) => (r / (2 * Math.PI)) * PER_TURN[unit]

const whole = (v) => (Number.isInteger(real(v)) ? real(v) : mathError())
function factorial(v) {
  const n = whole(v)
  if (n < 0 || n > 69) mathError()
  let out = 1
  for (let i = 2; i <= n; i++) out *= i
  return out
}
function choose(a, b, order) {
  const [n, r] = [whole(a), whole(b)]
  if (r < 0 || r > n || n >= 1e10) mathError()
  let out = 1
  const steps = order ? r : Math.min(r, n - r)
  for (let i = 1; i <= steps; i++) {
    out = order ? out * (n - i + 1) : Math.round((out * (n - i + 1)) / i)
    fit(out)
  }
  return out
}
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a))

export function complexParts(v, unit) {
  const z = cx(v)
  return { r: Math.hypot(z.re, z.im), angle: fromRad(Math.atan2(z.im, z.re), unit) }
}

const one = (f) => (args) => (args.length === 1 ? f(real(args[0])) : syntaxError())
const ranged = (f, ok) => one((x) => (ok(x) ? f(x) : mathError()))
const FUNCTIONS = {
  'sin(': (a, env) => one((x) => sinOf(x, env.angle))(a), 'cos(': (a, env) => one((x) => cosOf(x, env.angle))(a), 'tan(': (a, env) => one((x) => tanOf(x, env.angle))(a),
  'sin⁻¹(': (a, env) => ranged((x) => fromRad(Math.asin(x), env.angle), (x) => Math.abs(x) <= 1)(a),
  'cos⁻¹(': (a, env) => ranged((x) => fromRad(Math.acos(x), env.angle), (x) => Math.abs(x) <= 1)(a),
  'tan⁻¹(': (a, env) => one((x) => fromRad(Math.atan(x), env.angle))(a),
  'sinh(': one(Math.sinh), 'cosh(': one(Math.cosh), 'tanh(': one(Math.tanh), 'sinh⁻¹(': one(Math.asinh),
  'cosh⁻¹(': ranged(Math.acosh, (x) => x >= 1), 'tanh⁻¹(': ranged(Math.atanh, (x) => Math.abs(x) < 1),
  'ln(': ranged(Math.log, (x) => x > 0),
  'log(': (a) => (a.length === 2 ? logBase(real(a[0]), real(a[1])) : ranged(Math.log10, (x) => x > 0)(a)),
  'Rnd(': (a, env) => one((x) => env.round(x))(a),
  'Int(': one(Math.trunc), 'Intg(': one(Math.floor),
  'RanInt(': ([a, b]) => { const [p, q] = [whole(a), whole(b ?? syntaxError())]; return p > q ? mathError() : p + Math.floor(Math.random() * (q - p + 1)) },
  'GCD(': ([a, b]) => gcd(whole(a), whole(b ?? syntaxError())),
  'LCM(': ([a, b]) => { const [p, q] = [whole(a), whole(b ?? syntaxError())]; return p && q ? Math.abs(p * q) / gcd(p, q) : 0 },
  'Pol(': ([a, b], env) => {
    const [x, y] = [real(a), real(b ?? syntaxError())]
    const [r, t] = [Math.hypot(x, y), fromRad(Math.atan2(y, x), env.angle)]
    if (env.store) Object.assign(env.vars, { x: r, y: t })
    return { pair: [['r', r], ['θ', t]] }
  },
  'Rec(': ([a, b], env) => {
    const [r, t] = [real(a), real(b ?? syntaxError())]
    const [x, y] = [r * cosOf(t, env.angle), r * sinOf(t, env.angle)]
    if (env.store) Object.assign(env.vars, { x, y })
    return { pair: [['x', x], ['y', y]] }
  },
  'Arg(': ([a], env) => complexParts(pairOf(a), env.angle).angle,
  'Conjg(': ([a]) => tidy({ re: cx(pairOf(a)).re, im: -cx(a).im }),
  'ReP(': ([a]) => cx(pairOf(a)).re, 'ImP(': ([a]) => cx(pairOf(a)).im,
  'Det(': ([a]) => (a.mat ? det(a) : mathError()),
  'Trn(': ([a]) => (a.mat ? { mat: a.mat[0].map((_, j) => a.mat.map((r) => r[j])) } : mathError()),
  'Identity(': ([a]) => { const n = whole(a); return n > 0 && n < 5 ? { mat: Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))) } : mathError() },
  'UnitV(': ([a]) => (a.vec && norm(a) ? div(a, norm(a)) : mathError()),
  'Angle(': ([a, b], env) => {
    if (!a.vec || !b?.vec || !norm(a) || !norm(b)) mathError()
    const cos = dot(a, b) / (norm(a) * norm(b))
    return fromRad(Math.acos(Math.max(-1, Math.min(1, cos))), env.angle)
  },
}
export const isFunction = (v) => v in FUNCTIONS
const norm = ({ vec }) => { const s = vec.reduce((n, v) => n + v * v, 0); return wholeRoot(s, 2) }
const dot = (a, b) => (a.vec && b.vec && same(a.vec, b.vec) ? a.vec.reduce((s, v, i) => sum2(s, v * b.vec[i]), 0) : mathError())
function logBase(b, x) {
  if (b <= 0 || b === 1 || x <= 0) mathError()
  const v = Math.log(x) / Math.log(b)
  return Math.abs(b ** Math.round(v) / x - 1) < 1e-13 ? Math.round(v) : v
}

// ---------------------------------------------------------------- reading a row

const filled = (row) => (row.length ? row : syntaxError())

/** Work out a row. `env` holds the angle unit, variables and last answers. */
export function evaluate(row, env) {
  const r = new Reader(filled(row), env)
  const value = r.sum()
  if (r.i < r.row.length) syntaxError()
  return finish(value)
}
const finish = (v) => (typeof v === 'number' ? fit(v) : v)

class Reader {
  constructor(row, env) { Object.assign(this, { row, env, i: 0 }) }
  /** The key at the current place, or a template's type in brackets. */
  get here() { const n = this.row[this.i]; return n && (n.t === 'c' ? n.v : `<${n.t}>`) }
  take(...wanted) {
    if (!wanted.includes(this.here)) return undefined
    return this.row[this.i++].v
  }
  sum() {
    let left = this.product()
    for (let op; (op = this.take('+', '−'));) {
      const right = this.product()
      left = add(left, op === '+' ? right : neg(right))
    }
    return left
  }
  product() {
    let left = this.choice()
    for (let op; (op = this.take('×', '÷', '·'));) {
      const right = this.choice()
      left = op === '×' ? mul(left, right) : op === '÷' ? div(left, right) : dot(left, right)
    }
    return left
  }
  choice() {
    let left = this.joined()
    for (let op; (op = this.take('P', 'C#', '∠'));) {
      const right = this.joined()
      if (op === '∠') {
        if (!this.env.complex) mathError()
        const [r, t] = [real(left), real(right)]
        left = tidy({ re: r * cosOf(t, this.env.angle), im: r * sinOf(t, this.env.angle) })
      } else left = choose(left, right, op === 'P')
    }
    return left
  }
  /** Things written side by side are multiplied, before × and ÷: 1÷2π is 1÷(2π). */
  joined() {
    let left = this.signed()
    while (this.i < this.row.length && !['+', '−', '×', '÷', '·', 'P', 'C#', '∠', ')', ',', '='].includes(this.here)) left = mul(left, this.after())
    return left
  }
  signed() {
    if (this.take('−', '(−)')) return neg(this.signed())
    if (this.take('+')) return this.signed()
    return this.after()
  }
  after() {
    let v = this.single()
    for (;;) {
      const at = this.here
      if (at === '<pow>') v = pow(v, evaluate(this.row[this.i++].a[0], this.env), this.env.complex)
      else if (this.take('!')) v = factorial(v)
      else if (this.take('%')) v = div(v, 100)
      else if (at === 'EE') { this.i++; v = mul(v, 10 ** this.exponent()) }
      else if (at in CONVERT) { this.i++; v = fit(CONVERT[at](real(v))) }
      else if (at === '°') v = this.degrees(v)
      else return v
    }
  }
  exponent() {
    const minus = this.take('−', '(−)')
    let digits = ''
    while (/^\d$/.test(this.here ?? '')) digits += this.row[this.i++].v
    if (!digits || digits.length > 2) syntaxError()
    return Number(digits) * (minus ? -1 : 1)
  }
  /** 30°15°20° is 30 degrees, 15 minutes and 20 seconds. */
  degrees(first) {
    this.i++
    let v = real(first)
    for (const part of [60, 3600]) {
      if (!/^[\d.]$/.test(this.here ?? '')) break
      const n = this.number()
      if (!this.take('°')) syntaxError()
      v += (n / part) * (v < 0 ? -1 : 1)
    }
    return v
  }
  number() {
    let digits = ''
    while (/^[\d.]$/.test(this.here ?? '')) digits += this.row[this.i++].v
    if (!/^(\d+\.?\d*|\.\d+)$/.test(digits)) syntaxError()
    return Number(digits)
  }
  single() {
    const { env } = this
    const at = this.here
    if (at === undefined) syntaxError()
    if (/^[\d.]$/.test(at)) return this.number()
    const node = this.row[this.i++]
    if (node.t !== 'c') return template(node, env)
    if (at === '(' || at in FUNCTIONS) {
      const args = [this.sum()]
      while (at !== '(' && this.take(',')) args.push(this.sum())
      // The last brackets may be left open, as on a real one.
      if (!this.take(')') && this.i < this.row.length) syntaxError()
      return at === '(' ? args[0] : FUNCTIONS[at](args, env)
    }
    if (VARS.includes(at)) return env.vars[at] ?? 0
    if (at in CONSTANT) return CONSTANT[at]
    if (/^(Mat|Vct)[A-D]$/.test(at)) return env.tables[at] ?? sizeError()
    switch (at) {
      case 'π': return Math.PI
      case 'e': return Math.E
      case 'i': return env.complex ? { re: 0, im: 1 } : syntaxError()
      case 'Ans': case 'MatAns': case 'VctAns': return env.ans
      case 'PreAns': return env.preAns
      case 'Ran#': return Math.floor(Math.random() * 1000) / 1000
    }
    return syntaxError()
  }
}

function template({ t, a }, env) {
  const get = (i) => evaluate(a[i], env)
  const inner = (x) => evaluate(a[0], { ...env, store: false, vars: { ...env.vars, x } })
  switch (t) {
    case 'frac': return div(get(0), get(1))
    case 'mixed': { const w = real(get(0)); return w + (w < 0 ? -1 : 1) * div(real(get(1)), real(get(2))) }
    case 'sqrt': { const v = get(0); return typeof v === 'number' && v >= 0 ? wholeRoot(v, 2) : env.complex ? pow(v, 0.5, true) : mathError() }
    case 'root': { const n = real(get(0)); return Number.isInteger(n) && n > 0 && typeof get(1) === 'number' ? wholeRoot(get(1), n) : pow(get(1), div(1, n), env.complex) }
    case 'logb': return logBase(real(get(0)), real(get(1)))
    case 'abs': { const v = get(0); return v.vec ? norm(v) : v.mat ? { mat: v.mat.map((r) => r.map(Math.abs)) } : complexParts(v, 'rad').r }
    case 'int': return integrate((x) => real(inner(x)), real(get(1)), real(get(2)))
    case 'diff': return derivative((x) => real(inner(x)), real(get(1)))
    case 'sum': {
      const [from, to] = [whole(get(1)), whole(get(2))]
      if (from > to || to - from > 1e5) mathError()
      let s = 0
      for (let x = from; x <= to; x++) s = sum2(s, real(inner(x)))
      return s
    }
  }
  return syntaxError()
}

// ---------------------------------------------------------------- numerical methods

const GK = [
  [0.991455371120812639206854697526329, 0.022935322010529224963732008058970, 0],
  [0.949107912342758524526189684047851, 0.063092092629978553290700663189204, 0.129484966168869693270611432679082],
  [0.864864423359769072789712788640926, 0.104790010322250183839876322541518, 0],
  [0.741531185599394439863864773280788, 0.140653259715525918745189590510238, 0.279705391489276667901467771423780],
  [0.586087235467691130294144408693013, 0.169004726639267902826583426598550, 0],
  [0.405845151377397166906606412076961, 0.190350578064785409913256402421014, 0.381830050505118944950369775488975],
  [0.207784955007898467600689403773245, 0.204432940075298892414161999234649, 0],
  [0, 0.209482141084727828012999174891714, 0.417959183673469387755102040816327],
]
/** Gauss–Kronrod, halving where it is not yet good enough. The ends are never touched. */
export function integrate(f, a, b) {
  let left = 4000
  const part = (a, b) => {
    const [mid, half] = [(a + b) / 2, (b - a) / 2]
    let [k, g] = [0, 0]
    for (const [x, wk, wg] of GK) {
      const y = x ? f(mid + half * x) + f(mid - half * x) : f(mid)
      k += wk * y
      g += wg * y
    }
    return [k * half, Math.abs(k - g) * Math.abs(half)]
  }
  let size = 0
  for (const [x, w] of GK) size += w * (Math.abs(f((a + b) / 2 + ((b - a) / 2) * x)) + Math.abs(f((a + b) / 2 - ((b - a) / 2) * x)))
  const total = (size * Math.abs(b - a)) / 2 || 1
  const go = (a, b, [k, error], depth) => {
    if (error < 1e-12 * total || depth > 100) return k
    if (--left < 0) throw new CalcError('Time Out')
    const mid = (a + b) / 2
    return go(a, mid, part(a, mid), depth + 1) + go(mid, b, part(mid, b), depth + 1)
  }
  const v = go(a, b, part(a, b), 0)
  return Math.abs(v) < 1e-13 * total ? 0 : v
}
/** Central differences, improved by Richardson's method. */
export function derivative(f, x) {
  let h = Math.max(Math.abs(x), 1) * 0.02
  const rows = []
  let [best, error] = [0, Infinity]
  for (let i = 0; i < 8; i++, h /= 2) {
    rows.push([(f(x + h) - f(x - h)) / (2 * h)])
    for (let j = 1; j <= i; j++) {
      rows[i][j] = rows[i][j - 1] + (rows[i][j - 1] - rows[i - 1][j - 1]) / (4 ** j - 1)
      const e = Math.abs(rows[i][j] - rows[i][j - 1])
      if (e < error) [best, error] = [rows[i][j], e]
    }
  }
  const size = (Math.abs(f(x + h)) + Math.abs(f(x - h))) / Math.max(Math.abs(x), 1)
  if (!(error <= 1e-4 * Math.max(size, Math.abs(best)))) mathError()
  return Math.abs(best) < 1e-10 * size ? 0 : neat(best, 11)
}
/** A root of f near x: Newton's steps, then a search for a change of sign. */
export function solve(f, x) {
  const at = (v) => { try { return f(v) } catch { return NaN } }
  const good = (v) => {
    for (const d of [8, 10, 12]) { const r = neat(v, d); if (at(r) === 0) return r }
    return Math.abs(v) < 1e-12 ? 0 : v
  }
  const scale = Math.max(1, Math.abs(at(x)) || 0)
  let v = x
  for (let i = 0; i < 60; i++) {
    const y = at(v)
    if (y === 0) return good(v)
    const h = Math.max(1e-6, Math.abs(v) * 1e-6)
    const slope = (at(v + h) - at(v - h)) / (2 * h)
    const next = v - y / slope
    if (!Number.isFinite(next)) break
    if (Math.abs(next - v) <= 1e-14 * Math.max(Math.abs(next), 1e-3) && Math.abs(at(next)) < 1e-7 * scale) return good(next)
    v = next
  }
  if (Math.abs(at(v)) < 1e-11 * scale) return good(v)
  for (let step = 0.01; step < 1e6; step *= 1.3) {
    for (const [p, q] of [[x + step / 1.3, x + step], [x - step, x - step / 1.3]]) {
      let [a, b, ya] = [p, q, at(p)]
      if (!(ya * at(b) <= 0)) continue
      for (let i = 0; i < 200 && b - a > 1e-15 * Math.abs(a); i++) {
        const mid = (a + b) / 2
        const y = at(mid)
        if (ya * y <= 0) b = mid
        else [a, ya] = [mid, y]
      }
      if (Math.abs(at((a + b) / 2)) < 1e-6 * scale) return good((a + b) / 2)
    }
  }
  throw new CalcError("Can't Solve")
}

/** Solve n equations, each given as n coefficients and a right-hand side. */
export function simultaneous(rows) {
  const n = rows.length
  const m = rows.map((r) => [...r])
  // Reduced row by row, so that "none" and "endless" can be told apart.
  let line = 0
  for (let col = 0; col < n && line < n; col++) {
    const p = m.reduce((best, r, j) => (j > line && Math.abs(r[col]) > Math.abs(m[best][col]) ? j : best), line)
    if (Math.abs(m[p][col]) < 1e-12) continue
    ;[m[p], m[line]] = [m[line], m[p]]
    const k = m[line][col]
    m[line] = m[line].map((v) => v / k)
    for (let j = 0; j < n; j++) {
      if (j === line) continue
      const q = m[j][col]
      m[j] = m[j].map((v, i) => (i === col ? 0 : sum2(v, -q * m[line][i])))
    }
    line++
  }
  if (line < n) throw new CalcError(m.slice(line).some((r) => Math.abs(r[n]) > 1e-10) ? 'No Solution' : 'Infinite Solutions')
  return m.map((r) => neat(r[n]))
}

const value = (k, x) => k.reduce((s, v) => s * x + v, 0)
/** All roots of a polynomial, highest power first. */
export function roots(k) {
  if (!k[0]) mathError()
  const n = k.length - 1
  if (n === 1) return [div(-k[1], k[0])]
  if (n === 2) {
    const [a, b, d] = [k[0], k[1], sum2(k[1] ** 2, -4 * k[0] * k[2])]
    const r = wholeRoot(Math.abs(d), 2)
    if (d < 0) return [1, -1].map((s) => tidy({ re: -b / (2 * a), im: (s * r) / (2 * a) }))
    const [p, q] = [(-b + r) / (2 * a) + 0, (-b - r) / (2 * a) + 0]
    return d === 0 ? [p] : p > q ? [p, q] : [q, p]
  }
  const near = durandKerner(k)
  // A fraction that is truly a root is divided out, which keeps repeated roots exact.
  for (const z of near) {
    const f = Math.abs(z.im) < 1e-3 && fraction(z.re, 200, 1e-3 / Math.max(1, Math.abs(z.re)))
    for (const x of f ? [f[0] / f[1], ...closeFractions(z.re)] : closeFractions(z.re)) {
      if (Math.abs(value(k, x)) > 1e-12 * value(k.map(Math.abs), Math.abs(x) || 1)) continue
      const rest = []
      k.slice(0, -1).forEach((v, i) => rest.push(v + (i ? rest[i - 1] * x : 0)))
      return [x, ...roots(rest.map((v) => neat(v)))].filter((v, i, all) => all.findIndex((o) => close(o, v)) === i).sort(order)
    }
  }
  return near.map((z) => (Math.abs(z.im) < 1e-9 * Math.max(1, Math.abs(z.re)) ? newton(k, z.re) : z))
    .filter((v, i, all) => all.findIndex((o) => close(o, v)) === i).sort(order)
}
const closeFractions = (x) => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12].map((q) => Math.round(x * q) / q).filter((v) => Math.abs(v - x) < 1e-3 * Math.max(1, Math.abs(x)))
const close = (a, b) => Math.hypot(cx(a).re - cx(b).re, cx(a).im - cx(b).im) < 1e-9 * Math.max(1, Math.abs(cx(a).re))
const order = (a, b) => (typeof a !== typeof b ? (typeof a === 'number' ? -1 : 1) : cx(b).re - cx(a).re || cx(b).im - cx(a).im)
function newton(k, x) {
  const d = k.slice(0, -1).map((v, i) => v * (k.length - 1 - i))
  for (let i = 0; i < 4; i++) { const s = value(d, x); if (s) x -= value(k, x) / s }
  return x
}
function durandKerner(k) {
  const n = k.length - 1
  const m = k.map((v) => v / k[0])
  const size = 1 + Math.max(...m.slice(1).map(Math.abs))
  const sub = (a, b) => ({ re: a.re - b.re, im: a.im - b.im })
  const times = (a, b) => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re })
  let z = Array.from({ length: n }, (_, i) => ({ re: Math.min(size, 3) * Math.cos((2 * Math.PI * i) / n + 0.4), im: Math.min(size, 3) * Math.sin((2 * Math.PI * i) / n + 0.4) }))
  for (let round = 0; round < 800; round++) {
    z = z.map((p, i) => {
      const top = m.reduce((s, v) => { const t = times(s, p); return { re: t.re + v, im: t.im } }, { re: 0, im: 0 })
      const under = z.reduce((s, q, j) => (j === i ? s : times(s, sub(p, q))), { re: 1, im: 0 })
      const d = under.re ** 2 + under.im ** 2 || 1e-300
      return sub(p, { re: (top.re * under.re + top.im * under.im) / d, im: (top.im * under.re - top.re * under.im) / d })
    })
  }
  return z
}

/** Results for one list of numbers, or for pairs and a kind of curve. */
export function statistics(data, kind) {
  const w = data.map((d) => d.freq ?? 1)
  const n = w.reduce((a, b) => a + b, 0)
  if (!n) mathError()
  const total = (f) => data.reduce((s, d, i) => s + w[i] * f(d), 0)
  const about = (name, get) => {
    const [s, q] = [total(get), total((d) => get(d) ** 2)]
    const mean = s / n
    const spread = total((d) => (get(d) - mean) ** 2)
    return [[`${name}̄`, mean], [`Σ${name}`, s], [`Σ${name}²`, q], [`σ²${name}`, spread / n], [`σ${name}`, Math.sqrt(spread / n)],
      ...(n > 1 ? [[`s²${name}`, spread / (n - 1)], [`s${name}`, Math.sqrt(spread / (n - 1))]] : [])]
  }
  const range = (name, get) => { const all = data.filter((_, i) => w[i]).map(get); return [[`min(${name})`, Math.min(...all)], [`max(${name})`, Math.max(...all)]] }
  if (kind === 'one') {
    const sorted = data.flatMap((d, i) => Array(Math.min(1e4, w[i])).fill(d.x)).sort((a, b) => a - b)
    const middle = (l) => (l.length % 2 ? l[(l.length - 1) / 2] : (l[l.length / 2 - 1] + l[l.length / 2]) / 2)
    const half = Math.floor(sorted.length / 2)
    const [low, ...rest] = range('x', (d) => d.x)
    return [...about('x', (d) => d.x), ['n', n], low, ...(half ? [['Q₁', middle(sorted.slice(0, half))]] : []), ['Med', middle(sorted)], ...(half ? [['Q₃', middle(sorted.slice(-half))]] : []), ...rest]
  }
  const { fx = (v) => v, fy = (v) => v, back = (v) => v, backB = back } = CURVES[kind]
  const pts = data.map((d) => ({ x: fit(fx(d.x)), y: fit(fy(d.y)) }))
  const over = (f) => pts.reduce((s, d, i) => s + w[i] * f(d), 0)
  let found
  if (kind === 'quad') {
    const s = (p, q = 0) => over((d) => d.x ** p * d.y ** q)
    found = simultaneous([[s(0), s(1), s(2), s(0, 1)], [s(1), s(2), s(3), s(1, 1)], [s(2), s(3), s(4), s(2, 1)]]).map((v, i) => ['abc'[i], v])
  } else {
    const [mx, my] = [over((d) => d.x) / n, over((d) => d.y) / n]
    const [sxx, syy, sxy] = [over((d) => (d.x - mx) ** 2), over((d) => (d.y - my) ** 2), over((d) => (d.x - mx) * (d.y - my))]
    if (!sxx) mathError()
    const b = sxy / sxx
    found = [['a', back(my - b * mx)], ['b', backB(b)], ...(syy ? [['r', sxy / Math.sqrt(sxx * syy)]] : [])]
  }
  return [...found, ...about('x', (d) => d.x), ...about('y', (d) => d.y), ['n', n], ['Σxy', total((d) => d.x * d.y)], ...range('x', (d) => d.x), ...range('y', (d) => d.y)]
    .map(([k, v]) => [k, neat(v, 13)])
}
export const CURVES = {
  line: { name: 'y = a + bx' }, quad: { name: 'y = a + bx + cx²' }, log: { name: 'y = a + b·ln(x)', fx: Math.log },
  exp: { name: 'y = a·e^(bx)', fy: Math.log, back: Math.exp, backB: (v) => v }, base: { name: 'y = a·b^x', fy: Math.log, back: Math.exp },
  power: { name: 'y = a·x^b', fx: Math.log, fy: Math.log, back: Math.exp, backB: (v) => v }, inverse: { name: 'y = a + b/x', fx: (v) => 1 / v },
}

/** 32-bit whole-number sums in base 2, 8, 10 or 16. */
export function evaluateBase(row, base, vars = {}, ans = 0) {
  let i = 0
  const here = () => row[i]?.v
  const digits = '0123456789ABCDEF'.slice(0, base)
  const keep = (v) => (v < -2147483648 || v > 2147483647 ? mathError() : v)
  const single = () => {
    if (here() === '(−)' || here() === '−') { i++; return -single() }
    if (here() === 'Not(' || here() === 'Neg(' || here() === '(') {
      const kind = row[i++].v
      const v = level(0)
      if (here() === ')') i++
      else if (i < row.length) syntaxError()
      return kind === 'Not(' ? ~v : kind === 'Neg(' ? -v : v
    }
    if (here() === 'Ans') { i++; return Math.trunc(ans) }
    let text = ''
    while (here() && here().length === 1 && digits.includes(here())) text += row[i++].v
    if (!text) syntaxError()
    const v = parseInt(text, base)
    // The top half of the hexadecimal, octal and binary range is negative.
    return base === 10 ? keep(v) : v > 0xffffffff ? mathError() : v | 0
  }
  const LEVELS = [['or', 'xor', 'xnor'], ['and'], ['+', '−'], ['×', '÷']]
  const ACT = {
    or: (a, b) => a | b, xor: (a, b) => a ^ b, xnor: (a, b) => ~(a ^ b), and: (a, b) => a & b,
    '+': (a, b) => a + b, '−': (a, b) => a - b, '×': (a, b) => a * b, '÷': (a, b) => (b ? Math.trunc(a / b) : mathError()),
  }
  const level = (n) => {
    if (n === LEVELS.length) return single()
    let left = level(n + 1)
    while (LEVELS[n].includes(here())) { const op = row[i++].v; left = keep(ACT[op](left, level(n + 1))) }
    return left
  }
  if (!row.length) syntaxError()
  const out = keep(level(0))
  if (i < row.length) syntaxError()
  return out + 0
}
export const inBase = (v, base) => (base === 10 ? String(v).replace('-', '−') : (v >>> 0).toString(base).toUpperCase())

// ---------------------------------------------------------------- showing results

/** v as [top, bottom] in lowest terms, if the bottom is at most `limit`. */
export function fraction(v, limit = 99999, tolerance = 4e-15) {
  if (!Number.isFinite(v)) return undefined
  const x = Math.abs(v)
  let [h0, h1, k0, k1, rest] = [0, 1, 1, 0, x]
  for (let i = 0; i < 30; i++) {
    const a = Math.floor(rest)
    ;[h0, h1] = [h1, a * h1 + h0]
    ;[k0, k1] = [k1, a * k1 + k0]
    if (k1 > limit) return undefined
    if (Math.abs(h1 / k1 - x) <= tolerance * x) return [Math.sign(v) * h1 + 0, k1]
    rest = 1 / (rest - a)
    if (!Number.isFinite(rest)) return undefined
  }
  return undefined
}

const digitsRow = (n) => [...String(Math.abs(n))].map(c)
const fracNode = (top, bottom) => ({ t: 'frac', a: [top, bottom] })
const minus = (v, row) => (v < 0 ? [c('−'), ...row] : row)
/** k√n in simplest form as [k, n]. */
function simplify(n) {
  let k = 1
  for (let f = 2; f * f <= n; f++) while (n % (f * f) === 0) { n /= f * f; k *= f }
  return [k, n]
}
/** top·√n / bottom, or top·π / bottom. */
function scaled(top, mark, bottom) {
  const t = Math.abs(top) === 1 ? [mark] : [...digitsRow(top), mark]
  return minus(top, bottom === 1 ? t : [fracNode(t, digitsRow(bottom))])
}
const rootNode = (n) => ({ t: 'sqrt', a: [digitsRow(n)] })
const REACH = 1e-14

/** v as a fraction, a root or a part of π, written as a row. Undefined if it is none of these. */
export function exact(v, mixed = false) {
  if (Number.isInteger(v)) return Math.abs(v) < 1e10 ? minus(v, digitsRow(v)) : undefined
  const f = fraction(v)
  if (f) {
    if (String(Math.abs(f[0])).length + String(f[1]).length > 9) return undefined
    if (f[1] === 1) return minus(v, digitsRow(f[0]))
    if (mixed && Math.abs(f[0]) > f[1]) {
      const top = Math.abs(f[0])
      return minus(v, [...digitsRow(Math.floor(top / f[1])), fracNode(digitsRow(top % f[1]), digitsRow(f[1]))])
    }
    return minus(v, [fracNode(digitsRow(f[0]), digitsRow(f[1]))])
  }
  const p = fraction(v / Math.PI, 999, REACH)
  if (p && Math.abs(p[0]) < 1e5) return scaled(p[0], c('π'), p[1])
  const under = fraction(v * Math.PI, 999, REACH)
  if (under && Math.abs(under[0]) < 1e5) return minus(v, [fracNode(digitsRow(under[0]), under[1] === 1 ? [c('π')] : [...digitsRow(under[1]), c('π')])])
  const square = fraction(v * v, 9999, REACH)
  if (square && square[0] * square[1] < 1e7) {
    const [k, n] = simplify(square[0] * square[1])
    const g = gcd(k, square[1])
    if (n < 1000) return scaled((Math.sign(v) * k) / g, rootNode(n), square[1] / g)
  }
  return twoRoots(v)
}
/** (c + √d)/e as [c, d, e] with d possibly negative to mean −√. */
function surd(v) {
  for (let e = 1; e <= 60; e++) {
    for (let k = -60; k <= 60; k++) {
      if (!k) continue
      const t = e * v - k
      const d = Math.round(t * t)
      if (d > 1 && d < 5000 && Math.abs(t * t - d) < 2e-13 * Math.max(1, d)) return [k, Math.sign(t) * d, e]
    }
  }
  return undefined
}
function twoRoots(v) {
  const s = surd(v)
  if (s) {
    const [k, d, e] = s
    const [m, n] = simplify(Math.abs(d))
    if (n === 1) return undefined
    const g = gcd(gcd(Math.abs(k), m), e)
    return joinRoots([[k / g, 1], [(Math.sign(d) * m) / g, n]], e / g)
  }
  // √a ± √b, such as sin 15° = (√6 − √2)/4: its square has the form above.
  const q = surd(v * v)
  if (!q) return undefined
  const [k, d, e] = q
  const r = Math.sqrt(k * k - Math.abs(d))
  if (!Number.isInteger(r) || k <= 0) return undefined
  const parts = [(k + r) / (2 * e), (k - r) / (2 * e)].map((x) => {
    const f = fraction(x)
    const [m, n] = simplify(f[0] * f[1])
    return [m, n, f[1]]
  })
  const bottom = (parts[0][2] * parts[1][2]) / gcd(parts[0][2], parts[1][2])
  const tops = parts.map(([m, n, b], i) => [((m * bottom) / b) * Math.sign(v) * (i && d < 0 ? -1 : 1), n])
  const g = gcd(gcd(Math.abs(tops[0][0]), Math.abs(tops[1][0])), bottom)
  return tops.some(([, n]) => n > 999) ? undefined : joinRoots(tops.map(([m, n]) => [m / g, n]), bottom / g)
}
function joinRoots(parts, bottom) {
  const sorted = [...parts].sort((a, b) => Number(b[0] > 0) - Number(a[0] > 0))
  const row = sorted.flatMap(([m, n], i) => {
    const part = n === 1 ? digitsRow(m) : Math.abs(m) === 1 ? [rootNode(n)] : [...digitsRow(m), rootNode(n)]
    return m < 0 ? [c('−'), ...part] : i ? [c('+'), ...part] : part
  })
  return bottom === 1 ? row : [fracNode(row, digitsRow(bottom))]
}

/**
 * v as a decimal row. format: { kind: 'norm', n: 1 | 2 }, { kind: 'fix', n } or { kind: 'sci', n }.
 * `eng` counts how many times ENG was pressed.
 */
export function decimal(v, format = { kind: 'norm', n: 1 }, eng) {
  const text = (s, e) => [...s.replace('-', '−')].map(c).concat(e ? [{ t: 'ten', a: [[...String(e).replace('-', '−')].map(c)] }] : [])
  const trim = (s) => (s.includes('.') ? s.replace(/\.?0+$/, '') : s)
  if (v === 0) return text(format.kind === 'fix' ? v.toFixed(format.n) : '0')
  const [m, e] = v.toExponential(9).split('e')
  const power = Number(e)
  if (eng !== undefined) {
    const shown = Math.floor(power / 3) * 3 + eng * 3
    const k = Number(m) * 10 ** (power - shown)
    return [...text(trim(k.toPrecision(Math.abs(k) < 1e10 ? 10 : 15))), { t: 'ten', a: [[...String(shown).replace('-', '−')].map(c)] }]
  }
  if (format.kind === 'fix' && Math.abs(v) < 1e10) return text(v.toFixed(format.n))
  if (format.kind === 'sci') {
    const [s, p] = v.toExponential(format.n ? format.n - 1 : 9).split('e')
    return [...text(s), { t: 'ten', a: [[...String(Number(p)).replace('-', '−')].map(c)] }]
  }
  const low = format.kind === 'norm' && format.n === 1 ? 1e-2 : 1e-9
  const rounded = Number(v.toPrecision(10))
  if (Math.abs(rounded) >= low && Math.abs(rounded) < 1e10) {
    // At most ten digits in all, and no more than twelve after the point.
    return text(trim(rounded.toFixed(Math.min(12, 9 - power))))
  }
  return text(trim(m), power)
}

/** 30.5 as 30°30′0″. */
export function dms(v) {
  if (Math.abs(v) >= 1e7) return undefined
  const all = Math.round(Math.abs(v) * 360000)
  const [d, m, s] = [Math.floor(all / 360000), Math.floor(all / 6000) % 60, (all % 6000) / 100]
  return [...`${v < 0 ? '−' : ''}${d}°${m}′${s}″`].map(c)
}

/** 360 as 2³ × 3² × 5. */
export function factors(v) {
  if (!Number.isInteger(v) || v < 2 || v >= 1e10) mathError()
  const out = []
  for (let p = 2; p * p <= v; p++) {
    let k = 0
    while (v % p === 0) { v /= p; k++ }
    if (k) out.push([p, k])
  }
  if (v > 1) out.push([v, 1])
  return out.flatMap(([p, k], i) => [...(i ? [c('×')] : []), ...digitsRow(p), ...(k > 1 ? [{ t: 'pow', a: [digitsRow(k)] }] : [])])
}
