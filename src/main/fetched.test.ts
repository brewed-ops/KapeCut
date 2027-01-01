import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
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

/** A line that drops after `piece` bytes, each time. drops: how often nothing comes at all before that. */
function dropping({ size = 300_000, piece = 100_000, dead = 0, waits = [1, 1, 1] } = {}) {
  const whole = Buffer.alloc(size, 'kape')
  const from: number[] = []
  let kept: Buffer | undefined
  const it = fetched({
    dir: join(root, 'kept'),
    called: 'It',
    files: [{ name: 'it', addresses: ['http://x/it'], bytes: size, sha256: createHash('sha256').update(whole).digest('hex') }],
    space: 0, tell: () => {}, online: () => true, goesOn: true, waits,
    fetch: async (_url, init) => {
      const at = Number(/^bytes=(\d+)-$/.exec((init?.headers as Record<string, string>)?.range ?? '')?.[1] ?? 0)
      from.push(at)
      if (from.length <= dead) throw new TypeError('fetch failed')
      const end = Math.min(size, at + piece)
      let sent = false
      const body = new ReadableStream({ async pull(c) {
        if (!sent) return (sent = true), c.enqueue(whole.subarray(at, end))
        await new Promise((r) => setTimeout(r, 30)) // what came is on the disk
        end < size ? c.error(new Error('net::ERR_CONNECTION_RESET')) : c.close()
      } }, { highWaterMark: 0 })
      return new Response(body, { status: at ? 206 : 200, headers: at ? { 'content-range': `bytes ${at}-${size - 1}/${size}` } : {} })
    },
    whole: async () => false,
    make: async (tmp) => void (kept = readFileSync(join(tmp, 'it'))),
  })
  return { it, from, whole, kept: () => kept }
}

test('a line that drops again and again: it goes on by itself from where it was, to the whole file', async () => {
  const d = dropping()
  await d.it.ready()
  expect(d.from).toEqual([0, 100_000, 200_000])
  expect(d.kept()?.equals(d.whole)).toBe(true)
})

test('tries without a byte are counted anew once more of it came; with none at all it gives up and says so', async () => {
  const d = dropping({ dead: 2, piece: 200_000 })
  await d.it.ready()
  expect(d.from).toEqual([0, 0, 0, 200_000])
  const none = dropping({ dead: 99 })
  void none.it.begin()
  await vi.waitFor(() => expect(none.it.state()).toEqual({ kind: 'problem', why: 'offline' }))
  expect(none.from).toHaveLength(3) // sooner than a line that drops: there is none
})

test('a Stop between two tries holds at once', async () => {
  const d = dropping({ dead: 99, waits: [60_000] })
  void d.it.begin()
  await vi.waitFor(() => expect(d.from).toHaveLength(1))
  await settled()
  await d.it.stop()
  expect(d.it.state()).toEqual({ kind: 'stopped' })
})
