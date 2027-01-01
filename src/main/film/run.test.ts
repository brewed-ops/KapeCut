import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { fakeAgent } from '../../e2e/fake-agent'
import type { Ask, Fault, Seen } from '../../renderer/agent/film'

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (...a: unknown[]) => unknown>() }))
vi.mock('../app-sender', () => ({ handle: (name: string, fn: (...a: unknown[]) => unknown) => handlers.set(name, fn) }))
import { handleAgent, type AgentNews } from '../agent-bridge'
import { accountIn } from '../agents'
import type { Mine } from '../own-page'
import { lookOutside, openUndoList } from '../project-files'
import { addSkill } from '../skills'

// A press of Start, Go on or Ask as the page sees it, with a stand-in for the AI and one for the page that draws the film.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 }) // each step starts Node, slow on a busy machine
const at = (rel: string) => fileURLToPath(new URL(rel, import.meta.url))
const call = async (name: string, ...args: unknown[]) => handlers.get(name)!({}, ...args)

const PATH = process.env.PATH!
let root: string, project: string
let news: AgentNews[], asks: Ask[], edited: number, waited: number, refused: number
let agent: ReturnType<typeof handleAgent>
const open = (more: Partial<Parameters<typeof handleAgent>[0]> = {}) => {
  news = []
  agent = handleAgent({
    ...more,
    project: () => project,
    data: join(root, 'data'),
    reads: [],
    tell: (n) => news.push(n),
    ask: async () => true,
    skill: at('../../../skills/kapecut'),
    heard: async () => void waited++,
    refused: () => void refused++,
    told: (all) => (asks = all),
    edited: () => edited++,
    // Words at x 9000 are out of the picture, as the real page would find.
    page: {
      look: async () => {
        const page = existsSync(join(project, 'first-pour.html')) ? read('first-pour.html') : ''
        const faults: Fault[] = page.includes('9000') ? [{ kind: 'past', scene: 'first-pour.html', why: '“Slow coffee” goes out of the picture' }] : []
        return [{ file: 'first-pour.html', total: 2, frames: 60, faults, notes: [], jumps: [], picture: new Uint8Array([255, 216]) }] satisfies Seen[]
      },
      list: async () => [{ scene: 'first-pour.html', from: 0, seconds: 2, parts: [{ id: 'title', lane: 'Text', name: 'Slow coffee', from: 0, to: 2, 'by hand': ['size'] }] }],
    },
  })
}
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-film-')))
  project = join(root, 'film')
  const bin = join(root, 'bin')
  for (const dir of [project, bin, join(root, 'data'), join(project, '.kapecut')]) mkdirSync(dir)
  writeFileSync(join(project, '.kapecut/brief.json'), JSON.stringify({ version: 1, way: 'scratch', notes: 'Slow coffee' }))
  writeFileSync(join(project, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, scenes: [] }))
  writeFileSync(join(project, 'stand-in.txt'), 'film')
  const stand = at('../stand-in-agent.mjs')
  for (const name of ['claude', 'codex'])
    fakeAgent(bin, stand, name)
  vi.stubEnv('PATH', bin)
  ;(asks = []), (edited = 0), (waited = 0), (refused = 0)
  open()
})
afterEach(async () => {
  await agent.stop()
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
})
const put = (file: string, text = '') => writeFileSync(join(project, file), text)
const read = (file: string) => readFileSync(join(project, file), 'utf8')
const lines = (file: string) => (existsSync(join(project, file)) ? read(file).trim().split('\n').map((l) => JSON.parse(l)) : [])
const until = (ok: () => boolean) => vi.waitFor(() => expect(ok()).toBe(true), 20_000)
const ended = () => until(() => !agent.busy() && news.length > 0 && !['started', 'step', 'does', 'says'].includes(news.at(-1)!.kind))
const steps = () => news.flatMap((n) => (n.kind === 'step' ? [n.doing] : []))
const film = async () => {
  put('go-on.txt'), put('end.txt')
  await call('agent:start', 'claude', 'Make the film')
  await ended()
}
const reopened = async () => (await agent.stop(), open())

test('a film is made, then KapeCut shows it to the AI once more, all as one run with one end', async () => {
  await film()
  expect(news.filter((n) => n.kind === 'started')).toHaveLength(1)
  expect(news.map((n) => n.n)).toEqual(news.map((_, i) => i))
  expect(steps()).toEqual(['looks', 'fixes', 'looks'])
  expect(news.at(-1)).toMatchObject({ kind: 'done', about: 'film', said: 'A cup is filled. I made the words large.' })
  expect(news.at(-1)).not.toHaveProperty('faults')
  expect(read('.kapecut/film/look/1.jpg')).toBeTruthy()
  expect(lines('looks.jsonl')).toMatchObject([{ effort: 'medium', look: { size: { w: 1080, h: 1920 }, scenes: [{ scene: 'first-pour.html', picture: '.kapecut/film/look/1.jpg', faults: [] }] } }])
  expect(existsSync(join(project, 'kc-parts.js'))).toBe(true)
})
test('a skill of the film: every start of the AI hears of it and how to use it, also one that was added after the film was made', async () => {
  put('SKILL-moves.md', '---\nname: paper-moves\ndescription: Paper\n---\nMove slowly.')
  await film()
  expect(lines('looks.jsonl')[0].text).not.toContain('The skills of this film')
  await addSkill(project, join(project, 'SKILL-moves.md'))
  await call('agent:ask', 'claude', 'make the title bigger')
  await ended()
  const { text } = lines('changes.jsonl').at(-1)
  expect(text).toContain('The request: "make the title bigger"\n\n# Skills the user added')
  expect(text).toMatch(/The skills of this film: \[\{"name":"paper-moves","read":"\.kapecut\/skills\/paper-moves\/SKILL\.md"\}\]$/)
})

test('a fault is fixed before the film counts as done, and the AI gets no third look', async () => {
  put('go-on.txt')
  await call('agent:start', 'claude', 'Make the film')
  await until(() => existsSync(join(project, 'first-pour.html')))
  put('first-pour.html', read('first-pour.html').replace('200, 600', '9000, 600'))
  put('stubborn.txt')
  put('end.txt')
  await ended()
  expect(lines('looks.jsonl')).toHaveLength(2)
  expect(news.at(-1)).toMatchObject({ kind: 'done', faults: [{ kind: 'past', scene: 'first-pour.html' }] })
})
test('a change is made with the request as data, on no command line, and answered in the AI’s own words', async () => {
  await film()
  const request = 'make it bigger"; rm -rf / $(x)\nnow'
  expect(await call('agent:ask', 'claude', request, 'first-pour.html', 1.234, 'clip 1 of the film (first-pour.html)')).toBe('now')
  await until(() => news.at(-1)!.run === 2)
  await ended()
  expect(read('first-pour.html')).toContain('107px')
  const [{ args, text, effort }] = lines('changes.jsonl')
  expect(JSON.stringify(args)).not.toContain('bigger')
  expect(effort).toBe('low')
  expect(text).toContain('"on screen":{"scene":"first-pour.html","second":1.23},"picked":"clip 1 of the film (first-pour.html)"')
  expect(asks).toEqual([{ id: 1, text: request, at: expect.any(Number), state: 'done', answer: `Done: ${request}`, scene: 'first-pour.html', sceneTime: 1.23, picked: 'clip 1 of the film (first-pour.html)' }])
  expect(news.at(-1)).toMatchObject({ kind: 'done', about: 'ask' })
  expect(lines('looks.jsonl')).toHaveLength(1) // it broke nothing: only the film's own look
  await reopened()
  expect(await call('agent:asks')).toEqual(asks) // read again after KapeCut was closed
})
test('what a change breaks is fixed; a fault from before it is left alone', async () => {
  await film()
  await call('agent:ask', 'claude', 'move it away')
  await until(() => news.at(-1)!.run === 2)
  await ended()
  expect(read('first-pour.html')).not.toContain('9000')
  expect(lines('looks.jsonl')).toHaveLength(2)
  expect(news.at(-1)).toMatchObject({ kind: 'done', about: 'ask' })
  expect(news.at(-1)).not.toHaveProperty('faults')
})
test('asked for while the film is made: it waits, can be taken back, and is done after the film', async () => {
  put('go-on.txt')
  await call('agent:start', 'claude', 'Make the film')
  expect(await call('agent:ask', 'claude', 'bigger')).toBe('waits')
  expect(await call('agent:ask', 'claude', 'something else')).toBe('waits')
  expect(asks.map((a) => a.state)).toEqual(['waiting', 'waiting'])
  await call('agent:dropAsk', 2)
  put('end.txt')
  await ended()
  expect(asks).toMatchObject([{ text: 'bigger', state: 'done' }])
  expect(steps()).toEqual(['ask', 'looks', 'fixes', 'looks'])
  expect(lines('changes.jsonl')).toHaveLength(1)
})
test('another AI picked while one works does what is asked from then on, and only that', async () => {
  put('go-on.txt')
  await call('agent:start', 'claude', 'Make the film')
  await call('agent:ask', 'claude', 'bigger')
  await call('agent:ask', 'codex', 'something else')
  put('end.txt')
  await ended()
  const by = lines('changes.jsonl').map(({ args }) => (args[0] === 'exec' ? 'codex' : 'claude'))
  expect(by).toEqual(['claude', 'codex'])
  expect(news.filter((n) => n.kind === 'step' && n.doing === 'ask').map((n) => n.agent)).toEqual(['claude', 'codex'])
  expect(new Set(news.map((n) => n.run)).size).toBe(1)
})
test.skipIf(process.platform === 'win32')('a Run at work keeps the account it began with, and the next one has the new pick', async () => {
  const claude = join(root, 'bin', 'claude')
  writeFileSync(claude, readFileSync(claude, 'utf8').replace('\n', `\n[ "$1" = -p ] && echo "\${CLAUDE_CONFIG_DIR:-first}" >> "${join(root, 'used.txt')}"\n`), { mode: 0o755 })
  const used = () => readFileSync(join(root, 'used.txt'), 'utf8').trim().split('\n')
  try {
    await call('agent:start', 'claude', 'Make the film')
    await until(() => existsSync(join(root, 'used.txt')))
    accountIn('claude', join(root, 'second'))
    put('go-on.txt'), put('end.txt')
    await ended()
    expect(used().length).toBeGreaterThan(1)
    expect([...new Set(used())]).toEqual(['first'])
    await call('agent:ask', 'claude', 'bigger')
    await until(() => news.at(-1)!.run === 2)
    await ended()
    expect(used().at(-1)).toBe(join(root, 'second'))
  } finally {
    accountIn('claude', null)
  }
})
test.skipIf(process.platform === 'win32')('ChatGPT that does not say its version is not started, as what it can be told is not known', async () => {
  const codex = join(root, 'bin', 'codex')
  writeFileSync(codex, readFileSync(codex, 'utf8').replace('\n', `\n[ "$1" = --version ] && exit 1\n[ "$1" = exec ] && echo x > "${join(root, 'ran.txt')}"\n`), { mode: 0o755 })
  await call('agent:start', 'codex', 'Make the film')
  await ended()
  expect(news.at(-1)).toMatchObject({ kind: 'failed', reason: 'silent' })
  expect(existsSync(join(root, 'ran.txt'))).toBe(false)
})
test('a plan that is used up: the other AI goes on with what waits', async () => {
  await film()
  await call('agent:ask', 'claude', 'used-up')
  await until(() => news.at(-1)!.run === 2)
  await ended()
  put('plan-back.txt') // the stand-in is one program for both
  await call('agent:start', 'codex', 'Make the film')
  await until(() => asks[0].state === 'done')
  await ended()
  expect(lines('changes.jsonl').at(-1).args[0]).toBe('exec')
})
test('Stop, or a plan that is used up, keeps the request; Go on does only that', async () => {
  await film()
  await call('agent:ask', 'claude', 'used-up')
  await until(() => news.at(-1)!.run === 2)
  await ended()
  expect(news.at(-1)).toMatchObject({ kind: 'plan-used-up' })
  expect(asks).toMatchObject([{ state: 'waiting' }])
  await call('agent:ask', 'claude', 'wait')
  put('plan-back.txt')
  await until(() => asks[1].state === 'working')
  await call('agent:stop')
  expect(news.at(-1)).toMatchObject({ kind: 'failed', reason: 'stopped' })
  expect(asks.map((a) => a.state)).toEqual(['done', 'waiting'])
  expect(await call('agent:left')).toBe('asks')
  rmSync(join(project, 'got.json'))
  put('go-ask.txt')
  await call('agent:start', 'claude', 'Make the film')
  await until(() => asks[1].state === 'done')
  await ended()
  expect(existsSync(join(project, 'got.json'))).toBe(false) // the film was not made again
  expect(await call('agent:left')).toBe(null)
})
test('after KapeCut was closed in the middle it says what is left, and Go on begins there', async () => {
  put('go-on.txt')
  await call('agent:start', 'claude', 'Make the film')
  await until(() => read('project.json').includes('first-pour'))
  await call('agent:ask', 'claude', 'bigger')
  await reopened()
  expect(await call('agent:left')).toBe('film')
  put('.kapecut/film/run.json', JSON.stringify({ version: 1, step: 'look', faults: [] })) // closed while it was looked at
  expect(await call('agent:left')).toBe('look')
  rmSync(join(project, 'got.json'))
  await call('agent:start', 'claude', 'Make the film')
  await ended()
  expect(existsSync(join(project, 'got.json'))).toBe(false)
  expect(lines('looks.jsonl')).toHaveLength(1)
  expect(await call('agent:asks')).toMatchObject([{ text: 'bigger', state: 'done' }])
})
test('left as it is: nothing is still to come, what waited is not made but can be read, and a later change works on the film as it stands', async () => {
  put('go-on.txt')
  await call('agent:start', 'claude', 'Make the film')
  await until(() => read('project.json').includes('first-pour'))
  await call('agent:ask', 'claude', 'something else')
  await call('agent:stop')
  expect(await call('agent:left')).toBe('film')
  const before = read('first-pour.html')
  await call('agent:leave')
  expect([await call('agent:left'), read('first-pour.html')]).toEqual([null, before])
  expect(asks).toMatchObject([{ text: 'something else', state: 'done', answer: expect.stringContaining('Not made') }])
  await reopened()
  expect(await call('agent:left')).toBe(null)
  await call('agent:ask', 'claude', 'bigger')
  await ended()
  expect(lines('changes.jsonl')).toHaveLength(1)
  expect(await call('agent:left')).toBe(null)
})
test('a value the user set by hand changes only when they ask, through KapeCut, and no other does', async () => {
  await film()
  put('edits.json', JSON.stringify({ version: 1, scenes: { 'first-pour.html': { title: { size: 80 } } } }))
  openUndoList(project)
  await call('agent:ask', 'claude', 'make mine larger')
  await until(() => news.at(-1)!.run === 2)
  await ended()
  expect(JSON.parse(read('edits.json')).scenes).toEqual({ 'first-pour.html': { title: { size: 190 } } })
  expect(edited).toBe(1)
  expect(existsSync(join(project, '.kapecut/film/hand.json'))).toBe(false)
})
test('a word in a caption is corrected through KapeCut, and only its text', async () => {
  await film()
  openUndoList(project)
  await call('agent:ask', 'claude', 'the name is spelled Lumen')
  await until(() => news.at(-1)!.run === 2)
  await ended()
  expect(JSON.parse(read('edits.json')).scenes).toEqual({ 'first-pour.html': { 'says-talk-0': { text: 'This is Lumen.' } } })
})
test('captions are on or off in the film as the user told it, and the words get ready before the AI starts', async () => {
  const brief = (captions?: boolean) => put('.kapecut/brief.json', JSON.stringify({ version: 1, way: 'scratch', notes: 'Slow coffee', ...(captions !== undefined && { captions }) }))
  await film()
  expect([JSON.parse(read('project.json')).captions, waited]).toEqual([undefined, 1])
  const again = async () => {
    rmSync(join(project, '.kapecut/film'), { recursive: true })
    await film()
    return JSON.parse(read('project.json')).captions
  }
  brief(true)
  expect([await again(), refused]).toEqual([{}, 0])
  brief(false)
  put('project.json', JSON.stringify({ ...JSON.parse(read('project.json')), captions: { color: '#fff' } }))
  expect([await again(), refused]).toEqual([undefined, 1]) // they asked for them in words, and are told
  expect([await again(), refused]).toEqual([undefined, 1])
})
test('what the AI takes of the user’s own edits while it makes a film comes back', async () => {
  put('edits.json', JSON.stringify({ version: 1, scenes: { 'first-pour.html': { title: { size: 80 } } } }))
  openUndoList(project)
  await lookOutside(project)
  put('go-on.txt')
  await call('agent:start', 'claude', 'Make the film')
  await until(() => read('project.json').includes('first-pour'))
  put('edits.json', JSON.stringify({ version: 1, scenes: {} }))
  put('end.txt')
  await ended()
  expect(JSON.parse(read('edits.json')).scenes).toEqual({ 'first-pour.html': { title: { size: 80 } } })
})
test('a sound and a setting no Scene has, written into a Scene: KapeCut puts them right by itself', async () => {
  await film()
  put('rain.wav')
  await call('agent:ask', 'claude', 'odd')
  await until(() => news.at(-1)!.run === 2)
  await ended()
  expect(JSON.parse(read('project.json'))).toMatchObject({ scenes: [{ file: 'first-pour.html' }], audio: [{ file: 'rain.wav', start: 0, volume: 0.5, scene: 'first-pour.html' }] })
  expect(read('project.json')).not.toContain('Pour"')
  expect(lines('changes.jsonl')).toHaveLength(1)
  expect(news.at(-1)).not.toHaveProperty('unchecked')
})
test('a project.json KapeCut cannot read: the AI mends it before the run is over, at most twice', async () => {
  await film()
  await call('agent:ask', 'claude', 'torn')
  await until(() => news.at(-1)!.run === 2)
  await ended()
  expect(JSON.parse(read('project.json')).scenes).toEqual(['first-pour.html'])
  expect(lines('changes.jsonl')).toHaveLength(2)
  expect(asks).toHaveLength(1) // the user did not ask for the second
  put('stubborn.txt')
  await call('agent:ask', 'claude', 'torn again')
  await until(() => news.at(-1)!.run === 3)
  await ended()
  expect(lines('changes.jsonl')).toHaveLength(5)
})
test('a film an older KapeCut left broken is shown again after Go on', async () => {
  await film()
  put('project.json', JSON.stringify({ size: { w: 1080, h: 1920 }, scenes: [{ file: 'first-pour.html', audio: 'gone.wav' }] }))
  await call('agent:start', 'claude', 'Make the film')
  await until(() => news.at(-1)!.run === 2)
  await ended()
  expect(JSON.parse(read('project.json'))).toEqual({ size: { w: 1080, h: 1920 }, scenes: [{ file: 'first-pour.html' }] })
})
test('the same asked twice while it waits is one request', async () => {
  put('go-on.txt')
  await call('agent:start', 'claude', 'Make the film')
  for (let i = 0; i < 2; i++) expect(await call('agent:ask', 'claude', 'bigger')).toBe('waits')
  expect(asks).toHaveLength(1)
  put('end.txt')
  await ended()
  expect(lines('changes.jsonl')).toHaveLength(1)
})
/** Fourteen clips of 100 seconds that KapeCut looked at already, ten stretches each. */
function manyClips() {
  vi.stubEnv('PATH', [join(root, 'bin'), PATH].join(delimiter)) // the video tools too
  mkdirSync(join(project, 'footage'))
  mkdirSync(join(project, '.kapecut/looked'))
  const clips = Array.from({ length: 14 }, (_, i) => ({ file: `footage/${i + 1}.mp4`, voice: null, name: `${i + 1}.mp4`, seconds: 100, width: 160, height: 90 }))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=red:s=256x1440', '-frames:v', '1', join(root, 'ten.jpg')])
  for (const { file, name } of clips) { // looked at already: ten stretches each
    put(file, 'x')
    const { size: bytes, mtimeMs: when } = statSync(join(project, file))
    put(`.kapecut/looked/${name}.json`, JSON.stringify({ version: 1, bytes, when, stretches: Array.from({ length: 10 }, (_, i) => ({ from: 10 * i, to: 10 * i + 10, at: 10 * i, marks: [], sign: Buffer.alloc(144, 90).toString('base64') })) }))
    copyFileSync(join(root, 'ten.jpg'), join(project, `.kapecut/looked/${name}.jpg`))
  }
  put('.kapecut/footage.json', JSON.stringify({ version: 1, clips }))
  return clips
}
test('many clips: KapeCut looks through all of them, the AI goes through them in parts and then makes the film from what it wrote down; after a used up plan only the rest is gone through', async () => {
  const clips = manyClips()
  put('used-up.txt'), put('go-on.txt'), put('end.txt')
  await call('agent:start', 'claude', 'Make the film')
  await ended()
  expect(news.at(-1)).toMatchObject({ kind: 'plan-used-up' })
  expect(steps()).toEqual(expect.arrayContaining(['clips', 'moments']))
  expect(lines('clips.jsonl')).toHaveLength(2)
  expect(read('.kapecut/film/run.json')).toContain('"film"') // Start goes on with it
  rmSync(join(project, 'used-up.txt'))
  await call('agent:start', 'claude', 'Make the film')
  await until(() => news.at(-1)!.run === 2)
  await ended()
  expect(news.at(-1)).toMatchObject({ kind: 'done' })
  expect(lines('clips.jsonl')).toHaveLength(3) // the first part was not gone through again
  const { text } = JSON.parse(read('got.json'))
  expect(text).toContain('The good moments of all of them are in `.kapecut/film/moments.txt`')
  const moments = read('.kapecut/film/moments.txt')
  for (const c of clips) expect(moments).toContain(`"${c.file}"`)
  expect(moments).toContain('good 3, opening: Moment 1 of part 1')
  expect(existsSync(join(project, '.kapecut/film/stretches.txt'))).toBe(false)
})

/** The same with a stand-in for KapeCut's own cutting, which has its tests in put-in.test.ts. */
const pieces: Mine[] = []
const scenesOf = () => JSON.parse(read('project.json')).scenes as { file: string; from?: number; to: number }[]
const cutting = async () => {
  await agent.stop()
  pieces.length = 0
  open({ cut: async (_, all) => {
    pieces.push(...all)
    put('project.json', JSON.stringify({ size: { w: 1080, h: 1920 }, scenes: all.map((m, i) => ({ file: `cut-${i}.html`, from: m.from, to: m.to })) }))
  } })
}
const begin = async () => {
  const run = news.at(-1)?.run ?? 0
  await call('agent:start', 'claude', 'Make the film')
  await until(() => news.at(-1)!.run > run)
  await ended()
}
test('a film from many clips: the AI picks, KapeCut cuts without it, then each chapter is made by itself, and after a used up plan the next one', async () => {
  manyClips()
  await cutting()
  put('long.txt')
  await begin()
  expect(lines('picks.jsonl')).toHaveLength(2) // too long the first time
  expect(lines('picks.jsonl')[1].text).toMatch(/"wrong":"Together they last \d+ seconds/)
  expect(pieces).toHaveLength(14)
  expect(pieces[0]).toMatchObject({ file: 'footage/1.mp4', from: 0, to: 2, seconds: 100, width: 160 })
  expect(steps().filter((s, i, all) => s !== all[i - 1])).toEqual(['clips', 'moments', 'picks', 'chapters', 'looks', 'fixes', 'looks'])
  expect(lines('chapters.jsonl')).toHaveLength(3)
  expect(JSON.parse(read('project.json')).over.map((o: { text: string }) => o.text)).toEqual(['Day 1', 'Day 2', 'Day 3'])
  expect(existsSync(join(project, 'got.json'))).toBe(false) // no run made the film as a whole
  expect(news.at(-1)).toMatchObject({ kind: 'done', about: 'film' })
  const { text } = lines('chapters.jsonl')[2]
  expect(text).toContain('"last":true')
  expect(text).toContain('"scene":"cut-10.html","file":"footage/11.mp4"')
  expect(text).not.toContain('cut-9.html')
  const about = JSON.parse(text.slice(text.lastIndexOf('\n{"chapter"')))
  expect(about.pictures).toEqual([{ picture: '.kapecut/film/sheet-1.jpg', from: 1, to: about.scenes.length }])
  expect(existsSync(join(project, '.kapecut/film/sheet-1.jpg'))).toBe(false) // gone with the last chapter
  const [look] = lines('looks.jsonl')
  expect(look.look.scenes.map((s: { scene: string }) => s.scene)).toEqual(['first-pour.html']) // what the page of this test sees: no Scene KapeCut cut
})
test('the plan is used up between two chapters: the film is there, Go on does the next one, and what the user took out is not asked about', async () => {
  manyClips()
  await cutting()
  put('used-up.txt')
  // The parts of the clips are gone through with a plan that is not used up yet
  const clip = () => lines('clips.jsonl').length
  await call('agent:start', 'claude', 'Make the film')
  await until(() => clip() === 1)
  await ended()
  rmSync(join(project, 'used-up.txt'))
  const gone = setInterval(() => existsSync(join(project, 'chapters.jsonl')) && put('used-up.txt'), 5)
  await begin()
  clearInterval(gone)
  expect(news.at(-1)).toMatchObject({ kind: 'plan-used-up' })
  expect(scenesOf()).toHaveLength(14)
  expect(await call('agent:left')).toBe('film')
  rmSync(join(project, 'used-up.txt'))
  const film = JSON.parse(read('project.json'))
  put('project.json', JSON.stringify({ ...film, scenes: film.scenes.filter((s: { file: string }) => s.file !== 'cut-6.html') }))
  await begin()
  const asked = lines('chapters.jsonl').map((l) => JSON.parse(l.text.slice(l.text.lastIndexOf('\n{"chapter"'))))
  expect(asked.at(-1)).toMatchObject({ chapter: 3, last: true, look: { there: true } })
  expect(asked.filter((a) => a.chapter === 1)).toHaveLength(1)
  expect(JSON.stringify(asked.find((a) => a.chapter === 2 && !JSON.stringify(a).includes('cut-6')))).toContain('cut-5.html')
  expect(pieces).toHaveLength(14) // cut once
  expect(lines('picks.jsonl')).toHaveLength(1)
  expect(news.at(-1)).toMatchObject({ kind: 'done' })
})
