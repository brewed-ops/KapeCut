import { describe, expect, it } from 'vitest'
import { merge } from '../viewer/edits'
import { ownValues, type SceneWindow } from '../viewer/scene'
import { past, reachOf } from './spill'

const picture = (w: number, h: number, ink: [number, number][] = []) => {
  const data = new Uint8ClampedArray(w * h * 4)
  for (const [x, y] of ink) data.fill(255, (y * w + x) * 4, (y * w + x) * 4 + 4)
  return { data, width: w, height: h }
}

describe('where words reach', () => {
  it('is what is another picture without them, in Design pixels', () => {
    expect(reachOf(picture(10, 10, [[2, 3], [6, 5]]), picture(10, 10), 10)).toEqual({ x: 20, y: 30, w: 50, h: 30 })
    expect(reachOf(picture(10, 10, [[2, 3]]), picture(10, 10, [[2, 3]]), 10)).toBeUndefined()
  })
  const size = { w: 1000, h: 1000 }
  const box = { x: 100, y: 100, w: 400, h: 100 }
  it('is past the box when it sticks out by more than a hair, and by more than the words of the Scene itself did', () => {
    const own = { box, reach: { x: 110, y: 90, w: 300, h: 130 }, scale: 1 }
    expect(past({ box, reach: { x: 110, y: 90, w: 380, h: 130 } }, own, size)).toBe(false)
    expect(past({ box, reach: { x: 110, y: 90, w: 500, h: 130 } }, own, size)).toBe(true)
    expect(past({ box, reach: { x: 110, y: 60, w: 300, h: 160 } }, own, size)).toBe(true)
    expect(past({ box, reach: { x: 110, y: 80, w: 300, h: 160 } }, { ...own, scale: 2 }, size)).toBe(false) // twice the size, twice the overhang
    expect(past({ box, reach: undefined }, own, size)).toBe(false)
  })
  it('is past it when it runs into the edge of the picture inside a box as wide as that', () => {
    const wide = { x: 0, y: 100, w: 1000, h: 100 }
    const own = { box: wide, reach: { x: 200, y: 110, w: 600, h: 80 }, scale: 1 }
    expect(past({ box: wide, reach: { x: 0, y: 110, w: 1000, h: 80 } }, own, size)).toBe(true)
    expect(past({ box: { ...wide, x: -300 }, reach: { x: 0, y: 110, w: 600, h: 80 } }, own, size)).toBe(false) // the user put it there
  })
})

describe('the values of a Part as they show', () => {
  const win = {
    kcParts: { live: { set() {}, problems: [], own: { title: { from: 0, to: 2, x: 1, y: 2, w: 30, h: 4, text: 'Hi', size: 5 } } } },
    PARTS: [{ id: 'title', from: 0.5, to: 2, box: { x: -9, y: 2, w: 30, h: 4 } }],
  } as unknown as SceneWindow
  it('are its own, the good edits over them, and only those it gives', () => {
    const own = ownValues(win).title
    expect(merge(own, { text: 'Yo', size: -1, color: '#fff', x: -9, from: 0.5 }, { total: 2, size: { w: 100, h: 100 } })).toEqual({ from: 0.5, to: 2, x: -9, y: 2, w: 30, h: 4, text: 'Yo', size: 5 })
  })
})
