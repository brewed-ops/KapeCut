import { describe, expect, it } from 'vitest'
import { joinSteps } from './joins'
import { parseProject } from './project'
import { sceneLayout, type SceneState } from './scene-layout'
import type { Join } from './strips'

const fade = (length: number): Join => ({ kind: 'fade', length })
const a = { file: 'a.html', total: 3 }
const b = { file: 'b.html', total: 3 }
/** Whole-video Frame f as [out's Scene time, in's Scene time, how far], undefined on a Frame of one Scene. */
const mixes = (scenes: SceneState[], fps = 30) => {
  const layout = sceneLayout(scenes, fps)
  return Array.from({ length: layout.frames }, (_, f) => {
    const mix = layout.mixAt(f / fps)
    return mix && [mix.out.sceneTime, mix.in.sceneTime, mix.p]
  })
}
const at = (list: ReturnType<typeof mixes>) => list.flatMap((m, f) => (m ? [f] : []))
const near = (n: number) => expect.closeTo(n, 9)

describe('where a join is', () => {
  it('lies around its cut, half on each side, and the film keeps its length', () => {
    const film = [{ ...a, to: 1 }, { ...b, from: 1, join: fade(0.2) }]
    const list = mixes(film)
    expect(list).toHaveLength(30 + 60)
    expect(at(list)).toEqual([27, 28, 29, 30, 31, 32])
    expect(sceneLayout(film, 30).cuts()).toEqual([{ scene: 1, before: 0, cut: 1, start: near(0.9), end: near(1.1), most: 30, join: fade(0.2), still: [] }])
  })

  it('has one Frame more after the cut than before it when their number is odd', () => {
    expect(at(mixes([{ ...a, to: 1 }, { ...b, join: fade(0.1) }]))).toEqual([29, 30, 31])
  })

  it('shows what was trimmed off on each side, at the speed of its Strip', () => {
    const list = mixes([{ ...a, to: 1, speed: 2 }, { ...b, from: 1, join: fade(4 / 30) }]) // a: 15 Frames
    expect(at(list)).toEqual([13, 14, 15, 16])
    expect(list.slice(13, 17).map((m) => m![0])).toEqual([26, 28, 30, 32].map((f) => near(f / 30)))
    expect(list.slice(13, 17).map((m) => m![1])).toEqual([28, 29, 30, 31].map((f) => near(f / 30)))
  })

  it('holds the first and the last Frame of a Scene that has no more', () => {
    const list = mixes([{ file: 'a.html', total: 1 }, { ...b, join: fade(4 / 30) }])
    expect(list.slice(28, 32).map((m) => m!.slice(0, 2))).toEqual([[near(28 / 30), 0], [near(29 / 30), 0], [near(29 / 30), 0], [near(29 / 30), near(1 / 30)]])
  })

  it('a hold stays on its moment', () => {
    const list = mixes([{ ...a, hold: 2, length: 1 }, { ...b, from: 1, join: fade(4 / 30) }])
    expect(list.slice(28, 32).map((m) => m![0])).toEqual([2, 2, 2, 2])
  })

  it('goes from the one to the other in even steps, neither of them alone on any Frame', () => {
    const steps = mixes([{ ...a, to: 1 }, { ...b, join: fade(4 / 30) }]).flatMap((m) => (m ? [m[2]] : []))
    expect(steps).toEqual([1, 2, 3, 4].map((n) => near(n / 5)))
  })

  it('is on the same Frames and moments wherever it is asked, also between two Frames', () => {
    const layout = sceneLayout([{ ...a, to: 1 }, { ...b, from: 1, join: fade(0.2) }], 30)
    expect(layout.mixAt(28 / 30 + 1e-9)).toEqual(layout.mixAt(28 / 30))
    const [on, between] = [layout.mixAt(28 / 30)!, layout.mixAt(28.5 / 30)!]
    expect(between.out.sceneTime - on.out.sceneTime).toBeCloseTo(0.5 / 30, 9)
    expect(between.p).toBeGreaterThan(on.p)
  })

  it('two Strips of one Scene beside each other have two moments of it', () => {
    const mix = sceneLayout([{ ...a, to: 1 }, { ...a, from: 2, join: fade(0.2) }], 30).mixAt(1)!
    expect([mix.out, mix.in]).toEqual([{ scene: 0, file: 'a.html', sceneTime: near(1) }, { scene: 1, file: 'a.html', sceneTime: 2 }])
  })

  it('takes at most half of each Strip, so two never meet, and none where there is no room', () => {
    const film = [{ ...a, to: 1 }, { ...b, to: 0.2, join: fade(1) }, { ...a, to: 1, join: fade(1) }]
    expect(at(mixes(film))).toEqual([27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38])
    expect(sceneLayout(film, 30).cuts().map((j) => j.most)).toEqual([6, 6])
    expect(at(mixes([a, { ...b, to: 1 / 30, join: fade(1) }]))).toEqual([]) // one Frame has no half
  })

  it('goes past a Strip that is off, and there is none at the start of the film or into one that is off', () => {
    expect(at(mixes([{ ...a, to: 1 }, { ...b, off: true }, { ...b, join: fade(2 / 30) }]))).toEqual([29, 30])
    expect(at(mixes([{ ...a, join: fade(1) }, { ...b, off: true, join: fade(1) }]))).toEqual([])
  })

  it('there is none beside a Scene that did not open, and the Timeline still has its place', () => {
    const layout = sceneLayout([{ ...a, to: 1 }, { file: 'b.html', error: 'boom', join: fade(0.2) }], 30)
    expect(layout.mixAt(1)).toBeUndefined()
    expect(layout.cuts()).toMatchObject([{ start: near(0.9), end: near(1.1) }])
  })
})

describe('how two pictures mix', () => {
  const steps = (join: Join, p: number) => joinSteps(join, p)

  it('a cross fade lays the new one over the old', () => {
    expect(steps(fade(1), 0.25)).toEqual([{ side: 'out' }, { side: 'in', alpha: 0.25 }])
  })

  it('a dip shows one Scene at a time under its colour, all of it halfway', () => {
    const dip: Join = { kind: 'dip', length: 1, color: '#ff8800' }
    expect(steps(dip, 0.25)).toEqual([{ side: 'out', cover: { color: '#ff8800', alpha: 0.5 } }])
    expect(steps(dip, 0.75)).toEqual([{ side: 'in', cover: { color: '#ff8800', alpha: 0.5 } }])
    expect(steps({ kind: 'dip', length: 1 }, 0.5)).toEqual([{ side: 'in', cover: { color: '#000000', alpha: 1 } }])
  })

  it('a push moves both, the new one in from its side', () => {
    expect(steps({ kind: 'push', length: 1 }, 0.5)).toEqual([{ side: 'out', x: -0.5, y: 0 }, { side: 'in', x: 0.5, y: 0 }])
    expect(steps({ kind: 'push', length: 1, side: 'top' }, 0.5)).toEqual([{ side: 'out', x: 0, y: 0.5 }, { side: 'in', x: 0, y: -0.5 }])
  })

  it('a wipe shows the new one in place, from its side on', () => {
    expect(steps({ kind: 'wipe', length: 1, side: 'left' }, 0.5)).toEqual([{ side: 'out' }, { side: 'in', clip: { x: 0, y: 0, w: 0.5, h: 1 } }])
    expect(steps({ kind: 'wipe', length: 1, side: 'bottom' }, 0.5)).toEqual([{ side: 'out' }, { side: 'in', clip: { x: 0, y: 0.5, w: 1, h: 0.5 } }])
  })
})

describe('a join in project.json', () => {
  const film = (join: unknown) => parseProject({ size: { w: 1080, h: 1920 }, scenes: ['a.html', { file: 'b.html', join }] }).scenes[1]
  it.each([[{ kind: 'dip', length: 0.4 }], [{ kind: 'dip', length: 0.4, color: '#F0a726' }], [{ kind: 'push', length: 1, side: 'left' }], [{ kind: 'wipe', length: 1 }]])('is kept as it was written: %o', (join) => {
    expect(film(join)).toEqual({ file: 'b.html', join })
  })
  it.each([
    [{ kind: 'swirl', length: 1 }, 'with one of these as its kind: fade, dip, push, wipe'], [{ kind: 'toString', length: 1 }, 'as its kind'], [{ kind: 'zoom', length: 1, side: 'left' }, '"join" of the kind "zoom" takes no "side"'],
    [{ kind: 'dip', length: 1, color: 'red' }, '"join" takes a "color" such as "#000000"'],
    [{ kind: 'push', length: 1, side: 'up' }, '"join" takes a "side" of "right", "left", "top" or "bottom"'],
    [{ kind: 'fade', length: 1, side: 'left' }, '"join" of the kind "fade" takes no "side"'],
    [{ kind: 'wipe', length: 1, color: '#000000' }, '"join" of the kind "wipe" takes no "color"'],
  ])('is refused by name when it is wrong: %o', (join, why) => {
    expect(() => film(join)).toThrow(`project.json: Scene 2 (b.html): `)
    expect(() => film(join)).toThrow(why)
  })
})
