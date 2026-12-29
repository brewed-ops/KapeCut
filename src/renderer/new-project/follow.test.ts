import { expect, it } from 'vitest'
import type { Taken } from '../footage/footage'
import { boxFor, isLink, lengthSays, refusedSays, whySays } from './follow'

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
})

it('a file that is over no box goes to the first empty one, and many at once to the footage', () => {
  expect(boxFor({ follow: false, count: 1 })).toBe('follow')
  expect(boxFor({ follow: true, count: 1 })).toBe('footage')
  expect(boxFor({ follow: false, count: 3 })).toBe('footage')
})

it('knows a pasted link from other words', () => {
  expect(['https://example.com/watch?v=1', ' www.example.com/reel/2 ', 'my shop', 'see https://example.com now'].map(isLink)).toEqual([true, true, false, false])
})
