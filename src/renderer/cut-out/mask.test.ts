import { expect, test } from 'vitest'
import { isPerson, isRough, jumped, ownColours, tidy, type Mask } from './mask'

const mask = (w: number, h: number): Mask => ({ a: new Uint8Array(w * h), w, h })
const box = ({ a, w }: Mask, x: number, y: number, bw: number, bh: number, v = 255) => {
  for (let j = y; j < y + bh; j++) for (let i = x; i < x + bw; i++) a[j * w + i] = v
}
const at = ({ a, w }: Mask, x: number, y: number) => a[y * w + x]

test('a loose scrap goes, and a hand that has lost its wrist stays', () => {
  const m = mask(200, 200)
  box(m, 50, 50, 100, 100)
  box(m, 10, 10, 5, 5) // 0.25% of the person
  box(m, 170, 90, 20, 20) // 4%
  expect(tidy(m).scraps).toBeCloseTo(0.0025)
  expect([at(m, 12, 12), at(m, 180, 100), at(m, 100, 100)]).toEqual([0, 255, 255])
})

test('a small hole in the person is filled, a gap between arm and body and one at the border are not', () => {
  const m = mask(200, 200)
  box(m, 50, 50, 100, 150)
  box(m, 90, 90, 4, 4, 0)
  box(m, 60, 120, 12, 30, 0)
  box(m, 100, 197, 4, 3, 0)
  tidy(m)
  expect([at(m, 91, 91), at(m, 65, 130), at(m, 101, 199)]).toEqual([255, 0, 0])
})

test('the soft edge of hair stays as it is', () => {
  const m = mask(100, 100)
  box(m, 20, 20, 60, 60)
  box(m, 80, 30, 6, 10, 20)
  box(m, 86, 30, 2, 2, 60)
  tidy(m)
  expect(at(m, 82, 34)).toBe(20)
})

test('nobody in the picture: nothing to do, and it is no person', () => {
  const m = mask(100, 100)
  expect(tidy(m)).toEqual({ scraps: 0, holes: 0, person: 0 })
  expect(isPerson({ person: 0, scraps: 0, holes: 0 })).toBe(false)
  expect(isPerson({ person: 0.2, scraps: 0.01, holes: 0 })).toBe(true)
})

test('an edge that jumps where the picture stands still is counted, one that goes with the picture is not', () => {
  const [before, after] = [mask(100, 100), mask(100, 100)]
  box(before, 20, 20, 40, 60)
  box(after, 20, 20, 50, 60)
  box(before, 60, 20, 1, 60, 128)
  box(after, 70, 20, 1, 60, 128)
  const still = new Uint8Array(10_000).fill(90)
  const moved = still.map((v, i) => (i % 100 >= 60 && i % 100 <= 70 ? 200 : v))
  const jumps = jumped(before, still, after, still)
  expect(jumps.jumps / jumps.near).toBeGreaterThan(0.5)
  expect(jumped(before, still, after, moved).jumps).toBe(0)
  expect(isRough({ near: 1000, jumps: 100 })).toBe(false)
  expect(isRough({ near: 1000, jumps: 400 })).toBe(true)
  expect(isRough({ near: 0, jumps: 0 })).toBe(false)
})

test('the colour of the old background goes out of a soft edge, and out of what is not seen', () => {
  const [w, h] = [160, 160]
  const m = mask(w, h)
  const px = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = Math.max(0, Math.min(1, (86 - x) / 8)) // from the person at the left to nothing, over 8 pixels
      m.a[y * w + x] = a * 255
      px.set([200 * a, 40 * a + 255 * (1 - a), 40 * a, 255], (y * w + x) * 4) // red on green
    }
  ownColours(px, m)
  const of = (x: number) => [...px.slice((80 * w + x) * 4, (80 * w + x) * 4 + 4)]
  expect(of(40)).toEqual([200, 40, 40, 255])
  const [r, g, , a] = of(82) // half way
  expect(a).toBe(127)
  expect(Math.abs(r - 200)).toBeLessThan(25)
  expect(g).toBeLessThan(75) // it was 147
  expect(of(150)).toEqual([0, 0, 0, 0])
})
