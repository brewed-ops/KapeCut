import { expect, test } from 'vitest'
import { faded, slipped, slipRange, split, trimmed, trimRange } from './sound-edits'

const F = 1 / 30
const plain = { file: 'a.wav', start: 2, volume: 0.5 } // of a file 10 s long: on from 2 to 12

test('a trim at the start moves both the start and the moment of the file, one at the end only that', () => {
  expect(trimmed(plain, 10, 'start', 3.5, F)).toEqual({ ...plain, start: 3.5, from: 1.5 })
  expect(trimmed(plain, 10, 'end', 9, F)).toEqual({ ...plain, to: 7 })
})

test('trimmed back out it is the plain sound it was, and never longer than its file or shorter than a Frame', () => {
  const cut = { ...plain, start: 3, from: 1, to: 5 }
  expect(trimmed(trimmed(cut, 10, 'start', -4, F), 10, 'end', 99, F)).toEqual(plain)
  expect(trimmed(cut, 10, 'start', 50, F)).toEqual({ ...cut, start: 6.966667, from: 4.966667 })
  expect(trimmed(cut, 10, 'end', 0, F)).toEqual({ ...cut, to: 1.033333 })
  expect(trimRange({ ...plain, start: 0.5, from: 3 }, 10, 'start', F)[0]).toBe(0) // not before the film
})

test('a slip plays another piece, as long, in the same place, as far as the file goes', () => {
  const cut = { ...plain, from: 2, to: 5 }
  expect(slipped(cut, 10, 0.5)).toEqual({ ...cut, from: 1.5, to: 4.5 })
  expect(slipped(cut, 10, 9)).toEqual({ ...plain, to: 3 })
  expect(slipped(cut, 10, -9)).toEqual({ ...plain, from: 7 })
  expect(slipRange(cut, 10)).toEqual([-5, 2])
  expect(slipped(plain, 10, 1)).toEqual(plain)
})

test('a fade stops where the other begins, and 0 takes it out', () => {
  const both = { ...plain, fadeIn: 1, fadeOut: 2 }
  expect(faded(plain, 10, 'start', 1.5)).toEqual({ ...plain, fadeIn: 1.5 })
  expect(faded(both, 10, 'end', 20)).toEqual({ ...plain, fadeIn: 1, fadeOut: 9 })
  expect(faded(both, 10, 'start', 0)).toEqual({ ...plain, fadeOut: 2 })
})

test('a split gives each piece the fade at its own end, and together they are the sound it was', () => {
  const a = { ...plain, from: 1, to: 5, fadeIn: 0.5, fadeOut: 1 }
  expect(split(a, 10, 4)).toEqual([{ ...plain, from: 1, to: 3, fadeIn: 0.5 }, { ...plain, start: 4, from: 3, to: 5, fadeOut: 1 }])
  expect(split(plain, 10, 4)).toEqual([{ ...plain, to: 2 }, { ...plain, start: 4, from: 2 }])
  expect([split(plain, 10, 2), split(plain, 10, 12), split(plain, 10, 1)]).toEqual([undefined, undefined, undefined])
})
