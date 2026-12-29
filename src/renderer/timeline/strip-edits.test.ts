import { describe, expect, test } from 'vitest'
import { plainEntry, type SceneEntry } from '../viewer/strips'
import { sceneLayout } from '../viewer/scene-layout'
import { stripOf } from '../viewer/strips'
import { followed, reach, split, trimmed, withEdge } from './strip-edits'

const FPS = 30
const TOTAL = 2
/** Every Scene time an entry of a 2 s Scene shows in the film, a Frame each. */
const moments = (...scenes: SceneEntry[]) => {
  const film = sceneLayout(scenes.map((s) => ({ ...stripOf(s), total: TOTAL })), FPS)
  return Array.from({ length: film.frames }, (_, f) => Number(film.locate(f / FPS).sceneTime.toFixed(4)))
}
const start = (entry: SceneEntry, frames: number, total = TOTAL) => plainEntry(trimmed(entry, total, FPS, 'start', frames))
const end = (entry: SceneEntry, frames: number, total = TOTAL) => plainEntry(trimmed(entry, total, FPS, 'end', frames))

const KINDS: [string, SceneEntry][] = [
  ['a whole Scene', 'a.html'],
  ['a cut one', { file: 'a.html', from: 0.41, to: 1.3 }],
  ['a fast one', { file: 'a.html', from: 0.4, to: 1.93, speed: 1.7 }],
  ['a slow one', { file: 'a.html', from: 0.4, speed: 0.33 }],
  ['a third of a Frame in', { file: 'a.html', from: 1 / 90, to: 1.777 }],
]

describe.each(KINDS)('%s', (_, entry) => {
  const was = moments(entry)
  test('trimmed, it shows the same moments without the ones trimmed off', () => {
    for (const n of [1, 7, was.length - 1]) {
      expect(moments(start(entry, n)), `start ${n}`).toEqual(was.slice(n))
      expect(moments(end(entry, -n)), `end ${n}`).toEqual(was.slice(0, -n))
    }
  })
  test('split, its two halves show what it did, Frame for Frame', () => {
    for (const n of [1, 5, was.length - 1]) {
      const halves = split(entry, TOTAL, FPS, n)!
      expect(halves).toHaveLength(2)
      expect(moments(...halves), String(n)).toEqual(was)
      expect(moments(halves[0]), String(n)).toEqual(was.slice(0, n))
    }
    expect(split(entry, TOTAL, FPS, 0)).toBeUndefined()
    expect(split(entry, TOTAL, FPS, was.length)).toBeUndefined()
  })
})

test('it goes from the start of its Scene to its end, and keeps one Frame', () => {
  const cut = { file: 'a.html', from: 0.5, to: 1.5 }
  expect(reach(cut, TOTAL, FPS, 'start')).toEqual({ least: -15, most: 29 })
  expect(reach(cut, TOTAL, FPS, 'end')).toEqual({ least: -29, most: 15 })
  expect(reach('a.html', TOTAL, FPS, 'end')).toEqual({ least: -59, most: 0 })
  expect(moments(start(cut, 500))).toHaveLength(1)
  expect(moments(end(cut, -500))).toHaveLength(1)
  // Between two Frames: the last step out is a short one, and stops at the very start.
  expect(start({ file: 'a.html', from: 0.05 }, -9)).toBe('a.html')
})

test('all of it pulled out again, it is the plain name it was; the end then follows its Scene', () => {
  expect(start(start('a.html', 12), -12)).toBe('a.html')
  expect(end(end('a.html', -12), 12)).toBe('a.html')
  expect(end({ file: 'a.html', from: 0.5, to: 1 }, 99)).toEqual({ file: 'a.html', from: 0.5 })
})

test('its other settings stay, and the join stays with the first half', () => {
  const join = { kind: 'fade' as const, length: 0.2 }
  expect(start({ file: 'a.html', speed: 2, join }, 3)).toEqual({ file: 'a.html', from: 0.2, speed: 2, join })
  expect(split({ file: 'a.html', join }, TOTAL, FPS, 30)).toEqual([{ file: 'a.html', to: 1, join }, { file: 'a.html', from: 1 }])
})

test('a hold gets longer or shorter from either end, as long as asked for, and keeps its moment', () => {
  const hold = { file: 'a.html', hold: 1.2, length: 0.5 }
  expect(start(hold, 6)).toEqual({ ...hold, length: 0.3 })
  expect(end(hold, 45)).toEqual({ ...hold, length: 2 })
  expect(reach(hold, TOTAL, FPS, 'end')).toEqual({ least: -14, most: Infinity })
  expect(split(hold, TOTAL, FPS, 6)).toEqual([{ ...hold, length: 0.2 }, { ...hold, length: 0.3 }])
})

test('a Strip its Scene got too short for can be pulled back into it, and its written end stays until that end is moved', () => {
  expect(moments(start({ file: 'a.html', from: 2.5 }, -10))).toHaveLength(11)
  expect(start({ file: 'a.html', from: 1, to: 3 }, 3)).toEqual({ file: 'a.html', from: 1.1, to: 3 })
  expect(moments(end({ file: 'a.html', from: 1, to: 3 }, -3))).toHaveLength(27)
})

test('what follows moves with the film: from the edit on, never before it', () => {
  expect(followed([0, 0.9, 1, 1.4, 3], { at: 1, by: 0.5 })).toEqual([0, 0.9, 1.5, 1.9, 3.5])
  expect(followed([0, 0.9, 1, 1.2, 1.5, 3], { at: 1, by: -0.5 })).toEqual([0, 0.9, 1, 1, 1, 2.5]) // inside what was taken out: at the cut
})

test('a drag that began before a save sets its own end only', () => {
  const like = trimmed('a.html', TOTAL, FPS, 'start', 6)
  expect(withEdge({ file: 'a.html', to: 1.5, speed: 2 }, like, 'start')).toEqual({ file: 'a.html', from: 0.2, to: 1.5, speed: 2 })
  expect(withEdge({ file: 'a.html', from: 0.3 }, trimmed({ file: 'a.html', from: 0.3 }, TOTAL, FPS, 'start', -99), 'start')).toEqual({ file: 'a.html' })
  expect(withEdge({ file: 'a.html', to: 0.1 }, like, 'start')).toBeUndefined()
  expect(withEdge({ file: 'a.html', hold: 1, length: 1 }, like, 'start')).toBeUndefined()
})
