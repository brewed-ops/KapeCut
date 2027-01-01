import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { headOf, ranged } from './ranged'

const dir = mkdtempSync(join(tmpdir(), 'kapecut-ranged-'))
const file = join(dir, 'ten.mp4')
writeFileSync(file, '0123456789')
const ask = async (range: string | null) => {
  const res = await ranged(file, range)
  return res && [res.status, res.headers.get('content-range'), await res.text()]
}

test('a part of a file, up to its end at most', async () => {
  expect(await ask('bytes=2-4')).toEqual([206, 'bytes 2-4/10', '234'])
  expect(await ask('bytes=7-')).toEqual([206, 'bytes 7-9/10', '789'])
  expect(await ask('bytes=7-99')).toEqual([206, 'bytes 7-9/10', '789'])
  expect(await ask('bytes=10-')).toEqual([416, 'bytes */10', ''])
})

test('anything else gets the usual answer', async () => {
  expect(await ask(null)).toBeNull()
  expect(await ask('bytes=-3')).toBeNull()
  expect(await ask('bytes=0-1,4-5')).toBeNull()
  expect(await ranged(join(dir, 'gone.mp4'), 'bytes=0-')).toBeNull()
  expect(await ranged(dir, 'bytes=0-')).toBeNull()
})

test('whether a file is there is said without the file, which nobody reads then', async () => {
  const there = await headOf(file)
  expect([there?.status, there?.headers.get('content-length'), there?.body]).toEqual([200, '10', null])
  expect([await headOf(join(dir, 'gone.mp4')), await headOf(dir)]).toEqual([null, null])
})
