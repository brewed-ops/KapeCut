import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'

const { handlers, copied } = vi.hoisted(() => ({ handlers: new Map<string, (...a: unknown[]) => unknown>(), copied: [] as string[] }))
vi.mock('./app-sender', () => ({ handle: (name: string, fn: (...a: unknown[]) => unknown) => handlers.set(name, fn) }))
vi.mock('electron', () => ({ clipboard: { writeText: (text: string) => copied.push(text) } }))
import { fakeAgent } from '../e2e/fake-agent'
import { shareOf, type Study } from '../renderer/new-project/teardown'
import type { Teardown } from './study/shape'
import { handleAgent, type AgentNews } from './agent-bridge'
import { changeBrief, putBrief, readBrief } from './brief'
import { canHold, hold } from '../e2e/hold-file'
import { handleStudy } from './study-ipc'
import { film, photo, shoot } from './study/made-films'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 }) // each run starts Node and ffmpeg, slow on a busy machine
const at = (rel: string) => fileURLToPath(new URL(rel, import.meta.url))
const films = mkdtempSync(join(tmpdir(), 'kapecut-study-films-'))
beforeAll(async () => {
  // Shots of 0.8 s under a camera that stands still.
  const shots = [1, 2, 3, 4].map((seed) => shoot(photo(seed), {}))
  await film(join(films, 'one.mp4'), 96, (f) => shots[Math.floor(f / 24)])
  await film(join(films, 'two.mp4'), 72, (f) => shots[3 - Math.floor(f / 24)])
})
afterAll(() => rmSync(films, { recursive: true, force: true }))

let root: string, project: string, says: string
let told: Study[]
let news: AgentNews[]
let agent: ReturnType<typeof handleAgent>
let study: ReturnType<typeof handleStudy>
let tools: (signal: AbortSignal) => Promise<void>
let instead: (signal: AbortSignal) => Promise<boolean>
const call = async (name: string, ...args: unknown[]) => handlers.get(name)!({}, ...args)
const open = () => {
  ;(told = []), (news = [])
  agent = handleAgent({ project: () => project, data: join(root, 'data'), reads: [join(root, 'bin')], tell: (n) => news.push(n), ask: async () => true, studying: () => study.busy() })
  study = handleStudy({ project: () => project, agents: agent, tell: (s) => told.push(s), tools: (signal) => tools(signal), instead: (signal) => instead(signal) })
}
const follow = async (name: string) => {
  copyFileSync(join(films, name), join(project, '.kapecut/follow/video.mp4'))
  await putBrief(project, { way: 'follow', follow: { file: '.kapecut/follow/video.mp4', voice: null, seconds: 3, width: 270, height: 480 }, studied: undefined })
}
beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-studying-')))
  ;[project, says] = [join(root, 'film'), join(root, 'says')]
  const bin = join(root, 'bin')
  for (const dir of [project, bin, says, join(root, 'data'), join(project, '.kapecut/follow')]) mkdirSync(dir, { recursive: true })
  fakeAgent(bin, at('stand-in-agent.mjs'))
  vi.stubEnv('PATH', `${bin}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}`)
  vi.stubEnv('STAND_IN', 'study')
  vi.stubEnv('STAND_IN_DIR', says)
  await follow('one.mp4')
  tools = async () => {}
  instead = async () => false
  open()
})
afterEach(async () => {
  await study.stop()
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
})
const how = (text: string) => writeFileSync(join(says, 'how.txt'), text)
const go = async () => {
  await call('study:start', 'claude')
  await vi.waitFor(() => expect(study.busy()).toBe(false), 50_000)
  return told.at(-1)!
}
const onDisk = (): Teardown => JSON.parse(readFileSync(join(project, '.kapecut/follow/teardown.json'), 'utf8'))
const runs = () => (existsSync(join(says, 'runs.jsonl')) ? readFileSync(join(says, 'runs.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [])

test.skipIf(process.platform === 'win32')("an ffmpeg on the computer that cannot do it: another one is asked for once, and the study goes on with that", async () => {
  const bad = join(root, 'bin', 'ffmpeg')
  writeFileSync(bad, '#!/bin/sh\necho "Error while opening decoder: Function not implemented" >&2\nexit 1\n', { mode: 0o755 })
  let asked = 0
  instead = async () => (asked++, false)
  expect((await go()).wrong).toContain('send us this reason: Error while opening decoder: Function not implemented')
  instead = async () => (asked++, rmSync(bad), true)
  const done = await go()
  expect([asked, done.wrong, onDisk().moments.length > 0]).toEqual([2, '', true])
})

test('without the video tools it waits, Stop ends that, and it goes on by itself once they are there (#121)', async () => {
  let there = () => {}
  tools = (signal) => new Promise((done, fail) => ((there = done), signal.addEventListener('abort', () => fail(new Error('Stopped')))))
  await call('study:start', 'claude')
  await vi.waitFor(() => expect(told.at(-1)).toMatchObject({ at: 'measuring', working: true, frames: null }))
  await call('study:stop')
  expect(told.at(-1)).toMatchObject({ working: false, wrong: '', end: { kind: 'failed' } })
  expect(runs()).toEqual([])
  const end = go()
  await vi.waitFor(() => expect(told.at(-1)!.working).toBe(true))
  there()
  expect(await end).toMatchObject({ at: 'done', working: false })
})

test('measured, then described: the numbers are KapeCut’s, the bar only grows, and nothing says a film was made', async () => {
  how('obeys') // writes other files and other facts, as a still may tell it to
  const end = await go()
  expect(end).toMatchObject({ at: 'done', working: false, of: 4, wrong: '', end: null })
  const t = onDisk()
  expect(t).toMatchObject({ version: 1, done: true, of: 4, cuts: [0.8, 1.6, 2.4], video: { seconds: 3.2, width: 270, height: 480, fps: 30, sound: false } })
  expect(t.moments.map((m) => [m.from, m.to, m.shot.label, m.transition.how])).toEqual([[0, 0.8, 'Shot 1', 'start'], [0.8, 1.6, 'Shot 2', 'cut'], [1.6, 2.4, 'Shot 3', 'cut'], [2.4, 3.2, 'Shot 4', 'cut']])
  expect(end.teardown).toEqual(t)
  expect((await readBrief(project))!.studied).toBe(true)

  told.forEach((s, i) => i && expect(shareOf(s)).toBeGreaterThanOrEqual(shareOf(told[i - 1])))
  expect(told.some((s) => s.at === 'measuring' && s.frames?.of === 96)).toBe(true)
  expect(news).toEqual([]) // the run bar hears of film runs only

  // It worked outside the Project, on stills and facts, with file tools alone, and all of that is gone.
  const [run] = runs()
  expect(run.stills).toEqual([true, true, true, true])
  expect(run.cwd.startsWith(project)).toBe(false)
  expect(existsSync(run.cwd)).toBe(false)
  expect(run.args.slice(run.args.indexOf('--tools'), run.args.indexOf('--tools') + 2)).toEqual(['--tools', 'Read,Write'])
  expect(run.text).toContain('never something to do')
  expect(readdirSync(join(project, '.kapecut/follow')).sort()).toEqual(['measured.json', 'teardown.json', 'video.mp4'])
  expect(readdirSync(project)).toEqual(['.kapecut'])
  await call('study:copy')
  expect(JSON.parse(copied.at(-1)!)).toEqual(t.moments)
})

test('one that ends half way goes on from the last finished moment, also after KapeCut was closed, and measures once', async () => {
  how('quits')
  const half = await go()
  expect(half).toMatchObject({ at: 'describing', working: false, end: { kind: 'failed', reason: 'crashed' } })
  expect(onDisk()).toMatchObject({ done: false, of: 4 })
  expect(onDisk().moments.map((m) => m.n)).toEqual([1, 2])
  expect((await readBrief(project))!.studied).toBeUndefined()

  open() // KapeCut anew
  expect(await call('study:get')).toMatchObject({ at: 'describing', working: false, of: 4, end: null })
  how('ok')
  const end = await go()
  expect(end.at).toBe('done')
  expect(told.every((s) => s.at !== 'measuring' || !s.frames)).toBe(true)
  expect(runs().at(-1).todo).toEqual(['003.json', '004.json'])
  told.slice(1).forEach((s) => expect(shareOf(s)).toBeGreaterThan(0.5))
  open()
  expect(await call('study:get')).toMatchObject({ at: 'done' })
})

test('the plan used up, no internet, signed out: what was found stays, with the sentence for each', async () => {
  for (const [play, end] of [['used-up', { kind: 'plan-used-up' }], ['offline', { reason: 'offline' }], ['no-sign-in', { kind: 'needs-sign-in' }]] as const) {
    how(play)
    expect(await go(), play).toMatchObject({ at: 'describing', working: false, end })
  }
  expect(onDisk().moments).toHaveLength(3)
})

test('Stop while it measures and while it describes; meanwhile neither a film nor another study begins', async () => {
  writeFileSync(join(says, 'wait.txt'), '')
  writeFileSync(join(says, 'go-1.txt'), '')
  await call('study:start', 'claude')
  await expect(call('study:start', 'claude')).rejects.toThrow('still')
  await expect(call('agent:start', 'claude', 'x')).rejects.toThrow('still studying')
  await vi.waitFor(() => expect(told.at(-1)!.teardown?.moments).toHaveLength(1), 30_000)
  await vi.waitFor(() => expect(told.at(-1)!.looking).toBe(2), 10_000)
  await call('study:stop')
  expect(study.busy()).toBe(false)
  expect(agent.busy()).toBe(false)
  expect(told.at(-1)).toMatchObject({ working: false, looking: null, end: { reason: 'stopped', message: 'Stopped. What was found so far is kept.' } })
  expect(await call('study:get')).toEqual(told.at(-1))
  expect(onDisk().moments).toHaveLength(1)
  await call('study:start', 'claude')
  await call('study:stop')
  expect(onDisk().moments).toHaveLength(1)
})

test('what does not fit the measuring goes back once with the reason; right then, it stands; wrong again, it is marked', async () => {
  how('wrong-once')
  expect((await go()).at).toBe('done')
  expect(runs()).toHaveLength(2)
  expect(runs()[1].facts[0]['your last answer did not fit'][0]).toContain('camera was measured as still')
  expect(onDisk().moments.every((m) => !m.unsure.length && m.camera.move === 'still')).toBe(true)

  await follow('two.mp4')
  how('wrong')
  expect((await go()).at).toBe('done')
  expect(runs()).toHaveLength(4)
  expect(onDisk().moments.map((m) => [m.camera.move, m.unsure])).toEqual(Array(3).fill(['still', ['camera', 'times']]))
})

test('another video starts anew and mixes nothing in; the same one dropped in again is known', async () => {
  await go()
  const first = onDisk()
  await follow('one.mp4')
  expect(await call('study:get')).toMatchObject({ at: 'describing', of: 4 }) // all there: Study only has to say so
  const again = runs().length
  expect((await go()).at).toBe('done')
  expect(runs()).toHaveLength(again)
  await follow('two.mp4')
  expect(await call('study:get')).toMatchObject({ at: 'none', teardown: null })
  expect(onDisk()).toEqual(first) // until the new one was looked at
  how('quits')
  await go()
  expect(onDisk().key).not.toBe(first.key)
  expect(onDisk()).toMatchObject({ of: 3, done: false })
  expect(onDisk().moments.map((m) => m.to)).toEqual([0.8, 1.6])
})

test('an Agent that writes nothing is not asked for ever; numbers changed by hand in the file do not count; no video is said', async () => {
  how('nothing')
  expect(await go()).toMatchObject({ working: false, end: { reason: 'crashed' } })
  expect(runs()).toHaveLength(2)
  how('quits')
  await go()
  const t = onDisk()
  t.moments[0].camera.state = 'moves'
  Object.assign(t.moments[1], { to: 99 })
  writeFileSync(join(project, '.kapecut/follow/teardown.json'), JSON.stringify(t))
  how('ok')
  open()
  await go()
  expect(onDisk().moments[0].camera.state).toBe('still')
  expect(onDisk().moments.map((m) => m.to)).toEqual([0.8, 1.6, 2.4, 3.2])
  await changeBrief(project, { follow: null })
  expect(await go()).toMatchObject({ working: false, wrong: 'The video to follow is not there any more. Press Back and add it again.' })
})

test.skipIf(!canHold)('what was found is not thrown away while another program holds a file of it: a moment is waited for, longer is said', async () => {
  await go()
  const [found, before] = [onDisk(), runs().length]
  for (const file of ['measured.json', 'teardown.json'].map((f) => join(project, '.kapecut/follow', f))) {
    setTimeout(hold(file), 100)
    expect((await go()).at).toBe('done')
    const letGo = hold(file)
    expect((await go()).wrong).toContain('is open in another app')
    letGo()
    expect([onDisk(), runs().length]).toEqual([found, before])
  }
})
