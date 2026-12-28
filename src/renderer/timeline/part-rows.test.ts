import { expect, test } from 'vitest'
import { filmParts, type FilmPart, type Part, type PartLane } from '../viewer/parts'
import { sceneLayout } from '../viewer/scene-layout'
import { partRows } from './part-rows'

const part = (label: string, from: number, to: number, lane: PartLane = 'type'): Part => ({ lane, label, from, to })
const film = (...scenes: Part[][]) => filmParts(sceneLayout(scenes.map((_, i) => ({ file: `${i}`, total: 10 })), 30), (file) => scenes[+file], 30)
/** Each Part as "label row/rows of its Lane". */
const rows = (parts: FilmPart[]) => {
  const placed = partRows(parts)
  return parts.map((p) => `${p.label} ${placed.get(p)!.row}/${placed.get(p)!.rows}`)
}

test('Parts that follow each other share one row, also where one ends as the next starts', () => {
  expect(rows(film([part('a', 0, 1), part('b', 1, 2), part('c', 5, 10)], [part('d', 0, 1)]))).toEqual(['a 0/1', 'b 0/1', 'c 0/1', 'd 0/1'])
  // 0.1 + 0.2 is a hair past 0.3: no overlap anyone could see
  expect(rows(film([part('a', 0, 0.1 + 0.2), part('b', 0.3, 1)]))).toEqual(['a 0/1', 'b 0/1'])
})

test('two that start together get a row each, and a row that is free again is used again', () => {
  expect(rows(film([part('headline', 1, 3), part('caption', 1, 5), part('later', 3, 4), part('last', 6, 7)]))).toEqual(['headline 0/2', 'caption 1/2', 'later 0/2', 'last 0/2'])
})

test('each Lane has rows of its own', () => {
  expect(rows(film([part('a', 0, 2), part('b', 1, 3), part('c', 1, 3, 'camera')]))).toEqual(['a 0/2', 'b 1/2', 'c 0/1'])
})

test('for any film no two Parts of a row overlap, and a Lane has no more rows than Parts on at once', () => {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const scenes = Array.from({ length: 20 }, () => Array.from({ length: 60 }, (_, i) => {
    const from = random() * 9
    return part(`${i}`, from, from + 0.01 + random() ** 3 * 9, random() < 0.7 ? 'type' : 'light')
  }))
  const parts = film(...scenes)
  const placed = partRows(parts)
  for (const lane of ['type', 'light']) {
    const own = parts.filter((p) => p.lane === lane)
    for (const a of own) for (const b of own) if (a !== b && placed.get(a)!.row === placed.get(b)!.row) expect(a.end <= b.start || b.end <= a.start).toBe(true)
    const most = Math.max(...own.map((p) => own.filter((o) => o.start <= p.start && p.start < o.end).length))
    expect(new Set(own.map((p) => placed.get(p)!.rows))).toEqual(new Set([most]))
  }
})
