import { expect, test } from 'vitest'
import { changesOf, type FilmNow, type PartNow, type StripNow } from './changes'
import { boxOf } from './load'
import { createCrew, CURSORS, MEMBERS, step, tap, type CursorId } from './motion'
import { scrollFor, type Span } from './reveal'
import { blend, createShow, plan, typing, type Places, type Shown, type Thing } from './show'

// A save carried out by the Crew (#118), without a window: a Timeline of 100 px a second at 0, 600, and a Stage of 960 x 540 at 200, 40.

const strip = (key: string, start: number, end: number): StripNow => ({ key, file: `scenes/${key}.html`, start, end })
const part = (key: string, from: number, to: number, more: Partial<PartNow> = {}): PartNow => ({ key, strip: 'a', file: 'scenes/a.html', id: key, lane: 'type', label: key, from, to, ...more })
const film = (strips: StripNow[], parts: PartNow[] = []): FilmNow => ({ strips, parts, sounds: [] })
const rows = { strip: [0, 40], layout: [50, 70], type: [80, 100], camera: [110, 130], light: [140, 160], sound: [170, 190] } as const
const things = (f: FilmNow): Thing[] => [
  ...f.strips.map((s): Thing => ({ key: s.key, lane: 'strip', label: s.key, box: { l: s.start * 100, r: s.end * 100, t: rows.strip[0], b: rows.strip[1] } })),
  ...f.parts.map((p): Thing => {
    const at = f.strips.find((s) => s.key === p.strip)!.start
    return { key: p.key, lane: p.lane, label: p.label, strip: p.strip, box: { l: (at + p.from) * 100, r: (at + p.to) * 100, t: rows[p.lane][0], b: rows[p.lane][1] } }
  }),
]

function theatre({ still = false, shown = false, high = 0, may = true } = {}) {
  let [top, scrolls] = [0, 0]
  let crew = createCrew()
  let now: Thing[] = []
  let parts: PartNow[] = []
  const seats = MEMBERS.map((_, i) => ({ x: 1100 + i * 16, y: 20 }))
  const cursor = (id: CursorId) => crew.cursors[CURSORS.findIndex((c) => c.id === id)]
  const at: Places = {
    track: () => ({ x: 0, y: 600 }),
    thing: (key) => now.find((t) => t.key === key),
    stage: () => (shown ? { x: 200, y: 40, k: 0.5, w: 960, h: 540 } : null),
    shown: (key): Shown | undefined => {
      const p = shown && parts.find((q) => q.key === key)
      return p ? { part: p, live: true } : undefined
    },
    tile: () => ({ l: 20, r: 100, t: 300, b: 345 }),
    swatch: () => undefined,
    seat: (id) => seats[CURSORS.find((c) => c.id === id)!.member],
    cursor: (id) => (cursor(id).docked ? null : cursor(id)),
    load: (name) => crew.loads[name],
    tap: (id, power, mark) => void (crew = tap(crew, id, power, mark)),
    still: () => still,
    // A Timeline that shows only `high` px of its rows
    ...(high && { rows: { view: () => ({ t: top, b: top + high }), may: () => may, show: (rows: readonly Span[]) => void ((top += scrollFor(rows, { t: top, b: top + high })), scrolls++) } }),
  }
  const show = createShow(at)
  return {
    show,
    cursor,
    scrolled: () => ({ top, scrolls }),
    load: (name: string) => crew.loads[name],
    save(before: FilmNow, after: FilmNow, toured?: ReadonlySet<string>, drew?: () => boolean) {
      const was = new Map(things(before).map((t) => [t.key, t]))
      now = things(after)
      parts = after.parts
      return show.save(before, after, changesOf(before, after, drew), was, now, toured)
    },
    /** Frames until it is over. Returns how many seconds that took. */
    run(most = 12, seen: (t: number) => void = () => {}) {
      let t = 0
      while (t < most && !show.over) {
        const goals = show.step(1 / 60)
        crew = step(crew, { goals, seats, pointer: null, view: { w: 1440, h: 900 }, pace: 'live', still, tags: MEMBERS.map(() => 48), loads: show.loads() }, 1 / 60)
        seen((t += 1 / 60))
      }
      return t
    },
    /** The same on a computer that draws so many pictures a second, `stall` seconds late with one of them: the seconds on the wall. */
    watch(fps: number, stall = 0, seen: () => void = () => {}) {
      let t = 0
      for (let n = 0; t < 30 && !show.over; n++) {
        const real = 1 / fps + (n === 15 ? stall : 0)
        const seconds = Math.min(0.05, real) // as crew-ui.ts has it
        const goals = show.step(seconds, real)
        crew = step(crew, { goals, seats, pointer: null, view: { w: 1440, h: 900 }, pace: 'live', still, tags: MEMBERS.map(() => 48), loads: show.loads() }, seconds)
        seen()
        t += real
      }
      return t
    },
  }
}

test('a Scene that changed places is taken there by the scenes cursor, and ends exactly in its place', () => {
  const s = theatre()
  const [a, b] = [film([strip('a', 0, 3), strip('b', 3, 5), strip('c', 5, 7)]), film([strip('c', 0, 2), strip('a', 2, 5), strip('b', 5, 7)])]
  expect(s.save(a, b).told).toEqual(['Moved “c”'])
  let [held, last] = [0, NaN]
  let jump = 0
  const took = s.run(12, () => {
    const load = s.load('c')
    if (!load) return
    const x = boxOf(load).l
    if (s.show.drawn.get('c')?.goal.way === 'hand') held = Math.max(held, Math.abs(s.cursor('timeline-scenes').x - x))
    if (Number.isFinite(last)) jump = Math.max(jump, Math.abs(x - last))
    last = x
  })
  expect(held).toBeGreaterThan(5)
  expect(held).toBeLessThan(260) // in the hand all the way
  expect(jump).toBeLessThan(60) // px in a Frame: it never leaps
  expect(Math.abs(last)).toBeLessThan(1)
  expect(took).toBeLessThan(6)
  expect(s.show.drawn.size).toBe(0)
})

test('a clip starts where it was seen, not where it is going', () => {
  const s = theatre()
  s.save(film([strip('a', 0, 5)], [part('one', 0, 1)]), film([strip('a', 0, 5)], [part('one', 2, 3)]))
  expect(s.show.loads().one).toMatchObject({ from: { l: 0, r: 100 }, rest: { l: 200, r: 300 }, way: 'wait' })
})

test('a new length is pulled by its end', () => {
  const s = theatre()
  s.save(film([strip('a', 0, 5)], [part('one', 0, 1)]), film([strip('a', 0, 5)], [part('one', 0, 3)]))
  let other = 0
  s.run(12, () => {
    const load = s.load('one')
    if (load) other = Math.max(other, Math.abs(load.l.x))
  })
  expect(other).toBeLessThan(1) // the end nobody holds stays
  expect(s.show.over).toBe(true)
})

test('new words are typed in the picture and on the clip, then the film has its own again', () => {
  const s = theatre({ shown: true })
  const words = (text: string) => part('one', 0, 3, { label: text, values: { x: 100, y: 100, w: 600, h: 120, text } })
  s.save(film([strip('a', 0, 5)], [words('First pour')]), film([strip('a', 0, 5)], [words('First light')]))
  const seen = new Set<unknown>()
  expect(s.run(12, () => seen.add(s.show.values.get('one')?.now.text))).toBeLessThan(5)
  expect(seen).toContain('First pour')
  expect(seen).toContain('First ')
  expect(seen).toContain('First light')
  expect(s.show.values.size).toBe(0)
  expect(s.show.labels.size).toBe(0)
})

test('a piece of the picture is taken to its new place and grows on the way, a colour soaks in, and both end soon', () => {
  const s = theatre({ shown: true })
  const at = (x: number, w: number, color: string) => film([strip('a', 0, 5)], [part('one', 0, 3, { lane: 'layout', values: { x, y: 100, w, h: 120, color } })])
  s.save(at(100, 200, '#000000'), at(900, 400, '#ffffff'))
  const seen: { x: number; w: number; color?: string }[] = []
  const took = s.run(12, () => {
    s.show.pictureOf('one', { x: 100, y: 100, w: 200, h: 120 }, { x: 900, y: 100, w: 400, h: 120 })
    const now = s.show.values.get('one')?.now
    if (now) seen.push(now as never), (seen[seen.length - 1] = { ...seen.at(-1)! })
  })
  expect(took).toBeLessThan(6)
  expect(seen[0]).toMatchObject({ x: 100, w: 200, color: '#000000' })
  expect(seen.some((v) => v.x > 300 && v.x < 700 && v.w > 210 && v.w < 390)).toBe(true)
  expect(seen.some((v) => v.color && !['#000000', '#ffffff'].includes(v.color))).toBe(true)
  expect(s.show.over).toBe(true)
})

test('a Scene taken out leaves in the hand, and the ones after it move up', () => {
  const s = theatre()
  s.save(film([strip('a', 0, 3), strip('b', 3, 5), strip('c', 5, 7)]), film([strip('a', 0, 3), strip('c', 3, 5)]))
  expect([...s.show.drawn.keys()].sort()).toEqual(['c', 'gone b'])
  expect(s.run()).toBeLessThan(6)
  expect(s.show.over).toBe(true)
})

test('a Scene taken out while another is still set down: both are done soon', () => {
  for (const between of [0.2, 0.7, 1.4, 2.1, 2.8]) {
    const s = theatre()
    const inside = (key: string) => ['1', '2'].map((n) => part(`${key}${n}`, 0, 1, { strip: key, file: `scenes/${key}.html` }))
    const one = film([strip('a', 0, 3), strip('b', 3, 5), strip('c', 5, 7)], ['a', 'b', 'c'].flatMap(inside))
    const two = film([...one.strips, strip('d', 7, 9)], [...one.parts, ...inside('d')])
    s.save(one, two)
    s.run(between)
    s.save(two, film([strip('a', 0, 3), strip('c', 3, 5), strip('d', 5, 7)], ['a', 'c', 'd'].flatMap(inside)))
    const took = s.run()
    expect([between, took < 6.5, [...s.show.drawn.keys()]]).toEqual([between, true, []])
  }
})

test('a new Scene comes from its tile, and its Parts open once it lies there', () => {
  const s = theatre()
  const b = part('two', 0, 1, { strip: 'b', file: 'scenes/b.html' })
  s.save(film([strip('a', 0, 3)]), film([strip('a', 0, 3), strip('b', 3, 5)], [b]))
  expect(s.show.loads().b.from).toEqual({ l: 20, r: 100, t: -300, b: -255 })
  let early = 0
  s.run(12, () => {
    if (s.show.drawn.get('b')?.goal.way === 'hand') early = Math.max(early, s.load('two')?.open.x ?? 0)
  })
  expect(early).toBeLessThan(0.01)
  expect(s.show.over).toBe(true)
})

/** Which hands had something in them, how many at once at most, and what each carried. */
function hands(s: ReturnType<typeof theatre>, most = 20) {
  const carried = new Map<string, Set<string>>()
  let together = 0
  const took = s.run(most, () => {
    const now = [...s.show.drawn].filter(([, d]) => d.goal.way === 'hand')
    for (const [key, d] of now) carried.set(d.goal.by!, (carried.get(d.goal.by!) ?? new Set()).add(key))
    together = Math.max(together, new Set(now.map(([, d]) => d.goal.by)).size)
  })
  return { carried, together, took, all: [...carried.values()].flatMap((k) => [...k]) }
}
const LANES = ['type', 'layout', 'type', 'camera', 'type', 'light'] as const
const inside = (n: number) => Array.from({ length: n }, (_, i) => part(`p${i}`, i * 0.5, i * 0.5 + 3, { lane: LANES[i % 6] }))

test('a save with many changes has many hands at once: every Part is carried, and only the first are read out', () => {
  const s = theatre()
  const many = (by: number) => film([strip('a', 0, 12)], Array.from({ length: 30 }, (_, i) => part(`p${i}`, (i % 10) + by, (i % 10) + 0.6 + by, { lane: (['type', 'layout', 'camera'] as const)[i % 3] })))
  const { told, more } = s.save(many(0), many(0.3))
  expect(told).toHaveLength(6)
  expect(more).toBe(24)
  const { all, together, took } = hands(s)
  expect(new Set(all).size).toBe(30)
  expect(together).toBeGreaterThanOrEqual(4)
  expect(took).toBeLessThan(12)
  expect(s.show.over).toBe(true)
})

test('the Parts of a new Scene are drawn out by hand once it lies there, several at once', () => {
  const s = theatre()
  s.save(film([]), film([strip('a', 0, 14)], inside(19)))
  let early = 0
  let together = 0
  const by = new Set<string>()
  const keys = new Set<string>()
  const took = s.run(20, () => {
    const now = [...s.show.drawn].filter(([key, d]) => d.goal.way === 'hand' && key !== 'a')
    if (!s.show.landed('a')) early += now.length
    now.forEach(([key, d]) => (keys.add(key), by.add(d.goal.by!)))
    together = Math.max(together, now.length)
  })
  expect(early).toBe(0)
  expect(keys.size).toBe(19)
  expect(by.size).toBeGreaterThanOrEqual(7)
  expect(together).toBeGreaterThanOrEqual(4)
  expect(took).toBeLessThan(12)
  expect(s.show.over).toBe(true)
})

test('a press where one thing is carried drops that one alone; the others go on', () => {
  const s = theatre()
  const at = (by: number) => film([strip('a', 0, 12)], [part('one', by, by + 1), part('two', by, by + 1, { lane: 'layout' })])
  s.save(at(0), at(6))
  while (s.show.drawn.get('one')?.goal.way !== 'hand') s.run(1 / 60)
  s.show.drop('one')
  expect(s.show.drawn.has('one')).toBe(false)
  expect(s.show.over).toBe(false)
  expect(hands(s).all).toEqual(['two'])
  expect(s.show.over).toBe(true)
})

test('what the Timeline is zoomed to in the middle of it, each clip ends in its place there', () => {
  const s = theatre()
  const at = (by: number) => film([strip('a', 0, 9)], [part('one', by, by + 1), part('two', by, by + 1, { lane: 'layout' })])
  s.save(at(0), at(4))
  s.run(0.1)
  s.show.laid(things(at(4)).map((t) => ({ ...t, box: { ...t.box, l: t.box.l * 2, r: t.box.r * 2 } })), 2)
  expect(s.show.loads().two).toMatchObject({ rest: { l: 800, r: 1000 } })
  let last = 0
  s.run(12, () => (last = s.load('two')?.l.x ?? last))
  expect(last).toBeCloseTo(800, 0)
})

test('a Part whose drawing is new has its frame pulled open over it, by the hand of its kind', () => {
  const s = theatre({ shown: true })
  const f = film([strip('a', 0, 5)], [part('cup', 0, 3, { lane: 'layout', box: { x: 100, y: 100, w: 600, h: 300 } }), part('sky', 0, 3, { lane: 'light' })])
  expect(s.save(f, f, undefined, () => true).told).toEqual(['Drew “cup”', 'Drew “sky”'])
  const wide: number[] = []
  s.run(12, () => {
    const load = s.load('piece cup')
    if (load && s.show.drawn.get('piece cup')?.goal.way === 'hand') wide.push(load.r.x - load.l.x)
  })
  expect(wide[0]).toBeLessThan(40)
  expect(wide.at(-1)).toBeGreaterThan(260)
  expect(s.show.over).toBe(true)
})

test('many drawings are placed in the picture by several hands at once, and a picture that goes takes them all along', () => {
  const s = theatre({ shown: true })
  const cups = Array.from({ length: 6 }, (_, i) => part(`cup ${i}`, 0, 3, { lane: 'layout', box: { x: 100 + 90 * i, y: 100 + 60 * i, w: 300, h: 200 } }))
  const f = film([strip('a', 0, 5)], cups)
  const inHand = () => [...s.show.drawn].filter(([name, d]) => name.startsWith('piece ') && d.goal.way === 'hand').length
  s.save(f, f, undefined, () => true)
  let most = 0
  for (let i = 0; i < 180 && most < 3; i++) (s.run(1 / 60), (most = Math.max(most, inHand())))
  expect(most).toBeGreaterThanOrEqual(3)
  s.show.leavePicture()
  s.run(3)
  expect([inHand(), s.show.over]).toEqual([0, true])
})

test('a new save in the middle takes over from where things are', () => {
  const s = theatre()
  const at = (from: number) => film([strip('a', 0, 9)], [part('one', from, from + 1)])
  s.save(at(0), at(4))
  s.run(1.5)
  const was = s.load('one').l.x
  s.save(at(4), at(7))
  s.run(1 / 60)
  expect(Math.abs(s.load('one').l.x - was)).toBeLessThan(25)
  expect(s.show.loads().one.rest.l).toBe(700)
  let last = 0
  s.run(12, () => (last = s.load('one')?.l.x ?? last))
  expect(last).toBeCloseTo(700, 0)
})

test('ended early, nothing is left of it', () => {
  const s = theatre()
  s.save(film([strip('a', 0, 5)], [part('one', 0, 1)]), film([strip('a', 0, 5)], [part('one', 2, 3)]))
  s.run(0.5)
  s.show.end()
  expect(s.show.over).toBe(true)
  expect(s.show.loads()).toEqual({})
})

test('with reduced motion nothing is put back: who did what stands there for a moment', () => {
  const s = theatre({ still: true })
  s.save(film([strip('a', 0, 5)], [part('one', 0, 1)]), film([strip('a', 0, 5)], [part('one', 2, 3)]))
  expect(s.show.drawn.size).toBe(0)
  s.run(0.5)
  expect(s.show.says()).toEqual({ 'timeline-type': 'moving “one”' })
  expect(s.cursor('timeline-type')).toMatchObject({ x: 260, y: 690 })
})

test('the plan names each change once, in plain words', () => {
  const [a, b] = [film([strip('a', 0, 5)], [part('one', 0, 1, { color: '#ff0000' })]), film([strip('a', 0, 5)], [part('one', 0, 2, { color: '#00ff00' })])]
  expect(plan(changesOf(a, b), a, b, () => false).acts.map((x) => [x.id, x.says, x.told])).toEqual([
    ['timeline-type', 'making “one” longer', 'Made “one” longer'],
    ['stage-light', 'changing the colour', 'Changed the colour of “one”'],
  ])
})

test('typing goes back to where the words part, and never takes long', () => {
  expect(typing('cat', 'cup')).toEqual(['ca', 'c', 'cu', 'cup'])
  expect(typing('', 'x'.repeat(500)).length).toBeLessThan(27)
  expect(typing('same', 'same')).toEqual(['same'])
})

test('a colour on its way passes between the two', () => {
  expect(blend('#000000', '#ffffff', 0.5)).toBe('#808080')
  expect(blend('#fff', '#000000', 1)).toBe('#000000')
})

// On a slow computer (#118)
const [here, there] = [film([strip('a', 0, 3), strip('b', 3, 5), strip('c', 5, 7)]), film([strip('c', 0, 2), strip('a', 2, 5), strip('b', 5, 7)])]
const watched = (fps: number) => {
  const s = theatre()
  s.save(here, there)
  return s.watch(fps)
}

test('a computer that cannot keep up shows what is true about a second later than one that can, at the latest', () => {
  const full = watched(60)
  expect(full).toBeGreaterThan(1)
  for (const fps of [20, 10, 5, 2]) expect(watched(fps), `${fps} pictures a second`).toBeLessThan(full + 1.6)
  expect(watched(20)).toBeCloseTo(full, 0) // it keeps up: not cut short
})

test('one stall, however long, neither ends a show nor makes it leap', () => {
  const [s, calm] = [theatre(), theatre()]
  const ways: number[][] = [[], []]
  ;[s, calm].forEach((it, i) => {
    it.save(here, there)
    it.watch(20, i ? 0 : 4, () => {
      const load = it.load('c')
      if (load) ways[i].push(boxOf(load).l)
    })
  })
  expect(ways[0].length).toBeGreaterThan(20)
  expect(ways[0]).toEqual(ways[1])
})

test('after a show that was too slow the next is short, until one gets to its end again', () => {
  const s = theatre()
  const next = (fps: number, back = false) => {
    s.save(...(back ? ([there, here] as const) : ([here, there] as const)))
    return s.watch(fps)
  }
  const first = next(10)
  const second = next(10, true)
  expect(second).toBeLessThan(0.8)
  expect(second).toBeLessThan(first / 2)
  expect(next(60)).toBeGreaterThan(1) // it keeps up again, and is seen whole
  expect(next(10, true)).toBeCloseTo(first, 0)
})

test('the Parts of a Scene that is gone through wait for their turn, however long the way is, then all is as the film has it', () => {
  const s = theatre()
  s.save(film([]), film([strip('a', 0, 5)], [part('one', 0, 2), part('two', 1, 4)]), new Set(['a']))
  expect(s.show.landed('a')).toBe(false)
  s.run(14)
  expect(s.show.landed('a')).toBe(true)
  expect(s.show.over).toBe(false)
  expect(['one', 'two'].map((k) => s.load(k).open.x)).toEqual([0, 0])
  s.show.open(['one'])
  s.run(3) // its hand comes from the dock
  expect(s.show.drawn.has('two')).toBe(true)
  expect(s.show.drawn.has('one')).toBe(false) // it lies there
  s.show.open()
  expect(s.run(4)).toBeLessThan(3)
  expect(s.show.over).toBe(true)
})

// Of a Timeline that is too low for its rows only some show: nobody works where that cannot be seen
const many = film([strip('a', 0, 9)], (['layout', 'light', 'layout', 'light', 'type', 'light'] as const).map((lane, i) => part(`p${i}`, i, i + 1, { lane })))
const none = film([strip('a', 0, 9)])
const working = (s: ReturnType<typeof theatre>, high: number, seen = new Set<CursorId>()) => () => {
  const { top } = s.scrolled()
  for (const [id, goal] of Object.entries(s.show.step(0)) as [CursorId, { y: number } | null][]) {
    if (!goal) continue
    seen.add(id)
    expect(goal.y - 600, id).toBeGreaterThanOrEqual(top)
    expect(goal.y - 600, id).toBeLessThanOrEqual(top + high)
  }
}
test('hands work in the rows that show, then the Timeline scrolls once to those that wait', () => {
  const s = theatre({ high: 105 })
  const seen = new Set<CursorId>()
  s.save(none, many)
  s.run(20, working(s, 105, seen))
  expect(seen).toContain('timeline-layout')
  expect(seen).toContain('timeline-light')
  expect(s.scrolled().scrolls).toBe(1)
  expect(s.show.over).toBe(true)
})

test('where the user has scrolled it stays: what is out of view is in its place without a hand', () => {
  const s = theatre({ high: 105, may: false })
  const seen = new Set<CursorId>()
  s.save(none, many)
  s.run(20, working(s, 105, seen))
  expect([...seen].some((id) => id.endsWith('light'))).toBe(false)
  expect(seen).toContain('timeline-layout')
  expect(s.scrolled()).toEqual({ top: 0, scrolls: 0 })
  expect(s.show.over).toBe(true)
})

test('Parts that keep coming in one row do not keep the others waiting, and the Timeline does not jump back and forth', () => {
  const s = theatre({ high: 105 })
  const lanes = ['layout', 'light'] as const
  const all = Array.from({ length: 24 }, (_, i) => part(`p${i}`, i / 3, i / 3 + 1, { lane: lanes[i % 2] }))
  const lights = new Set<string>()
  let was = none
  for (let n = 1; n <= all.length; n++) {
    const now = film([strip('a', 0, 9)], all.slice(0, n))
    s.save(was, now)
    was = now
    s.run(0.6, () => { for (const [id, words] of Object.entries(s.show.says())) if (id.endsWith('light')) lights.add(words!) })
  }
  const seconds = 24 * 0.6 + s.run(20)
  expect(lights.size).toBeGreaterThan(2)
  expect(s.scrolled().scrolls).toBeGreaterThan(1)
  expect(s.scrolled().scrolls).toBeLessThanOrEqual(Math.ceil(seconds / 2.5))
  expect(s.show.over).toBe(true)
})

test('a Part that reaches out of the picture is drawn by a hand that stays in it', () => {
  const s = theatre({ shown: true })
  const big = film([strip('a', 0, 3)], [part('p', 0, 3, { lane: 'layout', values: { x: 1500, y: 800, w: 900, h: 700 } })]) // of a Stage of 1920 x 1080
  s.save(big, big, undefined, () => true)
  let seen = 0
  s.run(12, () => {
    for (const goal of Object.values(s.show.step(0))) if (goal) (seen++, expect(goal.x).toBeLessThanOrEqual(200 + 960), expect(goal.y).toBeLessThanOrEqual(40 + 540))
  })
  expect(seen).toBeGreaterThan(20)
  expect(s.show.over).toBe(true)
})
