import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPicture } from '../viewer/joins'
import { sceneLayout, type SceneState } from '../viewer/scene-layout'
import { drawEachFrame } from './draw-each-frame'

// Scenes that log each draw as "<name> draw <Scene time>"; add logs "add <name> <video time> <duration>".
function recorder(lengths: Record<string, number>) {
  const log: string[] = []
  const scenes = Object.entries(lengths).map(([name, total]) => ({ name, total, canvas: { name, width: 10, height: 10 } as unknown as HTMLCanvasElement, renderAt: async (t: number) => void log.push(`${name} draw ${t}`) }))
  return { log, scenes, add: async (c: HTMLCanvasElement, t: number, d: number) => void log.push(`add ${(c as unknown as { name: string }).name} ${t} ${d}`) }
}
type Recorder = ReturnType<typeof recorder>
/** The film's own pictures (createPicture) of the recorder's Scenes. A canvas made for one is named by what was drawn on it last, one after the other. */
const picturesOf = (r: Recorder, layout: ReturnType<typeof sceneLayout>, over?: { canvas: HTMLCanvasElement; renderAt(t: number): unknown }) =>
  createPicture({ film: { w: 10, h: 10 }, layout: () => layout, page: (file) => r.scenes.find((s) => s.name === file)!, over: () => over, missing: () => { throw new Error('no card') } }).at
beforeEach(() => vi.stubGlobal('document', {
  createElement: () => {
    const canvas: Record<string, unknown> = { width: 1, height: 1, name: '' }
    const drawImage = (c: { name: string }, x: number) => void (canvas.name = canvas.name && x === 0 ? `${canvas.name}+${c.name}` : c.name)
    const g = new Proxy({ canvas, drawImage, clearRect: () => void (canvas.name = '') } as Record<string, unknown>, { get: (o, k) => (k in o ? o[k as string] : () => {}), set: () => true })
    return Object.assign(canvas, { getContext: () => g })
  },
}))
afterEach(() => vi.unstubAllGlobals())
const run = (r: Recorder, onProgress: (p: number) => void = () => {}, signal = new AbortController().signal) =>
  film(r, r.scenes.map(({ name: file, total }) => ({ file, total })), onProgress, signal)
// Strips of the recorder's Scenes, each drawn on the one page it has.
const film = (r: Recorder, strips: SceneState[], onProgress: (p: number) => void = () => {}, signal = new AbortController().signal) => {
  const layout = sceneLayout(strips, 30)
  return drawEachFrame({ layout, picture: picturesOf(r, layout), fps: 30, add: r.add, signal, onProgress })
}

it('draws then encodes every Frame at its exact Scene time, TOTAL x fps of them', async () => {
  const r = recorder({ a: 0.1 })
  const progress: number[] = []
  await run(r, (p) => progress.push(p))
  expect(r.log).toEqual(['a draw 0', 'add a 0 0.03333333333333333', 'a draw 0.03333333333333333', 'add a 0.03333333333333333 0.03333333333333333', 'a draw 0.06666666666666667', 'add a 0.06666666666666667 0.03333333333333333'])
  expect(progress).toEqual([1 / 3, 2 / 3, 1])
})

it('joins Scenes in order into one video: each Scene from its Scene time 0, video time running on across the cut', async () => {
  const r = recorder({ a: 0.05, b: 0.1 }) // 2 Frames, then 3
  const progress: number[] = []
  await run(r, (p) => progress.push(p))
  expect(r.log).toEqual([
    'a draw 0', 'add a 0 0.03333333333333333',
    'a draw 0.03333333333333333', 'add a 0.03333333333333333 0.03333333333333333',
    'b draw 0', 'add b 0.06666666666666667 0.03333333333333333',
    'b draw 0.03333333333333333', 'add b 0.1 0.03333333333333333',
    'b draw 0.06666666666666667', 'add b 0.13333333333333333 0.03333333333333333',
  ])
  expect(progress).toEqual([0.2, 0.4, 0.6, 0.8, 1]) // over the whole video, not per Scene
})

it('gives a fractional length the same Frame count as the viewer: 1.01 s at 30 fps is Frames 0..30', async () => {
  const r = recorder({ a: 1.01 })
  await run(r)
  expect(r.log.filter((l) => l.includes('draw')).length).toBe(31)
})

it('skips a Scene of length 0, as the viewer does', async () => {
  const r = recorder({ a: 0, b: 0.05 })
  await run(r)
  expect(r.log.filter((l) => l.startsWith('add'))).toEqual(['add b 0 0.03333333333333333', 'add b 0.03333333333333333 0.03333333333333333'])
})

it('draws the moments each Strip shows: trimmed, sped up, held, off, on the one page its Scene has', async () => {
  const r = recorder({ a: 1, b: 1 })
  const [a, b] = [{ file: 'a', total: 1 }, { file: 'b', total: 1 }]
  await film(r, [{ ...a, from: 0.5, to: 0.6 }, { ...b, off: true }, { ...b, to: 0.2, speed: 2 }, { ...a, hold: 0.3, length: 0.05 }])
  const drawn = r.log.filter((l) => l.includes('draw')).map((l) => l.split(' draw '))
  expect(drawn.map(([name]) => name).join('')).toBe('aaabbbaa')
  ;[0.5, 0.5333, 0.5667, 0, 0.0667, 0.1333, 0.3, 0.3].forEach((t, i) => expect(+drawn[i][1]).toBeCloseTo(t, 3))
})

it('at a join asks for both moments at once, as the layout has them, also when a range begins in it', async () => {
  const r = recorder({ a: 1, b: 1 })
  const layout = sceneLayout([{ file: 'a', total: 1, to: 0.2 }, { file: 'b', total: 1, join: { kind: 'fade', length: 0.1 } }], 30)
  const go = (range?: { from: number; to: number }) => drawEachFrame({ layout, picture: picturesOf(r, layout), fps: 30, range, add: r.add, signal: new AbortController().signal, onProgress: () => {} })
  await go()
  const drawn = () => r.log.filter((l) => l.includes('draw')).map((l) => l.replace(/draw (.*)/, (_, t) => (+t).toFixed(3)))
  expect(drawn().slice(4, 12)).toEqual(['a 0.133', 'a 0.167', 'b 0.000', 'a 0.200', 'b 0.000', 'a 0.233', 'b 0.033', 'b 0.067'])
  expect(r.log.filter((l) => l.startsWith('add'))).toHaveLength(36)
  r.log.length = 0
  await go({ from: 6, to: 9 })
  expect(drawn()).toEqual(['a 0.200', 'b 0.000', 'a 0.233', 'b 0.033', 'b 0.067'])
})

it('stops before the next Frame once cancelled, in any Scene', async () => {
  const r = recorder({ a: 0.1, b: 1 })
  const ctl = new AbortController()
  await expect(run(r, () => r.log.filter((l) => l.startsWith('add b')).length === 2 && ctl.abort(), ctl.signal)).rejects.toThrow()
  expect(r.log.filter((l) => l.startsWith('add'))).toHaveLength(5)
})

it('draws only the Frames of a range, as the film has them, and the video starts at 0', async () => {
  const r = recorder({ a: 0.1, b: 0.1 }) // 3 Frames each
  const progress: number[] = []
  const layout = sceneLayout([{ file: 'a', total: 0.1 }, { file: 'b', total: 0.1 }], 30)
  const range = (from: number, to: number) => drawEachFrame({ layout, picture: picturesOf(r, layout), fps: 30, add: r.add, signal: new AbortController().signal, onProgress: (p) => progress.push(p), range: { from, to } })
  await range(2, 4)
  expect(r.log).toEqual(['a draw 0.06666666666666667', 'add a 0 0.03333333333333333', 'b draw 0', 'add b 0.03333333333333333 0.03333333333333333'])
  expect(progress).toEqual([0.5, 1])
  await expect(range(6, 9)).rejects.toThrow('The range is past the end of the film')
})

it('refuses a video with no length', async () => {
  await expect(run(recorder({ a: 0, b: 0 }))).rejects.toThrow(/window.TOTAL/)
})

it('lays what is over the film on each Frame last, drawn at Project time before its Scene, across the cut', async () => {
  const r = recorder({ a: 0.05, b: 0.05 })
  const layout = sceneLayout(r.scenes.map(({ name: file, total }) => ({ file, total })), 30)
  const over = { canvas: { name: 'over', width: 10, height: 10 } as unknown as HTMLCanvasElement, renderAt: async (t: number) => void r.log.push(`over ${t}`) }
  await drawEachFrame({ layout, picture: picturesOf(r, layout, over), fps: 30, add: r.add, signal: new AbortController().signal, onProgress: () => {} })
  expect(r.log.filter((l) => !l.startsWith('add'))).toEqual(['over 0', 'a draw 0', 'over 0.03333333333333333', 'a draw 0.03333333333333333', 'over 0.06666666666666667', 'b draw 0', 'over 0.1', 'b draw 0.03333333333333333'])
  expect(r.log.filter((l) => l.startsWith('add')).map((l) => l.split(' ')[1])).toEqual(['a+over', 'a+over', 'b+over', 'b+over'])
})

it('lets a Scene rest once the one after it is behind too: a join may still show it, and a film may have a hundred', async () => {
  const r = recorder({ a: 0.1, b: 0.1, c: 0.1, d: 0.1 })
  const layout = sceneLayout(r.scenes.map(({ name: file, total }) => ({ file, total })), 30)
  await drawEachFrame({ layout, picture: picturesOf(r, layout), fps: 30, add: r.add, signal: new AbortController().signal, onProgress: () => {}, rest: (file) => void r.log.push(`rest ${file}`) })
  expect(r.log.filter((l) => l.startsWith('rest') || / draw 0$/.test(l))).toEqual(['a draw 0', 'b draw 0', 'rest a', 'c draw 0', 'rest b', 'd draw 0'])
})
