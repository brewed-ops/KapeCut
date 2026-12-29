import { expect, test } from 'vitest'
import type { Measured, Move, Scene } from './measure'
import { factsOf } from './moments'

const FPS = 30
const move = (first: number, more: Partial<Move> = {}): Move => ({ first, last: first + 10, drawn: 10, way: 'in', how: 'slides', box: { x: 0, y: 0, w: 540, h: 960 }, start: first, long: 12, curve: 'out-3', off: 0, by: { y: -96 }, progress: [], ...more })
const shot = (from: number, to: number, camera: Partial<Scene['camera']> = {}): Scene => ({ from, to, colors: [{ color: '#112233', share: 0.9 }], camera: { state: 'still', moves: [], shake: null, doubts: [], ...camera }, rests: [] })
/** A video of these shots, joined by hard cuts. */
const video = (scenes: Scene[], more: Partial<Measured> = {}): Measured => ({
  width: 1080, height: 1920, fps: FPS, steady: true, frames: scenes.at(-1)!.to, seconds: scenes.at(-1)!.to / FPS,
  cuts: scenes.slice(1).map((s) => ({ frame: s.from, how: 'hard', from: s.from, to: s.from, time: s.from / FPS })),
  opens: null, closes: null, flashes: [], scenes, moves: [], sound: true, sounds: [], pace: { cutsPerMinute: 0, middle: 1, shortest: 1, longest: 1, startsPerSecond: 0 }, ...more,
})
/** No hole and nothing twice, from the first Frame to the end. */
const whole = (m: Measured) => {
  const all = factsOf(m)
  expect(all[0].from).toBe(0)
  all.forEach((f, i) => i && expect(f.from).toBe(all[i - 1].to))
  expect(all.at(-1)!.to).toBeCloseTo(m.seconds, 3)
  expect(all.map((f) => f.n)).toEqual(all.map((_, i) => i + 1))
  return all
}

test('each shot is a moment, with what was measured in it and in no other', () => {
  const [a, b] = whole(video([shot(0, 54), shot(54, 114, { state: 'moves', moves: [{ kind: 'zoom', way: 'in', start: 60, long: 45, size: 1.2, curve: 'out-3', off: 0, whip: false }] })], { moves: [move(6), move(60)], sounds: [{ time: 0.5, db: -9, frame: 15 }, { time: 1.8, db: -12, frame: 54 }] }))
  expect([a.from, a.to, b.to]).toEqual([0, 1.8, 3.8])
  expect(a.begins).toEqual({ how: 'start', seconds: 0 })
  expect(b.begins).toEqual({ how: 'cut', seconds: 0 })
  expect(a.things).toEqual([{ id: 1, way: 'in', how: 'slides', from: 0.2, seconds: 0.4, curve: 'out-3', box: [0, 0, 0.5, 0.5], by: { y: -0.05 } }])
  expect(b.things.map((t) => t.from)).toEqual([2])
  expect(a.hits).toEqual([{ at: 0.5, db: -9 }])
  expect(b.hits).toEqual([{ at: 1.8, db: -12 }])
  expect(a.camera).toEqual({ state: 'still', moves: [], shake: null })
  expect(b.camera.moves).toEqual([{ way: 'push in', from: 2, to: 3.5, size: '1.2 times closer', small: false, curve: 'out-3' }])
})

test('a video without cuts is taken apart where something new begins, never in the middle of nowhere when it can be helped', () => {
  const all = whole(video([shot(0, 900)], { moves: [move(140), move(142), move(300), move(610)] }))
  expect(all.length).toBeGreaterThan(4)
  expect(all.map((f) => f.from)).toEqual(expect.arrayContaining([140 / 30, 10, 610 / 30].map((v) => Math.round(v * 1000) / 1000)))
  expect(all.slice(1).every((f) => f.begins.how === 'goes on')).toBe(true)
  expect(Math.max(...all.map((f) => f.to - f.from))).toBeLessThanOrEqual(6)
})

test('60 cuts are 61 moments; a very long or very quick video has 120 at most and still names every cut', () => {
  const quick = (shots: number, long: number) => video(Array.from({ length: shots }, (_, i) => shot(i * long, (i + 1) * long)))
  expect(whole(quick(61, 15))).toHaveLength(61)
  const many = quick(700, 25)
  const all = whole(many)
  expect(all).toHaveLength(120)
  const named = [...all.slice(1).filter((f) => f.begins.how === 'cut').map((f) => f.from), ...all.flatMap((f) => f.cuts)].sort((a, b) => a - b)
  expect(named).toEqual(many.cuts.map((c) => Math.round(c.time * 1000) / 1000))
  expect(whole(video([shot(0, 18000)])).length).toBeLessThanOrEqual(120)
  expect(whole(video([shot(0, 90)]))).toHaveLength(1)
})

test('a camera nobody can tell stays unsure, a video without a sound says so', () => {
  const [f] = whole(video([shot(0, 60, { state: 'unsure', doubts: [{ from: 0, to: 60, why: 'plain' as never }] })], { sound: false }))
  expect(f.camera.state).toBe('unsure')
  expect(f.hits).toBeNull()
})

test('what shifts by less than a hundredth of the picture is not named, what comes, goes, fades or changes is', () => {
  const [f] = whole(video([shot(0, 90)], { moves: [move(6, { way: 'moves', by: { y: 8 } }), move(12, { way: 'moves', by: { x: 5, h: 60 } }), move(18, { way: 'moves', how: 'fades', by: {} }), move(24, { by: { y: 8 } })] }))
  expect(f.things.map((t) => t.from)).toEqual([0.4, 0.6, 0.8])
  expect(f.things.map((t) => t.id)).toEqual([1, 2, 3])
})
