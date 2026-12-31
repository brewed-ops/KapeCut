import { expect, test } from 'vitest'
import { soundRows } from './sound-rows'

const voice = (...pieces: [number, number][]) => ({ shares: 'voice' as const, pieces: pieces.map(([start, end]) => ({ start, end })) })
const music = { pieces: [{ start: 20, end: 30 }] }

test('voices that are never heard together share a row, the first one they fit in', () => {
  expect(soundRows([voice([0, 4]), voice([4, 9]), voice([9, 12])])).toEqual([0, 0, 0])
  expect(soundRows([voice([0, 4]), voice([3, 6]), voice([6, 8])])).toEqual([0, 1, 0])
  expect(soundRows(Array.from({ length: 10 }, (_, i) => voice([i * 3, i * 3 + 3])))).toEqual(new Array(10).fill(0))
})

test('every piece of a voice counts, and one may go between two of another', () => {
  expect(soundRows([voice([0, 2], [8, 10]), voice([2, 8]), voice([9, 11])])).toEqual([0, 0, 1])
})

test('any other sound has a row to itself, in the order of the list', () => {
  expect(soundRows([music, voice([0, 4]), music, voice([5, 6])])).toEqual([0, 1, 2, 1])
})

test('a voice the film does not show takes no row', () => {
  expect(soundRows([voice(), music, voice([0, 1])])).toEqual([-1, 0, 1])
})

test('soft sounds share a row of their own, never one with a voice', () => {
  const soft = (start: number) => ({ shares: 'soft' as const, pieces: [{ start, end: start + 0.3 }] })
  expect(soundRows([voice([0, 1]), soft(2), soft(4), voice([5, 6])])).toEqual([0, 1, 1, 0])
})
