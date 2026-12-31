import { expect, it } from 'vitest'
import { boxFor, moveOf } from '../renderer/by-hand/place'
import { swapEdits, swapEntry, swapVoice } from './swap'

const FILM = { w: 1080, h: 1920 }
const was = { w: 1920, h: 1080, seconds: 10, photo: false }
const mine = { file: 'new.mp4', width: 1080, height: 1920, seconds: 8 }

it('is as long as the one before, from the same moment on, as far as it goes', () => {
  expect(swapEntry({ file: 'a.html', from: 2, to: 5, speed: 1.5, join: { kind: 'fade', length: 0.4 } }, was, mine, 'new.html')).toEqual({ entry: { file: 'new.html', from: 2, to: 5, speed: 1.5, join: { kind: 'fade', length: 0.4 } }, by: 0 })
  expect(swapEntry({ file: 'a.html', from: 6, to: 9 }, was, mine, 'new.html').entry).toEqual({ file: 'new.html', from: 5 }) // its last three seconds
  expect(swapEntry('a.html', was, mine, 'new.html')).toEqual({ entry: 'new.html', by: -2 }) // shorter
  expect(swapEntry('a.html', was, { ...mine, seconds: 0 }, 'new.html')).toEqual({ entry: { file: 'new.html', to: 10 }, by: 0 }) // a photo
  expect(swapEntry({ file: 'a.html', to: 4 }, { ...was, photo: true, seconds: 600 }, mine, 'new.html')).toEqual({ entry: { file: 'new.html', to: 4 }, by: 0 })
})

it('has each effect on the moment of the Strip it was on', () => {
  const blur = { kind: 'blur' as const }
  const old = { file: 'a.html', from: 6, to: 9, effects: [{ ...blur, from: 6, to: 7 }, { ...blur, from: 8.5 }, { ...blur, to: 8 }, { ...blur, from: 1, to: 2 }] }
  const moved = [{ ...blur, from: 0, to: 1 }, { ...blur, from: 2.5 }, { ...blur, to: 2 }] // the last showed nowhere
  expect(swapEntry(old, was, { ...mine, seconds: 3 }, 'new.html').entry).toEqual({ file: 'new.html', effects: moved })
  expect(swapEntry(old, was, { ...mine, seconds: 0 }, 'new.html').entry).toEqual({ file: 'new.html', to: 3, effects: moved }) // a photo
  expect(swapEntry(old, was, { ...mine, seconds: 2 }, 'new.html')).toEqual({ entry: { file: 'new.html', effects: [moved[0], moved[2]] }, by: -1 }) // a shorter one has no room for one near the end
  expect(swapEntry({ ...old, from: 2, to: 5, effects: [{ ...blur, from: 2, to: 3 }] }, was, mine, 'new.html').entry).toMatchObject({ from: 2, effects: [{ ...blur, from: 2, to: 3 }] })
})

it('has its own voice, as loud as the one before, whose own goes when nothing plays it any more', () => {
  const song = { file: 'song.mp3', start: 0, volume: 1 }
  const old = { file: 'a.flac', scene: 'a.html', part: 'clip', start: 0, volume: 0.4, muted: true, soft: true }
  const next = { ...old, file: 'new.flac', scene: 'new.html' }
  expect(swapVoice([old, song], 'a.html', 'new.html', 'new.flac', false)).toEqual([song, next])
  expect(swapVoice([old, song], 'a.html', 'new.html', 'new.flac', true)).toEqual([old, song, next])
  expect(swapVoice([old, song], 'a.html', 'new.html', undefined, false)).toEqual([song])
  // One that was split goes whole.
  expect(swapVoice([{ ...old, to: 2 }, song, { ...old, start: 2, from: 2 }], 'a.html', 'new.html', 'new.flac', false)).toEqual([song, next])
})

it('fills the film as the one before did, at its own shape, and keeps the rest of what was changed', () => {
  const clip = { w: 1080, h: 1920 }
  expect(swapEdits(undefined, was, mine, FILM)).toBeUndefined()
  // Only seen closer: how it lies is its own page's to say.
  expect(swapEdits({ clip: { zoom: 2 } }, was, mine, FILM)).toEqual({ clip: { zoom: 2 } })
  const filled = { ...boxFor('fill', was, FILM), opacity: 0.5 }
  expect(swapEdits({ clip: filled }, was, mine, FILM)!.clip).toEqual({ ...boxFor('fill', clip, FILM), turn: 0, opacity: 0.5 })
  // A slow move goes on, and a photo's Part has another name.
  const moving = swapEdits({ clip: moveOf('in', boxFor('fit', was, FILM), FILM), ground: { opacity: 0 } }, was, { ...mine, seconds: 0 }, FILM)!
  expect(moving).toEqual({ ground: { opacity: 0 }, photo: { ...moveOf('in', boxFor('fill', clip, FILM), FILM), turn: 0 } })
  // One put somewhere by hand stays there.
  expect(swapEdits({ clip: { x: 10, y: 20, w: 300, h: 300 } }, was, mine, FILM)).toEqual({ clip: { x: 10, y: 20, w: 300, h: 300 } })
})
