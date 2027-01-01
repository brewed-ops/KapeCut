import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { PausesNews } from '../renderer/pauses/pauses'
import type { Fixed } from './fetched'
import { pauseFinder, type Find } from './pauses'
import { detectorOf, ENGINE, MODEL, SPEECH, speechTools, VOICE } from './speech-tools'
import { standInSpeech } from './stand-in-speech'

// Finding where somebody speaks with the detector alone (#134), with small files in place of the real ones and a stand-in for what runs them.
vi.setConfig({ testTimeout: 30_000 })

let root: string, project: string
let server: Awaited<ReturnType<typeof standInSpeech>>
let all: Fixed[], asked: string[], news: PausesNews[], over: number
let opened: ReturnType<typeof pauseFinder>[]

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'kapecut-pauses-'))
  project = join(root, 'film')
  mkdirSync(join(project, 'footage'), { recursive: true })
  mkdirSync(join(project, '.kapecut'))
  server = await standInSpeech()
  all = JSON.parse(server.env.KAPECUT_SPEECH_SOURCE)
  ;(asked = []), (news = []), (over = 0), (opened = [])
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=3', join(project, 'footage/talk.voice.flac')])
  writeFileSync(join(project, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: 'footage/talk.mp4', voice: 'footage/talk.voice.flac', name: 'talk', seconds: 3, width: 90, height: 160 }] }))
  writeFileSync(join(project, 'footage/talk.mp4'), 'x')
})
afterEach(async () => {
  await Promise.all(opened.map((p) => p.stop()))
  await server.close()
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
})

const VOICE_FILE = 'footage/talk.voice.flac'
const speaks: Find = async () => [{ from: 0.5, to: 2 }]
const made = (name: string, files: Fixed[], tell = () => {}) =>
  speechTools({ dir: join(root, 'data', name), files, licences: resolve('resources/licences/speech'), fetch: (url, init) => (asked.push(String(url).replace(/.*\//, '')), fetch(url, init)), online: () => true, tell })
function open(find = speaks, more: { files?: Fixed[]; captions?: ReturnType<typeof made> } = {}) {
  const finder: ReturnType<typeof pauseFinder> = pauseFinder({
    project: () => project, captions: more.captions ?? made('speech', all), tools: made('detector', more.files ?? detectorOf(all), () => finder?.tell()), bytes: 10_400_000,
    video: async () => {}, find, over: () => over++, tell: (n) => news.push(n),
  })
  opened.push(finder)
  return finder
}
const until = (what: () => unknown) => vi.waitFor(() => expect(what()).toBeTruthy(), { timeout: 20_000, interval: 10 })

test('the detector is what hears speech without the caption model, and 10 to 13 MB', () => {
  for (const files of Object.values(SPEECH)) {
    const few = detectorOf(files)
    const names = few.map((f) => f.name)
    expect(names).toContain(VOICE)
    expect(names).not.toContain(MODEL)
    expect(names.includes(ENGINE[0]) || names.includes('whisper-vad-speech-segments.exe')).toBe(true)
    expect(few.reduce((sum, f) => sum + f.bytes, 0)).toBeLessThan(15e6)
  }
})

test('nothing is fetched before the user agreed: the answer is how many MB it needs', async () => {
  expect(await open().find(VOICE_FILE)).toEqual({ needs: 10 })
  expect(asked).toEqual([])
})

test('agreed to, the detector alone is fetched, and says where somebody speaks and how long the voice is', async () => {
  const finder = open()
  const found = await finder.find(VOICE_FILE, true)
  expect(found).toEqual({ speech: [{ from: 0.5, to: 2 }], words: [], length: expect.closeTo(3, 1) })
  expect(asked.sort()).toEqual([ENGINE[1], VOICE].sort())
  expect(readdirSync(join(root, 'data/detector')).sort()).toEqual(['SPEECH.txt', ENGINE[1], VOICE].sort())
  expect([news.some((n) => n.tools.kind === 'getting'), news.some((n) => n.finding === VOICE_FILE), finder.state(), over]).toEqual([true, true, { tools: { kind: 'ready' }, size: 10, finding: null }, 1])
  // Here from then on: no question, no download.
  asked = []
  expect(await finder.find(VOICE_FILE)).toHaveProperty('speech')
  expect(asked).toEqual([])
})

test('a file that is not the right one is not kept or run', async () => {
  const find = vi.fn(speaks)
  const finder = open(find, { files: detectorOf(all).map((f) => (f.name === VOICE ? { ...f, sha256: '0'.repeat(64) } : f)) })
  await expect(finder.find(VOICE_FILE, true)).rejects.toThrow('did not come through')
  expect([finder.state().tools, find.mock.calls.length, existsSync(join(root, 'data/detector'))]).toEqual([{ kind: 'problem', why: 'failed' }, 0, false])
})

test('with what captions use already here, that is taken and nothing is fetched', async () => {
  const captions = made('speech', all)
  await captions.ready()
  asked = []
  const find = vi.fn(speaks)
  const finder = open(find, { captions })
  await finder.find(VOICE_FILE)
  expect([asked, finder.state().tools.kind, find.mock.calls[0][0]]).toEqual([[], 'ready', 'captions'])
})

test('the words that are known come along', async () => {
  writeFileSync(join(project, '.kapecut/words.json'), JSON.stringify({ version: 1, clips: { [VOICE_FILE]: { words: [['Hi', 0.5, 0.9]] } } }))
  expect(await open().find(VOICE_FILE, true)).toMatchObject({ words: [['Hi', 0.5, 0.9]] })
})

test('Stop ends the listening and answers null; so does another clip that is asked for', async () => {
  const forever: Find = (_w, _s, stop) => new Promise((_, fail) => stop.addEventListener('abort', () => fail(stop.reason)))
  const finder = open(forever)
  const first = finder.find(VOICE_FILE, true)
  await until(() => finder.state().finding)
  const second = finder.find(VOICE_FILE, true)
  expect(await first).toBeNull()
  await until(() => finder.state().finding)
  await finder.stop()
  expect([await second, finder.state().finding, finder.busy()]).toEqual([null, null, false])
})

test('a sound that goes with a Scene is one too, also when it is none of the clips’: a Line of the Speaker', async () => {
  mkdirSync(join(project, 'voice'))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=2', join(project, 'voice/end-1.flac')])
  writeFileSync(join(project, 'project.json'), JSON.stringify({ size: { w: 9, h: 16 }, fps: 30, scenes: ['end.html'], audio: [{ file: 'voice/end-1.flac', scene: 'end.html', start: 0, volume: 1 }, { file: '../secret.wav', scene: 'end.html', start: 0, volume: 1 }] }))
  expect(await open().find('voice/end-1.flac', true)).toMatchObject({ length: 2 })
  await expect(open().find('../secret.wav', true)).rejects.toThrow('no voice')
})

test('a soft sound goes with a Scene and is no voice', async () => {
  mkdirSync(join(project, 'soft-sounds'))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=1', join(project, 'soft-sounds/tap.wav')])
  writeFileSync(join(project, 'project.json'), JSON.stringify({ size: { w: 9, h: 16 }, fps: 30, scenes: ['end.html'], audio: [{ file: 'soft-sounds/tap.wav', scene: 'end.html', start: 0, volume: 1 }] }))
  await expect(open().find('soft-sounds/tap.wav', true)).rejects.toThrow('no voice')
})

test('only a voice of the open Project is listened to', async () => {
  for (const file of ['../film/footage/talk.voice.flac', 'footage/talk.mp4', 7]) await expect(open().find(file, true)).rejects.toThrow('no voice')
  expect(asked).toEqual([])
})

test('what was found is kept in the film: asked again, also after a restart, nothing is listened to; another sound under that name is', async () => {
  const find = vi.fn(speaks)
  const first = await open(find).find(VOICE_FILE, true)
  expect(await open(find, { files: detectorOf(all).map((f) => ({ ...f, addresses: ['http://127.0.0.1:1/'] })) }).find(VOICE_FILE)).toEqual(first)
  expect(find).toHaveBeenCalledTimes(1)
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=2', join(project, VOICE_FILE)])
  expect(await open(find).find(VOICE_FILE, true)).toMatchObject({ length: expect.closeTo(2, 1) })
  expect(find).toHaveBeenCalledTimes(2)
})

test('a file of it that somebody broke is no answer', async () => {
  const find = vi.fn(speaks)
  await open(find).find(VOICE_FILE, true)
  writeFileSync(join(project, '.kapecut/film/speech.json'), JSON.stringify({ version: 1, voices: { [VOICE_FILE]: { bytes: 1, length: 'x', speech: 7 } } }))
  expect(await open(find).find(VOICE_FILE, true)).toMatchObject({ speech: [{ from: 0.5, to: 2 }] })
})
