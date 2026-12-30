import { expect, test } from 'vitest'
import { inView, scrollFor } from './reveal'

const row = (n: number) => ({ t: n * 18, b: n * 18 + 15 })
const view = { t: 0, b: 100 }

test('a row is in view when all of it shows', () => {
  expect(inView(row(0), view)).toBe(true)
  expect(inView({ t: 90, b: 105 }, view)).toBe(false)
  expect(inView({ t: -6, b: 9 }, view)).toBe(false)
})

test('the Timeline scrolls as little as shows the first that waits, with as many others as fit beside it', () => {
  const after = (by: number) => ({ t: view.t + by, b: view.b + by })
  const near = scrollFor([row(6), row(7), row(8)], view)
  for (const n of [6, 7, 8]) expect(inView(row(n), after(near))).toBe(true)
  expect(inView(row(4), after(near))).toBe(true) // no further than that
  const far = scrollFor([row(6), row(30), row(7)], view) // one is too far off: it has its turn later
  expect([6, 7, 30].map((n) => inView(row(n), after(far)))).toEqual([true, true, false])
  expect(scrollFor([row(1)], { t: 100, b: 200 })).toBeLessThan(0)
  expect(scrollFor([], view)).toBe(0)
})
