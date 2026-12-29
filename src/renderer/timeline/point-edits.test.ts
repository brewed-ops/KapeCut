import { expect, test } from 'vitest'
import { valuesAt, type PartEdit } from '../viewer/edits'
import { eased, pathOf, pointAdded, pointMoved, pointRemoved, pointTimes, setAt, shiftedPoints } from './point-edits'

// The points of a Part (#106). Times are seconds from the Part's own start.
const PLAIN: PartEdit = { from: 1, to: 3, x: 100, y: 200, w: 50, h: 40, turn: 0, opacity: 1 }
const MOVING: PartEdit = { ...PLAIN, x: { points: [[0, 100], [1, 300, 'even']] }, y: { points: [[0, 200], [1, 200, 'even']] } }
const NEAR = 1 / 60

test('a first point changes no Frame: the value it has, for the whole kind', () => {
  expect(pointAdded(PLAIN, 'place', 0.5, NEAR)).toEqual({ x: { points: [[0.5, 100, 'smooth']] }, y: { points: [[0.5, 200, 'smooth']] } })
  expect(pointAdded({ from: 0, to: 1, opacity: 0.4 }, 'opacity', 0, NEAR)).toEqual({ opacity: { points: [[0, 0.4, 'smooth']] } })
  expect(pointAdded(PLAIN, 'size', 0, NEAR)).toEqual({ w: { points: [[0, 50, 'smooth']] }, h: { points: [[0, 40, 'smooth']] } }) // it gives no letters
})

test('one more takes the value on the way there, and there is only one at a time', () => {
  expect(pointAdded(MOVING, 'place', 0.5, NEAR)).toEqual({ x: { points: [[0, 100], [0.5, 200, 'even'], [1, 300, 'even']] }, y: { points: [[0, 200], [0.5, 200, 'even'], [1, 200, 'even']] } })
  expect(pointAdded(MOVING, 'place', 0.99, NEAR)).toBeUndefined()
})

test('a changed number is kept at that moment: the point there moves, or there is a new one', () => {
  expect(setAt(MOVING, { x: 320 }, 1.01, NEAR)).toEqual({ x: { points: [[0, 100], [1, 320, 'even']] }, y: { points: [[0, 200], [1, 200, 'even']] } })
  expect(setAt(MOVING, { x: 250, y: 90 }, 0.5, NEAR)).toMatchObject({ x: { points: [[0, 100], [0.5, 250, 'even'], [1, 300, 'even']] }, y: { points: [[0, 200], [0.5, 90, 'even'], [1, 200, 'even']] } })
  expect(setAt(MOVING, { x: 500 }, 1.5, NEAR)!.x).toEqual({ points: [[0, 100], [1, 300, 'even'], [1.5, 500, 'smooth']] })
  expect(setAt(MOVING, { w: 80, turn: 5 }, 0.5, NEAR)).toEqual({ w: 80, turn: 5 }) // those have none, so it is for all of the Part
})

test('a plain value of the same kind gets points at the others\' times, so only this moment changes', () => {
  const half: PartEdit = { ...PLAIN, x: MOVING.x }
  expect(setAt(half, { y: 90 }, 1, NEAR)!.y).toEqual({ points: [[0, 200, 'smooth'], [1, 90, 'smooth']] })
  // A corner at the left moves the box as it sizes it: both, at this moment only.
  expect(setAt(MOVING, { x: 280, w: 70 }, 1, NEAR)).toMatchObject({ x: { points: [[0, 100], [1, 280, 'even']] }, w: { points: [[0, 50, 'smooth'], [1, 70, 'smooth']] } })
})

test('a point goes to another time with all it holds, and is taken out; the last one leaves its value', () => {
  expect(pointMoved(MOVING, 1, 1.4)).toEqual({ x: { points: [[0, 100], [1.4, 300, 'even']] }, y: { points: [[0, 200], [1.4, 200, 'even']] } })
  const one = { ...MOVING, ...pointRemoved(MOVING, 0) }
  expect(one.x).toEqual({ points: [[1, 300, 'even']] })
  expect(pointRemoved(one, 1)).toEqual({ x: 300, y: 200 })
  const both: PartEdit = { ...MOVING, opacity: { points: [[1, 0.5]] } }
  expect(pointRemoved(both, 1, 'opacity')).toEqual({ opacity: 0.5 })
  expect(pointTimes(both)).toEqual([0, 1])
})

test('its easing is how it is got to, for all it holds', () => {
  expect(eased(MOVING, 1, 'pop')).toEqual({ x: { points: [[0, 100], [1, 300, 'pop']] }, y: { points: [[0, 200], [1, 200, 'pop']] } })
})

test('trimmed at the start, points stay on their moment, also those before the new start', () => {
  const now = shiftedPoints(MOVING, 0.5)
  expect(now).toEqual({ x: { points: [[-0.5, 100], [0.5, 300, 'even']] }, y: { points: [[-0.5, 200], [0.5, 200, 'even']] } })
  expect(shiftedPoints({ ...MOVING, ...now }, -0.5)).toEqual({ x: MOVING.x, y: MOVING.y })
  expect(shiftedPoints(PLAIN, 0.5)).toEqual({})
})

test('the path is the way of the middle of its box, while the Part is there', () => {
  const path = pathOf(MOVING, 30)!
  expect(path.line[0]).toEqual({ x: 125, y: 220 })
  expect(path.line.at(-1)).toEqual({ x: 325, y: 220 })
  expect(path.points).toEqual([{ t: 0, x: 125, y: 220 }, { t: 1, x: 325, y: 220 }])
  expect(pathOf({ ...MOVING, from: 1, to: 1.5 }, 30)!.points).toEqual([{ t: 0, x: 125, y: 220 }]) // the other is trimmed off
  expect(pathOf(PLAIN, 30)).toBeUndefined()
  expect(pathOf({ ...PLAIN, w: { points: [[0, 50], [1, 90]] } }, 30)).toBeUndefined() // it only grows
  expect(valuesAt(MOVING, 0.5).x).toBe(200)
})
