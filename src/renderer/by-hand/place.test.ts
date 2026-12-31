import { expect, test } from 'vitest'
import { boxFor, fitFor, moveOf } from './place'

const tall = { w: 1080, h: 1920 }
const wide = { w: 1920, h: 1080 }

test('fill leaves nothing of the film free, fit shows all of the clip, both in the middle', () => {
  expect(boxFor('fill', wide, tall)).toEqual({ x: -1166.67, y: 0, w: 3413.33, h: 1920 })
  expect(boxFor('fit', wide, tall)).toEqual({ x: 0, y: 656.25, w: 1080, h: 607.5 })
  expect(boxFor('blur', wide, tall)).toEqual(boxFor('fit', wide, tall))
  expect(boxFor('fill', tall, tall)).toEqual({ x: 0, y: 0, w: 1080, h: 1920 })
})

test('one that is turned on its side fills by what is seen of it then', () => {
  expect(boxFor('fill', wide, tall, 90)).toEqual({ x: -420, y: 420, w: 1920, h: 1080 })
  expect(boxFor('fill', wide, tall, -90)).toEqual(boxFor('fill', wide, tall, 270))
  expect(boxFor('fill', wide, tall, 180)).toEqual(boxFor('fill', wide, tall))
})

test('a clip fills the film at first, unless more than a quarter of it would be cut off', () => {
  expect(fitFor(tall, tall)).toBe('fill')
  expect(fitFor({ w: 1080, h: 2340 }, tall)).toBe('fill')
  expect(fitFor(wide, tall)).toBe('blur')
  expect(fitFor(tall, wide)).toBe('blur')
  expect(fitFor({ w: 1440, h: 1080 }, wide)).toBe('fill') // 4:3 in 16:9 loses just a quarter
})

test('a slow move never shows an edge of a photo that fills the film', () => {
  const box = boxFor('fill', tall, tall)
  for (const move of ['in', 'out', 'left', 'right'] as const) {
    const { x, y, w, h } = moveOf(move, box, tall)
    for (const i of [0, 1]) {
      const at = { x: x.points[i][1], y: y.points[i][1], w: w.points[i][1], h: h.points[i][1] }
      expect(at.x).toBeLessThanOrEqual(0.01)
      expect(at.y).toBeLessThanOrEqual(0.01)
      expect(at.x + at.w).toBeGreaterThanOrEqual(1079.99)
      expect(at.y + at.h).toBeGreaterThanOrEqual(1919.99)
    }
  }
})
