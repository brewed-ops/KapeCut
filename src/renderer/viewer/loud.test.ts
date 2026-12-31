import { expect, test } from 'vitest'
import { loudPieces } from './loud'

const PER = 50 // buckets a second
/** The wave of a sound: [seconds, how loud]. Syllables, so it is never level. */
const wave = (...of: [seconds: number, top: number][]) => of.flatMap(([s, top]) => Array.from({ length: Math.round(s * PER) }, (_, i) => top * (0.6 + 0.4 * Math.abs(Math.sin(i)))))

test('where somebody speaks, over the noise of the room', () => {
  const pieces = loudPieces(wave([1, 0.01], [2, 0.5], [1.5, 0.01], [1, 0.3], [2, 0.01]), PER)
  expect(pieces.map((p) => p.map((s) => +s.toFixed(1)))).toEqual([[1, 3], [4.5, 5.5]])
})
test('the gap between two words is no pause, and a click is no word', () => {
  expect(loudPieces(wave([1, 0], [0.5, 0.5], [0.1, 0], [0.5, 0.5], [2, 0], [0.02, 0.6], [1, 0]), PER)).toEqual([[1, 2.1]])
})
test('one sentence in a long recording is found', () => {
  expect(loudPieces(wave([100, 0.004], [2, 0.4], [98, 0.004]), PER)).toEqual([[100, 102]])
})
test('silence, and a hum that never changes, have none', () => {
  expect(loudPieces(wave([5, 0]), PER)).toEqual([])
  expect(loudPieces([], PER)).toEqual([])
  expect(loudPieces(wave([5, 0.2]), PER)).toEqual([])
})
