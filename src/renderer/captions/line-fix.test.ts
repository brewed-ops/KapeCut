import { expect, test } from 'vitest'
import { captionLines, captionParts, readStyle, type Heard } from './captions'
import { dropped, joined, splitAt, splitPlace } from './line-fix'

const VOICE = 'footage/talk.voice.flac'
const words = { [VOICE]: ['Good', 'morning.', 'This', 'is', 'a', 'shop.'].map((w, i) => [w, i * 0.4 + 0.2, i * 0.4 + 0.5]) as Heard }
const lines = (captions: object) => captionLines({ file: 'talk.html', audio: [{ file: VOICE, scene: 'talk.html', start: 0 }], words, size: { w: 1080, h: 1920 }, platforms: [], captions })
const texts = (captions: object) => lines(captions).map((l) => l.text)

test('a line is split, joined with the next and taken out, and the others keep their ids', () => {
  const [one, two] = lines({})
  expect(texts({})).toEqual(['Good morning.', 'This is a shop.'])
  const split = splitAt({}, two.of, 2)
  expect(texts({ lines: split })).toEqual(['Good morning.', 'This is', 'a shop.'])
  expect(lines({ lines: split }).map((l) => l.id).slice(0, 2)).toEqual([one.id, two.id])
  const [, a, b] = lines({ lines: split })
  expect(texts({ lines: joined(split, a.of, b.of)! })).toEqual(['Good morning.', 'This is a shop.'])
  expect(texts({ lines: joined({}, one.of, two.of)! })).toEqual(['Good morning. This is a shop.'])
  expect(texts({ lines: dropped(split, a.of) })).toEqual(['Good morning.', 'a shop.'])
  expect(joined({}, one.of, { ...two.of, voice: 'other.wav' })).toBeNull()
})
test('a split goes where the caret is, else in the middle, also in words written anew', () => {
  expect(splitPlace('This is a shop.', 5, 4)).toEqual({ texts: ['This', 'is a shop.'], at: 1 })
  expect(splitPlace('This is a shop.', null, 4)).toMatchObject({ at: 2 })
  expect(splitPlace('This is a shop.', 0, 4)).toMatchObject({ at: 2 })
  expect(splitPlace('Hello', 2, 1)).toBeUndefined()
  expect(splitPlace('one two three four five six', 100, 3)).toMatchObject({ texts: ['one two three', 'four five six'], at: 2 })
})
test('a look brings its own font, size and colours, the user\'s go over them, and without a look nothing is new', () => {
  const size = (captions: object) => captionParts({ file: 'talk.html', audio: [{ file: VOICE, scene: 'talk.html', start: 0 }], words, size: { w: 1080, h: 1920 }, platforms: [], captions })[0]
  expect(size({})).not.toHaveProperty('look')
  expect(size({})).not.toHaveProperty('of')
  expect(size({ look: 'big' })).toMatchObject({ look: 'big', font: 'League Gothic', accent: '#ffd23f' })
  expect(size({ look: 'big' }).size).toBeGreaterThan(size({}).size * 1.5)
  expect(size({ look: 'outline', color: '#111', ground: '#ffffff', size: 2 })).toMatchObject({ color: '#111111', ground: '#ffffff' })
  expect(size({ look: 'smoke' })).toEqual(size({}))
  expect(readStyle({ look: 'box', ground: '#ffffff' })!.color).toBe('#000000') // on a box it has to read
  expect(readStyle({ size: 99 })!.scale).toBe(2)
})
test('what somebody else wrote there does no harm', () => {
  for (const bad of [5, [], { [VOICE]: 5 }, { [VOICE]: { breaks: [], gone: 'x' } }, { [VOICE]: { breaks: { 200: 'yes' } } }]) expect(texts({ lines: bad })).toEqual(['Good morning.', 'This is a shop.'])
})
