import { colours, EFFECTS, LOOK_STRENGTH, type Colour, type ColourKey, type Effect, type EffectKind, type OverFilm, type Slider } from '../viewer/effects'
import { tidyFine } from '../viewer/project-time'
import { plainEntry, stripOf, type Play, type SceneEntry } from '../viewer/strips'

// What the Effects tab does to project.json's lists (ADR 0032). What the file leaves out is left out here too: a slider where it starts, an end at the Strip's own.

export type SliderKey = 'amount' | 'x' | 'y' | 'speed' | 'bpm' | 'blur' | 'round' | 'size' | 'hue' | 'dirt' | 'brown' | 'lines' | 'often' | 'turn'
/** Every slider of a kind, the main one first. */
export const slidersOf = (kind: EffectKind) => Object.entries({ amount: EFFECTS[kind].amount, ...EFFECTS[kind].more }) as [SliderKey, Slider][]

/** One with another value; a value it starts with goes out. */
export function withValue<E extends Effect | OverFilm>(effect: E, key: SliderKey | 'side' | 'color', value: number | string): E {
  const { [key]: _, ...rest } = effect as Record<string, unknown>
  const kind = EFFECTS[effect.kind]
  const of = key === 'side' ? 'right' : key === 'color' ? kind.color : slidersOf(effect.kind).find(([k]) => k === key)?.[1].of
  return (value === of ? rest : { ...rest, [key]: value }) as E
}
/** An effect of a Strip that shows from `start` to `end`, seconds into the Strip as the film plays it. */
export function withTimes({ from: _, to: __, ...effect }: Effect, play: Play, start: number, end: number): Effect {
  const at = (into: number) => tidyFine(play.speed ? play.from + into * play.speed : into)
  return { ...effect, ...(start > 1e-6 && { from: at(start) }), ...(end < play.len - 1e-6 && { to: at(end) }) }
}
/** Where it shows, the same way. */
export function timesOf({ from, to }: Effect, play: Play) {
  const into = (t: number | undefined, or: number) => (t === undefined ? or : Math.min(Math.max(0, play.speed ? (t - play.from) / play.speed : t), play.len))
  return { start: into(from, 0), end: into(to, play.len) }
}
/** The list with entry i `by` places later. */
export function shifted<T>(list: readonly T[], i: number, by: number): T[] {
  const [rest, to] = [list.filter((_, n) => n !== i), Math.min(Math.max(i + by, 0), list.length - 1)]
  return [...rest.slice(0, to), list[i], ...rest.slice(to)]
}

/** The Scenes with those at `places` changed, as they are written. */
export const dressed = (scenes: readonly SceneEntry[], places: readonly number[], to: (was: ReturnType<typeof stripOf>) => { effects?: Effect[]; color?: Colour }) =>
  scenes.map((entry, i) => {
    if (!places.includes(i)) return entry
    const { effects, color, ...strip } = { ...stripOf(entry), ...to(stripOf(entry)) }
    return plainEntry({ ...strip, ...(color && Object.keys(color).length && { color }), ...(effects?.length && { effects }) })
  })

/** A colour with one slider at `value`, 0 being nothing. */
export function withColour(color: Colour | undefined, key: ColourKey | 'strength', value: number): Colour {
  const { [key]: _, ...rest } = color ?? {}
  return value === (key === 'strength' ? LOOK_STRENGTH : 0) ? rest : { ...rest, [key]: value }
}
/** With this look, as strong as looks start out; none: without one. The sliders stay. */
export function withLook(color: Colour | undefined, look: string | undefined): Colour {
  const { look: _, strength: __, ...rest } = color ?? {}
  return look ? { look, ...rest } : rest
}
export const hasColour = (color: Colour | undefined) => colours(color)

/** A new effect over the film, with a name no other has. */
export function newStretch(list: readonly OverFilm[], kind: EffectKind, start: number, end: number): OverFilm {
  const last = Math.max(0, ...list.map((e) => Number(/^e(\d+)$/.exec(e.id ?? '')?.[1] ?? 0)))
  return { id: `e${last + 1}`, kind, start: tidyFine(start), end: tidyFine(end) }
}
