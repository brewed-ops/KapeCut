import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { fakeAgent } from '../e2e/fake-agent'
import type { Ask, Seen } from '../renderer/agent/film'

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (...a: unknown[]) => unknown>() }))
vi.mock('./app-sender', () => ({ handle: (name: string, fn: (...a: unknown[]) => unknown) => handlers.set(name, fn) }))
// The wall round Google's program lets it start no other one, and its stand-in is a script that starts Node. On Windows the real one is an .exe and is given JSON, which no .cmd can
// take (launchLine refuses it, rightly): so there its stand-in is started through Node itself. The other two are started as npm's .cmd files are.
vi.mock('./agents', async (real) => {
  const its = await real<typeof import('./agents')>()
  const launchLine: typeof its.launchLine = (path, args, os, env) => (/[\\/]agy\.cmd$/i.test(path) ? { file: process.execPath, args: [fileURLToPath(new URL('stand-in-agy.mjs', import.meta.url)), ...args], options: { windowsHide: true } } : its.launchLine(path, args, os, env))
  return { ...its, agyWall: () => '(version 1)(allow default)', launchLine }
})
import { handleAgent, type AgentNews } from './agent-bridge'
import { accountIn, agyLives, type AgentName, type Choice } from './agents'
import type { Service } from './key/store'
import { says, standInChat, uses, type Reply } from './stand-in-chat'

// The next AI goes on when one is used up (ADR 0042), with a stand-in for each AI: no account, nothing real.
vi.setConfig({ testTimeout: 40_000, hookTimeout: 30_000 }) // each start is Node, slow on a busy machine
const at = (rel: string) => fileURLToPath(new URL(rel, import.meta.url))
const call = async (name: string, ...args: unknown[]) => handlers.get(name)!({}, ...args)

let root: string, project: string, bin: string
let news: AgentNews[], asks: Ask[], order: AgentName[], chosen: Partial<Record<AgentName, Choice>>
let service: Service | null, maker: AgentName | undefined
let agent: ReturnType<typeof handleAgent>
let chat: Awaited<ReturnType<typeof standInChat>> | undefined
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-next-')))
  ;[project, bin] = [join(root, 'film'), join(root, 'bin')]
  for (const dir of [project, bin, join(root, 'data'), join(project, '.kapecut')]) mkdirSync(dir)
  put('.kapecut/brief.json', JSON.stringify({ version: 1, way: 'scratch', notes: 'Slow coffee' }))
  put('project.json', JSON.stringify({ size: { w: 1080, h: 1920 }, scenes: [] }))
  put('go-on.txt'), put('end.txt')
  for (const name of ['claude', 'codex']) fakeAgent(bin, at('stand-in-agent.mjs'), name)
  fakeAgent(bin, at('stand-in-agy.mjs'), 'agy')
  agyLives(join(root, 'google'))
  vi.stubEnv('PATH', bin)
  ;(news = []), (asks = []), (order = ['claude', 'codex', 'agy', 'key']), (chosen = {}), (service = null), (maker = undefined)
  agent = handleAgent({
    project: () => project,
    data: join(root, 'data'),
    reads: [],
    tell: (n) => news.push(n),
    ask: async () => true,
    skill: at('../../skills/kapecut'),
    told: (all) => (asks = all),
    chosen: (a) => chosen[a] ?? {},
    next: () => order,
    key: { has: () => !!service, maker: () => maker, get: async () => service, fetch },
    page: {
      look: async () => [{ file: 'first-pour.html', total: 2, frames: 60, faults: [], notes: [], jumps: [], picture: new Uint8Array([255, 216]) }] satisfies Seen[],
      list: async () => [],
    },
  })
})
afterEach(async () => {
  await agent.stop()
  await chat?.close()
  chat = undefined
  for (const a of ['claude', 'codex'] as const) accountIn(a, null)
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
})
const put = (file: string, text = '') => writeFileSync(join(project, file), text)
const read = (file: string) => readFileSync(join(project, file), 'utf8')
/** How each start of that one goes. */
const plays = (who: 'claude' | 'codex' | 'agy', how: string) => put(`stand-in-${who}.txt`, how)
/** Who was started, each once for starts in a row. */
const started = () => (existsSync(join(project, 'started.txt')) ? read('started.txt').trim().split('\n').filter((a, i, all) => a !== all[i - 1]) : [])
const until = (ok: () => boolean) => vi.waitFor(() => expect(ok()).toBe(true), 30_000)
const ended = () => until(() => !agent.busy() && ['done', 'failed', 'needs-sign-in', 'plan-used-up'].includes(news.at(-1)?.kind ?? ''))
const film = async (who: AgentName = 'claude') => {
  await call('agent:start', who, 'Make the film')
  await ended()
}
const took = () => news.flatMap((n) => (n.kind === 'takes-over' ? [{ to: n.agent, from: n.from, passed: n.passed }] : []))
const deepSeek = async (reply: (n: number) => Reply) => {
  chat = await standInChat((_b, n) => reply(n))
  service = { service: 'deepseek', address: chat.address, model: 'm', sees: true, key: 'k' }
}
const scene: Reply = uses([['Write', { file_path: 'first-pour.html', content: '<canvas id="c"></canvas>' }], ['Write', { file_path: 'project.json', content: JSON.stringify({ size: { w: 1080, h: 1920 }, scenes: ['first-pour.html'] }) }]])

test('Claude is used up: ChatGPT makes the film, in the same run, and the news and the log say who and when', async () => {
  chosen = { claude: { model: 'opus-x' }, codex: { model: 'gpt-x' } }
  plays('claude', 'used-up'), plays('codex', 'film')
  await film()
  expect(took()).toEqual([{ to: 'codex', from: 'claude', passed: [] }])
  expect(JSON.parse(read('got.json')).args).toContain('gpt-x')
  expect(news.filter((n) => n.kind === 'started')).toHaveLength(1)
  expect(news.filter((n) => ['done', 'plan-used-up'].includes(n.kind))).toMatchObject([{ kind: 'done', agent: 'codex', about: 'film' }])
  expect(started()).toEqual(['claude', 'codex'])
  const log = readFileSync(join(root, 'data/agent-log.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  expect(log.filter((l) => l.kind === 'takes-over')).toEqual([{ at: expect.stringMatching(/^\d{4}-/), agent: 'codex', kind: 'takes-over', from: 'claude' }])
  expect(((await call('agent:news')) as AgentNews[]).some((n) => n.kind === 'takes-over')).toBe(true) // a page loaded again hears it
})
test('with the list off it ends as before', async () => {
  order = []
  plays('claude', 'used-up'), plays('codex', 'film')
  await film()
  expect(news.at(-1)).toMatchObject({ kind: 'plan-used-up', agent: 'claude', spent: [{ agent: 'claude', account: null }] })
  expect(news.at(-1)).not.toHaveProperty('passed')
  expect(started()).toEqual(['claude'])
})
test.each(['no-sign-in', 'crash', 'offline', 'wrong-plan', 'old'])('it does not move on for: %s', async (how) => {
  plays('claude', how), plays('codex', 'film')
  await film()
  expect([took(), started()]).toEqual([[], ['claude']])
  expect(news.at(-1)!.agent).toBe('claude')
})
test('nor for Stop', async () => {
  plays('claude', 'hang'), plays('codex', 'film')
  await call('agent:start', 'claude', 'Make the film')
  await until(() => started().length > 0)
  await call('agent:stop')
  expect([took(), started()]).toEqual([[], ['claude']])
  expect(news.at(-1)).toMatchObject({ kind: 'failed', reason: 'stopped' })
})
test('Stop while the next one is asked whether it is signed in: nothing is started', async () => {
  plays('claude', 'used-up'), plays('codex', 'film')
  writeFileSync(join(root, 'slow.mjs'), `import { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(join(root, 'asked.txt'))}, '')\nsetTimeout(() => {}, 20_000)`)
  fakeAgent(bin, join(root, 'slow.mjs'), 'codex')
  await call('agent:start', 'claude', 'Make the film')
  await until(() => existsSync(join(root, 'asked.txt')))
  const from = Date.now()
  await call('agent:stop')
  expect(Date.now() - from).toBeLessThan(10_000)
  expect([took(), started()]).toEqual([[], ['claude']])
  expect(news.at(-1)).toMatchObject({ kind: 'failed', reason: 'stopped' })
})
test('one that is signed out and one that is not there are passed over, and named', async () => {
  order = ['codex', 'agy', 'key']
  accountIn('codex', join(root, 'nobody'))
  rmSync(join(bin, process.platform === 'win32' ? 'agy.cmd' : 'agy'))
  await deepSeek((n) => (n ? says('Done') : scene))
  plays('claude', 'used-up')
  await film()
  expect(took()).toEqual([{ to: 'key', from: 'claude', passed: [{ agent: 'codex', why: 'signed-out' }, { agent: 'agy', why: process.platform === 'linux' ? 'not-here' : 'missing' }] }])
  expect(news.at(-1)).toMatchObject({ kind: 'done', agent: 'key' })
})
test.skipIf(process.platform === 'linux')('all used up: each was tried once, and the end names them; Google’s is the last, as its words are not sure', async () => {
  await deepSeek(() => ({ status: 402, body: { error: { message: 'Insufficient Balance' } } }))
  order = ['key', 'codex', 'agy', 'claude']
  for (const who of ['claude', 'codex', 'agy'] as const) plays(who, 'used-up')
  await film()
  expect(took().map((t) => [t.from, t.to])).toEqual([['claude', 'key'], ['key', 'codex'], ['codex', 'agy']])
  expect(started()).toEqual(['claude', 'codex', 'agy'])
  expect(chat!.asked).toHaveLength(1)
  expect(news.at(-1)).toMatchObject({ kind: 'plan-used-up', agent: 'agy', spent: ['claude', 'key', 'codex', 'agy'].map((a) => ({ agent: a, account: null })) })
})
test.skipIf(process.platform === 'linux')('Google’s makes the film once ChatGPT is used up; its own “used up” is not sure, so nobody goes on after it', async () => {
  order = ['agy', 'claude']
  plays('codex', 'used-up')
  await film('codex')
  expect(took()).toMatchObject([{ to: 'agy', from: 'codex' }])
  expect(news.at(-1)).toMatchObject({ kind: 'done', agent: 'agy' })
  news = []
  plays('agy', 'used-up')
  await call('agent:ask', 'agy', 'bigger')
  await ended()
  expect([took(), news.at(-1)]).toMatchObject([[], { kind: 'plan-used-up', agent: 'agy' }])
  expect(asks).toMatchObject([{ state: 'waiting' }])
})
test('never from one account to another of the same maker: the Run keeps the one it began with, and a pick of the other meanwhile does not count', async () => {
  order = ['claude']
  const second = join(root, 'data/accounts/11111111-1111-4111-8111-111111111111')
  mkdirSync(second, { recursive: true })
  writeFileSync(join(second, 'signed-in.txt'), 'pro')
  plays('claude', 'hang')
  await call('agent:start', 'claude', 'Make the film')
  await until(() => started().length > 0)
  await call('agent:stop')
  news = []
  plays('claude', 'used-up')
  const run = call('agent:start', 'claude', 'Make the film')
  accountIn('claude', second)
  await run
  await ended()
  expect(took()).toEqual([])
  expect(news.at(-1)).toMatchObject({ kind: 'plan-used-up', spent: [{ agent: 'claude', account: null }] })
  news = []
  await film()
  expect([took(), news.at(-1)]).toMatchObject([[], { spent: [{ agent: 'claude', account: '11111111-1111-4111-8111-111111111111' }] }])
})
test('nor from a plan to an API key of the same maker, or back', async () => {
  await deepSeek((n) => (n ? says('Done') : scene))
  ;(maker = 'claude'), (order = ['key'])
  plays('claude', 'used-up')
  await film()
  expect([took(), chat!.asked]).toEqual([[], []])
  expect(news.at(-1)).toMatchObject({ kind: 'plan-used-up', agent: 'claude', passed: [{ agent: 'key', why: 'same-maker' }] })
  await chat!.close()
  await deepSeek(() => ({ status: 402, body: { error: { message: 'Insufficient Balance' } } }))
  order = ['claude']
  rmSync(join(project, 'started.txt'))
  plays('claude', 'film')
  await film('key')
  expect([took(), started()]).toEqual([[], []])
  expect(news.at(-1)).toMatchObject({ kind: 'plan-used-up', agent: 'key', passed: [{ agent: 'claude', why: 'same-maker' }] })
})
test('what is finished, a hand edit and what waits are kept, and each works with its own model', async () => {
  chosen = { claude: { model: 'opus-x' }, codex: { model: 'gpt-x', effort: 'high' } }
  put('stand-in.txt', 'film')
  await film()
  const page = read('first-pour.html')
  const hand = JSON.stringify({ version: 1, scenes: { 'first-pour.html': { title: { size: 190 } } } })
  put('edits.json', hand)
  plays('claude', 'used-up')
  news = []
  await call('agent:ask', 'claude', 'wait')
  await call('agent:ask', 'claude', 'bigger') // picked while Claude had not run out yet
  put('go-ask.txt')
  await until(() => asks.length === 2 && asks.every((a) => a.state === 'done'))
  await ended()
  expect(took()).toMatchObject([{ to: 'codex', from: 'claude' }]) // once: what was asked of Claude is not given to it again
  const changes = read('changes.jsonl').trim().split('\n').map((l) => JSON.parse(l))
  expect(changes.map((c) => c.args[0])).toEqual(['-p', 'exec', 'exec'])
  expect(changes[0].args).toContain('opus-x')
  expect(changes[1].args).toEqual(expect.arrayContaining(['gpt-x', 'model_reasoning_effort=high']))
  expect(read('first-pour.html')).toBe(page.replace('80px', '107px'))
  expect(read('edits.json')).toBe(hand)
})
test('a film cut short half made is finished, not made anew', async () => {
  put('first-pour.html', 'the first Scene')
  put('project.json', JSON.stringify({ size: { w: 1080, h: 1920 }, scenes: ['first-pour.html'] }))
  plays('claude', 'used-up'), plays('codex', 'done')
  await film()
  expect(news.at(-1)).toMatchObject({ kind: 'done', agent: 'codex' })
  expect(read('first-pour.html')).toBe('the first Scene')
})
test('each AI gets a temp folder that no other one wrote in', async () => {
  vi.stubEnv('TMPDIR', join(root, 'data')), vi.stubEnv('TEMP', join(root, 'data'))
  const folders = new Set<string>()
  const looking = setInterval(() => readdirSync(join(root, 'data')).filter((f) => f.startsWith('kapecut-run-')).forEach((f) => folders.add(f)), 5)
  plays('claude', 'used-up'), plays('codex', 'film')
  await film()
  clearInterval(looking)
  expect(folders.size).toBe(2)
  expect(readdirSync(join(root, 'data')).filter((f) => f.startsWith('kapecut-run-'))).toEqual([])
})

/** Another account of Claude, signed in. */
const second = () => {
  const folder = join(root, 'data/accounts/11111111-1111-4111-8111-111111111111')
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'signed-in.txt'), 'pro')
  return folder
}
test('an account the user picks once another AI went on does what they ask next, and is not asked again once it is used up itself', async () => {
  put('stand-in.txt', 'film')
  await film()
  order = ['codex']
  plays('claude', 'used-up')
  news = []
  await call('agent:ask', 'claude', 'wait')
  await until(() => took().length === 1 && existsSync(join(project, 'changes.jsonl')) && read('changes.jsonl').includes('exec'))
  const folder = second()
  accountIn('claude', folder)
  plays('claude', 'film')
  await call('agent:ask', 'claude', 'bigger')
  accountIn('claude', null) // what counts is who was picked when it was asked
  put('go-ask.txt')
  await until(() => asks.length === 2 && asks.every((a) => a.state === 'done'))
  await ended()
  const does = news.filter((n) => n.kind === 'step' && 'ask' in n && n.ask).map((n) => n.agent)
  expect([does[0], does.at(-1)]).toEqual(['claude', 'claude'])
  expect(took()).toHaveLength(1)
  const changes = read('changes.jsonl').trim().split('\n').map((l) => JSON.parse(l))
  expect(changes.at(-1).args[0]).toBe('-p')
  expect(changes.at(-1).own).toBe(folder)
  // That account used up too: both are named, and what was asked of it goes to the next one
  news = []
  plays('claude', 'used-up')
  rmSync(join(project, 'go-ask.txt'))
  const at = took().length
  await call('agent:ask', 'claude', 'wait') // the first account, used up: ChatGPT does it
  await until(() => took().length > at)
  accountIn('claude', folder)
  await call('agent:ask', 'claude', 'bigger')
  order = []
  put('go-ask.txt')
  await ended()
  expect(news.at(-1)).toMatchObject({ kind: 'plan-used-up', agent: 'claude', spent: [{ agent: 'claude', account: null }, { agent: 'claude', account: '11111111-1111-4111-8111-111111111111' }] })
})
test('the next AI starts and only then says it is signed out: the one after it goes on, and it is named', async () => {
  order = ['codex', 'agy', 'key']
  rmSync(join(bin, process.platform === 'win32' ? 'agy.cmd' : 'agy'))
  await deepSeek((n) => (n ? says('Done') : scene))
  plays('claude', 'used-up'), plays('codex', 'no-sign-in')
  await film()
  const agy = { agent: 'agy', why: process.platform === 'linux' ? 'not-here' : 'missing' }
  expect(took()).toEqual([{ to: 'codex', from: 'claude', passed: [] }, { to: 'key', from: 'claude', passed: [{ agent: 'codex', why: 'signed-out' }, agy] }])
  expect(news.at(-1)).toMatchObject({ kind: 'done', agent: 'key' })
})
test('with nobody after it the Run ends as used up, and says who was passed over', async () => {
  order = ['codex']
  plays('claude', 'used-up'), plays('codex', 'no-sign-in')
  await film()
  expect(started()).toEqual(['claude', 'codex'])
  expect(news.at(-1)).toMatchObject({ kind: 'plan-used-up', agent: 'claude', spent: [{ agent: 'claude', account: null }], passed: [{ agent: 'codex', why: 'signed-out' }] })
})
test('one that changed something before it was signed out ends the Run, as nobody knows how far it came', async () => {
  order = ['codex', 'key']
  await deepSeek((n) => (n ? says('Done') : scene))
  plays('claude', 'used-up'), plays('codex', 'half-signed-in')
  await film()
  expect(took().map((t) => t.to)).toEqual(['codex'])
  expect(news.at(-1)).toMatchObject({ kind: 'needs-sign-in', agent: 'codex' })
})
