import { expect, test } from 'vitest'
import type { FilmPart, PartLane } from '../viewer/parts'
import { cardAt, clipAt, cuesIn, END, FIRST, handAt, handsThere, LAST, panOf, planReplay, PLAY_AT, replayAt, tapOf, type Film, type Room } from './replay'

// A replay is a pure function of the film, where things are in the window, and the Frames since the key (#78, ADR 0026).
const part = (lane: PartLane, start: number, end: number, more: Partial<FilmPart> = {}): FilmPart => ({
  lane, label: `${lane} ${start}`, from: start, to: end, start, end, file: 'a.html', scene: 0, firstFrame: 0, endFrame: 1, begins: true, ...more,
})
/** Three Scenes and four Parts: the kind of film with the least to show. */
const film = (more: Partial<Film> = {}): Film => ({
  size: { w: 1920, h: 1080 },
  duration: 12,
  scenes: [{ file: 'a.html', start: 0, end: 4 }, { file: 'b.html', start: 4, end: 8 }, { file: 'c.html', start: 8, end: 12 }],
  parts: [part('layout', 0.5, 3), part('type', 1, 3), part('type', 5, 7, { scene: 1 }), part('light', 8, 12, { scene: 2, color: '#f0a726' })],
  sounds: [{ start: 0, end: 12 }],
  ...more,
})
const long = film({
  duration: 3600,
  scenes: Array.from({ length: 300 }, (_, i) => ({ file: `${i}.html`, start: i * 12, end: i * 12 + 12 })),
  parts: Array.from({ length: 3600 }, (_, i) => part('type', i, i + 1, { scene: Math.floor(i / 12) })),
})
const room = (f: Film, w = 1728, h = 1000): Room => ({
  view: { w, h },
  stage: { x: 400, y: 60, w: 900, h: 506 },
  timeline: { x: 10, y: 640, w: w - 20, h: 340 },
  left: { x: 10, y: 60, w: 300, h: 560 },
  right: { x: 1330, y: 60, w: 380, h: 560 },
  from: [{ x: 160, y: 300 }, { x: 800, y: 760 }, { x: 1500, y: 300 }],
  dock: { x: 200, y: 20 },
  clip: (i) => {
    const c = i < f.scenes.length ? { ...f.scenes[i], row: 0 } : { ...f.parts[i - f.scenes.length], row: 1 + (i % 4) }
    return { x: 80 + (c.start / f.duration) * 1600, y: 680 + c.row * 40, w: Math.max(3, ((c.end - c.start) / f.duration) * 1600), h: 30 }
  },
})
const frames = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i)

test('it is over in under ten seconds and in the same steps, whatever the length of the film', () => {
  for (const f of [film(), long, film({ scenes: [{ file: 'a.html', start: 0, end: 0.5 }], duration: 0.5, parts: [], sounds: [] })]) {
    const plan = planReplay(f)
    expect([0, 4, 60, 517, 519, 550, 552, 580].map((n) => replayAt(plan, n).step)).toEqual(['press', 'press', 'build', 'build', 'back', 'back', 'burst', 'play'])
  }
  expect(PLAY_AT).toBeGreaterThan(9)
  expect(PLAY_AT).toBeLessThan(10)
})

test('the same Frame always looks the same, whichever was asked before', () => {
  const [plan, at] = [planReplay(film()), room(film())]
  const look = (f: number) => [replayAt(plan, f), clipAt(plan, at, 3, f), cardAt(plan, at, 4, 1, f), plan.hands.map((h) => handAt(plan, at, h, f))]
  const one = look(200)
  look(500)
  look(3)
  expect(look(200)).toEqual(one)
})

test('from the press on no half second goes by without a landing, a flight or a grab, also in a film of three Scenes', () => {
  for (const f of [film(), film({ parts: [] })]) {
    const plan = planReplay(f)
    const marks = [
      ...plan.clips.flatMap((c) => [c.land, ...c.work.flatMap((w) => [w.a, w.b])]),
      ...plan.views.flatMap((v) => v.cards.map((_, i) => v.a + 10 + i * 3)),
    ].sort((a, b) => a - b)
    expect(marks[0]).toBeLessThan(20)
    for (const [i, m] of marks.entries()) if (i) expect(m - marks[i - 1], `after ${marks[i - 1]}`).toBeLessThan(30)
    expect(marks.at(-1)!).toBeGreaterThan(LAST - 30)
  }
})

test('something moves in the first half second: the first cards and the first Scene are in the air', () => {
  const [plan, at] = [planReplay(film()), room(film())]
  const moving = frames(0, 30).find((f) => cardAt(plan, at, 0, 0, f) || clipAt(plan, at, 0, f))!
  expect(moving).toBeLessThan(10)
})

test('every clip ends in its real place, however often it was worked on', () => {
  for (const f of [film(), long]) {
    const [plan, at] = [planReplay(f), room(f)]
    expect(plan.clips).toHaveLength(f.scenes.length + f.parts.length)
    for (const i of plan.clips.keys()) expect(clipAt(plan, at, i, END)).toMatchObject({ dx: 0, dy: 0, turn: 0, size: 1, part: 1, shown: 1, moves: false })
  }
})

test('a clip flies in from outside its place, lands white, and most are taken up again later', () => {
  const [plan, at] = [planReplay(film()), room(film())]
  const c = plan.clips[4]
  expect(clipAt(plan, at, 4, c.land - 18)).toBeNull()
  const start = clipAt(plan, at, 4, c.land - 15)!
  expect(Math.hypot(start.dx, start.dy)).toBeGreaterThan(60)
  expect(clipAt(plan, at, 4, c.land)!.white).toBeGreaterThan(0.9)
  expect(clipAt(plan, at, 4, c.land + 20)!.white).toBeLessThan(0.1)
  expect(plan.clips.filter((k) => k.work.length >= 2).length).toBeGreaterThan(plan.clips.length / 2)
  for (const k of plan.clips) for (const [i, w] of k.work.entries()) if (i) expect(w.a).toBeGreaterThan(k.work[i - 1].b)
})

test('cards come from outside and make one whole picture on the Stage', () => {
  const [plan, at] = [planReplay(film()), room(film())]
  for (const [n, v] of plan.views.entries()) {
    expect(v.cards.reduce((sum, [, , w, h]) => sum + w * h, 0)).toBeCloseTo(1)
    for (const [i, [x, y, w, h]] of v.cards.entries()) {
      const c = cardAt(plan, at, n, i, v.a + 24)!
      expect([c.x, c.y, c.turn, c.size]).toEqual([expect.closeTo(400 + (x + w / 2) * 900, 3), expect.closeTo(60 + (y + h / 2) * 506, 3), expect.closeTo(0), expect.closeTo(1)])
    }
  }
})

test('only this film: a picture of every Scene that plays, all of moments in it, and none shown twice in a row', () => {
  const f = film({ scenes: [{ file: 'off.html', start: 0, end: 0 }, ...film().scenes] })
  const plan = planReplay(f)
  for (const s of film().scenes) expect(plan.pictures.some((t) => t > s.start && t < s.end), s.file).toBe(true)
  expect(plan.pictures.every((t) => t > 0 && t < 12)).toBe(true)
  expect(plan.views[0].picture).toBe(0) // drawn in the order they are needed
  for (const [i, v] of plan.views.entries()) if (i) expect(v.picture).not.toBe(plan.views[i - 1].picture)
  expect(planReplay(long).pictures.length).toBeLessThanOrEqual(18)
  expect(planReplay(film({ scenes: [{ file: 'a.html', start: 0, end: 0.04 }], duration: 0.04, parts: [] })).pictures.length).toBeGreaterThan(0)
})

test('arrows: nine wait round the Stage, dozens work, only members with work, and all are gone at the burst', () => {
  const [plan, at] = [planReplay(film()), room(film())]
  expect(handsThere(plan, -30)).toHaveLength(FIRST)
  expect(handsThere(plan, 480).length).toBeGreaterThan(55)
  expect(handsThere(plan, END)).toHaveLength(0)
  const names = (f: Film) => [...new Set(planReplay(f).hands.map((h) => h.who))].sort()
  expect(names(film())).toEqual([0, 1, 2, 4, 5, 6, 7]) // no camera Part, no camera arrow
  expect(names(film({ parts: [], sounds: [] }))).toEqual([0, 6])
  for (const h of plan.hands) for (const f of [-20, 40, 200, 400, 540]) if (f >= h.from) for (const v of Object.values(handAt(plan, at, h, f))) expect(Number.isFinite(v)).toBe(true)
})

test('an arrow never jumps: over a whole replay each goes its way in steps', () => {
  const [plan, at] = [planReplay(film()), room(film())]
  for (const h of plan.hands) {
    const from = Math.max(0, h.from)
    let was = handAt(plan, at, h, from)
    for (const f of frames(from * 4 + 1, END * 4).map((n) => n / 4)) {
      const now = handAt(plan, at, h, f)
      expect(Math.hypot(now.x - was.x, now.y - was.y), `arrow ${h.k} at ${f}`).toBeLessThan(180) // in a quarter of a Frame: across the whole window in eight
      was = now
    }
  }
})

test('whatever flies is in the hand of an arrow', () => {
  const [plan, at] = [planReplay(film()), room(film())]
  const free = plan.clips.filter((c, i) => {
    const show = clipAt(plan, at, i, c.land - 6)!
    const box = at.clip(i)!
    return !handsThere(plan, c.land - 6).some((h) => {
      const p = handAt(plan, at, h, c.land - 6)
      return p.x > box.x + show.dx - 30 && p.x < box.x + show.dx + box.w + 30 && Math.abs(p.y - (box.y + show.dy + 15)) < 40
    })
  })
  expect(free.length).toBeLessThanOrEqual(1)
})

test('a film of an hour with thousands of Parts: all are there at the end, and the arrows carry no more than they can', () => {
  const plan = planReplay(long)
  expect(plan.clips.filter((c) => c.flies).length).toBeLessThanOrEqual(65)
  expect(plan.hands.length).toBeLessThanOrEqual(72)
})

test('sounds: on their pictures, each once however the time is cut, and from the side they are on', () => {
  const [plan, at] = [planReplay(film()), room(film())]
  for (const c of plan.clips) expect(plan.cues.some((q) => q.at === c.land && q.sfx === (c.lane === 'scenes' ? 'jug' : 'bubble'))).toBe(true)
  for (const v of plan.views) expect(plan.cues.filter((q) => q.sfx === 'click' && q.at >= v.a + 10 && q.at <= v.a + 19).length).toBeGreaterThanOrEqual(v.cards.length)
  const all = cuesIn(plan, 0, 1000)
  expect(all).toHaveLength(plan.cues.length)
  expect(frames(0, 1000).flatMap((f) => cuesIn(plan, f, f + 1))).toEqual(all)
  const [first, last] = [0, 2].map((i) => panOf(plan, at, plan.cues.find((q) => q.sfx === 'jug' && q.x?.on === 'clip' && q.x.i === i)!))
  expect(first).toBeLessThan(-0.3)
  expect(last).toBeGreaterThan(0.1)
  expect(plan.cues.every((q) => q.at < PLAY_AT * 60)).toBe(true) // the film's own sound is alone
})

test('it bursts out of the editor once, and the film goes back to its start before that', () => {
  const plan = planReplay(film())
  expect(replayAt(plan, END - 1).burst).toBe(0)
  expect(replayAt(plan, END + 10).burst).toBeGreaterThan(0.3)
  const times = frames(LAST, END).map((f) => replayAt(plan, f).time)
  for (const [i, t] of times.entries()) if (i) expect(t).toBeLessThanOrEqual(times[i - 1])
  expect(times.at(-1)).toBeLessThan(0.1)
  const last = replayAt(plan, END - 2)
  expect(plan.pictures[last.over && last.over.k > 0.5 ? last.over.picture : last.picture!]).toBe(Math.min(...plan.pictures))
})

test('tiles, code and log fill in step', () => {
  const plan = planReplay(film())
  expect(replayAt(plan, 3)).toMatchObject({ scenesIn: 0, filesIn: 0, log: 0, code: null, cover: 1 })
  expect(replayAt(plan, LAST - 1)).toMatchObject({ scenesIn: 3, filesIn: 1, log: plan.lines.length, code: { scene: 2, typed: 1 }, cover: 0 })
  expect(plan.lines[0].did).toBe('cut a.html at 0.00s')
})

test('with reduced motion all fades in where it belongs: nothing flies, no arrow, no light, no burst, and it is quiet', () => {
  const [plan, at] = [planReplay(film(), true), room(film())]
  expect([plan.hands, plan.lights]).toEqual([[], []])
  for (const f of frames(0, END + 30)) {
    for (const i of plan.clips.keys()) expect(clipAt(plan, at, i, f) ?? { dx: 0 }).toMatchObject({ dx: 0 })
    expect(replayAt(plan, f)).toMatchObject({ apart: false, burst: 0 })
  }
  expect(frames(0, 200).some((f) => (clipAt(plan, at, 0, f)?.shown ?? 1) < 0.8)).toBe(true)
  const loud = (p: typeof plan) => p.cues.reduce((sum, c) => sum + c.gain ** 2, 0)
  expect(loud(plan)).toBeLessThan(loud(planReplay(film())) / 8)
})

test('a tap shows for a moment', () => {
  const plan = planReplay(film())
  expect(plan.hands.some((h) => frames(20, 500).some((f) => tapOf(h, f) !== undefined))).toBe(true)
})
