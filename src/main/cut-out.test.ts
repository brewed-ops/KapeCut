import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, expect, test, vi } from 'vitest'
import type { CutState } from '../renderer/cut-out/cut-out'
import type { CutJob, PieceSeen } from '../renderer/cut-out/job'
import { cutOuts, type CutPage } from './cut-out'
import { keepCutOut, readCutOuts, removeFootage } from './footage'
import type { Fetched } from './fetched'

let dir: string
let told: CutState[]
let jobs: CutJob[]
const ask = { file: 'footage/talk.mp4', page: 'talk.html', name: 'talk.mp4', from: 3, to: 14, fps: 30 }
const look = { still: new Uint8Array([1]), takes: 60, rough: false }
const good: PieceSeen = { seconds: 5, frames: 150, nobody: 0, near: 1000, jumps: 10 }
const ready = { ready: async () => {}, state: () => ({ kind: 'ready' }), stop: async () => {} } as unknown as Fetched

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kapecut-cut-'))
  mkdirSync(join(dir, 'footage'))
  mkdirSync(join(dir, '.kapecut'))
  writeFileSync(join(dir, 'footage/talk.mp4'), 'a clip')
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: 'footage/talk.mp4', voice: null, name: 'talk.mp4', seconds: 20, width: 1080, height: 1920 }] }))
  ;[told, jobs] = [[], []]
})

/** A page that does it all: 13 s from second 2 are three pieces. breaks: after how many pieces it is gone, the first time. */
const page = (o: { fps?: number; breaks?: number; seen?: PieceSeen; nobody?: boolean } = {}): CutPage => async (job, hear, go, stop) => {
  jobs.push(job)
  if (o.nobody) return hear({ kind: 'nobody' })
  if (job.look) await hear({ kind: 'looked', look })
  await Promise.race([go, new Promise((_, no) => stop.addEventListener('abort', () => no(new Error('stopped'))))])
  for (let n = job.pieces; n < 3; n++) {
    if (n === o.breaks && jobs.length === 1) throw new Error('gone')
    await hear({ kind: 'piece', n, data: new Uint8Array([n]), seen: o.seen ?? good })
  }
  await hear({ kind: 'write', data: new Uint8Array([7, 8]), position: 0 })
  await hear({ kind: 'done', from: 2, to: 15, ...(o.fps && { fps: o.fps }) })
}
const open = (page: CutPage, more: Partial<Parameters<typeof cutOuts>[0]> = {}) =>
  cutOuts({ project: () => dir, busy: () => false, tools: ready, size: 65, page, list: readCutOuts, keep: keepCutOut, tell: (s) => void told.push(s), room: async () => 1e12, ...more })
const until = (kind: CutState['kind']) => vi.waitFor(() => expect(told.at(-1)?.kind).toBe(kind))
const pieces = () => (existsSync(join(dir, '.kapecut/cut-out')) ? readdirSync(join(dir, '.kapecut/cut-out')).sort() : [])

test('a still comes first; after Go on the cut-out is beside the clip and on the list, and nothing half is left', async () => {
  const it = open(page())
  await it.start(ask)
  await until('asks')
  expect([jobs[0].from, jobs[0].to, jobs[0].look, pieces()]).toEqual([2, 15, true, []]) // a second more at both ends
  it.go()
  await until('done')
  const cut = { file: 'footage/talk.cut-out.webm', of: 'footage/talk.mp4', from: 2, to: 15 }
  expect(told.at(-1)).toMatchObject({ cut, seen: { seconds: 15, rough: 0, nobody: 0 } })
  expect(await readCutOuts(dir)).toEqual([cut])
  expect([...readFileSync(join(dir, cut.file))]).toEqual([7, 8])
  expect(readFileSync(join(dir, 'footage/talk.mp4'), 'utf8')).toBe('a clip')
  expect(pieces()).toEqual([])
  // The same seconds again: it is there.
  await it.start({ ...ask, from: 4 })
  expect(told.at(-1)).toMatchObject({ kind: 'done', cut })
  expect(jobs).toHaveLength(1)
})

test('one made for a clip at twice the speed is made again for the clip at its own, and that one is used from then on', async () => {
  const make = async (fps: number, has?: number) => {
    const it = open(page({ fps: has }))
    await it.start({ ...ask, fps })
    if (told.at(-1)!.kind === 'done') return
    await until('asks')
    it.go()
    await until('done')
  }
  await make(15, 15)
  expect(await readCutOuts(dir)).toMatchObject([{ fps: 15 }])
  await make(15, 15)
  expect(jobs).toHaveLength(1)
  await make(30)
  expect(jobs).toHaveLength(2)
  expect(told.at(-1)).toMatchObject({ cut: { file: 'footage/talk.cut-out-2.webm' } })
  await make(30)
  await make(60) // it has every picture there is
  expect(jobs).toHaveLength(2)
})

test('one that breaks down goes on where it was, by itself', async () => {
  const it = open(page({ breaks: 2 }))
  await it.start(ask)
  await until('asks')
  it.go()
  await until('done')
  expect(jobs.map((j) => [j.look, j.pieces, j.processor])).toEqual([[true, 0, false], [false, 2, false]])
})

test('it gives up after three tries, the last without the graphics card, and what is done stays for the next time', async () => {
  const it = open(async (job, hear, go) => {
    jobs.push(job)
    if (job.look) await hear({ kind: 'looked', look })
    await go
    if (!job.pieces) await hear({ kind: 'piece', n: 0, data: new Uint8Array(1), seen: good })
    throw new Error('gone')
  })
  await it.start(ask)
  await until('asks')
  it.go()
  await until('failed')
  expect(jobs.map((j) => [j.pieces, j.processor])).toEqual([[0, false], [1, false], [1, true]])
  await it.start(ask)
  await until('asks')
  expect(jobs.at(-1)).toMatchObject({ look: true, pieces: 1 })
})

test('KapeCut closed in the middle: the Project offers to go on when it opens again, unless the clip is another one by now', async () => {
  let hold = true
  const slow: CutPage = async (job, hear, go, stop) => {
    if (!hold) return page()(job, hear, go, stop)
    await hear({ kind: 'looked', look })
    await go
    await hear({ kind: 'piece', n: 0, data: new Uint8Array(1), seen: good })
    await new Promise((_, no) => stop.addEventListener('abort', () => no(new Error('stopped'))))
  }
  const first = open(slow)
  await first.start(ask)
  await until('asks')
  first.go()
  await vi.waitFor(() => expect(pieces()).toEqual(['0.webm', 'job.json']))
  await first.leave()
  expect(told.at(-1)).toEqual({ kind: 'none' })
  hold = false
  const again = open(slow)
  await again.opened(dir)
  expect(told.at(-1)).toMatchObject({ kind: 'left', ask: { page: 'talk.html' } })
  again.go()
  await until('done')
  expect(jobs[0]).toMatchObject({ look: false, pieces: 1 })

  const file = join(dir, '.kapecut/cut-out')
  mkdirSync(file, { recursive: true })
  writeFileSync(join(file, 'job.json'), JSON.stringify({ ask, size: 1, when: 1, pieces: [] }))
  told = []
  await open(slow).opened(dir)
  expect(told).toEqual([])
})

test('Stop keeps nothing', async () => {
  const it = open(async (_job, hear, go, stop) => {
    await hear({ kind: 'looked', look })
    await go
    await hear({ kind: 'piece', n: 0, data: new Uint8Array(1), seen: good })
    await new Promise((_, no) => stop.addEventListener('abort', () => no(new Error('stopped'))))
  })
  await it.start(ask)
  await until('asks')
  it.go()
  await vi.waitFor(() => expect(pieces()).toHaveLength(2))
  await expect(it.start(ask)).rejects.toThrow('One at a time')
  await it.stop()
  expect([pieces(), it.busy(), told.at(-1), await readCutOuts(dir)]).toEqual([[], false, { kind: 'none' }, []])
})

test('nobody in it: it is said and no cut-out is made, also when that shows only at the end', async () => {
  await open(page({ nobody: true })).start(ask)
  await until('nobody')
  const it = open(page({ seen: { ...good, nobody: 140 } }))
  await it.start(ask)
  await until('asks')
  it.go()
  await until('nobody')
  expect([await readCutOuts(dir), pieces(), readdirSync(join(dir, 'footage'))]).toEqual([[], [], ['talk.mp4']])
})

test('a rough edge is counted in seconds', async () => {
  const it = open(page({ seen: { ...good, jumps: 400, nobody: 30 } }))
  await it.start(ask)
  await until('asks')
  it.go()
  await until('done')
  expect(told.at(-1)).toMatchObject({ seen: { seconds: 15, rough: 15, nobody: 3 } })
})

test('a full disk is said before it begins', async () => {
  const it = open(page(), { room: async () => 1e6 })
  await it.start(ask)
  await until('asks')
  it.go()
  await until('failed')
  expect(told.at(-1)).toMatchObject({ why: expect.stringContaining('the disk is full') })
})

test('a clip that is taken out takes its cut-outs along, and another change of the list keeps them', async () => {
  const cut = { file: 'footage/talk.cut-out.webm', of: 'footage/talk.mp4', from: 0, to: 2 }
  writeFileSync(join(dir, 'made.webm'), 'x')
  await keepCutOut(dir, join(dir, 'made.webm'), { of: cut.of, from: 0, to: 2 })
  expect(await readCutOuts(dir)).toEqual([cut])
  const gone: string[] = []
  await removeFootage(dir, 'footage/talk.mp4', async (p) => void gone.push(p))
  expect(gone).toEqual([join(dir, 'footage/talk.mp4'), join(dir, cut.file)])
  expect(await readCutOuts(dir)).toEqual([])
})
