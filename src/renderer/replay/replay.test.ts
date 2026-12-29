import { expect, test } from 'vitest'
import type { FilmPart, PartLane } from '../viewer/parts'
import { planReplay, PLAY_AT, replayAt, tapsIn, type Film, type Show } from './replay'

// A replay is a pure function of the film's Parts and the seconds since the key (#78). Times below are worked out by hand
// from the approved steps: press 0.55 s, build 6.2 s, a rest of 0.25 s, back 0.6 s.
const BUILD = 0.55
const BUILT = 6.75
const BACK = 7

const part = (lane: PartLane, start: number, end: number, more: Partial<FilmPart> = {}): FilmPart => ({
  lane, label: `${lane} ${start}`, from: start, to: end, start, end, file: 'a.html', scene: 0, firstFrame: 0, endFrame: 1, begins: true, ...more,
})
const film = (more: Partial<Film> = {}): Film => ({
  size: { w: 1000, h: 500 },
  duration: 10,
  scenes: [{ file: 'a.html', start: 0, end: 4 }, { file: 'b.html', start: 4, end: 10 }],
  parts: [
    part('type', 0.5, 3, { box: { x: 100, y: 100, w: 200, h: 100 } }),
    part('camera', 0, 2),
    part('layout', 5, 9, { scene: 1, file: 'b.html', box: { x: 600, y: 200, w: 200, h: 100 } }),
    part('light', 4, 10, { scene: 1, file: 'b.html', color: '#f0a726' }),
  ],
  sounds: [{ start: 0, end: 10, peaks: [0.2, 1, 0.4, 0.8] }],
  ...more,
})
const at = (s: number, f = film(), still = false) => replayAt(planReplay(f, still), s)
/** Every 60th of a second of the replay, up to the play step. */
const run = (f = film(), still = false) => {
  const plan = planReplay(f, still)
  return Array.from({ length: Math.ceil(PLAY_AT * 60) }, (_, i) => ({ s: i / 60, ...replayAt(plan, i / 60) }))
}
const there = (show: Show) => show.clips.filter(Boolean).length

test('press, build, a short rest and back: 7.6 s, whatever the length of the film', () => {
  for (const f of [film(), film({ duration: 0.5, scenes: [{ file: 'a.html', start: 0, end: 0.5 }], parts: [] }), film({ duration: 900, scenes: [{ file: 'a.html', start: 0, end: 900 }], parts: [] })]) {
    expect(PLAY_AT).toBeCloseTo(7.6)
    expect([0, 0.5, 0.6, 6.9, 7.1, 7.7].map((s) => at(s, f).step)).toEqual(['press', 'press', 'build', 'build', 'back', 'play'])
    expect(at(0.5, f).time).toBe(0)
    expect(at(BUILT, f).time).toBeCloseTo(f.duration)
    expect(at(PLAY_AT, f).time).toBeCloseTo(0)
  }
  expect(at(PLAY_AT + 3).time).toBeCloseTo(3) // then the film plays at its own speed
})

test('the same moment always looks the same, whichever moment was asked before', () => {
  const plan = planReplay(film())
  const one = replayAt(plan, 3)
  replayAt(plan, 7.2)
  replayAt(plan, 0.1)
  expect(replayAt(plan, 3)).toEqual(one)
})

test('the playhead only moves on during the build, and the Timeline fills behind it', () => {
  const shows = run().filter((f) => f.step === 'build')
  for (const [i, f] of shows.entries()) {
    if (i) expect(f.time).toBeGreaterThanOrEqual(shows[i - 1].time)
    for (const c of f.clips) if (c) expect(c.to).toBeLessThanOrEqual(f.time + 1e-9)
  }
  expect(there(at(0.5))).toBe(0)
  expect(there(at(BUILT))).toBe(6) // two Scenes, four Parts
  expect(at(BUILT).clips.map((c) => +c!.to.toFixed(6))).toEqual([4, 10, 3, 2, 9, 10])
})

test('a clip springs open when it is grabbed: small, past its height, then at rest', () => {
  const open = run().map((f) => f.clips[2]?.open).filter((x) => x !== undefined)
  expect(open[0]).toBeLessThan(0.5)
  expect(Math.max(...open)).toBeGreaterThan(1.05)
  expect(open.at(-1)).toBeCloseTo(1, 3)
})

test('a finished clip catches the light once, for 0.42 s', () => {
  const glints = run().map((f) => f.clips[3]?.glint ?? null)
  const lit = glints.flatMap((g, i) => (g === null ? [] : [i]))
  expect(lit.length).toBeGreaterThan(22)
  expect(lit.length).toBeLessThan(28)
  expect(lit.at(-1)! - lit[0]).toBe(lit.length - 1) // one run, never again
  expect(glints[lit[0]]).toBeLessThan(0.1)
  expect(at(PLAY_AT - 0.01).clips.every((c) => c!.glint === null && c!.lit === 0)).toBe(true)
})

test('no long playhead line while the Crew works; it drops once they are done', () => {
  for (const f of run()) if (f.step !== 'back') expect(f.line).toBe(0)
  const drop = run().filter((f) => f.step === 'back').map((f) => f.line)
  expect(drop[0]).toBe(0)
  for (const [i, x] of drop.entries()) if (i) expect(x).toBeGreaterThanOrEqual(drop[i - 1])
  expect(drop.at(-1)).toBeGreaterThan(0.98)
  expect(at(PLAY_AT).line).toBe(1)
})

test('each cursor holds its own clip from the grab to its end, and floats loose with none', () => {
  const holds = run().filter((f) => f.step === 'build').map((f) => f.goals['timeline-type'])
  const names = holds.map((g) => (g?.on === 'lane' ? g.clip : 'gone'))
  expect([...new Set(names)]).toHaveLength(2)
  expect(names[0]).toBeNull()
  expect(names.at(-1)).toBeNull()
  // the playhead is at 0.5 s of 10 at p = 0.0775, 0.48 s into the build
  expect(names.findIndex(Boolean) / 60 + BUILD).toBeCloseTo(BUILD + 0.48, 1)
})

test('two clips of one Lane that overlap each get a grab of their own, and the longer one is held again after', () => {
  const f = film({ parts: [part('type', 1, 6), part('type', 3, 4)] })
  const held = run(f).map((x) => x.goals['timeline-type']).map((g) => (g?.on === 'lane' ? g.clip : null)).filter(Boolean)
  expect(held.filter((c, i) => c !== held[i - 1])).toEqual(['2', '3', '2'])
  // Starting together: one, then the other, a moment apart, so both are seen to open
  const same = film({ parts: [part('type', 1, 6), part('type', 1, 6)] })
  const born = [2, 3].map((i) => run(same).findIndex((x) => x.clips[i]) / 60)
  expect(born[1] - born[0]).toBeGreaterThan(0.12)
  expect(born[1] - born[0]).toBeLessThan(0.25)
})

test('a film of an hour with thousands of Parts: every clip is there at the end, the cursors stay calm', () => {
  const n = 3600
  const long = film({
    duration: n,
    scenes: Array.from({ length: 300 }, (_, i) => ({ file: `${i}.html`, start: i * 12, end: i * 12 + 12 })),
    parts: Array.from({ length: n }, (_, i) => part('type', i, i + 1, { scene: Math.floor(i / 12), box: { x: 0, y: 0, w: 10, h: 10 } })),
  })
  const plan = planReplay(long)
  expect(there(replayAt(plan, BUILT))).toBe(n + 300)
  const names = run(long).map((f) => f.goals['timeline-type']).map((g) => (g?.on === 'lane' ? g.clip : null))
  expect(names.filter((c, i) => i && c !== names[i - 1]).length).toBeLessThan(45)
  const taps = tapsIn(plan, 0, PLAY_AT)
  for (const id of new Set(taps.map((t) => t.id))) {
    const own = taps.filter((t) => t.id === id).map((t) => t.s)
    for (const [i, s] of own.entries()) if (i) expect(s - own[i - 1]).toBeGreaterThanOrEqual(0.3 - 1e-9)
  }
})

test('taps come at the grab and when a piece lands, each once, however the time is cut', () => {
  const plan = planReplay(film())
  const all = tapsIn(plan, 0, PLAY_AT)
  expect(all.filter((t) => t.id === 'timeline-type')).toHaveLength(1)
  expect(all.filter((t) => t.id === 'stage-type').map((t) => t.power)).toEqual([1]) // sparks
  const cut = Array.from({ length: 456 }, (_, i) => tapsIn(plan, i / 60, (i + 1) / 60)).flat()
  expect(cut).toEqual(all)
})

test('only members with work go out: no camera Part, no camera cursor; no Parts, just scenes, code and sound', () => {
  const ids = (f: Film) => Object.keys(at(3, f).goals).sort()
  expect(ids(film())).toEqual(['code', 'review', 'stage-camera', 'stage-layout', 'stage-light', 'stage-type', 'timeline-camera', 'timeline-layout', 'timeline-light', 'timeline-scenes', 'timeline-sound', 'timeline-type'].sort())
  expect(ids(film({ parts: [part('type', 1, 2)] }))).toEqual(['code', 'review', 'timeline-scenes', 'timeline-sound', 'timeline-type'].sort()) // no box: nothing to carry on the Stage
  expect(ids(film({ parts: [] }))).toEqual(['code', 'timeline-scenes', 'timeline-sound'])
  expect(ids(film({ parts: [], sounds: [] }))).toEqual(['code', 'timeline-scenes'])
})

test('they gather round the key, work, and go home; only sound and review stay while the film plays', () => {
  expect(Object.values(at(0.3).goals).every((g) => g!.on === 'key')).toBe(true)
  expect(new Set(Object.values(at(0.3).goals).map((g) => g!.on === 'key' && g!.turn)).size).toBe(12)
  expect(Object.keys(at(BACK + 0.1).goals).sort()).toEqual(['review', 'timeline-sound'])
  expect(Object.keys(at(PLAY_AT + 1).goals).sort()).toEqual(['review', 'timeline-sound'])
  expect(at(PLAY_AT + 10).goals).toEqual({}) // the film is over
})

test('sound rides the height of the wave', () => {
  const height = (s: number) => {
    const g = at(s).goals['timeline-sound']
    return g?.on === 'sound' ? g.height : NaN
  }
  expect(height(PLAY_AT + 1)).toBeCloseTo(0.2)
  expect(height(PLAY_AT + 3)).toBeCloseTo(1)
})

test('the pieces of the Scene on screen: in from the side and tilted, then level at their box, in its last moment the true Frame', () => {
  const shows = run().filter((f) => f.step === 'build' && f.scene === 0)
  const pieces = shows.map((f) => f.pieces[0])
  expect(shows[0].pieces.map((p) => p.part)).toEqual([0]) // the Part with a box, by its place in the film
  const first = pieces.find((p) => p.k > 0)!
  expect(Math.hypot(first.dx, first.dy)).toBeGreaterThan(100)
  expect(Math.abs(first.tilt)).toBeGreaterThan(0.1)
  expect(pieces.at(-1)).toMatchObject({ k: 1, dx: 0, dy: 0, tilt: 0, grow: 1 })
  expect(shows.at(-1)!.whole).toBe(1)
  expect(at(3, film({ parts: [part('type', 0, 9)] })).pieces).toEqual([])
})

test('its cursor carries a piece by the corner, and rests beside it once it is in place', () => {
  const plan = planReplay(film())
  const landed = tapsIn(plan, 0, PLAY_AT).find((t) => t.id === 'stage-type')!.s
  expect(replayAt(plan, landed + 0.05).goals['stage-type']).toMatchObject({ on: 'stage' })
  const g = replayAt(plan, landed + 0.05).goals['stage-type']!
  expect(g.on === 'stage' && [g.x, g.y].map(Math.round)).toEqual([300, 200])
})

test('tiles, code and log fill in step', () => {
  expect(at(0.5)).toMatchObject({ scenesIn: 0, filesIn: 0, log: 0, code: null })
  expect(at(BUILT)).toMatchObject({ scenesIn: 2, filesIn: 1, code: { scene: 1, typed: 1 } })
  const plan = planReplay(film())
  expect(replayAt(plan, BUILT).log).toBe(plan.lines.length)
  for (const [i, l] of plan.lines.entries()) if (i) expect(l.s).toBeGreaterThanOrEqual(plan.lines[i - 1].s)
  expect(plan.lines.map((l) => `${l.member} ${l.did}`)).toContain('type type 0.5 placed')
  expect(plan.lines[0].did).toBe('cut a.html at 0.00s')
})

test('the Stage shows the film as it fills, holds its last Frame, then waits on the first', () => {
  expect(at(0.3).cover).toBe(1)
  expect(at(1).cover).toBe(0)
  expect(at(3).stage).toBe(at(3).time)
  expect(at(BACK + 0.05).stage).toBe(10)
  expect(at(PLAY_AT - 0.05).stage).toBe(0)
})

test('with reduced motion clips and pieces fade in where they belong, and nothing flies', () => {
  for (const f of run(film(), true)) {
    expect(f.goals).toEqual({})
    for (const c of f.clips) if (c) expect(c).toMatchObject({ open: 1, glint: null, lit: 0 })
    for (const p of f.pieces) expect(p).toMatchObject({ dx: 0, dy: 0, tilt: 0, grow: 1 })
  }
  // The Stage opens as ever (#79), and a piece is part of the way there for a while
  expect(at(1, film(), true).cover).toBe(0)
  const come = run(film(), true).flatMap((f) => (f.step === 'build' && f.scene === 0 ? [f.pieces[0].k] : []))
  expect(come[0]).toBe(0)
  expect(come.filter((k) => k > 0 && k < 1).length).toBeGreaterThan(10)
  expect(come.at(-1)).toBe(1)
  expect(tapsIn(planReplay(film(), true), 0, PLAY_AT)).toEqual([])
  const shown = run(film(), true).map((f) => f.clips[0]?.shown ?? 0)
  expect(shown.some((x) => x > 0.2 && x < 0.8)).toBe(true)
  expect(at(BUILD + 0.5, film(), true).clips[0]!.to).toBe(4) // whole at once
})

test('a Strip that is off takes no time: the Stage is never on it (#90)', () => {
  const scenes = [{ file: 'off.html', start: 0, end: 0 }, { file: 'a.html', start: 0, end: 10 }, { file: 'off.html', start: 10, end: 10 }]
  const shown = run(film({ scenes, parts: [] }))
  expect(new Set(shown.map((f) => f.scene))).toEqual(new Set([1]))
  expect(there(shown.at(-1)!)).toBe(3) // its tab on the Timeline is there in the end
})
