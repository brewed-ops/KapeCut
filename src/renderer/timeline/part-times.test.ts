import { expect, test } from 'vitest'
import { sceneLayout } from '../viewer/scene-layout'
import type { Strip } from '../viewer/strips'
import { nudged, partMove, timesBack, type HeldPart } from './part-times'

// Moving and trimming Parts (#102): how far they may go in the film, and which Scene times that gives. 30 fps; b.html is 3 s.
const FPS = 30
const clock = (strip: Partial<Strip> = {}, before = 1) => sceneLayout([{ file: 'a.html', total: before }, { file: 'b.html', total: 3, ...strip }], FPS).clock(1)!
const part = (from: number, to: number, strip?: Partial<Strip>, id = 'title'): HeldPart => ({ file: 'b.html', id, from, to, clock: clock(strip) })
const values = (move: ReturnType<typeof partMove>, by: number) => move.changes(move.near(by))['b.html']

test('a Part moves whole, on Frames of the film', () => {
  const move = partMove([part(0.5, 1.5)], undefined, FPS)
  expect(values(move, 0.51)).toEqual({ title: { from: 1, to: 2 } })
  expect(move.changes(0)).toEqual({})
  expect(move.edges(0)).toEqual([1.5, 2.5])
})

test('it stops at the start of its Scene, and may run out past the end while a Frame of it shows', () => {
  const move = partMove([part(0.5, 1.5)], undefined, FPS)
  expect(values(move, -9)).toEqual({ title: { from: 0, to: 1 } })
  const far = values(move, 9).title
  expect(far.from).toBeCloseTo(3 - 1 / FPS, 5)
  expect(far.to).toBeCloseTo(4 - 1 / FPS, 5)
})

test('in a Strip that is cut and sped up a second of film is that much more of the Scene', () => {
  const strip = { from: 0.4, to: 2.8, speed: 2 }
  const move = partMove([part(1, 2, strip)], undefined, FPS)
  expect(move.edges(0)).toEqual([1.3, 1.8])
  expect(values(move, 0.2)).toEqual({ title: { from: 1.4, to: 2.4 } })
  expect(values(partMove([part(1, 2, strip)], 'to', FPS), 0.1)).toEqual({ title: { to: 2.2 } })
  expect(values(partMove([part(1, 2, strip)], 'from', FPS), -0.1)).toEqual({ title: { from: 0.8 } })
})

test('an end goes no further than its Strip shows, and leaves one Frame', () => {
  const strip = { from: 0.4, to: 2.8 }
  const [start, end] = (['from', 'to'] as const).map((e) => partMove([part(1, 2, strip)], e, FPS))
  expect(values(start, -9)).toEqual({ title: { from: 0.4 } })
  expect(values(end, 9)).toEqual({ title: { to: 2.8 } })
  expect(values(start, 9).title.from).toBeCloseTo(2 - 1 / FPS, 5)
  expect(values(end, -9).title.to).toBeCloseTo(1 + 1 / FPS, 5)
})

test('an end the Strip has cut off is taken from where the clip ends, and stays as it is until it moves', () => {
  const cut = { from: 1, to: 2 }
  const start = partMove([part(0.2, 2.9, cut)], 'from', FPS)
  expect(start.edges(0)).toEqual([1])
  expect(start.changes(start.near(-1))).toEqual({})
  expect(values(start, 0.5)).toEqual({ title: { from: 1.5 } })
  expect(values(partMove([part(0.2, 2.9, cut)], 'to', FPS), -0.5)).toEqual({ title: { to: 1.5 } })
})

test('trimmed at the start its points stay on their moment; moved, or trimmed at the end, they stay as they are (#106)', () => {
  const moving = { x: { points: [[0, 10], [0.5, 20, 'even']] as [number, number, 'even'?][] } }
  const held = { ...part(1, 2), moving }
  expect(values(partMove([held], 'from', FPS), 0.2)).toEqual({ title: { from: 1.2, x: { points: [[-0.2, 10], [0.3, 20, 'even']] } } })
  expect(values(partMove([{ ...part(1, 2, { speed: 2 }), moving }], 'from', FPS), 0.1)).toEqual({ title: { from: 1.2, x: { points: [[-0.2, 10], [0.3, 20, 'even']] } } })
  expect(values(partMove([held], 'to', FPS), -0.2)).toEqual({ title: { to: 1.8 } })
  expect(values(partMove([held], undefined, FPS), 0.2)).toEqual({ title: { from: 1.2, to: 2.2 } })
})

test('Parts moved together keep their distance, and all stop where the first one must', () => {
  const move = partMove([part(1, 2), part(0.5, 0.8, {}, 'bar')], undefined, FPS)
  expect(values(move, -9)).toEqual({ title: { from: 0.5, to: 1.5 }, bar: { from: 0, to: 0.3 } })
})

test('every end lands exactly on the Frame it was put at, whatever the speed: on there, off the Frame before', () => {
  for (const speed of [0.25, 0.7, 1, 1.3, 3])
    for (const from of [0, 0.1, 0.37]) {
      const strip = { from, speed }
      const layout = sceneLayout([{ file: 'a.html', total: 1 }, { file: 'b.html', total: 3, ...strip }], FPS)
      let held = part(from + 0.1, 2, strip)
      for (let i = 0; i < 6; i++) {
        const move = partMove([held], undefined, FPS)
        const by = move.near(0.04 * (i + 1))
        const now = move.changes(by)['b.html']?.title ?? {}
        held = { ...held, ...now } as HeldPart
        const f = Math.round((held.clock.of(held.from)) * FPS)
        expect(layout.locate(f / FPS).sceneTime).toBeGreaterThanOrEqual(held.from)
        expect(layout.locate((f - 1) / FPS).sceneTime).toBeLessThan(held.from)
      }
    }
})

test('a nudge goes to the Frame before or after, from between two Frames to the nearest that way', () => {
  expect(nudged([part(0.5, 1)], 1, FPS)['b.html'].title.from).toBeCloseTo(0.5 + 1 / FPS, 5)
  expect(nudged([part(0.51, 1)], -1, FPS)['b.html'].title.from).toBeCloseTo(0.5, 5)
  expect(nudged([part(0.5, 1)], -10, FPS)['b.html'].title.from).toBeCloseTo(0.5 - 10 / FPS, 5)
  expect(nudged([part(0, 1)], -1, FPS)).toEqual({})
  // Pressed many times the end stays on Frames too.
  let held = part(0.5, 1)
  for (let i = 0; i < 20; i++) held = { ...held, ...nudged([held], 1, FPS)['b.html'].title } as HeldPart
  expect(held.to).toBeCloseTo(1 + 20 / FPS, 5)
  expect(held.to).toBeLessThanOrEqual(1 + 20 / FPS + 1e-9)
})

test('a Strip that is off or holds one moment has no clock: no time passes in it', () => {
  const layout = sceneLayout([{ file: 'a.html', total: 1, off: true }, { file: 'a.html', total: 1, hold: 0.5, length: 1 }], FPS)
  expect([layout.clock(0), layout.clock(1)]).toEqual([undefined, undefined])
})

test('the times back to its Scene\'s: points stay on their moment after a trimmed start, and go along with a Part that was moved whole', () => {
  const own = { from: 1, to: 3, x: { points: [[0.5, 10], [1.5, 90]] as [number, number][] } }
  // Its start trimmed by hand to 1.4: the same moments are 0.4 earlier after the start.
  const trimmed = { ...own, from: 1.4, x: { points: [[0.1, 10], [1.1, 90]] as [number, number][] } }
  expect(timesBack(trimmed, own)).toEqual({ from: null, to: null, x: null })
  // A point changed by hand too stays changed.
  expect(timesBack({ ...trimmed, x: { points: [[0.1, 10], [1.1, 70]] } }, own)).toEqual({ from: null, to: null, x: { points: [[0.5, 10], [1.5, 70]] } })
  expect(timesBack({ ...own, from: 2, to: 4 }, own)).toEqual({ from: null, to: null })
  expect(timesBack({ ...own, to: 2 }, own)).toEqual({ from: null, to: null })
})
