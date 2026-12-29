import { expect, it } from 'vitest'
import { readPlan, toCome } from './film'

it('takes of a plan only what can be shown', () => {
  expect(readPlan(null)).toEqual([])
  expect(readPlan({ scenes: 'x' })).toEqual([])
  expect(readPlan({ scenes: [{ file: 'a.html', seconds: 2, says: ' Coffee\npours ' }, { seconds: -1 }, 4, { seconds: 1.5 }] })).toEqual([
    { file: 'a.html', seconds: 2, says: 'Coffee pours' },
    { file: null, seconds: 1.5, says: '' },
  ])
})
it('the Scenes still to come start where the film ends now, each once it is not in it', () => {
  const plan = readPlan({ scenes: [{ file: 'a.html', seconds: 2, says: 'A' }, { file: 'b.html', seconds: 3, says: 'B' }, { file: 'c.html', seconds: 1, says: 'C' }] })
  expect(toCome(plan, ['a.html'], 2.5)).toEqual([{ n: 2, from: 2.5, to: 5.5, says: 'B', file: 'b.html' }, { n: 3, from: 5.5, to: 6.5, says: 'C', file: 'c.html' }])
  expect(toCome(plan, ['a.html', 'b.html', 'c.html'], 6)).toEqual([])
})
it('without names yet, as many are there as the film has', () => {
  const plan = readPlan({ scenes: [{ seconds: 3 }, { seconds: 2 }] })
  expect(toCome(plan, ['first.html'], 3).map((s) => s.n)).toEqual([2])
})
