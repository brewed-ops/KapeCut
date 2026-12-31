// @ts-expect-error plain JS: it ships in the skill's folder, where the final check runs the same rules
import { plainLine } from '../../../skills/kapecut/read-parts.mjs'
import type { SceneLayout } from './scene-layout'

// The beats of the Scenes: what a Scene's window.EVENTS may hold, and when each one is in the film. As untrusted as PARTS
// (ADR 0009), and read the same way.
/** What kind of thing happens at a beat, which says how it sounds (ADR 0039). */
export const BEAT_KINDS = ['tick', 'pop', 'tap', 'slide', 'air', 'bell', 'typing', 'end'] as const
export type BeatKind = (typeof BEAT_KINDS)[number]
/** A beat as KapeCut keeps it: a checked copy. t: Scene time. */
export type Beat = { name: string; t: number; kind?: BeatKind }
/** A beat placed in the film. time: Project time. */
export type FilmBeat = { name: string; time: number }

const MAX_EVENTS = 200 // of one Scene

/** A Scene's window.EVENTS, untrusted, to its good beats by time. A bad one, or one outside the Scene, is skipped. Never throws. */
export function readEvents(list: unknown, total: number): Beat[] {
  const beats: Beat[] = []
  try {
    if (!Array.isArray(list)) return beats
    const count = Math.min(list.length, MAX_EVENTS)
    for (let i = 0; i < count; i++) {
      try {
        const { name: text, t, kind: said } = list[i] // each read once: a getter could answer differently next time
        const name: string = plainLine(text)
        const kind = BEAT_KINDS.find((k) => k === said)
        if (name && typeof t === 'number' && t >= 0 && t <= total) beats.push({ name, t, ...(kind && { kind }) })
      } catch {
        // null, or a getter that throws: only this beat is lost
      }
    }
  } catch {
    // a Proxy that throws: the beats read so far stay
  }
  return beats.sort((a, b) => a.t - b.t)
}

/** Every beat the film shows in Project time, Strip by Strip. beatsOf: a Scene's own list. */
export const filmBeats = (layout: SceneLayout, beatsOf: (file: string) => readonly Beat[]): FilmBeat[] =>
  layout.rows().flatMap(({ file }, i) =>
    beatsOf(file).flatMap(({ name, t }) => {
      const time = layout.timeIn(i, t)
      return time === undefined ? [] : [{ name, time }]
    }),
  )
