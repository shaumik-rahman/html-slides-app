import { expect, test } from '@playwright/test'
// @ts-expect-error The add-ons are plain JavaScript.
import * as engine from '../addons/calculator/engine.js'

type Node = { t: string; v?: string; a?: Node[][] }
/** "[frac 1 ; 2 ] + sin( 30 )" as a row: words are keys, and [name part ; part ] is a template. */
const row = (text: string): Node[] => {
  const words = text.split(' ').filter(Boolean)
  let i = 0
  const read = (): Node[] => {
    const out: Node[] = []
    while (i < words.length && words[i] !== ']' && words[i] !== ';') {
      const w = words[i++]
      if (w[0] === '[' && w.length > 1) {
        const a = [read()]
        while (words[i] === ';') { i++; a.push(read()) }
        i++
        out.push({ t: w.slice(1), a })
      } else if (/^[\d.]+$/.test(w)) out.push(...[...w].map((v) => ({ t: 'c', v })))
      else out.push({ t: 'c', v: w })
    }
    return out
  }
  return read()
}
const write = (nodes?: Node[]): string =>
  nodes?.map((n) => (n.t === 'c' ? n.v : n.t === 'sqrt' ? `√(${write(n.a![0])})` : n.t === 'ten' ? `×10^${write(n.a![0])}` : `${n.t}(${n.a!.map(write).join('|')})`)).join('') ?? ''
const env = {
  angle: 'deg', vars: { x: 2, A: 5 }, ans: 7, preAns: 3, round: (v: number) => v,
  tables: { MatA: { mat: [[1, 2], [3, 4]] }, VctA: { vec: [1, 2, 3] }, VctB: { vec: [4, 5, 6] } },
}
const work = (text: string, more = {}) => (engine as any).evaluate(row(text), { ...env, ...more })
const written = (v: number) => write((engine as any).exact(v)) || write((engine as any).decimal(v))

const CASES: Record<string, string> = {
  '6 ÷ 2 ( 1 + 2 )': '1', '1 ÷ 2 π': 'frac(1|2π)', '− 2 [pow 2 ]': '−4', '2 A x': '20', '2 EE 3 [pow 2 ]': '4000000',
  'sin( 30 )': 'frac(1|2)', 'sin( 60': 'frac(√(3)|2)', 'sin( 15 )': 'frac(√(6)−√(2)|4)', 'cos( 36 )': 'frac(1+√(5)|4)', 'tan( 15 )': '2−√(3)', 'sin( 180 )': '0', 'sin⁻¹( 0.5 )': '30',
  '0.1 + 0.2 − 0.3': '0', '[sqrt 8 ]': '2√(2)', '[frac 1 ; 3 ] + [frac 1 ; 6 ]': 'frac(1|2)', '1 ÷ [sqrt 2 ]': 'frac(√(2)|2)',
  '5 P 2': '20', '5 C# 2': '10', '5 !': '120', '50 %': 'frac(1|2)', '30 ° 30 ° + 1': 'frac(63|2)', '1.6 EE (−) 19 × 2': '3.2×10^−19',
  '[int x [pow 2 ] ; 0 ; 1 ]': 'frac(1|3)', '[int [frac 1 ; [sqrt x ] ] ; 0 ; 1 ]': '2', '[int e [pow − x [pow 2 ] ] ; 0 ; 5 ]': '0.8862269255',
  '[diff x [pow 3 ] ; 2 ]': '12', '[sum x ; 1 ; 100 ]': '5050', '[logb 3 ; 81 ]': '4', 'log( 2 , 8 )': '3', 'log( 1000 )': '3', 'ln( e )': '1',
  '( − 8 ) [pow [frac 1 ; 3 ] ]': '−2', '[root 3 ; − 27 ]': '−3', 'Det( MatA )': '−2', 'VctA · VctB': '32', '90 km/h▸m/s': '25',
}
test('the calculator gets known answers right', () => {
  for (const [text, answer] of Object.entries(CASES)) expect.soft(written(work(text)), text).toBe(answer)
  for (const text of ['1 ÷ 0', 'tan( 90 )', '[sqrt − 4 ]', '70 !']) expect(() => work(text), text).toThrow('Math ERROR')
  for (const text of ['1 +', '[pow 2 ]', '1 . . 2', ')', '[frac 1 ;  ]']) expect(() => work(text), text).toThrow('Syntax ERROR')
  expect(work('( 1 + i ) [pow 2 ]', { complex: true })).toEqual({ re: 0, im: 2 })
  expect(work('MatA [pow − 1 ]')).toEqual({ mat: [[-2, 1], [1.5, -0.5]] })
  expect(work('VctA × VctB')).toEqual({ vec: [-3, 6, -3] })
  expect(work('sin( π ÷ 6 )', { angle: 'rad' })).toBeCloseTo(0.5, 15)
})

test('the calculator solves equations and reads tables of numbers', () => {
  const { roots, simultaneous, solve, statistics, evaluateBase, inBase } = engine as any
  expect(roots([1, -1, -1]).map(written)).toEqual(['frac(1+√(5)|2)', 'frac(1−√(5)|2)'])
  expect(roots([1, 2, 5])).toEqual([{ re: -1, im: 2 }, { re: -1, im: -2 }])
  expect(roots([1, -3, 3, -1])).toEqual([1])
  expect(roots([1, 0, -5, 0, 4])).toEqual([2, 1, -1, -2])
  expect(simultaneous([[2, 1, -1, 8], [-3, -1, 2, -11], [-2, 1, 2, -3]])).toEqual([2, 3, -1])
  expect(() => simultaneous([[1, 1, 3], [2, 2, 6]])).toThrow('Infinite Solutions')
  expect(() => simultaneous([[1, 1, 3], [2, 2, 7]])).toThrow('No Solution')
  expect(solve((x: number) => x ** 3 - x - 6, 0)).toBe(2)
  expect(solve((x: number) => Math.cos(x) - x, 0)).toBeCloseTo(0.7390851332, 9)
  const line = Object.fromEntries(statistics([{ x: 1, y: 3 }, { x: 2, y: 5 }, { x: 3, y: 7 }], 'line'))
  expect([line.a, line.b, line.r]).toEqual([1, 2, 1])
  const one = Object.fromEntries(statistics([1, 2, 3, 4, 10].map((x) => ({ x })), 'one'))
  expect([one['x̄'], one['σ²x'], one.Med, one['Q₁'], one['Q₃']]).toEqual([4, 10, 3, 1.5, 7])
  expect(evaluateBase(row('F F + 1').map((n) => n), 16)).toBe(256)
  expect(inBase(-1, 16)).toBe('FFFFFFFF')
})
