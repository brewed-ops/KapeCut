import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { newFilm, newFolder, startProject } from './new-project'
import { ownWrite } from './owned-writes'

const made: string[] = []
afterEach(() => made.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))
const temp = () => (made.push(mkdtempSync(join(tmpdir(), 'kapecut-new-'))), made.at(-1)!)
const file = (dir: string) => join(dir, 'project.json')
const read = (dir: string) => JSON.parse(readFileSync(file(dir), 'utf8'))

it('writes the size and the Platforms with no Scenes yet, as a write of its own', async () => {
  const dir = temp()
  await startProject(dir, { platforms: ['youtube-shorts', 'tiktok'], shape: 'tall' })
  expect(read(dir)).toEqual({ size: { w: 1080, h: 1920 }, fps: 30, platforms: ['tiktok', 'youtube-shorts'], scenes: [] })
  expect(ownWrite(file(dir))).toBe(true)
})

it('takes another choice while there are no Scenes, and keeps what else the file says', async () => {
  const dir = temp()
  writeFileSync(file(dir), JSON.stringify({ name: 'Bakery', size: { w: 1080, h: 1920 }, fps: 60, scenes: [], mine: 1 }))
  await startProject(dir, { platforms: ['youtube'], shape: 'wide' })
  expect(read(dir)).toEqual({ name: 'Bakery', size: { w: 1920, h: 1080 }, fps: 60, platforms: ['youtube'], scenes: [], mine: 1 })
})

it('never writes over a film, or a file it cannot read', async () => {
  for (const text of [JSON.stringify({ size: { w: 200, h: 200 }, scenes: ['a.html'] }), '{ not json']) {
    const dir = temp()
    writeFileSync(file(dir), text)
    await expect(startProject(dir, { platforms: [], shape: 'square' })).rejects.toThrow('This folder already has a film')
    expect(readFileSync(file(dir), 'utf8')).toBe(text)
  }
})

it('refuses a choice the screen cannot make', async () => {
  const dir = temp()
  for (const bad of [null, {}, { platforms: [], shape: 'round' }, { platforms: ['myspace'], shape: 'tall' }, { platforms: 'tiktok', shape: 'tall' }, { platforms: [], shape: '__proto__' }])
    await expect(startProject(dir, bad), JSON.stringify(bad)).rejects.toThrow()
  expect(() => readFileSync(file(dir))).toThrow()
})

it('makes a folder for a new video, uses an empty one again, and never one with something in it', () => {
  const root = join(temp(), 'KapeCut')
  const first = newFolder(root)
  expect(first).toBe(join(root, 'New video'))
  writeFileSync(join(first, '.DS_Store'), 'the OS wrote this')
  expect(newFolder(root)).toBe(first)
  writeFileSync(join(first, 'clip.mp4'), 'mine')
  writeFileSync(join(root, 'New video 2'), 'a file by that name')
  expect(newFolder(root)).toBe(join(root, 'New video 3'))
  mkdirSync(join(root, 'New video 3', '.kapecut'))
  expect(newFolder(root)).toBe(join(root, 'New video 4'))
})

it('makes a new video elsewhere when Videos takes a folder and no file, as Windows can have it', () => {
  const [videos, spare] = [join(temp(), 'Videos'), join(temp(), 'KapeCut')]
  const refuse = (code: string) => (dir: string) => {
    if (dir.startsWith(videos)) throw Object.assign(new Error(`${code}: no such file or directory, open`), { code })
  }
  expect(newFilm([videos, spare], refuse('ENOENT'))).toBe(join(spare, 'New video'))
  expect(() => newFilm([videos], refuse('ENOENT'))).toThrow('ENOENT')
  expect(() => newFilm([videos, spare], refuse('ENOSPC'))).toThrow('ENOSPC') // a full disk is no reason to go elsewhere
  expect(newFilm([videos, spare])).toBe(join(videos, 'New video'))
  expect(readdirSync(join(videos, 'New video'))).toEqual([]) // nothing of the try is left
})

it('says in words that the folder of a film is gone', async () => {
  const dir = join(temp(), 'Bakery')
  await expect(startProject(dir, { platforms: [], shape: 'tall' })).rejects.toThrow('is not there any more, so nothing was saved')
})

it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('says in words that the computer lets nothing be saved in a folder, and not that a file is open elsewhere', async () => {
  const dir = temp()
  chmodSync(dir, 0o555)
  await expect(startProject(dir, { platforms: [], shape: 'tall' })).rejects.toThrow(`KapeCut may not save in ${dir}`)
  chmodSync(dir, 0o755)
})
