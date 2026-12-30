import { expect, test } from 'vitest'
import { gather, type Ask } from './pictures'
import { planReplay } from './replay'

// The pictures of a Replay build (ADR 0026): asked for in the order they are needed, and never waited for.
const plan = planReplay({ size: { w: 160, h: 90 }, duration: 12, scenes: [0, 4, 8].map((start, i) => ({ file: `${i}.html`, start, end: start + 4 })), parts: [], sounds: [] })
const pic = (name: string) => ({ name, width: 1, height: 1, close() {} }) as unknown as ImageBitmap
const small = (scene: number) => pic(`small ${scene}`)
const nameOf = (p: unknown) => (p as { name: string } | null)?.name

test('they come in the order of the views, and the first Frame, sharp, long before it is needed', async () => {
  const asked: [number, boolean][] = []
  await gather(plan, async (t, sharp) => (asked.push([t, sharp]), pic(`${t}`)), small).done
  expect(asked.filter(([, sharp]) => !sharp).map(([t]) => t)).toEqual(plan.pictures)
  expect(asked.findIndex(([t, sharp]) => sharp && t === 0)).toBeLessThan(9)
})

test('one that is late has a stand-in, and a view on screen never changes its picture', async () => {
  const waiting: (() => void)[] = []
  const ask: Ask = (t) => new Promise((done) => waiting.push(() => done(pic(`${t}`))))
  const all = gather(plan, ask, small)
  const scene = Math.floor(plan.pictures[plan.views[0].picture] / 4)
  expect(nameOf(all.view(0))).toBe(`small ${scene}`)
  waiting[0]()
  await new Promise((r) => setTimeout(r))
  expect(nameOf(all.view(0))).toBe(`small ${scene}`)
  expect(nameOf(all.view(1))).toBe(`${plan.pictures[0]}`) // the nearest that is there
})

test('one that failed is asked for once more, then left', async () => {
  let n = 0
  const all = gather(plan, async () => (n++, null), () => null)
  await all.done
  expect(n).toBe((plan.pictures.length + 1) * 2)
  expect(all.first()).toBeNull()
})

test('a replay that is over keeps none and asks for no more', async () => {
  let [asked, closed] = [0, 0]
  const all = gather(plan, async () => (asked++, await new Promise((r) => setTimeout(r)), { width: 1, height: 1, close: () => closed++ } as unknown as ImageBitmap), small)
  all.free()
  await all.done
  expect([asked, closed]).toEqual([2, 2])
})
