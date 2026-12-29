import { expect, test } from 'vitest'
import { boxOf, lies, type Box, type LoadGoal } from './load'
import { createCrew, CURSORS, MEMBERS, step, type Crew, type World } from './motion'

// Things in a cursor's hand (#118), stepped by the Crew's own clock.

const from: Box = { l: 100, r: 220, t: 10, b: 40 }
const rest: Box = { l: 400, r: 520, t: 10, b: 40 }
const origin = { x: 0, y: 500 }
const SEATS = MEMBERS.map((_, i) => ({ x: 1100 + i * 16, y: 20 }))
const world = (w: Partial<World> = {}): World => ({ goals: {}, seats: SEATS, pointer: null, view: { w: 1440, h: 900 }, pace: 'live', still: false, tags: MEMBERS.map(() => 48), ...w })
const scenes = (c: Crew) => c.cursors[CURSORS.findIndex((k) => k.id === 'timeline-scenes')]
function run(crew: Crew, w: World, seconds: number, seen: (c: Crew) => void = () => {}, fps = 60) {
  for (let f = 0; f < Math.round(seconds * fps); f++) seen((crew = step(crew, w, 1 / fps)))
  return crew
}
const loads = (g: Partial<LoadGoal> & { way: LoadGoal['way'] }) => ({ clip: { from, rest, origin, ...g } })

test('a clip let go goes to its place, swings past it once and comes to lie there', () => {
  let most = 0
  const c = run(createCrew(), world({ loads: loads({ way: 'rest' }) }), 2, (k) => (most = Math.max(most, k.loads.clip.l.x)))
  expect(most).toBeGreaterThan(410)
  expect(most).toBeLessThan(500)
  expect(lies(c.loads.clip, { from, rest, origin, way: 'rest' })).toBe(true)
})

test('one that only makes room gets there without a swing', () => {
  let most = 0
  run(createCrew(), world({ loads: loads({ way: 'rest', calm: true }) }), 2, (k) => (most = Math.max(most, k.loads.clip.l.x)))
  expect(most).toBeLessThan(401)
})

test('a clip in the hand lags, stretches and tilts, and ends under the hand', () => {
  const start = { x: 130, y: 525 }
  let c = run(createCrew(), world({ goals: { 'timeline-scenes': start }, loads: loads({ way: 'wait' }) }), 2.5)
  expect(boxOf(c.loads.clip).l).toBeCloseTo(100, 1)
  let [stretch, tilt] = [0, 0]
  c = run(c, world({ goals: { 'timeline-scenes': { x: 430, y: 525 } }, loads: loads({ way: 'hand', by: 'timeline-scenes', grip: { x: 30, y: 15 } }) }), 2, (k) => {
    const b = boxOf(k.loads.clip)
    stretch = Math.max(stretch, Math.abs(b.r - b.l - 120))
    tilt = Math.max(tilt, Math.abs(k.loads.clip.turn.x))
  })
  expect(stretch).toBeGreaterThan(3)
  expect(stretch).toBeLessThan(80)
  expect(tilt).toBeGreaterThan(0.01)
  expect(Math.abs(boxOf(c.loads.clip).l - (scenes(c).x - 30))).toBeLessThan(3)
})

test('a heavy thing slows the hand that has it', () => {
  const there = (mass?: number) => {
    const c = run(createCrew(), world({ goals: { 'timeline-scenes': { x: 130, y: 525 } }, loads: loads({ way: 'wait' }) }), 2.5)
    return scenes(run(c, world({ goals: { 'timeline-scenes': { x: 430, y: 525 } }, loads: loads(mass ? { way: 'hand', by: 'timeline-scenes', grip: { x: 30, y: 15 }, mass } : { way: 'wait' }) }), 0.15)).x
  }
  expect(there(1.8)).toBeLessThan(there() - 2)
})

test('it moves the same at 60 and at 120 Frames a second', () => {
  const w = world({ loads: loads({ way: 'rest' }) })
  const [a, b] = [60, 120].map((fps) => run(createCrew(), w, 0.4, () => {}, fps).loads.clip.l.x)
  expect(a).toBeCloseTo(b, 6)
})

test('with reduced motion nothing is carried', () => {
  expect(run(createCrew(), world({ still: true, loads: loads({ way: 'rest' }) }), 0.1).loads).toEqual({})
})

test('one that waits closed is closed from its first Frame on', () => {
  expect(run(createCrew(), world({ loads: loads({ way: 'wait', open: 0 }) }), 0.1).loads.clip.open.x).toBe(0)
})

test('one taken up anew while it still swings open comes to lie there too', () => {
  const opening = run(createCrew(), world({ loads: loads({ way: 'rest', open: 1 }) }), 0.15)
  expect(Math.abs(opening.loads.clip.open.x - 1)).toBeGreaterThan(0.01)
  const c = run(opening, world({ loads: loads({ way: 'rest', calm: true }) }), 2.5)
  expect(lies(c.loads.clip, { from, rest, origin, way: 'rest' })).toBe(true)
})
