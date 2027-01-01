import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, statSync, utimesSync } from 'node:fs'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { lineSays, type CaptionsNews } from '../renderer/captions/says'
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
let opened: ReturnType<typeof captionWords>[] = []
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
  await Promise.all(opened.splice(0).map((words) => words.stop())) // one still at work would hear the next test's clip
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
/** A sound file of the user's, as KapeCut puts one in. */
function sound(name: string, voice: boolean, tone = 'sine=d=1') {
  const list = join(project, '.kapecut/footage.json')
  const { clips = [], files = [] } = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : {}
  const file = `footage/${name}`
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', tone, join(project, file)])
  writeFileSync(list, JSON.stringify({ version: 1, clips, files: [...files.filter((f: { file: string }) => f.file !== file), { kind: 'sound', file, name, seconds: 1, voice }] }))
}
const film = (captions?: unknown) => writeFileSync(join(project, 'project.json'), JSON.stringify({ size: { w: 90, h: 160 }, scenes: ['a.html'], ...(captions !== undefined && { captions }) }))
const brief = (captions: boolean) => writeFileSync(join(project, '.kapecut/brief.json'), JSON.stringify({ version: 1, way: 'scratch', notes: '', captions }))

const makeTools = (more = {}) => speechTools({ dir: join(root, 'data', 'speech'), files, licences: resolve('resources/licences/speech'), fetch, online: () => true, tell: () => {}, ...more })
/** A KapeCut with this test's Project open. at: says which one, when it opens another. */
function open(hear: Hear = async (sound) => [['Hello', 0, sound.length / 32_000]], more = {}, at = ((mine) => () => mine)(project)) {
  let words: ReturnType<typeof captionWords>
  const tools = makeTools({ tell: () => words?.tell(), ...more })
  words = captionWords({ project: at, tools, bytes: 584_000_000, video: async () => {}, hear, over: () => over++, tell: (n) => news.push(n), heard: () => heard.push('heard'), turned: () => {} })
  opened.push(words)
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
  clip('sea'), film({}), brief(true)
  const { words } = open(async () => [])
  await words.want()
  await until(() => words.state().silent)
  words.seen()
  expect(words.state().silent).toBe(false)
  await words.look()
  expect([words.busy(), words.state().silent]).toEqual([false, false])
})

test('Stop ends the download; the next try goes on where it was', async () => {
  clip('talk'), film({}), brief(true)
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

const told = () => JSON.parse(readFileSync(join(project, '.kapecut/brief.json'), 'utf8')).captions
const has = () => JSON.parse(readFileSync(join(project, 'project.json'), 'utf8')).captions
const half = (tools: ReturnType<typeof makeTools>) => until(() => { const s = tools.state(); return s.kind === 'getting' && s.done > 0.7 })

test('a Yes is kept and fetches at once; a No is kept, fetches nothing and is never spoken of', async () => {
  clip('talk'), film()
  how = 'half'
  const { words, tools } = open()
  await words.look()
  expect([words.state().told, lineSays(words.state())]).toEqual([undefined, null])
  await words.answer(true)
  await half(tools)
  expect([told(), words.state().told]).toEqual([true, true])
  await words.answer(false)
  expect([told(), words.state().told, tools.state().kind, words.busy(), lineSays(words.state())]).toEqual([false, false, 'stopped', false, null])
  asked = []
  await words.want()
  expect([words.busy(), asked]).toEqual([false, []])
})

test('Stop is a No that is kept: the line offers it once more, and the next launch fetches nothing and says nothing', async () => {
  clip('talk'), film()
  how = 'half'
  const first = open()
  await first.words.answer(true)
  await half(first.tools)
  await first.words.answer(false, true)
  expect([told(), lineSays(first.words.state())?.button]).toEqual([false, 'Get it'])
  asked = []
  await first.words.want() // the film is started, or gone on with
  await first.words.soon(60_000, new AbortController().signal)
  const next = open()
  await next.tools.look()
  await next.words.want()
  expect([next.words.busy(), lineSays(next.words.state()), asked]).toEqual([false, null, []])
  how = 'fine'
  await first.words.answer(true)
  await until(() => heard.length)
  expect(told()).toBe(true)
})

test('KapeCut that closes is no answer: the next launch goes on', async () => {
  clip('talk'), film()
  how = 'half'
  const { words, tools } = open()
  await words.answer(true)
  await half(tools)
  await words.stop()
  expect(told()).toBe(true)
  how = 'fine'
  await open().words.want()
  await until(() => heard.length)
})

test('a film that has captions loses them with a Stop and gets the same ones back; asked for again later, the size is said first', async () => {
  clip('talk'), film({ color: '#ffffff' })
  how = 'half'
  const { words, tools } = open()
  await words.want()
  expect(asked).toEqual([]) // nobody said yes on this computer
  await words.answer(true)
  await half(tools)
  await words.answer(false, true)
  expect(has()).toBeUndefined()
  await words.answer(true)
  expect(has()).toEqual({ color: '#ffffff' })
  await words.answer(false)
  film({}) // "add captions", through Ask for a change
  const next = open()
  await next.tools.look()
  await next.words.want()
  expect([lineSays(next.words.state())?.button, next.words.busy()]).toEqual(['Get it', false])
})

test('captions that are on screen already stay when more is stopped', async () => {
  clip('talk'), film({}), brief(true)
  const { words } = open()
  await words.want()
  await until(() => heard.length && !words.busy())
  await words.answer(false, true)
  expect(has()).toEqual({})
})

test('two answers one after the other: the last one counts', async () => {
  clip('talk'), film()
  how = 'half'
  const { words, tools } = open()
  await Promise.all([words.answer(true), words.answer(false)])
  expect([told(), words.busy(), tools.busy()]).toEqual([false, false, false])
})

test('stopped while it listens, it stays stopped, so KapeCut can close', async () => {
  clip('talk'), film({}), brief(true)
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
  clip('talk'), film({}), brief(true)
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
  clip('bad'), clip('good', 2), film({}), brief(true)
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

test('a clip that could not be heard in one Project does not keep the next one from being heard', async () => {
  clip('bad'), film({}), brief(true)
  let broken = true
  const { words } = open(async () => {
    if (broken) throw new Error('crashed')
    return [['Yes', 0, 1]]
  }, {}, () => project)
  await words.want()
  await until(() => words.state().failed && !words.busy())
  broken = false
  project = join(root, 'other')
  for (const d of ['footage', '.kapecut']) mkdirSync(join(project, d), { recursive: true })
  clip('good'), film({}), brief(true)
  await words.look()
  await until(() => heard.length)
  expect(Object.keys(await wordsIn(project))).toEqual(['footage/good.voice.flac'])
})

test('stopped just before it waits for the words, the AI does not wait', async () => {
  clip('talk'), film({}), brief(true)
  const { words } = open((_sound, stop) => new Promise((_, fail) => stop.addEventListener('abort', () => fail(stop.reason))))
  await words.want()
  await until(() => words.state().hearing !== null)
  const since = Date.now()
  await words.soon(5000, AbortSignal.abort())
  expect(Date.now() - since).toBeLessThan(2000)
})

test('the AI waits a while for words that are on their way, never for the download', async () => {
  clip('talk'), film({}), brief(true)
  let go = () => {}
  const { words, tools } = open(() => new Promise((done) => (go = () => done([['Hi', 0, 1]]))))
  how = 'half'
  await words.want()
  const none = new AbortController().signal
  const since = Date.now()
  await words.soon(10_000, none) // it is still fetched
  expect(Date.now() - since).toBeLessThan(2000)
  expect(await Promise.race([words.soon(10_000, none, true).then(() => 'went on'), new Promise((r) => setTimeout(r, 200, 'waits'))])).toBe('waits') // of many clips, it does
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

test('of many clips the AI waits for the download, and goes on without the words once that fails or is stopped', async () => {
  clip('talk'), film({}), brief(true)
  const { words, tools } = open(async () => [])
  const none = new AbortController().signal
  how = 'other' // what comes is not what it should be
  await words.want()
  await until(() => tools.state().kind === 'problem')
  expect(words.busy()).toBe(true) // the user can try again
  const since = Date.now()
  await words.soon(20_000, none, true)
  how = 'half'
  await words.stop()
  words.begin()
  await half(tools)
  const waited = words.soon(20_000, none, true)
  await tools.stop()
  await waited
  expect(Date.now() - since).toBeLessThan(6000)
})

test('a sound file that is a voice is heard as a clip is, and music is not', async () => {
  sound('my-voice.m4a', true), sound('song.wav', false), film({}), brief(true)
  const { words } = open(async () => [['Hello', 0, 1]])
  await words.want()
  await until(() => !words.busy() && !words.state().waits)
  expect(await wordsIn(project)).toEqual({ 'footage/my-voice.m4a': [['Hello', 0, 1]] })
  expect(words.state()).toMatchObject({ sounds: true, waits: false })
  expect(words.state().voiceless).toBeUndefined()
})

test('another recording under the same name is heard again, of the same size too; the same one with a new time is not', async () => {
  sound('voice.wav', true), film({}), brief(true)
  let tries = 0
  const { words } = open(async () => [[`take ${++tries}`, 0, 1]])
  const heardNow = async () => (await words.look(), await until(() => !words.busy() && !words.state().waits), (await wordsIn(project))['footage/voice.wav'][0][0])
  await words.want()
  expect(await heardNow()).toBe('take 1')
  const { size } = statSync(join(project, 'footage/voice.wav'))
  utimesSync(join(project, 'footage/voice.wav'), 1, 1)
  expect(await heardNow()).toBe('take 1')
  sound('voice.wav', true, 'sine=f=900:d=1')
  expect(statSync(join(project, 'footage/voice.wav')).size).toBe(size)
  expect(await heardNow()).toBe('take 2')
})

test('said to be music, its words go; a voice again, it is heard again', async () => {
  sound('talk.wav', true), film({}), brief(true)
  const { words } = open(async () => [['Hello', 0, 1]])
  await words.want()
  await until(() => !words.busy() && !words.state().waits)
  sound('talk.wav', false)
  const before = heard.length
  await words.look()
  expect([await wordsIn(project), heard.length, words.state().voiceless]).toEqual([{}, before + 1, true])
  words.seen()
  expect(words.state().voiceless).toBeUndefined()
  sound('talk.wav', true)
  await words.look()
  await until(() => !words.busy())
  expect(Object.keys(await wordsIn(project))).toEqual(['footage/talk.wav'])
})

test('a film that was to have captions against the user\'s No says so, until they read it or ask for them', async () => {
  sound('talk.wav', true), film(), brief(false)
  const { words } = open()
  await words.look()
  words.refuse()
  expect(lineSays(words.state())!.text).toMatch(/^Your film has no captions/)
  words.seen()
  expect(lineSays(words.state())).toBeNull()
})

test('a words list that cannot be used is not written over with only the new words', async () => {
  clip('talk'), film({}), brief(true)
  const file = join(project, '.kapecut/words.json')
  writeFileSync(file, '{ "version": 1, "clips": { "footage/old.voice.flac"')
  const { words } = open()
  await words.want()
  await until(() => words.state().failed && !words.busy())
  expect(readFileSync(file, 'utf8')).toBe('{ "version": 1, "clips": { "footage/old.voice.flac"')
})
