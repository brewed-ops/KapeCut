import { expect, test } from 'vitest'
import { captionParts, linesOfWords, readStyle, type Heard } from './captions'

const TALL = { w: 1080, h: 1920 }
/** Words of 0.3 s, one after the other. */
const said = (text: string, at = 0): Heard => text.split(' ').map((w, i) => [w, at + i * 0.3, at + (i + 1) * 0.3])
const VOICE = 'footage/talk.voice.flac'
const make = (audio: object[], words: Record<string, Heard>, more = {}) => captionParts({ file: 'talk.html', audio, words, size: TALL, platforms: ['tiktok'], captions: {}, ...more })

test('a line ends with its sentence, at a pause, and before it is too long for two rows', () => {
  const texts = (words: Heard) => linesOfWords(words, TALL).map((l) => l.map(([w]) => w).join(' '))
  expect(texts(said('Good morning. This is Lumen.'))).toEqual(['Good morning.', 'This is Lumen.'])
  expect(texts([...said('Wait for'), ...said('it here', 2)])).toEqual(['Wait for', 'it here'])
  const long = texts(said('we pour every candle by hand in a small room behind the shop and then we leave it for two days'))
  expect(long.every((l) => l.length <= 34)).toBe(true)
  expect(long.join(' ')).toBe('we pour every candle by hand in a small room behind the shop and then we leave it for two days')
  expect(Math.min(...long.map((l) => l.split(' ').length))).toBeGreaterThan(2) // none is left with one word
})

test('words stand where their voice is heard in the Scene, cut as the voice is cut', () => {
  const parts = make([{ file: VOICE, scene: './talk.html', start: 0.5, from: 10, to: 11 }], { [VOICE]: said('not heard. Hello there friend, gone now', 9.4) })
  // "not heard." is said before second 10, "gone now" after 11.
  expect(parts.map((p) => p.text)).toEqual(['Hello there friend,'])
  expect(parts[0].from).toBeCloseTo(0.5)
  expect(parts[0].words[1][0]).toBeCloseTo(0.8)
  expect(parts[0].to).toBeCloseTo(1.5) // with the voice
})

test('a line keeps its id when the voice is trimmed or moved, so a corrected word stays', () => {
  const words = { [VOICE]: said('Good morning. This is Lumen.', 3) }
  const id = (a: object) => make([{ file: VOICE, scene: 'talk.html', start: 0, ...a }], words).find((p) => p.text.endsWith('Lumen.'))!.id
  expect(id({ from: 0 })).toBe('says-talk-3600')
  expect(id({ from: 3.95, start: 2 })).toBe('says-talk-3600')
})

test('a piece of a clip used twice in a Scene has two Parts', () => {
  const parts = make([{ file: VOICE, scene: 'talk.html', start: 0 }, { file: VOICE, scene: 'talk.html', start: 4 }], { [VOICE]: said('Hello there') })
  expect(parts.map((p) => [p.id, p.from])).toEqual([['says-talk-0', 0], ['says-talk-0-2', 4]])
})

test('one line at a time, also when two people speak at once', () => {
  const parts = make([{ file: VOICE, scene: 'talk.html', start: 0 }, { file: 'footage/b.voice.flac', scene: 'talk.html', start: 0.6 }], { [VOICE]: said('one two three four'), 'footage/b.voice.flac': said('five six') })
  for (const [i, p] of parts.entries()) if (i) expect(p.from).toBeGreaterThanOrEqual(parts[i - 1].to)
})

test('they lie in what the platforms leave free, low, and never where TikTok has its buttons', () => {
  const [p] = make([{ file: VOICE, scene: 'talk.html', start: 0 }], { [VOICE]: said('Hello there') })
  expect(p.x).toBeGreaterThanOrEqual(120)
  expect(p.x + p.w).toBeLessThanOrEqual(1080 - 300)
  for (const y of p.rows) {
    expect(y).toBeGreaterThanOrEqual(240)
    expect(y + p.h).toBeLessThanOrEqual(1920 - 660)
  }
  expect(p.y).toBe(p.rows[0])
  expect(p.rows[0]).toBeGreaterThan(p.rows[1])
  const wide = make([{ file: VOICE, scene: 'talk.html', start: 0 }], { [VOICE]: said('Hello there') }, { size: { w: 1920, h: 1080 }, platforms: [] })[0]
  expect(wide.x + wide.w / 2).toBe(960)
  expect(wide.y + wide.h).toBeLessThanOrEqual(1080 * 0.95)
})

test('captions that are off, a voice that is muted and a clip in which nobody speaks give none', () => {
  const audio = [{ file: VOICE, scene: 'talk.html', start: 0 }]
  const words = { [VOICE]: said('Hello') }
  for (const captions of [undefined, false, null]) expect(make(audio, words, { captions })).toEqual([])
  expect(make([{ ...audio[0], muted: true }], words)).toEqual([])
  expect(make([{ ...audio[0], volume: 0 }], words)).toEqual([])
  expect(make(audio, { [VOICE]: [] })).toEqual([])
  expect(make(audio, {})).toEqual([])
  expect(make([{ file: VOICE, scene: 'other.html', start: 0 }], words)).toEqual([])
})

test('the style is the film\'s own, and is put right where it could not be read', () => {
  expect(readStyle({ color: '#FFF', ground: '#102030', accent: '#ffcc00', font: 'Inter, sans-serif', at: 'high' })).toMatchObject({ color: '#ffffff', ground: '#102030', accent: '#ffcc00', font: 'Inter, sans-serif', at: 'high' })
  // White on yellow: the words go black. An accent that is lost on the ground is left out.
  expect(readStyle({ color: '#fff', ground: '#ffe680', accent: '#fff2b0' })).toMatchObject({ color: '#000000', accent: '#000000' })
  expect(readStyle({ color: 'url(x)', font: 'a;b{}', at: 'left', scenes: 5 })).toMatchObject({ color: '#ffffff', at: undefined })
  expect(readStyle({ font: 'a;b{}' })!.font).not.toContain('{')
  // One Scene may have them elsewhere.
  const [p] = make([{ file: VOICE, scene: 'talk.html', start: 0 }], { [VOICE]: said('Hello') }, { captions: { at: 'low', scenes: { 'talk.html': 'middle' } } })
  expect(p.rows).toHaveLength(1)
  expect(p.y).toBeGreaterThan(500)
  expect(p.y).toBeLessThan(900)
})
