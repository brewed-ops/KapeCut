import { describe, expect, it } from 'vitest'
import { hits, moved, shifted, sized, type Rect } from './boxes'

const FILM = { w: 1080, h: 1920 }
const box = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h })
/** k: screen px a Design pixel takes. 0.5 puts the 8 px pull at 16 Design pixels. */
const at = { size: FILM, k: 0.5, snap: true }

describe('hits: which Part a click takes', () => {
  const [ground, card, words] = [box(0, 0, 1080, 1920), box(100, 100, 600, 400), box(150, 200, 300, 80)]
  it('gives the smallest first, so what lies in something else can be clicked, then those under it', () => {
    expect(hits([words, ground, card], { x: 200, y: 220 }, 0)).toEqual([0, 2, 1])
    expect(hits([words, ground, card], { x: 650, y: 450 }, 0)).toEqual([2, 1])
    expect(hits([card], { x: 50, y: 50 }, 0)).toEqual([])
  })
  it('of two alike it gives the later one first', () => {
    expect(hits([card, { ...card }], { x: 200, y: 220 }, 0)).toEqual([1, 0])
  })
  it('gives a thin line room to be hit', () => {
    const line = box(100, 100, 600, 4)
    expect(hits([line], { x: 300, y: 112 }, 24)).toEqual([0])
    expect(hits([line], { x: 300, y: 116 }, 24)).toEqual([])
  })
})

describe('moved', () => {
  it('goes by whole pixels', () => {
    expect(moved([box(300, 700, 200, 100)], 30.4, 41.6, at)).toEqual({ dx: 30, dy: 42, guides: [] })
    expect(moved([box(300.25, 700, 200, 100)], 30, 40, at)).toMatchObject({ dx: 29.75 }) // the box ends on one
  })
  it('catches its middle on the middle, its edges on the edges', () => {
    expect(moved([box(300, 700, 200, 100)], 150, 0, at)).toEqual({ dx: 140, dy: 0, guides: [{ axis: 'x', at: 540, label: 'Middle' }] })
    expect(moved([box(300, 700, 200, 100)], -290, -690, at)).toEqual({ dx: -300, dy: -700, guides: [{ axis: 'x', at: 0, label: 'Edge' }, { axis: 'y', at: 0, label: 'Edge' }] })
    expect(moved([box(300, 700, 200, 100)], 570, 0, at)).toMatchObject({ dx: 580, guides: [{ axis: 'x', at: 1080 }] })
  })
  it('pulls by screen pixels, and not at all with snapping off', () => {
    expect(moved([box(300, 700, 200, 100)], 150, 0, { ...at, k: 1 })).toMatchObject({ dx: 150, guides: [] })
    expect(moved([box(300, 700, 200, 100)], 150, 0, { ...at, snap: false })).toMatchObject({ dx: 150, guides: [] })
  })
  it('catches on the safe zone as wide as it is where the box is', () => {
    const free = [box(120, 240, 840, 600), box(120, 840, 660, 420)] // TikTok's
    expect(moved([box(500, 300, 200, 100)], 255, 0, { ...at, free })).toMatchObject({ dx: 260, guides: [{ at: 960, label: 'Safe zone' }] })
    expect(moved([box(500, 1000, 200, 100)], 75, 0, { ...at, free })).toMatchObject({ dx: 80, guides: [{ at: 780, label: 'Safe zone' }] })
    expect(moved([box(500, 1000, 200, 100)], 0, 165, { ...at, free })).toMatchObject({ dy: 160, guides: [{ axis: 'y', at: 1260 }] })
  })
  it('moves several as one, by the box around them', () => {
    expect(moved([box(100, 700, 100, 100), box(300, 900, 100, 100)], 285, 0, at)).toMatchObject({ dx: 290, guides: [{ at: 540 }] })
  })
  it('never lets one leave the picture whole', () => {
    const far = moved([box(300, 700, 200, 100)], 5000, -5000, { ...at, snap: false })
    expect(300 + far.dx).toBeLessThan(1080)
    expect(700 + 100 + far.dy).toBeGreaterThan(0)
  })
})

describe('shifted: by the arrow keys', () => {
  it('goes exactly that far, and stops where the box would leave the picture', () => {
    expect(shifted([box(43.2, 10, 50, 50)], 1, 0, FILM)).toEqual({ dx: 1, dy: 0 })
    expect(shifted([box(1050, 10, 50, 50)], 100, 0, FILM).dx).toBeLessThan(30)
  })
})

describe('sized', () => {
  it('pulls a corner, the one across from it stays', () => {
    expect(sized(box(300, 700, 200, 100), 'se', 50, 25, false, at).box).toEqual(box(300, 700, 250, 125))
    expect(sized(box(300, 700, 200, 100), 'nw', 50, 25, false, at).box).toEqual(box(350, 725, 150, 75))
  })
  it('keeps the shape when asked, and says by how much it grew', () => {
    const { box: now, by } = sized(box(300, 700, 200, 100), 'se', 200, 100, true, at)
    expect(now).toEqual(box(300, 700, 400, 200))
    expect(by).toBeCloseTo(2)
    expect(sized(box(300, 700, 200, 100), 'nw', 100, 50, true, at).box).toEqual(box(400, 750, 100, 50))
  })
  it('catches the edge that is pulled', () => {
    expect(sized(box(300, 700, 200, 100), 'se', 570, 0, false, at)).toMatchObject({ box: { w: 780 }, guides: [{ axis: 'x', at: 1080 }] })
    expect(sized(box(300, 700, 200, 100), 'se', 570, 285, true, at)).toMatchObject({ box: { x: 300, w: 780, h: 390 }, guides: [{ axis: 'x', at: 1080 }] })
  })
  it('never turns inside out or leaves the picture', () => {
    for (const keep of [true, false]) {
      const { box: small } = sized(box(300, 700, 200, 100), 'se', -900, -900, keep, at)
      expect(small.w).toBeGreaterThan(0)
      expect(small.h).toBeGreaterThan(0)
      expect([small.x, small.y]).toEqual([300, 700])
      const out = sized(box(-500, 700, 700, 100), 'se', -900, 0, keep, at).box
      expect(out.x + out.w).toBeGreaterThan(0)
    }
  })
})
