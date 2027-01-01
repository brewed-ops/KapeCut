import { expect, test, vi } from 'vitest'

const all = (used: string | null) => ['first', 'second', 'third'].map((name, i) => ({ agent: 'claude', id: i ? name : null, name, used: (i ? name : null) === used, state: i === 2 ? 'signed-out' : 'ready' }))
const { now } = vi.hoisted(() => ({ now: { accounts: [] as object[] } }))
vi.mock('./ais', () => ({ ais: () => now, lookAis: async () => {}, onAis: () => {} }))
vi.mock('../bridge', () => ({ kapecut: {} }))
vi.mock('./connect-ui', () => ({ connect: async () => null }))
import { otherAccounts } from './accounts-ui'

const labels = (spent?: Parameters<typeof otherAccounts>[0]) => otherAccounts(spent).map((a) => a.label)
test('an account that ran out in the middle of a run is not offered again, also when the user picked the other one meanwhile', () => {
  now.accounts = all('second')
  expect(labels([{ agent: 'claude', account: null }])).toEqual(['Use Claude, second'])
  now.accounts = all(null)
  expect(labels([{ agent: 'claude', account: null }])).toEqual(['Use Claude, second'])
  expect(labels([{ agent: 'claude', account: 'second' }])).toEqual(['Use Claude, first'])
})
test('none is offered after an end that no account is to blame for', () => {
  now.accounts = all(null)
  expect([labels(), labels([{ agent: 'codex', account: null }])]).toEqual([[], []])
})
