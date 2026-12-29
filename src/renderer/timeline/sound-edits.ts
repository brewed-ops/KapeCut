import type { Audio } from '../viewer/project'
import { playSound } from '../viewer/sounds'

// What a hand does to one sound (#99), as a new entry of project.json's `audio`. duration: seconds its file is long. Times are
// Project time. An edit that cannot go as far as asked goes as far as it can.
export type End = 'start' | 'end'

const tidy = (t: number) => Math.round(t * 1e6) / 1e6 // 0.7 + 0.1 is 0.7999...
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
