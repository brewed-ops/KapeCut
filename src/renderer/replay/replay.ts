import { clipName } from '../viewer/clip-name'
import { MEMBERS, type Member } from '../crew/motion'
import type { Sfx } from '../crew/sounds'
import { EASES, type PartEdit } from '../viewer/edits'
import { fullColour, PART_EASES, PART_LANES, type FilmPart, type PartLane } from '../viewer/parts'
import type { Size } from '../viewer/project'
import { stepsOf, type ClipWork, type Mark, type Spot, type Step } from './steps'
import { namesOf, type Fix, type Story } from './story'

/**
 * Replay build (#78, ADR 0026): the finished film put together again in 9.6 s, as a pure function of the film and the Frames, 60 a
 * second, since the key. Nothing here knows a window or a clock: replay-ui.ts says where things are (Room) and light.ts draws it. The
 * curves and numbers are those of the promo's build (skills/templates/built-in-the-dark/editor.js), counted from its key; what is done
 * is only what the film has (steps.ts), in the order of the film, or of its making where that is known (story.ts).
 */
export type Film = {
  size: Size
  duration: number
  scenes: readonly { file: string; start: number; end: number; speed?: number }[]
  /** In film order, as filmParts gives them. */
  parts: readonly FilmPart[]
  /** Sound in Project time. */
  sounds: readonly { start: number; end: number; name?: string; volume?: number }[]
  /** What each Part's Scene gives it, with the hand edits over that; in the order of parts. */
  values?: readonly (PartEdit | undefined)[]
  /** The joins, by the Scene they lead into. */
  joins?: readonly { scene: number; kind: string }[]
  beats?: readonly { name: string; time: number }[]
  /** The page of each Scene, as text; undefined for one not read. */
  code?: readonly (string | undefined)[]
  story?: Story | null
  /** What is out of view: of the Timeline by clip, the dots, and by sound; and of the Library by Scene. rows: how many of the list of Parts are in view. panels: those that are not in sight at all. */
  unseen?: { clips: readonly boolean[]; moves: boolean; sounds: readonly boolean[]; rows: number; tiles: readonly boolean[]; panels: readonly ('code' | 'motion' | 'light')[] }
}
export type Lane = 'scenes' | PartLane
export type Point = { x: number; y: number }
export type Rect = Point & { w: number; h: number }
/** Where things are, in window px. Pure too: the same Room and Frame give the same picture. */
export type Room = {
  view: { w: number; h: number }
  stage: Rect
  timeline: Rect
  /** The things the first ones wait at before the key, for those that are in sight (replay-ui.ts names them). */
  homes: readonly Point[]
  /** Px a letter of the code is wide, and a text on a clip. */
  letter: number
  wide(text: string): number
  /** Where cards come from: the Scenes' tiles, the Timeline, the panels. */
  from: readonly [Point, Point, Point]
  dock: Point
  /** The true place of clip i; null while it has none on screen. */
  clip(i: number): Rect | null
  /** Where the panels are; null for one that is not on screen. */
  code: Rect | null
  motion: Rect | null
  /** The swatch of the film's light colour k, and the tile of Scene i. */
  swatch(k: number): Rect | null
  tile(i: number): Rect | null
  /** The list of Parts, and how high a row of it is. */
  parts: (Rect & { row: number }) | null
  /** The Lane of the dots, and the row of a sound; null while it is out of sight. */
  lane(lane: 'moves' | 'sound', row: number): Rect | null
}

const { sin, cos, exp, abs, min, max, round, floor, hypot, PI } = Math
export const clamp = (x: number, a = 0, b = 1) => min(b, max(a, x))
export const mix = (a: number, b: number, k: number) => a + (b - a) * k
/** Always the same uneven number for the same n, 0 to 1. */
export const hash = (n: number) => ((n = sin(n * 127.1 + 311.7) * 43758.5453), n - floor(n))
/** Past its place by a little, then into it. */
export const back = (k: number) => ((k = clamp(k)), 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2)
export const jerk = (k: number) => ((k = clamp(k)), k * k * k * (k * (k * 6 - 15) + 10))
export const out3 = (k: number) => 1 - (1 - clamp(k)) ** 3
const keys = (x: number, all: readonly (readonly [number, number])[]) => {
  const i = all.findIndex(([at]) => at > x)
  if (i < 0) return all.at(-1)![1]
  if (!i) return all[0][1]
  const [[a, p], [b, q]] = [all[i - 1], all[i]]
  return mix(p, q, (x - a) / (b - a))
}

/** The key is let go and the first cards fly. */
const OPEN = 5
/** The last Frame of work: then the arrows meet, and the film spools back. */
export const LAST = 518
/** The film bursts out of the editor. */
export const END = 551
const BURST = 22
/** Seconds from the key until the film plays. */
export const PLAY_AT = (END + BURST) / 60
const FLY = 17 // Frames a clip is in the air
const CARD = 15 // and a card
const CARDS_LIE = 25 // Frames until a view's cards are one picture

// From which Frame on a picture comes, in how many pieces, and from where
const VIEWS = [[10, 3, 0], [42, 2, 1], [60, 3, 0], [77, 2, 2], [98, 3, 1], [118, 4, 0], [132, 3, 2], [152, 4, 0], [169, 4, 1], [182, 2, 0], [197, 3, 2], [217, 2, 0], [240, 3, 1], [262, 3, 1], [277, 4, 0], [302, 2, 2], [313, 3, 0], [325, 2, 0], [349, 4, 1], [366, 3, 0], [385, 3, 1], [401, 2, 2], [427, 4, 0], [449, 2, 1], [469, 3, 2], [484, 2, 0], [505, 4, 1]] as const
type Share = readonly [number, number, number, number]
const PIECES: Record<2 | 3 | 4, readonly Share[]> = {
  2: [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]],
  3: [[0, 0, 0.36, 1], [0.36, 0, 0.36, 1], [0.72, 0, 0.28, 1]],
  4: [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
}
/** A tall film in three: strips of a third of it would be slivers. */
const BANDS: readonly Share[] = [[0, 0, 1, 0.36], [0, 0.36, 1, 0.36], [0, 0.72, 1, 0.28]]

type Work = { a: number; b: number } & ClipWork
/** key: its name in the history. flies: carried in by an arrow; the others of a very long film are just there. land: the Frame it lies in its place. */
export type Clip = { key: string; lane: Lane; start: number; end: number; label: string; land: number; flies: boolean; work: Work[] }
/** One moment of the film coming in as cards. picture: its place in plan.pictures. part, scene: what it is there for. own: it is that Part's coming. fix: what is put right in it. of: the Part each card is of, null for its Scene. */
export type View = { a: number; picture: number; cards: readonly Share[]; from: 0 | 1 | 2; scene: number; part: number | null; own: boolean; fix?: Fix; of: (number | null)[] }
export type Shape = 'drop' | 'frame' | 'mark' | 'ring'
type Light = { why: string; shape: Shape; a: number; b: number; from: number; to: number; wide: number; on: 'view' | 'stage'; color: string | null }
/** why: the step it is of, or 'waits', 'home', 'together'. */
type Leg = { a: number; b: number; from: Spot; to: Spot; bow: number; why: string; tap?: number }
/** from: the Frame it comes out. until: it is home. big: one of the first eight. */
type Hand = { who: number; k: number; from: number; until: number; big: boolean; way: Leg[] }
/** x: what it is heard at, for left and right; null: the middle. gain: 1 is the loudest any of them is. */
type Cue = { at: number; sfx: Sfx; gain: number; rate: number; x: Spot | null }
export type Done = Step & { a: number; b: number }
export type Plan = {
  film: Film
  still: boolean
  /** All that is done, in the order it begins. */
  steps: Done[]
  /** The Scene strips, then the Parts. */
  clips: Clip[]
  lines: { at: number; member: Member; did: string }[]
  /** The moments of the film that are shown, in Project time, in the order they are needed. */
  pictures: number[]
  views: View[]
  /** until: the arrow that drew it has left. */
  marks: (Done & { mark: Mark; until: number })[]
  /** The lines of code that are written, by Scene. */
  code: Map<number, (Done & { code: { scene: number; line: number; text: string } })[]>
  /** When each dot of the moves Lane is there: the Parts that begin, then the beats. */
  dots: number[]
  /** When the film's light colours are there, in its order. */
  colours: number[]
  hands: Hand[]
  lights: Light[]
  cues: Cue[]
}

const MANY = 80 // clips that arrows carry
const MOST = VIEWS.length // pictures
const GAP = 0.2 // s between two moments: any nearer they look alike
const OWN = 22 // of the pictures, by which the last Part has come: what is left is for its details and for the film to go on
const COME = 24 // and by which it has when others lie between: the film is full to the end
const HAIR = 1e-6

type Moment = { t: number; scene: number; part: number | null; own: boolean; save: number; fix?: Fix }
/** How far a Part has to be on to be seen in its place. */
const settled = (p: { start: number; end: number }) => p.start + min(0.6, (p.end - p.start) * 0.45)

/** The moments of the film that are shown, each once: one at which each Part has just come, one of each Scene, and more in the longest gaps. */
function momentsOf(film: Film, clips: readonly Clip[], came: (i: number) => number): Moment[] {
  const { duration: T, scenes, parts, story } = film
  const all: Moment[] = []
  const gap = min(GAP, T / 4)
  const free = (t: number) => all.every((m) => abs(m.t - t) >= gap - HAIR)
  const sceneAt = (t: number) => max(0, scenes.findIndex((s) => t >= s.start && t < s.end))
  const thin = <X,>(list: X[], most: number) => (list.length > most ? Array.from({ length: most }, (_, n) => list[floor((n * list.length) / most)]) : list)
  const fixes = (story?.fixes ?? []).filter((f) => f.what === 'size' || f.what === 'place').slice(-5)
  const most = OWN - fixes.length
  // Between its settling and its end, at the first moment that nothing else has
  const into = (from: number, to: number) => {
    for (let t = from; t < to - HAIR; t += gap / 2) if (free(t)) return t
  }
  const n = scenes.length
  const playing = scenes.flatMap((s, i) => (s.end > s.start ? [i] : []))
  const news = parts.flatMap((p, i) => (clips[n + i].flies ? [{ p, i }] : [])).sort((a, b) => a.p.start - b.p.start)
  const bare = thin(playing.filter((i) => !news.some(({ p }) => p.scene === i)), most)
  for (const { p, i } of thin(news, max(most - bare.length, 8))) {
    const t = into(settled(p), min(p.end, T))
    if (t !== undefined) all.push({ t, scene: p.scene, part: i, own: true, save: came(n + i) })
  }
  for (const i of thin(playing.filter((i) => !all.some((m) => m.scene === i)), max(0, most - all.length))) {
    const t = into(mix(scenes[i].start, scenes[i].end, 0.5), scenes[i].end)
    if (t !== undefined) all.push({ t, scene: i, part: null, own: true, save: came(i) })
  }
  // What was put right on the Stage has a picture of its own
  for (const fix of fixes) {
    const i = clips.findIndex((c) => c.key === fix.key) - n
    const t = i < 0 || !clips[n + i].flies || !parts[i].box ? undefined : into(mix(parts[i].start, parts[i].end, 0.55), min(parts[i].end, T))
    if (t !== undefined) all.push({ t, scene: parts[i].scene, part: i, own: false, save: fix.save + 0.5, fix })
  }
  // The newest Part that shows, else its Scene
  const more = (t: number) => {
    const on = parts.flatMap((p, i) => (p.start <= t && t < p.end && clips[n + i].flies ? [i] : []))
    const part = on.filter((i) => parts[i].box).at(-1) ?? on.at(-1) ?? null
    const scene = part === null ? sceneAt(t) : parts[part].scene
    all.push({ t, scene, part, own: false, save: part === null ? came(scene) : came(n + part) })
  }
  const last = max(0, ...all.map((m) => m.t))
  // After the last Part has come: the film goes on to its end
  const rest = clamp(floor((T - last) / gap + HAIR) - 1, 0, MOST - max(COME, all.length))
  for (let k = 1; k <= rest; k++) more(mix(last, T, k / (rest + 1)))
  while (all.length < COME + rest) {
    const at = [0, ...all.map((m) => m.t).sort((a, b) => a - b).filter((t) => t <= last + HAIR), ...(all.length ? [] : [T])]
    const [wide, a] = at.slice(1).reduce(([w, a], t, i) => (t - at[i] > w ? [t - at[i], at[i]] : [w, a]), [0, 0])
    if (wide < 2 * gap) break
    more(a + wide / 2)
  }
  if (!all.length) more(T / 2)
  return all.sort((a, b) => a.save - b.save || a.t - b.t)
}

/** The pieces a picture comes in: the one with the Part in it whole, and what is round that. */
function piecesOf(size: Size, box: Rect | undefined, n: 2 | 3 | 4, other: boolean): readonly Share[] {
  const tall = size.h > size.w
  if (!box) return tall && n === 3 && other ? BANDS : PIECES[n]
  const across = tall || box.w > size.w * 0.62 // bands from top to bottom, else columns
  let [a, b] = across ? [box.y / size.h, (box.y + box.h) / size.h] : [box.x / size.w, (box.x + box.w) / size.w]
  const mid = clamp((a + b) / 2)
  ;[a, b] = [clamp(min(a, mid - 0.09)), clamp(max(b, mid + 0.09))]
  if (a < 0.14) a = 0
  if (b > 0.86) b = 1
  const band = (from: number, to: number): Share[] => {
    if (to - from < 0.01) return []
    const whole: Share = across ? [0, from, 1, to - from] : [from, 0, to - from, 1]
    const [x, y, w, h] = whole
    return to - from < 0.45 ? [whole] : across ? [[x, y, 0.5, h], [0.5, y, 0.5, h]] : [[x, y, w, 0.5], [x, 0.5, w, 0.5]]
  }
  if (b - a > 0.8) return PIECES[n] // it is nearly all of the picture
  return [across ? ([0, a, 1, b - a] as const) : ([a, 0, b - a, 1] as const), ...(b - a > 0.55 ? [...band(0, a), ...band(b, 1)].slice(0, 3) : [...band(0, a), ...band(b, 1)])]
}

/** Everything about a replay that does not change while it runs. still: reduced motion. */
export function planReplay(film: Film, still = false): Plan {
  const { scenes, parts, sounds, story } = film
  const step = max(1, (scenes.length + parts.length) / MANY)
  const flies = (i: number) => floor(i / step) !== floor((i - 1) / step)
  const names = namesOf(scenes, parts)
  const came = (i: number) => story?.came.get(names[i]) ?? 0
  const drawn = new Map(story?.drew.flatMap((d) => (d.again ? [] : [[d.key, d.save]])))
  const seenFrom = (i: number) => drawn.get(names[i]) ?? came(i) // with which save it is to be seen on the Stage
  const clips: Clip[] = [
    ...scenes.map((s) => ({ lane: 'scenes' as Lane, start: s.start, end: s.end, label: clipName(s.file) })),
    ...parts.map((p) => ({ lane: p.lane as Lane, start: p.start, end: p.end, label: p.label })),
  ].map((c, i) => ({ ...c, key: names[i], land: 0, flies: flies(i), work: [] }))

  const moments = momentsOf(film, clips, seenFrom)
  const comes = moments.reduce((last, m, i) => (m.own ? i : last), 0) // the last thing that is new
  const after = moments.length - comes - 1
  const room = MOST - (moments.at(-1)!.fix ? 1 : 0) // the last picture comes too late to put something right in it
  const until = max(comes + 1, min(COME, room - after))
  const slots = moments.map((_, i) => VIEWS[i <= comes ? floor((i * until) / (comes + 1)) : until + floor(((i - comes - 0.5) * (room - until)) / after)])
  const views = moments.map((m, i): View => {
    const [a, n, from] = slots[i]
    const cards = piecesOf(film.size, m.part === null ? undefined : parts[m.part].box, n, i % 2 === 1)
    // Each card is of the Part that lies in it: the one the picture is for, else one that shows then and has its middle there
    const taken = new Set<number>()
    const of = cards.map(([x, y, w, h], k) => {
      const inIt = (p: number) => {
        const box = parts[p].box
        if (!box) return false
        const [mx, my] = [(box.x + box.w / 2) / film.size.w, (box.y + box.h / 2) / film.size.h]
        return mx >= x && mx < x + w && my >= y && my < y + h
      }
      const shows = (p: number) => parts[p].start <= m.t && m.t < parts[p].end && clips[scenes.length + p].flies
      const p = k === 0 && m.part !== null && (parts[m.part].box ? cards.length < 4 || inIt(m.part) : true) ? m.part : (m.part !== null && !taken.has(m.part) && inIt(m.part) ? m.part : parts.findIndex((_, p) => !taken.has(p) && p !== m.part && shows(p) && inIt(p)))
      if (p < 0) return null
      taken.add(p)
      return p
    })
    return { a, picture: i, cards, from, scene: m.scene, part: m.part, own: m.own, ...(m.fix && { fix: m.fix }), of }
  })
  landAll(film, clips, views, came, (i) => seenFrom(i) > came(i))

  const here: Member[] = ['scenes', ...PART_LANES.filter((l) => parts.some((p) => p.lane === l)), ...(sounds.length ? ['sound' as const] : []), 'code', ...(parts.length ? ['review' as const] : [])]
  const steps = timed(film, clips, stepsOf({ film, clips, views, moments: moments.map((m) => m.t), here, fixes: story?.fixes ?? [], drew: story?.drew ?? [], last: LAST }), came)
  if (!still) for (const s of steps) if (s.work) clips[s.clip].work.push({ a: s.a, b: s.b, ...s.work })
  const shown = still ? views.filter((_, i) => i % 3 === 0) : views
  const marks = still ? [] : steps.flatMap((s) => (s.mark ? [{ ...s, mark: s.mark, until: s.b }] : []))
  const code: Plan['code'] = new Map()
  for (const s of steps) if (s.code) code.set(s.code.scene, [...(code.get(s.code.scene) ?? []), { ...s, code: s.code }])
  for (const all of code.values()) all.forEach((s, row) => (s.on = steps.find((d) => d.what === s.what)!.on = { on: 'code', scene: s.code.scene, row })) // in the order they are written

  const lines: Plan['lines'] = steps.flatMap((s) => (s.quiet ? [] : [{ at: s.what.endsWith(' comes') ? s.b : s.a + 4, member: s.who, did: s.says }]))
  clips.forEach((c, i) => (!c.flies || film.unseen?.clips[i]) && lines.push({ at: c.land + 3, member: c.lane, did: `${c.label} placed` }))
  for (const g of story?.gone ?? []) {
    const after = clips.reduce((at, c, i) => (came(i) <= g.save && c.land > at ? c.land : at), 0)
    lines.push({ at: min(after + 24, LAST - 4), member: 'scenes', did: `${g.name} taken out again` })
  }
  lines.sort((a, b) => a.at - b.at)

  const landing = (i: number) => clips[scenes.length + i].land
  const when = (what: string) => steps.find((s) => s.what === what)?.a
  const dots = [...parts.flatMap((p, i) => (p.begins ? [when(`part ${i} moment`) ?? landing(i)] : [])), ...(film.beats ?? []).map((b, i) => when(`beat ${i}`) ?? clips[max(0, scenes.findIndex((s) => b.time >= s.start && b.time < s.end))].land)]
  const seen = new Set<string>()
  const colours = parts.flatMap((p, i) => {
    if (p.lane !== 'light' || !p.color || seen.has(fullColour(p.color))) return []
    seen.add(fullColour(p.color))
    return [when(`part ${i} light`) ?? landing(i)]
  })
  const lights = still ? [] : lightsOf(film, clips, steps)
  const hands = still ? [] : handsOf(steps)
  // What an arrow rests on stays to be seen
  for (const m of marks) for (const h of hands) for (const l of h.way) if (l.why === 'waits' && l.from.on === 'mark' && l.from.what === m.what) m.until = max(m.until, l.b)
  return { film, still, steps, clips, lines, pictures: moments.map((m) => m.t), views: shown, marks, code, dots, colours, hands, lights, cues: cuesOf(clips, film.unseen?.clips ?? [], shown, lights, hands, marks, still) }
}

/** When each clip lies there: with its own picture, else between those beside it. A Part never before its Scene, nothing before what it was made after. */
function landAll({ scenes, parts }: Film, clips: Clip[], views: readonly View[], came: (i: number) => number, later: (i: number) => boolean) {
  const n = scenes.length
  const order = [...clips.keys()].sort((a, b) => came(a) - came(b) || clips[a].start - clips[b].start || a - b)
  const at = new Map<number, number>()
  for (const v of views) {
    if (!v.own) continue
    if (v.part !== null && later(n + v.part)) continue // it lies there before it is drawn
    if (v.part !== null) at.set(n + v.part, v.a + 9)
    else at.set(v.scene, v.a + 7)
  }
  // The first Scene is there before all that is in it
  const first = order.find((i) => i < n)
  if (first !== undefined) at.set(first, 17)
  const known = order.filter((i) => at.has(i))
  let [before, next] = [17, 0]
  let gap: number[] = []
  const fill = (to: number) => {
    gap.forEach((i, k) => at.set(i, round(mix(before, to, (k + 1) / (gap.length + 1)))))
    gap = []
  }
  for (const i of order) {
    if (i !== known[next]) {
      gap.push(i)
      continue
    }
    next++
    fill(max(before, at.get(i)!))
    before = max(before, at.get(i)!)
  }
  fill(max(before + 4, min(LAST - 90, before + gap.length * 4)))
  for (const v of views) if (v.own && v.part !== null && later(n + v.part)) at.set(n + v.part, min(at.get(n + v.part)!, v.a + 4))
  for (const i of clips.keys()) clips[i].land = at.get(i)!
  // Scenes first: some Frames before the first thing in them
  for (const i of scenes.keys()) clips[i].land = max(17, min(clips[i].land, ...parts.flatMap((p, k) => (p.scene === i ? [clips[n + k].land - 9] : []))))
  parts.forEach((p, k) => (clips[n + k].land = max(clips[n + k].land, clips[p.scene].land + 5)))
}

const HOW_MANY = [[8, 9], [29, 11], [70, 17], [119, 25], [191, 35], [317, 40], [371, 52], [460, 66], [518, 72]] as const // arrows out: more and more
const ALL = 72
const STEPS = 560 // more than so many cannot be seen
export const FIRST = 9 // out before the key, at most
const TRAVEL = 11 // Frames an arrow flies to its next work

/** Gives each step its time: what belongs to a picture or a clip that comes has it already, the rest is done as soon as it can be, more and more at once. */
function timed({ duration, sounds }: Film, clips: readonly Clip[], all: Step[], came: (i: number) => number): Done[] {
  const steps = [...all].sort((a, b) => a.rank - b.rank).slice(0, STEPS)
  const done = new Map<string, number>()
  const out: Done[] = []
  const put = (s: Step, a: number, b = a + s.len) => (done.set(s.what, b), out.push({ ...s, a, b }))
  const sweep = (t: number) => mix(HEARD[0], HEARD[1], clamp(t / duration))
  const waits: Step[] = []
  for (const s of steps) {
    if (s.what.endsWith(' comes')) put(s, clips[s.clip].land - FLY, clips[s.clip].land + 3)
    else if (s.at !== undefined) put(s, s.at, min(s.at + s.len, LAST))
    else if (s.on.on === 'lane' && s.len === 0) put(s, sweep(sounds[s.on.row].start), sweep(s.on.to))
    else waits.push(s)
  }
  const score = (s: Step) => (s.clip < 0 ? 0 : clips[s.clip].land) + s.rank * 15
  waits.sort((a, b) => score(a) - score(b))
  const has = new Set([...waits.map((s) => s.what), ...done.keys()]) // what was left out holds nobody up
  const landed = (save: number) => max(0, ...clips.map((c, i) => (came(i) <= save ? c.land : 0)))
  const from = new Map(waits.map((s) => [s, max(s.clip < 0 ? 20 : clips[s.clip].land + 7, s.save === undefined ? 0 : landed(s.save) + 6)]))
  const stop = LAST - 12
  const weight = (f: number) => max(3, keys(f, HOW_MANY) - 14) * (f > 420 ? 2.6 : 1) // some are at the pictures all the time
  let rest = 0
  for (let f = 20; f <= stop; f++) rest += weight(f)
  const writing = (f: number) => out.filter((s) => s.code && s.a <= f && f < s.b + 6).length
  // The code is that of the Scene that came last: from its landing until the next one
  const pages = [...new Set(waits.flatMap((s) => (s.code ? [s.code.scene] : [])))].map((scene) => ({ scene, from: clips[scene].land })).sort((a, b) => a.from - b.from || a.scene - b.scene)
  const open = (s: Step, f: number) => {
    const i = pages.findIndex((p) => p.scene === s.code!.scene)
    return f >= pages[i].from && (!pages[i + 1] || f + s.len < pages[i + 1].from)
  }
  // Code has its own share of the time: all in its one panel it would be a heap, and leave the rest of the window empty
  const lots = [waits.filter((s) => !s.code), waits.filter((s) => s.code)].map((list) => ({ list, share: 0 }))
  for (let f = 20; f <= stop; f++) {
    for (const lot of lots) {
      if (lot === lots[1]) {
        // As much of a page as there is time for, until the next one comes
        const i = pages.filter((p) => p.from + 7 <= f).length - 1
        if (i < 0) continue
        const mine = lot.list.filter((s) => s.code!.scene === pages[i].scene).length
        lot.share = min(4, (f === pages[i].from + 7 ? 1 : lot.share) + mine / max(1, (pages[i + 1]?.from ?? stop) - 30 - f))
      } else lot.share = min(6, lot.share + (lot.list.length * weight(f)) / rest)
      while (lot.share >= 1) {
        if (lot === lots[1] && writing(f) >= 3 + f / 90) break
        const i = lot.list.findIndex((s) => from.get(s)! <= f && (!s.code || open(s, f)) && (s.needs ?? []).every((n) => !has.has(n) || (done.get(n) ?? Infinity) <= f))
        if (i < 0) break
        const [s] = lot.list.splice(i, 1)
        put(s, f, min(f + s.len, LAST))
        lot.share--
      }
    }
    rest -= weight(f)
  }
  // What makes a clip whole is never left out
  for (const s of lots[0].list) if (s.work) put(s, max(LAST - 16, ...(s.needs ?? []).map((n) => done.get(n) ?? 0)), LAST)
  return out.sort((a, b) => a.a - b.a)
}

/** Light, each on something that is done just then: a Scene that lands, a colour, a camera move; and once all is there. */
function lightsOf({ parts, scenes }: Film, clips: readonly Clip[], steps: readonly Done[]): Light[] {
  // The colour of the light that is on at that moment of the film; too dark a one is not seen
  const lit = (t: number) => {
    const on = parts.filter((p) => p.lane === 'light' && p.color && p.start <= t && t < p.end).at(-1)
    const color = on && fullColour(on.color!)
    return color && !/^#(?:[0-3].){3}$/.test(color) ? color : null
  }
  const could: (Light & { first: number })[] = steps.flatMap((s): (Light & { first: number })[] => {
    const p = s.clip >= scenes.length ? parts[s.clip - scenes.length] : null
    if (s.what.endsWith(' light')) return [{ first: 0, why: s.what, shape: 'drop', a: s.a, b: s.a + 40, from: 0.06, to: 0.6, wide: 13, on: 'view', color: fullColour(p!.color!) }]
    if (s.what.endsWith(' move')) return [{ first: 1, why: s.what, shape: 'frame', a: s.a, b: s.a + 30, from: 0.1, to: 0.6, wide: 11, on: 'stage', color: lit(p!.start) }]
    if (s.what.startsWith('scene') && s.what.endsWith(' comes') && s.clip) return [{ first: 2, why: s.what, shape: 'ring', a: s.b, b: s.b + 34, from: 0.06, to: 0.5, wide: 13, on: 'view', color: lit(clips[s.clip].start) }]
    if (/^part \d+ (size|place) fix/.test(s.what)) return [{ first: 0.5, why: s.what, shape: 'ring', a: s.b, b: s.b + 28, from: 0.05, to: 0.42, wide: 11, on: 'stage', color: lit(p!.start) }]
    if (/^part \d+ comes$/.test(s.what) && p!.lane === 'type') return [{ first: 3, why: s.what, shape: 'ring', a: s.b, b: s.b + 30, from: 0.05, to: 0.42, wide: 10, on: 'stage', color: lit(p!.start) }]
    return []
  })
  const lights: Light[] = []
  for (const { first: _, ...l } of could.filter((l) => l.b < LAST - 12).sort((a, b) => a.first - b.first || a.a - b.a)) if (lights.length < 7 && lights.every((o) => abs(o.a - l.a) > 44)) lights.push(l)
  lights.sort((a, b) => a.a - b.a)
  return [...lights, { why: 'together', shape: 'ring', a: LAST - 9, b: LAST + 19, from: 0.1, to: 0.58, wide: 13, on: 'view', color: lit(0) }]
}

/** From when until when the sound is drawn out, along the whole film. */
const HEARD = [30, 400] as const
const HOME = 19 // and it takes to be gone
const IDLE = 30 // Frames an arrow may wait for its next work; with less than that to come it goes home
/** Who does what: each step has an arrow of its own member, one that is there and free, else a new one. One with nothing left goes home. */
function handsOf(steps: readonly Done[]): Hand[] {
  type Line = { who: number; jobs: Done[]; end: number }
  const all: Line[] = []
  const stays = (end: number) => end >= LAST - 44 // too late to go home: it is there when they come together
  for (const s of steps) {
    const who = MEMBERS.indexOf(s.who)
    // While there is room for more arrows another one comes for it, and that one goes home. With nearly all of them out, one that has just finished hurries to it
    const out = all.filter((h) => stays(h.end) || h.end + HOME > s.a - TRAVEL).length
    const free = out < keys(s.a, HOW_MANY) - 4 ? [] : all.filter((h) => h.who === who && h.end + (out < ALL - 8 ? TRAVEL - 2 : 3) <= s.a && (stays(h.end) || s.a - h.end <= IDLE + TRAVEL))
    const h = free.reduce<Line | undefined>((best, h) => (!best || h.end > best.end ? h : best), undefined)
    if (h) (h.jobs.push(s), (h.end = max(h.end, s.b)))
    else all.push({ who, jobs: [s], end: s.b })
  }
  return all.map(({ who, jobs, end }, k) => {
    const waits = k < FIRST && jobs[0].a < 100 // each at a thing of the window, before the key
    const way: Leg[] = []
    let p: Spot = waits ? { on: 'home', k } : { on: 'dock' }
    let t = waits ? 2 + k * 1.3 : max(0, jobs[0].a - TRAVEL - 2)
    const from = waits ? -Infinity : t
    for (const j of jobs) {
      const go = max(t, j.a - TRAVEL)
      if (go > t) way.push({ a: t, b: go, from: p, to: p, bow: 0, why: 'waits' })
      const there = max(j.a, min(go + 8, j.b - 1), go + 1) // the first ones have just heard the key
      way.push({ a: go, b: there, from: p, to: j.on, bow: (hash(k + j.a) - 0.5) * 0.4, why: j.what })
      way.push({ a: there, b: max(there, j.b), from: j.on, to: j.on, bow: 0, why: j.what, ...(j.tap && { tap: there }) })
      ;[t, p] = [max(there, j.b), j.on]
    }
    if (!stays(end)) {
      way.push({ a: t, b: t + 5, from: p, to: p, bow: 0, why: 'waits' }, { a: t + 5, b: t + HOME, from: p, to: { on: 'dock' }, bow: (hash(k + 5) - 0.5) * 0.4, why: 'home' })
      return { k, who, from, until: t + HOME, big: k < 8, way }
    }
    // The film is there: those still out come together, and are gone in the light
    const meet: Spot = { on: 'meet', x: hash(k + 0.3) - 0.5, y: hash(k + 0.6) - 0.5 }
    const a = max(t, LAST + 1 + hash(k) * 10)
    way.push({ a: t, b: a, from: p, to: p, bow: 0, why: 'waits' }, { a, b: a + 13, from: p, to: meet, bow: (hash(k + 2) - 0.5) * 0.9, why: 'together' }, { a: a + 13, b: END - 9 + hash(k + 1) * 3, from: meet, to: meet, bow: 0, why: 'together' }, { a: END - 9 + hash(k + 1) * 3, b: END, from: meet, to: { on: 'meet', x: 0, y: 0 }, bow: 0, why: 'together' })
    return { k, who, from, until: END, big: k < 8, way }
  })
}
const db = (x: number) => 10 ** (x / 20)
const SCALE = [0, 3, 5, 7, 10, 12, 15, 17] // half tones
const CHORDS = [[62, 65, 69, 72, 76, 50], [59, 65, 67, 71, 74, 55], [60, 64, 67, 71, 74, 48], [57, 60, 64, 67, 71, 57]] // the last one is its low note
const ARP = [0, 2, 4, 3, 1, 4, 2, 3]
const tone = (n: number) => 2 ** ((n - 60) / 12)

/** Every sound, each on its picture: what lands, snaps, is grabbed or flies, and the soft bed that rises to the burst. */
function cuesOf(clips: Clip[], unseen: readonly boolean[], views: View[], lights: Light[], hands: Hand[], marks: Plan['marks'], still: boolean): Cue[] {
  const cues: Cue[] = []
  const cue = (at: number, sfx: Sfx, level: number, x: Spot | null = null, rate = 1) => cues.push({ at, sfx, gain: db(level), rate, x })
  cue(0, 'key', -3)
  cue(1, 'pop', -13)
  clips.forEach((c, i) => {
    if (unseen[i]) return
    if (still ? c.lane !== 'scenes' || i % max(1, round(clips.length / 24)) : !c.flies) return
    const x: Spot = { on: 'clip', i, at: 'body' }
    cue(c.land, c.lane === 'scenes' ? 'jug' : 'bubble', (c.lane === 'scenes' ? -9 : -13) - (still ? 6 : 0), x, 2 ** (SCALE[i % 8] / 24))
    if (still) return
    if (c.lane === 'scenes') cue(c.land - 9, 'flit', -15, x)
    for (const w of c.work) (cue(w.a + 2, 'click', -23, x, 1.1), cue(w.b, 'tick', -19, x, 1 + 0.1 * PART_LANES.indexOf(c.lane as PartLane)))
  })
  views.forEach((v, n) => {
    if (still) return cue(v.a, 'click', -20)
    cue(v.a - 5, 'air', -13, { on: 'card', v: n, i: 0 }, 0.92 + 0.04 * (n % 4))
    v.cards.forEach((_, i) => cue(v.a + 10 + i * 3, 'click', -14, { on: 'card', v: n, i }, 0.9 + 0.06 * i))
  })
  for (const m of marks) (cue(m.a + 2, 'click', -23, m.on, 1.1), cue(m.b, 'tick', -19, m.on, 1 + 0.05 * MEMBERS.indexOf(m.who)))
  let last = -9
  const taps = hands.flatMap((h) => h.way.flatMap((l) => (l.tap === undefined ? [] : [{ at: l.tap, h, x: l.to }]))).sort((a, b) => a.at - b.at)
  for (const { at, h, x } of taps) {
    if (at - last < 1.6 && !h.big) continue
    last = at
    cue(at, 'tick', h.big ? -17 : -24, x, 1 + 0.05 * h.who)
  }
  for (const [i, l] of lights.entries()) cue(l.a + 4, 'chime', -15, null, 0.92 + 0.04 * i)
  if (!still) {
    for (let i = 0; i < 18; i++) cue(LAST + 1 + i * 1.6, 'tick', -20, null, 1.6 - 0.03 * i)
    cue(END - 78, 'rise', -13)
    ;(cue(END, 'splash', -7), cue(END + 1, 'air', -8, null, 0.72), cue(END + 3, 'pop', -8, null, 0.8), cue(END + 13, 'chime', -14, null, 1))
  }
  // The bed: 24 Frames to a beat, a chord for four of them
  for (let b = 0; b * 24 + 7 < END; b++) {
    const [at, chord, level] = [7 + b * 24, CHORDS[(b >> 2) % 4], clamp((b * 24) / 380) * 6 - (still ? 32 : 26)]
    for (let h = 0; h < 4; h++) if (!still) cue(at + h * 6, 'shake', level + (h % 2 ? 1 : -4) - 6)
    for (let h = 0; h < 2; h++) cue(at + h * 12, 'keys', level, null, tone(chord[ARP[(b * 2 + h) % 8] % 5] + 12))
    if (b % 4 === 0) for (const n of chord.slice(0, 5)) cue(at, 'keys', level - 5, null, tone(n))
    if (b > 8 && b % 4 !== 1 && b % 4 !== 2 && !still) cue(at, 'low', level + 5, null, tone(chord[5]))
    if (b > 19 && !still) for (let h = 0; h < 4; h++) cue(at + h * 6, 'shake', level - 2 + h, null, 0.8)
  }
  for (const n of [60, 64, 67, 72, 76]) cue(END + 1, 'keys', still ? -30 : -21, null, tone(n))
  return cues.filter((c) => c.at < END + BURST).sort((a, b) => a.at - b.at)
}
/** The sounds from one Frame up to another, each once however the time is cut. */
export function cuesIn(plan: Plan, from: number, to: number) {
  let [a, b] = [0, plan.cues.length]
  while (a < b) (plan.cues[(a + b) >> 1].at < from ? (a = ((a + b) >> 1) + 1) : (b = (a + b) >> 1))
  let end = a
  while (end < plan.cues.length && plan.cues[end].at < to) end++
  return plan.cues.slice(a, end)
}

/* Where things are */

/** How large what flies is in this window: 1 in one of 1920 px. */
export const unit = (room: Room) => clamp(room.view.w / 1920, 0.62, 1.1)
/** dx, dy: from its place. left, part: from which share of its length to which it shows. label: what is typed on it by now, undefined for all. up: 0 it lies, 1 it is held up. white: 0 to 1, as it lands. moves: it is drawn over the window, its own element waits. */
type ClipShow = { dx: number; dy: number; turn: number; size: number; left: number; part: number; label?: string; up: number; white: number; moves: boolean; shown: number }
const REST: ClipShow = { dx: 0, dy: 0, turn: 0, size: 1, left: 0, part: 1, up: 0, white: 0, moves: false, shown: 1 }

/** One text becoming another, a letter at a time: what differs goes, and the new comes. */
export function typing(was: string, now: string, k: number) {
  let same = 0
  while (same < was.length && same < now.length && was[same] === now[same]) same++
  const n = round(clamp(k) * (was.length - same + now.length - same))
  return n <= was.length - same ? was.slice(0, was.length - n) : now.slice(0, same + n - (was.length - same))
}
/** Clip i at Frame f; null: not there yet. At rest it is the same object every time. */
export function clipAt(plan: Plan, room: Room, i: number, f: number): ClipShow | null {
  const c = plan.clips[i]
  if (plan.still || !c.flies) return f < c.land ? null : f < c.land + 10 ? { ...REST, shown: (f - c.land) / 10 } : REST
  const from = c.land - FLY
  if (f < from) return null
  const ends = c.work.reduce((last, w) => max(last, w.b), c.land)
  if (f > ends + 30) return REST
  const u = unit(room)
  const o: ClipShow = { ...REST, white: f >= c.land - 1 ? exp(-max(0, f - c.land) / 6) : 0, moves: f < ends + 6 }
  if (f < c.land + 9) {
    const at = room.clip(i)
    if (!at) return null
    const [k, big] = [(f - from) / FLY, c.lane === 'scenes']
    const e = back(jerk(k))
    const sx = big ? room.from[0].x + (hash(i + 0.4) - 0.5) * 120 * u : at.x + (hash(i) - 0.4) * 520 * u
    const sy = big ? room.from[0].y + (hash(i) - 0.5) * 60 * u : room.timeline.y - (110 + hash(i + 0.2) * 190) * u
    o.dx = (sx - at.x) * (1 - e)
    o.dy = (sy - at.y) * (1 - e) - sin(clamp(k) * PI) * 46 * u
    o.turn = (hash(i + 0.8) - 0.5) * 0.9 * (1 - e)
    o.size = mix(big ? 1.5 : 0.8, 1, e) * (1 + 0.1 * sin(clamp((f - c.land) / 8) * PI))
    o.up = clamp(1 - e)
    o.moves = true
  }
  // Each of its values is what it was given last, or on its way there
  const now = (how: Work['how']) => c.work.filter((w) => w.how === how && w.a <= f).at(-1) ?? c.work.find((w) => w.how === how)
  for (const how of ['start', 'end'] as const) {
    const w = now(how)
    if (w && w.how === how) o[how === 'start' ? 'left' : 'part'] = mix(w.from, w.to, jerk((f - w.a) / (w.b - w.a)))
  }
  const w = now('words')
  if (w?.how === 'words') o.label = typing(w.was, w.now, (f - w.a) / (w.b - w.a))
  for (const w of c.work) if (f >= w.b) o.white = max(o.white, 0.55 * exp(-(f - w.b) / 5))
  return o
}

/** What is drawn round a Part on the Stage at Frame f, in window px from its middle; null: nothing. */
export function markAt(room: Room, size: Size, m: Plan['marks'][number], f: number) {
  if (f < m.a || f > m.until + 14) return null
  const k = jerk((f - m.a) / (m.b - m.a))
  const { box, grow, by, turn } = m.mark
  const { stage } = room
  const s = stage.w / size.w
  const [w, h] = [box.w * s * mix(grow[0], 1, k), box.h * s * mix(grow[1], 1, k)]
  // Its top left stays, so that the corner in the arrow's hand is what moves; one that keeps its middle is a camera's
  const [x, y] = m.who === 'camera' ? [box.x * s + (box.w * s - w) / 2, box.y * s + (box.h * s - h) / 2] : [box.x * s, box.y * s]
  return { x: stage.x + x + by[0] * s * (1 - k) + w / 2, y: stage.y + y + by[1] * s * (1 - k) + h / 2, w, h, turn: (turn * PI * k) / 180, k, a: clamp((f - m.a + 1) / 4) * (1 - clamp((f - m.until - 2) / 12)) }
}

/** A line of the Code panel, px, and where its text starts. */
export const LINE = 17
export const CODE_LEFT = 44
/** So many letters of a line are written at Frame f: as far as the arrow that writes it has come. */
export function writtenAt({ a, b, code: { text } }: Done & { code: { text: string } }, f: number) {
  return mix(text.length - text.trimStart().length, text.length, jerk((f - a) / (b - a)))
}
/** How far the code has gone up by Frame f, in lines: the one that is written last is always in view. */
export function codeUp(plan: Plan, scene: number, f: number, high: number) {
  const fits = max(1, floor(high / LINE) - 1)
  let up = 0
  for (const s of (plan.code.get(scene) ?? []).slice(fits)) up += jerk((f - s.a + 2) / 8)
  return up
}

/** Card i of view v at Frame f: its middle, turn and size; w, h: how large in its place. of: the piece of the picture it is. k: 1 as it snaps in. */
export function cardAt(plan: Plan, room: Room, v: number, i: number, f: number) {
  const view = plan.views[v]
  const k = (f - (view.a - 5 + i * 3)) / CARD
  if (k <= 0) return null
  const [px, py, w, h] = view.cards[i]
  const { stage } = room
  const u = unit(room)
  const start = room.from[view.from]
  const e = back(jerk(k))
  const seed = view.a * 1.3 + i
  return {
    x: mix(start.x + (hash(seed) - 0.3) * 260 * u, stage.x + (px + w / 2) * stage.w, e),
    y: mix(start.y + (hash(seed + 1) - 0.5) * 380 * u, stage.y + (py + h / 2) * stage.h, e) - sin(clamp(k) * PI) * 50 * u,
    turn: (hash(seed + 2) - 0.5) * 0.8 * (1 - e), size: mix(0.62, 1, e), k, w: w * stage.w, h: h * stage.h, of: view.cards[i],
  }
}

/** A place in something that is drawn turned and larger round its middle, in window px. */
const onto = (mid: Point, turn: number, size: number, x: number, y: number): Point => ({ x: mid.x + (x * cos(turn) - y * sin(turn)) * size, y: mid.y + (x * sin(turn) + y * cos(turn)) * size })
/** Where a spot is at Frame f. k: how far the work there is, 0 to 1. */
function place(plan: Plan, room: Room, spot: Spot, f: number, k: number): Point {
  const u = unit(room)
  const { film } = plan
  const into = (r: Rect, x: number, y: number) => ({ x: r.x + r.w * clamp(x), y: r.y + r.h * clamp(y) })
  switch (spot.on) {
    case 'dock':
      return room.dock
    case 'meet':
      return { x: room.stage.x + room.stage.w / 2 + spot.x * 240 * u, y: room.stage.y + room.stage.h * 0.6 + spot.y * 330 * u }
    case 'home':
      return room.homes[spot.k] ?? room.dock
    case 'card': {
      const c = cardAt(plan, room, spot.v, spot.i, max(f, plan.views[spot.v].a - 4.9 + spot.i * 3))!
      return onto(c, c.turn, c.size, c.w * 0.22, c.h * 0.3)
    }
    case 'mark': {
      const m = plan.marks.find((m) => m.what === spot.what)!
      const at = markAt(room, film.size, m, clamp(f, m.a, m.b))!
      const [x, y] = { corner: [at.w / 2, at.h / 2], right: [at.w / 2, at.h * 0.1], foot: [at.w * 0.12, at.h / 2], top: [-at.w / 2, -at.h / 2], along: [(k - 0.5) * at.w * 0.9, at.h * 0.25] }[spot.at]
      return onto(at, at.turn, 1, x, y)
    }
    case 'code': {
      const r = room.code
      if (!r) return room.dock // the panel went while it played
      // A line that has gone up out of sight: its arrow is at the first one that is in sight
      const up = codeUp(plan, spot.scene, f, r.h)
      const [row, lines] = [max(spot.row, up), plan.code.get(spot.scene) ?? []]
      const end = (i: number) => (lines[i] ? writtenAt(lines[i], f) * room.letter : 0)
      return { x: min(r.x + r.w - 8, r.x + CODE_LEFT + mix(end(floor(row)), end(floor(row) + 1), clamp((row % 1) * 5 - 2))), y: min(r.y + (row - up + 0.6) * LINE, r.y + r.h - 4) }
    }
    case 'panel': {
      const r = { motion: room.motion, light: room.swatch(spot.k), scenes: room.tile(spot.k), parts: room.parts }[spot.panel]
      if (!r) return room.dock
      if (spot.panel === 'motion') return into(r, 0.06 + 0.86 * k, 0.94 - 0.8 * EASES[PART_EASES[spot.k]](k))
      if (spot.panel === 'parts') return { x: r.x + r.w * mix(0.12, 0.7, k), y: min(r.y + (spot.k + 0.6) * (r as Rect & { row: number }).row, r.y + r.h - 4) }
      return into(r, 0.5, 0.6)
    }
    case 'lane': {
      const r = room.lane(spot.lane, spot.row)
      const t = clamp(((f - HEARD[0]) / (HEARD[1] - HEARD[0])) * film.duration, spot.from, spot.to)
      if (!r) return room.dock
      return into(r, t / film.duration, spot.lane === 'moves' && spot.row ? 0.85 : 0.5)
    }
  }
  const at = room.clip(spot.i)
  if (!at) return room.dock
  const c = clipAt(plan, room, spot.i, max(f, plan.clips[spot.i].land - FLY + 0.1)) ?? REST
  const wide = at.w * (c.part - c.left)
  const x = spot.at === 'start' ? at.w * c.left : spot.at === 'end' ? at.w * c.part : spot.at === 'body' ? at.w * c.left + min(wide * 0.6, 90 * u) : spot.at === 'along' ? at.w * mix(0.04, 0.94, k) : spot.at === 'words' ? at.w * c.left + min(wide, 6 + room.wide(c.label ?? plan.clips[spot.i].label)) : clamp((spot.at - plan.clips[spot.i].start) / max(1e-6, plan.clips[spot.i].end - plan.clips[spot.i].start)) * at.w
  return onto({ x: at.x + c.dx + at.w / 2, y: at.y + c.dy + at.h / 2 }, c.turn, c.size, x - at.w / 2, at.h * 0.1)
}
/** For left and right: -1 to 1. */
export const panOf = (plan: Plan, room: Room, cue: Cue) => (cue.x ? clamp((place(plan, room, cue.x, cue.at, 1).x / room.view.w - 0.5) * 1.5, -0.8, 0.8) : 0)

export const handsThere = (plan: Plan, f: number) => plan.hands.filter((h) => f >= h.from && f < h.until)
const legAt = (h: Hand, f: number) => {
  let [a, b] = [0, h.way.length - 1]
  while (a < b) (h.way[(a + b + 1) >> 1].a <= f ? (a = (a + b + 1) >> 1) : (b = (a + b - 1) >> 1))
  return h.way[a]
}
/** The tip of an arrow at Frame f. */
export function handAt(plan: Plan, room: Room, h: Hand, f: number): Point {
  const leg = legAt(h, f)
  const u = unit(room)
  if (leg.from === leg.to) {
    const work = leg.why !== 'waits' && leg.why !== 'together'
    const p = place(plan, room, leg.from, clamp(f, leg.a, leg.b), work ? jerk((f - leg.a) / (leg.b - leg.a)) : 1)
    const sway = work ? 0 : 2.5 * u * clamp((f - leg.a) / 6)
    return { x: p.x + sway * sin(f * 0.09 + h.k), y: p.y + sway * cos(f * 0.08 + h.k * 2) }
  }
  const k = clamp((f - leg.a) / (leg.b - leg.a))
  const e = mix(jerk(k), back(jerk(k)), 0.7)
  const [p, q] = [place(plan, room, leg.from, leg.a, 1), place(plan, room, leg.to, leg.b, 0)]
  const [dx, dy, bow] = [q.x - p.x, q.y - p.y, sin(k * PI) * leg.bow]
  return { x: p.x + dx * e - dy * bow, y: p.y + dy * e + dx * bow }
}
/** What an arrow is at, by its step, and whether it works on it, rests there, or is on its way to it. */
export function doesAt(h: Hand, f: number) {
  const { why, from, to } = legAt(h, f)
  return { step: why, on: to, how: from !== to ? ('way' as const) : why === 'waits' || why === 'together' ? ('rest' as const) : ('work' as const) }
}
/** Its last tap, in Frames ago, while one can see it. */
export function tapOf(h: Hand, f: number) {
  for (let i = h.way.indexOf(legAt(h, f)); i >= 0 && f - h.way[i].a < 30; i--) {
    const { tap } = h.way[i]
    if (tap !== undefined && f >= tap && f < tap + 14) return f - tap
  }
}
export const farOf = (a: Point, b: Point) => hypot(a.x - b.x, a.y - b.y)

/* What the panels show */

export type Show = {
  step: 'press' | 'build' | 'back' | 'burst' | 'play'
  f: number
  /** The Project time the Stage and the playhead have. */
  time: number
  /** The view whose cards are in the air or have just come to lie. */
  view: number
  /** Its cards still lie apart. */
  apart: boolean
  /** The picture that lies on the Stage, under them; the next one shines through by `over`. null: nothing yet. */
  picture: number | null
  over: { picture: number; k: number } | null
  /** The empty Stage over the film, 1 to 0. */
  cover: number
  scenesIn: number
  filesIn: number
  log: number
  /** The Scene whose code is written. */
  code: number | null
  /** How far the sound is drawn out, 0 to 1. */
  heard: number
  /** 0 in its panel, 1 over the whole window. */
  burst: number
}

/** The film spools back: the pictures from the end to the first, each over the one before. */
const spool = (plan: Plan) => {
  const back = plan.pictures.map((at, i) => ({ at, i })).sort((a, b) => b.at - a.at)
  return back.length > 5 ? [0, 0.25, 0.5, 0.75, 1].map((k) => back[round(k * (back.length - 1))].i) : back.map((b) => b.i)
}

/** What is on screen at Frame f. */
export function replayAt(plan: Plan, f: number): Show {
  const { film, views, clips, lines, still } = plan
  const step = f < OPEN ? 'press' : f < LAST ? 'build' : f < END ? 'back' : f < END + BURST ? 'burst' : 'play'
  const lead = still ? 0 : 5
  let v = -1
  while (views[v + 1] && f >= views[v + 1].a - lead) v++
  const [now, before] = [views[v] as View | undefined, views[v - 1] as View | undefined]
  const lie = still ? 14 : CARDS_LIE
  const apart = !!now && !still && step === 'build' && f < now.a + lie
  let picture = now ? (apart ? (before?.picture ?? null) : now.picture) : null
  let over: Show['over'] = null
  if (still && now && f < now.a + lie) (picture = before?.picture ?? null), (over = { picture: now.picture, k: (f - now.a) / lie })
  const of = now ? plan.pictures[now.picture] : 0
  let time = now ? min(film.duration, of + (max(0, f - now.a) * 0.4) / 60) : 0
  const next = views[v + 1] && plan.pictures[views[v + 1].picture]
  if (next !== undefined && next > of) time = min(time, next)
  if (step === 'back' && !still) {
    const all = [now!.picture, ...spool(plan)]
    const x = clamp((f - LAST) / (END - LAST - 6)) * (all.length - 1)
    const n = min(all.length - 2, floor(x))
    if (all.length > 1) [picture, over] = [all[n], { picture: all[n + 1], k: jerk(x - n) }]
    time = plan.pictures[now!.picture] * (1 - jerk((f - LAST) / (END - LAST)))
  }
  if (step === 'burst' || step === 'play') time = 0
  const code = plan.steps.filter((s) => s.code && s.a <= f).at(-1)?.code
  return {
    step, f, time, view: v, apart, picture, over,
    cover: 1 - clamp((f - OPEN) / 10),
    scenesIn: clips.filter((c) => c.lane === 'scenes' && c.land <= f).length,
    filesIn: clamp((f - 12) / 160),
    log: lines.filter((l) => l.at <= f).length,
    code: f < OPEN ? null : (code?.scene ?? null),
    heard: clamp((f - HEARD[0]) / (HEARD[1] - HEARD[0])),
    burst: still ? 0 : step === 'burst' ? clamp((f - END) / BURST) : step === 'play' ? 1 : 0,
  }
}
