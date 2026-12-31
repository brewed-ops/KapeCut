import { expect, test } from 'vitest'
import { createCrew, CURSORS, MEMBERS, settled, step, tagBox, tap, type Crew, type CursorId, type World } from './motion'

// The Crew's motion (#75, "How the Crew moves" in #65), with no window: a world and a clock go in, positions come out.

const VIEW = { w: 1440, h: 900 }
const SEATS = MEMBERS.map((_, i) => ({ x: 1100 + i * 16, y: 20 }))
const world = (w: Partial<World> = {}): World => ({ goals: {}, seats: SEATS, pointer: null, view: VIEW, pace: 'live', still: false, tags: MEMBERS.map(() => 48), ...w })
const ids = CURSORS.map((c) => c.id)
const everyone = (at: (i: number) => { x: number; y: number }) => Object.fromEntries(ids.map((id, i) => [id, at(i)])) as World['goals']
/** Runs for some seconds, calling seen after every Frame. */
function run(crew: Crew, w: World | ((t: number) => World), seconds: number, seen: (c: Crew, t: number) => void = () => {}, fps = 60) {
  for (let f = 1; f <= Math.round(seconds * fps); f++) {
    crew = step(crew, typeof w === 'function' ? w(f / fps) : w, 1 / fps)
    seen(crew, f / fps)
  }
  return crew
}
const at = (c: Crew, id: CursorId) => c.cursors[ids.indexOf(id)]
const speed = (p: { vx: number; vy: number }) => Math.hypot(p.vx, p.vy)
const seat = (c: Crew, member: (typeof MEMBERS)[number]) => c.dock[MEMBERS.indexOf(member)]
const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)

test('a member with nothing to do stays in its seat', () => {
  const c = run(createCrew(), world(), 1)
  expect(c.cursors.every((k) => k.docked)).toBe(true)
  expect(settled(c)).toBe(true)
})

test('a cursor leaves as a dot, opens into an arrow, flies a curve and settles on its goal', () => {
  const goal = { x: 300, y: 500 }
  let first = 0
  let top = 0
  let bow = 0
  const morph: number[] = []
  const done = run(createCrew(), world({ goals: { 'stage-type': goal } }), 2.5, (c, t) => {
    const k = at(c, 'stage-type')
    if (k.docked) return
    first ||= t
    if (morph.length < 60) morph.push(k.dot)
    if (speed(k) > top) top = speed(k)
    const [dx, dy] = [goal.x - SEATS[2].x, goal.y - SEATS[2].y]
    bow = Math.max(bow, Math.abs((k.x - SEATS[2].x) * dy - (k.y - SEATS[2].y) * dx) / Math.hypot(dx, dy))
  })
  expect(first).toBeGreaterThan(0)
  expect(morph[0]).toBeGreaterThan(0.9)
  expect(morph.at(-1)).toBeLessThan(0.02)
  expect(top).toBeGreaterThan(900)
  expect(bow).toBeGreaterThan(40)
  expect(apart(at(done, 'stage-type'), goal)).toBeLessThan(6)
})

test('at rest it drifts a few pixels and is never quite still', () => {
  const w = world({ goals: { 'stage-type': { x: 700, y: 400 } } })
  let c = run(createCrew(), w, 3)
  const [xs, ys]: number[][] = [[], []]
  c = run(c, w, 6, (k) => (xs.push(at(k, 'stage-type').x), ys.push(at(k, 'stage-type').y)))
  for (const v of [xs, ys]) {
    expect(Math.max(...v) - Math.min(...v)).toBeGreaterThan(1.5)
    expect(Math.max(...v) - Math.min(...v)).toBeLessThan(9)
  }
})

test('the tip turns to where it flies on a long flight, and only leans on a short one', () => {
  const turned = (from: number, to: number) => {
    const goals = (x: number) => world({ goals: { 'stage-camera': { x, y: 500 } } })
    let most = 0
    run(run(createCrew(), goals(from), 3), goals(to), 1.5, (c) => (most = Math.max(most, Math.abs(at(c, 'stage-camera').turn))))
    return most
  }
  expect(turned(1200, 200)).toBeGreaterThan(0.6)
  expect(turned(600, 480)).toBeLessThan(0.4)
})

test('they leave one by one, and the dock kicks back', () => {
  const left = new Map<string, number>()
  let kick = 0
  run(createCrew(), world({ goals: everyone((i) => ({ x: 200 + i * 60, y: 400 })) }), 0.6, (c, t) => {
    c.cursors.forEach((k) => !k.docked && !left.has(k.id) && left.set(k.id, t))
    kick = Math.min(kick, ...c.dock.map((d) => d.y))
  })
  expect(left.size).toBe(ids.length)
  expect(new Set(left.values()).size).toBeGreaterThan(6)
  expect(kick).toBeLessThan(-2)
})

test('a cursor on a moving goal keeps up with it', () => {
  const goals = (t: number) => ({ 'timeline-scenes': { x: 200 + 160 * t, y: 700 } }) as World['goals']
  let worst = 0
  run(createCrew(), (t) => world({ goals: goals(t) }), 5, (c, t) => {
    if (t > 2.5) worst = Math.max(worst, Math.abs(at(c, 'timeline-scenes').x - (200 + 160 * t)))
  })
  expect(worst).toBeLessThan(3)
})

test('two cursors of one member leave one dot and merge back into it', () => {
  const both = { 'timeline-type': { x: 300, y: 700 }, 'stage-type': { x: 700, y: 400 } }
  const starts: number[] = []
  const sizes: number[] = []
  let c = run(createCrew(), world({ goals: both }), 2, (k) => {
    for (const id of ['timeline-type', 'stage-type'] as const) if (!at(k, id).docked && at(k, id).age < 0.02) starts.push(apart(at(k, id), SEATS[2]))
  })
  expect(starts).toHaveLength(2)
  for (const s of starts) expect(s).toBeLessThan(25)
  expect(seat(c, 'type').size).toBeLessThan(0.05) // the seat is an empty ring
  expect(seat(c, 'light').size).toBeGreaterThan(0.9)
  c = run(c, world({ goals: { 'stage-type': both['stage-type'] } }), 2.5) // one of the two is back
  sizes.push(seat(c, 'type').size)
  c = run(c, world(), 3)
  sizes.push(seat(c, 'type').size)
  expect(sizes[0]).toBeGreaterThan(0.5)
  expect(sizes[0]).toBeLessThan(0.95)
  expect(sizes[1]).toBeCloseTo(1, 1)
})

test('a member that sends only one of its two leaves an empty seat', () => {
  const c = run(createCrew(), world({ goals: { 'stage-type': { x: 700, y: 400 } } }), 2)
  expect(seat(c, 'type').size).toBeLessThan(0.05)
})

test('a landing squashes the dot, opens a ring and pushes the neighbours aside', () => {
  let c = run(createCrew(), world({ goals: { 'stage-type': { x: 300, y: 600 } } }), 2)
  let landed = false
  let [push, big, rings] = [0, 0, 0]
  c = run(c, world(), 3, (k) => {
    landed ||= at(k, 'stage-type').docked
    if (!landed) return
    push = Math.max(push, Math.abs(seat(k, 'layout').x), Math.abs(seat(k, 'camera').x))
    big = Math.max(big, seat(k, 'type').size)
    rings = Math.max(rings, k.rings.length)
  })
  expect(landed).toBe(true)
  expect(push).toBeGreaterThan(1)
  expect(big).toBeGreaterThan(1.1)
  expect(rings).toBe(1)
  expect(settled(c)).toBe(true)
})

test('every cursor gets home: from any corner, stopped halfway, and after the window changed size', () => {
  for (const after of [0.05, 0.2, 0.35, 0.6, 1, 2.5])
    for (const pace of ['live', 'press', 'build'] as const) {
      const spots = everyone((i) => ({ x: (i * 397) % VIEW.w, y: 60 + ((i * 251) % 800) }))
      let c = run(createCrew(), world({ goals: spots, pace }), after)
      c = run(c, world({ pace }), 0.2)
      const small = { view: { w: 1000, h: 600 }, seats: SEATS.map((s) => ({ x: s.x - 440, y: s.y })) }
      c = run(c, world({ pace, ...small, pointer: { x: 690, y: 24 } }), 3)
      expect(c.cursors.filter((k) => !k.docked).map((k) => k.id), `${pace} ${after}`).toEqual([])
    }
})

test('called back to work on its way home, it turns round', () => {
  const w = world({ goals: { code: { x: 900, y: 300 } } })
  let c = run(createCrew(), w, 2)
  c = run(c, world(), 0.35)
  expect(at(c, 'code').docked).toBe(false)
  c = run(c, w, 2)
  expect(apart(at(c, 'code'), { x: 900, y: 300 })).toBeLessThan(6)
})

test('the motion is the same at 60 and 120 Hz, and no refresh rate makes it judder', () => {
  // They go home in the Frame after 1.5 s: a change between two Frames can only be seen at the next one.
  const film = (fps: number) => (t: number) => {
    const goals = t < 1.5 + 0.5 / fps ? everyone((i) => ({ x: 200 + i * 70 + 90 * t, y: 300 + i * 40 })) : {}
    return world({ goals, pointer: { x: 500, y: 420 } })
  }
  const trace = (fps: number) => {
    const seen: number[][] = []
    run(createCrew(), film(fps), 3, (c, t) => Math.abs(t * 60 - Math.round(t * 60)) < 1e-6 && seen.push(c.cursors.flatMap((k) => [k.x, k.y, k.turn, k.tag.x])), fps)
    return seen
  }
  const [a, b] = [trace(60), trace(120)]
  expect(b).toHaveLength(a.length)
  let worst = 0
  a.forEach((row, f) => row.forEach((v, i) => (worst = Math.max(worst, Math.abs(v - b[f][i])))))
  expect(worst).toBeLessThan(1)
  // At 144 Hz a Frame is not a whole number of steps: what is drawn (position plus the time left over) still moves evenly.
  const xs: number[] = []
  const target = (t: number) => world({ goals: { 'timeline-scenes': { x: 100 + 400 * t, y: 700 } } })
  run(createCrew(), target, 3, (c, t) => t > 2 && xs.push(at(c, 'timeline-scenes').x + at(c, 'timeline-scenes').vx * c.rest), 144)
  const moves = xs.slice(1).map((x, i) => x - xs[i])
  expect(Math.max(...moves) - Math.min(...moves)).toBeLessThan(0.2)
})

test('name tags stay inside the window, wherever the cursor is', () => {
  const corners = [[2, 2], [1438, 2], [1438, 898], [2, 898], [1438, 450], [700, 898]]
  let c = createCrew()
  for (const [x, y] of [...corners, ...[...corners].reverse()])
    c = run(c, world({ goals: everyone(() => ({ x, y })) }), 0.7, (k) => {
      for (const cur of k.cursors) {
        if (cur.docked) continue
        const b = tagBox(cur, 48, VIEW)
        // The four corners of the turned tag
        for (const [u, v] of [[b.left, 0], [b.left + 48, 0], [b.left, 18], [b.left + 48, 18]]) {
          const px = b.x + u * Math.cos(b.turn) - v * Math.sin(b.turn)
          const py = b.y + u * Math.sin(b.turn) + v * Math.cos(b.turn)
          expect(px).toBeGreaterThanOrEqual(0)
          expect(px).toBeLessThanOrEqual(VIEW.w)
          expect(py).toBeGreaterThanOrEqual(0)
          expect(py).toBeLessThanOrEqual(VIEW.h)
        }
      }
    })
  expect(at(c, 'code').side).toBeGreaterThan(0.9) // at the left edge the tag hangs on the right
})

test('the name tag flips to the left of its arrow near the right edge', () => {
  const c = run(createCrew(), world({ goals: { code: { x: 1430, y: 400 } } }), 2)
  expect(tagBox(at(c, 'code'), 48, VIEW).x).toBeLessThan(at(c, 'code').x)
})

test('the name tag swings behind the arrow, never far from it', () => {
  let c = run(createCrew(), world({ goals: { code: { x: 300, y: 400 } } }), 2)
  let far = 0
  c = run(c, world({ goals: { code: { x: 1100, y: 500 } } }), 1.5, (k) => {
    const cur = at(k, 'code')
    far = Math.max(far, Math.hypot(cur.tag.x - cur.x - 11 * cur.side, cur.tag.y - cur.y - 13))
  })
  expect(far).toBeGreaterThan(6)
  expect(far).toBeLessThan(26)
})

test('cursors move out of the way of the pointer and of each other', () => {
  const spot = { x: 700, y: 400 }
  const one = run(createCrew(), world({ goals: { 'stage-type': spot }, pointer: { x: 698, y: 397 } }), 3)
  expect(apart(at(one, 'stage-type'), { x: 698, y: 397 })).toBeGreaterThan(40)
  const two = run(createCrew(), world({ goals: { 'stage-type': spot, 'stage-light': { x: 703, y: 402 } } }), 3)
  expect(apart(at(two, 'stage-type'), at(two, 'stage-light'))).toBeGreaterThan(20)
})

test('one that has come to its place stays on it, also with another 45 px away, as in a small picture', () => {
  const goals: World['goals'] = { 'stage-camera': { x: 670, y: 60 }, 'stage-layout': { x: 700, y: 94 } }
  let c = run(createCrew(), world({ goals }), 3)
  let [sum, n] = [{ x: 0, y: 0 }, 0]
  c = run(c, world({ goals }), 8, (k) => (n++, (sum = { x: sum.x + at(k, 'stage-camera').x, y: sum.y + at(k, 'stage-camera').y })))
  expect(apart({ x: sum.x / n, y: sum.y / n }, goals['stage-camera']!)).toBeLessThan(4) // what counts as on its thing
})

test('it grabs a clip, pulls its edge in strokes at its own rhythm, and lets go', () => {
  const edge = { x: 600, y: 700 }
  const goals = (clip: string | null) => ({ 'timeline-type': { ...edge, clip }, 'timeline-camera': { ...edge, y: 720, clip } }) as World['goals']
  const loose = run(createCrew(), world({ goals: goals(null), pace: 'build' }), 2)
  expect(at(loose, 'timeline-type').x - edge.x).toBeGreaterThan(15) // floats ahead with nothing to hold
  let back = 99
  const pulls: Record<string, number[]> = { type: [], camera: [] }
  const held = run(loose, world({ goals: goals('a'), pace: 'build' }), 3, (c, t) => {
    if (t < 0.25) back = Math.min(back, at(c, 'timeline-type').x - edge.x)
    if (t < 0.5) return
    pulls.type.push(at(c, 'timeline-type').x - edge.x)
    pulls.camera.push(at(c, 'timeline-camera').x - edge.x)
  })
  expect(back).toBeLessThan(3)
  const peaks = (v: number[]) => v.filter((x, i) => i > 0 && i < v.length - 1 && x > v[i - 1] && x >= v[i + 1] && x > 10).length
  expect(peaks(pulls.type)).toBeGreaterThanOrEqual(3)
  expect(Math.max(...pulls.type)).toBeLessThan(32)
  expect(Math.abs(pulls.type.reduce((s, x, i) => s + Math.abs(x - pulls.camera[i]), 0) / pulls.type.length)).toBeGreaterThan(1.5)
  const free = step(held, world({ goals: goals(null), pace: 'build' }), 1 / 60)
  expect(at(free, 'timeline-type').vx).toBeGreaterThan(at(held, 'timeline-type').vx + 100)
})

test('a tap dips the arrow, opens a ring and throws a few sparks that die out', () => {
  const w = world({ goals: { 'stage-type': { x: 700, y: 400 } } })
  let c = tap(run(createCrew(), w, 2), 'stage-type')
  expect(c.rings).toHaveLength(1)
  expect(c.sparks).toHaveLength(6)
  let dip = 0
  c = run(c, w, 0.6, (k) => (dip = Math.max(dip, at(k, 'stage-type').press)))
  expect(dip).toBeGreaterThan(0.1)
  expect([c.rings.length, c.sparks.length]).toEqual([0, 0])
  expect(tap(createCrew(), 'stage-type').rings).toHaveLength(0) // nobody there to tap
})

test('with reduced motion a cursor appears in place, follows its goal and disappears in place', () => {
  const goal = { x: 300, y: 500 }
  const still = (goals: World['goals']) => world({ still: true, goals })
  const off = (k: { x: number; y: number }, x: number) => apart(k, { x, y: 500 })
  let c = run(createCrew(), still({ 'stage-type': goal }), 0.5, (k) => {
    expect(off(at(k, 'stage-type'), 300)).toBe(0)
    expect(at(k, 'stage-type').turn).toBe(0)
    expect(k.dock.every((d) => d.x === 0 && d.y === 0)).toBe(true)
  })
  expect(at(c, 'stage-type').shown).toBe(1)
  c = step(c, still({ 'stage-type': { x: 900, y: 500 } }), 1 / 60)
  expect(off(at(c, 'stage-type'), 900)).toBe(0)
  c = run(c, still({}), 0.5, (k) => !at(k, 'stage-type').docked && expect(off(at(k, 'stage-type'), 900)).toBe(0))
  expect(at(c, 'stage-type').docked).toBe(true)
  expect(settled(c)).toBe(true)
})

test('reduced motion turned on or off mid-flight loses nobody', () => {
  const goals = everyone((i) => ({ x: 200 + i * 70, y: 500 }))
  let c = run(createCrew(), world({ goals }), 0.4)
  c = run(c, world({ goals, still: true }), 0.5)
  c = run(c, world({ goals }), 1)
  c = run(c, world(), 3)
  expect(c.cursors.every((k) => k.docked)).toBe(true)
})

test('docked dots hop now and then and lean to a near pointer', () => {
  let hop = 0
  run(createCrew(), world(), 8, (c) => (hop = Math.max(hop, ...c.dock.map((d) => Math.abs(d.y)))))
  expect(hop).toBeGreaterThan(2)
  const c = run(createCrew(), world({ pointer: { x: SEATS[7].x + 30, y: 30 } }), 1)
  expect(seat(c, 'review').x).toBeGreaterThan(1)
})

test('step and tap leave the state they are given alone', () => {
  const freeze = <T>(o: T): T => {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) Object.values(Object.freeze(o)).forEach(freeze)
    return o
  }
  const w = world({ goals: everyone((i) => ({ x: 200 + i * 60, y: 400 })) })
  let c = createCrew()
  for (let i = 0; i < 90; i++) c = step(freeze(tap(freeze(c), 'code')), i < 60 ? w : world(), 1 / 60)
  expect(c.time).toBeCloseTo(1.5)
})

test('a tag stays left of the edge its goal names, and over its arrow when asked to (#118)', () => {
  const goal = { x: 700, y: 400 }
  const free = at(run(createCrew(), world({ goals: { 'timeline-scenes': goal } }), 3), 'timeline-scenes')
  const kept = at(run(createCrew(), world({ goals: { 'timeline-scenes': { ...goal, edge: 740, above: true } } }), 3), 'timeline-scenes')
  expect(tagBox(free, 48, VIEW).x + tagBox(free, 48, VIEW).left + 48).toBeGreaterThan(740)
  const box = tagBox(kept, 48, VIEW)
  expect(box.x + box.left + 48).toBeLessThan(740)
  expect(box.y).toBeLessThan(kept.y - 18)
})
