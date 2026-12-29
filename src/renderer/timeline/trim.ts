import type { SceneEntry } from '../viewer/project'
import { frameAt, frameCount } from '../viewer/project-time'
import { fileOf, playStrip } from '../viewer/strips'
import type { EdgeDrag } from './edge-drag'
import type { Select } from './select-ui'
import { placeIn } from './selection'
import type { SnapPoint } from './snap'
import { reach, trimmed, withEdge, type Edge } from './strip-edits'

/** What a trim needs of the film as the page has it. */
export type TrimFilm = {
  scenes(): SceneEntry[]
  /** The length of a Scene, once it opened. */
  total(file: string): number | undefined
  /** Sounds and markers move with the Scenes. */
  follows(): boolean
  /** The Stage shows this Scene time of Strip `scene` until null, whatever the playhead is on. */
  peek(at: { scene: number; file: string; sceneTime: number } | null): void
  pause(): void
}

const change = (s: number) => `${s < 0 ? '-' : '+'}${Math.abs(s).toFixed(2)}s`
export const readoutOf = (len: number, was: number) => `${len.toFixed(2)}s  ${change(len - was)}`

/**
 * Dragging an end of a Strip (#96). Only its block follows the pointer; the film closes up once it is let go. film.peek has the
 * Stage show the first or the last Frame it would keep. A save that lands meanwhile is kept: the end is set on the Strip as it is then.
 */
export function wireTrim(o: { fps: number; strips: HTMLElement; drag: EdgeDrag; select: Select; film: TrimFilm; scale(): number; layout(): void }) {
  const { fps, strips, drag, select, film } = o
  /** Begins one from a press on end `edge` of Strip i, drawn from start to end. False: it cannot be trimmed. click: it never moved. */
  return (e: PointerEvent, i: number, edge: Edge, { start, end }: { start: number; end: number }, click: (e: PointerEvent) => void) => {
    const before = film.scenes()
    const entry = before[i]
    const file = fileOf(entry)
    const total = film.total(file)
    if (total === undefined) return false
    const time = edge === 'start' ? start : end
    const { least, most } = reach(entry, total, fps, edge)
    const at = (t: number) => trimmed(entry, total, fps, edge, frameAt(t - time + 0.5 / fps, fps)) // the nearest
    // Once let go, what is after it in the film goes elsewhere, so it is no place to catch on; nor is the end it had.
    const stays = (p: SnapPoint) => (/^(cut|beat|part)/.test(p.of) || (film.follows() && /^(sound|marker)/.test(p.of)) ? p.time > start + 1e-6 && p.time < end - 1e-6 : edge === 'end' || p.time > start + 1e-6)
    let moved = false
    drag.start(e, {
      time,
      least: time + least / fps,
      most: time + most / fps,
      not: (p) => !stays(p),
      move(t, over) {
        moved = true
        film.pause()
        const el = strips.children[i] as HTMLElement | undefined
        const [a, b] = edge === 'start' ? [t, end] : [start, t]
        const [left, right] = [a * o.scale() + (edge === 'start' ? over : 0), b * o.scale() + (edge === 'end' ? over : 0)]
        if (el) {
          el.classList.add('trimming')
          el.classList.toggle('stop', !!over)
          Object.assign(el.style, { left: `${left + 2}px`, width: `${Math.max(4, right - left - 4)}px` })
        }
        const play = playStrip(at(t) as Exclude<SceneEntry, string>, total, fps)
        film.peek({ scene: i, file, sceneTime: edge === 'start' ? play.from : play.from + ((play.frames - 1) / fps) * play.speed })
        return readoutOf(play.frames / fps, frameCount(end - start, fps) / fps)
      },
      drop(t) {
        const now = film.scenes()
        const place = now === before ? i : placeIn(before, now, i)
        const next = place !== undefined && withEdge(now[place], at(t), edge)
        if (next) return select.trimTo(place, next, edge)
        select.say(`Your Agent changed ${file} while you dragged, so it was not trimmed. Look at it, then try again`)
        return false
      },
      click,
      end(dropped) {
        if (!moved) return
        film.peek(null)
        if (!dropped) o.layout()
      },
    })
    return true
  }
}
