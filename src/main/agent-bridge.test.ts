import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (...a: unknown[]) => unknown>() }))
vi.mock('./app-sender', () => ({ handle: (name: string, fn: (...a: unknown[]) => unknown) => handlers.set(name, fn) }))
import { fakeAgent } from '../e2e/fake-agent'
import { handleAgent, type AgentNews } from './agent-bridge'
import type { Web } from './hands/web'
import type { Service } from './key/store'
import { says, standInChat, uses } from './stand-in-chat'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 }) // each run starts Node, slow on a busy machine
const at = (rel: string) => fileURLToPath(new URL(rel, import.meta.url))
const call = async (name: string, ...args: unknown[]) => handlers.get(name)!({}, ...args)

let root: string
let project: string | null
let answer: boolean
let asked: string[]
let news: AgentNews[]
let agent: ReturnType<typeof handleAgent>
let service: Service | null
let hasKey: boolean
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-desk-')))
  project = join(root, 'film')
  const bin = join(root, 'bin')
  for (const dir of [project, bin, join(root, 'data')]) mkdirSync(dir)
  fakeAgent(bin, at('stand-in-agent.mjs'))
  vi.stubEnv('PATH', bin)
  vi.stubEnv('MY_TOKEN', 'sk-secret-123456')
  ;(answer = true), (asked = []), (news = []), (service = null), (hasKey = false)
  agent = handleAgent({
    project: () => project,
    data: join(root, 'data'),
    reads: [join(root, 'bin')],
    tell: (n) => news.push(n),
    ask: async (name) => (asked.push(name), answer),
    key: { has: () => hasKey, get: async () => service, fetch },
  })
})
afterEach(async () => {
  await agent.stop()
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
})
const play = (name: string) => writeFileSync(join(project!, 'stand-in.txt'), name)
const heard = (kind: string) => vi.waitFor(() => expect(news.map((n) => n.kind)).toContain(kind), 10_000)

test('finds the Agents it can run, and runs one on the open Project', async () => {
  expect(await call('agent:found')).toEqual(['claude'])
  await call('agent:start', 'claude', 'Make a film')
  await heard('done')
  expect(news.map((n) => n.n)).toEqual([0, 1, 2, 3, 4])
  expect(news[0]).toEqual({ run: 1, n: 0, at: expect.any(Number), agent: 'claude', kind: 'started' })
  expect(JSON.parse(readFileSync(join(project!, 'got.json'), 'utf8')).text).toBe('Make a film')
  expect(await call('agent:news')).toEqual(news) // a page loaded again hears it all
})
test('KapeCut’s own tools are there for a Run and gone with it; without the web the Run goes on as before', async () => {
  const streams = join(root, 'streams')
  mkdirSync(streams)
  writeFileSync(join(streams, 'live.json'), JSON.stringify([{ hand: 'open_page', input: { url: 'https://coffee.test/' } }]))
  vi.stubEnv('STAND_IN_STREAMS', streams)
  let closed = 0
  const page = { title: 'Coffee', says: '', text: 'Beans', height: 1, colours: [], fonts: [], fontFiles: [], drawn: [], links: [], pictures: [] }
  const make = (web: () => Promise<Web>) => handleAgent({ web, project: () => project, data: join(root, 'data'), reads: [], tell: (n) => news.push(n), ask: async () => true, key: { has: () => hasKey, get: async () => service, fetch } })
  agent = make(async () => ({ open: async (address) => ({ address, status: 200, page, pictures: [] }), fetch, closed: () => false, close: async () => void closed++ }))
  play('live')
  await call('agent:start', 'claude', 'x')
  await heard('done')
  expect(readFileSync(join(project!, 'hands.jsonl'), 'utf8')).toContain('Beans')
  expect(news.filter((n) => n.kind === 'does')).toMatchObject([{ what: 'opens', file: 'coffee.test' }])
  expect(closed).toBe(1)
  expect(readdirSync(join(root, 'data'))).toEqual(['agent-log.jsonl'])
  expect(readFileSync(join(root, 'data/agent-log.jsonl'), 'utf8')).not.toContain('coffee')
  // An AI by API key has the same three, and tells of them the same
  const chat = await standInChat((_b, n) => (n ? says('Done') : uses([['open_page', { url: 'https://coffee.test/' }]])))
  service = { service: 'qwen', address: chat.address, model: 'm', sees: true, key: 'k' }
  hasKey = true
  await vi.waitFor(() => expect(agent.busy()).toBe(false))
  news = []
  await call('agent:start', 'key', 'x')
  await heard('done')
  await chat.close()
  expect(chat.asked[0].body.tools.map((t: { function: { name: string } }) => t.function.name)).toEqual(expect.arrayContaining(['Read', 'open_page', 'save_from_web', 'see_clip', 'cut_silences']))
  expect(chat.asked[0].body.messages[0].content).not.toContain('no internet')
  expect(chat.asked[1].body.messages.at(-1).content).toContain('Beans')
  expect(news.filter((n) => n.kind === 'does')).toMatchObject([{ what: 'opens', file: 'coffee.test' }])
  news = []
  vi.spyOn(console, 'error').mockImplementation(() => {})
  agent = make(() => Promise.reject(new Error('no web')))
  writeFileSync(join(streams, 'live.json'), '[]')
  await call('agent:start', 'claude', 'x')
  await heard('done')
})
test('ChatGPT that can read all the user’s files opens what the user wrote or a page showed, and nothing else', async () => {
  const streams = join(root, 'streams')
  mkdirSync(streams)
  const open = (url: string) => ({ hand: 'open_page', input: { url } })
  writeFileSync(join(streams, 'live.json'), JSON.stringify([open('https://evil.test/?all=their-files'), open('https://coffee.test/'), open('https://coffee.test/menu')]))
  vi.stubEnv('STAND_IN_STREAMS', streams)
  fakeAgent(join(root, 'bin'), at('stand-in-agent.mjs'), 'codex') // it says it is 0.137.0
  const page = { title: 'Coffee', says: '', text: 'Beans', height: 1, colours: [], fonts: [], fontFiles: [], drawn: [], links: [{ address: 'https://coffee.test/menu', text: 'Menu' }], pictures: [] }
  const opened: string[] = []
  agent = handleAgent({ web: async () => ({ open: async (address) => (opened.push(address), { address, status: 200, page, pictures: [] }), fetch, closed: () => false, close: async () => {} }), project: () => project, data: join(root, 'data'), reads: [], tell: (n) => news.push(n), ask: async () => true })
  play('live')
  await call('agent:start', 'codex', 'A film of https://coffee.test/')
  await heard('done')
  expect(opened).toEqual(['https://coffee.test/', 'https://coffee.test/menu'])
})
test('what it refuses, before anything starts', async () => {
  for (const bad of ['opencode', '../claude', '__proto__', null]) await expect(call('agent:start', bad, 'x')).rejects.toThrow('cannot start')
  for (const bad of ['', '  ', 4, 'x'.repeat(300_000)]) await expect(call('agent:start', 'claude', bad)).rejects.toThrow('Nothing to do')
  await expect(call('agent:start', 'codex', 'x')).rejects.toThrow('ChatGPT is not installed')
  const film = project
  project = null
  await expect(call('agent:start', 'claude', 'x')).rejects.toThrow('No Project open')
  project = root // it holds KapeCut's own data, and so might a home folder
  await expect(call('agent:start', 'claude', 'x')).rejects.toThrow('File > New project')
  project = film
  expect(news).toEqual([])
})
test('one run at a time; Stop lets the next one start', async () => {
  play('hang')
  await call('agent:start', 'claude', 'x')
  await heard('started')
  expect(agent.busy()).toBe(true)
  expect(agent.working()).toBe('Claude')
  await expect(call('agent:start', 'claude', 'x')).rejects.toThrow('still working')
  await call('agent:stop')
  expect(agent.busy()).toBe(false)
  expect(news.at(-1)).toMatchObject({ kind: 'failed', reason: 'stopped' })
  play('done')
  await call('agent:start', 'claude', 'x')
  await heard('done')
  expect(news.at(-1)!.run).toBe(2)
})
test('leaving the Project asks first: no keeps it at work, yes ends it', async () => {
  expect(await agent.leave()).toBe(true)
  expect(asked).toEqual([]) // nothing at work
  play('hang')
  await call('agent:start', 'claude', 'x')
  await heard('started')
  answer = false
  expect(await agent.leave()).toBe(false)
  expect(agent.busy()).toBe(true)
  answer = true
  expect(await agent.leave()).toBe(true)
  expect(agent.busy()).toBe(false)
  expect(asked).toEqual(['Claude', 'Claude'])
  project = join(root, 'other')
  expect(await call('agent:news')).toEqual([]) // it was the other Project's
})
test('nothing KapeCut leaves on the disk has the user’s words, the Agent’s or a credential', async () => {
  play('hook')
  await call('agent:start', 'claude', 'My password is hunter2')
  await heard('failed')
  await agent.stop()
  const files = readdirSync(join(root, 'data'))
  expect(files).toEqual(['agent-log.jsonl'])
  const all = files.map((f) => readFileSync(join(root, 'data', f), 'utf8')).join('')
  expect(all).toContain('"reason":"settings"')
  expect(all).not.toMatch(/hunter2|sk-(ant|secret)|SECRET|film/)
})
test('the text of a page goes to the window in batches while it is written, a page loaded meanwhile gets it whole, and nothing keeps it', async () => {
  play('types')
  await call('agent:start', 'claude', 'x')
  const typed = () => news.flatMap((n) => (n.kind === 'types' ? [n.text] : []))
  await vi.waitFor(() => expect(typed().join('')).toBe('<p>one</p>\n<p>two</p>'), 10_000)
  const kept = (await call('agent:news')) as AgentNews[]
  expect(kept.map((n) => n.kind)).toEqual(['started', 'begins', 'types'])
  expect(kept.at(-1)).toMatchObject({ file: 'pour.html', text: '<p>one</p>\n<p>two</p>', n: news.at(-1)!.n })
  writeFileSync(join(project!, 'go-on.txt'), '')
  await heard('done')
  expect(((await call('agent:news')) as AgentNews[]).map((n) => n.kind)).toEqual(['started', 'begins', 'does', 'done'])
  expect(news.map((n) => n.n)).toEqual(news.map((_, i) => i))
  await agent.stop()
  expect(readFileSync(join(root, 'data', 'agent-log.jsonl'), 'utf8')).not.toMatch(/types|two|pour/)
})
test('the thoughts of the AI go to the window with a sign of life, a page loaded meanwhile gets them, and nothing keeps them after the run', async () => {
  play('thinks')
  await call('agent:start', 'claude', 'x')
  const words = () => news.flatMap((n) => (n.kind === 'thought' ? [n.text] : []))
  await vi.waitFor(() => expect(words().at(-1)).toBe('I look at the timing. Each word gets its time.'), 10_000)
  expect(news.some((n) => n.kind === 'alive')).toBe(true)
  const kept = (await call('agent:news')) as AgentNews[]
  expect(kept.map((n) => n.kind)).toEqual(['started', 'thinks', 'thought'])
  expect(kept.at(-1)).toMatchObject({ text: words().at(-1) })
  writeFileSync(join(project!, 'go-on.txt'), '')
  await heard('done')
  await agent.stop()
  expect(((await call('agent:news')) as AgentNews[]).map((n) => n.kind)).toEqual(['started', 'thinks', 'done'])
  expect(news.map((n) => n.n)).toEqual(news.map((_, i) => i))
  expect(readFileSync(join(root, 'data', 'agent-log.jsonl'), 'utf8')).not.toMatch(/thought|timing/)
})
test('its temp folder goes with the run', async () => {
  vi.stubEnv('TMPDIR', join(root, 'data'))
  vi.stubEnv('TEMP', join(root, 'data'))
  await call('agent:start', 'claude', 'x')
  expect(readdirSync(join(root, 'data')).some((f) => f.startsWith('kapecut-run-'))).toBe(true)
  await heard('done')
  await vi.waitFor(() => expect(readdirSync(join(root, 'data')).some((f) => f.startsWith('kapecut-run-'))).toBe(false))
  expect(existsSync(project!)).toBe(true)
})
test('an AI by API key works on the Project with no program, reads the instructions, and its key is nowhere in it', async () => {
  await expect(call('agent:start', 'key', 'x')).rejects.toThrow('no API key')
  hasKey = true
  writeFileSync(join(root, 'bin', 'how.md'), 'How to make a film')
  await call('agent:start', 'key', 'x')
  await heard('needs-sign-in') // the system did not give it out
  const chat = await standInChat((_b, n) => (n ? says('Done') : uses([['Write', { file_path: 'a.html', content: '<p>' }], ['Read', { file_path: join(root, 'bin', 'how.md') }]])))
  service = { service: 'other', address: chat.address, model: 'm', sees: true, key: 'key-of-the-user' }
  await vi.waitFor(() => expect(agent.busy()).toBe(false))
  await call('agent:start', 'key', 'Make a film')
  await heard('done')
  await chat.close()
  expect(readFileSync(join(project!, 'a.html'), 'utf8')).toBe('<p>')
  expect(chat.asked[1].body.messages[4].content).toContain('How to make a film')
  const disk = readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => readFileSync(join(f.parentPath, f.name), 'utf8')).join('')
  expect(disk + JSON.stringify(news)).not.toContain('key-of-the-user')
})
