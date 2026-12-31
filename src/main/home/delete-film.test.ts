import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { knownProjects } from '../trust'
import { lookToDelete } from './delete-film'

let root: string
beforeEach(() => (root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-delete-')))))
afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }))

const film = (name: string) => {
  const dir = join(root, name)
  mkdirSync(join(dir, 'footage'), { recursive: true })
  writeFileSync(join(dir, 'project.json'), '{}')
  writeFileSync(join(dir, 'footage', 'clip.mp4'), 'x'.repeat(100))
  return dir
}
const book = () => knownProjects(join(root, 'data', 'known.json'), () => [])
const look = (dir: string, more: Partial<Parameters<typeof lookToDelete>[1]> = {}) => lookToDelete(dir, { knows: () => true, keep: [], films: [], ...more })

test('a film of its own may go, and it is said how much that is', async () => {
  const dir = film('One')
  mkdirSync(join(dir, '.kapecut'))
  writeFileSync(join(dir, '.kapecut', 'project.json'), '{}') // KapeCut's own
  expect(await look(dir, { films: [dir, join(root, 'Two')], keep: [join(root, 'home')] })).toEqual({ folder: dir, files: 3, bytes: 104 })
})

test('only the very folder KapeCut knows, not another one that came in its place', async () => {
  const dir = film('One')
  const known = book()
  await expect(look(dir, { knows: known.has })).rejects.toThrow('another folder')
  known.add(dir)
  await expect(look(dir, { knows: known.has })).resolves.toBeTruthy()
  renameSync(dir, join(root, 'Before'))
  await new Promise((r) => setTimeout(r, 20))
  await expect(look(film('One'), { knows: known.has })).rejects.toThrow('another folder')
})

test.skipIf(process.platform === 'win32')('never a link, also one to a film', async () => {
  symlinkSync(film('One'), join(root, 'Link'))
  await expect(look(join(root, 'Link'))).rejects.toThrow('only a link')
})

test('not the home folder or one of the user’s own, nor one that holds them', async () => {
  const dir = film('Home')
  mkdirSync(join(dir, 'Documents'))
  await expect(look(dir, { keep: [dir] })).rejects.toThrow('your other things')
  await expect(look(dir, { keep: [join(dir, 'Documents')] })).rejects.toThrow('your other things')
})

test('not one that holds another film: on the list, on a disk that is away, or found in it', async () => {
  const dir = film('Many')
  await expect(look(dir, { films: [dir, join(dir, 'gone', 'Two')] })).rejects.toThrow('“Two”')
  mkdirSync(join(dir, 'deep', 'Three'), { recursive: true })
  writeFileSync(join(dir, 'deep', 'Three', 'Project.json'), '{}')
  await expect(look(dir)).rejects.toThrow('“Three”')
})

test('nor when that other film is away and on the list by another name of this folder', async () => {
  const dir = film('Many')
  symlinkSync(dir, join(root, 'Way'), 'junction')
  await expect(look(dir, { films: [join(root, 'Way', 'gone', 'Two')] })).rejects.toThrow('“Two”')
})

test('not a folder of files without a film, and not one that is gone', async () => {
  const dir = film('Clips')
  rmSync(join(dir, 'project.json'))
  await expect(look(dir)).rejects.toThrow('no film')
  mkdirSync(join(dir, 'project.json')) // a folder by that name is no film
  await expect(look(dir)).rejects.toThrow('no film')
  await expect(look(join(root, 'None'))).rejects.toThrow('not there')
})
