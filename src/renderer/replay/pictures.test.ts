import { expect, test } from 'vitest'
import type { FilmPart, PartLane } from '../viewer/parts'
import { pictureScale, pictureTimes } from './pictures'

// Which Frames a Replay build takes its pictures from (#79). A Scene is 4 s long at 10 fps, so times are easy to follow.
const box = { x: 0, y: 0, w: 100, h: 50 }
const part = (lane: PartLane, from: number, to: number, more: Partial<FilmPart> = {}): FilmPart => ({
  lane, label: 'x', from, to, start: 10 + from, end: 10 + to, file: 'a.html', scene: 1, firstFrame: 0, endFrame: 1, box, ...more,
})
const times = (...parts: FilmPart[]) => pictureTimes({ start: 10, end: 14 }, parts, 10)

test('a Scene shows itself with everything in place: after the last Part came in, before the first one leaves', () => {
  const { whole, pieces } = times(part('type', 0.5, 4), part('layout', 1, 3))
  expect(whole).toBeGreaterThan(2)
  expect(whole).toBeLessThan(3)
  expect(pieces).toEqual([whole, whole])
  expect(whole * 10).toBeCloseTo(Math.round(whole * 10)) // a Frame of the film
})

test('Parts that take turns are each cut from a Frame they are on, and the Scene shows the last of them', () => {
  const { whole, pieces } = times(part('type', 0, 1.5), part('type', 1.45, 4)) // the change between them is no place for a picture
  expect(pieces[0]).toBeGreaterThan(0.7)
  expect(pieces[0]).toBeLessThan(1.45)
  expect(pieces[1]).toBe(whole)
  expect(whole).toBeGreaterThan(2)
})

test('no Parts, or none with a box: one picture, inside the Scene', () => {
  expect(times()).toEqual({ whole: 2.6, pieces: [] })
  expect(times(part('type', 0, 1, { box: undefined }), part('camera', 0, 1))).toEqual({ whole: 2.6, pieces: [] })
})

test('a Scene or a Part of one Frame has its picture on that Frame', () => {
  expect(pictureTimes({ start: 0, end: 0.1 }, [part('type', 0, 0.1)], 10)).toEqual({ whole: 0, pieces: [0] })
  expect(times(part('type', 3.95, 4))).toEqual({ whole: 3.9, pieces: [3.9] })
})

test('pictures are as sharp as the Stage, never larger than the film, and a long film stays inside the memory', () => {
  const size = { w: 1920, h: 1080 }
  expect(pictureScale(size, 960, 3)).toBe(0.5)
  expect(pictureScale(size, 4000, 3)).toBe(1)
  const many = pictureScale(size, 1920, 300)
  expect(300 * 1920 * many * 1080 * many * 4).toBeLessThanOrEqual(130 * 2 ** 20)
  expect(1920 * many).toBeGreaterThan(400) // still worth looking at
})
