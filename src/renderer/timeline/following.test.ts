import { expect, it } from 'vitest'
import { edited } from './film-edits'
import { followed, following, type InTime } from './following'

const words = (from: number, to: number, more = {}) => ({ id: 'words-1', kind: 'words' as const, text: 'Hi', from, to, x: 0, y: 0, w: 10, h: 10, ...more })
const clip = (from: number, to: number) => ({ id: 'clip-1', kind: 'clip' as const, file: 'v.mp4', from, to, x: 0, y: 0, w: 10, h: 10 })
const film = (from: number, to: number): Required<InTime> => ({
  audio: [{ file: 'v.voice.flac', start: from, volume: 1 }],
  markers: [{ time: from }],
  effects: [{ kind: 'blur', start: from, end: to }],
  over: [words(from, to), clip(from, to)],
})
/** Where each of them is after a shift, one line for each. */
const after = (from: number, to: number, ...shifts: { at: number; by: number }[]) => {
  const now = { ...film(from, to), ...following(film(from, to), shifts) }
  return { sound: now.audio[0].start, marker: now.markers[0].time, effect: now.effects.map((e) => [e.start, e.end])[0], words: [now.over[0].from, now.over[0].to], clip: [now.over[1].from, now.over[1].to] }
}

it('moves with the film from the edit on, never before it', () => {
  expect(followed([0, 0.9, 1, 1.4, 3], { at: 1, by: 0.5 })).toEqual([0, 0.9, 1.5, 1.9, 3.5])
  expect(followed([0, 0.9, 1, 1.2, 1.5, 3], { at: 1, by: -0.5 })).toEqual([0, 0.9, 1, 1, 1, 2.5]) // inside what was taken out: at the cut
})

it.each([
  ['a Scene before them is taken out', { at: 0, by: -2 }, { sound: 3, marker: 3, effect: [3, 7], words: [3, 7], clip: [3, 7] }],
  ['one before them is put in', { at: 5, by: 2 }, { sound: 7, marker: 7, effect: [7, 11], words: [7, 11], clip: [7, 11] }],
  ['one after them goes', { at: 9, by: -2 }, { sound: 5, marker: 5, effect: [5, 9], words: [5, 9], clip: [5, 9] }],
  ['a Scene is put in right after them', { at: 9, by: 2 }, { sound: 5, marker: 5, effect: [5, 9], words: [5, 9], clip: [5, 9] }],
  ['one is put in under them', { at: 7, by: 2 }, { sound: 5, marker: 5, effect: [5, 11], words: [5, 11], clip: [5, 9] }],
  // What lies over a cut gets shorter with the film; a clip is as long as its sound.
  ['a part under them goes', { at: 6, by: -1 }, { sound: 5, marker: 5, effect: [5, 8], words: [5, 8], clip: [5, 9] }],
  ['their beginning goes', { at: 4, by: -2 }, { sound: 4, marker: 4, effect: [4, 7], words: [4, 7], clip: [4, 8] }],
  // Nobody's words go because the Scene under them did.
  ['all that is under them goes', { at: 5, by: -4 }, { sound: 5, marker: 5, effect: undefined, words: [5, 9], clip: [5, 9] }],
])('all that is in Project time goes along when %s', (_, shift, wanted) => {
  expect(after(5, 9, shift)).toEqual(wanted)
})

it('takes several shifts, the last in the film first, and gives back only what moved', () => {
  expect(after(5, 9, { at: 10, by: 1 }, { at: 2, by: -1 }, { at: 0, by: -1 })).toMatchObject({ sound: 3, words: [3, 7], clip: [3, 7] })
  expect(following(film(5, 9), [{ at: 9, by: 1 }, { at: 0, by: 0 }])).toEqual({})
  expect(following({ over: [{ ...words(0, 1), from: undefined }] }, [{ at: 0, by: 1 }])).toEqual({}) // one no version reads
})

it('leaves a locked sound and the voice of a clip in its Scene', () => {
  const audio = [{ file: 'a.wav', start: 2, volume: 1, locked: true }, { file: 'me.flac', start: 1, volume: 1, scene: 'a.html' }]
  expect(following({ audio }, [{ at: 0, by: 1 }])).toEqual({})
})

it('moves what was set by hand from where it shows, and nothing else that was changed', () => {
  const hand = { 'words-1': { from: 6, color: '#fff' }, 'clip-1': { x: 3 }, 'gone-1': { from: 6 } }
  expect(following(film(5, 9), [{ at: 0, by: -2 }], hand).hand).toEqual({ ...hand, 'words-1': { from: 4, color: '#fff' } })
  // It was dragged to after the cut, though its entry still says before it.
  expect(following(film(1, 3), [{ at: 5, by: -2 }], { 'words-1': { from: 8, to: 10 } })).toEqual({ hand: { 'words-1': { from: 6, to: 8 } } })
  expect(following(film(1, 3), [{ at: 5, by: -2 }], { 'words-1': { color: '#fff' } })).toEqual({})
})

it('leaves points on their moment when the beginning was taken out', () => {
  const x = { points: [[0, 1], [2, 5]] as [number, number][] }
  const { over, hand } = following({ over: [words(5, 9, { x })] }, [{ at: 4, by: -2 }], { 'words-1': { y: x } })
  expect(over![0]).toMatchObject({ from: 4, to: 7, x: { points: [[-1, 1], [1, 5]] } })
  expect(hand).toEqual({ 'words-1': { y: { points: [[-1, 1], [1, 5]] } } })
})

it('goes along with an edit of the Timeline: a clip over the film and its own sound stay together', () => {
  const on = { soundFollows: true, scenes: ['a.html', 'b.html'], ...film(10, 14) }
  const next = edited(on, [{ at: 0, by: -5 }], () => ({ scenes: ['b.html'] }))
  expect(next).toMatchObject({ scenes: ['b.html'], audio: [{ start: 5 }], over: [{ from: 5, to: 9 }, { from: 5, to: 9 }], shifts: [{ at: 0, by: -5 }] })
  expect(edited({ ...on, soundFollows: false }, [{ at: 0, by: -5 }], () => ({ scenes: ['b.html'] }))).toEqual({ scenes: ['b.html'] })
})
