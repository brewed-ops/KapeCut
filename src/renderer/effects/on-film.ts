import type { Select } from '../timeline/select-ui'
import type { Effect, OverFilm } from '../viewer/effects'
import type { SceneEntry } from '../viewer/project'
import { stripOf } from '../viewer/strips'

export type FilmChange = { scenes?: SceneEntry[]; effects?: OverFilm[] }

/** The effects and the colour on the Scenes and over the film: read and written the same way by the tiles (effects-ui.ts) and by the controls of what is picked (controls/). */
export function onFilm(o: {
  select: Select
  scenes(): SceneEntry[]
  over(): OverFilm[]
  /** Writes the effects over the film. */
  edit(name: string, effects: OverFilm[], hold?: string): void
  /** Shows a film with these instead, for as long as a slider moves; null: as it is. */
  try(change: FilmChange | null): void
}) {
  const { select, scenes, over } = o
  return {
    scenes, over, try: o.try,
    colorOf: (i: number) => stripOf(scenes()[i]).color,
    effectsOf: (i: number): Effect[] => stripOf(scenes()[i]).effects ?? [],
    /** Writes it, or puts the Stage back when it was refused. hold: the same for each write of one held key. */
    keep(name: string, change: FilmChange, hold?: string) {
      if (change.effects) return o.edit(name, change.effects, hold), true
      if (JSON.stringify(change.scenes) === JSON.stringify(scenes())) return o.try(null), true
      return select.change(name, { scenes: change.scenes }, [], select.now(), undefined, { hold }) || (o.try(null), false)
    },
  }
}
export type OnFilm = ReturnType<typeof onFilm>
