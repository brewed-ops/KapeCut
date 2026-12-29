import { expect, test, vi } from 'vitest'

vi.mock('../app-sender', () => ({ handle: () => {} }))
import { readSeen, withErrors } from './page'

const seen = { file: 'a.html', total: 2, frames: 60, faults: [], notes: [], jumps: [], picture: null }
test('an error a Scene logged makes it broken, told once and with its own words', () => {
  const [one, again] = withErrors([seen, seen], [{ file: 'a.html', text: 'Uncaught ReferenceError: cup is not defined' }, { file: 'b.html', text: 'other' }])
  expect(one.faults).toEqual([{ kind: 'broken', scene: 'a.html', why: 'Uncaught ReferenceError: cup is not defined' }])
  expect(again.faults).toEqual([])
  const [both] = withErrors([{ ...seen, faults: [{ kind: 'broken', scene: 'a.html', why: 'Scene has no window.renderAt(t)' }] }], [{ file: 'a.html', text: 'Uncaught SyntaxError' }])
  expect(both.faults).toEqual([{ kind: 'broken', scene: 'a.html', why: 'Scene has no window.renderAt(t). Uncaught SyntaxError' }])
})
test('takes only what fits of an answer', () => {
  expect(readSeen(null)).toBe(null)
  expect(readSeen([{ file: 'a.html', total: 2, frames: 60, faults: [{ kind: 'made up' }, { kind: 'past', scene: 'a.html', why: 'x'.repeat(900) }], picture: 'no' }])).toEqual([{ ...seen, faults: [{ kind: 'past', scene: 'a.html', why: 'x'.repeat(500) }] }])
})
