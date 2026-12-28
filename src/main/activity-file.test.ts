import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { readActivity } from './activity-file'

let dir = ''
let file = ''
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kapecut-activity-'))
  file = join(dir, '.kapecut', 'activity.jsonl')
  mkdirSync(join(dir, '.kapecut'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

test('reads only what was added since last time, and a half-written line once it is whole', async () => {
  writeFileSync(file, '{"n":1}\n{"n":2}\n')
  const first = await readActivity(dir, null)
  expect(first).toEqual({ lines: ['{"n":1}', '{"n":2}'], next: 16 })
  expect(await readActivity(dir, first.next)).toEqual({ lines: [], next: 16 })
  appendFileSync(file, '{"n":3}\n{"n"')
  const more = await readActivity(dir, 16)
  expect(more).toEqual({ lines: ['{"n":3}'], next: 24 })
  appendFileSync(file, ':4}\n')
  expect(await readActivity(dir, more.next)).toEqual({ lines: ['{"n":4}'], next: 32 })
})

test('a shorter file is read again from the start, a missing one is empty', async () => {
  writeFileSync(file, '{"n":9}\n')
  expect(await readActivity(dir, 500)).toEqual({ lines: ['{"n":9}'], next: 8 })
  rmSync(file)
  expect(await readActivity(dir, 8)).toEqual({ lines: [], next: 0 })
})

test('of a huge file only the end is read, from a whole line on', async () => {
  const line = `{"n":"${'x'.repeat(91)}"}\n` // 100 bytes
  writeFileSync(file, line.repeat(10_000) + '{"n":"last"}\n')
  const { lines, next } = await readActivity(dir, null)
  expect(next).toBe(1_000_013)
  expect(lines.length).toBeLessThan(3000)
  expect(lines[0]).toBe(line.trim())
  expect(lines.at(-1)).toBe('{"n":"last"}')
  expect((await readActivity(dir, 100)).lines).toEqual(lines) // the same when that much was added at once
})

test('a line without end does not stop the ones after it', async () => {
  writeFileSync(file, 'x'.repeat(600_000))
  const { next } = await readActivity(dir, 0)
  appendFileSync(file, '\n{"n":1}\n')
  expect((await readActivity(dir, next)).lines).toEqual(['{"n":1}'])
})

test('refuses a place in the file that is no number, and what is no plain file inside the Project', async () => {
  for (const bad of [-1, 1.5, NaN, '0', undefined, {}]) await expect(readActivity(dir, bad)).rejects.toThrow()
  mkdirSync(file)
  expect(await readActivity(dir, null)).toEqual({ lines: [], next: 0 })
})

test.skipIf(process.platform === 'win32')('never follows a link out of the Project, and never waits on a pipe', async () => {
  const away = mkdtempSync(join(tmpdir(), 'kapecut-away-'))
  writeFileSync(join(away, 'secret'), '{"n":1}\n')
  symlinkSync(join(away, 'secret'), file)
  expect(await readActivity(dir, null)).toEqual({ lines: [], next: 0 })
  rmSync(file)
  execFileSync('mkfifo', [file])
  expect(await readActivity(dir, null)).toEqual({ lines: [], next: 0 })
  rmSync(away, { recursive: true, force: true })
})
