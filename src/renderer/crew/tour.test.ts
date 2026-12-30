import { expect, test } from 'vitest'
import { momentFor, planTour, tourAt, type Placed } from './tour'

const FPS = 30
const part = (key: string, start: number, end: number, more: Partial<Placed> = {}): Placed => ({ key, lane: 'type', label: key, start, end, ...more })
/** The whole of it, a Frame at a time. */
const play = (tour: ReturnType<typeof planTour>, more = 0) => Array.from({ length: Math.ceil((tour.lasts + more) * 60) }, (_, i) => tourAt(tour, i / 60))

test('a new Scene is gone through from its start: each Part has its turn while it shows', () => {
  const parts = [part('NEW', 4.2, 6), part('desk', 4, 7, { lane: 'layout' }), part('LEAD.', 4.8, 7)]
  const tour = planTour({ start: 4, end: 7 }, parts, FPS)
  expect(tour.stops.map((s) => s.keys)).toEqual([['desk'], ['NEW'], ['LEAD.']])
  for (const s of tour.stops) for (const key of s.keys) {
    const p = parts.find((p) => p.key === key)!
    expect(s.time >= p.start && s.time < p.end, key).toBe(true)
  }
  expect(tour.stops[0].time).toBeLessThan(4.2) // the next one is not there before its turn
  expect(tour.stops[1].time).toBeLessThan(4.8)
  const seen = play(tour)
  expect(seen[0]).toMatchObject({ stop: 0 })
  expect(new Set(seen.map((s) => s.stop))).toEqual(new Set([0, 1, 2]))
  const times = seen.map((s) => s.time)
  expect(times).toEqual([...times].sort((a, b) => a - b))
  expect(Math.max(...times.slice(1).map((t, i) => t - times[i]))).toBeLessThan(0.15) // it goes, it does not jump
  const end = tourAt(tour, tour.lasts + 1)
  expect(end.over).toBe(true)
  expect(end.time).toBeGreaterThanOrEqual(4.8)
  expect(end.time).toBeLessThan(6) // all three are there where it rests
})

test('it is short however much there is: Parts that come close together have one turn', () => {
  const many = planTour({ start: 0, end: 10 }, Array.from({ length: 40 }, (_, i) => part(`p${i}`, i * 0.2, 10)), FPS)
  expect(many.lasts).toBeLessThan(8)
  expect(many.stops.length).toBeLessThanOrEqual(12)
  expect(many.stops.flatMap((s) => s.keys)).toHaveLength(40)
  const same = planTour({ start: 0, end: 3 }, [part('a', 0.5, 2), part('b', 0.5, 2)], FPS)
  expect(same.stops).toHaveLength(1)
})

test('a Scene without Parts is gone through all the same, and one of a Frame stands', () => {
  const none = planTour({ start: 2, end: 5 }, [], FPS)
  expect(none.stops).toEqual([])
  expect(none.lasts).toBeGreaterThan(1)
  expect(tourAt(none, 0).time).toBeCloseTo(2, 1)
  expect(tourAt(none, 99).time).toBeGreaterThan(3)
  expect(tourAt(none, 99).time).toBeLessThan(5)
  const tiny = planTour({ start: 2, end: 2 + 1 / 30 }, [part('a', 2, 2 + 1 / 30)], FPS)
  for (const { time } of play(tiny, 1)) expect(time >= 2 && time < 2 + 1 / 30).toBe(true)
})

test('the moment that shows most of what changed; the one on screen when it does as well', () => {
  const parts = [part('a', 0, 2), part('b', 1, 3), part('c', 5, 6)]
  expect(momentFor(parts, 0, FPS)).toBeGreaterThanOrEqual(1)
  expect(momentFor(parts, 0, FPS)).toBeLessThan(2)
  expect(momentFor(parts, 1.2, FPS)).toBe(1.2)
  expect(momentFor([], 1.2, FPS)).toBe(1.2)
})
