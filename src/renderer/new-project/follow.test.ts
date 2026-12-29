import { expect, it } from 'vitest'
import type { Taken } from '../footage/footage'
import { boxFor, isLink, lengthSays, refusedSays, scratchSays, TAPS, whySays, withTap } from './follow'

it('says a length as people do', () => {
  expect([0.3, 1.2, 8, 59.4, 60, 84, 600].map(lengthSays)).toEqual(['1 second', '1 second', '8 seconds', '59 seconds', '1 min', '1 min 24 s', '10 min'])
})

it('names what was not added and why, and nothing when all went well', () => {
  const taken = (more: Partial<Taken>): Taken => ({ added: [], already: [], refused: [], stopped: false, ...more })
  const clip = { file: 'footage/a.mp4', voice: null, name: 'a.mp4', seconds: 1, width: 1, height: 1 }
  expect(refusedSays(taken({ added: [clip] }))).toBe('')
  expect(refusedSays(taken({ refused: [{ name: 'a.pdf', why: 'it is not a video' }] }))).toBe('a.pdf was not added: it is not a video.')
  expect(refusedSays(taken({ refused: [{ name: 'a.pdf', why: 'it is not a video' }, { name: 'b.mp4', why: 'it is empty' }] }))).toBe('2 files were not added. a.pdf: it is not a video. b.mp4: it is empty.')
  expect(refusedSays(taken({ already: [clip] }))).toBe('a.mp4 is here already.')
  expect(refusedSays(taken({ stopped: true }))).toBe('')
})

it('says what is next, one thing at a time', () => {
  expect(whySays({ follow: false, adding: null })).toBe('Add the video to follow first.')
  expect(whySays({ follow: false, adding: 'follow' })).toBe('Your video is coming in. You can write your notes meanwhile.')
  expect(whySays({ follow: true, adding: 'footage' })).toBe('Your clips are still coming in. You can go on.')
  expect(whySays({ follow: true, adding: null })).toBe('')
  expect(whySays({ follow: true, adding: null, seconds: 60 })).toBe('')
  expect(whySays({ follow: true, adding: null, seconds: 100 })).toBe('Studying a video this long takes about 5 minutes and uses more of your plan. A short part works as well.')
  expect(whySays({ follow: true, adding: null, seconds: 600 })).toContain('about 20 minutes')
  expect(whySays({ follow: true, adding: null, seconds: 5000 })).toContain('about 20 minutes') // 120 moments at most
})

it('a file that is over no box goes to the first empty one, and many at once to the footage', () => {
  expect(boxFor({ follow: false, count: 1 })).toBe('follow')
  expect(boxFor({ follow: true, count: 1 })).toBe('footage')
  expect(boxFor({ follow: false, count: 3 })).toBe('footage')
})

it('knows a pasted link from other words', () => {
  expect(['https://example.com/watch?v=1', ' www.example.com/reel/2 ', 'my shop', 'see https://example.com now'].map(isLink)).toEqual([true, true, false, false])
})

const tap = (name: string) => TAPS.find((t) => t.name === name)!
/** The text after a tap, with | where the user goes on writing. */
const tapped = (text: string, ...names: string[]) => {
  let caret = text.length
  for (const name of names) {
    const { at, put, caret: next } = withTap(text, tap(name))
    ;[text, caret] = [text.slice(0, at) + put + text.slice(at), next]
  }
  return `${text.slice(0, caret)}|${text.slice(caret)}`
}

it('a tap adds a beginning to go on from, on a line of its own after other words', () => {
  expect(tapped('', 'Sell something')).toBe('I want to sell |')
  expect(tapped('coffee shop opening', 'Sell something')).toBe('coffee shop opening\nI want to sell |')
  expect(tapped('coffee shop opening\n', 'Funny')).toBe('coffee shop opening\nMake it funny.|')
})

it('a wish leaves an unfinished beginning where the user writes on', () => {
  expect(tapped('', 'Sell something', 'Funny')).toBe('I want to sell |\nMake it funny.')
  expect(tapped('', 'Sell something', 'Funny', '15 seconds long')).toBe('I want to sell |\nMake it funny.\nMake it 15 seconds long.')
})

it('a tap never deletes a letter and says nothing twice', () => {
  for (const before of ['', 'my shop', 'I want to sell ', ' two\n\nlines '])
    for (const t of TAPS) {
      const { at, put } = withTap(before, t)
      expect((before.slice(0, at) + put + before.slice(at)).replace(put, '')).toBe(before)
    }
  expect(tapped('', 'Funny', 'Funny')).toBe('Make it funny.|')
  expect(tapped('', 'Sell something', 'Sell something')).toBe('I want to sell |')
})

it('From scratch says what is missing, and that clips are waited for', () => {
  expect(scratchSays({ words: false, adding: false, starting: false })).toBe('Write a few words first.')
  expect(scratchSays({ words: true, adding: false, starting: false })).toBe('')
  expect(scratchSays({ words: true, adding: true, starting: false })).toBe('Your clips are still coming in. You can press Start.')
  expect(scratchSays({ words: true, adding: true, starting: true })).toBe('Your film starts when your clips are in.')
})
