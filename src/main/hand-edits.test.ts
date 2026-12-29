import { mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ownWrite } from './owned-writes'
import { openUndoList, saveEdit, saveHandEdit, takeStep, undoNames } from './project-files'

// The app's writes of edits.json (#102, ADR 0015).
const PROJECT = { size: { w: 200, h: 200 }, fps: 30, scenes: ['a.html'] }
function project(edits?: unknown) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-hand-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify(PROJECT))
  if (edits !== undefined) writeFileSync(join(dir, 'edits.json'), typeof edits === 'string' ? edits : JSON.stringify(edits))
  openUndoList(dir)
  return dir
}
const read = (dir: string) => JSON.parse(readFileSync(join(dir, 'edits.json'), 'utf8'))
const move = (dir: string, values: object, more: object = {}) => saveHandEdit(dir, { name: 'Move Part', changes: { 'a.html': { title: values } }, ...more })

describe('saveHandEdit', () => {
  it('makes the file with only what was changed, as its own write', async () => {
    const dir = project()
    await move(dir, { from: 0.5, to: 1.5 })
    expect(read(dir)).toEqual({ version: 1, scenes: { 'a.html': { title: { from: 0.5, to: 1.5 } } } })
    expect(ownWrite(join(dir, 'edits.json'))).toBe(true)
  })

  it('keeps every Scene, Part and value it does not know, and takes out only what is put back', async () => {
    const was = { version: 1, by: 'x', scenes: { 'gone.html': { old: { x: 1 } }, 'a.html': { title: { from: 1, x: 5, turn: { points: [[0, 1]] } }, lost: { y: 2 } } } }
    const dir = project(was)
    await move(dir, { from: null, to: 2 })
    expect(read(dir)).toEqual({ ...was, scenes: { ...was.scenes, 'a.html': { title: { x: 5, turn: { points: [[0, 1]] }, to: 2 }, lost: { y: 2 } } } })
    // The last value of a Part takes the Part with it, and the last Part its Scene.
    await saveHandEdit(dir, { name: 'Put Part back', changes: { 'gone.html': { old: { x: null } } } })
    expect(Object.keys(read(dir).scenes)).toEqual(['a.html'])
  })

  it.each([
    ['broken JSON', '{ "version": 1,', /not valid JSON.*not saved/],
    ['a newer version', { version: 2, scenes: {} }, /newer KapeCut.*not saved/],
    ['a Scene that is no object', { version: 1, scenes: { 'a.html': 5 } }, /must be an object.*not saved/],
  ])('never writes over %s, and says so', async (_what, file, why) => {
    const dir = project(file)
    const before = readFileSync(join(dir, 'edits.json'), 'utf8')
    await expect(move(dir, { from: 1 })).rejects.toThrow(why)
    expect(readFileSync(join(dir, 'edits.json'), 'utf8')).toBe(before)
    expect(undoNames(dir)).toEqual({})
  })

  it('refuses a file that a link leads outside the Project', async () => {
    const [dir, other] = [project(), project({ version: 1, scenes: {} })]
    symlinkSync(join(other, 'edits.json'), join(dir, 'edits.json'))
    await expect(move(dir, { from: 1 })).rejects.toThrow('outside the Project')
  })

  it.each([
    [{ from: -1 }], [{ from: 2, to: 1 }], [{ color: 'red' }], [{ nope: 1 }], [{ from: '1' }], [{}],
  ])('refuses %j', async (values) => {
    const dir = project()
    await expect(move(dir, values)).rejects.toThrow()
    expect(() => read(dir)).toThrow()
  })
  it('refuses a name that is no Part or Scene of the film', async () => {
    const dir = project()
    for (const changes of [{ 'a.html': { 'a b': { from: 1 } } }, { 'a.html': { ['__proto__']: { from: 1 } } }, { '': { title: { from: 1 } } }, null, {}])
      await expect(saveHandEdit(dir, { name: 'x', changes })).rejects.toThrow()
  })
})

describe('undo of a hand edit', () => {
  it('takes back and makes again just what it changed, in turn with the edits of project.json', async () => {
    const dir = project({ version: 1, scenes: { 'a.html': { title: { x: 5 } } } })
    await move(dir, { from: 0.5 })
    await saveEdit(dir, { name: 'Change platforms', to: { platforms: ['tiktok'] } })
    await move(dir, { from: 0.7 })
    expect(undoNames(dir).undo?.name).toBe('Move Part')
    const from = () => read(dir).scenes['a.html'].title
    expect(await takeStep(dir, 'undo')).toEqual({ name: 'Move Part', kept: 'none' })
    expect(from()).toEqual({ x: 5, from: 0.5 })
    expect(await takeStep(dir, 'undo')).toEqual({ name: 'Change platforms', kept: 'none' })
    expect(from()).toEqual({ x: 5, from: 0.5 })
    await takeStep(dir, 'undo')
    expect(from()).toEqual({ x: 5 })
    expect(ownWrite(join(dir, 'edits.json'))).toBe(true)
    for (let i = 0; i < 3; i++) await takeStep(dir, 'redo')
    expect(from()).toEqual({ x: 5, from: 0.7 })
    expect(await takeStep(dir, 'redo')).toBeNull()
  })

  it('leaves a value someone else changed since, and a file it cannot read', async () => {
    const dir = project()
    await move(dir, { from: 0.5, to: 1 })
    writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { 'a.html': { title: { from: 0.9, to: 1 } } } }))
    expect(await takeStep(dir, 'undo')).toEqual({ name: 'Move Part', kept: 'some' })
    expect(read(dir).scenes).toEqual({ 'a.html': { title: { from: 0.9 } } })
    await move(dir, { from: 0.2 })
    writeFileSync(join(dir, 'edits.json'), '{')
    await expect(takeStep(dir, 'undo')).rejects.toThrow('not valid JSON')
    expect(readFileSync(join(dir, 'edits.json'), 'utf8')).toBe('{')
    expect(undoNames(dir).undo?.name).toBe('Move Part') // still there for when it is whole again
  })

  it('takes points as one value: back whole, or left whole when someone else changed one of them (#106)', async () => {
    const [one, two, theirs] = [[[0, 10, 'smooth']], [[0, 10, 'smooth'], [1, 90, 'pop']], [[0, 10, 'smooth'], [1, 40, 'pop']]].map((points) => ({ points }))
    const dir = project()
    const x = () => read(dir).scenes['a.html']?.title?.x
    await move(dir, { x: one })
    await move(dir, { x: two })
    await takeStep(dir, 'undo')
    expect(x()).toEqual(one)
    await takeStep(dir, 'undo')
    expect(x()).toBeUndefined()
    await takeStep(dir, 'redo')
    await takeStep(dir, 'redo')
    expect(x()).toEqual(two)
    writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { 'a.html': { title: { x: theirs } } } }))
    expect(await takeStep(dir, 'undo')).toMatchObject({ kept: expect.stringMatching(/some|all/) })
    expect(x()).toEqual(theirs)
    await expect(move(dir, { x: { points: [[1, 5], [0, 5]] } })).rejects.toThrow(/x must be a number.*not saved/)
  })

  it('writes of one held key are one step, also when it moves a sound and a Part', async () => {
    const dir = project()
    writeFileSync(join(dir, 'x.wav'), '')
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...PROJECT, audio: [{ file: 'x.wav', start: 0, volume: 1 }] }))
    for (const at of [1, 2, 3]) {
      await saveEdit(dir, { name: 'Move 2 things', to: { audio: [{ file: 'x.wav', start: at, volume: 1 }] }, hold: 'k' })
      await move(dir, { from: at }, { name: 'Move 2 things', hold: 'k' })
    }
    const start = () => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).audio[0].start
    await takeStep(dir, 'undo')
    expect([start(), read(dir).scenes]).toEqual([0, {}])
    expect(undoNames(dir).undo).toBeUndefined()
    await takeStep(dir, 'redo')
    expect([start(), read(dir).scenes]).toEqual([3, { 'a.html': { title: { from: 3 } } }])
  })
})
