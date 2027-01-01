import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { FetchState } from './fetched'
import { gettingReady, readSample, type Ready } from './getting-ready'

let dir: string
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kapecut-ready-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** own: an ffmpeg of the user's. ours: KapeCut's can be had. reads: which of the two read the sample. */
function computer({ own = false, ours = true, reads = ['ours', 'own'], known = false, system = 'macOS 27.3, arm64' } = {}) {
  let tools: FetchState = own ? { kind: 'ready' } : { kind: 'missing' }
  let using = own ? 'own' : 'none'
  const said: Ready[] = []
  const set = (next: FetchState) => ((tools = next), ready.heard())
  const get = async () => {
    set({ kind: 'getting', done: 0.5 })
    if (ours) using = 'ours'
    set(ours ? { kind: 'ready' } : { kind: 'problem', why: 'offline' })
  }
  const on = {
    test: vi.fn(async () => {
      if (!reads.includes(using)) throw new Error('Function not implemented')
    }),
    instead: vi.fn(async () => {
      if (using === 'ours') return false
      await get()
      if (!ours) set({ kind: 'ready' })
      return ours
    }),
  }
  const ready = gettingReady({ dir, known: () => known, computer: system, tools: { state: () => tools, begin: async () => void (tools.kind !== 'ready' && (await get())), instead: on.instead }, version: async () => (using === 'none' ? null : using), test: on.test, tell: (r) => said.push(r) })
  const over = () => vi.waitFor(() => expect(['fine', 'failed']).toContain(ready.state().video.kind))
  return { ready, on, said, over, begin: () => (tools.kind === 'ready' ? ready.heard() : void get()), using: () => using, comes: () => (ours = true) }
}
const kept = () => JSON.parse(readFileSync(join(dir, 'ready.json'), 'utf8')).passed

test('it is ready once the tools came and read a video, and the next start asks nothing again', async () => {
  const first = computer()
  expect(first.ready.state()).toMatchObject({ first: true, done: false })
  first.begin()
  expect(first.ready.state().done).toBe(false)
  await first.over()
  expect(first.ready.state()).toMatchObject({ done: true, video: { kind: 'fine' } })
  await vi.waitFor(() => expect(kept()).toBe('macOS 27.3, arm64, ours'))

  // The same tools on the same system: no test. Another system: tried again.
  const next = computer({ own: true })
  writeFileSync(join(dir, 'ready.json'), JSON.stringify({ version: 1, passed: 'macOS 27.3, arm64, own' }))
  const same = computer({ own: true })
  same.begin()
  await same.over()
  expect(same.ready.state()).toMatchObject({ first: false, done: true })
  expect([same.on.test.mock.calls.length, same.on.instead.mock.calls.length]).toEqual([0, 0])
  const newer = computer({ own: true, system: 'macOS 27.4, arm64' })
  newer.begin()
  await newer.over()
  expect(newer.on.test).toHaveBeenCalledTimes(1)
  expect(next.ready.state().first).toBe(false)
})

test("KapeCut's own tools are used also where the user has some; without internet the user's are, if they work", async () => {
  const both = computer({ own: true, reads: ['ours'] })
  both.begin()
  await both.over()
  expect([both.using(), both.ready.state().done]).toEqual(['ours', true])

  rmSync(join(dir, 'ready.json'), { force: true })
  const offline = computer({ own: true, ours: false })
  offline.begin()
  await offline.over()
  expect([offline.using(), offline.ready.state().done]).toEqual(['own', true])
})

test('tools that came and cannot read a video are no pass: it says why, and again tries all of it', async () => {
  const c = computer({ own: true, ours: false, reads: ['ours'] })
  c.begin()
  await c.over()
  expect(c.ready.state()).toMatchObject({ done: false, video: { kind: 'failed', why: 'Function not implemented' } })
  expect(await c.ready.details('0.2.4')).toBe('KapeCut 0.2.4\nComputer: macOS 27.3, arm64\nVideo tools: ready, own\nVideo test: failed, Function not implemented')
  c.ready.pass()
  expect(c.ready.state()).toMatchObject({ done: false, passed: true })
  expect(() => kept()).toThrow() // only until KapeCut closes
  c.comes()
  await c.ready.again()
  expect(c.ready.state().done).toBe(true)
})

test('tools that come later are tried then, and who had films before is not new', async () => {
  const c = computer({ ours: false, known: true })
  c.begin()
  expect(c.ready.state()).toMatchObject({ first: false, done: false, tools: { kind: 'problem', why: 'offline' }, video: { kind: 'waiting' } })
  c.comes()
  c.begin()
  await c.over()
  expect(c.ready.state().done).toBe(true)
})

test("the sample goes through all of a study and an Export with this computer's ffmpeg, and a file that is none says ffmpeg's reason", async () => {
  await readSample('resources/check/sample.mp4')
  const broken = join(dir, 'broken.mp4')
  writeFileSync(broken, readFileSync('resources/check/sample.mp4').subarray(0, 300))
  const why = await readSample(broken).then(() => '', (e) => e.message)
  expect(why).toMatch(/.{5,}/)
  expect(why).not.toMatch(/send us this reason|kapecut-ready/)
}, 60_000)
