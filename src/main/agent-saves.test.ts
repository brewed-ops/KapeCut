import { mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteScene, openUndoList, putBack, saveEdit, saveHandEdit, takeStep, undoNames } from './project-files'

// The Agent saves project.json and edits.json while the app is writing them (review of #109, M1): neither side's work is lost.

/** The renames of the app: refuse says which fail as on Windows, where another app has the file open; before runs right before one that goes well. */
const disk = vi.hoisted(() => ({ refuse: (_to: string): boolean => false, before: (_to: string) => {}, renames: 0 }))
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>()
  const renameSync = (from: string, to: string) => {
    if (!from.includes(`.${process.pid}-`)) return fs.renameSync(from, to) // the Agent's own
    disk.renames++
    if (disk.refuse(to)) throw Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' })
    fs.renameSync(from, to)
  }
  return { ...fs, renameSync, default: { ...fs, renameSync } }
})
vi.mock('node:fs/promises', async (original) => {
  const fsp = await original<typeof import('node:fs/promises')>()
  const { renameSync } = await import('node:fs')
  const writeFile: typeof fsp.writeFile = async (file, ...rest) => {
    await fsp.writeFile(file, ...rest)
    disk.before(String(file)) // written, not yet in its place: the moment a save from outside used to be lost in
  }
  const rename = async (from: string, to: string) => renameSync(from, to)
  return { ...fsp, writeFile, rename, default: { ...fsp, writeFile, rename } }
})
beforeEach(() => Object.assign(disk, { refuse: () => false, before: () => {}, renames: 0 }))

const PROJECT = { size: { w: 200, h: 200 }, fps: 30, scenes: ['a.html', 'b.html'] }
type Json = Record<string, any>
function project(edits?: Json) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-agent-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify(PROJECT))
  if (edits) writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: edits }))
  openUndoList(dir)
  return dir
}
const read = (dir: string, name = 'project.json'): Json => JSON.parse(readFileSync(join(dir, name), 'utf8'))
/** A save by the Agent: what is there now with something changed, whole. */
let saves = 0
const agent = (dir: string, change: (json: Json) => Json, name = 'project.json') => {
  const tmp = join(dir, `${name}.agent-${++saves}.tmp`)
  writeFileSync(tmp, JSON.stringify(change(read(dir, name))))
  renameSync(tmp, join(dir, name))
}
/** Has the Agent save the first `times` times the app is about to put `name` in its place. */
const meanwhile = (times: number, save: () => void, name = 'project.json') => {
  disk.before = (file) => void (file.includes(`${name}.${process.pid}-`) && times-- > 0 && save())
}
const post = (dir: string, to: string[]) => saveEdit(dir, { name: 'Change platforms', to: { platforms: to } })
const move = (dir: string, x: number) => saveHandEdit(dir, { name: 'Move Part', changes: { 'a.html': { title: { x } } } })
const leftovers = (dir: string) => readdirSync(dir).filter((f) => f.endsWith('.tmp'))

describe('a save by the Agent while the app writes', () => {
  it('is kept, and so is the edit, at any moment of it', { timeout: 30_000 }, async () => {
    const dir = project()
    const lost: string[] = []
    for (let n = 1; n <= 150; n++) {
      const to = [n % 2 ? 'tiktok' : 'instagram-reels']
      const edit = post(dir, to)
      const until = performance.now() + (n % 50) / 2.5 // 0 to 20 ms on: a write takes about 10
      do await new Promise((r) => setImmediate(r))
      while (performance.now() < until)
      agent(dir, (json) => ({ ...json, saved: n }))
      await edit
      if (read(dir).saved !== n) lost.push(`save ${n}`)
      if (read(dir).platforms?.[0] !== to[0]) lost.push(`edit ${n}`)
    }
    expect(lost).toEqual([])
  })

  it('just before the rename: the edit is made anew from what was saved, and Undo takes only the edit', async () => {
    const dir = project()
    meanwhile(1, () => agent(dir, (json) => ({ ...json, name: 'Theirs', scenes: ['b.html', 'a.html'] })))
    expect(await post(dir, ['tiktok'])).toBe(true) // read it again
    expect(read(dir)).toEqual({ ...PROJECT, name: 'Theirs', scenes: ['b.html', 'a.html'], platforms: ['tiktok'] })
    await takeStep(dir, 'undo')
    expect(read(dir)).toEqual({ ...PROJECT, name: 'Theirs', scenes: ['b.html', 'a.html'] })
  })

  it('of edits.json is kept too, by an edit and by its undo', async () => {
    const dir = project({ 'a.html': { other: { y: 1 } } })
    const theirs = (y: number) => () => agent(dir, (json) => ({ ...json, scenes: { ...json.scenes, 'a.html': { ...json.scenes['a.html'], other: { y } } } }), 'edits.json')
    meanwhile(1, theirs(2), 'edits.json')
    await move(dir, 5)
    expect(read(dir, 'edits.json').scenes).toEqual({ 'a.html': { title: { x: 5 }, other: { y: 2 } } })
    meanwhile(1, theirs(3), 'edits.json')
    expect(await takeStep(dir, 'undo')).toEqual({ name: 'Move Part', kept: 'none' })
    expect(read(dir, 'edits.json').scenes).toEqual({ 'a.html': { other: { y: 3 } } })
  })

  it('again and again: gives up after a few tries, says so, and loses nothing', async () => {
    const dir = project()
    let n = 0
    meanwhile(Infinity, () => agent(dir, (json) => ({ ...json, saved: ++n })))
    await expect(post(dir, ['tiktok'])).rejects.toThrow(/project\.json was saved again and again.*not saved/i)
    expect(n).toBeLessThan(20)
    expect(read(dir)).toEqual({ ...PROJECT, saved: n })
    expect(undoNames(dir)).toEqual({})
    expect(leftovers(dir)).toEqual([])
  })

  it('half written when the app reads it: waits for the rest', async () => {
    const dir = project()
    writeFileSync(join(dir, 'project.json'), '{ "size": ')
    const edit = post(dir, ['tiktok'])
    setTimeout(() => writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...PROJECT, name: 'Whole' })), 10)
    await edit
    expect(read(dir)).toEqual({ ...PROJECT, name: 'Whole', platforms: ['tiktok'] })
  })

  it('a Scene the Agent took out just before its deletion: its page stays', async () => {
    const dir = project()
    writeFileSync(join(dir, 'b.html'), 'b')
    const trashed: string[] = []
    meanwhile(1, () => agent(dir, (json) => ({ ...json, scenes: ['a.html', 'c.html'] })))
    await expect(deleteScene(dir, 1, 'b.html', async (p) => void trashed.push(p))).rejects.toThrow('Scene list changed')
    expect([read(dir).scenes, trashed]).toEqual([['a.html', 'c.html'], []])
  })
})

describe('a file another app has open, as on Windows', () => {
  it('for a moment: what was saved in it meanwhile is kept', async () => {
    const dir = project()
    let tries = 0
    disk.refuse = () => {
      if (++tries === 4) agent(dir, (json) => ({ ...json, name: 'Theirs' }))
      return tries < 8
    }
    await post(dir, ['tiktok'])
    expect(read(dir)).toEqual({ ...PROJECT, name: 'Theirs', platforms: ['tiktok'] })
  })

  it('for good: says so in plain words, and nothing is lost', async () => {
    const dir = project()
    disk.refuse = () => true
    await expect(post(dir, ['tiktok'])).rejects.toThrow(/^project\.json is open in another app.*not saved/)
    expect(disk.renames).toBeLessThan(100)
    expect(read(dir)).toEqual(PROJECT)
    expect(leftovers(dir)).toEqual([])
  })
})

describe('an undo over both files (S6)', () => {
  const both = async () => {
    const dir = project()
    await saveEdit(dir, { name: 'Move 2 things', to: { platforms: ['tiktok'] }, hold: 'k' })
    await saveHandEdit(dir, { name: 'Move 2 things', changes: { 'a.html': { title: { x: 5 } } }, hold: 'k' })
    return dir
  }
  it('takes nothing back when edits.json cannot be written, and is still there to take', async () => {
    const dir = await both()
    const was = [read(dir), read(dir, 'edits.json')]
    disk.refuse = (to) => to.endsWith('edits.json')
    await expect(takeStep(dir, 'undo')).rejects.toThrow('edits.json')
    expect([read(dir), read(dir, 'edits.json')]).toEqual(was)
    expect(undoNames(dir).undo?.name).toBe('Move 2 things')
    disk.refuse = () => false
    await takeStep(dir, 'undo')
    expect([read(dir), read(dir, 'edits.json').scenes]).toEqual([PROJECT, {}])
  })

  it('starts over when the Agent saves edits.json between the two', async () => {
    const dir = await both()
    meanwhile(1, () => agent(dir, (json) => ({ ...json, scenes: { ...json.scenes, 'b.html': { logo: { y: 1 } } } }), 'edits.json'), 'edits.json')
    expect(await takeStep(dir, 'undo')).toEqual({ name: 'Move 2 things', kept: 'none' })
    expect([read(dir), read(dir, 'edits.json').scenes]).toEqual([PROJECT, { 'b.html': { logo: { y: 1 } } }])
  })

  it('the same for putting hand edits back', async () => {
    const dir = await both()
    await takeStep(dir, 'undo')
    await takeStep(dir, 'redo')
    await saveEdit(dir, { name: 'Add marker', to: { markers: [{ id: 'm1', time: 1 }] } })
    agent(dir, ({ markers: _, ...json }) => json)
    agent(dir, (json) => ({ ...json, scenes: { 'a.html': { title: { x: 9 } } } }), 'edits.json')
    const theirs = [read(dir), read(dir, 'edits.json')]
    const { lookOutside } = await import('./project-files')
    await lookOutside(dir)
    disk.refuse = (to) => to.endsWith('edits.json')
    await expect(putBack(dir)).rejects.toThrow('edits.json')
    expect([read(dir), read(dir, 'edits.json')]).toEqual(theirs)
    disk.refuse = () => false
    await putBack(dir)
    expect([read(dir).markers, read(dir, 'edits.json').scenes]).toEqual([[{ id: 'm1', time: 1 }], { 'a.html': { title: { x: 5 } } }])
  })
})
