import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, expect, test } from 'vitest'
import type { Audio } from '../../renderer/viewer/project'
import { sceneLayout } from '../../renderer/viewer/scene-layout'
import { openUndoList, saveEdit, takeStep, undoNames } from '../project-files'
import { musicDown } from './film-music'

const [VOICE, SONG] = ['footage/me.voice.flac', 'footage/song.mp3']
const voice: Audio = { file: VOICE, scene: 'talk.html', start: 0, volume: 1 }
const song: Audio = { file: SONG, start: 0, volume: 0.8 }
let dir: string
const read = (file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8'))
const write = (file: string, json: object) => writeFileSync(join(dir, file), JSON.stringify(json))
const sounds = (): Audio[] => read('project.json').audio
/** The film as the page says it is. at: when somebody speaks in the clip, as loud as that alone says it. */
const place = (loud: Record<string, [number, number][]> = { [VOICE]: [[3, 5]] }, from = 0) =>
  musicDown(dir, { strips: sceneLayout([{ file: 'talk.html', total: 20, from }], 30).strips(), lengths: { [VOICE]: 20, [SONG]: 60 }, loud })
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kapecut-music-'))
  mkdirSync(join(dir, '.kapecut'))
  mkdirSync(join(dir, 'footage'))
  writeFileSync(join(dir, SONG), 'x')
  write('.kapecut/footage.json', { version: 1, clips: [], files: [{ kind: 'sound', file: SONG, name: 'song.mp3', seconds: 60, voice: false }] })
  write('project.json', { size: { w: 100, h: 100 }, fps: 30, scenes: ['talk.html'], audio: [voice, song] })
  openUndoList(dir)
})

test('an old film keeps its file; the switch and its points are one step of Undo', async () => {
  const before = readFileSync(join(dir, 'project.json'), 'utf8')
  expect(await place()).toMatchObject({ changed: false })
  expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe(before)
  await saveEdit(dir, { name: 'Music down', to: { audio: [voice, { ...song, down: 0.5 }] } })
  const { audio, placed, changed } = await place()
  expect([changed, placed, audio]).toEqual([true, [1], sounds()])
  expect(sounds()[1].points!.map((p) => p.volume)).toEqual([0.8, 0.4, 0.4, 0.8])
  expect(await place()).toMatchObject({ changed: false, placed: [1] })
  await takeStep(dir, 'undo')
  expect(sounds()).toEqual([voice, song])
  expect(undoNames(dir)).toEqual({ redo: { name: 'Music down' } })
})
test('a new film has it on, also for music the AI put in', async () => {
  write('.kapecut/brief.json', { version: 1, way: 'hand', notes: '', music: true })
  await place()
  expect(sounds()[1]).toMatchObject({ down: 0.75, points: expect.any(Array) })
})
test('a short effect is no music: in a new film it stays as loud as it is', async () => {
  write('.kapecut/brief.json', { version: 1, way: 'hand', notes: '', music: true })
  write('.kapecut/footage.json', { version: 1, clips: [], files: [{ kind: 'sound', file: SONG, name: 'ding.wav', seconds: 2, voice: false }] })
  expect(await place()).toMatchObject({ changed: false })
})
test('KapeCut knows its points again after an edit and an undo; one that was moved is the user\'s from then on', async () => {
  await saveEdit(dir, { name: 'Music down', to: { audio: [voice, { ...song, down: 0.5 }] } })
  await place()
  const first = sounds()[1]
  await place(undefined, 1)
  expect(sounds()[1].points![0].time).toBeCloseTo(first.points![0].time - 1)
  const mine = { ...first, points: first.points!.map((p, i) => (i ? p : { ...p, time: 0.5 })) }
  await saveEdit(dir, { name: 'Move volume point', to: { audio: [voice, mine] } })
  expect(await place(undefined, 2)).toMatchObject({ changed: false, placed: [] })
  expect(sounds()[1]).toEqual(mine)
  await takeStep(dir, 'undo')
  expect(await place()).toMatchObject({ changed: true, placed: [1] })
  expect(sounds()[1]).toEqual(first)
})
test('words that were heard say when somebody speaks, and what is only loud does not', async () => {
  write('.kapecut/words.json', { version: 1, clips: { [VOICE]: { words: [['Hello', 10, 10.5], ['there', 10.6, 11]] } } })
  await saveEdit(dir, { name: 'Music down', to: { audio: [voice, { ...song, down: 0.5 }] } })
  await place()
  expect(sounds()[1].points!.map((p) => p.time)).toEqual([9.45, 9.8, 11.3, 12.1])
})
test('where the detector heard somebody counts before what is only loud, and the words that are known still do', async () => {
  mkdirSync(join(dir, '.kapecut/film'))
  writeFileSync(join(dir, VOICE), 'voice')
  write('.kapecut/film/speech.json', { version: 1, voices: { [VOICE]: { bytes: 5, length: 20, speech: [[10, 11]] } } })
  await saveEdit(dir, { name: 'Music down', to: { audio: [voice, { ...song, down: 0.5 }] } })
  await place()
  expect(sounds()[1].points!.map((p) => p.time)).toEqual([9.45, 9.8, 11.3, 12.1])
  write('.kapecut/words.json', { version: 1, clips: { [VOICE]: { words: [['quiet', 11.5, 12]] } } })
  await place()
  expect(sounds()[1].points!.map((p) => p.time)).toEqual([9.45, 9.8, 12.3, 13.1])
})

test('Redo after KapeCut learned more of the voice gives no half of two lists, and the points are its own still', async () => {
  const [before, since]: Record<string, [number, number][]>[] = [{ [VOICE]: [[3, 5], [12, 14]] }, { [VOICE]: [[3, 5], [12, 14.01]] }]
  await saveEdit(dir, { name: 'Music down', to: { audio: [voice, { ...song, down: 0.5 }] } })
  await place(before)
  await saveEdit(dir, { name: 'Cut', to: { scenes: [{ file: 'talk.html', from: 1 }] } })
  await place(before, 1)
  await takeStep(dir, 'undo')
  await place(since)
  const redone = await takeStep(dir, 'redo')
  const { placed } = await place(since, 1)
  expect(placed).toEqual([1])
  expect(sounds()[1].points!.map((p) => +p.time.toFixed(2))).toEqual([1.45, 1.8, 4.3, 5.1, 10.45, 10.8, 13.31, 14.11])
  expect(redone).toMatchObject({ kept: 'none' }) // nobody changed a thing by hand
})

test('the points that are in the film stay KapeCut\'s, however many others it wrote since', async () => {
  const OTHER = 'footage/other.mp3'
  const still = { ...song, file: OTHER, volume: 0.6, down: 0.5 }
  await saveEdit(dir, { name: 'Music down', to: { audio: [voice, still] } })
  const loud = { [VOICE]: [[3, 5]] as [number, number][] }
  const all = (from: number, spoken = loud) => musicDown(dir, { strips: sceneLayout([{ file: 'talk.html', total: 20, from }], 30).strips(), lengths: { [VOICE]: 20, [SONG]: 60, [OTHER]: 60 }, loud: spoken })
  await all(0)
  const kept = sounds()[1]
  expect(kept.points).toBeDefined()
  // Locked it keeps its points, while those of the song are placed anew again and again
  await saveEdit(dir, { name: 'Lock', to: { audio: [voice, { ...kept, locked: true }, { ...song, down: 0.5 }] } })
  const file = join(dir, '.kapecut/film/music-down.json')
  for (let i = 0; i < 3; i++) {
    const { points } = JSON.parse(readFileSync(file, 'utf8'))
    writeFileSync(file, JSON.stringify({ version: 1, points: [...points, ...Array.from({ length: 300 }, (_, n) => `other ${i} ${n}`)] }))
    await all(0.1 * (i + 1))
  }
  expect((await all(0)).placed).toEqual([1, 2])
  expect(read('.kapecut/film/music-down.json').points.length).toBeLessThanOrEqual(500)
})
test('music whose last point the user took away is left alone', async () => {
  await saveEdit(dir, { name: 'Music down', to: { audio: [voice, { ...song, down: 0.5 }] } })
  await place()
  const { points: _, ...plain } = sounds()[1]
  await saveEdit(dir, { name: 'Remove volume point', to: { audio: [voice, { ...plain, down: 0 }] } })
  expect(await place()).toMatchObject({ changed: false })
  expect(sounds()[1]).toEqual({ ...song, down: 0 })
})
