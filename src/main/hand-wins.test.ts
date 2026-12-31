import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { HAND_KEYS, keepHand, KEYS, parseProject, type Project } from '../renderer/viewer/project'
import type { Lost } from './hand-wins'
import { closeUndoList, keepOutside, lookOutside, lostEdits, openUndoList, putBack, putIn, roundBegins, roundEnds, saveEdit, saveHandEdit, takeStep, undoNames } from './project-files'

// What becomes of a hand edit when a save from outside changes or drops it (#105).
const A = { file: 'a.html', from: 0.4, to: 2.1 }
const MUSIC = { file: 'music.mp3', start: 0, volume: 0.6 }
const START = { size: { w: 200, h: 200 }, fps: 30, scenes: ['a.html', 'b.html', 'c.html'], audio: [MUSIC] }
type Json = Record<string, any>

async function project(json: Json = START, edits?: Json) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-wins-'))
  for (const f of ['a.html', 'b.html', 'c.html', 'music.mp3', 'voice.wav']) writeFileSync(join(dir, f), 'x')
  writeFileSync(join(dir, 'project.json'), JSON.stringify(json))
  if (edits) writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: edits }))
  openUndoList(dir)
  await lookOutside(dir)
  const read = (): Json => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
  return {
    dir,
    read,
    parts: (): Json => JSON.parse(readFileSync(join(dir, 'edits.json'), 'utf8')).scenes,
    hand: (to: Json) => saveEdit(dir, { name: 'By hand', from: Object.fromEntries(Object.keys(to).map((k) => [k, read()[k]])), to }),
    agent: (json: Json) => (writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...read(), ...json })), lookOutside(dir)),
    agentParts: (scenes: Json) => (writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes })), lookOutside(dir)),
    lost: () => lostEdits(dir),
  }
}

describe('a save from outside', () => {
  it('that keeps every hand edit says nothing, whatever else it changes', async () => {
    const p = await project()
    await p.hand({ scenes: [A, 'b.html', 'c.html'] })
    await p.agent({ name: 'New', scenes: ['new.html', 'c.html', A, 'b.html'], audio: [{ ...MUSIC, volume: 0.2 }] })
    expect(p.lost()).toEqual([])
  })

  it('from an Agent that read the file too early: all of it is named, and comes back as one step beside the rest it saved', async () => {
    const p = await project()
    await p.hand({ scenes: [A, 'b.html', 'c.html'] })
    await p.hand({ scenes: [A, 'c.html'] })
    await p.hand({ audio: [{ ...MUSIC, start: 2 }, { file: 'voice.wav', start: 1, volume: 1 }] })
    await p.agent({ name: 'New', scenes: ['a.html', 'b.html', 'c.html', 'd.html'], audio: [{ ...MUSIC, volume: 0.3 }] })
    expect(p.lost()).toEqual([
      { kind: 'scene', name: 'a.html', what: ['from', 'to'] },
      { kind: 'scene', name: 'b.html', what: 'back' },
      { kind: 'sound', name: 'music.mp3', what: ['start'] },
      { kind: 'sound', name: 'voice.wav', what: 'dropped' },
    ])
    const theirs = p.read()
    await putBack(p.dir)
    expect(p.read()).toMatchObject({ name: 'New', scenes: [A, 'c.html', 'd.html'], audio: [{ ...MUSIC, start: 2, volume: 0.3 }, { file: 'voice.wav', start: 1 }] })
    expect(p.lost()).toEqual([])
    expect(await takeStep(p.dir, 'undo')).toMatchObject({ name: 'Put hand edits back', kept: 'none' })
    expect(p.read()).toEqual(theirs)
    expect(p.lost()).toEqual([]) // the user took it back: no reason to ask again
  })

  it('keeps words put over the film by hand, told apart by id though two show one file (ADR 0031)', async () => {
    const logo = (id: string, x: number) => ({ id, kind: 'picture', file: 'logo.png', from: 0, to: 3, x, y: 0, w: 50, h: 50 })
    const title = { id: 'words-1', kind: 'words', text: 'Hello', from: 0, to: 2, x: 0, y: 0, w: 100, h: 50 }
    const p = await project()
    writeFileSync(join(p.dir, 'logo.png'), 'x')
    await p.hand({ over: [logo('picture-1', 0), logo('picture-2', 90), title] })
    await p.agent({ over: [logo('picture-2', 10)] })
    expect(p.lost()).toEqual([{ kind: 'over', name: 'logo.png', what: 'dropped' }, { kind: 'over', name: 'logo.png', what: ['x'] }, { kind: 'over', name: 'Hello', what: 'dropped' }])
    await putBack(p.dir)
    expect(p.read().over).toEqual([logo('picture-1', 0), logo('picture-2', 90), title])
  })

  it('covers a field nobody knew when this was written', async () => {
    const p = await project()
    await p.hand({ scenes: [{ ...A, join: { kind: 'fade', length: 0.4 } }, 'b.html', 'c.html'] })
    await p.agent({ scenes: [A, 'b.html', 'c.html'] })
    expect(p.lost()).toEqual([{ kind: 'scene', name: 'a.html', what: ['join'] }])
  })

  it('a cut from an earlier day counts too; the sound values an Agent may have set do not', async () => {
    const p = await project({ ...START, scenes: [A, 'b.html'], audio: [{ ...MUSIC, from: 3 }] })
    await p.agent({ scenes: ['a.html', 'b.html'], audio: [{ file: 'music.mp3', start: 5, volume: 1 }] })
    expect(p.lost()).toEqual([{ kind: 'scene', name: 'a.html', what: ['from', 'to'] }, { kind: 'sound', name: 'music.mp3', what: ['from'] }])
  })

  it('where a clip\'s voice goes is the Agent\'s to change, its volume by hand is the user\'s (ADR 0017)', async () => {
    const voice = { file: 'voice.wav', scene: 'a.html', part: 'me', start: 0, from: 3, to: 5, volume: 1 }
    const p = await project({ ...START, audio: [voice] })
    await p.agent({ audio: [{ ...voice, from: 4, to: 6 }] })
    expect(p.lost()).toEqual([])
    await p.hand({ audio: [{ ...voice, from: 4, to: 6, volume: 0.5 }] })
    await p.agent({ audio: [{ ...voice, from: 1, to: 2 }] })
    expect(p.lost()).toEqual([{ kind: 'sound', name: 'voice.wav', what: ['volume'] }])
  })

  it('a split Scene made one again gets both pieces back', async () => {
    const p = await project()
    const pieces = [{ file: 'a.html', to: 1 }, { file: 'a.html', from: 1 }]
    await p.hand({ scenes: [...pieces, 'b.html', 'c.html'] })
    await p.agent({ scenes: ['new.html', 'a.html', 'b.html', 'c.html'] })
    await putBack(p.dir)
    expect(p.read().scenes).toEqual(['new.html', ...pieces, 'b.html', 'c.html'])
  })

  it('an order made by hand comes back, with a Scene the Agent added in its place', async () => {
    const p = await project()
    await p.hand({ scenes: ['c.html', 'a.html', 'b.html'] })
    await p.agent({ scenes: ['a.html', 'new.html', 'b.html', 'c.html'] })
    expect(p.lost()).toEqual([{ kind: 'scene', name: 'c.html', what: 'moved' }])
    await putBack(p.dir)
    expect(p.read().scenes).toEqual(['c.html', 'a.html', 'new.html', 'b.html'])
  })

  it('values that do not go together with the new ones go back as the whole entry', async () => {
    const p = await project()
    await p.hand({ scenes: [A, 'b.html', 'c.html'] })
    await p.agent({ scenes: [{ file: 'a.html', hold: 1, length: 2 }, 'b.html', 'c.html'] })
    await putBack(p.dir)
    expect(p.read().scenes[0]).toEqual(A)
  })

  it('kept as it is, it is not asked about again, while the other hand edits still count', async () => {
    const p = await project()
    await p.hand({ scenes: [A, { file: 'b.html', speed: 2 }, 'c.html'] })
    await p.agent({ scenes: [{ ...A, to: 1 }, { file: 'b.html', speed: 2 }, 'c.html'] })
    expect(p.lost()).toEqual([{ kind: 'scene', name: 'a.html', what: ['to'] }])
    await keepOutside(p.dir)
    expect(p.lost()).toEqual([])
    await p.agent({ scenes: [{ ...A, to: 1 }, 'b.html', 'c.html'], name: 'Next' })
    expect(p.lost()).toEqual([{ kind: 'scene', name: 'b.html', what: ['speed'] }])
  })

  it('unanswered, it stays through more saves and edits, and gathers what else is lost', async () => {
    const p = await project()
    await p.hand({ scenes: [A, { file: 'b.html', speed: 2 }, 'c.html'] })
    await p.agent({ scenes: ['a.html', { file: 'b.html', speed: 2 }, 'c.html'] })
    await p.hand({ audio: [{ ...MUSIC, start: 1 }] })
    await p.agent({ scenes: ['a.html', 'b.html', 'c.html'] })
    expect(p.lost().map((l) => l.name)).toEqual(['a.html', 'b.html'])
    await p.hand({ scenes: [{ file: 'a.html', from: 0.4, to: 1.5 }, 'b.html', 'c.html'] }) // set again by hand: that is theirs now
    expect(p.lost().map((l) => l.name)).toEqual(['b.html'])
    await putBack(p.dir)
    expect(p.read()).toMatchObject({ scenes: [{ file: 'a.html', from: 0.4, to: 1.5 }, { file: 'b.html', speed: 2 }, 'c.html'], audio: [{ start: 1 }] })
  })

  it('an entry whose file is gone is named and cannot come back', async () => {
    const p = await project({ ...START, scenes: ['a.html', { file: 'gone.html', speed: 2 }] })
    await p.agent({ scenes: ['a.html'] })
    expect(p.lost()).toEqual([{ kind: 'scene', name: 'gone.html', what: 'dropped', gone: true }])
    await expect(putBack(p.dir)).rejects.toThrow('nothing to put back')
    expect(p.read().scenes).toEqual(['a.html'])
  })

  it('that breaks project.json loses nothing: the next good one is compared', async () => {
    const p = await project()
    await p.hand({ scenes: [A, 'b.html', 'c.html'] })
    writeFileSync(join(p.dir, 'project.json'), '{ "scenes": [')
    await lookOutside(p.dir)
    expect(p.lost()).toEqual([])
    writeFileSync(join(p.dir, 'project.json'), JSON.stringify(START))
    await lookOutside(p.dir)
    expect(p.lost()).toHaveLength(1)
  })

  it('markers are the user\'s too', async () => {
    const p = await project()
    await p.hand({ markers: [{ id: 'm1', time: 1, name: 'drop' }] })
    await p.agent({ markers: undefined })
    expect(p.lost()).toEqual([{ kind: 'marker', name: 'drop', what: 'dropped' }])
    await putBack(p.dir)
    expect(p.read().markers).toEqual([{ id: 'm1', time: 1, name: 'drop' }])
  })

  it('effects over the film are too, and those on a Scene', async () => {
    const p = await project()
    const grain = { id: 'e1', kind: 'grain', start: 1, end: 2 }
    await p.hand({ effects: [grain], scenes: [{ file: 'a.html', effects: [{ kind: 'shake' }], color: { look: 'mono' } }, ...p.read().scenes.slice(1)] })
    await p.agent({ effects: [{ ...grain, amount: 1, end: 3 }] })
    expect(p.lost()).toEqual([{ kind: 'effect', name: 'Film grain', what: ['end'] }])
    await putBack(p.dir)
    expect(p.read().effects).toEqual([{ ...grain, amount: 1 }])
  })
})

describe('what the user said of the whole film', () => {
  const LOOK = { look: 'big', size: 1.2 }
  const SET = { name: 'My trip', platforms: ['tiktok'], soundFollows: true, captions: LOOK }
  const GONE = [{ kind: 'film', name: 'name', what: 'dropped' }, { kind: 'film', name: 'platforms', what: 'dropped' }, { kind: 'film', name: 'soundFollows', what: 'dropped' }, { kind: 'film', name: 'captions', what: 'dropped' }]
  /** The AI saves the film as it was before the user set these. again: the Project was closed and opened in between. */
  async function overwritten(set: Json, before: Json = {}, again = false) {
    const p = await project({ ...START, ...before })
    for (const [key, value] of Object.entries(set)) await saveEdit(p.dir, { name: 'By hand', from: { [key]: p.read()[key] }, to: { [key]: value } })
    if (again) await closeUndoList(), openUndoList(p.dir), await lookOutside(p.dir)
    writeFileSync(join(p.dir, 'project.json'), JSON.stringify({ ...START, ...before, scenes: [...START.scenes, 'new.html'] }))
    await lookOutside(p.dir)
    return p
  }

  it.each([false, true])('is named when an older film is saved over it, and comes back in one step (opened again: %s)', async (again) => {
    const p = await overwritten(SET, {}, again)
    expect(p.lost()).toEqual(GONE)
    await putBack(p.dir)
    expect(p.read()).toMatchObject({ ...SET, scenes: [...START.scenes, 'new.html'] })
    expect(p.lost()).toEqual([])
    await takeStep(p.dir, 'undo')
    expect(p.read()).not.toHaveProperty('captions')
  })

  it.each([false, true])('is so when they had another value before, or were taken out by hand (opened again: %s)', async (again) => {
    const p = await overwritten({ name: 'Mine', soundFollows: false, captions: null }, { name: 'Theirs', soundFollows: true, captions: { look: 'box' } }, again)
    expect(p.lost()).toEqual([{ kind: 'film', name: 'name', what: ['name'] }, { kind: 'film', name: 'soundFollows', what: ['soundFollows'] }, { kind: 'film', name: 'captions', what: 'back' }])
    await putBack(p.dir)
    expect(p.read()).toMatchObject({ name: 'Mine', soundFollows: false })
    expect(p.read().captions ?? null).toBeNull()
  })

  it('of the captions keeps each thing the user set, beside what the AI changed', async () => {
    const p = await project({ ...START, captions: { look: 'box', lines: {} } })
    await p.hand({ captions: { look: 'big', lines: {} } })
    await p.agent({ captions: { look: 'box', color: '#ff0000' } })
    expect(p.lost()).toEqual([{ kind: 'film', name: 'captions', what: ['look'] }])
    await putBack(p.dir)
    expect(p.read().captions).toEqual({ look: 'big', color: '#ff0000' })
  })

  it('is the AI\'s to change as long as the user has not', async () => {
    const p = await project({ ...START, ...SET })
    await p.agent({ name: 'Other', platforms: [], soundFollows: false, captions: { look: 'box' } })
    expect(p.lost()).toEqual([])
    await p.hand({ platforms: ['youtube-shorts'] })
    await p.agent({ name: 'Third' })
    expect(p.lost()).toEqual([])
  })

  it('comes back by itself after a round of the AI\'s in which nobody asked for it, as what lies over the film does', async () => {
    const p = await project()
    const title = { id: 'words-1', kind: 'words', text: 'Hello', from: 0, to: 2, x: 0, y: 0, w: 100, h: 50 }
    await p.hand({ ...SET, over: [title] })
    await roundBegins(p.dir, false)
    writeFileSync(join(p.dir, 'project.json'), JSON.stringify(START))
    expect(await roundEnds(p.dir)).toBe(true)
    expect(p.read()).toMatchObject({ ...SET, over: [title] })
  })
})

// Every key of project.json, by hand: a film before, and what the user made of it. A new key has to be added here, or say why no hand edit of it can be lost.
const BY_HAND: { [K in keyof Required<Project>]: [unknown, unknown] | 'the page cannot change it' } = {
  name: ['Film', 'My film'],
  size: 'the page cannot change it',
  fps: 'the page cannot change it',
  scenes: [START.scenes, [A, 'b.html', 'c.html']],
  audio: [[MUSIC], [{ ...MUSIC, start: 2 }]],
  platforms: [['tiktok'], ['youtube-shorts']],
  markers: [[{ id: 'm1', time: 1 }], [{ id: 'm1', time: 1 }, { id: 'm2', time: 3, name: 'Drop' }]],
  soundFollows: [false, true],
  captions: [{ on: true, look: 'plain' }, { on: true, look: 'bold' }],
  over: [[{ id: 'o1', kind: 'text', text: 'Hi', start: 0, end: 2 }], [{ id: 'o1', kind: 'text', text: 'Hi', start: 1, end: 3 }]],
  effects: [[], [{ kind: 'blur', start: 0, end: 1 }]],
}

describe.each(Object.keys(KEYS) as (keyof Project)[])('"%s" of project.json', (key) => {
  const [was, set] = Array.isArray(BY_HAND[key]) ? BY_HAND[key] : []
  const film = { ...START, ...(was !== undefined && { [key]: was }) }

  it.runIf(set === undefined)('cannot be changed by hand, so there is nothing to lose', async () => {
    expect(BY_HAND[key]).toBe('the page cannot change it')
    expect(HAND_KEYS).not.toContain(key)
    await expect(saveEdit((await project()).dir, { name: 'By hand', to: { [key]: 1 } })).rejects.toThrow('not an edit')
  })

  it.runIf(set !== undefined)('set by hand is named when an older film is saved over it, comes back, and does so by itself after a round of the AI\'s', async () => {
    const p = await project(film)
    await p.hand({ [key]: set })
    const mine = p.read()
    expect(mine[key]).not.toEqual(was)
    await p.agent({ [key]: was })
    expect(p.lost()).toHaveLength(1)
    await putBack(p.dir)
    expect(p.read()).toEqual(mine)
    await roundBegins(p.dir, false)
    await p.agent({ [key]: was })
    expect(await roundEnds(p.dir)).toBe(true)
    expect(p.read()).toEqual(mine)
  })

  it.runIf(set !== undefined)('stays as it is in the open film while its save is on the way', () => {
    const [next, open] = [film, { ...film, [key]: set }].map(parseProject)
    expect(keepHand(next, open)).toEqual(open)
    expect(keepHand(open, next)).toEqual(next)
  })
})

describe('a save of edits.json from outside', () => {
  const HAND = { 'a.html': { title: { x: 5, color: '#fff' }, card: { from: 1 } } }

  it('is named by Part and value, and Undo takes it back', async () => {
    const p = await project(START, HAND)
    await p.agentParts({ 'a.html': { title: { x: 9, color: '#fff' }, card: { from: 1 } } })
    expect(p.lost()).toEqual([{ kind: 'part', name: 'title', in: 'a.html', what: ['x'] }])
    expect(undoNames(p.dir)).toEqual({ undo: { name: 'Change by your AI' } })
    await takeStep(p.dir, 'undo')
    expect(p.parts()).toEqual(HAND)
    expect(p.lost()).toEqual([])
  })

  it('goes back in one step with what project.json lost', async () => {
    const p = await project(START, HAND)
    await p.hand({ scenes: [A, 'b.html', 'c.html'] })
    await saveHandEdit(p.dir, { name: 'Move Part', changes: { 'b.html': { logo: { y: 3 } } } })
    await p.agent({ scenes: START.scenes })
    await p.agentParts({ 'c.html': { theirs: { x: 1 } } })
    await putBack(p.dir)
    expect(p.read().scenes[0]).toEqual(A)
    expect(p.parts()).toEqual({ ...HAND, 'b.html': { logo: { y: 3 } }, 'c.html': { theirs: { x: 1 } } })
    await takeStep(p.dir, 'undo')
    expect(p.read().scenes[0]).toBe('a.html')
    expect(p.parts()).toEqual({ 'c.html': { theirs: { x: 1 } } })
  })

  it('a time put back never crosses the new one beside it', async () => {
    const p = await project(START, { 'a.html': { title: { from: 1, to: 2 } } })
    await p.agentParts({ 'a.html': { title: { from: 0, to: 0.5 } } })
    await keepOutside(p.dir)
    await saveHandEdit(p.dir, { name: 'Trim Part', changes: { 'a.html': { title: { from: 0.4 } } } })
    await p.agentParts({ 'a.html': { title: { from: 0.1, to: 0.3 } } })
    await putBack(p.dir)
    expect(p.parts()).toEqual({ 'a.html': { title: { from: 0.4, to: 0.5 } } })
  })
})

describe('a film made by hand', () => {
  const HELPER = resolve('skills/kapecut/kc-parts.js')
  const clip = (file: string) => ({ file, width: 1920, height: 1080, seconds: 6 })
  const voices = new Map(['a', 'b', 'c'].map((n) => [`${n}.mp4`, `${n}.voice.flac`]))
  /** A film begun with some clips and a song, then more put in; the AI saves it without what is of b, and without the song. again: the Project was closed and opened before that. */
  async function begun(first: string[], then: string[], again = false) {
    const dir = mkdtempSync(join(tmpdir(), 'kapecut-wins-'))
    const file = join(dir, 'project.json')
    const read = (): Json => JSON.parse(readFileSync(file, 'utf8'))
    writeFileSync(file, JSON.stringify({ size: { w: 1080, h: 1920 }, fps: 30, scenes: [] }))
    for (const f of ['song.mp3', ...voices.keys(), ...voices.values()]) writeFileSync(join(dir, f), 'x')
    const open = async () => (openUndoList(dir), await lookOutside(dir))
    await open()
    await putIn(dir, { mine: first.map(clip), sounds: ['song.mp3'], index: 0, at: 0 }, voices, HELPER)
    if (then.length) await putIn(dir, { mine: then.map(clip), index: 9, at: 6 * first.length }, voices, HELPER)
    if (again) await closeUndoList(), await open()
    const was = read()
    const theirs = { ...was, scenes: [...was.scenes.filter((s: string) => s !== 'b.html'), 'new.html'], audio: was.audio.filter((a: Json) => a.scene !== 'b.html' && a.file !== 'song.mp3') }
    writeFileSync(file, JSON.stringify(theirs))
    await lookOutside(dir)
    return { dir, read, was, open }
  }
  const GONE = [{ kind: 'scene', name: 'b.html', what: 'dropped' }, { kind: 'sound', name: 'b.voice.flac', what: 'dropped' }, { kind: 'sound', name: 'song.mp3', what: 'dropped' }]
  const inAnyOrder = (lost: Lost[]) => [...lost].sort((a, b) => a.name.localeCompare(b.name))

  it.each([
    ['put into a film that is there', ['a.mp4'], ['b.mp4'], false],
    ['the film was begun with', ['a.mp4', 'b.mp4'], [], false],
    ['the film was begun with, after more was put in', ['a.mp4', 'b.mp4'], ['c.mp4'], false],
    ['the film was begun with, when it is opened again', ['a.mp4', 'b.mp4'], ['c.mp4'], true],
    ['put into it, when it is opened again', ['a.mp4'], ['b.mp4'], true],
  ])('has the clips and sounds %s named when the AI drops them, and gets them back', async (_, first, then, again) => {
    const { dir, read, was } = await begun(first, then, again)
    expect(inAnyOrder(lostEdits(dir))).toEqual(GONE)
    await putBack(dir)
    expect(read().scenes.filter((s: string) => s !== 'new.html')).toEqual(was.scenes)
    expect(read().audio).toHaveLength(was.audio.length)
    expect(read().audio).toEqual(expect.arrayContaining(was.audio))
  })

  it('lets go of a clip once the user is fine without it, and never holds on to what the AI put in', async () => {
    const { dir, read, open } = await begun(['a.mp4', 'b.mp4'], [])
    await keepOutside(dir)
    await saveEdit(dir, { name: 'Rename', to: { name: 'Mine' } })
    await closeUndoList()
    await open()
    expect(lostEdits(dir)).toEqual([])
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...read(), scenes: ['a.html'] })) // its own Scene goes again
    await lookOutside(dir)
    expect(lostEdits(dir)).toEqual([])
  })
})
