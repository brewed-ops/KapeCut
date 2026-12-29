import { expect, test } from 'vitest'
import { copied, keepsLocked, moved, nearestCut, placed, removed, type Film } from './film-edits'
import { only, toggled } from './selection'

const sound = (file: string, start: number, more = {}) => ({ file, start, volume: 1, ...more })
const cut = { file: 'b.html', from: 0.5 }
const film: Film = { scenes: ['a.html', cut, 'c.html'], audio: [sound('x.wav', 0.5), sound('y.wav', 2, { volume: 0.3 })] }
const rows = [{ start: 0, end: 1 }, { start: 1, end: 1.5 }, { start: 1.5, end: 3 }]

test('removing takes out what is picked, only the lists it is in change, and the sounds stay where they are', () => {
  expect(removed(film, only('strip', 1))).toEqual({ scenes: ['a.html', 'c.html'] })
  expect(removed(film, toggled(only('strip', 0), 'sound', 1))).toEqual({ scenes: [cut, 'c.html'], audio: [film.audio[0]] })
})

test('sounds land with the first of them at the time asked for, the others as far from it as they were', () => {
  const clip = copied(film, toggled(only('sound', 1), 'sound', 0), rows)
  const { change, selected } = placed(film, clip, { index: 0, time: 1 })
  expect(change).toEqual({ audio: [...film.audio, sound('x.wav', 1), sound('y.wav', 2.5, { volume: 0.3 })] })
  expect(selected).toMatchObject({ strip: [], sound: [2, 3] })
})

test('Strips go in at the cut, whole, and are what is picked after; a sound copied with them keeps its distance to them', () => {
  const clip = copied(film, toggled(toggled(only('strip', 1), 'strip', 2), 'sound', 1), rows)
  const { change, selected } = placed(film, clip, { index: 1, time: 1 })
  expect(change).toEqual({ scenes: ['a.html', cut, 'c.html', cut, 'c.html'], audio: [...film.audio, sound('y.wav', 2, { volume: 0.3 })] })
  expect(selected).toMatchObject({ strip: [1, 2], sound: [2] })
})

test('a sound that began before its Strip never lands before the film starts, and the distances between sounds hold', () => {
  const clip = copied(film, toggled(toggled(only('strip', 2), 'sound', 0), 'sound', 1), rows)
  expect(placed(film, clip, { index: 0, time: 0 }).change.audio!.slice(2).map((a) => a.start)).toEqual([0, 1.5])
})

test('moving sounds: the one that leads goes exactly there, the rest go along, and none goes before the start', () => {
  expect(moved(film, [0, 1], 1, 2 + 1 / 30)!.map((a) => a.start)).toEqual([0.533333, 2 + 1 / 30])
  expect(moved(film, [1], 1, 0)!.map((a) => a.start)).toEqual([0.5, 0])
  expect(moved(film, [0, 1], 1, 0)!.map((a) => a.start)).toEqual([0, 1.5])
  expect(moved(film, [0, 1], 0, 0.5)).toBeUndefined()
})

test('the cut nearest to a time: both ends of the film count', () => {
  expect([0, 0.4, 0.6, 1.2, 1.3, 2.9].map((t) => nearestCut(rows, t))).toEqual([{ index: 0, time: 0 }, { index: 0, time: 0 }, { index: 1, time: 1 }, { index: 1, time: 1 }, { index: 2, time: 1.5 }, { index: 3, time: 3 }])
})

test('a locked sound is still there, as it was: moved, changed or gone it is not; a copy of it is free', () => {
  const locked = { file: 'a.wav', start: 1, volume: 1, locked: true }
  const other = { file: 'b.wav', start: 2, volume: 1 }
  expect(keepsLocked([locked, other], [{ ...locked }])).toBe(true)
  expect(keepsLocked([locked, other], [other, locked, other])).toBe(true)
  for (const after of [[], [{ ...locked, start: 2 }], [{ ...locked, volume: 0.5 }], [{ file: 'a.wav', start: 1, volume: 1 }]]) expect(keepsLocked([locked], after)).toBe(false)
  expect(keepsLocked([locked, locked], [locked])).toBe(false)
  expect(copied({ scenes: [], audio: [locked] }, { strip: [], sound: [0] }, []).audio).toEqual([{ file: 'a.wav', start: 0, volume: 1 }])
})
