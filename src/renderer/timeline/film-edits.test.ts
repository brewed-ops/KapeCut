import { expect, test } from 'vitest'
import { copied, edited, keepsLocked, moved, nearestCut, placed, removed, type Film } from './film-edits'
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
  expect(copied({ scenes: [], audio: [locked] }, only('sound', 0), []).audio).toEqual([{ file: 'a.wav', start: 0, volume: 1 }])
})

test('a locked sound does not follow the Scenes; the others and the markers do', () => {
  const locked = sound('a.wav', 2, { locked: true })
  const on: Film = { scenes: ['a.html'], audio: [locked, sound('b.wav', 2)], markers: [{ time: 2 }], soundFollows: true }
  expect(edited(on, [{ at: 0, by: 1 }], () => ({}))).toEqual({ audio: [locked, sound('b.wav', 3)], markers: [{ time: 3 }] })
  expect(edited({ ...on, audio: [locked], markers: [] }, [{ at: 0, by: 1 }], () => ({}))).toEqual({})
})

test('sounds and markers stay where they are, or follow what was put in and taken out before them; what the edit adds stays put', () => {
  const marked: Film = { ...film, markers: [{ time: 0.2 }, { time: 2.5, name: 'end' }] }
  const cuts = [{ at: 1.5, by: -1.5 }, { at: 0, by: -1 }] // the third Strip and the first
  const without = (f: Film) => removed(f, toggled(only('strip', 0), 'strip', 2))
  expect(edited(marked, cuts, without)).toEqual({ scenes: [cut] })
  const on = { ...marked, soundFollows: true }
  expect(edited(on, cuts, without)).toEqual({ scenes: [cut], audio: [sound('x.wav', 0), sound('y.wav', 0.5, { volume: 0.3 })], markers: [{ time: 0 }, { time: 0.5, name: 'end' }] })
  const clip = { scenes: ['d.html'], audio: [sound('z.wav', 0.1)] }
  expect(edited(on, [{ at: 1, by: 2 }], (f) => placed(f, clip, { index: 1, time: 1 }).change)).toEqual({
    scenes: ['a.html', 'd.html', cut, 'c.html'], audio: [sound('x.wav', 0.5), sound('y.wav', 4, { volume: 0.3 }), sound('z.wav', 1.1)], markers: [{ time: 0.2 }, { time: 4.5, name: 'end' }],
  })
  expect(edited(on, [{ at: 9, by: 1 }], (f) => ({ scenes: f.scenes }))).toEqual({ scenes: film.scenes }) // nothing that late: not written
})

test('a clip\'s voice is not moved after the Scenes and not copied: it goes where its picture goes by itself (ADR 0017)', () => {
  const voice = sound('me.flac', 1, { scene: 'a.html', from: 10 })
  const on: Film = { scenes: ['b.html', 'a.html'], audio: [voice, sound('b.wav', 2)], soundFollows: true }
  expect(edited(on, [{ at: 0, by: 1 }], () => ({}))).toEqual({ audio: [voice, sound('b.wav', 3)] })
  expect(copied(on, toggled(toggled(only('strip', 1), 'sound', 0), 'sound', 1), [{ start: 0, end: 1 }, { start: 1, end: 2 }])).toEqual({ scenes: ['a.html'], audio: [sound('b.wav', 1)] })
})

test('effects over the film go along with the Scenes when the sounds do, and one whose time is gone goes', () => {
  const effects = [{ id: 'e1', kind: 'grain' as const, start: 1, end: 5 }, { id: 'e2', kind: 'blur' as const, start: 2.2, end: 2.8 }, { id: 'e3', kind: 'glow' as const, start: 6, end: 7 }]
  const film: Film = { scenes: ['a.html'], audio: [], effects, soundFollows: true }
  const cut = (f: Film) => edited(f, [{ at: 2, by: -1 }], () => ({ scenes: ['a.html'] })).effects
  expect(cut(film)).toEqual([{ ...effects[0], end: 4 }, { ...effects[2], start: 5, end: 6 }])
  expect(cut({ ...film, soundFollows: false })).toBeUndefined()
  expect(edited(film, [{ at: 9, by: 1 }], () => ({})).effects).toBeUndefined()
})
