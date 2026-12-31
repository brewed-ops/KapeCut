import { clipName } from '../viewer/clip-name'
import { frameAt, frameCount, tidyFine } from '../viewer/project-time'
import { fileOf, plainEntry, playStrip, stripOf, type SceneEntry, type Strip } from '../viewer/strips'
import type { Row } from './film-edits'
import { reach, trimmed, type Edge } from './strip-edits'

// Roll, slip and slide (#97): the three edits that leave the film as long as it is, so sounds and markers stay. Counted in
// Frames of the film, over 0 for what goes to the right. Only entries of the list change, never a Scene's page.

export type How = 'roll' | 'slip' | 'slide'
export type Adjust = {
  /** How far it goes: to the left (0 or under), to the right. */
  least: number
  most: number
  /** The Strips it changes or moves, by their place. */
  places: number[]
  /** The Scenes with it `by` Frames along, or as far as it goes: `by` is how far that was. */
  to(by: number): { scenes: SceneEntry[]; by: number }
}

/** Why this Strip cannot be worked on; '' when it can. */
const wrong = (entry: SceneEntry, total: number | undefined, fps: number) => {
  const strip = stripOf(entry)
  if (total === undefined) return `${clipName(strip.file)} has not opened, so it cannot be adjusted yet`
  return strip.hold === undefined && !playStrip(strip, total, fps).speed ? `${strip.file} got shorter than this piece of it. Pull its start back first` : ''
}

/** The Strip showing its Scene from another moment, as long as it was. Right shows earlier moments: the picture goes with the pointer. */
function slip(entry: SceneEntry, total: number, fps: number) {
  const strip = stripOf(entry)
  const { from, end, speed, frames } = playStrip(strip, total, fps)
  if (strip.hold !== undefined) {
    const last = (frameCount(total, fps) - 1) / fps
    return { least: Math.min(0, -frameAt(last - from, fps)) || 0, most: frameAt(from, fps), at: (by: number): Strip => ({ ...strip, hold: tidyFine(Math.max(0, from - by / fps)) }) }
  }
  const least = frames - frameCount((total - from) / speed, fps) || 0
  return {
    least,
    most: frameAt(from / speed, fps),
    at(by: number): Strip {
      const { from: _, to: __, ...rest } = strip
      const go = (t: number) => tidyFine(Math.max(0, t - (by / fps) * speed))
      return { ...rest, ...(go(from) && { from: go(from) }), ...(by !== least && { to: go(end) }) } // at the Scene's end it follows it again
    },
  }
}

/**
 * What a roll, a slip or a slide of Strip `i` can do; a text: why it can do nothing. edge: the end whose cut a roll moves. rows:
 * where the Strips are. A neighbour is the next Strip that has a place in the film: one that is off is passed over. A hold next
 * to the cut lasts longer or shorter; slipped, it shows another moment.
 */
export function adjust(how: How, scenes: readonly SceneEntry[], rows: readonly Row[], i: number, fps: number, edge: Edge = 'end'): Adjust | string {
  const inFilm = (j: number) => rows[j].end > rows[j].start
  const file = fileOf(scenes[i])
  if (!inFilm(i)) return stripOf(scenes[i]).off ? `${clipName(file)} is turned off. Turn it on first, then try again` : `${clipName(file)} has no Frames, so there is nothing to adjust`
  const places = [...scenes.keys()].filter(inFilm)
  const at = places.indexOf(i)
  const own = wrong(scenes[i], rows[i].total, fps)

  const edit = (least: number, most: number, places: number[], change: (by: number) => Record<number, SceneEntry>): Adjust => ({
    least,
    most,
    places,
    to(by) {
      by = Math.min(Math.max(by, least), most)
      const next = by ? change(by) : {}
      return { scenes: scenes.map((s, j) => (j in next ? plainEntry(next[j]) : s)), by }
    },
  })
  if (how === 'slip') {
    if (own) return own
    const { least, most, at } = slip(scenes[i], rows[i].total!, fps)
    return edit(least, most, [i], (by) => ({ [i]: at(by) }))
  }

  // Both others move the end of one Strip and the start of a later one by as much.
  const slides = how === 'slide'
  const left = slides || edge === 'start' ? places[at - 1] : i
  const right = slides || edge === 'end' ? places[at + 1] : i
  if (left === undefined || right === undefined) {
    const which = left === undefined ? 'first' : 'last'
    return `${clipName(file)} is the ${which} clip of the film, so ${slides ? 'it cannot slide between two others' : 'there is no cut to roll here'}`
  }
  const why = (slides && rows[i].total === undefined && own) || wrong(scenes[left], rows[left].total, fps) || wrong(scenes[right], rows[right].total, fps)
  if (why) return why
  const [l, r] = [rows[left].total!, rows[right].total!]
  const [ends, starts] = [reach(scenes[left], l, fps, 'end'), reach(scenes[right], r, fps, 'start')]
  // Whole Frames only: a trim's last step out may be a short one, which would make the film a Frame shorter.
  const { from, speed } = playStrip(stripOf(scenes[right]), r, fps)
  const back = speed ? -frameAt(from / speed, fps) || 0 : starts.least
  return edit(Math.max(ends.least, back), Math.min(ends.most, starts.most), slides ? [left, i, right] : [left, right], (by) => ({
    [left]: trimmed(scenes[left], l, fps, 'end', by),
    [right]: trimmed(scenes[right], r, fps, 'start', by),
  }))
}
