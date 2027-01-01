import { expect, test } from 'vitest'
import { progressSays, takenSays, unseenSays, type Clip, type Taken } from './footage'

const clip = (name: string): Clip => ({ file: `footage/${name}`, voice: null, name, seconds: 1, width: 1, height: 1 })
const taken = (o: Partial<Taken>): Taken => ({ added: [], already: [], refused: [], stopped: false, ...o })

test('what came of adding clips is said in a few words, each refused one with its reason', () => {
  expect(takenSays(taken({ added: [clip('beach.mp4')] }))).toBe('Added beach.mp4')
  expect(takenSays(taken({ added: ['a', 'b', 'c', 'd'].map(clip) }))).toBe('Added 4 clips')
  expect(takenSays(taken({ added: [clip('a.mp4'), clip('b.mp4')], refused: [{ name: 'c.mp4', why: 'it is empty' }, { name: 'd.jpg', why: 'it is a picture, not a video' }] })))
    .toBe('Added 2 clips. Not added: c.mp4: it is empty; d.jpg: it is a picture, not a video')
  expect(takenSays(taken({ already: [clip('a.mp4')] }))).toBe('a.mp4 is in the Project already')
  expect(takenSays(taken({ already: ['a', 'b'].map(clip) }))).toBe('2 clips are in the Project already')
  expect(takenSays(taken({ stopped: true }))).toBe('Stopped. Nothing was added')
  expect(takenSays(taken({ added: [clip('a.mp4')], stopped: true }))).toBe('Stopped. Added a.mp4')
})

test('a clip that came in without its sound is named, also when there are many', () => {
  const quiet = (...names: string[]) => names.map((name) => ({ name, part: false }))
  expect(takenSays(taken({ added: [clip('a.mp4')], unheard: quiet('a.mp4') }))).toBe('Added a.mp4. a.mp4 came in without sound, as KapeCut cannot read its sound')
  expect(takenSays(taken({ added: ['a', 'b', 'c', 'd'].map(clip), unheard: quiet('a', 'b', 'c', 'd') }))).toBe('Added 4 clips. 4 clips came in without sound, as KapeCut cannot read theirs')
  expect(takenSays(taken({ added: [clip('a.mp4')], unheard: [{ name: 'a.mp4', part: true }] }))).toBe('Added a.mp4. Parts of the sound of a.mp4 are missing, as the file is damaged there')
})

test('with more clips than the AI gets pictures of, the user is told', () => {
  expect(unseenSays(12)).toBe('')
  expect(unseenSays(13)).toBe('Your AI sees pictures of your first 12 clips. Of the last one it knows the name, the length, and the words if KapeCut hears your clips.')
  expect(unseenSays(30)).toBe('Your AI sees pictures of your first 12 clips. Of the other 18 it knows the name, the length, and the words if KapeCut hears your clips.')
})

test('progress names the clip, and which of how many', () => {
  expect(progressSays({ name: 'beach.mp4', at: 1, of: 1, done: 0.4 })).toBe('Copying beach.mp4')
  expect(progressSays({ name: 'beach.mp4', at: 2, of: 5, done: 0.4 })).toBe('Copying 2 of 5: beach.mp4')
  expect(progressSays({ name: 'beach.mov', at: 2, of: 5, done: 0.4, making: true })).toBe('Making ready 2 of 5: beach.mov. This takes longer')
})
