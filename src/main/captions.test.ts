import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { CaptionsNews } from '../renderer/captions/says'
import { captionWords, wordsIn, type Hear } from './captions'
import type { Fixed } from './fetched'
import { ENGINE, MODEL, speechTools, SPEECH, VOICE } from './speech-tools'

// Hearing what is said (#120), with three small files in place of the real ones and a stand-in for the ears.
vi.setConfig({ testTimeout: 30_000 })

let root: string, project: string
let how: 'fine' | 'half' | 'other'
let asked: { url: string; range?: string }[]
let held: ServerResponse[]
let close: () => Promise<unknown>
let files: Fixed[]
let news: CaptionsNews[], heard: string[], over: number

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'kapecut-captions-'))
  project = join(root, 'film')
  mkdirSync(join(project, 'footage'), { recursive: true })
  mkdirSync(join(project, '.kapecut'))
  ;(how = 'fine'), (asked = []), (held = []), (news = []), (heard = []), (over = 0)
  const all = Object.fromEntries([ENGINE[0], VOICE, MODEL].map((name, i) => [name, Buffer.alloc(100_000 * (i + 1), i + 1)]))
  const server = createServer((req, res) => {
    const data = all[req.url!.slice(1)]
    asked.push({ url: req.url!, ...(req.headers.range && { range: req.headers.range }) })
    const from = Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0)
    res.writeHead(from ? 206 : 200, { 'content-length': data.length - from, ...(from && { 'content-range': `bytes ${from}-${data.length - 1}/${data.length}` }) })
    if (how === 'other') return void res.end(Buffer.alloc(data.length - from, 9))
    if (how === 'fine' || req.url !== `/${MODEL}`) return void res.end(data.subarray(from))
    res.write(data.subarray(from, data.length / 2)), held.push(res)
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  files = Object.entries(all).map(([name, data]) => ({ name, addresses: [`${at}/${name}`], bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') }))
  close = () => (server.closeAllConnections(), new Promise((done) => server.close(done)))
})
afterEach(async () => {
  await close()
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
})

/** A clip of so many seconds of a tone, as KapeCut puts one in. */
function clip(name: string, seconds = 1) {
  const list = join(project, '.kapecut/footage.json')
  const clips = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')).clips : []
  writeFileSync(join(project, `footage/${name}.mp4`), 'x')
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=d=${seconds}`, join(project, `footage/${name}.voice.flac`)])
  writeFileSync(list, JSON.stringify({ version: 1, clips: [...clips, { file: `footage/${name}.mp4`, voice: `footage/${name}.voice.flac`, name, seconds, width: 90, height: 160 }] }))
}
const film = (captions?: unknown) => writeFileSync(join(project, 'project.json'), JSON.stringify({ size: { w: 90, h: 160 }, scenes: ['a.html'], ...(captions !== undefined && { captions }) }))
const brief = (captions: boolean) => writeFileSync(join(project, '.kapecut/brief.json'), JSON.stringify({ version: 1, way: 'scratch', notes: '', captions }))

const makeTools = (more = {}) => speechTools({ dir: join(root, 'data', 'speech'), files, licences: resolve('resources/licences/speech'), fetch, online: () => true, tell: () => {}, ...more })
function open(hear: Hear = async (sound) => [['Hello', 0, sound.length / 32_000]], more = {}) {
  let words: ReturnType<typeof captionWords>
  const tools = makeTools({ tell: () => words?.tell(), ...more })
  words = captionWords({ project: () => project, tools, bytes: 584_000_000, video: async () => {}, hear, over: () => over++, tell: (n) => news.push(n), heard: () => heard.push('heard') })
  return { words, tools }
}
const until = (what: () => unknown) => vi.waitFor(() => expect(what()).toBeTruthy(), { timeout: 20_000, interval: 10 })

test('the fixed files are the same for every computer but for the engine, which comes first, and all have a hash', () => {
  for (const [computer, all] of Object.entries(SPEECH)) {
    expect(all[0].name).toBe(computer === 'win32-x64' ? 'whisper-cli.exe' : ENGINE[0])
    expect(all.slice(-2)).toEqual(SPEECH['darwin-arm64'].slice(-2))
    expect(new Set(all.map((f) => f.name)).size).toBe(all.length)
    // jsDelivr answers 403 for a program.
    expect(all.flatMap((f) => f.addresses).filter((a) => a.includes('jsdelivr') && a.endsWith('.exe'))).toEqual([])
    for (const f of all) expect([/^[0-9a-f]{64}$/.test(f.sha256), f.addresses.every((a) => a.startsWith('https://'))]).toEqual([true, true])
  }
})

test('nothing is fetched before the user asked: the size is known, and it waits', async () => {
  clip('talk'), film({})
  const { words, tools } = open()
  await tools.look()
  await words.look()
  expect(words.state()).toMatchObject({ wanted: true, waits: true, size: 584, tools: { kind: 'missing' } })
  expect(asked).toEqual([])
})

test('then it is fetched, every clip is heard, and the words are in the Project with their times', async () => {
  clip('talk'), clip('more', 2), brief(true)
  const { words } = open()
  await words.want()
  await until(() => !words.busy() && !words.state().waits)
  expect(await wordsIn(project)).toEqual({ 'footage/talk.voice.flac': [['Hello', 0, 1]], 'footage/more.voice.flac': [['Hello', 0, 2]] })
  expect(readdirSync(join(root, 'data', 'speech')).sort()).toEqual(['SPEECH.txt', ENGINE[0], MODEL, VOICE].sort())
  expect([heard.length, over]).toEqual([2, 1])
  const far = news.flatMap((n) => n.hearing ?? [])
  expect(far).toEqual([...far].sort((a, b) => a - b))
  // Another clip is heard by itself, and only that one.
  clip('third')
  const before = asked.length
  await words.look()
  await until(async () => 'footage/third.voice.flac' in (await wordsIn(project)))
  await until(() => heard.length === 3)
  expect(asked).toHaveLength(before)
})

test('captions the user does not want are not listened for', async () => {
  clip('talk'), brief(false)
  const { words } = open()
  await words.want()
  expect([words.busy(), asked.length]).toEqual([false, 0])
  brief(true), film(false) // the film says so later
  await words.want()
  expect([words.busy(), asked.length]).toEqual([false, 0])
})

test('nobody speaks: said once', async () => {
  clip('sea'), film({})
  const { words } = open(async () => [])
  await words.want()
  await until(() => words.state().silent)
  words.seen()
  expect(words.state().silent).toBe(false)
  await words.look()
  expect([words.busy(), words.state().silent]).toEqual([false, false])
})

test('Stop ends the download; the next try goes on where it was', async () => {
  clip('talk'), film({})
  how = 'half'
  const { words, tools } = open()
  await words.want()
  await until(() => { const s = tools.state(); return s.kind === 'getting' && s.done > 0.7 })
  await until(() => statSync(join(root, 'data', `speech-new-${process.pid}`, MODEL)).size > 0) // counted before it is written
  await words.stop()
  expect([tools.state().kind, words.busy()]).toEqual(['stopped', false])
  await words.look()
  expect(words.busy()).toBe(false) // it does not start again by itself
  how = 'fine'
  asked = []
  words.begin()
  await until(() => heard.length)
  expect(asked.map((a) => a.url)).toEqual([`/${MODEL}`])
  const goesOnAt = Number(/^bytes=(\d+)-$/.exec(asked[0].range ?? '')?.[1])
  expect(goesOnAt).toBeGreaterThan(0) // the last piece may not have been on the disk yet when it was stopped
  expect(goesOnAt).toBeLessThanOrEqual(150_000)
})

test('after Stop the film is made without: nothing is fetched again until the user asks', async () => {
  clip('talk'), film({})
  how = 'half'
  const { words, tools } = open()
  await words.want()
  await until(() => { const s = tools.state(); return s.kind === 'getting' && s.done > 0.7 })
  await words.stop()
  how = 'fine'
  asked = []
  // The film is started, or gone on with.
  await words.want()
  await words.soon(60_000, new AbortController().signal)
  expect([words.busy(), tools.state().kind, asked]).toEqual([false, 'stopped', []])
  words.begin()
  await until(() => heard.length)
})

test('stopped while it listens, it stays stopped, so KapeCut can close', async () => {
  clip('talk'), film({})
  let hears = 0
  const { words } = open((_sound, stop) => new Promise((_, fail) => (hears++, stop.addEventListener('abort', () => fail(stop.reason)))))
  await words.want()
  await until(() => hears === 1)
  await words.stop()
  await new Promise((r) => setTimeout(r, 200))
  await words.look()
  expect([hears, words.busy()]).toEqual([1, false])
})

test('without the internet, and with files that are not the real ones, it says so and nothing is kept', async () => {
  clip('talk'), film({})
  const off = open(undefined, { online: () => false })
  await off.words.want()
  await until(() => off.tools.state().kind === 'problem')
  expect(off.tools.state()).toEqual({ kind: 'problem', why: 'offline' })
  await off.words.stop()
  how = 'other'
  const bad = open()
  await bad.words.want()
  await until(() => bad.tools.state().kind === 'problem')
  expect(bad.tools.state()).toEqual({ kind: 'problem', why: 'failed' })
  await bad.words.stop()
  expect(existsSync(join(root, 'data', 'speech'))).toBe(false)
})

test('a clip that cannot be heard is said, the others are heard, and it is not tried for ever', async () => {
  clip('bad'), clip('good', 2), film({})
  let tries = 0
  const { words } = open(async (sound) => {
    tries++
    if (sound.length < 40_000) throw new Error('crashed')
    return [['Yes', 0, 1]]
  })
  await words.want()
  await until(() => words.state().failed && !words.busy())
  await words.look()
  expect([tries, words.busy(), Object.keys(await wordsIn(project))]).toEqual([2, false, ['footage/good.voice.flac']])
})

test('the AI waits a while for words that are on their way, never for the download', async () => {
  clip('talk'), film({})
  let go = () => {}
  const { words, tools } = open(() => new Promise((done) => (go = () => done([['Hi', 0, 1]]))))
  how = 'half'
  await words.want()
  const none = new AbortController().signal
  const since = Date.now()
  await words.soon(10_000, none) // it is still fetched
  expect(Date.now() - since).toBeLessThan(2000)
  await words.stop()
  how = 'fine'
  words.begin()
  await until(() => tools.state().kind === 'ready' && words.state().hearing !== null)
  await words.soon(50, none)
  expect(await wordsIn(project)).toEqual({})
  const waited = words.soon(20_000, none)
  await until(() => (go(), !words.busy()))
  await waited
  expect(Object.keys(await wordsIn(project))).toHaveLength(1)
})
