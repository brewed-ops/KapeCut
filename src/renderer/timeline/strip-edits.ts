import { frameCount, tidyFine } from '../viewer/project-time'
import { heldEffects, splitEffects, type OverFilm } from '../viewer/effects'
import { fileOf, MAX_SPEED, MIN_SPEED, momentAt, playStrip, stripOf, type SceneEntry, type Strip } from '../viewer/strips'

// Trimming and splitting a Strip (#96), its speed and a hold (#98), counted in Frames of the film. Only its entry changes, never the Scene's page, so
// what was trimmed off is still there. total: the length of its Scene.

/** An end of a Strip. */
export type Edge = 'start' | 'end'
/** Film time put in (by over 0) or taken out from `at` on, in Project time. */
export type TimeShift = { at: number; by: number }

/** How it plays, one of which nothing is left (its Scene got shorter) at its own speed again, to be pulled back into it. */
function playOf(strip: Strip, total: number, fps: number) {
  const play = playStrip(strip, total, fps)
  return play.speed || strip.hold !== undefined ? play : { ...play, end: total, speed: strip.speed ?? 1, toEnd: true }
}

/** How many Frames an end can go: least earlier (under 0), most later. It stops at its Scene's own start and end and keeps one Frame. */
export function reach(entry: SceneEntry, total: number, fps: number, edge: Edge) {
  const strip = stripOf(entry)
  const { from, speed, frames } = playOf(strip, total, fps)
  const keep = Math.max(0, frames - 1)
  if (strip.hold !== undefined) return edge === 'start' ? { least: -Infinity, most: keep } : { least: -keep, most: Infinity }
  if (edge === 'start') return { least: -frameCount(from / speed, fps) || 0, most: keep }
  return { least: -keep || 0, most: Math.max(0, frameCount((total - from) / speed, fps) - frames) }
}

/** The entry with one end `by` Frames later (under 0: earlier), or as far as it goes. */
export function trimmed(entry: SceneEntry, total: number, fps: number, edge: Edge, by: number): Strip {
  const strip = stripOf(entry)
  const { from, speed, frames } = playOf(strip, total, fps)
  const { least, most } = reach(entry, total, fps, edge)
  by = Math.min(Math.max(by, least), most)
  if (!by) return strip
  if (strip.hold !== undefined) return { ...strip, length: tidyFine((frames + (edge === 'end' ? by : -by)) / fps) }
  if (edge === 'start') {
    const { from: _, ...rest } = strip
    const at = tidyFine(Math.max(0, from + (by / fps) * speed))
    return at ? { ...rest, from: at } : rest
  }
  const { to: _, ...rest } = strip
  return by === most ? rest : { ...rest, to: tidyFine(from + ((frames + by) / fps) * speed) } // at the Scene's end it follows it again
}

/**
 * `entry` with that end where `like` has it, for a drag that began with another entry than there is now: the Agent saved
 * meanwhile, and what it changed besides is kept. undefined: the two do not go together.
 */
export function withEdge(entry: SceneEntry, like: Strip, edge: Edge): Strip | undefined {
  const strip = stripOf(entry)
  if ((strip.hold === undefined) !== (like.hold === undefined)) return
  const key = strip.hold !== undefined ? 'length' : edge === 'start' ? 'from' : 'to'
  const { [key]: _, ...rest } = strip
  const next: Strip = like[key] === undefined ? rest : { ...rest, [key]: like[key] }
  return next.to !== undefined && next.to <= (next.from ?? 0) ? undefined : next
}

/** The entry as two, the second beginning `at` Frames in. They show what it did, Frame for Frame. undefined: no Frame on one side. */
export function split(entry: SceneEntry, total: number, fps: number, at: number): [Strip, Strip] | undefined {
  const strip = stripOf(entry)
  const play = playOf(strip, total, fps)
  const { frames } = play
  if (at <= 0 || at >= frames) return
  const { join: _, ...second } = strip // how it comes in is the first one's
  const [one, two] = splitEffects(strip.effects, play, at / fps)
  return [trimmed({ ...strip, ...(one && { effects: one }) }, total, fps, 'end', at - frames), trimmed({ ...second, ...(two && { effects: two }) }, total, fps, 'start', at)]
}

/** The entry coming in with a hard cut. */
export function unjoined(entry: SceneEntry): SceneEntry {
  if (typeof entry === 'string' || !entry.join) return entry
  const { join: _, ...rest } = entry
  return rest
}

/**
 * The Scenes after an edit took out or put in some, with the joins that still mean what they did (#107): a join is
 * between two Scenes, so it goes when the one before it is another now. Half of a split Scene is still that Scene; one that is
 * off is nobody's neighbour. was: where in `before` each entry of `after` was, undefined for one put in, whose join is as it should be.
 */
export function withJoins(before: readonly SceneEntry[], after: readonly SceneEntry[], was: readonly (number | undefined)[]): SceneEntry[] {
  const last = (list: readonly SceneEntry[], i: number) => list.slice(0, i).reduce<string | undefined>((file, e) => (stripOf(e).off ? file : fileOf(e)), undefined)
  return after.map((entry, i) => (was[i] === undefined || last(after, i) === last(before, was[i]!) ? entry : unjoined(entry)))
}

/** The entry at another speed, over the same moments. undefined: a hold has none. */
export function atSpeed(entry: SceneEntry, speed: number): Strip | undefined {
  const { speed: _, ...rest } = stripOf(entry)
  if (rest.hold === undefined) return speed === 1 ? rest : { ...rest, speed }
}

/** The Scene seconds a Strip goes through, 0 for one that shows a single moment. */
const spanOf = (entry: SceneEntry, total: number, fps: number) => {
  const { from, end } = playStrip(stripOf(entry), total, fps)
  return end - from
}
/** How many Frames it may last: least at the highest speed, most at the lowest. undefined: no time passes in it. */
export function speedReach(entry: SceneEntry, total: number, fps: number) {
  const span = spanOf(entry, total, fps)
  return span > 0 ? { least: Math.max(1, frameCount(span / MAX_SPEED, fps)), most: Math.max(1, frameCount(span / MIN_SPEED, fps)) } : undefined
}

/** The entry at the speed that makes it last `frames` Frames, or as near as it goes. Ask speedReach first. */
export function lasting(entry: SceneEntry, total: number, fps: number, frames: number): Strip {
  const strip = stripOf(entry)
  const span = spanOf(entry, total, fps)
  const { least, most } = speedReach(entry, total, fps)!
  const at = (speed: number) => frameCount(span / speed, fps)
  // The speed it has, then its own, then the ends of the range: each lasts a Frame's worth of lengths, so it wins over one worked out.
  if (frames === at(strip.speed ?? 1)) return strip
  if (frames === at(1)) return atSpeed(strip, 1)!
  if (frames <= least) return atSpeed(strip, MAX_SPEED)!
  if (frames >= most) return atSpeed(strip, MIN_SPEED)!
  const speed = tidyFine(span / (frames / fps))
  return atSpeed(strip, at(speed) > frames ? tidyFine(speed + 1e-8) : speed)! // rounded down it can last a Frame more
}

/** The entry with its Frame `at` held for `length` seconds before it goes on, in its colour and with its effects as they are then. hold: which of the Strips that is. undefined: it is a hold, or has no such Frame. */
export function heldAt(entry: SceneEntry, total: number, fps: number, at: number, length: number): { strips: Strip[]; hold: number } | undefined {
  const strip = stripOf(entry)
  const play = playStrip(strip, total, fps)
  if (!play.speed || at < 0 || at >= play.frames) return
  const moment = momentAt(play, at / fps, fps) // the very number that Frame shows
  const effects = heldEffects(strip.effects, play, moment)
  const hold: Strip = { file: strip.file, hold: moment, length, ...(strip.color && { color: strip.color }), ...(effects?.length && { effects }) }
  const halves = split(strip, total, fps, at)
  if (halves) return { strips: [halves[0], hold, halves[1]], hold: 1 }
  const { join, ...rest } = strip // how it comes in is now the hold's
  return { strips: [join ? { ...hold, join } : hold, rest], hold: 0 }
}

/** Times that follow the film: from the edit on they move with it. One inside what was taken out waits at the cut. */
export const followed = (times: readonly number[], { at, by }: TimeShift) =>
  times.map((t) => (t < at - 1e-6 ? t : Math.max(at, Math.round((t + by) * 1e6) / 1e6)))
/** The effects over the film after those shifts: each end goes along, and one of which nothing is left goes. The same list when nothing moved. */
export function stretchesAfter(list: OverFilm[], shifts: readonly TimeShift[]): OverFilm[] {
  const go = (t: number) => shifts.filter((r) => r.by).reduce((t, r) => followed([t], r)[0], t)
  const next = list.map((e) => ({ ...e, start: go(e.start), end: go(e.end) }))
  return next.every((e, i) => e.start === list[i].start && e.end === list[i].end) ? list : next.filter((e) => e.end > e.start)
}
