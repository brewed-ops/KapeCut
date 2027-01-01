import { expect, test } from 'vitest'
import { allOf, lengthOf, type Pick, type Picks } from '../../renderer/agent/picks'
import { mendPicks, MOST_PICKS, picksOf, wrongWith } from './picks'

const clips = [{ file: 'footage/a.mp4', seconds: 30, voice: 'footage/a.flac' }, { file: 'footage/b.mp4', seconds: 10, voice: null }]
const words = { 'footage/a.flac': [['We', 1, 1.2], ['are', 1.3, 1.5], ['here', 1.54, 2], ['now.', 3, 3.5]] as [string, number, number][] }
const pick = (file: string, from: number, to: number, more: Partial<Pick> = {}): Pick => ({ file: `footage/${file}`, from, to, why: '', reason: 'story', ...more })
const film = (...picks: Pick[]): Picks => ({ seconds: 20, chapters: [{ name: 'One', picks }] })
const times = (p: Picks) => allOf(p).map((x) => [x.from, x.to])

test('what the AI wrote is taken with care: no clip that is not there, no time outside one, a reason of the list', () => {
  expect(picksOf({ chapters: 'x' }, clips)).toBeNull()
  const picks = picksOf({ seconds: 20, chapters: [
    { name: ' The\nbeach ', picks: [{ file: 'footage/a.mp4', from: -2, to: 99, why: 'A boat', reason: 'funny', silent: true }, { file: 'footage/none.mp4', from: 0, to: 2 }, { file: 'footage/me.jpg' }, null] },
    { picks: [] }, { picks: [{ file: 'footage/b.mp4', from: 1, to: 3, reason: 'because' }] },
  ] }, clips, ['footage/me.jpg'])
  expect(picks).toEqual({ seconds: 20, chapters: [
    { name: 'The beach', picks: [{ file: 'footage/a.mp4', from: 0, to: 30, why: 'A boat', reason: 'funny', silent: true }, { file: 'footage/me.jpg', from: 0, to: 4, why: '', reason: 'story' }] },
    { name: 'Part 3', picks: [pick('b.mp4', 1, 3)] },
  ] })
})
test('a cut inside a word goes out of it, so the word is heard whole, and no other one is cut by that', () => {
  expect(times(mendPicks(film(pick('a.mp4', 1.1, 1.8)), clips, words))).toEqual([[0.92, 2.08]])
  expect(times(mendPicks(film(pick('a.mp4', 1.7, 3.2)), clips, words))).toEqual([[1.52, 3.58]]) // half way to "are"
  expect(times(mendPicks(film(pick('a.mp4', 1.1, 1.8, { silent: true })), clips, words))).toEqual([[1.1, 1.8]]) // nobody hears it
  expect(times(mendPicks(film(pick('a.mp4', 2.4, 2.9)), clips, words))).toEqual([[2.4, 2.9]])
})
test('nothing is in the film twice: what an earlier pick has is taken off a later one', () => {
  expect(times(mendPicks(film(pick('b.mp4', 0, 5), pick('b.mp4', 3, 9), pick('b.mp4', 1, 4)), clips, words))).toEqual([[0, 5], [5, 9]])
  expect(times(mendPicks(film(pick('b.mp4', 4, 6), pick('b.mp4', 3, 10)), clips, words))).toEqual([[4, 6], [6, 10]])
  const photo = pick('me.jpg', 0, 4)
  expect(allOf(mendPicks(film(photo, photo), clips, words))).toHaveLength(1)
})
test('the AI is asked again only for what it alone can put right', () => {
  expect(wrongWith(null)).toMatch(/^Nothing in the file/)
  expect(wrongWith(film(pick('a.mp4', 0, 18)))).toBe('')
  expect(wrongWith(film(pick('a.mp4', 0, 30)))).toContain('last 30 seconds, and the film is to last 20')
  expect(wrongWith(film(pick('a.mp4', 0, 5), pick('a.mp4', 5, 30, { out: true })))).toContain('last only 5 seconds')
  expect(wrongWith({ seconds: 20, chapters: [{ name: '', picks: Array(MOST_PICKS + 1).fill(pick('a.mp4', 0, 0.1)) }] })).toContain('at most 120')
  expect(lengthOf([pick('a.mp4', 1, 3)])).toBe(2)
})
