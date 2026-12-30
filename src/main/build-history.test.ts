import { mkdtempSync, mkdirSync, readFileSync, existsSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { readHistory, writeHistory } from './build-history'
import { canHold, hold } from '../e2e/hold-file'

let dir: string
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kapecut-history-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const file = () => join(dir, '.kapecut', 'film', 'history.json')
const history = (n = 1) => ({ version: 1, film: { strips: [{ key: 'a.html', file: 'a.html', start: 0, end: n }], parts: [], sounds: [] }, draws: { 'a.html b': 'x1' }, base: [], saves: [{ at: n, by: 'ai', came: ['a.html'], gone: [], fixed: [], drew: [], redrew: [] }] })

test('it is kept in the hidden folder of the Project, and read back as it was', async () => {
  expect(await readHistory(dir)).toBeNull()
  await writeHistory(dir, history())
  expect(existsSync(file())).toBe(true)
  expect(await readHistory(dir)).toEqual(history())
})

test('writes go one after the other: the last one stays', async () => {
  await Promise.all([1, 2, 3, 4].map((n) => writeHistory(dir, history(n))))
  expect((await readHistory(dir))!.saves[0].at).toBe(4)
})

test('what is no history is not written, and one that fails holds up none after it', async () => {
  await writeHistory(dir, history())
  const was = readFileSync(file(), 'utf8')
  await expect(writeHistory(dir, { version: 1, film: 'x' })).rejects.toThrow('no history')
  const big = { ...history(), base: Array.from({ length: 2000 }, () => 'x'.repeat(900)) }
  await expect(writeHistory(dir, big)).rejects.toThrow('too big')
  expect(readFileSync(file(), 'utf8')).toBe(was)
  await writeHistory(dir, history(5))
  expect((await readHistory(dir))!.saves[0].at).toBe(5)
})

test('a file that is broken is as good as none', async () => {
  mkdirSync(join(dir, '.kapecut', 'film'), { recursive: true })
  writeFileSync(file(), '{ "version": 1, ')
  expect(await readHistory(dir)).toBeNull()
})

test.skipIf(!canHold)('one that another program held when the film was opened is not written over by a new one', async () => {
  await writeHistory(dir, history(7))
  const letGo = hold(file())
  await expect(readHistory(dir)).rejects.toThrow('history.json is open in another app')
  letGo()
  await expect(writeHistory(dir, history(1))).rejects.toThrow('could not be read')
  expect((await readHistory(dir))!.saves[0].at).toBe(7)
  await writeHistory(dir, history(8)) // it was read now
  expect((await readHistory(dir))!.saves[0].at).toBe(8)
})
