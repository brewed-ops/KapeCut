import { expect, it } from 'vitest'
import type { Moment, Teardown } from '../study/shape'
import { cutsOff, digestOf, planOf } from './plan'

const moment = (n: number, from: number, to: number, how: Moment['transition']['how'] = 'cut', more: Partial<Moment> = {}): Moment => ({
  n, from, to, shot: { label: `Shot ${n}`, says: 's' }, camera: { move: 'push in', label: 'Push in', says: '', state: 'moves', moves: [{ way: 'push in', from: from + 0.5, to: from + 1, size: '1.2 times closer', small: false, curve: 'in-out-3' }], shake: null },
  type: { label: 'Big words', says: '' }, layout: '', light: '', sound: { label: '1 hit', hits: [{ at: from + 0.25, db: -8 }] }, transition: { how, seconds: how === 'dissolve' ? 0.5 : 0, says: '' }, cuts: [], moves: [], rests: [], colors: [], happens: `It is ${n}`, unsure: [], ...more,
})
const teardown = (moments: Moment[], cuts: number[]): Teardown => ({ version: 1, key: 'k', video: { seconds: moments.at(-1)!.to, width: 540, height: 960, fps: 30, sound: true }, cuts, pace: { cutsPerMinute: 1, shortest: 1, middle: 1, longest: 1 }, of: moments.length, done: true, moments })

it('gives each shot a Scene of whole Frames, so the cuts add up to those of the video', () => {
  const plan = planOf(teardown([moment(1, 0, 3, 'start'), moment(2, 3, 5.767), moment(3, 5.767, 9, 'dissolve')], [3, 5.767]), 30)
  expect(plan.map((s) => [s.from, s.frames, s.moments])).toEqual([[0, 90, [1]], [3, 83, [2]], [5.7667, 97, [3]]])
  for (const s of plan) expect(Math.ceil(s.seconds * 30 - 1e-6)).toBe(s.frames) // as KapeCut counts a Scene's Frames
  expect(plan[2].join).toEqual({ kind: 'fade', length: 0.5 })
  expect(plan[1].join).toBeUndefined()
})
it('a moment with no cut goes in the Scene of its shot; quick cuts share one and keep their times in it', () => {
  const plan = planOf(teardown([moment(1, 0, 4, 'start'), moment(2, 4, 8, 'goes on'), moment(3, 8, 8.3), moment(4, 8.3, 8.6), moment(5, 8.6, 11)], [8, 8.3, 8.6]), 30)
  expect(plan.map((s) => [s.moments, s.cuts])).toEqual([[[1, 2], []], [[3, 4, 5], [0.3, 0.6]]])
})
it('never makes more than 14 Scenes, and loses no cut', () => {
  const many = Array.from({ length: 60 }, (_, i) => moment(i + 1, i, i + 1, i ? 'cut' : 'start'))
  const plan = planOf(teardown(many, many.slice(1).map((m) => m.from)), 30)
  expect(plan.length).toBe(14)
  expect(plan.reduce((n, s) => n + 1 + s.cuts.length, 0)).toBe(60)
})
it('tells the times of a Scene from its own start', () => {
  const t = teardown([moment(1, 0, 3, 'start'), moment(2, 3, 6)], [3])
  const [, second] = digestOf(t, planOf(t, 30)).scenes
  expect(second.moments[0].camera.moves[0]).toMatchObject({ from: 0.5, to: 1 })
  expect(second.moments[0].sound.hits[0].at).toBe(0.25)
  expect(second.total).toBe(3)
})
it('says which cuts of a film are more than 2 Frames off, and which are missing', () => {
  const plan = planOf(teardown([moment(1, 0, 3, 'start'), moment(2, 3, 6), moment(3, 6, 9)], [3, 6]), 30)
  expect(cutsOff(plan, [92, 180], 30)).toEqual([])
  expect(cutsOff(plan, [93, 180], 30)).toEqual([{ at: 3, off: 3 }])
  expect(cutsOff(plan, [90], 30)).toEqual([{ at: 6, off: null }])
})
