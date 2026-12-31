import { expect, test } from 'vitest'
import { carried, edgeScroll, gapFor, placeAfter, placeOf } from './strip-place'

// Four clips of 2, 4, 1 and 3 seconds, and one that is off on the cut before the last.
const ROWS = [{ start: 0, end: 2 }, { start: 2, end: 6 }, { start: 6, end: 7 }, { start: 7, end: 7, off: true }, { start: 7, end: 10 }]

test('a clip lands past every other whose middle one of its ends went over', () => {
  expect(placeOf(ROWS, 0, 0)).toBe(0)
  expect(placeOf(ROWS, 0, 1.9)).toBe(0) // its end is not at the middle of the next, 4 s
  expect(placeOf(ROWS, 0, 2.1)).toBe(1)
  expect(placeOf(ROWS, 0, 4.6)).toBe(2)
  expect(placeOf(ROWS, 0, 60)).toBe(4)
  expect(placeOf(ROWS, 4, -0.4)).toBe(4)
  expect(placeOf(ROWS, 4, -0.6)).toBe(2)
  expect(placeOf(ROWS, 4, -60)).toBe(0)
  expect(placeOf(ROWS, 1, 0.1)).toBe(1) // a long clip beside short ones stays while it hardly moves
  expect(placeOf(ROWS, 2, 0.1)).toBe(2) // one that is off is nothing to go past
})

test('the others make room of just its length, where it will be', () => {
  const on = gapFor(ROWS, 0, 2)
  expect(on.start).toBe(5)
  expect(ROWS.map((_, j) => on.shift(j))).toEqual([0, -2, -2, 0, 0])
  const back = gapFor(ROWS, 4, 1)
  expect(back.start).toBe(2)
  expect(ROWS.map((_, j) => back.shift(j))).toEqual([0, 3, 3, 3, 0])
  expect(gapFor(ROWS, 1, 1).start).toBe(2)
})

test('each clip is where the list has it afterwards', () => {
  const list = ['a', 'b', 'c', 'd', 'e']
  for (const [from, to] of [[0, 3], [4, 1], [2, 2], [1, 0]])
    for (const [j, name] of list.entries()) expect(carried(list, from, to)[placeAfter(from, to, j)]).toBe(name)
})

test('near a side the view scrolls, faster the nearer, and not in the middle', () => {
  expect(edgeScroll(500, 1000)).toBe(0)
  expect(edgeScroll(928, 1000)).toBe(0)
  expect(edgeScroll(964, 1000)).toBeCloseTo(7.5)
  expect(edgeScroll(1200, 1000)).toBe(15)
  expect(edgeScroll(-5, 1000)).toBe(-15)
  expect(edgeScroll(100, 200)).toBe(0) // in a narrow view the two sides do not meet
})
