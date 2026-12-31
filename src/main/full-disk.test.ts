import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { beforeEach, expect, it, vi } from 'vitest'
import { copyIn, openUndoList, putIn, saveEdit } from './project-files'

const disk = vi.hoisted(() => ({ takes: Infinity })) // files it still has room for; the next one ends half way
vi.mock('node:fs/promises', async (real) => {
  const fs = await real<typeof import('node:fs/promises')>()
  const full = (call: string) => Object.assign(new Error(`ENOSPC: no space left on device, ${call}`), { code: 'ENOSPC' })
  return {
    ...fs,
    writeFile: async (file: string, data: string, o?: object) => {
      if (disk.takes-- > 0) return fs.writeFile(file, data, o)
      await fs.writeFile(file, data.slice(0, data.length / 2), o)
      throw full('write')
    },
    copyFile: async (from: string, to: string, mode?: number) => {
      if (disk.takes-- > 0) return fs.copyFile(from, to, mode)
      await fs.writeFile(to, 'half', { flag: 'wx' })
      throw full('copyfile')
    },
  }
})

const FILM = { size: { w: 1080, h: 1920 }, fps: 30, scenes: ['a.html'] }
const beach = { file: 'beach.mp4', width: 1920, height: 1080, seconds: 6 }
let dir = ''
beforeEach(() => {
  disk.takes = Infinity
  dir = mkdtempSync(join(tmpdir(), 'kapecut-full-'))
  for (const f of ['a.html', 'beach.mp4']) writeFileSync(join(dir, f), 'x')
  writeFileSync(join(dir, 'project.json'), JSON.stringify(FILM))
  openUndoList(dir)
})
/** Does it on a full disk: it is said in words, and the folder is as it was, but for a whole kc-parts.js. */
async function leavesAll(work: () => Promise<unknown>, takes = 0) {
  const all = () => readdirSync(dir).filter((f) => f !== 'kc-parts.js' || readFileSync(join(dir, f), 'utf8') === 'half').sort().map((f) => [f, readFileSync(join(dir, f), 'utf8')])
  const had = all()
  disk.takes = takes
  await expect(work()).rejects.toThrow('The disk is full, so nothing was saved. Make some room, then try again')
  expect(all()).toEqual(had)
}

it('an edit', () => leavesAll(() => saveEdit(dir, { name: 'Rename', to: { name: 'Beach' } })))
it.each([0, 1, 2])('a clip put into the film, with room for %i more files', (takes) => leavesAll(() => putIn(dir, { mine: [beach], index: 1, at: 1 }, new Map(), resolve('skills/kapecut/kc-parts.js')), takes))
it('a file that is copied in', async () => {
  const from = join(mkdtempSync(join(tmpdir(), 'kapecut-from-')), 'notes.txt')
  writeFileSync(from, 'all of my notes')
  await leavesAll(() => copyIn(dir, from))
})
