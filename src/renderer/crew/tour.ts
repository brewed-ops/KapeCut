import type { PartLane } from '../viewer/parts'

/**
 * A new Scene, gone through from its start as the Crew places its Parts (ADR 0022): the playhead comes to each Part a moment after it comes in, so one sees
 * the picture come together. All times are Project time. Pure: show-ui.ts moves the playhead and the cursors.
 */
export type Placed = { key: string; lane: PartLane; label: string; start: number; end: number }
/** One turn: the Parts that come in together, the first of them named. at: seconds into the tour when the playhead is there. */
export type Stop = { keys: string[]; lane: PartLane; label: string; time: number; at: number }
export type Tour = { from: number; stops: Stop[]; rest: number; lasts: number }

const TURN = 0.62 // s for one stop
const MOST = 12 // stops: with more Parts, those that come close together share one
const WAY = 6.6 // s for all of them at most: many go by a little quicker
const INTO = 0.5 // s after a Part comes in: most have come to their place by then
const LAST = 0.8 // s at the end, for the whole picture
const { min, max } = Math

const showing = (parts: readonly Placed[], t: number) => parts.filter((p) => p.start <= t && t < p.end).length

/** Scenes that wait for their turn make it shorter: hurry 2 takes half the time. */
export function planTour(scene: { start: number; end: number }, parts: readonly Placed[], fps: number, hurry = 1): Tour {
  const frame = 1 / fps
  const last = max(scene.start, scene.end - frame)
  const inside = (t: number) => min(max(t, scene.start), last)
  const order = parts.filter((p) => p.start < scene.end && p.end > scene.start).sort((a, b) => a.start - b.start)
  let groups: Placed[][] = []
  for (let gap = 2 * frame; ; gap *= 1.5) {
    groups = []
    for (const p of order) {
      const now = groups.at(-1)
      if (now && p.start - now[0].start < gap) now.push(p)
      else groups.push([p])
    }
    if (groups.length <= MOST) break
  }
  const turn = Math.min(TURN, WAY / groups.length) / hurry
  const stops = groups.map((group, i): Stop => {
    const { lane, label, end } = group[0]
    const start = group.at(-1)!.start
    const next = groups[i + 1]?.[0].start ?? Infinity
    return { keys: group.map((p) => p.key), lane, label, time: inside(max(start, min(start + INTO, start + (end - start) * 0.6, next - frame))), at: (i + 0.6) * turn }
  })
  const from = inside(scene.start)
  if (!stops.length) return { from, stops, rest: inside(scene.start + (scene.end - scene.start) * 0.7), lasts: 1.6 / hurry }
  // It rests where most of it is there, not before the last stop
  const end = stops.at(-1)!.time
  const rests = [end, ...order.map((p) => inside(max(end, p.end - 2 * frame)))].filter((t) => t - end < 1.5)
  const rest = rests.reduce((best, t) => (showing(order, t) > showing(order, best) || (showing(order, t) === showing(order, best) && t > best && t - end < 0.8) ? t : best), end)
  return { from, stops, rest, lasts: stops.length * turn + LAST / hurry }
}

const ease = (k: number) => k * k * (3 - 2 * k)

/** Where the playhead is so many seconds into it, and whose turn it is. */
export function tourAt({ from, stops, rest, lasts }: Tour, seconds: number): { time: number; stop: number; over: boolean } {
  const turn = stops.findIndex((s) => seconds < s.at)
  const stop = turn < 0 ? stops.length - 1 : turn
  const [a, b] = turn < 0 ? [stops.at(-1) ?? { time: from, at: 0 }, { time: rest, at: lasts }] : [turn ? stops[turn - 1] : { time: from, at: 0 }, stops[turn]]
  const k = min(1, max(0, (seconds - a.at) / (b.at - a.at)))
  return { time: a.time + (b.time - a.time) * ease(k), stop, over: seconds >= lasts }
}

/** The moment at which most of these Parts show: now, when no other shows more. */
export function momentFor(parts: readonly Placed[], now: number, fps: number): number {
  const times = parts.map((p) => min(p.start + (p.end - p.start) * 0.6, p.end - 1 / fps)).concat(parts.map((p) => min(p.start + 0.5, p.end - 1 / fps)))
  return times.reduce((best, t) => (showing(parts, t) > showing(parts, best) ? t : best), now)
}
