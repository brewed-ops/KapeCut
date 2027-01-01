import { expect, test } from 'vitest'
import { findPauses, TIGHTNESS, WHY, type Stretch } from './pauses'

const at = (from: number, to: number): Stretch => ({ from, to })
const near = (pauses: Stretch[]) => pauses.map(({ from, to }) => [from, to].map((t) => Number(t.toFixed(3))))
/** Seconds from each cut to the nearest word: under 0 it is in one. */
const room = (pauses: Stretch[], words: [number, number][]) => Math.min(...pauses.flatMap((p) => words.map(([from, to]) => Math.max(from - p.to, p.from - to))))

test('what lies between two pieces of speech is cut, but for what stays on either side', () => {
  expect(near(findPauses({ speech: [at(0, 2), at(3, 5)], words: [], length: 5 }).pauses)).toEqual([[2.3, 2.7]])
})

test('before the first word and after the last one it is cut too, up to the ends of the clip', () => {
  expect(near(findPauses({ speech: [at(1.5, 4)], words: [], length: 6 }).pauses)).toEqual([[0, 1.2], [4.3, 6]])
})

test('how long a pause must be and how much of it stays are the two inputs, and Normal is what counts without them', () => {
  const said = { speech: [at(0, 2), at(2.7, 4), at(5, 6)], words: [], length: 6 }
  expect(near(findPauses(said).pauses)).toEqual([[4.3, 4.7]])
  expect(near(findPauses({ ...said, shortest: 0.6, stays: 0.1 }).pauses)).toEqual([[2.2, 2.5], [4.2, 4.8]])
  expect(near(findPauses({ ...said, stays: 0.3 }).pauses)).toEqual([[4.4, 4.6]])
  expect(findPauses(said)).toEqual(findPauses({ ...said, ...TIGHTNESS.normal }))
})

test('each step cuts more than the one before it, and leaves less between two sentences', () => {
  const said = { speech: [at(0, 2), at(2.7, 4), at(5, 6), at(8, 10)], words: [], length: 10 }
  const [relaxed, normal, tight] = [TIGHTNESS.relaxed, TIGHTNESS.normal, TIGHTNESS.tight].map((t) => near(findPauses({ ...said, ...t }).pauses))
  expect(relaxed).toEqual([[6.5, 7.5]])
  expect(normal).toEqual([[4.3, 4.7], [6.3, 7.7]])
  expect(tight).toEqual([[2.22, 2.48], [4.22, 4.78], [6.22, 7.78]])
})

test('a cut that takes out less than 0.2 s is not made, whatever is asked for', () => {
  const pause = (seconds: number) => findPauses({ speech: [at(0, 2), at(2 + seconds, 5)], words: [], length: 5, shortest: 0.3, stays: 0.12 })
  expect(pause(0.5)).toEqual({ pauses: [], why: 'close' })
  expect(pause(0.63).pauses).toEqual([])
  expect(near(pause(0.64).pauses)).toEqual([[2.22, 2.42]])
})

test('0.1 s stays beside every word, though the detector ends it 0.06 s early and somebody asks for less', () => {
  const words: [number, number][] = [[0.5, 1.2], [1.9, 2.6], [3.6, 5.1], [5.3, 6]]
  const speech = words.map(([from, to]) => at(from + 0.06, to - 0.06))
  for (const stays of [TIGHTNESS.tight.stays, 0.1, 0, -1]) {
    const { pauses } = findPauses({ speech, words: [], length: 7, shortest: 0.5, stays })
    expect(pauses).toHaveLength(4)
    expect(room(pauses, words)).toBeGreaterThanOrEqual(0.1 - 1e-9)
  }
})

test('a quiet word the detector missed is not cut once the words are known', () => {
  const speech = [at(0, 2), at(5, 7)]
  expect(room(findPauses({ speech, words: [], length: 7 }).pauses, [[3.2, 3.6]])).toBeLessThan(0)
  const { pauses } = findPauses({ speech, words: [['We', 0, 1], ['po', 3.2, 3.6], ['bake', 5, 7]], length: 7 })
  expect(near(pauses)).toEqual([[2.3, 2.9], [3.9, 4.7]])
})

test('a word that begins inside another piece and ends after it, and pieces in any order, make no cut between them', () => {
  const { pauses, why } = findPauses({ speech: [at(3, 5), at(0, 2)], words: [['long', 1, 3.2]], length: 5 })
  expect([pauses, why]).toEqual([[], 'close'])
})

test('nothing is cut where nobody speaks, where hardly anybody does, and where no pause is long enough; the reason is said', () => {
  const none = (speech: Stretch[], length: number) => {
    const { pauses, why } = findPauses({ speech, words: [], length })
    expect(pauses).toEqual([])
    return why
  }
  expect(none([], 30)).toBe('nobody')
  expect(none([], 0)).toBe('nobody')
  expect(none([at(4, 5.8), at(20, 21.2)], 27)).toBe('little') // what the detector hears in some music
  expect(none([at(1, 1.6)], 2.6)).toBe('little')
  expect(none([at(0, 3), at(3.3, 6)], 6)).toBe('close')
  for (const says of Object.values(WHY)) expect(says).toMatch(/^[A-Z].*\.$/)
})
