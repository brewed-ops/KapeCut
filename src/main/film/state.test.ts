import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Fault, Seen } from '../../renderer/agent/film'
import type { End } from '../agents'

// How far a film is, through what stops a Run and what the user does meanwhile. The AI and the page are functions here: what they do is said by each test.
const planned = vi.hoisted(() => ({ now: null as null | object }))
vi.mock('./prepare', async (own) => ({ ...(await own<object>()), planFor: async () => planned.now }))
import { lookOutside, lostEdits, openUndoList, saveEdit, saveHandEdit, scenesByAi } from '../project-files'
import { canHold, hold } from '../../e2e/hold-file'
import { noScenes, openAsks, readState, scenesNow } from './files'
import { work, type Job, type Work } from './run'

let project: string, rounds: Job[], edited: number
let ai: Partial<Record<Job, (n: number) => End | void | Promise<End | void>>>
let faults: () => Fault[] | null
const put = (file: string, json: unknown) => writeFileSync(join(project, file), typeof json === 'string' ? json : JSON.stringify(json))
const read = (file: string) => JSON.parse(readFileSync(join(project, file), 'utf8'))
const film = (more: object) => put('project.json', { ...read('project.json'), ...more })
const FAULT: Fault = { kind: 'past', scene: 'a.html', why: 'x' }
const STOPPED: End = { kind: 'failed', reason: 'stopped', message: 'Stopped' } as End
/** One press: a prompt is Start or Go on, a request is Ask. */
async function press(what: { prompt?: string; ask?: string }) {
  rounds = []
  const asks = await openAsks(project, () => {})
  if (what.ask) await asks.add({ text: what.ask })
  const times: Partial<Record<Job, number>> = {}
  const o: Work = {
    project, asks,
    stop: new AbortController().signal,
    round: async (job) => {
      rounds.push(job)
      const end = await ai[job]?.((times[job] = (times[job] ?? 0) + 1))
      return { end: end ?? { kind: 'done' }, said: job }
    },
    look: async () => {
      const found = faults()
      return found && read('project.json').scenes.map((s: string | { file: string }): Seen => ({ file: typeof s === 'string' ? s : s.file, total: 2, frames: 60, faults: found, notes: [], jumps: [], picture: null }))
    },
    list: async () => null,
    doing: () => {},
    edited: () => void edited++,
  }
  const over = await work(o, what.prompt ?? null)
  await asks.saved()
  return over
}
const start = () => press({ prompt: 'Make the film' })
beforeEach(async () => {
  project = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-state-')))
  mkdirSync(join(project, '.kapecut/film'), { recursive: true })
  for (const f of ['a.html', 'b.html']) put(f, 'x')
  put('project.json', { size: { w: 1080, h: 1920 }, scenes: ['a.html', 'b.html'] })
  put('.kapecut/brief.json', { version: 1, way: 'scratch', notes: 'Coffee' })
  openUndoList(project)
  await lookOutside(project)
  ;(ai = {}), (faults = () => []), (edited = 0), (planned.now = null)
})
afterEach(() => rmSync(project, { recursive: true, force: true, maxRetries: 5 }))

test('a finished film whose small change was cut off while it was looked over: Go on finishes that look and never makes the film again', async () => {
  await start()
  ai.ask = () => void (faults = () => [FAULT])
  ai.look = () => STOPPED
  expect((await press({ ask: 'move it' })).end).toEqual(STOPPED)
  ai.look = () => void (faults = () => [])
  await start()
  expect(rounds).toEqual(['look']) // the fault the change made is still known as new
  await start()
  expect(rounds).toEqual([])
})
test('a film an older KapeCut left so is not made again either', async () => {
  put('.kapecut/film/run.json', { version: 1, step: 'done', faults: [FAULT] })
  faults = () => [FAULT]
  await start()
  expect(rounds).toEqual([])
  put('.kapecut/film/run.json', { version: 1, step: 'look', faults: [] })
  await start()
  expect(rounds).toEqual(['look', 'look'])
  put('.kapecut/film/run.json', { version: 1, step: 'film', faults: [] })
  await start()
  expect(rounds[0]).toBe('film')
})
test('a value set by hand and then asked for otherwise stays as it was asked for, through the look after it', async () => {
  put('.kapecut/film/run.json', { version: 1, step: 'look', faults: [] })
  await saveEdit(project, { name: 'Trim', from: { scenes: ['a.html', 'b.html'] }, to: { scenes: [{ file: 'a.html', from: 0, to: 1 }, 'b.html'] } })
  ai.ask = () => film({ scenes: [{ file: 'a.html', from: 0, to: 2.5 }, 'b.html'] })
  await press({ ask: 'make the first Scene longer' })
  expect(rounds).toEqual(['ask', 'look'])
  expect(read('project.json').scenes[0]).toMatchObject({ to: 2.5 })
})
test('what a look takes of the user’s own is put back and shown, also what they set while it was at work, and when it was stopped', async () => {
  put('.kapecut/film/run.json', { version: 1, step: 'look', faults: [] })
  const size = (to: number) => saveHandEdit(project, { name: 'Size', changes: { 'a.html': { title: { size: to } } } })
  await size(80)
  ai.look = async () => {
    await size(90)
    put('edits.json', { version: 1, scenes: {} })
    await lookOutside(project)
    return STOPPED
  }
  await start()
  expect(read('edits.json').scenes).toEqual({ 'a.html': { title: { size: 90 } } })
  expect(edited).toBe(1)
  expect(lostEdits(project)).toEqual([])
})
const JOIN = { join: { kind: 'fade', length: 0.5 } }
const reopen = async () => (openUndoList(project), await lookOutside(project))
test('what the AI wrote itself is no hand edit, also after KapeCut was opened again; a hand edit from before that still is', async () => {
  put('project.json', { size: { w: 1080, h: 1920 }, scenes: [] })
  await reopen()
  ai.film = async () => {
    film({ scenes: ['a.html', { file: 'b.html', to: 1.5, ...JOIN }] })
  }
  await start()
  await saveEdit(project, { name: 'Trim', from: { scenes: read('project.json').scenes }, to: { scenes: [{ file: 'a.html', from: 0, to: 1 }, { file: 'b.html', to: 1.5, ...JOIN }] } })
  await reopen()
  ai.ask = () => film({ scenes: [{ file: 'a.html', from: 0, to: 1 }, 'b.html'] })
  await press({ ask: 'no fades' })
  await lookOutside(project)
  expect(lostEdits(project)).toEqual([]) // no line about something they never set
  await reopen()
  ai.ask = () => film({ scenes: ['a.html', 'b.html'] })
  await press({ ask: 'red title' })
  await lookOutside(project)
  expect(lostEdits(project)).toMatchObject([{ kind: 'scene', name: 'a.html', what: expect.arrayContaining(['to']) }])
})
test('a film with no note of what the AI wrote: a fade that was asked away stays away through the look', async () => {
  put('.kapecut/film/run.json', { version: 1, step: 'look', faults: [] })
  film({ scenes: ['a.html', { file: 'b.html', ...JOIN }] })
  await reopen()
  ai.ask = () => film({ scenes: ['a.html', 'b.html'] })
  await press({ ask: 'no fades' })
  expect(rounds).toEqual(['ask', 'look'])
  expect(read('project.json').scenes).toEqual(['a.html', 'b.html'])
})
test.each([[true, 'no captions', false], [false, 'add captions', {}]] as const)('captions told %s, then "%s": the later word holds when the film goes on', async (told, ask, captions) => {
  put('.kapecut/brief.json', { version: 1, way: 'scratch', notes: 'Coffee', captions: told })
  put('.kapecut/film/run.json', { version: 1, step: 'film', faults: [] })
  ai.ask = () => film({ captions })
  await press({ ask })
  await start()
  expect(rounds[0]).toBe('film')
  expect(!!read('project.json').captions).toBe(!told)
})
test('a small change on a half-made film that follows a video: the Scenes that are not there yet are no fault of it', async () => {
  planned.now = { fps: 30, plan: [0, 2, 4, 6].map((from, i) => ({ n: i + 1, from, frames: 60, seconds: 2, moments: [i + 1], cuts: [] })), write: async () => {} }
  put('.kapecut/film/run.json', { version: 1, step: 'film', faults: [] })
  expect((await press({ ask: 'make the title red' })).faults).toEqual([])
  expect(rounds).toEqual(['ask'])
  ai.film = () => {}
  expect((await start()).faults.map((f) => f.kind)).toEqual(['cut', 'cut']) // once it is made they count
})
test('a film the page could not look at is not called checked, and Go on looks again', async () => {
  put('.kapecut/film/run.json', { version: 1, step: 'film', faults: [] })
  faults = () => null
  expect(await start()).toMatchObject({ end: { kind: 'done' }, unchecked: true })
  expect((await readState(project))!.step).toBe('look')
  faults = () => []
  expect(await start()).not.toHaveProperty('unchecked')
  expect(rounds).toEqual(['look'])
})
test('what was asked and how far the film is are never read as nothing: a broken file is said, and stays as it was', async () => {
  put('.kapecut/film/asks.json', '{ "version": 1, "asks": [{ "text": "make it')
  await expect(openAsks(project, () => {})).rejects.toThrow('asks.json cannot be used as it is')
  put('.kapecut/film/asks.json', { version: 1, asks: [] })
  put('.kapecut/film/run.json', '{ "version": 1, "step": "do')
  await expect(start()).rejects.toThrow('run.json cannot be used as it is')
  expect(rounds).toEqual([]) // a film that is there is not made anew
  expect(readFileSync(join(project, '.kapecut/film/run.json'), 'utf8')).toBe('{ "version": 1, "step": "do')
})
test.skipIf(!canHold)('held for a moment, they are waited for: what waits still waits, and a film that is made is not made again', async () => {
  put('.kapecut/film/asks.json', { version: 1, asks: [{ text: 'make it red', state: 'waiting', at: 1 }] })
  put('.kapecut/film/run.json', { version: 1, step: 'done', faults: [] })
  for (const f of ['asks.json', 'run.json']) setTimeout(hold(join(project, '.kapecut/film', f)), 100)
  await start()
  expect(rounds).toEqual(['ask'])
})
test.skipIf(!canHold)('what the AI wrote stays known as its own when that note is held for a moment as the film opens', async () => {
  const scenes = [{ file: 'a.html', off: true }]
  film({ scenes: [...scenes, 'b.html'] })
  put('.kapecut/film/by-ai.json', { version: 1, scenes })
  const note = join(project, '.kapecut/film/by-ai.json')
  hold(note)
  spawn('/bin/sh', ['-c', 'sleep 0.2; chmod 644 "$0"', note]) // it is read at once, so no timer of this process runs meanwhile
  openUndoList(project)
  expect(await scenesByAi(project)).toEqual(scenes)
})
test('a project.json with anything in it: only a film that surely has no Scenes counts as one', async () => {
  const says: [unknown, boolean, string[]][] = [
    [{ scenes: [] }, true, []], [{}, true, []], [[], true, []], [{ scenes: ['a.html', { file: 'b.html' }, { file: 3 }, null, 4] }, false, ['a.html', 'b.html']],
    [{ scenes: 'a.html' }, false, []], [{ scenes: { 0: 'a.html' } }, false, []], ['{ "scenes": [', false, []],
  ]
  for (const [json, none, files] of says) (put('project.json', json), expect([await noScenes(project), await scenesNow(project)], JSON.stringify(json)).toEqual([none, files]))
})
