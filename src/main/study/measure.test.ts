import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, test } from 'vitest'
import { anyEdit, box, film, FPS, mix, person, photo, plain, shoot, W, type At } from './made-films'
import { measure } from './measure'

// Every number checked here is known, as the films are painted from numbers. Written as H.264 with grain, as real ones are.
const dir = mkdtempSync(join(tmpdir(), 'kapecut-measure-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
let made = 0
const path = (ext = 'mp4') => join(dir, `${++made}.${ext}`)
const never = new AbortController().signal
const look = (file: string) => measure({ file }, { stop: never })
const paint = async (frames: number, draw: (f: number) => Float32Array, o = {}) => look(await film(path(), frames, draw, o))

const LONG = { timeout: 180_000 }
const [ground, skin, other] = [photo(3), photo(20, 170, 420), photo(4)]
const white = plain([250, 250, 250])
const black = plain([3, 3, 3])
const ease = (t: number) => ((x) => x * x * (3 - 2 * x))(Math.min(1, Math.max(0, t)))
const out = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3
const hand = (f: number): At => ({ x: 0.006 * Math.sin(f / 2.8) + 0.003 * Math.sin(f / 1.2), y: 0.004 * Math.sin(f / 2.1 + 1) + 0.002 * Math.sin(f / 0.9), turn: 0.3 * Math.sin(f / 3.7) })

test('an edit nobody picked: each cut within a Frame, and none that is not there', LONG, async () => {
  const { known, paint: draw } = anyEdit(11, 14)
  const m = await paint(known.frames, draw)
  expect(new Set(known.cuts.map((c) => c.how)).size).toBeGreaterThan(3) // hard, jump, dissolve, fade, flash
  expect(m.cuts).toHaveLength(known.cuts.length)
  known.cuts.forEach((c, i) => expect(Math.abs(m.cuts[i].frame - c.frame), `${c.how} at ${c.frame}, got ${m.cuts[i].frame}`).toBeLessThanOrEqual(1))
  expect(m.scenes.map((s) => s.from)).toEqual([0, ...m.cuts.map((c) => c.frame)])
  expect(m.scenes.at(-1)!.to).toBe(known.frames)
})

test('a new picture every 2 Frames is a cut each; flashes, a whip pan, a change of light and words that pop up are none', LONG, async () => {
  const quick = await paint(40, (f) => shoot(f < 14 ? ground : photo(40 + Math.floor((f - 14) / 2)), {}))
  expect(quick.cuts.map((c) => c.frame)).toEqual([14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 38])

  const flashes = await paint(100, (f) => mix(person(shoot(ground, hand(f)), f, skin), white, f === 30 ? 0.9 : f === 31 ? 0.5 : f >= 65 && f < 69 ? 1 : 0))
  expect(flashes.cuts).toEqual([])
  expect(flashes.flashes.map((f) => f.frame)).toEqual([30, 65])

  const calm = await paint(110, (f) => {
    const x = f < 50 ? -0.4 : -0.4 + 0.9 * ease((f - 50) / 7)
    const blur = f > 50 && f < 57 ? 0.1 : 0
    const frame = shoot(ground, { x }, { x: blur, y: 0 }).map((v) => v * (1 - 0.5 * ease((f - 75) / 15)))
    return f % 40 < 20 ? frame : box(frame, [40, 330, 190, 46], [250, 250, 250])
  })
  expect(calm.cuts).toEqual([])
})

test('a video that fades in and out says so, and has no cut there', LONG, async () => {
  const m = await paint(90, (f) => mix(black, shoot(ground, {}), Math.min(1, f / 15, (89 - f) / 15)))
  expect(m.cuts).toEqual([])
  expect(m.opens!.to).toBeGreaterThanOrEqual(13)
  expect(m.opens!.to).toBeLessThanOrEqual(17)
  expect(Math.abs(m.closes!.from - 74)).toBeLessThanOrEqual(2)
})

test('things on a plain ground say nothing about a camera: unsure, with no move named, and each move told by itself', LONG, async () => {
  const m = await paint(90, (f) => {
    const frame = box(plain([233, 230, 223]), [20 + 140 * out((f - 20) / 14), 250, 70, 70], [30, 40, 60])
    return f < 50 ? frame : box(frame, [30, 380, 200, 60], [230, 90, 70])
  })
  expect(m.scenes[0].camera).toMatchObject({ state: 'unsure', moves: [], shake: null })
  expect(m.scenes[0].camera.doubts[0].why).toBe('flat')
  const [slide, pop] = m.moves
  expect(slide).toMatchObject({ way: 'moves', how: 'slides', curve: 'out-3' })
  expect(Math.abs(slide.start - 20)).toBeLessThanOrEqual(1)
  expect(Math.abs(slide.long - 14)).toBeLessThanOrEqual(1.5)
  expect(Math.abs(slide.by.x! - 140)).toBeLessThan(5)
  expect(pop).toMatchObject({ first: 50, last: 50, way: 'in', how: 'at once' })
  // Where nothing moves: from the end of the slide to the pop, and after it.
  expect(m.scenes[0].rests.some((r) => Math.abs(r.from - 34) <= 3 && r.to === 50)).toBe(true)
})

test('words that pop up over footage are found though all of it moves', LONG, async () => {
  const m = await paint(100, (f) => {
    const frame = person(shoot(ground, hand(f)), f, skin)
    return f < 40 || f >= 70 ? frame : box(frame, [30, 340, 210, 50], [250, 250, 250])
  })
  expect(m.cuts).toEqual([])
  expect(m.moves.map((v) => v.first)).toEqual([40, 70])
})

test('sound hits are within 20 ms, also quiet ones over music that never stops', LONG, async () => {
  const hits = [0.5, 1.2, 1.9]
  const click = hits.map((t) => `between(t,${t},${t + 0.05})`).join('+')
  const m = await paint(80, () => shoot(ground, {}), { sound: `0.25*sin(2*PI*110*t)*min(1,t*4)+0.12*sin(2*PI*5000*t)*(${click})` })
  expect(m.sound).toBe(true)
  const heard = m.sounds.filter((s) => s.time > 0.3)
  expect(heard).toHaveLength(hits.length)
  hits.forEach((t, i) => expect(Math.abs(heard[i].time - t)).toBeLessThanOrEqual(0.02))
})

test("a phone's video: turned on its side, and Frames missing here and there", LONG, async () => {
  const file = await film(path(), 60, (f) => shoot(f < 33 ? ground : other, {}))
  const turned = path('mov')
  execFileSync('ffmpeg', ['-v', 'error', '-display_rotation', '90', '-i', file, '-c', 'copy', turned])
  const m = await look(turned)
  expect([m.width, m.height]).toEqual([480, 270])
  expect(m.cuts.map((c) => c.frame)).toEqual([33])
  const uneven = path()
  execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', "select='not(eq(mod(n,7),3))'", '-fps_mode', 'vfr', '-c:v', 'libx264', uneven])
  const n = await look(uneven)
  expect(n.steady).toBe(false)
  expect(n.cuts).toHaveLength(1)
  expect(Math.abs(n.cuts[0].time - 33 / FPS)).toBeLessThanOrEqual(1.5 / n.fps)
})

test('the result holds numbers, colours and a few fixed words: nothing of the picture or the sound', LONG, async () => {
  const m = await paint(70, (f) => shoot(f < 35 ? ground : other, { zoom: 1 + f / 700 }), { sound: '0.3*sin(2*PI*440*t)' })
  const words = new Set<string>()
  const walk = (v: unknown): void => {
    if (typeof v === 'string') words.add(v)
    else if (v && typeof v === 'object') {
      if (Array.isArray(v)) expect(v.filter((x) => typeof x === 'number')).toEqual([]) // no rows of numbers
      Object.values(v).forEach(walk)
    }
  }
  walk(m)
  for (const w of words) expect(w).toMatch(/^(#[0-9a-f]{6}|[a-z][a-z0-9 -]{1,30})$/)
  expect(JSON.stringify(m).length).toBeLessThan(6000)
})
