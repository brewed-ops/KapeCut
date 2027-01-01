import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Picks } from '../../renderer/agent/picks'
import { choosing } from './choosing'

let dir: string
beforeEach(() => void ((dir = mkdtempSync(join(tmpdir(), 'kapecut-choose-'))), vi.useFakeTimers()))
afterEach(() => (vi.useRealTimers(), rmSync(dir, { recursive: true, force: true, maxRetries: 5 })))
const picks = (why: string): Picks => ({ seconds: 2, chapters: [{ name: 'One', picks: [{ file: 'footage/a.mp4', from: 0, to: 2, why, reason: 'story' }] }] })

test('when nobody does anything the film is made of them after a minute; somebody who looks gets a minute more', async () => {
  const c = choosing(60_000)
  const done = vi.fn()
  void c.choose(dir)(picks('a'), new AbortController().signal).then(done)
  await vi.advanceTimersByTimeAsync(50_000)
  expect(c.touch()).toBe(60_000)
  await vi.advanceTimersByTimeAsync(50_000)
  expect(done).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(10_000)
  expect(done).toHaveBeenCalledWith({ picks: picks('a') })
  expect([await c.shown(dir), c.touch()]).toEqual([null, null])
})
test('once something was changed it waits for a word, however long', async () => {
  const c = choosing(60_000)
  const done = vi.fn()
  void c.choose(dir)(picks('a'), new AbortController().signal).then(done)
  expect(c.touch(picks('b'))).toBeNull()
  expect(c.touch()).toBeNull()
  await vi.advanceTimersByTimeAsync(3_600_000)
  expect(done).not.toHaveBeenCalled()
  expect(await c.shown(dir)).toMatchObject({ picks: picks('b'), wait: null })
  expect(await c.shown('another film')).toBeNull()
  c.go(picks('b'), 'more of it')
  await vi.advanceTimersByTimeAsync(0)
  expect(done).toHaveBeenCalledWith({ picks: picks('b'), ask: 'more of it' })
})
test('Stop ends it, and nothing is made later', async () => {
  const [c, stop] = [choosing(60_000), new AbortController()]
  const wait = c.choose(dir)(picks('a'), stop.signal)
  stop.abort(new Error('stopped'))
  await expect(wait).rejects.toThrow('stopped')
  expect(await c.shown(dir)).toBeNull()
})
