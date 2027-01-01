import type { Frames } from '../timeline/range'
import { split, trimmed, type Edge } from '../timeline/strip-edits'
import type { Audio } from '../viewer/project'
import { firstPage } from '../viewer/clip-name'
import { frameAt, frameCount, frameNear } from '../viewer/project-time'
import { playStrip, stripOf, type SceneEntry, type Strip } from '../viewer/strips'
import { findPauses, spokenIn, TIGHTNESS, type NoPauses, type Speech, type Step, type Stretch } from './pauses'

// Cutting the silences out of a clip (#135, ADR 0040): where they are in its Strip, the Strips without them, and one of them put back. Pure.

const SLIVER = 0.25 // seconds of picture beside the voice's own beginning or end that go with a pause there: a recording of 78 s had 0.07 s, and left a piece of two Frames

/**
 * The silences of one Strip, in its own Frames. voices: the sounds of its Scene that are a clip's voice. heard: what is known of each, by file. Only
 * where the Scene has a voice: a title before the clip is no silence.
 */
export function silencesOf(o: { entry: SceneEntry; total: number; fps: number; voices: Audio[]; heard: ReadonlyMap<string, Speech>; step: Step }): { silences: Frames[]; why?: NoPauses } {
  const play = playStrip(stripOf(o.entry), o.total, o.fps)
  const voices = o.voices.flatMap((v) => {
    const heard = o.heard.get(v.file)
    const { start, from = 0, to = heard?.length ?? 0 } = v
    return heard ? [{ heard, from, to, by: start - from }] : []
  })
  const a = Math.max(play.from, Math.min(...voices.map((v) => v.from + v.by)))
  const b = Math.min(play.end, Math.max(...voices.map((v) => v.to + v.by)))
  if (!play.speed || !(b > a)) return { silences: [], why: 'nobody' }
  const inside = (v: (typeof voices)[number], s: Stretch): Stretch[] => {
    const [from, to] = [Math.max(s.from, v.from) + v.by, Math.min(s.to, v.to) + v.by]
    return Math.min(to, b) > Math.max(from, a) ? [{ from: Math.max(from, a) - a, to: Math.min(to, b) - a }] : []
  }
  const speech = voices.flatMap((v) => spokenIn(v.heard).flatMap((s) => inside(v, s)))
  const { pauses, why } = findPauses({ speech, words: [], length: b - a, ...TIGHTNESS[o.step] })
  const time = (t: number) => (a + t - play.from) / play.speed
  // Whole Frames inside the pause, but all of it at the two ends of the clip: a voice is often a little shorter than its picture.
  const first = (t: number) => (frameAt(time(t), o.fps) < 1 || (t <= 0 && time(t) < SLIVER) ? 0 : frameCount(time(t), o.fps))
  const end = (t: number) => (frameCount(time(t), o.fps) >= play.frames || (t >= b - a && play.frames / o.fps - time(t) < SLIVER) ? play.frames : frameAt(time(t), o.fps))
  const silences = pauses.map(({ from, to }) => ({ from: first(from), to: end(to) })).filter(({ from, to }) => to > from)
  return { silences, ...(why && { why }) }
}

/** The Strips that are left of one without these Frames of it. How it comes in is the first one's. */
export function withoutSilences(entry: SceneEntry, total: number, fps: number, silences: readonly Frames[]): Strip[] {
  const kept: Strip[] = []
  let rest: Strip | undefined = stripOf(entry)
  for (const { from, to } of [...silences].reverse()) {
    const after: Strip[] | undefined = split(rest!, total, fps, to)
    if (after) kept.unshift(after[1])
    rest = split(after?.[0] ?? rest!, total, fps, from)?.[0]
    if (!rest) break // it began with a silence
  }
  if (rest) kept.unshift(rest)
  const { join } = stripOf(entry)
  return kept.map((s, i) => (i || !join ? s : { ...s, join }))
}

/** What these Frames take off the two ends of a Strip, in Scene time: not between two pieces, so it has to be kept. */
export function endsCut(entry: SceneEntry, total: number, fps: number, silences: readonly Frames[]): Stretch[] {
  const { from, end, speed, frames } = playStrip(stripOf(entry), total, fps)
  return silences.filter((s) => s.from <= 0 || s.to >= frames).map((s) => ({ from: from + (s.from / fps) * speed, to: s.to >= frames ? end : from + (s.to / fps) * speed }))
}
/** Those kept so far and these: two that touch are one. */
export function withEnds(kept: readonly Stretch[], more: readonly Stretch[]): Stretch[] {
  const all = [...kept, ...more].sort((a, b) => a.from - b.from)
  return all.reduce<Stretch[]>((list, s) => {
    const last = list.at(-1)
    return last && s.from <= last.to + 1e-3 ? [...list.slice(0, -1), { from: last.from, to: Math.max(last.to, s.to) }] : [...list, s]
  }, [])
}

/** What was taken out after Strip `after`, before the one that follows it; with an edge, at that end of it. at: the Scene time it begins at. */
export type TakenOut = { after: number; edge?: Edge; at: number; seconds: number; frames: number }
/** With its speaker cut out it is the same clip still (ADR 0033). */
const alike = (a: Strip, b: Strip) => firstPage(a.file) === firstPage(b.file) && !a.off && !b.off && a.hold === undefined && b.hold === undefined && (a.speed ?? 1) === (b.speed ?? 1)
/** The Strips around Strip `i` that show the same clip in its order, and how they play. */
function runOf(scenes: readonly SceneEntry[], i: number, total: (file: string) => number | undefined, fps: number) {
  const strips = scenes.map(stripOf)
  const long = strips[i] && total(strips[i].file)
  if (!long) return
  const play = (n: number) => playStrip(strips[n], long, fps)
  // One that begins before the other ends is the clip once more, no later piece of it.
  const goesOn = (n: number) => alike(strips[n], strips[n + 1]) && play(n + 1).from > play(n).end - 1 / fps
  let [first, last] = [i, i]
  while (first > 0 && goesOn(first - 1)) first--
  while (last + 1 < strips.length && goesOn(last)) last++
  return { first, last, plays: strips.slice(first, last + 1).map((_, n) => play(first + n)) }
}

/**
 * What is missing in the clip that Strip `i` is a piece of, in order. total: of a Scene, undefined while it is not known. ends: what was cut off the ends
 * of this clip (endsCut); without it only what lies between two pieces is known.
 */
export function takenOutAt(scenes: readonly SceneEntry[], i: number, total: (file: string) => number | undefined, fps: number, ends: readonly Stretch[] = []): TakenOut[] {
  const run = runOf(scenes, i, total, fps)
  if (!run) return []
  const { first, last, plays } = run
  const one = (n: number, from: number, to: number, edge?: Edge): TakenOut[] => {
    const seconds = (to - from) / (plays[0].speed || 1)
    const frames = frameNear(seconds, fps)
    return frames > 0 ? [{ after: first + n, at: from, seconds, frames, ...(edge && { edge }) }] : []
  }
  const [begins, stops, near] = [plays[0].from, plays.at(-1)!.end, 1 / fps]
  const before = ends.find((e) => e.from < begins && begins <= e.to + near)
  const behind = ends.find((e) => e.from - near <= stops && stops < e.to)
  return [
    ...(before ? one(0, before.from, begins, 'start') : []),
    ...plays.slice(1).flatMap((p, n) => one(n, plays[n].end, p.from)),
    ...(behind ? one(last - first, stops, behind.to, 'end') : []),
  ]
}

/** The Scenes with that put back: one Strip again when both sides still are the same, else the first of them goes on up to the second. */
export function putBack(scenes: readonly SceneEntry[], { after, edge, frames }: TakenOut, total: (file: string) => number | undefined, fps: number): SceneEntry[] {
  const [a, b] = [stripOf(scenes[after]), stripOf(scenes[after + 1] ?? '')]
  const looks = ({ from, to, join, effects = [], ...rest }: Strip) => JSON.stringify([rest, effects.map(({ from, to, ...e }) => e)])
  if (edge || b.join || looks(a) !== looks(b)) {
    const longer = trimmed(a, total(a.file)!, fps, edge ?? 'end', edge === 'start' ? -frames : frames)
    return scenes.map((s, i) => (i === after ? longer : s))
  }
  const { to, effects = [], ...first } = a
  const joined = effects.map(({ to, ...e }, n) => ({ ...e, ...(b.effects![n].to !== undefined && { to: b.effects![n].to }) }))
  const one: Strip = { ...first, ...(b.to !== undefined && { to: b.to }), ...(effects.length && { effects: joined }) }
  return [...scenes.slice(0, after), one, ...scenes.slice(after + 2)]
}

/** Whether nobody speaks between two moments of a Scene with these voices. Not known without what was heard in each. */
export const quietIn = (voices: readonly Audio[], heard: ReadonlyMap<string, Speech>) => ({ from, to }: Stretch) =>
  voices.length > 0 && voices.every((v) => heard.get(v.file)?.speech.every((s) => Math.min(s.to + v.start - (v.from ?? 0), to) - Math.max(s.from + v.start - (v.from ?? 0), from) < 0.05))

/**
 * The Strips that are one clip to the user, Strip `i` among them: its pieces since its silences were cut, with nobody speaking between them. What touches or lost something said was
 * split by hand, and each is its own. Only those that show the same page.
 */
export function piecesOf(scenes: readonly SceneEntry[], i: number, total: (file: string) => number | undefined, fps: number, quiet: (between: Stretch) => boolean | undefined): number[] {
  const run = runOf(scenes, i, total, fps)
  if (!run) return [i]
  const { first, last, plays } = run
  const cutAfter = (n: number) => {
    const between = { from: plays[n - first].end, to: plays[n - first + 1].from }
    return frameNear((between.to - between.from) / (plays[0].speed || 1), fps) > 0 && !!quiet(between)
  }
  let [a, b] = [i, i]
  while (a > first && cutAfter(a - 1)) a--
  while (b < last && cutAfter(b)) b++
  return Array.from({ length: b - a + 1 }, (_, n) => a + n).filter((n) => stripOf(scenes[n]).file === stripOf(scenes[i]).file)
}
