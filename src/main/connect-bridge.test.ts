import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, expect, test, vi } from 'vitest'

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (...a: unknown[]) => unknown>() }))
vi.mock('./app-sender', () => ({ handle: (name: string, fn: (...a: unknown[]) => unknown) => handlers.set(name, fn) }))
import type { AgentName } from './agents'
import { accounts } from './accounts'
import { modelChoices } from './models'
import { handleConnect } from './connect-bridge'

const call = async (name: string, ...args: unknown[]) => handlers.get(name)!({}, ...args)
let picked: AgentName | undefined
let taken: boolean
let asked: unknown[][]
let closed: number
beforeEach(() => {
  ;(picked = undefined), (taken = false), (asked = []), (closed = 0)
  handlers.clear()
  handleConnect({
    picked: () => picked, pick: async (agent) => (picked = agent), renewed: async () => {}, online: () => true, tell: () => {}, done: () => {},
    models: modelChoices({ saved: () => ({}), save: async () => {}, folder: () => null, ask: async () => [] }),
    ask: async () => 0, working: () => false, accounts: accounts(mkdtempSync(join(tmpdir(), 'kapecut-none-'))),
    key: { info: () => null, window: { ask: async (...a) => (asked.push(a), taken), close: () => void closed++ } },
  })
})

test('the page can ask for the window of the key, and hears only whether one was taken', async () => {
  expect(await call('connect:key', 'https://example.com', 'm')).toBe(false) // nothing it says gets to that window
  expect([asked, picked]).toEqual([[[false]], undefined])
  taken = true
  expect(await call('connect:key', true)).toBe(true)
  expect([asked[1], picked]).toEqual([[true], 'key'])
  await call('connect:stop')
  expect(closed).toBe(1)
})
test('nothing else about the key is open to the page', () => {
  expect([...handlers.keys()].sort()).toEqual(['connect:add', 'connect:begin', 'connect:key', 'connect:look', 'connect:model', 'connect:models', 'connect:nameAccount', 'connect:removeAccount', 'connect:stop', 'connect:use', 'connect:useAccount', 'connect:whose'])
})
