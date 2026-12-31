import type { OverFilm } from '../viewer/effects'
import type { Audio, Marker, SceneEntry } from '../viewer/project'
import { tidy } from '../viewer/project-time'
import { NONE, type Selection } from './selection'
import { followed, stretchesAfter, unjoined, withJoins, type TimeShift } from './strip-edits'

// The commands on what is picked (#94), as changes to project.json's lists. Strips follow each other, so the film closes
// up by itself; sounds and markers are at their own time and stay there, unless the Project has them follow (edited).
export type Film = { scenes: SceneEntry[]; audio: Audio[]; markers?: Marker[]; effects?: OverFilm[]; soundFollows?: boolean }
/** Where a Strip is in the film, in Project time. total: its Scene's length, once that is known. */
export type Row = { start: number; end: number; total?: number }
/** What was copied. A sound's start counts from where the first Strip began, or without one from the first sound; it may be under 0. */
export type Clip = Pick<Film, 'scenes' | 'audio'>

/** The voice of a clip (ADR 0017): it is heard where its Scene shows the clip, so only an edit of the Scene moves it. */
export const isVoice = (a: Audio | undefined) => a?.scene !== undefined
const without = <T>(list: T[], places: readonly number[]) => list.filter((_, i) => !places.includes(i))
const lists = (film: Partial<Film>, s: Pick<Selection, 'strip' | 'sound'>): Partial<Film> => ({ ...(s.strip.length && { scenes: film.scenes }), ...(s.sound.length && { audio: film.audio }) })

/**
 * An edit of a film whose sounds, markers and effects over the film first went along with `shifts`, the last in the film first, when they follow
 * the Scenes; a locked sound stays (#100). What the edit itself puts in stays where it puts it.
 */
export function edited(film: Film, shifts: TimeShift[], edit: (film: Film) => Partial<Film>): Partial<Film> {
  if (!film.soundFollows) return edit(film)
  const go = (times: number[]) => shifts.filter((r) => r.by).reduce(followed, times)
  const [starts, times] = [go(film.audio.map((a) => a.start)).map((t, i) => (film.audio[i].locked || isVoice(film.audio[i]) ? film.audio[i].start : t)), go((film.markers ?? []).map((m) => m.time))]
  const along = {
    ...(film.audio.some((a, i) => a.start !== starts[i]) && { audio: film.audio.map((a, i) => ({ ...a, start: starts[i] })) }),
    ...(film.effects?.length && stretchesAfter(film.effects, shifts) !== film.effects && { effects: stretchesAfter(film.effects, shifts) }),
    ...(film.markers?.some((m, i) => m.time !== times[i]) && { markers: film.markers.map((m, i) => ({ ...m, time: times[i] })) }),
  }
  return { ...along, ...edit({ ...film, ...along }) }
}

/** The film without what is picked: only the lists that change. */
export const removed = (film: Film, s: Selection) => lists({ scenes: withJoins(film.scenes, without(film.scenes, s.strip), without([...film.scenes.keys()], s.strip)), audio: without(film.audio, s.sound) }, s)

export function copied(film: Film, s: Selection, rows: Row[]): Clip {
  const sounds = s.sound.map((i) => film.audio[i]).filter((a) => !isVoice(a)) // that one comes with its Scene
  const from = s.strip.length ? (rows[s.strip[0]]?.start ?? 0) : Math.min(...sounds.map((a) => a.start))
  return { scenes: s.strip.map((i) => (s.strip.includes(i - 1) ? film.scenes[i] : unjoined(film.scenes[i]))), audio: sounds.map(({ locked: _, ...a }) => ({ ...a, start: tidy(a.start - from) })) } // a copy is free to go where it is put
}

/** The film with a copy put in: its Strips at cut `index`, which is at `time`, its sounds from `time` on. What it put in is picked. */
export function placed(film: Film, clip: Clip, { index, time }: { index: number; time: number }): { change: Partial<Film>; selected: Selection } {
  const base = Math.max(time, ...clip.audio.map((a) => -a.start)) // none before the film starts
  const audio = clip.audio.map((a) => ({ ...a, start: tidy(base + a.start) }))
  const selected = { ...NONE, strip: clip.scenes.map((_, i) => index + i), sound: audio.map((_, i) => film.audio.length + i) }
  const put = <T, U>(list: readonly T[], more: readonly U[]) => [...list.slice(0, index), ...more, ...list.slice(index)]
  const scenes = withJoins(film.scenes, put(film.scenes, clip.scenes), put([...film.scenes.keys()], clip.scenes.map(() => undefined)))
  return { change: lists({ scenes, audio: [...film.audio, ...audio] }, selected), selected }
}

/**
 * The sounds at `places` moved together, their distances kept: the one at `lead` goes to `to`, or as near as it can with
 * none of them before the film starts. undefined when nothing moves.
 */
export function moved(film: Film, places: readonly number[], lead: number, to: number): Audio[] | undefined {
  const start = film.audio[lead].start
  const first = Math.min(...places.map((i) => film.audio[i].start))
  to = Math.max(to, start - first)
  if (to === start) return
  return film.audio.map((a, i) => (!places.includes(i) ? a : { ...a, start: i === lead ? to : Math.max(0, tidy(a.start + to - start)) }))
}

/** The cut nearest to a time: a Strip put in goes before entry `index`. The start and the end of the film are cuts too. */
export function nearestCut(rows: Row[], time: number) {
  const cuts = [...rows.map((r) => r.start), rows.at(-1)?.end ?? 0]
  const index = cuts.reduce((best, t, i) => (Math.abs(t - time) < Math.abs(cuts[best] - time) - 1e-9 ? i : best), 0)
  return { index, time: cuts[index] }
}

/** Whether every locked sound is still in the list just as it was: the one rule every edit of the sounds has to pass (#100). */
export function keepsLocked(before: readonly Audio[], after: readonly Audio[]) {
  const left = after.map((a) => JSON.stringify(a))
  return before.filter((a) => a.locked).every((a) => {
    const at = left.indexOf(JSON.stringify(a))
    return at >= 0 && left.splice(at, 1).length > 0
  })
}
