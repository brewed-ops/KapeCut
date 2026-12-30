import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const { handlers, opened } = vi.hoisted(() => ({ handlers: new Map<string, (...a: unknown[]) => unknown>(), opened: [] as string[] }))
vi.mock('./app-sender', () => ({ handle: (name: string, fn: (...a: unknown[]) => unknown) => handlers.set(name, fn) }))
vi.mock('electron', () => ({ shell: { openExternal: (url: string) => opened.push(url) } }))
import type { AgentName } from './agents'
import { handleConnect } from './connect-bridge'
import { Refused } from './key/chat'
import { keyStore, type Service } from './key/store'

const call = async (name: string, ...args: unknown[]) => handlers.get(name)!({}, ...args)
let dir: string
let picked: AgentName | undefined
let tried: Service[]
let asked: string[]
let yes: boolean
let no: Refused | null
let store: ReturnType<typeof keyStore>
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kapecut-connect-key-'))
  ;(picked = undefined), (tried = []), (asked = []), (yes = true), (no = null)
  store = keyStore(join(dir, 'api-key.json'), { ready: async () => true, seal: async (t) => Buffer.from(t), open: async (b) => String(b) })
  handleConnect({
    picked: () => picked, pick: async (agent) => (picked = agent), renewed: async () => {}, online: () => true, tell: () => {}, done: () => {},
    key: { store, elsewhere: async (host) => (asked.push(host), yes), try: async (s, sees) => (tried.push(s), no ? Promise.reject(no) : { sees: sees ?? false }) },
  })
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

test('a key that is taken is kept for the service’s own address, and used; taken out, the pick goes too', async () => {
  expect(await call('connect:key', 'deepseek', ' my-key ', 'https://example.com', 'something-else')).toBe('ready')
  expect(tried).toEqual([{ service: 'deepseek', address: 'https://api.deepseek.com', model: 'deepseek-flash', key: 'my-key', sees: true }])
  expect(await store.get()).toMatchObject({ key: 'my-key', sees: true })
  expect([picked, asked]).toEqual(['key', []])
  await call('connect:forget')
  expect([picked, store.info()]).toEqual([undefined, null])
})
test('that a model cannot see comes from its maker’s own page', async () => {
  await call('connect:key', 'deepseek', 'k', '', 'deepseek-v4-pro')
  expect(store.info()).toMatchObject({ model: 'deepseek-v4-pro', sees: false })
})
test('one that is not taken is not kept, and the one before stays', async () => {
  await call('connect:key', 'deepseek', 'first', '', '')
  no = new Refused('credit', 'the service’s own words')
  expect(await call('connect:key', 'grok', 'second', '', '')).toBe('credit')
  expect((await store.get())?.key).toBe('first')
})
test('an address of the user’s own is asked about in a window of the system, unless it is on this computer; nothing goes out before', async () => {
  yes = false
  expect(await call('connect:key', 'other', 'k', 'https://api.example.com/v1', 'm')).toBe('address')
  expect(await call('connect:key', 'other', 'k', 'http://api.example.com/v1', 'm')).toBe('address')
  expect(await call('connect:key', 'other', '', 'https://api.example.com/v1', 'm')).toBe('key')
  expect(await call('connect:key', 'gemini', 'two\nlines', '', '')).toBe('key')
  expect([asked, tried]).toEqual([['api.example.com'], []])
  expect(await call('connect:key', 'other', '', 'http://localhost:11434/v1/', 'm')).toBe('ready')
  expect([asked.length, tried[0].address]).toEqual([1, 'http://localhost:11434/v1'])
  await expect(call('connect:key', '__proto__', 'k', '', '')).rejects.toThrow('does not know')
})
test('only the pages of the services are opened', async () => {
  await call('connect:keyPage', 'grok')
  await call('connect:keyPage', 'https://example.com')
  await call('connect:keyPage', 'other')
  expect(opened).toEqual(['https://console.x.ai/team/default/api-keys'])
})
