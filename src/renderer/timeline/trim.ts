import { clipName } from '../viewer/clip-name'
import type { SceneEntry } from '../viewer/project'
import { frameAt, frameCount } from '../viewer/project-time'
import { endMoments } from '../viewer/scene-layout'
import { fileOf, playStrip, stripOf } from '../viewer/strips'
import type { EdgeDrag } from './edge-drag'
import type { Select } from './select-ui'
import { placeIn } from './selection'
import { inScenes, type SnapPoint } from './snap'
import { speedText } from './pace'
import { lasting, reach, speedReach, trimmed, withEdge, type Edge } from './strip-edits'
import type { StripTool } from './strip-tool'

/** What a trim needs of the film as the page has it. */
export type TrimFilm = {
  scenes(): SceneEntry[]
  /** The length of a Scene, once it opened. */
  total(file: string): number | undefined
  /** Sounds and markers move with the Scenes. */
  follows(): boolean
  /** The Stage shows this Scene time of Strip `scene` until null, whatever the playhead is on. */
  peek(at: { scene: number; file: string; sceneTime: number } | null): void
  /** Small pictures of a Scene at these times, '' for one it could not draw, none while it cannot be asked; then the Stage shows `at`, as peek has it. */
  pictures(at: { scene: number; file: string; sceneTime: number }, times: readonly number[]): Promise<string[]>
  pause(): void
}

const change = (s: number) => `${s < 0 ? '-' : '+'}${Math.abs(s).toFixed(2)}s`
/** How long something is, or the time it is at, and how much that changed. */
export const readoutOf = (len: number, was: number) => `${len.toFixed(2)}s  ${change(len - was)}`

/**
 * Dragging an end of a Strip: a trim (#96), or its speed (#98), where it shows the same moments in more or less time. Only its block follows the pointer; the film closes up once it is let go. film.peek has the
 * Stage show the first or the last Frame it would keep. A save that lands meanwhile is kept: the end is set on the Strip as it is then.
 */
export function wireTrim(o: { fps: number; strips: HTMLElement; drag: EdgeDrag; select: Select; film: TrimFilm; scale(): number; layout(): void; setSpeed(places: number[], speed: number): boolean }) {
  const { fps, strips, drag, select, film } = o
  /** Begins one from a press on end `edge` of Strip i, drawn from start to end. False: it cannot be trimmed. click: it never moved. */
  return (e: PointerEvent, i: number, edge: Edge, { start, end }: { start: number; end: number }, click: (e: PointerEvent) => void, tool: StripTool = 'trim') => {
    const before = film.scenes()
    const entry = before[i]
    const file = fileOf(entry)
    const total = film.total(file)
    if (total === undefined) return false
    const time = edge === 'start' ? start : end
    const by = (t: number) => frameAt(t - time + 0.5 / fps, fps) // the nearest
    const speeds = tool === 'speed' ? speedReach(entry, total, fps) : undefined
    if (tool === 'speed' && !speeds) return select.say(`${clipName(file)} got shorter than this piece of it, so there is no speed to change. Pull its start back first`), true
    const frames = frameCount(end - start, fps)
    const { least, most } = !speeds ? reach(entry, total, fps, edge) : edge === 'end' ? { least: speeds.least - frames, most: speeds.most - frames } : { least: frames - speeds.most, most: frames - speeds.least }
    const at = (t: number) => (speeds ? lasting(entry, total, fps, frames + (edge === 'end' ? by(t) : -by(t))) : trimmed(entry, total, fps, edge, by(t)))
    // Once let go, what is after it in the film goes elsewhere, so it is no place to catch on; nor is the end it had.
    const stays = (p: SnapPoint) => (inScenes(p) || (film.follows() && (p.kind === 'sound' || p.kind === 'marker')) ? p.time > start + 1e-6 && p.time < end - 1e-6 : edge === 'end' || p.time > start + 1e-6)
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
        const strip = at(t)
        const play = playStrip(strip, total, fps)
        film.peek({ scene: i, file, sceneTime: endMoments(strip, total, fps)[edge === 'start' ? 0 : 1] })
        return `${speeds ? `${speedText(strip.speed)}  ` : ''}${readoutOf(play.frames / fps, frames / fps)}`
      },
      drop(t, who) {
        const now = film.scenes()
        const place = now === before ? i : placeIn(before, now, i)
        if (speeds && place !== undefined && o.setSpeed([place], at(t).speed ?? 1)) return true
        const next = !speeds && place !== undefined && withEdge(now[place], at(t), edge)
        if (next) return select.trimTo(place, next, edge)
        if (!speeds || place === undefined || stripOf(now[place]).hold !== undefined) select.say(`${who} changed ${clipName(file)} while you dragged, so ${speeds ? 'its speed is as it was' : 'it was not trimmed'}. Look at it, then try again`)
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
