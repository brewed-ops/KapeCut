import type { FilmPart } from '../viewer/parts'
import type { EdgeDrag } from './edge-drag'
import { partName, type PartEdits } from './part-edits'
import type { PartEnd, PartMove } from './part-times'
import type { Select } from './select-ui'
import type { Snapping } from './snapping'
import { readoutOf } from './trim'

const NEAR = 4 // px: a press that moves less is a click
const NO_KEYS = { shiftKey: false, ctrlKey: false, metaKey: false }

/**
 * A drag of a Part along its Lane, or by either end (#102). The Stage and the clips follow, on the Frame that is on screen;
 * letting go saves it as one step, Escape or the OS taking the pointer back leaves all as it was. A Part that is picked takes
 * the other picked Parts along. A click picks it and goes to its start. timeline-ui.ts says which press begins one.
 */
export function wirePartDrag(o: {
  track: HTMLElement
  /** px a second takes. */
  scale(): number
  snapping: Snapping
  /** Its readout, and the scrolling of the view. */
  edges: EdgeDrag
  /** The clip of a Part as it is drawn now. */
  clip(part: FilmPart): Element | undefined
  select: Select
  hand: PartEdits
  goTo(part: FilmPart): void
  pause(): void
  /** Clips keep their rows, and nothing lays the Timeline out anew, until it is over. */
  held(on: boolean): void
}) {
  const { track, snapping, select, hand } = o
  let drag: { id: number; x: number; last: number; part: FilmPart; end?: PartEnd; far: boolean; move?: PartMove; own: Set<string>; by: number } | undefined
  const xOf = (e: PointerEvent) => e.clientX - track.getBoundingClientRect().left // in the track, so scrolling moves it too
  const finish = () => {
    const was = drag
    drag = undefined
    snapping.end()
    delete track.dataset.partDrag
    o.edges.hide()
    if (was?.move) o.held(false)
    return was
  }
  const cancel = () => {
    if (finish()?.move) hand.show(null)
    hand.hush()
  }

  track.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag?.id || !o.scale()) return
    if (!drag.far) {
      if (Math.abs(xOf(e) - drag.x) < NEAR) return
      drag.far = true
      const at = hand.at(drag.part)
      if (at < 0) return // it went meanwhile
      if (!select.has('part', at)) select.click('part', at, NO_KEYS)
      const places = drag.end ? [at] : select.now().part
      drag.move = hand.grab(drag.part, places, drag.end)
      if (!drag.move) return
      drag.own = new Set(places.map((i) => `part ${hand.list()[i]}`))
      o.pause()
      o.held(true)
      track.dataset.partDrag = drag.end ? 'end' : 'whole'
    }
    const { move, own, part, end } = drag
    if (!move) return
    o.edges.pull(e, drag.last)
    drag.last = e.clientX
    const raw = (xOf(e) - drag.x) / o.scale()
    const caught = snapping.catchAt(move.edges(raw), e, { not: (p) => own.has(p.of), fits: (by) => move.fits(raw + by) })
    const by = caught ? raw + caught.by : move.near(raw)
    if (by !== drag.by) hand.show(move.changes((drag.by = by)))
    // After the clips are drawn, as the readout stands over this one.
    const [at, was] = [move.edges(by)[0] ?? part.start + by, move.edges(0)[0] ?? part.start]
    o.edges.show(at * o.scale(), end ? readoutOf(end === 'from' ? part.end - at : at - part.start, part.end - part.start) : readoutOf(at, was), o.clip(part))
  })
  track.addEventListener('pointerup', (e) => {
    if (e.pointerId !== drag?.id) return
    const { far, move, part, by, end, own } = finish()!
    const at = hand.at(part)
    if (!far) return void (at >= 0 && select.click('part', at, NO_KEYS), o.goTo(part))
    if (!move) return
    const changes = move.changes(by)
    if (at < 0) return hand.show(null), hand.say('Your Agent took this Part out meanwhile, so it was not moved')
    if (!Object.keys(changes).length) return hand.show(null), hand.hush()
    hand.save(end ? 'Trim Part' : own.size > 1 ? `Move ${own.size} Parts` : 'Move Part', changes)
  })
  track.addEventListener('lostpointercapture', () => drag && cancel()) // after a pointerup there is none left
  // First, so Escape does nothing else; the pointer is still down, and what it does from here is nothing.
  window.addEventListener('keydown', (e) => e.key === 'Escape' && drag && (e.preventDefault(), e.stopImmediatePropagation(), cancel()), true)

  return {
    /** Begins one from a press on a Part that can be edited; the track has the pointer captured. */
    start: (e: PointerEvent, part: FilmPart, end?: PartEnd) => void (drag = { id: e.pointerId, x: xOf(e), last: e.clientX, part, end, far: false, own: new Set([`part ${partName(part)}`]), by: 0 }),
  }
}
