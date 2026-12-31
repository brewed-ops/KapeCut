import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { runAgent, type Run } from './agent-run'
import { agentArgs, type AgentEvent, type ProgramName } from './agents'
import { HOST } from './terminal'

// Every run here is of the stand-in: no real Agent, no account.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 }) // each run starts Node, slow on a busy machine
const at = (rel: string) => fileURLToPath(new URL(rel, import.meta.url))
let root: string
let project: string
let program: string
const runs: Run[] = []
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-agent-')))
  project = join(root, "Film & 'Tea' (1)")
  const bin = join(root, 'pro & grams %PATH% (x)') // what a user's folder may be named
  mkdirSync(project)
  mkdirSync(bin)
  if (process.platform === 'win32') {
    copyFileSync(at('stand-in-agent.mjs'), join(bin, 'stand-in.mjs'))
    program = join(bin, 'agent.cmd') // as npm makes one
    writeFileSync(program, `@ECHO off\r\n"${process.execPath}" "%~dp0stand-in.mjs" %*\r\n`)
  } else {
    program = join(bin, 'agent.mjs')
    copyFileSync(at('stand-in-agent.mjs'), program)
    chmodSync(program, 0o755)
  }
})
afterEach(async () => {
  await Promise.all(runs.splice(0).map((r) => r.stop()))
  rmSync(root, { recursive: true, force: true, maxRetries: 10 })
})

function start(play: string, o: { agent?: ProgramName; text?: string; silence?: number; settle?: number } = {}) {
  const heard: AgentEvent[] = []
  const agent = o.agent ?? 'claude'
  const env = { ...process.env, STAND_IN: play, STAND_IN_STREAMS: at('agent-streams') }
  const run = runAgent({ agent, program, args: agentArgs(agent, HOST, join(root, 'set & tings.json')), env, project, text: o.text ?? 'Make a film', on: (e) => heard.push(e), silence: o.silence, settle: o.settle })
  runs.push(run)
  return { run, heard }
}
const got = () => JSON.parse(readFileSync(join(project, 'got.json'), 'utf8')) as { args: string[]; text: string }
const children = () => JSON.parse(readFileSync(join(project, 'children.json'), 'utf8')) as number[]
const alive = (pid: number) => {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}
const allGone = (pids: number[]) => vi.waitFor(() => expect(pids.filter(alive)).toEqual([]), 5000)

test.each(['claude', 'codex'] as const)('%s: a run says what it does, then done, once', async (agent) => {
  const { run, heard } = start('done', { agent })
  expect(await run.ended).toEqual({ kind: 'done' })
  expect(heard[0]).toEqual({ kind: 'started' })
  expect(heard).toContainEqual({ kind: 'does', what: 'runs', file: null })
  expect(heard.filter((e) => e.kind === 'done')).toHaveLength(1)
  expect(heard.at(-1)).toEqual({ kind: 'done' })
})

test('the text of a page comes after the event that says which page it is, also when both are in one line', async () => {
  writeFileSync(join(root, 'live.json'), JSON.stringify([{ write: 'pour.html', text: '<p>one</p>', ms: 50 }]))
  const heard: object[] = []
  const env = { ...process.env, STAND_IN: 'live', STAND_IN_STREAMS: root }
  const run = runAgent({ agent: 'claude', program, args: [], env, project, text: 'x', on: (e) => heard.push(e), aside: (a) => heard.push(a) })
  runs.push(run)
  await run.ended
  expect(heard.slice(1, 3)).toEqual([{ kind: 'begins', what: 'writes', file: 'pour.html' }, { kind: 'types', file: 'pour.html', text: '<p>one</p>' }])
})

test('the user’s words come through as they are, on standard input, and are in no argument', async () => {
  const text = 'Say "it\'s 50% off" & $(touch owned) `touch owned`\r\n%PATH% ^ | > owned ; !x! \\\n/logout ☕'
  await start('done', { text }).run.ended
  expect(got().text).toBe(text)
  expect(got().args).toEqual(agentArgs('claude', HOST, join(root, 'set & tings.json')))
  expect(existsSync(join(project, 'owned'))).toBe(false)
})

test.each(['claude', 'codex'] as const)('%s: a crash, no sign-in and a used-up plan each say which', async (agent) => {
  expect(await start('crash', { agent }).run.ended).toMatchObject({ kind: 'failed', reason: 'crashed', detail: 'Segmentation fault' })
  expect((await start('no-sign-in', { agent }).run.ended).kind).toBe('needs-sign-in')
  expect((await start('used-up', { agent }).run.ended).kind).toBe('plan-used-up')
})
test('garbage is no event, and no done', async () => {
  const { run, heard } = start('garbage')
  expect(await run.ended).toMatchObject({ kind: 'failed', reason: 'crashed' })
  expect(heard).toHaveLength(1)
})
test('a character cut in two between reads is whole', async () => {
  const { run, heard } = start('split')
  await run.ended
  expect(heard[0]).toEqual({ kind: 'says', text: 'Caffè ☕ ready' })
})
test('a hook that breaks the run gives a clear message, without the secret it printed', async () => {
  const end = await start('hook').run.ended
  expect(end).toMatchObject({ kind: 'failed', reason: 'settings', message: expect.stringContaining('the way it is set up on this computer') })
  expect(JSON.stringify(end)).not.toContain('sk-ant')
})
test('a program that is not there', async () => {
  program = join(root, 'gone.exe')
  expect(await start('done').run.ended).toMatchObject({ kind: 'failed', reason: 'not-installed' })
})

test('one ended while it is only just starting', async () => {
  const { run, heard } = start('hang')
  await run.stop()
  expect(heard.at(-1)).toMatchObject({ kind: 'failed', reason: 'stopped' })
})
test('one that hangs is ended after the silence', async () => {
  expect(await start('hang', { silence: 700 }).run.ended).toMatchObject({ kind: 'failed', reason: 'silent' })
})
test('one that is done but stays is ended, and it was done', async () => {
  expect(await start('done-stays', { settle: 200 }).run.ended).toEqual({ kind: 'done' })
})
const running = (heard: AgentEvent[]) => vi.waitFor(() => expect(heard).toContainEqual({ kind: 'started' }), 10_000)
test('Stop ends one that does not listen, and says stopped once', async () => {
  const { run, heard } = start('deaf')
  await running(heard)
  await Promise.all([run.stop(), run.stop()])
  expect(heard.filter((e) => e.kind === 'failed')).toEqual([expect.objectContaining({ reason: 'stopped' })])
})
test('Stop ends everything it started, a program in a group of its own too', async () => {
  const { run, heard } = start('children')
  await running(heard)
  const pids = children()
  expect(pids.filter(alive)).toHaveLength(2)
  await run.stop()
  await allGone(pids)
})
// Windows has no groups, and the tree is gone with the program: what a finished run leaves there is not found.
test.skipIf(process.platform === 'win32')('what a finished run left at work is ended too, and it does not hold the run open', async () => {
  const { run } = start('done-leaves-child')
  expect(await run.ended).toEqual({ kind: 'done' })
  await allGone(children())
})
