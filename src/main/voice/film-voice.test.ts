import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { fakeAgent } from '../../e2e/fake-agent'
import { SPEAK } from '../../renderer/voice/voice'

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (...a: unknown[]) => unknown>() }))
vi.mock('../app-sender', () => ({ handle: (name: string, fn: (...a: unknown[]) => unknown) => handlers.set(name, fn) }))
import { handleAgent, type AgentNews } from '../agent-bridge'
import { openUndoList } from '../project-files'
import { NoVoice } from './elevenlabs'
import { filmVoice } from './film-voice'

// A film with a voice, from Start to a changed line, with stand-ins for the AI, the page that draws and the service that speaks. The sounds are real.
vi.setConfig({ testTimeout: 40_000, hookTimeout: 30_000 })
const at = (rel: string) => fileURLToPath(new URL(rel, import.meta.url))
const call = async (name: string, ...args: unknown[]) => handlers.get(name)!({}, ...args)
let root: string, project: string, news: AgentNews[], said: { id: string; text: string; before?: string }[], left: number | null, trouble: NoVoice | null, asked: string[], may: boolean, gone: string
let agent: ReturnType<typeof handleAgent>

const put = (file: string, text = '') => writeFileSync(join(project, file), text)
const json = (file: string) => JSON.parse(readFileSync(join(project, file), 'utf8'))
const brief = (more: object = {}) => put('.kapecut/brief.json', JSON.stringify({ version: 1, way: 'scratch', notes: 'Slow coffee', voice: { by: 'elevenlabs', id: 'v1', name: 'Me' }, ...more }))
const film = () => json('project.json') as { audio?: { file: string; start: number; volume: number; scene: string }[]; captions?: unknown }
const total = () => Number(/TOTAL = ([\d.]+)/.exec(readFileSync(join(project, 'first-pour.html'), 'utf8'))![1])
const kept = () => json('.kapecut/film/voice.json').scenes[0]
/** A tone as long as the text, as the service gives a sound. */
const tone = (text: string) => {
  const file = join(root, 'said.mp3')
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=f=300:d=${text.length * 0.1}`, '-af', 'volume=-20dB', file])
  return readFileSync(file)
}
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-voice-')))
  project = join(root, 'film')
  const bin = join(root, 'bin')
  for (const dir of [project, bin, join(root, 'data'), join(project, '.kapecut')]) mkdirSync(dir)
  brief()
  for (const file of ['go-on.txt', 'end.txt']) put(file)
  put('project.json', JSON.stringify({ size: { w: 1080, h: 1920 }, scenes: [] }))
  put('stand-in.txt', 'film')
  fakeAgent(bin, at('../stand-in-agent.mjs'), 'claude')
  vi.stubEnv('PATH', `${bin}${delimiter}${process.env.PATH}`)
  ;(news = []), (said = []), (left = 5000), (trouble = null), (asked = []), (may = true), (gone = '')
  words = {}
  open()
})
let words: Record<string, unknown>
/** KapeCut, on that film. */
const open = () => {
  news = []
  const voice = filmVoice({
    labs: {
      left: async () => left,
      say: async (id, { text, before }) => {
        if (trouble) throw trouble
        if (id === gone) throw new NoVoice('voice')
        said.push({ id, text, ...(before && { before }) })
        return { sound: tone(text), words: text.split(' ').map((w, i) => [w, i * 0.4, i * 0.4 + 0.3]) }
      },
    },
    many: async (says) => (asked.push(says), may),
    video: async () => {},
    heard: async (_p, file, w) => ((words[file] = { words: w }), put('.kapecut/words.json', JSON.stringify({ version: 1, clips: words }))),
    turned: () => {},
  })
  openUndoList(project, () => {}, () => {})
  agent = handleAgent({
    project: () => project, data: join(root, 'data'), reads: [], tell: (n) => news.push(n), ask: async () => true, skill: at('../../../skills/kapecut'), voice,
    page: { look: async () => [{ file: 'first-pour.html', total: total(), frames: 60, faults: [], notes: [], jumps: [], picture: null }], list: async () => null },
  })
}
const reopened = async () => (await agent.stop(), open())
afterEach(async () => {
  await agent.stop()
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
})
const ended = (run: number) => vi.waitFor(() => expect(!agent.busy() && news.at(-1)?.run === run && ['done', 'failed'].includes(news.at(-1)!.kind)).toBe(true), 30_000)
const make = async () => (await call('agent:start', 'claude', 'Make the film'), await ended(1))
const ask = async (text: string, run = 2) => (await call('agent:ask', 'claude', text), await ended(run))

test('the lines are written and said first, then the film is made to their length, with the sound and captions in it', async () => {
  await make()
  expect(news.at(-1)).toMatchObject({ kind: 'done' })
  expect(said).toEqual([{ id: 'v1', text: 'Slow coffee' }])
  expect(news.filter((n) => n.kind === 'step' && n.doing === 'voice')).toMatchObject([{ says: 'It takes 11 of your 5,000 characters.' }])
  // 0.3 s, 1.1 s of voice, and 1.2 s that the last Scene holds; the plan said 9 s
  expect(kept()).toMatchObject({ line: 'Slow coffee', words: [['Slow', 0.3, 0.6], ['coffee', 0.7, 1]] })
  expect(total()).toBeGreaterThan(2.55)
  expect(total()).toBeLessThan(2.75)
  expect(json('.kapecut/plan.json').scenes[0].seconds).toBe(total())
  expect(film()).toMatchObject({ audio: [{ start: 0.3, volume: 1, scene: 'first-pour.html' }], captions: {} })
  expect(readdirSync(join(project, 'voice')).map((f) => `voice/${f}`)).toEqual([film().audio![0].file])
  const loud = execFileSync('sh', ['-c', `ffmpeg -nostdin -i "${join(project, film().audio![0].file)}" -af ebur128 -f null - 2>&1 | grep 'I:' | tail -1`], { encoding: 'utf8' })
  expect(Math.abs(Number(/(-[\d.]+) LUFS/.exec(loud)![1]) + 16)).toBeLessThan(1)
})
test('one changed line is said again alone, takes the old one’s place and keeps what the user set; any other change says nothing', async () => {
  await make()
  const was = film().audio![0].file
  const now = json('project.json')
  put('project.json', JSON.stringify({ ...now, audio: [{ ...now.audio[0], volume: 0.5 }] }))
  await ask('bigger')
  expect(said).toHaveLength(1)
  await ask('say: Slow coffee, all day long', 3)
  expect(said.slice(1)).toEqual([{ id: 'v1', text: 'Slow coffee, all day long' }])
  expect(film().audio).toEqual([{ file: expect.stringMatching(/^voice\//), start: 0.3, volume: 0.5, scene: 'first-pour.html' }])
  expect(film().audio![0].file).not.toBe(was)
  expect(total()).toBe(kept().seconds)
  await ask('say: Slow coffee', 4) // as it was: that sound is still there
  expect(said).toHaveLength(2)
  expect(film().audio![0].file).toBe(was)
})
test('a sound the user took out of the film stays out', async () => {
  await make()
  const { audio: _audio, ...rest } = json('project.json')
  put('project.json', JSON.stringify(rest))
  await ask('say: Something else')
  expect(film().audio ?? []).toEqual([])
})
test('another voice counts for the whole film only when the user asks for that', async () => {
  await make()
  brief({ voice: { by: 'elevenlabs', id: 'v2', name: 'Ana' } })
  await ask('bigger')
  expect(said).toHaveLength(1)
  await ask('say: Fast coffee', 3)
  expect(said[1]).toEqual({ id: 'v1', text: 'Fast coffee' }) // one film, one voice
  await ask(SPEAK, 4)
  expect(said[2]).toEqual({ id: 'v2', text: 'Fast coffee' })
  expect(film().audio).toHaveLength(1)
})
test('the voice of the film is gone from the account: the one the user picks instead speaks all of it', async () => {
  await make()
  gone = 'v1' // deleted there, or the key is of another account now
  await ask('say: Fast coffee')
  expect(news.at(-1)).toMatchObject({ kind: 'failed', reason: 'voice', message: expect.stringContaining('pick another one') })
  brief({ voice: { by: 'elevenlabs', id: 'v2', name: 'Ana' } })
  await ask(SPEAK, 3)
  expect(news.at(-1)).toMatchObject({ kind: 'done' })
  expect(said.slice(1)).toEqual([{ id: 'v2', text: 'Fast coffee' }])
  expect(json('.kapecut/film/voice.json').voice.id).toBe('v2')
})
const changes = () => readFileSync(join(project, 'changes.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(JSON.parse(l).text.split('The request: ').at(-1)!))
test('a change whose voice could not be made: Go on makes the voice, and the AI does not make the change again', async () => {
  await make()
  left = 5
  await ask('say: Fast coffee, all day')
  expect(news.at(-1)).toMatchObject({ kind: 'failed', reason: 'voice' })
  await reopened()
  left = 5000
  await call('agent:start', 'claude', 'Go on')
  await ended(1)
  expect(news.at(-1)).toMatchObject({ kind: 'done' })
  expect(changes()).toEqual(['say: Fast coffee, all day'])
  expect(said.at(-1)!.text).toBe('Fast coffee, all day')
  expect(total()).toBe(kept().seconds) // the pictures were fitted to it
  expect(json('.kapecut/film/asks.json').asks).toEqual([{ id: 1, text: 'say: Fast coffee, all day', at: expect.any(Number), state: 'done', answer: 'Done: say: Fast coffee, all day' }])
})
test('a voice that is there and whose pictures were not fitted yet is fitted on Go on', async () => {
  await make()
  put('.kapecut/film/asks.json', JSON.stringify({ version: 1, asks: [{ id: 1, text: 'say: x', at: 1, state: 'working', made: { said: 'New words.', fit: ['first-pour.html'] } }] }))
  await reopened()
  await call('agent:start', 'claude', 'Go on')
  await ended(1)
  expect(existsSync(join(project, 'changes.jsonl'))).toBe(false)
  expect(readFileSync(join(project, 'fits.jsonl'), 'utf8').trim().split('\n')).toHaveLength(1)
  expect(json('.kapecut/film/asks.json').asks[0]).toMatchObject({ state: 'done', answer: 'New words.' })
})
test('a request an older KapeCut left waiting is made as ever', async () => {
  await make()
  put('.kapecut/film/asks.json', JSON.stringify({ version: 1, asks: [{ id: 1, text: 'say: Fast coffee', at: 1, state: 'waiting' }] }))
  await reopened()
  await call('agent:start', 'claude', 'Go on')
  await ended(1)
  expect([changes(), said.at(-1)!.text]).toEqual([['say: Fast coffee'], 'Fast coffee'])
})
test.each([['broken', '{ "scenes": ['], ['gone', null]])('a plan that is %s wipes nothing of what is known of the voice, and the change is made', async (_how, plan) => {
  await make()
  const was = kept()
  if (plan) put('.kapecut/plan.json', plan)
  else rmSync(join(project, '.kapecut/plan.json'))
  await ask('bigger')
  expect(news.at(-1)).toMatchObject({ kind: 'done' })
  expect(kept()).toEqual(was)
})
test('a line longer than the service takes is told before a character is used', async () => {
  put('line.txt', 'word '.repeat(21_000))
  await make()
  expect(news.at(-1)).toMatchObject({ kind: 'failed', reason: 'voice', message: expect.stringContaining('longer than ElevenLabs takes') })
  expect([said, asked]).toEqual([[], []])
})
test('too few characters: nothing is said, it is told in plain words, and Go on takes it from there', async () => {
  left = 5
  await make()
  expect(news.at(-1)).toMatchObject({ kind: 'failed', reason: 'voice', message: expect.stringContaining('needs 11 characters and your ElevenLabs account has 5 left') })
  expect(said).toEqual([])
  expect(existsSync(join(project, 'first-pour.html'))).toBe(false)
  left = null
  await call('agent:start', 'claude', 'Make the film')
  await ended(2)
  expect(news.at(-1)).toMatchObject({ kind: 'done' })
  expect(readFileSync(join(project, 'lines.jsonl'), 'utf8').trim().split('\n')).toHaveLength(1) // the lines were there
})
test('a long film is asked about before a character is used', async () => {
  put('line.txt', 'word '.repeat(190))
  brief({ captions: false })
  utimesSync(join(project, '.kapecut/brief.json'), 1, 1) // the plan is surely the later one: written at the same moment it is an old one
  may = false
  put('.kapecut/plan.json', JSON.stringify({ version: 1, scenes: [1, 2].map((n) => ({ file: `${n}.html`, seconds: 2, line: `${n} ${'word '.repeat(190)}` })) }))
  await make()
  expect(asked).toHaveLength(1)
  expect(said).toEqual([])
  expect(news.at(-1)).toMatchObject({ kind: 'failed', reason: 'voice' })
})
test('No to captions holds, and a film without a voice is made as ever', async () => {
  brief({ captions: false })
  await make()
  expect(film().captions).toBeUndefined()
  expect(film().audio).toHaveLength(1)
  expect(said).toHaveLength(1)
})
test('without a voice nothing is asked, said or written', async () => {
  brief({ voice: { by: 'none' } })
  await make()
  expect([said, existsSync(join(project, 'lines.jsonl')), existsSync(join(project, 'voice')), film().audio, total()]).toEqual([[], false, false, undefined, 2])
})
test('a Scene that ends before its voice is a fault the AI has to mend', async () => {
  await make()
  put('stubborn.txt')
  await ask('say: Slow coffee, and this time with a great many more words than before')
  expect(news.at(-1)).toMatchObject({ kind: 'done', faults: [{ kind: 'voice', scene: 'first-pour.html', why: expect.stringContaining(`Set window.TOTAL to ${kept().seconds}`) }] })
})
