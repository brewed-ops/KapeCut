import type { Audio } from '../viewer/project'
import { tidy } from '../viewer/project-time'
import { gainAt, MAX_VOLUME, plainSound, playSound, volumeLine, type VolumePoint } from '../viewer/sounds'

// What a hand does to one sound (#99, its volume #100), as a new entry of project.json's `audio`. duration: seconds its file is long. Times are
// Project time. An edit that cannot go as far as asked goes as far as it can.
export type End = 'start' | 'end'

const between = (t: number, [least, most]: readonly [number, number]) => Math.min(Math.max(t, least), most)

/** `a` with these changes, saying nothing it need not: a sound that plays whole again, or fades no more, is a plain one. */
function changed(a: Audio, change: Partial<Audio>, duration: number): Audio {
  const { from, to, fadeIn, fadeOut, ...rest } = { ...a, ...change }
  return {
    ...rest,
    start: change.start === undefined ? a.start : tidy(change.start),
    ...(from && tidy(from) > 0 && { from: tidy(from) }),
    ...(to !== undefined && to < duration - 1e-6 && { to: tidy(to) }),
    ...(fadeIn && tidy(fadeIn) > 0 && { fadeIn: tidy(fadeIn) }),
    ...(fadeOut && tidy(fadeOut) > 0 && { fadeOut: tidy(fadeOut) }),
  }
}

/** Where an end can go: out to where the file begins or ends, in until `least` seconds are left. */
export function trimRange(a: Audio, duration: number, end: End, least: number): readonly [number, number] {
  const { from, len } = playSound(a, duration)
  return end === 'start' ? [Math.max(0, a.start - from), Math.max(a.start, a.start + len - least)] : [Math.min(a.start + len, a.start + least), a.start + duration - from]
}
/** One end moved to `time`; the piece that plays stays at the time it was. */
export function trimmed(a: Audio, duration: number, end: End, time: number, least: number): Audio {
  const { from } = playSound(a, duration)
  const at = between(time, trimRange(a, duration, end, least))
  return end === 'start' ? changed(a, { start: at, from: from + at - a.start }, duration) : changed(a, { to: from + at - a.start }, duration)
}

/** A clip over the film as it plays: which piece of its file, and when. */
type OverClip = { id: string; file?: string; from: number; to: number; start?: number; speed?: number }
/**
 * The sounds after an edit made the clips over the film `now` of `was` (ADR 0031): one that begins with its clip is cut as that is, at both ends if it
 * ended with it too. A clip that only moved leaves its sound, which is picked with it when it is to move along; so does one it was taken apart from by
 * hand, or that is locked. undefined: none changes. durationOf: seconds a file is long, once that is known.
 */
export function cutWithClips(audio: readonly Audio[], was: readonly OverClip[], now: readonly OverClip[], durationOf: (file: string) => number | undefined, least: number): Audio[] | undefined {
  const near = (a: number, b: number) => Math.abs(a - b) < 2e-3
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-6
  let next: Audio[] | undefined
  const taken = new Set<number>() // of two clips with one sound it is the first one's
  for (const clip of was) {
    const { file, from, to, start = 0, speed = 1 } = clip
    if (!file || speed !== 1) continue
    const at = audio.findIndex((a) => a.scene === undefined && a.file.replace(/\.voice\.\w+$/, '') === file.replace(/\.\w+$/, '') && near(a.start, from) && near(a.from ?? 0, start))
    if (at < 0 || taken.has(at)) continue
    taken.add(at)
    const [a, is] = [audio[at], now.find((c) => c.id === clip.id)]
    const duration = durationOf(a.file)
    if (!is || a.locked || duration === undefined || (same(is.start ?? 0, start) && same(is.to - is.from, to - from))) continue
    const end = start + playSound(a, duration).len
    const until = near(end, Math.min(duration, start + to - from)) ? Math.min(duration, (is.start ?? 0) + is.to - is.from) : end
    const first = Math.max(0, Math.min(is.start ?? 0, until - least))
    next ??= [...audio]
    next[at] = changed(a, { start: is.from + first - (is.start ?? 0), from: first, to: until }, duration)
  }
  return next
}

/**
 * The sounds at `places`, voices of clips, as sounds of their own, where each is heard now: `placed` says where. One that is heard nowhere stays as it
 * is, or it would be gone. made: where the new ones are.
 */
export function freed(audio: readonly Audio[], places: readonly number[], placed: (a: Audio) => (Audio & { entry?: number })[]): { audio: Audio[]; made: number[] } {
  const next: Audio[] = []
  const made: number[] = []
  for (const [i, a] of audio.entries()) {
    const pieces = places.includes(i) ? placed(a) : []
    if (!pieces.length) next.push(a)
    for (const { entry: _, soft: __, ...piece } of pieces) made.push(next.push(piece) - 1)
  }
  return { audio: next, made }
}

/** Another piece of the file, as long, at the same place: what is heard moves `by` seconds later. */
export function slipped(a: Audio, duration: number, by: number): Audio {
  const { from, len } = playSound(a, duration)
  const next = between(from - by, [0, duration - len])
  return changed(a, { from: next, to: next + len }, duration)
}
/** How far it can slip: as far as there is more of the file on that side. */
export function slipRange(a: Audio, duration: number): readonly [number, number] {
  const { from, len } = playSound(a, duration)
  return [from + len - duration, from]
}

/** A fade `length` seconds long, 0 for none; it stops where the other one begins. */
export function faded(a: Audio, duration: number, end: End, length: number): Audio {
  const play = playSound(a, duration)
  const { len, fadeIn, fadeOut } = play
  return changed(a, end === 'start' ? { fadeIn: between(length, [0, len - fadeOut]), fadeOut } : { fadeIn, fadeOut: between(length, [0, len - fadeIn]) }, duration)
}

/** The two pieces it is cut into at `time`: each keeps the fade at its own end. undefined: the sound is not on there. */
export function split(a: Audio, duration: number, time: number): [Audio, Audio] | undefined {
  const { from, len, fadeIn, fadeOut } = playSound(a, duration)
  const into = time - a.start
  if (into < 1e-3 || into > len - 1e-3) return
  return [
    changed(a, { to: from + into, fadeIn: Math.min(fadeIn, into), fadeOut: 0 }, duration),
    changed(a, { start: time, from: from + into, fadeIn: 0, fadeOut: Math.min(fadeOut, len - into) }, duration),
  ]
}

// Its volume (#100). The points are at moments of the file (sounds.mjs), so none of the edits above touches them: each stays with
// what was heard when it was set. One outside the piece still says how the line comes in, and shows again when the end is pulled out.
const level = (v: number) => Math.round(between(v, [0, MAX_VOLUME]) * 1e4) / 1e4
const GAP = 1e-3 // s between two points at least
const withPoints = ({ points: _, ...rest }: Audio, points: VolumePoint[]): Audio => (points.length ? { ...rest, points } : rest)
/** The moment of the file heard at `time`; undefined when the sound is not on there. */
function momentAt(a: Audio, duration: number, time: number) {
  const { from, len } = playSound(a, duration)
  const into = time - a.start
  return into < -1e-6 || into > len + 1e-6 ? undefined : tidy(from + between(into, [0, len]))
}

/** The point heard at `time`, or at most `near` seconds from it. */
export function pointAt(a: Audio, duration: number, time: number, near: number) {
  const moment = momentAt(a, duration, time)
  if (moment === undefined || !a.points) return
  const off = a.points.map((p) => Math.abs(p.time - moment))
  const n = off.indexOf(Math.min(...off))
  return off[n] <= near ? n : undefined
}
/** A point put on the line at `time`, so it sounds as before. undefined: the sound is not on there, or has a point there. */
export function pointAdded(a: Audio, duration: number, time: number): Audio | undefined {
  const moment = momentAt(a, duration, time)
  const points = a.points ?? []
  if (moment === undefined || points.some((p) => Math.abs(p.time - moment) < GAP)) return
  const play = playSound(a, duration)
  const point = { time: moment, volume: level(gainAt(volumeLine(a, play), moment - play.from)) }
  return withPoints(a, [...points, point].sort((p, q) => p.time - q.time))
}
/** Where point `n` can go: between its neighbours, inside the piece. */
export function pointRange(a: Audio, duration: number, n: number): readonly [number, number] {
  const { from, len } = playSound(a, duration)
  const [points, at] = [a.points!, (moment: number) => tidy(a.start + moment - from)]
  const now = at(points[n].time)
  const [before, after] = [points[n - 1], points[n + 1]]
  return [Math.min(now, Math.max(a.start, before ? at(before.time + GAP) : 0)), Math.max(now, Math.min(a.start + len, after ? at(after.time - GAP) : Infinity))]
}
export function pointMoved(a: Audio, duration: number, n: number, time: number, volume: number): Audio {
  const at = between(time, pointRange(a, duration, n))
  const { from } = playSound(a, duration)
  return withPoints(a, a.points!.map((p, i) => (i === n ? { time: tidy(from + at - a.start), volume: level(volume) } : p)))
}
/** The last point to go leaves its volume to the whole sound. Music that goes down under a voice has its own back, and is not turned down again: the user took the points away. */
export function pointRemoved(a: Audio, n: number): Audio {
  const points = a.points!.filter((_, i) => i !== n)
  if (!points.length && a.down) return withPoints({ ...a, down: 0 }, points)
  return withPoints(points.length ? a : { ...a, volume: a.points![n].volume }, points)
}
/** What the user is told when they take a point of this sound away: undefined when there is nothing to say. */
export const leftAlone = (a: Audio) => (a.down && a.points?.length === 1 ? `That was the last volume point of ${plainSound(a.file)}, so KapeCut leaves this music alone from now on. “Down under a voice” turns it down again` : undefined)
/** The line taken at `time` and moved: all of a plain one, else the points on both sides of there. */
export function lineMoved(a: Audio, duration: number, time: number, by: number): Audio {
  if (!a.points) return { ...a, volume: level(a.volume + by) }
  const moment = momentAt(a, duration, time) ?? 0
  const next = a.points.findIndex((p) => p.time > moment)
  const taken = next < 0 ? [a.points.length - 1] : [next - 1, next]
  return withPoints(a, a.points.map((p, i) => (taken.includes(i) ? { ...p, volume: level(p.volume + by) } : p)))
}
/** How loud it is, as its slider says. placed: KapeCut wrote its points (ADR 0043), so it is what they come back to. */
export const loudest = (a: Audio, placed = false) => (a.points && !placed ? Math.max(...a.points.map((p) => p.volume)) : a.volume)
/** All of it louder or quieter: its loudest point by `by`, the others by as large a share, so a dip stays one. Points that are `placed` follow by themselves. */
export function louder(a: Audio, by: number, placed = false): Audio {
  if (!a.points || placed) return { ...a, volume: level(a.volume + by) }
  const top = loudest(a)
  const next = level(top + by)
  return withPoints(a, a.points.map((p) => ({ ...p, volume: top ? level((p.volume * next) / top) : next })))
}

/**
 * A clip's voice `a` (ADR 0017), heard as `piece`, after an edit made that `next`: as loud as that. When and which seconds are heard is its
 * picture's to say, so undefined when the edit changed more than its volume.
 */
export function voiceLike(a: Audio, piece: Audio, next: Audio): Audio | undefined {
  const { volume, points } = next
  const times = (s: Audio) => JSON.stringify([s.start, s.from ?? 0, s.to, s.fadeIn, s.fadeOut])
  if (times(piece) !== times(next)) return
  const { volume: _, points: __, ...rest } = a
  return { ...rest, volume, ...(points && { points }) }
}
