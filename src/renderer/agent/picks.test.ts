import { expect, test } from 'vitest'
import { movePick, picksSay, type Pick, type Picks } from './picks'

const pick = (why: string, more: Partial<Pick> = {}): Pick => ({ file: 'a.mp4', from: 0, to: 40, why, reason: 'story', ...more })
const film: Picks = { seconds: 60, chapters: [{ name: 'One', picks: [pick('a'), pick('b')] }, { name: 'Two', picks: [pick('c')] }] }
const order = (p?: { picks: Picks } | null) => p?.picks.chapters.map((c) => c.picks.map((x) => x.why).join(''))

test('a pick moves a place, over the edge of a chapter into the next one, and not out of the film', () => {
  expect(order(movePick(film, 0, 0, 1))).toEqual(['ba', 'c'])
  expect(movePick(film, 0, 1, 1)).toMatchObject({ chapter: 1, at: 0 })
  expect(order(movePick(film, 0, 1, 1))).toEqual(['a', 'bc'])
  expect(order(movePick(film, 1, 0, -1))).toEqual(['abc', ''])
  expect([movePick(film, 0, 0, -1), movePick(film, 1, 0, 1)]).toEqual([null, null])
})
test('how many and how long, without those that are out', () => {
  expect(picksSay(film)).toBe('3 moments, 2:00 long')
  expect(picksSay({ seconds: 1, chapters: [{ name: '', picks: [pick('a'), pick('b', { out: true })] }] })).toBe('1 moment, 0:40 long')
  expect(picksSay({ seconds: 1, chapters: [] })).toMatch(/^Nothing is left/)
})
