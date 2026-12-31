import { expect, test } from 'vitest'
import { currentPart, type FilmPart, type PartLane } from '../viewer/parts'
import { cardAt, clipAt, CODE_LEFT, codeUp, cuesIn, END, FIRST, handAt, handsThere, LAST, LINE, markAt, panOf, planReplay, PLAY_AT, replayAt, tapOf, typing, writtenAt, type Film, type Plan, type Room } from './replay'
import { linesAbout } from './steps'
import { drawsOf, filmNow, storyOf, withFilm, type History } from './story'

// A replay is a pure function of the film, where things are in the window, and the Frames since the key (#78, ADR 0026).
const part = (lane: PartLane, start: number, end: number, more: Partial<FilmPart> = {}): FilmPart => ({
  lane, label: `${lane} ${start}`, from: start, to: end, start, end, file: 'a.html', scene: 0, firstFrame: 0, endFrame: 1, begins: true, ...more,
})
/** Three Scenes and four Parts: the kind of film with the least to show. */
const film = (more: Partial<Film> = {}): Film => ({
  size: { w: 1920, h: 1080 },
  duration: 12,
  scenes: [{ file: 'a.html', start: 0, end: 4 }, { file: 'b.html', start: 4, end: 8 }, { file: 'c.html', start: 8, end: 12 }],
  parts: [part('layout', 0.5, 3, { box: { x: 200, y: 300, w: 400, h: 300 } }), part('type', 1, 3, { box: { x: 900, y: 100, w: 700, h: 160 } }), part('type', 5, 7, { scene: 1 }), part('light', 8, 12, { scene: 2, color: '#f0a726' })],
  sounds: [{ start: 0, end: 12 }],
  ...more,
})
/** So many Scenes with so many Parts of all kinds, each with an id, a box and lines of code of its own. */
const made = (scenes: number, count: number, duration: number, size = { w: 1920, h: 1080 }): Film => {
  const [s, p] = [duration / scenes, duration / Math.max(1, count)]
  const parts = Array.from({ length: count }, (_, i) => {
    const [scene, start] = [Math.floor((i * scenes) / count), i * p]
    const lane = (['type', 'layout', 'type', 'camera', 'light'] as const)[i % 5]
    const end = Math.min((scene + 1) * s, start + p * 2.5)
    return part(lane, start, end, { id: `p${i}`, label: `thing ${i}`, scene, from: start - scene * s, to: end - scene * s, file: `${scene}.html`, ...(lane === 'light' ? { color: '#f0a726' } : lane === 'camera' ? {} : { box: { x: 100 + 40 * (i % 9), y: 90 + 80 * (i % 7), w: 500, h: 150 } }), ...(i % 2 ? { ease: 'pop' as const } : {}) })
  })
  const code = Array.from({ length: Math.min(40, scenes) }, (_, n) => ['<canvas id="c"></canvas>', 'window.TOTAL = 4', 'window.renderAt = kcParts([', ...parts.filter((q) => q.scene === n).map((q) => `  { id: '${q.id}', lane: '${q.lane}' },`), '], (t, p) => {', ...parts.filter((q) => q.scene === n).flatMap((q) => [`  if (p.${q.id}.on) {`, `    draw(p.${q.id})`, `    g.globalAlpha = p.${q.id}.opacity`, '  }']), '})', ...Array.from({ length: 30 }, (_, k) => `const helper${k} = ${k}`)].join('\n'))
  return { size, duration, scenes: Array.from({ length: scenes }, (_, i) => ({ file: `${i}.html`, start: i * s, end: (i + 1) * s })), parts, sounds: [{ start: 0, end: duration, name: 'music.mp3', volume: 0.5 }], values: parts.map((q) => ({ ...q.box, ...(q.lane === 'type' && { size: 80, text: q.label }) })), code }
}
const long = made(300, 3600, 3600)
const FILMS: Record<string, Film> = {
  '3 Scenes, 4 Parts': film(),
  '1 Scene, 19 Parts': made(1, 19, 26.8, { w: 1080, h: 1920 }),
  '5 Scenes, 30 Parts': made(5, 30, 20),
  '1 Scene, 3 Parts': made(1, 3, 12),
  'thousands of Parts': long,
  'all stay to the end': { ...made(1, 12, 13), parts: made(1, 12, 13).parts.map((p) => ({ ...p, end: 13, to: 13 })) },
  'no Parts': { ...made(1, 0, 26.8), sounds: [] },
  'no code known': { ...made(2, 12, 10), code: undefined },
  'half a second': film({ scenes: [{ file: 'a.html', start: 0, end: 0.5 }], duration: 0.5, parts: [], sounds: [] }),
}
const room = (f: Film, w = 1728, h = 1000): Room => ({
  view: { w, h },
  stage: { x: 400, y: 60, w: 900, h: 506 },
  timeline: { x: 10, y: 640, w: w - 20, h: 340 },
  homes: Array.from({ length: 9 }, (_, i) => ({ x: 30, y: 80 + i * 48 })),
  letter: 6.6,
  wide: (text) => text.length * 6.2,
  from: [{ x: 160, y: 300 }, { x: 800, y: 760 }, { x: 1500, y: 300 }],
  dock: { x: 200, y: 20 },
  code: { x: 1330, y: 60, w: 380, h: 260 },
  motion: { x: 1330, y: 340, w: 380, h: 120 },
  swatch: (k) => ({ x: 1330 + k * 40, y: 480, w: 30, h: 20 }),
  tile: (i) => ({ x: 10 + (i % 6) * 48, y: 60, w: 40, h: 60 }),
  parts: { x: 10, y: 280, w: 300, h: 300, row: 22 },
  lane: (lane, row) => ({ x: 80, y: lane === 'moves' ? 860 : 880 + row * 20, w: 1600, h: 18 }),
  clip: (i) => {
    const c = i < f.scenes.length ? { ...f.scenes[i], row: 0 } : { ...f.parts[i - f.scenes.length], row: 1 + (i % 4) }
    return { x: 80 + (c.start / f.duration) * 1600, y: 680 + c.row * 40, w: Math.max(3, ((c.end - c.start) / f.duration) * 1600), h: 30 }
  },
})
const frames = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i)
const each = test.each(Object.entries(FILMS))
/** The flights of a replay: every way from one place to another. */
const flights = (plan: Plan) => plan.hands.flatMap((h) => h.way.filter((l) => l.from !== l.to))

each('%s: every flight, every work and every picture has its own reason, and nothing is done twice', (_, f) => {
  const plan = planReplay(f)
  const steps = new Map(plan.steps.map((s) => [s.what, s]))
  expect(steps.size).toBe(plan.steps.length)
  const flown = flights(plan).filter((l) => !['home', 'together'].includes(l.why))
  for (const l of flown) expect(steps.has(l.why), l.why).toBe(true)
  // One flight to each step, and no step without the arrow that does it
  expect(flown.map((l) => l.why).sort()).toEqual([...steps.keys()].sort())
  for (const h of plan.hands) for (const l of h.way) if (steps.has(l.why)) expect(h.who, l.why).toBe(['scenes', 'layout', 'type', 'camera', 'light', 'sound', 'code', 'review'].indexOf(steps.get(l.why)!.who))
  for (const h of plan.hands) for (const word of ['home', 'together']) expect(h.way.filter((l) => l.why === word && l.from !== l.to).length).toBeLessThanOrEqual(word === 'home' ? 1 : 2)
  // Each names a thing that is in this film
  for (const s of plan.steps) {
    const [kind, i] = s.what.split(' ')
    if (kind === 'part') expect(f.parts[Number(i)], s.what).toBeDefined()
    if (kind === 'scene') expect(f.scenes[Number(i)], s.what).toBeDefined()
    if (s.code) expect(f.code![s.code.scene]!.split('\n')[s.code.line].slice(0, 200)).toBe(s.code.text)
    expect(s.says).not.toMatch(/undefined|NaN/)
  }
  expect(new Set(plan.clips.flatMap((c, i) => c.work.map((w) => `${i} ${w.a} ${w.how}`))).size).toBe(plan.clips.flatMap((c) => c.work).length)
})

each('%s: each picture is of a moment of its own, of what it is there for, and the film only goes forward', (_, f) => {
  const plan = planReplay(f)
  expect(new Set(plan.pictures).size).toBe(plan.pictures.length)
  expect(plan.views.map((v) => v.picture)).toEqual([...plan.views.keys()])
  for (const [i, v] of plan.views.entries()) {
    const t = plan.pictures[v.picture]
    if (i) expect(t).toBeGreaterThan(plan.pictures[i - 1])
    if (i) expect(v.a).toBeGreaterThan(plan.views[i - 1].a)
    const of = v.part === null ? f.scenes[v.scene] : f.parts[v.part]
    expect(t >= of.start && t < of.end, `view ${i} at ${t}`).toBe(true)
    for (const p of v.of) if (p !== null) expect(t >= f.parts[p].start && t < f.parts[p].end).toBe(true)
  }
  const times = frames(5, LAST).map((n) => replayAt(plan, n).time)
  for (const [i, t] of times.entries()) if (i) expect(t).toBeGreaterThanOrEqual(times[i - 1])
})

each('%s: at each Frame there is more of the film than before, and at the end all of it', (_, f) => {
  const [plan, at] = [planReplay(f), room(f)]
  let was = { log: 0, scenes: 0, files: 0, heard: 0 }
  const less: string[] = [] // one expect at the end: an expect for each value of each Frame takes most of the time
  const clips = plan.clips.map(() => ({ there: false, left: 1, part: 0, label: '' }))
  const some = plan.clips.flatMap((c, i) => (c.flies || i % 97 === 0 ? [i] : []))
  for (const n of frames(0, LAST + 8)) {
    const show = replayAt(plan, n)
    const now = { log: show.log, scenes: show.scenesIn, files: show.filesIn, heard: show.heard }
    for (const k of Object.keys(now) as (keyof typeof now)[]) if (!(now[k] >= was[k])) less.push(`${k} at ${n}: ${was[k]} to ${now[k]}`)
    was = now
    for (const i of some) {
      const c = clipAt(plan, at, i, n)
      const had = clips[i]
      if (!c) {
        if (had.there) less.push(`clip ${i} gone at ${n}`)
        continue
      }
      if (!(c.left <= had.left + 1e-9 && c.part >= had.part - 1e-9)) less.push(`clip ${i} at ${n}: ${had.left}-${had.part} to ${c.left}-${c.part}`)
      if (c.label !== undefined && !c.label.startsWith(had.label)) less.push(`clip ${i} at ${n}: ${had.label} to ${c.label}`)
      clips[i] = { there: true, left: c.left, part: c.part, label: c.label ?? had.label }
    }
  }
  expect(less).toEqual([])
  for (const i of plan.clips.keys()) {
    expect(clipAt(plan, at, i, END)).toMatchObject({ dx: 0, dy: 0, turn: 0, size: 1, left: 0, part: 1, shown: 1, moves: false })
    expect(clipAt(plan, at, i, END)!.label).toBeUndefined()
  }
  expect(replayAt(plan, LAST - 1).log).toBe(plan.lines.filter((l) => l.at <= LAST - 1).length)
  expect(replayAt(plan, LAST + 3)).toMatchObject({ scenesIn: f.scenes.length, log: plan.lines.length })
  expect([...plan.dots, ...plan.colours].every((d) => d <= LAST)).toBe(true)
})

test('in the order of the film: a Scene before its Parts, a Part no earlier than one that starts before it', () => {
  for (const f of [FILMS['1 Scene, 19 Parts'], FILMS['5 Scenes, 30 Parts'], film()]) {
    const plan = planReplay(f)
    const [scenes, parts] = [plan.clips.slice(0, f.scenes.length), plan.clips.slice(f.scenes.length)]
    f.parts.forEach((p, i) => expect(parts[i].land).toBeGreaterThan(scenes[p.scene].land))
    const lands = [...f.parts.keys()].sort((a, b) => f.parts[a].start - f.parts[b].start).map((i) => parts[i].land)
    for (const [i, l] of lands.entries()) if (i) expect(l).toBeGreaterThanOrEqual(lands[i - 1] - 5)
    for (const s of plan.steps) if (s.what.startsWith('part') && !s.what.endsWith('comes')) expect(s.a, s.what).toBeGreaterThanOrEqual(plan.clips[s.clip].land - 5)
  }
})

test('a Part comes to the Timeline and to the Stage at the same time, in its own hands, and what it is given on the Stage is given while it shows', () => {
  const f = FILMS['1 Scene, 19 Parts']
  const [plan, at] = [planReplay(f), room(f)]
  const own = plan.views.filter((v) => v.own && v.part !== null)
  expect(own.length).toBeGreaterThan(15)
  for (const v of own) {
    expect(Math.abs(plan.clips[f.scenes.length + v.part!].land - (v.a + 9))).toBeLessThan(12)
    const { box } = f.parts[v.part!]
    if (!box) continue
    const [x, y, w, h] = v.cards[v.of.indexOf(v.part)]
    const [mx, my] = [(box.x + box.w / 2) / f.size.w, (box.y + box.h / 2) / f.size.h]
    expect(mx >= x && mx <= x + w && my >= y && my <= y + h).toBe(true)
  }
  expect(plan.marks.length).toBeGreaterThan(40)
  for (const m of plan.marks) {
    const p = f.parts[m.clip - f.scenes.length]
    const time = plan.pictures[plan.views.filter((v) => v.a + 2 <= m.a).at(-1)!.picture] // what lies on the Stage then
    expect(time >= p.start - 0.01 && time < p.end + 0.01, `${m.what} at ${time}`).toBe(true)
    const end = markAt(at, f.size, m, m.b)!
    if (p.box) expect([end.w, end.h]).toEqual([expect.closeTo((p.box.w * 900) / f.size.w), expect.closeTo((p.box.h * 900) / f.size.w)])
  }
})

each('%s: the panels show one Scene at a time, and what is done in them is of that one', (_, f) => {
  const plan = planReplay(f)
  for (const s of plan.steps) {
    if (s.code) for (const n of frames(s.a, Math.min(s.b, LAST))) expect(replayAt(plan, n).code, s.what).toBe(s.code.scene)
    if (s.what.endsWith(' ease')) for (const n of [s.a, s.b - 1]) {
      const { time } = replayAt(plan, n)
      expect(currentPart(f.parts.filter((p) => p.start <= time && time < p.end)), `${s.what}: whose curve the panel has`).toBe(f.parts[s.clip - f.scenes.length])
    }
    if (!s.what.endsWith(' listed') || !s.what.startsWith('part')) continue
    const { scene } = f.parts[s.clip - f.scenes.length]
    for (const n of [s.a, s.b]) expect(plan.views[replayAt(plan, n).view].scene, s.what).toBe(scene)
  }
})

test('a colour is given on its own swatch, and a Scene is put on its own tile', () => {
  const f = { ...made(3, 15, 12), parts: made(3, 15, 12).parts.map((p, i) => (p.lane === 'light' ? { ...p, color: ['#f0a726', '#112233', '#f0a726'][i % 3] } : p)) }
  const [plan, at] = [planReplay(f), room(f)]
  const colours = [...new Set(f.parts.flatMap((p) => (p.lane === 'light' ? [p.color] : [])))]
  let seen = 0
  for (const h of plan.hands) for (const l of h.way) {
    const [, i, what] = l.why.split(' ')
    const own = l.why.startsWith('part') && what === 'light' ? at.swatch(colours.indexOf(f.parts[Number(i)].color)) : l.why.startsWith('scene') && what === 'listed' ? at.tile(Number(i)) : null
    if (!own || l.from !== l.to) continue
    const p = handAt(plan, at, h, (l.a + l.b) / 2)
    expect(p.x > own.x && p.x < own.x + own.w && p.y > own.y && p.y < own.y + own.h, l.why).toBe(true)
    seen++
  }
  expect(seen).toBe(6)
})

test('a small film is as busy with its own things as a large one, and never with the same twice', () => {
  const plans = Object.fromEntries(Object.entries(FILMS).map(([name, f]) => [name, planReplay(f)]))
  for (const name of ['1 Scene, 19 Parts', '5 Scenes, 30 Parts', 'thousands of Parts']) {
    expect(handsThere(plans[name], 480).length, name).toBeGreaterThan(44)
    expect(plans[name].steps.length, name).toBeGreaterThan(330)
  }
  expect(plans['1 Scene, 3 Parts'].steps.length).toBeGreaterThan(130)
  expect(plans['1 Scene, 3 Parts'].views.length).toBeGreaterThan(20)
  for (const [name, plan] of Object.entries(plans)) expect(Math.max(...frames(0, END).map((n) => handsThere(plan, n).length)), name).toBeLessThanOrEqual(72)
})

each('%s: no arrow stands about: it works, waits a moment for its next work, or goes home', (_, f) => {
  for (const h of planReplay(f).hands) {
    let idle = 0
    for (const l of h.way) {
      idle = l.why === 'waits' ? idle + l.b - l.a : 0
      if (h.from >= 0) expect(idle, `arrow ${h.k} at ${l.a}`).toBeLessThan(57) // the last ones wait for the others
    }
  }
})

test('it is over in under ten seconds and in the same steps, whatever the length of the film', () => {
  for (const f of Object.values(FILMS)) {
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

test('from the press on no half second goes by without something that begins, also in a film of three Scenes', () => {
  for (const f of [film(), film({ parts: [] }), FILMS['1 Scene, 3 Parts']]) {
    const marks = planReplay(f).steps.flatMap((s) => [s.a, s.b]).sort((a, b) => a - b)
    expect(marks[0]).toBeLessThan(20)
    for (const [i, m] of marks.entries()) if (i) expect(m - marks[i - 1], `after ${marks[i - 1]}`).toBeLessThan(30)
    expect(marks.at(-1)!).toBeGreaterThan(LAST - 30)
  }
})

each('%s: a Scene is as long as it is right after it lands', (_, f) => {
  const [plan, at] = [planReplay(f), room(f)]
  for (const i of f.scenes.keys()) if (plan.clips[i].flies) expect(clipAt(plan, at, i, plan.clips[i].land + 24)!.part).toBe(1)
})

test('something moves in the first half second: the first cards and the first Scene are in the air', () => {
  const [plan, at] = [planReplay(film()), room(film())]
  const moving = frames(0, 30).find((f) => cardAt(plan, at, 0, 0, f) || clipAt(plan, at, 0, f))!
  expect(moving).toBeLessThan(10)
})

test('a clip flies in from outside its place and lands white, a short piece; its ends are drawn out and its name is typed', () => {
  const [plan, at] = [planReplay(film()), room(film())]
  const c = plan.clips[4]
  expect(clipAt(plan, at, 4, c.land - 18)).toBeNull()
  const start = clipAt(plan, at, 4, c.land - 15)!
  expect(Math.hypot(start.dx, start.dy)).toBeGreaterThan(60)
  expect(clipAt(plan, at, 4, c.land)).toMatchObject({ left: 0.3, part: 0.62, label: '' })
  expect(clipAt(plan, at, 4, c.land)!.white).toBeGreaterThan(0.9)
  expect(c.work.map((w) => w.how).sort()).toEqual(['end', 'start', 'words'])
  const words = c.work.find((w) => w.how === 'words')!
  expect('type 1'.startsWith(clipAt(plan, at, 4, (words.a + words.b) / 2)!.label!)).toBe(true)
})

test('one text becomes another a letter at a time, and only what differs', () => {
  expect([0, 0.25, 0.5, 0.75, 1].map((k) => typing('SALE 10', 'SALE 25', k))).toEqual(['SALE 10', 'SALE 1', 'SALE ', 'SALE 2', 'SALE 25'])
  expect(typing('', 'PLANT', 0.4)).toBe('PL')
})

test('cards come from outside and make one whole picture on the Stage', () => {
  for (const f of [film(), FILMS['1 Scene, 19 Parts'], FILMS['5 Scenes, 30 Parts']]) {
    const [plan, at] = [planReplay(f), room(f)]
    for (const [n, v] of plan.views.entries()) {
      expect(v.cards.reduce((sum, [, , w, h]) => sum + w * h, 0)).toBeCloseTo(1)
      expect(v.cards.length).toBeLessThanOrEqual(5)
      for (const [i, [x, y, w, h]] of v.cards.entries()) {
        const c = cardAt(plan, at, n, i, v.a + 30)!
        expect([c.x, c.y, c.turn, c.size]).toEqual([expect.closeTo(400 + (x + w / 2) * 900, 3), expect.closeTo(60 + (y + h / 2) * 506, 3), expect.closeTo(0), expect.closeTo(1)])
      }
    }
  }
})

test('only this film: a picture of every Scene that plays, all of moments in it', () => {
  const f = film({ scenes: [{ file: 'off.html', start: 0, end: 0 }, ...film().scenes], parts: film().parts.map((p) => ({ ...p, scene: p.scene + 1 })) })
  const plan = planReplay(f)
  for (const s of film().scenes) expect(plan.pictures.some((t) => t > s.start && t < s.end), s.file).toBe(true)
  expect(plan.pictures.every((t) => t > 0 && t < 12)).toBe(true)
  expect(planReplay(long).pictures.length).toBeLessThanOrEqual(27)
  expect(planReplay(film({ scenes: [{ file: 'a.html', start: 0, end: 0.04 }], duration: 0.04, parts: [] })).pictures.length).toBeGreaterThan(0)
})

test('arrows: some wait round the Stage, dozens work, only members with work, and all are gone at the burst', () => {
  const [plan, at] = [planReplay(FILMS['1 Scene, 19 Parts']), room(FILMS['1 Scene, 19 Parts'])]
  const waiting = handsThere(plan, -30).length
  expect(waiting).toBeGreaterThan(4)
  expect(waiting).toBeLessThanOrEqual(FIRST)
  expect(handsThere(plan, END)).toHaveLength(0)
  const names = (f: Film) => [...new Set(planReplay(f).hands.map((h) => h.who))].sort()
  expect(names(film({ code: film().scenes.map(() => 'window.TOTAL = 4') }))).toEqual([0, 1, 2, 4, 5, 6, 7]) // no camera Part, no camera arrow
  expect(names(film({ parts: [], sounds: [] }))).toEqual([0])
  for (const h of plan.hands) for (const f of [-20, 40, 200, 400, 540]) if (f >= h.from) for (const v of Object.values(handAt(plan, at, h, f))) expect(Number.isFinite(v)).toBe(true)
})

each('%s: every step takes some time, so there is a place for its arrow at each Frame', (_, f) => {
  const [plan, at] = [planReplay(f), room(f)]
  for (const s of plan.steps) expect(s.b - s.a, s.what).toBeGreaterThan(3)
  for (const h of plan.hands) for (const n of frames(Math.max(0, Math.ceil(h.from)), h.until)) expect(Object.values(handAt(plan, at, h, n)).every(Number.isFinite), `arrow ${h.k} at ${n}`).toBe(true)
})

each('%s: no leg of an arrow\'s way is without a length, and none begins before the last one ends', (_, f) => {
  for (const h of planReplay(f).hands) for (const [i, l] of h.way.entries()) {
    expect(l.b, `arrow ${h.k} ${l.why}`).toBeGreaterThan(l.a)
    if (i) expect(l.a).toBe(h.way[i - 1].b)
  }
})

test('an arrow never jumps: over a whole replay each goes its way in steps', () => {
  const jumps: string[] = []
  for (const f of [film(), FILMS['1 Scene, 19 Parts'], FILMS['5 Scenes, 30 Parts'], FILMS['1 Scene, 3 Parts'], told()]) {
    const [plan, at] = [planReplay(f), room(f)]
    for (const h of plan.hands) {
      const from = Math.max(0, h.from)
      let was = handAt(plan, at, h, from)
      for (const n of frames(Math.ceil(from * 4) + 1, h.until * 4).map((n) => n / 4)) {
        const now = handAt(plan, at, h, n)
        const far = Math.hypot(now.x - was.x, now.y - was.y)
        if (!(far < 200)) jumps.push(`arrow ${h.k} at ${n}: ${far}`) // in a quarter of a Frame: across the whole window in eight
        was = now
      }
    }
  }
  expect(jumps).toEqual([])
})

test('whatever flies is in the hand of an arrow', () => {
  const [plan, at] = [planReplay(film()), room(film())]
  for (const [i, c] of plan.clips.entries()) {
    const [show, box] = [clipAt(plan, at, i, c.land - 6)!, at.clip(i)!]
    const held = handsThere(plan, c.land - 6).some((h) => {
      const p = handAt(plan, at, h, c.land - 6)
      return p.x > box.x + show.dx - 30 && p.x < box.x + show.dx + box.w + 30 && Math.abs(p.y - (box.y + show.dy + 15)) < 40
    })
    expect(held, c.label).toBe(true)
  }
})

test('a film of an hour with thousands of Parts: all are there at the end, and the arrows carry no more than they can', () => {
  const plan = planReplay(long)
  expect(plan.clips).toHaveLength(3900)
  expect(plan.clips.filter((c) => c.flies).length).toBeLessThanOrEqual(81)
  expect(plan.steps.length).toBeLessThanOrEqual(570)
})

test('the code that is written is the lines about each Part, each line once', () => {
  const page = `<canvas id="c"></canvas>\nwindow.TOTAL = 3\n// plant is green\nwindow.renderAt = kcParts([\n  { id: 'plant', lane: 'type' },\n  { id: 'pot', lane: 'layout' },\n])\nif (p.plant.on) draw(p.pot)\n\nconst half = 0.5`
  const { own, page: frame, rest } = linesAbout(page, [{ id: 'plant', label: 'PLANT' }, { id: 'pot', label: 'pot' }])
  expect(own).toEqual([[4, 7], [5]])
  expect(frame).toEqual([0, 1, 3])
  expect(rest).toEqual([9])
})

test('sounds: on their pictures, each once however the time is cut, and from the side they are on', () => {
  const [plan, at] = [planReplay(film()), room(film())]
  for (const c of plan.clips) expect(plan.cues.some((q) => q.at === c.land && q.sfx === (c.lane === 'scenes' ? 'jug' : 'bubble'))).toBe(true)
  for (const v of plan.views) expect(plan.cues.filter((q) => q.sfx === 'click' && q.at >= v.a + 10 && q.at <= v.a + 25).length).toBeGreaterThanOrEqual(v.cards.length)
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

test('with reduced motion all fades in where it belongs: nothing flies, no arrow, no light, no burst, and it is quiet', () => {
  const [plan, at] = [planReplay(film(), true), room(film())]
  expect([plan.hands, plan.lights, plan.marks]).toEqual([[], [], []])
  for (const f of frames(0, END + 30)) {
    for (const i of plan.clips.keys()) expect(clipAt(plan, at, i, f) ?? { dx: 0, part: 1 }).toMatchObject({ dx: 0, part: 1 })
    expect(replayAt(plan, f)).toMatchObject({ apart: false, burst: 0 })
  }
  expect(plan.clips.some((_, i) => frames(0, 200).some((f) => (clipAt(plan, at, i, f)?.shown ?? 1) < 0.8))).toBe(true)
  const loud = (p: typeof plan) => p.cues.reduce((sum, c) => sum + c.gain ** 2, 0)
  expect(loud(plan)).toBeLessThan(loud(planReplay(film())) / 8)
})

test('a tap shows for a moment', () => {
  const plan = planReplay(film())
  expect(plan.hands.some((h) => frames(20, 500).some((f) => tapOf(h, f) !== undefined))).toBe(true)
})

test('a page of a few lines is written from the start, all of it', () => {
  const code = film().scenes.map(() => '<canvas id="c"></canvas>\nwindow.TOTAL = 4\nconst c = 1\nwindow.renderAt = () => draw(c)')
  const plan = planReplay(film({ parts: [], code }))
  expect(Math.min(...plan.steps.filter((s) => s.code).map((s) => s.a))).toBeLessThan(45)
  for (const i of film().scenes.keys()) expect(plan.code.get(i), `Scene ${i}`).toHaveLength(4)
})

/* The real build, when it is known */

const rows = [{ file: 'one.html', start: 0, end: 10 }]
const word = (label: string, from: number, more: Partial<FilmPart> = {}) => part('type', from, from + 2, { id: label.toLowerCase(), label, file: 'one.html', box: { x: 100, y: 200, w: 420, h: 100 }, ...more })
const [PLANT, HARVEST, FISH] = [word('PLANT', 1), word('HARVEST', 4), word('FISH', 7)]
const state = (parts: FilmPart[]) => filmNow(rows, parts, (p) => ({ ...p.box, text: p.label, size: 90 }), [])
/** FISH was made first; HARVEST came next, too wide and too early, and was put right by the check and by hand. */
const history = (): History => {
  const wide = { ...HARVEST, from: 3.5, box: { ...HARVEST.box!, w: 640 } }
  let h = withFilm(null, state([FISH]), 'ai', 1, true)
  h = withFilm(h, state([wide, FISH]), 'ai', 2)
  h = withFilm(h, state([{ ...wide, box: HARVEST.box }, FISH]), 'check', 3)
  h = withFilm(h, state([HARVEST, FISH]), 'hand', 4)
  return withFilm(h, state([PLANT, HARVEST, FISH]), 'ai', 5)!
}
const told = (): Film => ({ size: { w: 1080, h: 1920 }, duration: 10, scenes: rows, parts: [PLANT, HARVEST, FISH], sounds: [], story: storyOf(history(), state([PLANT, HARVEST, FISH])) })

test('with its history the film is built in the order it was made', () => {
  const plan = planReplay(told())
  const land = Object.fromEntries(plan.clips.map((c) => [c.label, c.land]))
  expect(land.FISH).toBeLessThan(land.HARVEST)
  expect(land.HARVEST).toBeLessThan(land.PLANT)
  const without = planReplay({ ...told(), story: null })
  const usual = Object.fromEntries(without.clips.map((c) => [c.label, c.land]))
  expect(usual.PLANT).toBeLessThan(usual.HARVEST)
  expect(without.lines.some((l) => / to /.test(l.did) && /px|hand|check/.test(l.did))).toBe(false) // it says nothing of corrections nobody knows
})

test('corrections one after the other are all told, in their order, however short the Part', () => {
  const short = (w: number) => ({ ...word('PLANT', 1), to: 1.7, end: 1.7, box: { x: 100, y: 200, w, h: 100 } })
  const all = [900, 700, 600, 500, 420].map(short)
  const h = all.reduce<History | null>((h, p, i) => withFilm(h, state([p]), 'ai', i, true), null)
  const plan = planReplay({ ...told(), parts: [all[4]], story: storyOf(h, state([all[4]])) })
  const fixes = plan.steps.filter((s) => / fix \d+$/.test(s.what)).sort((a, b) => a.a - b.a)
  expect(fixes.map((s) => s.says)).toEqual(['PLANT from 900 to 700 px', 'PLANT from 700 to 600 px', 'PLANT from 600 to 500 px', 'PLANT from 500 to 420 px'])
})

test('what was put right on the Stage is drawn there, also the last of it', () => {
  const parts = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'].map((w, i) => word(w.toUpperCase(), i * 1.2, { to: i * 1.2 + 1.1, end: i * 1.2 + 1.1 }))
  const first = parts.map((p, i) => (i === 1 || i === 4 || i === 6 ? { ...p, box: { ...p.box!, w: 800 } } : p))
  const h = withFilm(withFilm(null, state(first), 'ai', 1, true), state(parts), 'check', 2)
  const plan = planReplay({ ...told(), parts, story: storyOf(h, state(parts)) })
  expect(plan.steps.filter((s) => s.what.endsWith('size fix 0')).map((s) => s.on.on)).toEqual(['mark', 'mark', 'mark'])
})

test('each correction is shown once, from the value there was to the one there is, by who made it', () => {
  const f = told()
  const [plan, at] = [planReplay(f), room(f)]
  const fixes = plan.steps.filter((s) => / fix \d+$/.test(s.what))
  expect(fixes.map((s) => [s.says, s.who])).toEqual(expect.arrayContaining([['HARVEST from 640 to 420 px after the check', 'review'], ['HARVEST starts 3.50s to 4.00s by hand', 'type']]))
  expect(fixes).toHaveLength(2)
  const mark = plan.marks.find((m) => m.what.includes('size fix'))!
  const [first, last] = [markAt(at, f.size, mark, mark.a)!, markAt(at, f.size, mark, mark.b)!]
  expect(first.w / last.w).toBeCloseTo(640 / 420)
  expect(plan.views.filter((v) => v.fix)).toHaveLength(1)
  // Its clip lies as long as it was at first, and then as it is
  const i = plan.clips.findIndex((c) => c.label === 'HARVEST')
  const [before, after] = plan.clips[i].work.filter((w) => w.how === 'start')
  expect(clipAt(plan, at, i, before.b)!.left).toBeCloseTo(-0.25)
  expect(clipAt(plan, at, i, after.b)!.left).toBeCloseTo(0)
  expect(clipAt(plan, at, i, END)).toMatchObject({ left: 0, part: 1 })
  for (const l of flights(plan)) if (!['home', 'together'].includes(l.why)) expect(plan.steps.some((s) => s.what === l.why)).toBe(true)
})

test('a film saved in steps is built in those steps: all its Parts first, then each is drawn, in the order it was', () => {
  const [w, box] = [(id: string, from: number) => word(id.toUpperCase(), from), (id: string, from: number) => ({ ...word(id.toUpperCase(), from), lane: 'layout' as const })]
  const parts = [w('title', 0.5), box('barn', 1.5), box('tree', 2.5), box('well', 3.5), w('end', 6)]
  const code = (...ids: string[]) => drawsOf(new Map([['one.html', ids.map((id) => `draw.${id} = () => 1`).join('\n')]]))
  let h: History | null = null
  for (const ids of [['title', 'end'], ['title', 'end', 'well'], ['title', 'end', 'well', 'barn'], ['title', 'end', 'well', 'barn', 'tree']]) h = withFilm(h, state(parts), 'ai', ids.length, true, code(...ids))
  const f = { ...told(), parts, story: storyOf(h, state(parts)) }
  const plan = planReplay(f)
  const drawn = plan.steps.filter((s) => s.what.endsWith(' drawn'))
  expect(drawn.map((s) => s.says)).toEqual(['WELL drawn', 'BARN drawn', 'TREE drawn'])
  expect(drawn.map((s) => s.on.on)).toEqual(['mark', 'mark', 'mark'])
  expect(Math.max(...plan.clips.map((c) => c.land))).toBeLessThan(drawn[0].a + 9)
  const own = plan.views.filter((v) => v.own && v.part !== null).map((v) => f.parts[v.part!].label)
  expect(own).toEqual(['TITLE', 'END', 'WELL', 'BARN', 'TREE'])
})

test('a film saved a whole Scene at a time is told as that: a Scene with all that is in it, then the next, and nothing drawn later or put right', () => {
  const files = ['one.html', 'two.html', 'three.html']
  const scenes = files.map((file, i) => ({ file, start: i * 4, end: i * 4 + 4 }))
  const parts = files.flatMap((file, scene) => Array.from({ length: 7 }, (_, i) => word(`${file[0]}${i}`, scene * 4 + i * 0.4, { file, scene, end: scene * 4 + 3.9, to: scene * 4 + 3.9 })))
  const now = (n: number) => filmNow(scenes.slice(0, n) as unknown as typeof rows, parts.filter((p) => p.scene < n), (p) => ({ ...p.box, text: p.label, size: 90 }), [])
  const text = (file: string) => parts.filter((p) => p.file === file).map((p) => `draw.${p.id} = () => 1`).join('\n')
  let h: History | null = null
  for (const n of [1, 2, 3]) h = withFilm(h, now(n), 'ai', n, true, drawsOf(new Map(files.slice(0, n).map((f) => [f, text(f)]))))
  expect(h!.saves.map((s) => [s.came.length, s.drew.length, s.redrew.length, s.fixed.length])).toEqual([[8, 0, 0, 0], [8, 0, 0, 0], [8, 0, 0, 0]])
  const film: Film = { ...told(), duration: 12, scenes, parts, story: null }
  const [plan, plain] = [planReplay({ ...film, story: storyOf(h, now(3)) }), planReplay(film)]
  expect(plan.steps.filter((s) => / fix | drawn/.test(s.what))).toEqual([])
  const lands = scenes.map((_, i) => plan.clips.flatMap((c, n) => (n === i || parts[n - 3]?.scene === i ? [c.land] : [])))
  expect(Math.max(...lands[0])).toBeLessThanOrEqual(Math.min(...lands[1]))
  expect(Math.max(...lands[1])).toBeLessThanOrEqual(Math.min(...lands[2]))
  // As rich as without a history: it is the same order
  expect(plan.steps.length).toBeGreaterThan(300)
  expect(Math.abs(plan.steps.length - plain.steps.length)).toBeLessThan(20)
})

test('no arrow goes to a Part of the list, or a Scene of the Library, that is scrolled out of view', () => {
  const f = FILMS['1 Scene, 19 Parts']
  const spots = (rows: number, tiles: boolean[]) =>
    planReplay({ ...f, unseen: { clips: [], moves: false, sounds: [], rows, tiles, panels: [] } }).hands.flatMap((h) => h.way.flatMap((l) => (l.to.on === 'panel' ? [l.to] : [])))
  expect(spots(Infinity, []).some((s) => s.panel === 'parts' && s.k >= 6)).toBe(true)
  expect(spots(Infinity, []).some((s) => s.panel === 'scenes')).toBe(true)
  const few = spots(6, [true])
  expect(few.some((s) => s.panel === 'parts')).toBe(true)
  expect(few.filter((s) => s.panel === 'scenes' || (s.panel === 'parts' && s.k >= 6))).toEqual([])
})

test('towards the end there are most arrows, with work that was kept for it', () => {
  const plan = planReplay(FILMS['1 Scene, 19 Parts'])
  const busy = (f: number) => handsThere(plan, f).length
  expect(busy(460)).toBeGreaterThanOrEqual(58)
  expect(busy(480)).toBeGreaterThanOrEqual(58)
  expect(busy(460)).toBeGreaterThan(busy(317))
})

test('of many Parts none is drawn before one of an earlier save, and nothing is done to one on the Stage before it is drawn', () => {
  // Long ones that are in each other's pictures, saved in another order than that of the film
  const parts = Array.from({ length: 24 }, (_, i) => ({ ...word(`P${i}`, 0.3 * i), end: 0.3 * i + 5, to: 0.3 * i + 5, lane: 'layout' as const }))
  const ids = parts.map((p) => p.id!)
  const code = (n: number) => drawsOf(new Map([['one.html', ids.filter((_, i) => (i * 7) % 24 < n).map((id) => `draw.${id} = () => 1`).join('\n')]]))
  let h: History | null = null
  for (const n of [0, 5, 9, 14, 19, 24]) h = withFilm(h, state(parts), 'ai', n, true, code(n))
  const story = storyOf(h, state(parts))!
  const plan = planReplay({ ...told(), parts, story })
  const save = new Map(story.drew.map((d) => [d.key, d.save]))
  const drawn = plan.steps.filter((s) => s.what.endsWith(' drawn'))
  expect(drawn).toHaveLength(24)
  const order = drawn.map((s) => save.get(plan.clips[s.clip].key)!)
  expect(order).toEqual([...order].sort((a, b) => a - b))
  for (const d of drawn) for (const s of plan.steps) if (s.mark && s.clip === d.clip) expect(s.a).toBeGreaterThanOrEqual(d.a)
})

test('no arrow goes to a row of the Timeline that is out of view, and nothing is heard there', () => {
  const f = FILMS['1 Scene, 19 Parts']
  const under = f.parts.map((p) => p.lane === 'light')
  const plan = planReplay({ ...f, unseen: { clips: [false, ...under], moves: true, sounds: [true], rows: 19, tiles: [], panels: [] } })
  const spots = plan.hands.flatMap((h) => h.way.flatMap((l) => [l.from, l.to]))
  expect(spots.filter((s) => s.on === 'lane' || (s.on === 'clip' && under[s.i - 1]))).toEqual([])
  expect(plan.cues.filter((c) => c.x?.on === 'clip' && under[c.x.i - 1])).toEqual([])
  // They are in the film all the same
  expect(plan.clips.every((c) => c.land <= LAST)).toBe(true)
  for (const [i, p] of f.parts.entries()) if (under[i]) expect(plan.lines.some((l) => l.did === `${p.label} placed`)).toBe(true)
  expect(plan.steps.some((s) => s.what.endsWith(' light'))).toBe(true)
})

test('at rest and at work an arrow is at a thing: none is sent to a panel that is not in sight', () => {
  const f = FILMS['5 Scenes, 30 Parts']
  const spots = (panels: ('code' | 'motion' | 'light')[], rows: number) =>
    planReplay({ ...f, unseen: { clips: [], moves: false, sounds: [], rows, tiles: [], panels } }).hands.flatMap((h) => h.way.flatMap((l) => [l.from, l.to]))
  expect(spots([], 40).some((s) => s.on === 'code')).toBe(true)
  expect(spots(['code', 'motion', 'light'], 0).filter((s) => s.on === 'code' || (s.on === 'panel' && s.panel !== 'scenes'))).toEqual([])
})

test('the frame round a Part stays while an arrow rests at it', () => {
  const f = FILMS['5 Scenes, 30 Parts']
  const [plan, where] = [planReplay(f), room(f)]
  for (const h of plan.hands)
    for (const l of h.way) {
      const spot = l.from
      if (l.why !== 'waits' || spot.on !== 'mark') continue
      const m = plan.marks.find((m) => m.what === spot.what)!
      for (const at of frames(Math.ceil(l.a), Math.floor(l.b))) expect(markAt(where, f.size, m, at)!.a).toBeGreaterThan(0.9)
    }
})

test('an arrow that writes code is at the end of what is written, and at a line in sight when its own has gone up', () => {
  const f = FILMS['5 Scenes, 30 Parts']
  for (const high of [260, 80]) {
    const [plan, where] = [planReplay(f), { ...room(f), code: { x: 1330, y: 60, w: 380, h: high } }]
    for (const h of plan.hands)
      for (const l of h.way) {
        const spot = l.from
        if (l.to !== spot || spot.on !== 'code') continue
        for (const at of frames(Math.ceil(l.a), Math.floor(l.b))) {
          const [up, tip] = [codeUp(plan, spot.scene, at, high), handAt(plan, where, h, at)]
          if (up % 1) continue // it goes up just now
          const row = Math.max(spot.row, up)
          const end = Math.min(where.code.x + where.code.w - 8, where.code.x + CODE_LEFT + writtenAt(plan.code.get(spot.scene)![row], at) * where.letter)
          expect(Math.abs(tip.x - end), `${l.why} at ${at}`).toBeLessThan(4)
          expect(Math.abs(tip.y - (where.code.y + (row - up + 0.5) * LINE)), `${l.why} at ${at}`).toBeLessThan(LINE / 2 + 4)
        }
      }
  }
})
