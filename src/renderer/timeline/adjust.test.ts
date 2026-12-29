import { describe, expect, test } from 'vitest'
import { sceneLayout } from '../viewer/scene-layout'
import { stripOf, type SceneEntry } from '../viewer/strips'
import { adjust, type Adjust, type How } from './adjust'
import type { Edge } from './strip-edits'

const FPS = 30
const TOTAL = 2
const states = (scenes: SceneEntry[], total: number | undefined = TOTAL) => scenes.map((s) => ({ ...stripOf(s), total }))
const rowsOf = (scenes: SceneEntry[]) => sceneLayout(states(scenes), FPS).rows().map((r) => ({ ...r, total: TOTAL as number | undefined }))
/** The film Frame by Frame: file and Scene time. */
const frames = (scenes: SceneEntry[]) => {
  const film = sceneLayout(states(scenes), FPS)
  return Array.from({ length: film.frames }, (_, f) => {
    const { file, sceneTime } = film.locate(f / FPS)
    return `${file} ${sceneTime.toFixed(4)}`
  })
}
const of = (how: How, scenes: SceneEntry[], i: number, edge: Edge = 'end') => adjust(how, scenes, rowsOf(scenes), i, FPS, edge)
const can = (how: How, scenes: SceneEntry[], i: number, edge?: Edge) => {
  const found = of(how, scenes, i, edge)
  if (typeof found === 'string') throw new Error(found)
  return found
}
const reach = ({ least, most }: Adjust) => [least, most]
const [A, B, C] = ['a.html', 'b.html', 'c.html'].map((file) => ({ file, from: 0.5, to: 1.5 }))

describe('roll', () => {
  test('one gets longer as the other gets shorter: the cut moves and nothing else does', () => {
    const roll = can('roll', [A, B, C], 0)
    expect(roll.to(6).scenes).toEqual([{ ...A, to: 1.7 }, { ...B, from: 0.7 }, C])
    expect(roll.to(-6).scenes).toEqual([{ ...A, to: 1.3 }, { ...B, from: 0.3 }, C])
    const [was, is] = [frames([A, B, C]), frames(roll.to(6).scenes)]
    expect(is).toHaveLength(90)
    expect([...is.slice(0, 30), ...is.slice(36)]).toEqual([...was.slice(0, 30), ...was.slice(36)])
  })
  test('it stops where either Scene has no more to show, and leaves each a Frame', () => {
    expect(reach(can('roll', [A, B], 0))).toEqual([-15, 15])
    expect(reach(can('roll', ['a.html', B], 0))).toEqual([-15, 0])
    expect(reach(can('roll', [{ ...A, from: 1.4 }, { ...B, from: 1 }], 0))).toEqual([-2, 14])
    expect(can('roll', [A, B], 0).to(99)).toEqual({ by: 15, scenes: [{ file: 'a.html', from: 0.5 }, { ...B, from: 1 }] })
  })
  test('the start of a Scene is the end of the one before; the ends of the film are no cut', () => {
    expect(can('roll', [A, B], 1, 'start').to(3)).toEqual(can('roll', [A, B], 0, 'end').to(3))
    expect(of('roll', [A, B], 0, 'start')).toMatch(/a\.html is the first Scene/)
    expect(of('roll', [A, B], 1, 'end')).toMatch(/b\.html is the last Scene/)
  })
})

describe('slip', () => {
  test('dragged right it shows earlier moments, dragged left later ones, as long and in the same place', () => {
    const slip = can('slip', [A, B, C], 1)
    expect(slip.to(6).scenes).toEqual([A, { file: 'b.html', from: 0.3, to: 1.3 }, C])
    expect(slip.to(-6).scenes).toEqual([A, { file: 'b.html', from: 0.7, to: 1.7 }, C])
    expect(reach(slip)).toEqual([-15, 15])
  })
  test('up to the start and the end of its Scene, whose end it then follows; a whole Scene has nothing else to show', () => {
    expect(can('slip', [B], 0).to(-99).scenes).toEqual([{ file: 'b.html', from: 1 }])
    expect(can('slip', [B], 0).to(99).scenes).toEqual([{ file: 'b.html', to: 1 }])
    expect(can('slip', [{ file: 'b.html', from: 1 }], 0).to(15).scenes).toEqual([{ file: 'b.html', from: 0.5, to: 1.5 }])
    expect(reach(can('slip', ['b.html'], 0))).toEqual([0, 0])
  })
  test('a hold shows another moment, from the first Frame to the last', () => {
    const hold = { file: 'b.html', hold: 1, length: 0.5 }
    const slip = can('slip', [A, hold], 1)
    expect(reach(slip)).toEqual([-29, 30])
    expect(slip.to(-3).scenes[1]).toEqual({ ...hold, hold: 1.1 })
    expect(slip.to(99).scenes[1]).toEqual({ ...hold, hold: 0 })
  })
})

describe('slide', () => {
  test('it goes later or earlier as it is, and its neighbours give and take', () => {
    const slide = can('slide', [A, 'b.html', C], 1)
    expect(slide.to(6).scenes).toEqual([{ ...A, to: 1.7 }, 'b.html', { ...C, from: 0.7 }])
    expect(slide.to(-6).scenes).toEqual([{ ...A, to: 1.3 }, 'b.html', { ...C, from: 0.3 }])
    expect(reach(slide)).toEqual([-15, 15])
    const [was, is] = [frames([A, 'b.html', C]), frames(slide.to(6).scenes)]
    expect(is).toHaveLength(120)
    expect(is.slice(36, 96)).toEqual(was.slice(30, 90))
    expect(is.slice(96)).toEqual(was.slice(96))
  })
  test('the first and the last Scene have only one neighbour, so they stay', () => {
    expect(of('slide', [A, B], 0)).toMatch(/a\.html is the first Scene/)
    expect(of('slide', [A, B], 1)).toMatch(/b\.html is the last Scene/)
  })
})

test('at any speed, and between two Frames, the film keeps its length and what is away from the edit its Frames', () => {
  const film: SceneEntry[] = [{ file: 'a.html', from: 0.05, to: 1.333, speed: 0.33 }, { file: 'b.html', from: 0.41, to: 1.3, speed: 1.7 }, { file: 'c.html', from: 0.317, speed: 2.9 }]
  const was = frames(film)
  const rows = rowsOf(film).map((r) => [Math.round(r.start * FPS), Math.round(r.end * FPS)])
  for (const [how, i] of [['roll', 0], ['roll', 1], ['slip', 0], ['slip', 1], ['slip', 2], ['slide', 1]] as const) {
    const it = can(how, film, i)
    expect(it.most - it.least, `${how} ${i} moves`).toBeGreaterThan(0)
    for (let by = it.least; by <= it.most; by++) {
      const is = frames(it.to(by).scenes)
      expect(is, `${how} ${i} by ${by}`).toHaveLength(was.length)
      const [from, to] = how === 'slip' ? rows[i] : [rows[i][how === 'roll' ? 1 : 0] + Math.min(0, by), rows[i][1] + Math.max(0, by)]
      expect(is.slice(0, from), `${how} ${i} by ${by}`).toEqual(was.slice(0, from))
      expect(is.slice(to), `${how} ${i} by ${by}`).toEqual(was.slice(to))
    }
  }
})

test('a hold next to it gets longer or shorter, and keeps its moment', () => {
  const hold = { file: 'b.html', hold: 1.2, length: 0.5 }
  expect(reach(can('roll', [A, hold], 0))).toEqual([-29, 14])
  expect(can('roll', [A, hold], 0).to(3).scenes[1]).toEqual({ ...hold, length: 0.4 })
  expect(can('slide', [hold, A, C], 1).to(6).scenes[0]).toEqual({ ...hold, length: 0.7 })
  expect(can('slide', [A, hold, C], 1).to(6).scenes[1]).toBe(hold)
})

test('a neighbour that is off is passed over and stays as it is; one that is off itself has no place to adjust', () => {
  const off = { file: 'b.html', off: true }
  expect(can('roll', [A, off, C], 0).to(6).scenes).toEqual([{ ...A, to: 1.7 }, off, { ...C, from: 0.7 }])
  expect(can('slide', [A, off, 'd.html', off, C], 2).to(6).scenes).toEqual([{ ...A, to: 1.7 }, off, 'd.html', off, { ...C, from: 0.7 }])
  expect(of('slide', [off, A, C], 1)).toMatch(/first Scene/)
  for (const how of ['roll', 'slip', 'slide'] as const) expect(of(how, [A, off, C], 1)).toMatch(/b\.html is turned off/)
})

test('a Scene that has not opened, or got shorter than its Strip, is named, and nothing is moved', () => {
  const film = [A, B, C]
  const closed = (n: number) => rowsOf(film).map((r, i) => (i === n ? { ...r, total: undefined } : r))
  for (const how of ['roll', 'slip', 'slide'] as const) expect(adjust(how, film, closed(1), 1, FPS, 'end')).toMatch(/b\.html has not opened/)
  expect(adjust('roll', film, closed(1), 0, FPS, 'end')).toMatch(/b\.html has not opened/)
  expect(adjust('slide', film, closed(2), 1, FPS, 'end')).toMatch(/c\.html has not opened/)
  expect(typeof adjust('slip', film, closed(2), 1, FPS, 'end')).toBe('object') // its neighbours have no part in it
  const short = { file: 'b.html', from: 5 }
  expect(of('roll', [A, short], 0)).toMatch(/b\.html got shorter/)
  expect(of('slip', [A, short], 1)).toMatch(/b\.html got shorter/)
})

test('a join on a cut it moves keeps the length asked for, and shows shorter only where there is no room', () => {
  const join = { kind: 'fade' as const, length: 0.5 }
  const film = [A, { ...B, join }, { ...C, join }]
  const shown = (scenes: SceneEntry[]) => sceneLayout(states(scenes), FPS).cuts().map((c) => Math.round((c.end - c.start) * FPS))
  // A roll to the left leaves A 15 Frames, half of which is 7 on each side of the cut.
  for (const [how, i, by, long] of [['roll', 0, 6, [15, 15]], ['roll', 0, -15, [14, 15]], ['slip', 1, 9, [15, 15]], ['slide', 1, 6, [15, 15]], ['slide', 1, -15, [14, 15]]] as const) {
    const it = can(how, film, i).to(by)
    expect(it.by).toBe(by)
    expect(it.scenes.map((s) => stripOf(s).join), how).toEqual([undefined, join, join])
    expect(shown(it.scenes), `${how} by ${by}`).toEqual(long)
  }
})

test('a join, a speed and all else a Strip says stay', () => {
  const more = { speed: 2, join: { kind: 'fade' as const, length: 0.2 } }
  const film = [A, { ...B, ...more }, { ...C, ...more }]
  for (const how of ['roll', 'slip', 'slide'] as const)
    can(how, film, 1).to(2).scenes.forEach((s, i) => expect(stripOf(s)).toMatchObject(i ? more : {}))
})
