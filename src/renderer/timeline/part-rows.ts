import { laneOf } from '../over/over'
import type { FilmPart } from '../viewer/parts'

/** Where a Part sits in its Lane: its row, from 0 at the top, of the Lane's `rows`. */
type PartRow = { row: number; rows: number }
const HAIR = 1e-6 // s: two times this close are one, whatever their last digits say

/**
 * Parts of one Lane that are on at the same moment get a row each (#92): the first row that is free when a Part starts.
 * So a Lane has as many rows as it has Parts on at once, and one without overlaps has one. By the film's Parts alone, in
 * film order: no zoom, scroll or time on screen moves a clip to another row.
 */
export function partRows(film: readonly FilmPart[]): Map<FilmPart, PartRow> {
  const ends = new Map<string, number[]>() // of each row, when its last Part ends
  const placed = film.map((part) => {
    const lane = ends.get(laneOf(part)) ?? ends.set(laneOf(part), []).get(laneOf(part))!
    const free = lane.findIndex((end) => end <= part.start + HAIR)
    const row = free < 0 ? lane.length : free
    lane[row] = part.end
    return { part, row }
  })
  return new Map(placed.map(({ part, row }) => [part, { row, rows: ends.get(laneOf(part))!.length }]))
}
