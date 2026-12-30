import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { dropOldExports, dropOldStyles } from './left-over'

let dir: string
beforeEach(() => void (dir = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-left-')))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const HOURS = 3600
/** A folder with these files, all last touched so many hours ago. */
function left(name: string, files: string[], hours = 30) {
  const when = Date.now() / 1000 - hours * HOURS
  mkdirSync(join(dir, name), { recursive: true })
  for (const f of files) (mkdirSync(dirname(join(dir, name, f)), { recursive: true }), writeFileSync(join(dir, name, f), 'x'))
  for (const f of [...files, ...files.map((f) => dirname(f)), '.']) utimesSync(join(dir, name, f), when, when)
}

test('what Exports that crashed left beside the film goes after a day, and nothing else', async () => {
  left('.kapecut-export-aB3xY9', ['encoded.mp4'])
  left('.kapecut-export-aB3xY8', ['encoded.mp4', 'filter.txt', 'remuxed.mp4'])
  left('.kapecut-export-aB3xY7', [])
  const stay: [string, string[], number?][] = [
    ['.kapecut-export-new111', ['encoded.mp4'], 23],
    ['.kapecut-export-done11', ['remuxed.mp4']], // a finished film that had no other place: the user was told that it is here
    ['.kapecut-export-mine11', ['encoded.mp4', 'my notes.txt']],
    ['.kapecut-export-', ['encoded.mp4']], ['.kapecut-export-abc', ['encoded.mp4']], ['.kapecut-export-aB3xY9-2', ['encoded.mp4']], ['x.kapecut-export-aB3xY9', ['encoded.mp4']], ['kapecut-export-aB3xY9', ['encoded.mp4']],
  ]
  for (const s of stay) left(...s)
  writeFileSync(join(dir, '.kapecut-export-file11'), 'x')
  utimesSync(join(dir, '.kapecut-export-file11'), 1, 1)
  await dropOldExports(dir)
  expect(readdirSync(dir).sort()).toEqual([...stay.map(([name]) => name), '.kapecut-export-file11'].sort())
})

test('an Export of days that still writes stays: its folder is old, its film is not', async () => {
  left('.kapecut-export-slow11', ['encoded.mp4'], 1)
  utimesSync(join(dir, '.kapecut-export-slow11'), 1, 1)
  await dropOldExports(dir)
  expect(readdirSync(dir)).toEqual(['.kapecut-export-slow11'])
})

test('never a link, nor what it leads to', async () => {
  left('elsewhere', ['encoded.mp4'])
  symlinkSync(join(dir, 'elsewhere'), join(dir, '.kapecut-export-link11'), 'junction')
  await dropOldExports(dir)
  expect(existsSync(join(dir, '.kapecut-export-link11', 'encoded.mp4'))).toBe(true)
  await dropOldExports(join(dir, 'gone')) // no folder, no fault
})

test('half a Style that a crash left in the Project goes the same way', async () => {
  left('.kapecut-style-123-1700000000000', ['style.md', 'examples/a.html'])
  left('.kapecut-style-124-1700000000000', ['style.md'], 1)
  left('.kapecut-style-mine', ['style.md'])
  left('style', ['style.md'])
  await dropOldStyles(dir)
  expect(readdirSync(dir).sort()).toEqual(['.kapecut-style-124-1700000000000', '.kapecut-style-mine', 'style'])
})
