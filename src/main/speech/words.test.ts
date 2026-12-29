import { expect, test } from 'vitest'
import { chunksOf, louder, missedIn, wordsOf } from './words'

const token = (text: string, end: number) => ({ text, end })
const starts = (words: [string, number, number][]) => words.map(([w, from]) => [w, from])

test('a word begins where the token before it ended, and the first where speech begins', () => {
  const words = wordsOf([token(' We', 0.7), token(' b', 0.95), token('ake', 1.2), token(' bread', 1.6), token('.', 1.62)], [{ from: 0.4, to: 1.7 }])
  expect(words).toEqual([['We', 0.4, 0.76], ['bake', 0.76, 1.26], ['bread.', 1.26, 1.68]])
})
test('after a pause a word begins with the sound, not where the one before it ended', () => {
  const pieces = [{ from: 0.2, to: 1.1 }, { from: 2, to: 3 }]
  expect(starts(wordsOf([token(' Hello', 0.9), token(' again', 2.4), token(' you', 2.8)], pieces))).toEqual([['Hello', 0.2], ['again', 2], ['you', 2.46]])
})
test('signs of music and words of no letter are left out; numbers and other scripts stay', () => {
  expect(wordsOf([token(' [Music]', 0.5), token(' ♪', 0.6), token(' 555', 0.9), token(' -', 1), token(' こん', 1.2), token('にちは', 1.5)], [{ from: 0, to: 2 }]).map(([w]) => w)).toEqual(['555', 'こんにちは'])
})
test('times only go forward, and no word is empty', () => {
  const words = wordsOf([token(' a', 1), token(' b', 0.8), token(' c', 0.8)], [{ from: 0.5, to: 1.5 }])
  for (const [i, [, from, to]] of words.entries()) {
    expect(to).toBeGreaterThan(from)
    if (i) expect(from).toBeGreaterThanOrEqual(words[i - 1][2])
  }
})
test('what is heard at once is at most 28 seconds, cut at the longest pause, and nothing of it is lost', () => {
  const pieces = Array.from({ length: 30 }, (_, i) => ({ from: i * 2 + (i > 9 ? 0.5 : 0), to: i * 2 + 1.9 + (i > 9 ? 0.5 : 0) }))
  const chunks = chunksOf(pieces)
  expect(chunks.flat()).toEqual(pieces)
  for (const c of chunks) expect(c.at(-1)!.to - c[0].from).toBeLessThanOrEqual(28)
  expect(chunks[0]).toHaveLength(10) // the longer pause after the tenth
})
test('a long silence begins a new one', () => {
  expect(chunksOf([{ from: 0, to: 1 }, { from: 9, to: 10 }])).toHaveLength(2)
  expect(chunksOf([])).toEqual([])
})
test('a quiet voice is made louder, a loud one and silence stay as they are', () => {
  const tone = (most: number) => Int16Array.from({ length: 16_000 }, (_, i) => most * Math.sin(i / 5))
  expect(Math.max(...louder(tone(300)))).toBeGreaterThan(8000)
  expect(Math.max(...louder(tone(25_000)))).toBeLessThanOrEqual(25_000)
  expect(Math.max(...louder(tone(2)))).toBeLessThan(200) // the hiss of nothing is no voice
  const click = tone(300)
  click[500] = 32_000
  expect(louder(click)[508]).toBeGreaterThan(5000) // one knock on the table does not count
})
test('where somebody speaks and no word was heard is known, so that it can be listened to again', () => {
  const pieces = [{ from: 0, to: 2 }, { from: 2.2, to: 4 }, { from: 4.3, to: 6 }, { from: 6.2, to: 8 }]
  const words: [string, number, number][] = [['a', 0.1, 1.9], ['b', 2.2, 3.8]]
  expect(missedIn(words, pieces)).toEqual([[pieces[2], pieces[3]]])
  expect(missedIn([...words, ['c', 6.3, 7.8]], pieces)).toEqual([[pieces[2]]])
  expect(missedIn([...words, ['c', 4.3, 7.8]], pieces)).toEqual([])
  expect(missedIn([], [{ from: 0, to: 0.4 }])).toEqual([]) // a cough
  // The voice went on in one breath: the part without words counts.
  expect(missedIn([['a', 0, 2]], [{ from: 0, to: 7 }])).toEqual([[{ from: 2, to: 7 }]])
})
