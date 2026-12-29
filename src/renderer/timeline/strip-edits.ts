import { frameCount } from '../viewer/project-time'
import { playStrip, stripOf, type SceneEntry, type Strip } from '../viewer/strips'

// Trimming and splitting a Strip (#96), counted in Frames of the film. Only its entry changes, never the Scene's page, so
// what was trimmed off is still there. total: the length of its Scene.

/** An end of a Strip. */
export type Edge = 'start' | 'end'
/** Film time put in (by over 0) or taken out from `at` on, in Project time. */
export type Ripple = { at: number; by: number }

const tidy = (t: number) => Math.round(t * 1e9) / 1e9 // finer than strips.mjs tells two times apart, so no Frame is won or lost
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
  if (strip.hold !== undefined) return { ...strip, length: tidy((frames + (edge === 'end' ? by : -by)) / fps) }
  if (edge === 'start') {
    const { from: _, ...rest } = strip
    const at = tidy(Math.max(0, from + (by / fps) * speed))
    return at ? { ...rest, from: at } : rest
  }
  const { to: _, ...rest } = strip
  return by === most ? rest : { ...rest, to: tidy(from + ((frames + by) / fps) * speed) } // at the Scene's end it follows it again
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
  const { frames } = playOf(strip, total, fps)
  if (at <= 0 || at >= frames) return
  const { join: _, ...second } = strip // how it comes in is the first one's
  return [trimmed(strip, total, fps, 'end', at - frames), trimmed(second, total, fps, 'start', at)]
}

/** Times that follow the film: from the edit on they move with it. One inside what was taken out waits at the cut. */
export const followed = (times: readonly number[], { at, by }: Ripple) =>
  times.map((t) => (t < at - 1e-6 ? t : Math.max(at, Math.round((t + by) * 1e6) / 1e6)))
