import { describe, expect, it, vi } from 'vitest'
import type { Frames } from '../timeline/range'
import type { SceneState } from '../viewer/scene-layout'
import { drawEachFrame } from './draw-each-frame'
import { runExport, type ExportStep, type Writer } from './export-run'

// The encoder needs a browser: here each Frame is one byte that says which Scene drew it, written as it is added.
vi.mock('./export-video', () => ({
  canEncodeVideo: async (w: number) => w < 4000,
  exportVideo: async (o: any) => {
    let at = 0
    const picture = async (t: number) => {
      const { file, sceneTime } = o.layout.locate(t)
      await o.page(file).renderAt(sceneTime)
      return o.page(file).canvas
    }
    await drawEachFrame({ ...o, picture, add: (canvas: any) => o.sink.write(Uint8Array.of(canvas), at++) })
  },
}))

/** main's file, in memory. folder: what is on the disk. */
function memory({ picks = 'film.mp4' as string | null, locked = false } = {}) {
  const folder: Record<string, number[]> = { 'film.mp4': [0] } // the user has one already
  let half: number[] | undefined
  let stop = () => {}
  const fails: Partial<Record<keyof Writer, string>> = {}
  const asked: unknown[][] = []
  const may = (what: keyof Writer) => { if (fails[what]) throw new Error(fails[what]) }
  const writer: Writer = {
    check: async () => may('check'),
    async begin(...a) {
      asked.push(a)
      may('begin')
      if (picks) half = []
      return picks
    },
    async write(data, position) {
      may('write')
      if (!half) throw new Error('No Export in progress')
      half[position] = data[0]
    },
    async finish() {
      may('finish')
      if (!half) throw new Error('No Export in progress')
      await new Promise<void>((done, fail) => ((stop = () => fail(new Error('Export cancelled'))), setTimeout(done)))
      const file = locked ? 'film-2.mp4' : picks!
      folder[file] = half!
      half = undefined
      return file
    },
    async abort() {
      half = undefined
      stop()
    },
  }
  return { writer, folder, fails, asked, get half() { return half } }
}

type Setup = { strips?: SceneState[]; range?: Frames; scale?: number; w?: number; tools?: (say: (why: string) => void, signal: AbortSignal) => Promise<boolean>; at?: (now: ExportStep, cancel: () => void) => void; file?: ReturnType<typeof memory>; throws?: number; shut?: string }
/** Two Scenes of 3 Frames each: 1 1 1 2 2 2. at: called at each step. throws: the Frame of b.html that does. shut: a page the editor has not open. */
async function run({ strips = [{ file: 'a.html', total: 0.1 }, { file: 'b.html', total: 0.1 }], range, scale = 1, w = 100, tools = async () => true, at = () => {}, file = memory(), throws, shut }: Setup = {}) {
  const [steps, opened]: [string[], string[]] = [[], []]
  let closed = 0
  const cancel = new AbortController()
  const page = (file: string) => ({
    canvas: (file === 'a.html' ? 1 : 2) as unknown as HTMLCanvasElement,
    total: strips.find((s) => s.file === file)?.total ?? 0,
    renderAt: (t: number) => { if (file === 'b.html' && Math.round(t * 30) === throws) throw new Error('b.html broke') },
  })
  const end = await runExport({
    film: { name: 'My: film', fps: 30, design: { w: 1080, h: 1920 }, audio: [], strips },
    range, tools, size: { w, h: 100, scale },
    writer: file.writer,
    shown: (file) => (file === shut ? null : page(file)),
    open: async (files, signal) => {
      signal.throwIfAborted()
      opened.push(...files)
      return { scenes: new Map(files.map((f) => [f, page(f)])), close: () => void closed++ }
    },
    signal: cancel.signal,
    step: (now) => {
      steps.push(now.is === 'draws' ? `draws ${Math.round(now.done * 100)}` : now.is)
      at(now, () => cancel.abort())
    },
  })
  return { end, steps, opened, closed, file }
}
const KEPT = { 'film.mp4': [0] }

it('checks, asks, draws every Frame, finishes: the film is where the user picked', async () => {
  const { end, steps, opened, file } = await run()
  expect(end).toEqual({ is: 'done', file: 'film.mp4', picked: 'film.mp4' })
  expect(steps).toEqual(['checks', 'asks', 'draws 0', 'draws 17', 'draws 33', 'draws 50', 'draws 67', 'draws 83', 'draws 100', 'finishes'])
  expect(file.folder).toEqual({ 'film.mp4': [1, 1, 1, 2, 2, 2] })
  expect(file.asked).toEqual([['My- film.mp4', [], undefined]])
  expect(opened).toEqual([]) // the editor's own pages drew it
})

it('at another size opens each Scene that is in the film once, and closes them', async () => {
  const { end, steps, opened, closed } = await run({ scale: 2, strips: [{ file: 'a.html', total: 0.1 }, { file: 'a.html', total: 0.1 }, { file: 'b.html', error: 'broken', off: true }] })
  expect(end.is).toBe('done')
  expect(steps.slice(0, 3)).toEqual(['checks', 'opens', 'asks'])
  expect([opened, closed]).toEqual([['a.html'], 1])
})

it('a range has its own name, its seconds and only its Frames', async () => {
  const { file } = await run({ range: { from: 2, to: 9 } })
  expect(file.folder['film.mp4']).toEqual([1, 2, 2, 2])
  expect(file.asked).toEqual([['My- film range.mp4', [], { start: 2 / 30, end: 0.2 }]])
})

it('says which file it is when the one picked was locked', async () => {
  expect((await run({ file: memory({ locked: true }) })).end).toEqual({ is: 'done', file: 'film-2.mp4', picked: 'film.mp4' })
})

it('waits for the video tools and goes on', async () => {
  const { end, steps } = await run({ tools: async (say) => (say('Waiting'), say(''), true) })
  expect(end.is).toBe('done')
  expect(steps.slice(0, 4)).toEqual(['checks', 'waits', 'checks', 'asks'])
})

describe('ends before a file is asked for', () => {
  it.each<[string, Setup, object, string[]]>([
    ['a Scene that is not open', { shut: 'b.html' }, { is: 'refused', why: 'Scene b.html is not open. Fix its Scene error, save, then Export' }, []],
    ['no video tools', { tools: async () => false }, { is: 'refused', why: 'The video tools are missing or too old. Get the newest ones, then restart KapeCut' }, ['checks']],
    ['a size this computer cannot make', { w: 4000 }, { is: 'refused', why: 'This computer cannot make a video of 4000x100 at 30 fps. Pick a smaller size beside Export' }, ['checks']],
    ['every Scene off', { strips: [{ file: 'a.html', total: 1, off: true }] }, { is: 'failed', why: 'Every Scene is turned off, so there is nothing to export' }, ['checks']],
    ['no length', { strips: [{ file: 'a.html', total: 0 }] }, { is: 'failed', why: 'The video has no length. Set window.TOTAL in a Scene, save, then Export' }, ['checks']],
    ['a range past the end', { range: { from: 6, to: 9 } }, { is: 'failed', why: 'The range is past the end of the film' }, ['checks']],
  ])('%s', async (_what, setup, end, steps) => {
    const ran = await run(setup)
    expect([ran.end, ran.steps, ran.file.asked]).toEqual([end, steps, []])
  })
})

it('the user closes the save dialog: nothing happened', async () => {
  const { end, steps, file } = await run({ file: memory({ picks: null }) })
  expect([end, steps.at(-1), file.folder]).toEqual([{ is: 'unpicked' }, 'asks', KEPT])
})

// Whatever stops it, wherever it is: no half file, the user's old one as it was, and no page left open.
const wayOut = async (setup: Setup, end: object) => {
  const ran = await run({ scale: 2, ...setup })
  expect(ran.end).toEqual(end)
  expect([ran.file.half, ran.file.folder]).toEqual([undefined, KEPT])
  expect(ran.closed).toBe(ran.opened.length ? 1 : 0)
}
describe('cancelled', () => {
  it.each(['opens', 'draws', 'finishes'])('while it %s', (is) => wayOut({ at: (now, cancel) => now.is === is && cancel() }, { is: 'cancelled' }))
  it('while it waits for the video tools', () => wayOut({
    tools: (say, signal) => new Promise((_, fail) => (signal.addEventListener('abort', () => fail(signal.reason)), say('Waiting'))),
    at: (now, cancel) => now.is === 'waits' && cancel(),
  }, { is: 'cancelled' }))
  it('at the last Frame', () => wayOut({ at: (now, cancel) => now.is === 'draws' && now.done === 1 && cancel() }, { is: 'cancelled' }))
  it('as the film is being finished', () => wayOut({ at: (now, cancel) => now.is === 'finishes' && setTimeout(cancel) }, { is: 'cancelled' }))
})
describe('fails', () => {
  it.each(['check', 'begin', 'write', 'finish'] as const)('when the file does at %s', (what) => {
    const file = memory()
    file.fails[what] = "Error invoking remote method 'export:x': Error: the disk is full"
    return wayOut({ file }, { is: 'failed', why: 'the disk is full' })
  })
  it('when a page throws while it is drawn', () => wayOut({ throws: 1 }, { is: 'failed', why: 'b.html broke' }))
})
