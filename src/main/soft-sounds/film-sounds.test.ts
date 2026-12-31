import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, expect, test } from 'vitest'
import type { Seen } from '../../renderer/agent/film'
import type { Beat } from '../../renderer/viewer/events'
import { openUndoList, saveEdit, takeStep, undoNames } from '../project-files'
import { filmSounds } from './film-sounds'

let dir: string, turned: number
const sounds = filmSounds({ turned: () => void turned++ })
const json = (file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8'))
const brief = (more: object) => writeFileSync(join(dir, '.kapecut/brief.json'), JSON.stringify({ version: 1, way: 'scratch', notes: 'Tea', ...more }))
const film = (more: object = {}) => writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 100, h: 100 }, fps: 30, scenes: ['a.html', 'b.html'], ...more }))
const seen = (file: string, beats: Beat[], total: number | null = 3): Seen => ({ file, total, frames: 90, faults: [], notes: [], jumps: [], picture: null, beats })
const drawn = [seen('a.html', [{ name: 'cup lands', t: 1, kind: 'tap' }]), seen('b.html', [{ name: 'name rests', t: 0.5, kind: 'end' }])]
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kapecut-soft-'))
  mkdirSync(join(dir, '.kapecut'))
  turned = 0
  film()
  brief({ sounds: true })
  openUndoList(dir)
})

test('a film gets its sounds as files and entries of its own, once; Undo takes them out, and they stay out', async () => {
  await sounds.lay(dir, drawn)
  expect(json('project.json').audio).toEqual([{ file: 'soft-sounds/tap-1.wav', start: 1, volume: 1, scene: 'a.html' }, { file: 'soft-sounds/end-1.wav', start: 0.5, volume: 1, to: 2.5, fadeOut: 0.6, scene: 'b.html' }])
  expect(['tap-1', 'end-1', 'tap-2'].map((f) => existsSync(join(dir, `soft-sounds/${f}.wav`)))).toEqual([true, true, false])
  await sounds.lay(dir, drawn)
  expect(turned).toBe(1)
  expect(undoNames(dir)).toEqual({ undo: { name: 'Add soft sounds' } })
  await takeStep(dir, 'undo')
  await sounds.lay(dir, drawn)
  expect(json('project.json').audio ?? []).toEqual([])
})
test('a sound moved by hand stays there, and one taken out is not brought back', async () => {
  await sounds.lay(dir, drawn)
  const [tap] = json('project.json').audio
  await saveEdit(dir, { name: 'Move sound', to: { audio: [{ ...tap, start: 2 }] } })
  await sounds.lay(dir, drawn)
  expect(json('project.json').audio).toEqual([{ ...tap, start: 2 }])
})
test.each([['No sound', { sounds: false }], ['a film from before', {}]])('%s: nothing is written', async (_, said) => {
  brief(said)
  await sounds.lay(dir, drawn)
  expect(json('project.json')).not.toHaveProperty('audio')
  expect(existsSync(join(dir, 'soft-sounds'))).toBe(false)
})
test('with a broken Scene nobody knows when the later ones begin: nothing yet', async () => {
  await sounds.lay(dir, [drawn[0], seen('b.html', [], null)])
  expect(json('project.json')).not.toHaveProperty('audio')
})
test('asked for in words, a film from before has them from then on, also where they had been taken out', async () => {
  brief({})
  await sounds.asked(dir)
  await sounds.lay(dir, drawn)
  expect(turned).toBe(0)
  mkdirSync(join(dir, '.kapecut/film'), { recursive: true })
  writeFileSync(join(dir, '.kapecut/film/soft-sounds-on.json'), 'true')
  await sounds.asked(dir)
  await sounds.lay(dir, drawn)
  expect(json('project.json').audio).toHaveLength(2)
  expect(json('.kapecut/brief.json').sounds).toBe(true)
  expect(existsSync(join(dir, '.kapecut/film/soft-sounds-on.json'))).toBe(false)
})
