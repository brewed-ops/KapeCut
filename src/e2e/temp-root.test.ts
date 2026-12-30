import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
// @ts-expect-error the script is plain .mjs with no types
import tempRoot from '../../scripts/temp-root.mjs'

afterEach(() => vi.unstubAllEnvs())
/** A system temp folder of its own, holding these. */
const system = (...names: string[]) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-system-')))
  for (const v of ['TMPDIR', 'TEMP', 'TMP']) vi.stubEnv(v, dir)
  for (const n of names) mkdirSync(join(dir, n)), writeFileSync(join(dir, n, 'a.txt'), 'a')
  return dir
}

test('this very run makes its temp files in one folder of its own', () => {
  expect(basename(tmpdir())).toMatch(/^kapecut-tests-\w{6}$/)
})

test('what a run makes in the temp folder is gone when it ends, and nothing else is', () => {
  const all = system('mine')
  const end = tempRoot()
  expect(dirname(tmpdir())).toBe(all)
  writeFileSync(join(mkdtempSync(join(tmpdir(), 'kapecut-project-')), 'a.txt'), 'a')
  end()
  expect(readdirSync(all)).toEqual(['mine'])
})

test('a folder a killed run left is swept after a day, by its exact name only', () => {
  const others = ['kapecut-tests-', 'kapecut-tests-abc12', 'kapecut-tests-abc1234', 'kapecut-tests-abc12_', 'my-kapecut-tests-abc123', 'kapecut-project-abc123']
  const all = system('kapecut-tests-old123', 'kapecut-tests-new123', ...others)
  const days = Date.now() / 1000 - 25 * 3600
  for (const n of ['kapecut-tests-old123', ...others]) utimesSync(join(all, n), days, days)
  const end = tempRoot()
  expect(existsSync(join(all, 'kapecut-tests-old123'))).toBe(false)
  for (const n of ['kapecut-tests-new123', ...others]) expect(existsSync(join(all, n, 'a.txt')), n).toBe(true)
  end()
})
