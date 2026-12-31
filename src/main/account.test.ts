import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { accountOf, accountsBox, claudeSays, codexSays } from './account'
import { agyLives } from './agents'
import { standInComputer } from './stand-in-connect'

// Stand-ins and made-up addresses only.
vi.setConfig({ testTimeout: 60_000 })
let root: string
let pc: ReturnType<typeof standInComputer>
let env: Record<string, string | undefined>
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-account-')))
  pc = standInComputer(root)
  agyLives(join(root, 'google'))
  env = { ...process.env, HOME: pc.home, USERPROFILE: pc.home, STAND_IN_HOME: pc.home, PATH: [pc.bin, process.platform === 'win32' ? process.env.PATH : '/usr/bin:/bin'].join(delimiter), Path: undefined }
})
afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 10 }))

test('only what the program says: an address, a plan with a name people know, or that it is a key', () => {
  const claude = (o: object) => claudeSays(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', email: 'mia@example.com', ...o }))
  expect(claude({ subscriptionType: 'max' })).toEqual({ who: 'mia@example.com', plan: 'Max' })
  expect(claude({ subscriptionType: null })).toEqual({ who: 'mia@example.com' })
  expect(claude({ authMethod: 'api_key' })).toEqual({ key: true })
  expect(claude({ loggedIn: false })).toEqual({})
  expect(claude({ email: 'a line\nof its own' })).toEqual({})
  expect(claudeSays('Logged in')).toEqual({})
  const codex = (account: object | null) => codexSays({ account })
  expect(codex({ type: 'chatgpt', email: 'mia@example.com', planType: 'plus' })).toEqual({ who: 'mia@example.com', plan: 'Plus' })
  expect(codex({ type: 'chatgpt', email: null, planType: 'unknown' })).toEqual({})
  expect(codex({ type: 'apiKey' })).toEqual({ key: true })
  expect([codex(null), codexSays(undefined)]).toEqual([{}, {}])
})

test('each program is asked in its own way, and ends; one that is too old, or not there, says nothing', async () => {
  expect(await accountOf('codex', env)).toEqual({})
  for (const agent of ['claude', 'codex', 'agy'] as const) (pc.has(agent), pc.signedIn(agent, 'pro'))
  expect(await accountOf('claude', env)).toEqual({ who: 'someone@example.com', plan: 'Pro' })
  expect(await accountOf('codex', env)).toEqual({ who: 'someone@example.com', plan: 'Pro' })
  expect(await accountOf('agy', env)).toEqual({})
  pc.set('codex-version', '0.10.0')
  expect(await accountOf('codex', env)).toEqual({})
})

test('the window: each by its name, with only what is known', () => {
  const box = accountsBox([
    { name: 'Claude', account: { key: true } },
    { name: 'ChatGPT, Work', account: { who: 'mia@example.com', plan: 'Plus' } },
    { name: 'Google', account: {} },
  ])
  expect(box.detail!.split('\n')).toEqual(['Claude: no account, but a key or a service that was set up on this computer', 'ChatGPT, Work: mia@example.com, Plus plan', 'Google: signed in, but its program does not say with which account'])
  expect([box.buttons, accountsBox([]).message]).toEqual([['Close'], 'No AI is signed in'])
})
