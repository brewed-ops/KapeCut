import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (...a: unknown[]) => unknown>() }))
vi.mock('./app-sender', () => ({ handle: (name: string, fn: (...a: unknown[]) => unknown) => handlers.set(name, fn) }))
import { handleAgent, type AgentNews } from './agent-bridge'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 }) // each run starts Node, slow on a busy machine
const at = (rel: string) => fileURLToPath(new URL(rel, import.meta.url))
const call = async (name: string, ...args: unknown[]) => handlers.get(name)!({}, ...args)

let root: string
let project: string | null
let answer: boolean
let asked: string[]
let news: AgentNews[]
let agent: ReturnType<typeof handleAgent>
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-desk-')))
  project = join(root, 'film')
  const bin = join(root, 'bin')
  for (const dir of [project, bin, join(root, 'data')]) mkdirSync(dir)
  if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${at('stand-in-agent.mjs')}" %*\r\n`)
  else {
    writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${at('stand-in-agent.mjs')}" "$@"\n`)
    chmodSync(join(bin, 'claude'), 0o755)
  }
  vi.stubEnv('PATH', bin)
  vi.stubEnv('MY_TOKEN', 'sk-secret-123456')
  ;(answer = true), (asked = []), (news = [])
  agent = handleAgent({
    project: () => project,
    data: join(root, 'data'),
    reads: [join(root, 'bin')],
    tell: (n) => news.push(n),
    ask: async (name) => (asked.push(name), answer),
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
