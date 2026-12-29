import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { ownLanded } from './owned-writes'
import { placeExport } from './place-export'

let dir: string, scratch: string, film: string, target: string
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-place-')))
  scratch = join(dir, '.kapecut-export-1')
  film = join(scratch, 'remuxed.mp4')
  target = join(dir, 'film.mp4')
  mkdirSync(scratch)
  writeFileSync(film, 'the new film')
  writeFileSync(join(scratch, 'encoded.mp4'), 'half of it')
})
const lock = (on: boolean) => execFileSync('chflags', [on ? 'uchg' : 'nouchg', target])
afterEach(() => {
  if (process.platform === 'darwin') execFileSync('chflags', ['-R', 'nouchg', dir])
  rmSync(dir, { recursive: true, force: true })
})
const text = (name: string) => readFileSync(join(dir, name), 'utf8')

test('the film takes the place of the file the user picked, and the scratch folder goes', async () => {
  writeFileSync(target, 'the old film')
  expect(await placeExport(scratch, film, target)).toBe(target)
  expect(readdirSync(dir)).toEqual(['film.mp4'])
  expect(text('film.mp4')).toBe('the new film')
  expect(ownLanded(target)).toBe(true) // the watcher's news of it is the app's own
})

// A Mac's locked file refuses the rename as Windows does for one another app has open.
test.runIf(process.platform === 'darwin')('a file that is locked for a moment is waited for', async () => {
  writeFileSync(target, 'the old film')
  lock(true)
  setTimeout(() => lock(false), 300)
  expect(await placeExport(scratch, film, target)).toBe(target)
  expect(text('film.mp4')).toBe('the new film')
})

test.runIf(process.platform === 'darwin')('one that stays locked is left as it is: the film is kept beside it, over no other file', async () => {
  writeFileSync(target, 'the old film')
  writeFileSync(join(dir, 'film-2.mp4'), 'another film')
  lock(true)
  expect(await placeExport(scratch, film, target)).toBe(join(dir, 'film-3.mp4'))
  expect(readdirSync(dir).sort()).toEqual(['film-2.mp4', 'film-3.mp4', 'film.mp4'])
  expect([text('film.mp4'), text('film-2.mp4'), text('film-3.mp4')]).toEqual(['the old film', 'another film', 'the new film'])
  expect([ownLanded(target), ownLanded(join(dir, 'film-3.mp4'))]).toEqual([false, true])
})

test('whatever else keeps it from its place, it is kept beside it', async () => {
  mkdirSync(target)
  expect(await placeExport(scratch, film, target)).toBe(join(dir, 'film-2.mp4'))
  expect(text('film-2.mp4')).toBe('the new film')
})

test('with no place at all it stays where it was made, and the error says where', async () => {
  const gone = join(dir, 'gone', 'film.mp4')
  await expect(placeExport(scratch, film, gone)).rejects.toThrow(film)
  expect(readdirSync(scratch)).toEqual(['remuxed.mp4']) // the rest of the scratch files is of no use
  expect(existsSync(film)).toBe(true)
})
