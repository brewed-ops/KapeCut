import { inTurn } from '../menus/turn'
import type { FilmPart } from '../viewer/parts'
import { frameAt } from '../viewer/project-time'
import type { EdgeDrag } from './edge-drag'
import { partName, type PartEdits } from './part-edits'
import type { PartLanes } from './part-lanes'
import { pointMoved, pointRemoved, pointTimes } from './point-edits'
import type { Select } from './select-ui'
import { readoutOf } from './trim'

const TWICE = 400 // ms: a second click this soon is a double click
const NO_KEYS = { shiftKey: false, ctrlKey: false, metaKey: false }

/**
 * The points of a Part on its clip (#106): a dot each, for all that the Part has a point of at that time. A drag moves it in time,
 * between the dots beside it and inside its clip; a click goes to it and gives it the keys: the arrows move it by a Frame, Delete or a double
 * click takes it out. Where it is in the picture is the Stage's (stage-edit.ts). Its looks are part-lanes.css.
 */
export function wirePartPoints(o: { fps: number; box: HTMLElement; lanes: PartLanes; edges: EdgeDrag; hand: PartEdits; select: Select; pause(): void }) {
  const { fps, hand, edges, lanes } = o
  /** How far the point at t can go in this clip, in Project time, and what it then is in the Part's own. */
  const reach = (part: FilmPart, t: number) => {
    const [values, clock] = [hand.values(part), hand.clock(part.scene)]
    if (!values || !clock) return
    const times = pointTimes(values)
    const n = times.findIndex((x) => Math.abs(x - t) < 1e-6)
    if (n < 0) return
    const film = (t: number) => clock.of(values.from! + t)
    return {
      values,
      time: film(t),
      least: Math.max(part.start, n ? film(times[n - 1]) + 1 / fps : -Infinity),
      most: Math.min(part.end, n < times.length - 1 ? film(times[n + 1]) - 1 / fps : Infinity),
      at: (time: number) => clock.at(time) - values.from!,
    }
  }
  const remove = (part: FilmPart, t: number) => {
    const values = hand.values(part)
    if (values && hand.mayEdit()) hand.save('Remove point', hand.change(part, pointRemoved(values, t)))
  }
  let clicked: { name: string; t: number; when: number } | undefined

  let held = '' // the key press going on: its writes are one step
  o.box.addEventListener('keydown', (e) => {
    const [part, n] = [lanes.partAt(e.target), lanes.pointAt(e.target as Element)]
    if (!part || n === undefined || e.ctrlKey || e.metaKey || e.altKey) return
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    const gone = e.key === 'Delete' || e.key === 'Backspace'
    if (!by && !gone) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) held = crypto.randomUUID()
    const hold = held
    if (gone) return void (e.repeat || inTurn(() => remove(part, part.points![n].t)))
    inTurn(() => {
      // As it is by now: a held key presses again before the clips are drawn anew.
      const now = lanes.partAt(document.activeElement) ?? part
      const point = now.points?.[n]
      const can = point && reach(now, point.t)
      if (!can || !hand.mayEdit()) return
      const time = (frameAt(can.time + 0.5 / fps, fps) + by!) / fps
      if (time < can.least - 1e-6 || time > can.most + 1e-6) return
      hand.save('Move point', hand.change(now, pointMoved(can.values, point.t, can.at(time))), hold)
    })
  })

  return {
    /** Begins a drag, or a click, from a press on point n of a clip. False: it cannot be edited now. */
    start(e: PointerEvent, part: FilmPart, n: number) {
      const { t } = part.points![n]
      const can = reach(part, t)
      if (!can || !hand.mayEdit()) return false
      const changes = (time: number) => hand.change(part, pointMoved(can.values, t, can.at(time)))
      const own = `part ${partName(part)}`
      let far = false
      edges.start(e, {
        time: can.time,
        least: Math.min(can.least, can.time),
        most: Math.max(can.most, can.time),
        not: (p) => p.of === own && (Math.abs(p.time - part.start) > 1e-6 && Math.abs(p.time - part.end) > 1e-6),
        move(time) {
          if (!far) o.pause()
          far = true
          hand.show(changes(time))
          return readoutOf(time, can.time)
        },
        drop: (time) => (hand.save('Move point', changes(time)), true),
        click() {
          const at = hand.at(part)
          if (at < 0) return
          const name = partName(part)
          const twice = clicked?.name === name && clicked.t === t && e.timeStamp - clicked.when < TWICE
          clicked = twice ? undefined : { name, t, when: e.timeStamp }
          if (twice) return inTurn(() => remove(part, t))
          o.select.click('part', at, NO_KEYS)
          hand.goToPoint(part, t)
          lanes.focusPoint(part, n)
        },
        end: (dropped) => void (far && !dropped && (hand.show(null), hand.hush())),
      })
      return true
    },
  }
}
