import { expect, it } from 'vitest'
import type { Lost } from '../../main/hand-wins'
import { lostLines } from './hand-lost'

it('says which hand edits are gone, each thing once, in plain words', () => {
  const lost: Lost[] = [
    { kind: 'scene', name: 'scene-2.html', what: ['from', 'to'] },
    { kind: 'scene', name: 'scene-2.html', what: 'dropped' },
    { kind: 'scene', name: 'old.html', what: 'back' },
    { kind: 'scene', name: 'gone.html', what: 'dropped', gone: true },
    { kind: 'sound', name: 'music.mp3', what: ['start', 'fadeIn', 'fadeOut'] },
    { kind: 'marker', name: '', what: 'dropped' },
    { kind: 'effect', name: 'Shake', what: ['amount', 'end'] },
    { kind: 'part', name: 'headline', in: 'scene-1.html', what: ['x', 'y', 'color'] },
    { kind: 'film', name: 'captions', what: ['look', 'color'] },
    { kind: 'film', name: 'platforms', what: ['platforms'] },
    { kind: 'film', name: 'name', what: 'dropped' },
  ]
  expect(lostLines(lost)).toEqual([
    'scene-2.html (start, end, taken out)',
    'old.html (in the film again)',
    'gone.html (taken out, its file is gone)',
    'music.mp3 (place, fades)',
    'a marker (taken out)',
    'Shake (strength, end)',
    'headline in scene-1.html (place, colour)',
    'the captions (look, colour)',
    'where you post it (changed)',
    'the name of the film (taken out)',
  ])
})

it('has a word for a setting that came later', () => {
  expect(lostLines([{ kind: 'sound', name: 'a.mp3', what: ['stereoWidth'] }])).toEqual(['a.mp3 (stereo width)'])
})
