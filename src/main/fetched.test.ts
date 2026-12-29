import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { fetched } from './fetched'

// A Stop while KapeCut still looks at what is there (#120): reading a large file takes seconds, and no download has begun yet.
let root: string
let asked: number
let looked: () => void // the look is over
beforeEach(() => void ((root = mkdtempSync(join(tmpdir(), 'kapecut-fetched-'))), (asked = 0)))
afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }))

function open() {
  const looks = new Promise<void>((done) => (looked = done))
  return fetched({
    dir: join(root, 'kept'),
    called: 'It',
    files: [{ name: 'it', addresses: ['http://127.0.0.1:9/it'], bytes: 10, sha256: '' }],
    space: 0,
    tell: () => {},
    online: () => true,
    // Never answers, as a slow download, until it is stopped.
    fetch: (_url, init) => (asked++, new Promise((_, fail) => init!.signal!.addEventListener('abort', () => fail(init!.signal!.reason)))),
    whole: async () => (await looks, false),
    make: async () => {},
  })
}
const settled = () => new Promise((r) => setTimeout(r, 100))

test('a Stop that comes while it still looks holds: nothing is fetched', async () => {
  const it = open()
  const began = it.begin()
  await it.stop()
  expect(it.state()).toEqual({ kind: 'stopped' })
  looked()
  await began
  await settled()
  expect([asked, it.busy(), it.state()]).toEqual([0, false, { kind: 'stopped' }])
})

test('one who gives up while it still looks has nothing fetched; another one who needs it has', async () => {
  const it = open()
  const gone = new AbortController()
  const alone = it.ready(gone.signal)
  gone.abort()
  looked()
  await expect(alone).rejects.toThrow('Stopped')
  await settled()
  expect([asked, it.busy(), it.state()]).toEqual([0, false, { kind: 'missing' }])
  void it.begin()
  await vi.waitFor(() => expect(asked).toBe(1))
  await it.stop()
})

test('asked for again after that Stop, it is fetched, and once', async () => {
  const it = open()
  void it.begin()
  await it.stop()
  const again = it.begin()
  looked()
  await again
  await vi.waitFor(() => expect(asked).toBe(1))
  await settled()
  expect([asked, it.busy(), it.state().kind]).toEqual([1, true, 'getting'])
  await it.stop()
  expect([it.busy(), it.state()]).toEqual([false, { kind: 'stopped' }])
})
