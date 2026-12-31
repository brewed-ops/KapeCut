import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { updateMemory } from './update-memory'

const DAY = 24 * 60 * 60_000
const place = (holds?: unknown) => {
  const file = join(mkdtempSync(join(tmpdir(), 'kapecut-memory-')), 'updates.json')
  if (holds !== undefined) writeFileSync(file, typeof holds === 'string' ? holds : JSON.stringify(holds))
  return file
}
const holds = (file: string) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null)

test('a first install has no news, and remembers its version', async () => {
  const file = place()
  expect(updateMemory(file, '0.2.0', false).news()).toBeNull()
  await expect.poll(() => holds(file)).toEqual({ used: '0.2.0' })
})

test('after an update: news until it was seen, then never again', async () => {
  const file = place({ used: '0.1.0' })
  const memory = updateMemory(file, '0.2.0', true)
  expect(memory.news()).toEqual({ since: '0.1.0' })
  expect(updateMemory(file, '0.2.0', true).news()).toEqual({ since: '0.1.0' }) // KapeCut closed before it was shown
  await memory.seen()
  expect(memory.news()).toBeNull()
  expect(updateMemory(file, '0.2.0', true).news()).toBeNull()
})

test('from a KapeCut that did not remember its version yet: news of this one only', () => {
  expect(updateMemory(place(), '0.2.0', true).news()).toEqual({ since: null })
})

test('back to an older version is no news', async () => {
  const file = place({ used: '0.3.0' })
  expect(updateMemory(file, '0.2.0', true).news()).toBeNull()
  await expect.poll(() => holds(file)).toEqual({ used: '0.2.0' })
})

test('Later: quiet about that version until the next launch after a day', async () => {
  const file = place({ used: '0.2.0' })
  let time = 1_800_000_000_000
  const launch = () => updateMemory(file, '0.2.0', true, () => time)
  const memory = launch()
  expect(memory.isQuiet('0.3.0')).toBe(false)
  await memory.later('0.3.0')
  expect([memory.isQuiet('0.3.0'), memory.isQuiet('0.3.1')]).toEqual([true, false])
  time += DAY - 1000
  const next = launch()
  expect(next.isQuiet('0.3.0')).toBe(true)
  time += 2 * DAY
  expect(next.isQuiet('0.3.0')).toBe(true) // still the same launch
  expect(launch().isQuiet('0.3.0')).toBe(false)
})

test('a Mac that opens the old version again after a swap knows it did not work, once', async () => {
  const file = place({ used: '0.2.0' })
  await updateMemory(file, '0.2.0', true).trying('0.3.0')
  expect(updateMemory(file, '0.2.0', true).failed).toBe('0.3.0')
  await expect.poll(() => holds(file).trying).toBeUndefined()
  expect(updateMemory(file, '0.2.0', true).failed).toBeUndefined()
  await updateMemory(file, '0.2.0', true).trying('0.3.0')
  expect(updateMemory(file, '0.3.0', true).failed).toBeUndefined()
})

test('a broken file is like none', () => {
  for (const text of ['{', 'null', '[]', '{"used":"x","later":{"version":"0.3.0","at":"now"},"trying":7}']) {
    const memory = updateMemory(place(text), '0.2.0', false)
    expect([memory.news(), memory.failed, memory.isQuiet('0.3.0')], text).toEqual([null, undefined, false])
  }
})
