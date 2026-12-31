import type { OverEntry } from '../over/over'
import type { OverFilm } from '../viewer/effects'
import type { SceneEdits } from '../viewer/edits'
import type { Audio, Marker } from '../viewer/project'
import { shiftedPoints } from './point-edits'
import type { TimeShift } from './strip-edits'

// What goes along when the film gets longer or shorter and Sound follows is on. The one place that knows every list in Project time: the page asks for
// an edit of the Timeline, main for a Scene it puts in, swaps or takes out. Pure.

/** The lists of project.json that are in Project time, as the file or the page has them. */
export type InTime = { audio?: Audio[]; markers?: Marker[]; effects?: OverFilm[]; over?: OverEntry[] }

const isNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const tidy = (t: number) => Math.round(t * 1e6) / 1e6
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Times that follow the film: from the edit on they move with it. One inside what was taken out waits at the cut. */
export const followed = (times: readonly number[], { at, by }: TimeShift) =>
  times.map((t) => (t < at - 1e-6 ? t : Math.max(at, tidy(t + by))))

/**
 * The lists that change, each whole, after those shifts, the last in the film first. hand: what the user set of the things over the film (edits.json's `over`), which
 * lies over what the list says; it comes back only when a time in it moved.
 *
 * - A sound moves as a whole. A locked one stays (#100), and so does the voice of a clip, which is in Scene time (ADR 0017).
 * - An effect and a thing over the film move with each end, so one over a cut gets longer or shorter with the film. A clip over the film keeps its length, as its sound does.
 * - An effect that was over nothing but what was taken out goes too. A thing over the film never does: it stays, as long as it was, from the cut on.
 */
export function following(film: InTime, shifts: readonly TimeShift[], hand?: SceneEdits): InTime & { hand?: SceneEdits } {
  const real = shifts.filter((s) => s.by)
  const go = (t: number) => real.reduce((t, s) => followed([t], s)[0], t)
  /** The same for an end: what is put in right there comes after it. */
  const goEnd = (t: number) => real.reduce((t, s) => (t <= s.at + 1e-6 ? t : followed([t], s)[0]), t)
  /** Where a thing over the film is then. values: what is said of it, by its entry or by hand; from, to: where it is now. */
  const moved = <T extends object>(values: T, kind: string, from: number, to: number): T => {
    let [start, cut] = [from, 0] // cut: how much of its beginning was taken out
    for (const s of real) {
      const next = followed([start], s)[0]
      if (start >= s.at) cut += next - (start + s.by)
      start = next
    }
    const whole = kind === 'clip' || goEnd(to) <= start + 1e-6
    const has = values as { from?: number; to?: number }
    // Its points count from its start, and stay on their moment.
    return { ...values, ...(!whole && cut > 1e-6 && shiftedPoints(values, cut)), ...(isNumber(has.from) && { from: start }), ...(isNumber(has.to) && { to: whole ? tidy(start + to - from) : goEnd(to) }) } as T
  }
  const lists: InTime = {
    audio: film.audio?.map((a) => (a.locked || a.scene !== undefined ? a : { ...a, start: go(a.start) })),
    markers: film.markers?.map((m) => ({ ...m, time: go(m.time) })),
    effects: film.effects?.map((e) => ({ ...e, start: go(e.start), end: goEnd(e.end) })),
    over: film.over?.map((o) => (isNumber(o.from) && isNumber(o.to) ? moved(o, o.kind, o.from, o.to) : o)),
  }
  const changed = Object.fromEntries(Object.entries(lists).filter(([k, v]) => v && !same(v, film[k as keyof InTime]))) as InTime
  if (changed.effects) changed.effects = changed.effects.filter((e) => e.end > e.start)

  const byHand = Object.fromEntries((film.over ?? []).flatMap((o) => {
    const own = hand && Object.hasOwn(hand, o.id) ? hand[o.id] : undefined
    const [from, to] = [own?.from ?? o.from, own?.to ?? o.to]
    return own && isNumber(from) && isNumber(to) && to > from ? [[o.id, moved(own, o.kind, from, to)]] : []
  }))
  const next = { ...hand, ...byHand }
  return { ...changed, ...(hand && !same(next, hand) && { hand: next }) }
}
