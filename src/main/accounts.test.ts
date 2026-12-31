import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (...a: unknown[]) => unknown>() }))
vi.mock('./app-sender', () => ({ handle: (name: string, fn: (...a: unknown[]) => unknown) => handlers.set(name, fn) }))
import { accounts } from './accounts'
import { accountIn, agentArgs, agentEnv, agyLives, claudeSettings, itsEnv, signInNames } from './agents'
import { modelChoices } from './models'
import { handleConnect, type Connected } from './connect-bridge'
import { standInComputer } from './stand-in-connect'

// Two accounts of one AI side by side (ADR 0035). Stand-in programs, made-up addresses, a home of the test's own.
vi.setConfig({ testTimeout: 60_000 })
let root: string
let data: string
let pc: ReturnType<typeof standInComputer>
let boxes: { message: string; detail?: string }[]
let answer: number
let working: boolean
let picks: unknown[]
const call = async <T>(name: string, ...args: unknown[]) => (await handlers.get(`connect:${name}`)!({}, ...args)) as T
const look = () => call<Connected>('look')
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-accounts-')))
  data = join(root, 'data & co')
  pc = standInComputer(root)
  agyLives(join(data, 'google'))
  ;(boxes = []), (answer = 0), (working = false), (picks = [])
  for (const [name, value] of Object.entries({ HOME: pc.home, USERPROFILE: pc.home, STAND_IN_HOME: pc.home, PATH: [pc.bin, process.platform === 'win32' ? process.env.PATH : '/usr/bin:/bin'].join(delimiter) })) vi.stubEnv(name, value)
  for (const name of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME']) vi.stubEnv(name, undefined)
  handlers.clear()
  handleConnect({
    picked: () => undefined, pick: async (agent) => picks.push(agent), renewed: async () => {}, online: () => true, tell: () => {}, done: () => {},
    key: { info: () => null, window: { ask: async () => false, close: () => {} } },
    models: modelChoices({ saved: () => ({}), save: async () => {}, folder: () => null, ask: async () => [] }),
    accounts: accounts(data), ask: async (box) => (boxes.push(box), answer), working: () => working,
  })
})
afterEach(() => {
  for (const agent of ['claude', 'codex'] as const) accountIn(agent, null)
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true, maxRetries: 10 })
})
const folders = () => (existsSync(join(data, 'accounts')) ? readdirSync(join(data, 'accounts')) : [])
const signsIn = (mail: string, plan = 'plus') => (pc.set('page-email', mail), pc.set('page-done', plan))

test.each(['claude', 'codex'] as const)('%s: a second account beside the first, each in a folder of its own; used, named and removed; the first is never touched', async (agent) => {
  pc.has(agent)
  pc.signedIn(agent, 'pro')
  pc.set(`${agent}-email`, 'mia@example.com')
  const first = () => readdirSync(pc.home).filter((f) => f.startsWith(agent)).map((f) => [f, readFileSync(join(pc.home, f), 'utf8')])
  const before = first()
  signsIn('mia.work@example.com', 'pro')
  expect(await call('add', agent)).toBe('ready')
  let its = (await look()).accounts
  expect(its.map(({ id, ...a }) => [!!id, a])).toEqual([
    [false, { agent, name: 'Account 1', used: true, state: 'ready' }], // the one in use stays in use
    [true, { agent, name: 'Account 2', used: false, state: 'ready' }],
  ])
  expect(picks).toEqual([])
  const id = its[1].id!
  const folder = join(data, 'accounts', id)
  expect(folders()).toEqual([id])
  expect(readFileSync(join(folder, `${agent}-email.txt`), 'utf8')).toBe('mia.work@example.com')

  await call('nameAccount', agent, id, '  Work\n')
  await expect(call('nameAccount', agent, null, 'Work')).rejects.toThrow('Another account has that name')
  const name = agent === 'claude' ? 'CLAUDE_CONFIG_DIR' : 'CODEX_HOME'
  expect(itsEnv(agent, process.env)[name]).toBeUndefined()
  await call('useAccount', agent, id)
  expect(itsEnv(agent, process.env)[name]).toBe(folder)
  expect((await look()).accounts.map((a) => [a.name, a.used])).toEqual([['Account 1', false], ['Work', true]])
  accountIn(agent, null)
  accounts(data) // KapeCut opens again
  expect(itsEnv(agent, process.env)[name]).toBe(folder)

  await call('whose')
  const called = agent === 'claude' ? 'Claude' : 'ChatGPT'
  expect(boxes[0].detail).toBe(`${called}, Account 1: mia@example.com, Pro plan\n${called}, Work: mia.work@example.com, Pro plan`)
  expect(JSON.stringify(await look())).not.toContain('example.com')
  expect(readFileSync(join(data, 'accounts.json'), 'utf8')).not.toContain('example.com')

  expect(await call('removeAccount', agent, id)).toBe(false) // Cancel
  answer = 1
  working = true
  await expect(call('removeAccount', agent, id)).rejects.toThrow('at work')
  working = false
  await expect(call('removeAccount', agent, null)).rejects.toThrow('first account')
  expect(await call('removeAccount', agent, id)).toBe(true)
  expect([folders(), itsEnv(agent, process.env)[name]]).toEqual([[], undefined])
  expect((await look()).accounts.map((a) => [a.name, a.used])).toEqual([['Account 1', true]])
  expect(first()).toEqual(before)
})

test('the page signed in the same account again: it is not added, and nothing of it stays', async () => {
  pc.has('claude')
  pc.signedIn('claude', 'pro')
  pc.set('claude-email', 'mia@example.com')
  signsIn('mia@example.com', 'pro')
  expect(await call('add', 'claude')).toBe('same-account')
  expect([folders(), (await look()).accounts.length]).toEqual([[], 1])
  signsIn('mia@example.com', 'team') // the same address with another plan is another one
  expect(await call('add', 'claude')).toBe('ready')
})

test('a sign-in that is stopped leaves nothing', async () => {
  pc.has('codex')
  const adding = call('add', 'codex')
  await vi.waitFor(() => expect(readFileSync(join(pc.home, 'calls.txt'), 'utf8')).toMatch(/^codex login$/m), 20_000)
  await call('stop')
  expect(await adding).toBe('stopped')
  expect(folders()).toEqual([])
})

test('in both accounts a Run is the same: its instructions are named by their path, and a key of the first one does not go along', () => {
  const reach = { project: '/film', tmp: '/tmp/run', reads: ['/app/skills/kapecut'], tools: [] }
  const env = { PATH: '/bin', HOME: '/home/mia', ANTHROPIC_API_KEY: 'k', CLAUDE_CODE_OAUTH_TOKEN: 't', CLAUDE_CODE_USE_BEDROCK: '1', AWS_PROFILE: 'work', CLAUDE_CODE_GIT_BASH_PATH: 'bash', OPENAI_API_KEY: 'k', CODEX_API_KEY: 'k' }
  const run = (agent: 'claude' | 'codex') => ({ args: agentArgs(agent, 'mac', '/data/s.json', 'film', agent === 'codex' ? reach : undefined), settings: agent === 'claude' && claudeSettings('mac', reach, []) })
  for (const agent of ['claude', 'codex'] as const) {
    accountIn(agent, null)
    const first = run(agent)
    expect(signInNames(agent, env)).not.toEqual([])
    accountIn(agent, '/data/accounts/two')
    expect(run(agent)).toEqual(first)
    expect(JSON.stringify(first)).toContain('/app/skills/kapecut')
    expect(signInNames(agent, env)).toEqual([])
    const { [agent === 'claude' ? 'CLAUDE_CONFIG_DIR' : 'CODEX_HOME']: folder, ...rest } = agentEnv(agent, env, '/tmp/run')
    expect([folder, rest.HOME, rest.AWS_PROFILE]).toEqual(['/data/accounts/two', '/home/mia', undefined])
    if (agent === 'claude') expect(rest.CLAUDE_CODE_GIT_BASH_PATH).toBe('bash')
  }
})

test('a list that is damaged, or names a folder elsewhere, takes nothing from there', () => {
  accounts(data) // makes nothing
  writeFileSync(join(root, 'accounts.json'), JSON.stringify({ first: { claude: 7 }, added: [{ id: '../../x', agent: 'claude', name: 'X' }, { id: 1 }, null], used: { claude: '../../x' } }))
  expect(accounts(root).list()).toEqual([{ agent: 'codex', id: null, name: 'Account 1', used: true }, { agent: 'claude', id: null, name: 'Account 1', used: true }])
  expect(itsEnv('claude', {}).CLAUDE_CONFIG_DIR).toBeUndefined()
})
