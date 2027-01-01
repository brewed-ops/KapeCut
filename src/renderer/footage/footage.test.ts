import { expect, test } from 'vitest'
import { progressSays, takenSays, muchSays, type Clip, type Taken } from './footage'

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

test('before Start: a few clips need no word, of many it says what KapeCut looks at and what it does not', () => {
  const of = (count: number, seconds = 5) => Array.from({ length: count }, () => ({ seconds }))
  expect(muchSays(of(12))).toBe('')
  expect(muchSays(of(13))).toBe('KapeCut first looks through all 13 clips on this computer, in a few minutes. Your AI then gets small pictures from all of them.')
  expect(muchSays(of(1, 1200))).toBe('KapeCut first looks through your clip on this computer, in a few minutes. Your AI then gets small pictures from it.')
  expect(muchSays(of(320))).toBe('KapeCut first looks through your first 300 clips on this computer, in a few minutes. Your AI then gets small pictures from all of them. More than 300 clips or 3 hours is too much for one film: of the last 20 it only knows the name and the length.')
  expect(muchSays(of(4, 3600))).toMatch(/your first 3 clips .* of the last one it only knows the name and the length\.$/)
})

test('progress names the clip, and which of how many', () => {
  expect(progressSays({ name: 'beach.mp4', at: 1, of: 1, done: 0.4 })).toBe('Copying beach.mp4')
  expect(progressSays({ name: 'beach.mp4', at: 2, of: 5, done: 0.4 })).toBe('Copying 2 of 5: beach.mp4')
  expect(progressSays({ name: 'beach.mov', at: 2, of: 5, done: 0.4, making: true })).toBe('Making ready 2 of 5: beach.mov. This takes longer')
})
