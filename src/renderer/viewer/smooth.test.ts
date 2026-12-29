import { expect, it } from 'vitest'
import type { Mix } from './joins'
import { createSmooth } from './smooth'

const mix = (a: string, b: string) => ({ out: { file: a, scene: 0 }, in: { file: b, scene: 1 } }) as unknown as Mix
function watch() {
  const said: string[] = []
  const smooth = createSmooth(30, (a, b) => said.push(`${a} ${b}`))
  const pass = (frames: number[], m = mix('a', 'b')) => (frames.forEach((f) => smooth.drew(f, m)), smooth.left())
  return { said, pass, smooth }
}
const every = (n: number, by = 1) => Array.from({ length: n }, (_, i) => i * by)

it('says once that a join is not smooth when it showed too few of its Frames', () => {
  const w = watch()
  w.pass(every(15))
  w.pass(every(30).map((i) => i >> 1)) // a faster screen draws each Frame twice
  expect(w.said).toEqual([])
  w.pass(every(5, 3))
  w.pass(every(5, 3))
  expect(w.said).toEqual(['a b'])
  w.pass(every(5, 3), mix('b', 'c'))
  expect(w.said).toEqual(['a b', 'b c'])
})

it('says nothing of a join it only saw a moment of, nor of one it was put into again', () => {
  const w = watch()
  w.pass([0, 3])
  w.pass([0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 5]) // a loop
  expect(w.said).toEqual([])
})
