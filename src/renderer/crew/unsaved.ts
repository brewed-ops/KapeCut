import type { FilmPart } from '../viewer/parts'
import type { Written } from './page-parts'

/** Where a page that is being written stands in the film: its place among the Scenes, and from when to when, in Project time. */
export type Spot = { scene: number; from: number; to: number }

/** What names a Part from its text to its clip on the Timeline: the same as show-ui.ts gives the saved one. */
export const unsavedKey = (file: string, p: { id?: string; lane: string; label: string }) => (p.id ? `${file} #${p.id}` : `${file} ${p.lane} ${p.label}`)

/**
 * The Parts a page has in its text that the film does not have yet, as clips for the Timeline (ADR 0022). They are no part of the film: they are on at
 * no Frame, so nothing lights, plays or snaps to them. Pure.
 */
export function unsavedParts(file: string, written: readonly Written[], spot: Spot, film: readonly FilmPart[]): FilmPart[] {
  const there = new Set(film.filter((p) => p.file === file).map((p) => unsavedKey(file, p)))
  const seen = new Set<string>()
  return written.flatMap((p) => {
    const key = unsavedKey(file, p)
    const [start, end] = [spot.from + p.from, Math.min(spot.to, spot.from + p.to)]
    if (there.has(key) || seen.has(key) || end <= start) return []
    seen.add(key)
    return [{ ...p, file, scene: spot.scene, start, end, begins: true, firstFrame: Infinity, endFrame: Infinity }]
  }).sort((a, b) => a.start - b.start)
}
