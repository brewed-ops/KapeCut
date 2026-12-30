import { describe, expect, test } from 'vitest'
import { heavy, jumpIn, linesOf, wordFaults, type Word } from './look-rules'

const word = (text: string, x: number, y: number, w: number, h = 80, size = 100): Word => ({ text, box: { x, y, w, h }, size })
const size = { w: 1080, h: 1920 }
const still = (...lines: Word[]) => [{ t: 1, lines }, { t: 1.2, lines }]
const kinds = (samples: { t: number; lines: Word[] }[], more = {}) => wordFaults('a.html', samples, { size, platforms: [], mine: [], ...more }).faults.map((f) => f.kind)

describe('lines', () => {
  test('letters and words next to each other are one line; what is drawn twice is one', () => {
    expect(linesOf([word('S', 100, 500, 50), word('l', 155, 500, 20), word('ow', 180, 500, 90), word('coffee', 300, 500, 300)]).map((l) => l.text)).toEqual(['Slow coffee'])
    expect(linesOf([word('Sale', 100, 500, 300), word('Sale', 104, 504, 300)])).toHaveLength(1)
    expect(linesOf([word('Slow', 100, 500, 300), word('coffee', 100, 640, 300)])).toHaveLength(2)
  })
})
describe('faults', () => {
  test('words at rest: out of the picture, under an app’s buttons, over other words', () => {
    expect(kinds(still(word('Slow', 100, 500, 300)))).toEqual([])
    expect(kinds(still(word('Slow coffee', 900, 500, 300)))).toEqual(['past'])
    expect(kinds(still(word('Slow coffee', 100, 1850, 300, 60)), { platforms: ['tiktok'] })).toEqual(['zone'])
    expect(kinds(still(word('Slow', 100, 500, 300), word('coffee', 200, 530, 300)))).toEqual(['over'])
  })
  test('words on their way, wholly outside, huge or touching a little are no fault', () => {
    expect(kinds([{ t: 1, lines: [word('Slow', 900, 500, 300)] }, { t: 1.2, lines: [word('Slow', 940, 500, 300)] }])).toEqual([])
    expect(kinds(still(word('Slow', 1200, 500, 300)))).toEqual([])
    expect(kinds(still(word('S', 900, 500, 400, 600, 700)))).toEqual([])
    expect(kinds(still(word('Slow', 100, 500, 300), word('coffee', 100, 570, 300)))).toEqual([])
  })
  test('what the user set by hand is not told as a fault', () => {
    expect(kinds(still(word('Slow coffee', 900, 500, 300)), { mine: [{ x: 880, y: 480, w: 400, h: 120 }] })).toEqual([])
  })
})
test('a Scene that makes many things soft for every picture is heavy; one that does it once, or a few times, is not', () => {
  const many = (n: number, soft: number, large = 0) => Array.from({ length: n }, () => ({ soft, large }))
  expect(heavy(many(10, 60))).toMatch(/^Heavy to play: it draws 60 things with `filter` for one picture/)
  expect(heavy(many(10, 0, 4))).toMatch(/4 pictures made larger/)
  expect(heavy([...many(1, 300), ...many(9, 2)])).toBeUndefined()
  expect(heavy([...many(4, 60), ...many(6, 0)])).toMatch(/^Heavy/) // in a good part of it
  expect(heavy(many(10, 6))).toBeUndefined()
  expect(heavy([])).toBeUndefined()
})
test('a jump stands out from the movement around it', () => {
  expect(jumpIn([1, 1, 2, 60, 1, 1])).toBe(3)
  expect(jumpIn([20, 22, 21, 24, 20, 21])).toBe(undefined) // a fast move
  expect(jumpIn([0, 0, 0, 3, 0, 0])).toBe(undefined) // hardly anything
})
