import { isDeepStrictEqual as same } from 'node:util'
import type { Audio } from '../../renderer/viewer/project'
import { frameNear, tidy } from '../../renderer/viewer/project-time'
import type { Beat, BeatKind } from '../../renderer/viewer/events'
import type { sceneLayout } from '../../renderer/viewer/scene-layout'
import { placedSounds, SOFT_FOLDER } from '../../renderer/viewer/sounds'
import { secondsOf, variantsOf } from './make'

// Which beats of a film get a soft sound, and which one (ADR 0039). Pure: film-sounds.ts reads and writes.

/** A sound KapeCut put in: the beat it is of, and its entry as it was written. While `audio` has that very entry it is KapeCut's to change; else the user moved, changed or took out that sound, and it is theirs. */
export type Laid = { beat: string; entry: Audio }

const APART = 1 // s from one sound to the next at least
const ROOM = 0.3 // s of the film a sound needs after it begins
const UNDER = 0.5 // how loud beside a voice or music
/** What matters most gets its sound when two beats are too near each other. */
const RANK: BeatKind[] = ['end', 'bell', 'air', 'slide', 'typing', 'tap', 'pop', 'tick']

const softFile = (kind: BeatKind, variant: number) => `${SOFT_FOLDER}/${kind}-${variant + 1}.wav`
/** The kind and the variant of a file of ours; undefined for any other. */
export function madeAs(file: string): { kind: BeatKind; variant: number } | undefined {
  const kind = RANK.find((k) => file.startsWith(`${SOFT_FOLDER}/${k}-`))
  const variant = kind ? Array.from({ length: variantsOf(kind) }, (_, i) => i).find((i) => file === softFile(kind, i)) : undefined
  return kind && variant !== undefined ? { kind, variant } : undefined
}

/** The film's sounds with a soft one on each beat that has room for it. was: those of the last time. beats: by Scene file. */
export function withSoftSounds(audio: Audio[], was: Laid[], beats: Map<string, Beat[]>, layout: ReturnType<typeof sceneLayout>, fps: number): { audio: Audio[]; laid: Laid[] } {
  const untouched: number[] = []
  for (const { entry } of was) untouched.push(audio.findIndex((a, i) => !untouched.includes(i) && same(a, entry)))
  const rest = audio.filter((_, i) => !untouched.includes(i))
  const ours = audio.filter((a) => a.file.startsWith(`${SOFT_FOLDER}/`))
  if (was.length && ours.every((a) => a.muted)) return { audio, laid: was } // the user took them all out, or turned them off
  const hands = was.filter((_, i) => untouched[i] < 0)

  const lengthOf = (file: string) => {
    const made = madeAs(file)
    return made && secondsOf(made.kind, made.variant)
  }
  const heard = placedSounds(rest, layout.strips(), lengthOf).filter((a) => !a.muted).map((a) => ({ soft: a.file.startsWith(`${SOFT_FOLDER}/`), start: a.start, end: a.start + (a.to ?? lengthOf(a.file) ?? Infinity) - (a.from ?? 0) }))
  const taken = heard.filter((a) => a.soft)

  const asked = [...beats].flatMap(([scene, list]) => {
    const count = new Map<string, number>()
    return list.flatMap(({ name, t, kind = 'tap' }) => {
      const n = (count.get(name) ?? 0) + 1
      count.set(name, n)
      const start = tidy(frameNear(t, fps) / fps)
      const times = layout.rows().flatMap(({ file }, i) => (file === scene ? (layout.timeIn(i, start) ?? []) : []))
      const beat = `${scene}\n${name}\n${n}`
      return times.length && !hands.some((h) => h.beat === beat) ? [{ beat, scene, start, times, kind }] : []
    })
  })
  const chosen = asked
    .sort((a, b) => RANK.indexOf(a.kind) - RANK.indexOf(b.kind) || a.times[0] - b.times[0])
    .filter(({ kind, times }) => {
      const long = Math.max(...Array.from({ length: variantsOf(kind) }, (_, i) => secondsOf(kind, i)))
      const apart = (start: number) => taken.every((a) => (a.start <= start ? start >= Math.max(a.start + APART, a.end) : a.start >= start + Math.max(APART, long)))
      if (!times.every((t) => apart(t) && layout.duration - t >= ROOM)) return false
      taken.push(...times.map((start) => ({ soft: true, start, end: start + long })))
      return true
    })
    .sort((a, b) => a.times[0] - b.times[0])

  const count = new Map<BeatKind, number>()
  const laid = chosen.map(({ beat, scene, start, times, kind }): Laid => {
    const n = count.get(kind) ?? 0
    count.set(kind, n + 1)
    const variant = n % variantsOf(kind)
    const [long, room] = [secondsOf(kind, variant), layout.duration - Math.max(...times)]
    const beside = times.some((t) => heard.some((a) => !a.soft && a.start < t + long && a.end > t))
    return { beat, entry: { file: softFile(kind, variant), start, volume: beside ? UNDER : 1, ...(room < long && { to: tidy(room), fadeOut: tidy(Math.min(0.6, room / 2)) }), scene } }
  })
  return { audio: [...rest, ...laid.map((l) => l.entry)], laid: [...hands, ...laid] }
}
