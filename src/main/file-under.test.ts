import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, posix, resolve, win32 } from 'node:path'
import { expect, it } from 'vitest'
import { fileUnder, inside } from './file-under'

const root = resolve('/projects/hello')

it('maps a URL path to a file inside the root', () => {
  expect(fileUnder(root, '/scene%201.html')).toBe(join(root, 'scene 1.html'))
  expect(fileUnder(root, '/assets/a.png')).toBe(join(root, 'assets', 'a.png'))
})

it('refuses paths that leave the root, the root itself, and malformed escapes', () => {
  expect(fileUnder(root, '/../secret.txt')).toBeNull()
  expect(fileUnder(root, '/%2e%2e%5csecret.txt')).toBeNull()
  expect(fileUnder(root, '/')).toBeNull()
  expect(fileUnder(root, '/%E0')).toBeNull()
})

it('refuses backslashes on every platform', () => {
  expect(fileUnder(root, '/a%5cb.html')).toBeNull()
})

it('refuses a link inside the root that points outside it, keeps one that stays inside', () => {
  const real = mkdtempSync(join(tmpdir(), 'kapecut-root-'))
  const outside = mkdtempSync(join(tmpdir(), 'kapecut-outside-'))
  writeFileSync(join(outside, 'secret.txt'), 'x')
  mkdirSync(join(real, 'assets'))
  writeFileSync(join(real, 'assets', 'a.png'), 'x')
  symlinkSync(outside, join(real, 'out'), 'junction') // a junction needs no admin rights on Windows
  symlinkSync(join(real, 'assets'), join(real, 'in'), 'junction')
  expect(fileUnder(real, '/out/secret.txt')).toBeNull()
  expect(fileUnder(real, '/in/a.png')).toBe(join(real, 'in', 'a.png'))
  expect(fileUnder(real, '/missing.wav')).toBe(join(real, 'missing.wav'))
})

it('knows what is inside a folder, also at the top of a disk', () => {
  for (const [root, file] of [['/film', '/film/a.html'], ['/film/', '/film/a/b.html'], ['/', '/project.json'], ['/film', '/film/..a.html'], ['/film', '/film/x/../a.html']]) expect(inside(root, file, posix), `${root} ${file}`).toBe(true)
  for (const [root, file] of [['/film', '/film'], ['/film', '/film/'], ['/', '/'], ['/film', '/film-2/a.html'], ['/film', '/film/../a.html'], ['/film', '/film/../film-2/a'], ['/film', '/'], ['/film', '/Film/a.html'], ['/film/a', '/film']]) expect(inside(root, file, posix), `${root} ${file}`).toBe(false)
})

it('knows it on Windows too: a drive, a network folder, and names in another case', () => {
  for (const [root, file] of [
    ['E:\\', 'E:\\project.json'], ['E:\\', 'e:\\a\\b.html'], ['E:\\film', 'E:\\film\\a.html'], ['C:\\Film', 'c:\\film\\A.html'], ['C:\\film', 'C:/film/a.html'],
    ['\\\\nas\\share', '\\\\nas\\share\\a.html'], ['\\\\nas\\share\\', '\\\\NAS\\Share\\film\\a.html'], ['\\\\nas\\share\\film', '\\\\nas\\share\\film\\a.html'],
  ]) expect(inside(root, file, win32), `${root} ${file}`).toBe(true)
  for (const [root, file] of [
    ['E:\\', 'E:\\'], ['E:\\', 'C:\\project.json'], ['E:\\film', 'E:\\film'], ['E:\\film', 'e:\\FILM\\'], ['E:\\film', 'E:\\film-2\\a.html'], ['E:\\film', 'E:\\film\\..\\a.html'], ['E:\\film', 'E:\\'], ['E:\\film', 'D:\\film\\a.html'],
    ['\\\\nas\\share', '\\\\nas\\share-2\\a.html'], ['\\\\nas\\share', '\\\\other\\share\\a.html'], ['\\\\nas\\share\\film', '\\\\nas\\share\\film-2\\a.html'], ['\\\\nas\\share', 'C:\\a.html'], ['C:\\film', '\\\\nas\\share\\a.html'],
  ]) expect(inside(root, file, win32), `${root} ${file}`).toBe(false)
})

it('serves a file at the top of a disk, and none out of it', () => {
  const top = resolve('/')
  expect(fileUnder(top, '/project.json')).toBe(join(top, 'project.json'))
  expect(fileUnder(top, '/')).toBeNull()
  expect(fileUnder(join(top, 'film'), '/../film-2/a.html')).toBeNull()
})
