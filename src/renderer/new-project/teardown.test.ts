import { expect, test } from 'vitest'
import type { Moment, Teardown } from '../../main/study/shape'
import { barSays, foundSays, NO_STUDY, notSure, shareOf, timeSays, type Study } from './teardown'

const moment = (n: number, more: Partial<Moment> = {}): Moment => ({
  n, from: n - 1, to: n, shot: { label: '', says: '' }, camera: { move: 'still', label: '', says: '', state: 'still', moves: [], shake: null }, type: { label: '', says: '' },
  layout: '', light: '', sound: { label: '', hits: [] }, transition: { how: 'cut', seconds: 0, says: '' }, cuts: [], moves: [], rests: [], colors: [], happens: '', unsure: [], ...more,
})
const teardown = (moments: Moment[], more: Partial<Teardown> = {}): Teardown => ({
  version: 1, key: 'k', video: { seconds: 4, width: 9, height: 16, fps: 30, sound: true }, cuts: [], pace: { cutsPerMinute: 0, shortest: 1, middle: 1, longest: 1 }, of: 4, done: false, moments, ...more,
})
const at = (more: Partial<Study>): Study => ({ ...NO_STUDY, working: true, ...more })

test('from the first Frame to the last moment the bar only goes forward, and there is always a word beside it', () => {
  const frames = { done: 120, of: 120 }
  const steps = [
    at({ at: 'measuring' }),
    at({ at: 'measuring', frames: { done: 60, of: 120 } }),
    at({ at: 'measuring', frames }),
    at({ at: 'describing', frames, of: 4, teardown: teardown([]) }),
    at({ at: 'describing', frames, of: 4, looking: 1, teardown: teardown([]) }),
    at({ at: 'describing', frames, of: 4, teardown: teardown([moment(1), moment(2)]) }),
    at({ at: 'done', working: false, frames, of: 4, teardown: teardown([1, 2, 3, 4].map((n) => moment(n)), { done: true }) }),
  ]
  const shares = steps.map(shareOf)
  expect(shares).toEqual([0, 0.125, 0.25, 0.25, 0.25, 0.625, 1])
  expect(steps.map((s) => barSays(s, 'Claude'))).toEqual([
    'Opening your video',
    'Looking at every frame, 60 of 120',
    'Looking at every frame, 120 of 120',
    'Claude is about to look at 4 moments',
    'Describing what happens, 0 of 4 moments',
    'Describing what happens, 2 of 4 moments',
    '1 shot found',
  ])
  expect(barSays({ ...steps[5], working: false }, 'Claude')).toBe('2 of 4 moments described')
})

test('what was found is counted once, and nothing is said of what is not there', () => {
  const push = { way: 'push in' as const, from: 0.5, to: 2.5, size: '1.2 times closer', small: false, curve: null }
  const camera = { ...moment(1).camera, state: 'moves' as const, moves: [push] }
  const text = { id: 1, way: 'in' as const, how: 'slides', from: 0.2, seconds: 0.4, curve: null, box: [0, 0, 1, 1], by: {}, is: 'text' as const, what: '', does: '' }
  // The one push runs on through the second moment.
  const two = [moment(1, { camera, moves: [text, text], sound: { label: '', hits: [{ at: 0.2, db: -9 }] } }), moment(2, { camera })]
  expect(foundSays(teardown(two, { cuts: [1] }))).toBe('2 shots, 1 camera move, 2 text moves and 1 sound found')
  expect(foundSays(teardown([moment(1)]))).toBe('1 shot found')
})

test('a moment that is not certain says so in plain words', () => {
  expect(notSure(moment(1))).toBe('')
  expect(notSure(moment(1, { unsure: ['camera', 'begins'] }))).toBe('What the camera does here is not certain. How this moment begins is not certain.')
  expect(timeSays({ from: 0, to: 5.372 })).toBe('0.0 - 5.4s')
})
