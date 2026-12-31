import { clipChange, clipState } from '../renderer/by-hand/clip-values'
import { boxFor, fitFor, PHOTO_LENGTH } from '../renderer/by-hand/place'
import type { PartEdit, SceneEdits } from '../renderer/viewer/edits'
import type { Audio, Size } from '../renderer/viewer/project'
import type { Effect } from '../renderer/viewer/effects'
import { tidyFine } from '../renderer/viewer/project-time'
import { stripOf, type SceneEntry, type Strip } from '../renderer/viewer/strips'
import type { Mine } from './own-page'

// Another clip or photo in the place of one the user put in (ADR 0031): what of its Strip, voice and hand edits goes over to the new one. Pure.

/** The one that was there, as its page says it. seconds: how long its page is; photo: it is one. */
export type Was = Size & { seconds: number; photo: boolean }
const BOX = ['x', 'y', 'w', 'h'] as const
const idOf = (photo: boolean) => (photo ? 'photo' : 'clip')

/** The effects of a Strip that now shows `start` to `end` of its Scene, `by` seconds later than before: each at the moment of the Strip it was at. One that shows nowhere in it goes. */
const movedEffects = (list: Effect[], by: number, start: number, end: number) =>
  list.flatMap(({ from, to, ...e }) => {
    const [a, b] = [from, to].map((t) => (t === undefined ? t : tidyFine(t + by)))
    return (a ?? start) >= end || (b ?? end) <= start ? [] : [{ ...e, ...(a !== undefined && { from: a }), ...(b !== undefined && { to: b }) }]
  })

/** Its Strip: as long as the one before, from the same moment on, as far as the new one goes. by: seconds of the film it plays more, or less. */
export function swapEntry(entry: SceneEntry, was: Was, mine: Mine, page: string): { entry: SceneEntry; by: number } {
  const old = stripOf(entry)
  const whole = mine.seconds || PHOTO_LENGTH
  if (old.hold !== undefined) return { entry: { ...old, file: page, hold: Math.min(old.hold, Math.max(0, whole - 0.1)) }, by: 0 }
  const { from: _from, to: _to, effects = [], ...rest } = old
  const seconds = (old.to ?? was.seconds) - (old.from ?? 0)
  const len = Math.min(seconds, whole)
  const from = was.photo || !mine.seconds ? 0 : Math.min(old.from ?? 0, whole - len)
  const kept = movedEffects(effects, from - (old.from ?? 0), from, from + len)
  const next: Strip = { ...rest, ...(kept.length && { effects: kept }), file: page, ...(from > 0 && { from }), ...(from + len < whole - 1e-6 && { to: from + len }) }
  return { entry: Object.keys(next).length > 1 ? next : page, by: old.off ? 0 : (len - seconds) / (old.speed ?? 1) }
}

/** The voice of the new one, as loud as the one before. stays: the one before is still in the film elsewhere. */
export function swapVoice(audio: readonly Audio[], old: string, page: string, voice: string | undefined, stays: boolean): Audio[] {
  const its = audio.find((a) => a.scene === old && a.part === 'clip')
  const { muted, locked, paced } = its ?? {}
  const next: Audio[] = voice ? [{ file: voice, scene: page, part: 'clip', start: 0, volume: its?.volume ?? 1, soft: true, ...(muted && { muted }), ...(locked && { locked }), ...(paced && { paced }) }] : []
  return [...(stays ? audio : audio.filter((a) => a.scene !== old || a.part !== 'clip')), ...next]
}

/** The sounds of a page for another one that shows the same clip. stays: the one before is still in the film elsewhere. */
export const sameVoice = (audio: readonly Audio[], old: string, page: string, stays: boolean): Audio[] =>
  audio.flatMap((a) => (a.scene !== old ? [a] : [...(stays ? [a] : []), { ...a, scene: page }]))

/** What the user changed of the one before, for the new one: it fills the film the same way, at its own shape. undefined: nothing was changed. */
export function swapEdits(edits: SceneEdits | undefined, was: Was, mine: Mine, film: Size): SceneEdits | undefined {
  if (!edits) return undefined
  const { [idOf(was.photo)]: its = {}, ...others } = edits
  const clip = { w: mine.width, h: mine.height }
  const blurred = (edits.ground?.opacity ?? 1) !== 0
  const state = clipState({ ...boxFor(fitFor(was, film), was, film), ...its }, blurred, was, film)
  const chosen = BOX.some((k) => its[k] !== undefined) || edits.ground?.opacity !== undefined
  let part: PartEdit = its
  // One placed by hand keeps its place: what does not fit in it is cut off, never squeezed.
  if (chosen && state.fit) part = { ...its, ...clipChange({ ...boxFor(fitFor(clip, film), clip, film), ...its }, blurred, { fit: state.fit, move: state.move, turn: state.turn }, clip, film) }
  return { ...others, ...(Object.keys(part).length && { [idOf(!mine.seconds)]: part }) }
}
