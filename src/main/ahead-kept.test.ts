import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, truncateSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { aheadKept, madeBy } from './ahead-kept'
import { aheadSeen } from './ahead-seen'

const made: string[] = []
afterEach(() => made.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))
const DAY = 86_400_000

/** A Project with a Scene that loads a few files, KapeCut's folder of pictures, and the window that draws, which asks for files through `ask`. */
function film(more: { most?: number; free?: number } = {}) {
  const top = mkdtempSync(join(tmpdir(), 'kapecut-kept-'))
  made.push(top)
  const [dir, root] = [join(top, 'Film'), join(top, 'drawn')]
  mkdirSync(dir)
  const put = (file: string, text: string) => (mkdirSync(join(dir, file, '..'), { recursive: true }), writeFileSync(join(dir, file), text))
  put('a.html', 'scene a')
  put('shared.js', 'shared')
  put('clip.mp4', '0123456789')
  writeFileSync(join(top, 'kc-parts.js'), 'of this KapeCut')
  const fileOf = (file: string) => (file === 'kc-parts.js' ? join(top, file) : join(dir, file)) // as index.ts serves them
  let now = Date.now()
  const open = () => aheadKept({ root, free: 0, now: () => now, ...more })
  const serve = async (req: Request) => {
    const path = fileOf(decodeURIComponent(new URL(req.url).pathname.slice('/project/'.length)))
    try {
      const all = readFileSync(path)
      return req.headers.has('range') ? new Response(all.subarray(0, 2), { status: 206 }) : new Response(all)
    } catch {
      return new Response('', { status: 404 })
    }
  }
  /** Draws a.html: its page asks for `files`, `rooted` for those by an address from the root, and gives a picture for each of `ats`. */
  const draw = async ({ files = ['shared.js'], rooted = [] as string[], ats = ['0.00000'], given = 'own', set = 'one', file = 'a.html', during = (): unknown => undefined } = {}) => {
    const kept = open()
    await kept.find(dir, file, set, given, fileOf) // as the editor does before it has anything drawn
    const seen = aheadSeen(serve, fileOf)
    for (const f of [file, ...files, ...rooted.map((f) => `/${f}`)])
      await seen.serve(new Request(`kapecut://app${f[0] === '/' ? '' : '/page-1'}/project/${f.replace(/^\//, '')}?v=1`, f.endsWith('.mp4') ? { headers: { range: 'bytes=0-1' } } : {}))
    await during()
    const record = kept.record(dir, file, set, given)
    const needs = seen.needs(1)
    needs.catch(() => {})
    for (const at of ats) record.add(needs, { at, bytes: new TextEncoder().encode(`picture ${at}`) as Uint8Array<ArrayBuffer> })
    await record.done()
  }
  const find = async ({ given = 'own', set = 'one', file = 'a.html' } = {}) => (await open().find(dir, file, set, given, fileOf))?.pictures.map((p) => `${p.at} ${new TextDecoder().decode(p.bytes)}`)
  const records = () => { try { return readdirSync(root).flatMap((f) => readdirSync(join(root, f)).map((n) => join(root, f, n))) } catch { return [] } }
  return { top, dir, root, put, open, draw, find, records, later: (ms: number) => (now += ms), serve, fileOf }
}
const ONE = ['0.00000 picture 0.00000']

describe('pictures from before', () => {
  it('are there when the film is opened again and nothing changed', async () => {
    const f = film()
    expect(await f.find()).toBeUndefined()
    await f.draw({ ats: ['0.00000', '0.03333'] })
    expect(await f.find()).toEqual(['0.00000 picture 0.00000', '0.03333 picture 0.03333'])
    expect(f.records().every((r) => !r.startsWith(f.dir))).toBe(true)
  })

  it.each([
    ['the Scene', 'a.html', {}],
    ['a script it shares', 'shared.js', {}],
    ['a picture in a folder', 'pictures/cup.png', { files: ['pictures/cup.png'] }],
    ['a font', 'style/face.woff2', { files: ['style/face.woff2'] }],
    ['a clip it reads a part of', 'clip.mp4', { files: ['clip.mp4'] }],
    ['a file by an address from the root', 'top.js', { rooted: ['top.js'] }],
  ])('are not used once %s holds something else, whatever its date and size say', async (_what, file, drawn) => {
    const f = film()
    if (!['a.html', 'shared.js', 'clip.mp4'].includes(file)) f.put(file, 'before')
    await f.draw(drawn)
    expect(await f.find()).toEqual(ONE)
    const { atime, mtime, size } = statSync(join(f.dir, file))
    const was = readFileSync(join(f.dir, file), 'utf8')
    f.put(file, 'x'.repeat(size))
    utimesSync(join(f.dir, file), atime, mtime)
    expect(await f.find()).toBeUndefined()
    f.put(file, was) // and are good again once it is as it was
    expect(await f.find()).toEqual(ONE)
  })

  it('are not used once a file that was missing is there, or one that was there is gone', async () => {
    const f = film()
    await f.draw({ files: ['shared.js', 'logo.png'] })
    expect(await f.find()).toEqual(ONE)
    f.put('logo.png', 'logo')
    expect(await f.find()).toBeUndefined()
    rmSync(join(f.dir, 'logo.png'))
    expect(await f.find()).toEqual(ONE)
    rmSync(join(f.dir, 'shared.js'))
    expect(await f.find()).toBeUndefined()
  })

  it('are not used once a KapeCut update brings another kc-parts.js, or any other page of its own', async () => {
    const f = film()
    await f.draw({ files: ['kc-parts.js'] })
    expect(await f.find()).toEqual(ONE)
    writeFileSync(join(f.top, 'kc-parts.js'), 'of the next KapeCut')
    expect(await f.find()).toBeUndefined()
    const app = join(f.top, 'app')
    mkdirSync(join(app, 'assets'), { recursive: true })
    const all: string[] = []
    const now = async (more = 'electron 1') => void all.push(await madeBy([app], more))
    await now()
    writeFileSync(join(app, 'kc-video.js'), 'one')
    await now()
    writeFileSync(join(app, 'kc-video.js'), 'two')
    await now()
    renameSync(join(app, 'kc-video.js'), join(app, 'assets/kc-video.js'))
    await now()
    await now('electron 2')
    expect(new Set(all).size).toBe(5)
    await now('electron 2')
    expect(all[5]).toBe(all[4])
  })

  it('are not used for other hand edits or captions, another version of KapeCut, or another Scene', async () => {
    const f = film()
    f.put('b.html', 'scene a')
    await f.draw()
    expect([await f.find({ given: 'moved' }), await f.find({ set: 'two' }), await f.find({ file: 'b.html' })]).toEqual([undefined, undefined, undefined])
  })

  it('are not kept when a file was saved while the Scene was drawn', async () => {
    const f = film()
    // As late as nobody saves a file twice: Windows' clock goes in steps of some 16 ms, and both have one size
    await f.draw({ files: ['clip.mp4'], during: async () => (await new Promise((r) => setTimeout(r, 50)), f.put('clip.mp4', '9876543210')) })
    expect(f.records()).toEqual([])
    await f.draw({ during: () => f.put('shared.js', 'newer') }) // it was given the older one, which is what they are kept under
    expect(await f.find()).toBeUndefined()
    f.put('shared.js', 'shared')
    expect(await f.find()).toEqual(ONE)
  })
})

describe('what a page of the window was given', () => {
  it('is what that page asked for, also while another one drew, and what nobody can tell whose it is', async () => {
    const f = film()
    f.put('b.html', 'scene b')
    const seen = aheadSeen(f.serve, f.fileOf)
    const get = (url: string) => seen.serve(new Request(`kapecut://app/${url}`)).then((r) => r.text())
    const files = async (page: number) => [...(await seen.needs(page)).keys()].sort()
    expect(await get('page-1/project/a.html?v=1')).toBe('scene a')
    await get('page-2/project/b.html')
    await get('page-1/project/shared.js') // late
    await get('page-2/kc-video.js')
    expect([await files(1), await files(2)]).toEqual([['a.html', 'shared.js'], ['b.html']])
    await get('project/clip.mp4')
    await get('page-3/project/a.html')
    expect([await files(1), await files(2), await files(3)]).toEqual([['a.html', 'clip.mp4', 'shared.js'], ['b.html', 'clip.mp4'], ['a.html']])
    await expect(seen.needs(4)).rejects.toThrow()
  })

  it('cannot be told when a file held two things for it; a page that opens later is told what it got', async () => {
    const f = film()
    const seen = aheadSeen(f.serve, f.fileOf)
    const get = (url: string) => seen.serve(new Request(`kapecut://app/${url}`))
    await get('page-1/project/a.html')
    await get('page-1/project/shared.js')
    f.put('shared.js', 'newer')
    await get('page-1/project/shared.js')
    await expect(seen.needs(1)).rejects.toThrow('shared.js')
    await get('page-2/project/a.html')
    await get('page-2/project/shared.js')
    expect((await seen.needs(2)).size).toBe(2)
  })
})

describe('a record that is not whole', () => {
  it('gives what is whole of it, and goes on from there', async () => {
    const f = film()
    await f.draw({ ats: ['0.00000', '0.03333', '0.06667'] })
    const [record] = f.records()
    truncateSync(record, statSync(record).size - 5) // KapeCut was ended as it wrote
    expect(await f.find()).toHaveLength(2)
    await f.draw({ ats: ['0.06667'] })
    expect(f.records()).toEqual([record])
    expect(await f.find()).toEqual(['0.00000 picture 0.00000', '0.03333 picture 0.03333', '0.06667 picture 0.06667'])
  })

  it('is passed over when the disk lost some of it, or it is something else', async () => {
    const f = film()
    await f.draw({ ats: ['0.00000', '0.03333'] })
    const [record] = f.records()
    const bytes = readFileSync(record)
    bytes[bytes.lastIndexOf('picture')] ^= 1
    writeFileSync(record, bytes)
    expect(await f.find()).toEqual(ONE)
    writeFileSync(record, 'nonsense')
    expect(await f.find()).toBeUndefined()
    expect(f.records()).toEqual([])
    await f.draw()
    expect(await f.find()).toEqual(ONE)
  })

  it('is never written where the disk is nearly full, or the folder cannot be made', async () => {
    const f = film({ free: Infinity })
    await f.draw()
    expect(f.records()).toEqual([])
    const g = film()
    writeFileSync(g.root, 'a file')
    await g.draw()
    expect(await g.find()).toBeUndefined()
    await g.open().clean()
  })
})

describe('what it takes on disk', () => {
  it('goes when it was not used for 30 days, as that of a film that is gone', async () => {
    const f = film()
    await f.draw()
    f.later(20 * DAY)
    await f.open().clean()
    expect(await f.find()).toEqual(ONE) // used
    f.later(20 * DAY)
    await f.open().clean()
    expect(f.records()).toHaveLength(1)
    renameSync(f.dir, join(f.top, 'Gone'))
    f.later(31 * DAY)
    await f.open().clean()
    expect(readdirSync(f.root)).toEqual([])
  })

  it('is the last three of each Scene, and no more than the limit: the last used stay', async () => {
    const f = film()
    for (const given of ['1', '2', '3', '4']) {
      await f.draw({ given })
      for (const r of f.records()) if (Date.now() - statSync(r).mtimeMs < 5_000) utimesSync(r, new Date(), new Date(Date.now() - 100_000 + 10_000 * Number(given)))
    }
    await f.open().clean()
    expect(f.records()).toHaveLength(3)
    expect(await f.find({ given: '1' })).toBeUndefined()
    const size = statSync(f.records()[0]).size
    await film({ most: 0 }).open().clean()
    await aheadKept({ root: f.root, most: 2 * size + 1 }).clean()
    expect(f.records()).toHaveLength(2)
  })

  it('leaves a file alone that is not its own', async () => {
    const f = film()
    await f.draw()
    writeFileSync(join(f.records()[0], '..', 'note.txt'), 'mine')
    f.later(99 * DAY)
    await f.open().clean()
    expect(f.records().map((r) => r.slice(-8))).toEqual(['note.txt'])
  })
})
