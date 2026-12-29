import type { EditChanges } from '../viewer/edits'
import type { FilmPart } from '../viewer/parts'
import type { EdgeDrag } from './edge-drag'
import { partName, type PartEdits } from './part-edits'
import type { PartEnd, PartMove } from './part-times'
import { NEAR, NO_KEYS, onEscape } from './press'
import type { Select } from './select-ui'
import type { Snapping } from './snapping'
import { readoutOf } from './trim'


/** The sounds picked with the Parts, which a drag of those takes along. */
export type SoundsAlong = {
  /** What a time of theirs belongs to, for snapping. */
  own: readonly string[]
  /** Where their ends are, `by` seconds on. */
  edges(by: number): number[]
  /** How far they go to the left, under 0: none before the film starts. */
  least: number
  show(by: number): void
  end(): void
  /** Moves them and the Parts by `changes`, as one step. */
  save(by: number, parts: number, changes: EditChanges): void
}

/**
 * A drag of a Part along its Lane, or by either end (#102). The Stage and the clips follow, on the Frame that is on screen;
 * letting go saves it as one step, Escape or the OS taking the pointer back leaves all as it was. A Part that is picked takes
 * the other picked Parts and the picked sounds along. A click picks it and goes to its start. timeline-ui.ts says which press begins one.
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
  /** undefined: no sound that can move is picked. */
  sounds(): SoundsAlong | undefined
  goTo(part: FilmPart): void
  pause(): void
  /** Clips keep their rows, and nothing lays the Timeline out anew, until it is over. */
  held(on: boolean): void
}) {
  const { track, snapping, select, hand } = o
  let drag: { id: number; x: number; last: number; part: FilmPart; end?: PartEnd; far: boolean; move?: PartMove; own: Set<string>; by: number; along?: SoundsAlong; free(): void } | undefined
  const xOf = (e: PointerEvent) => e.clientX - track.getBoundingClientRect().left // in the track, so scrolling moves it too
  const finish = () => {
    const was = drag
    was?.free()
    was?.along?.end()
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
      drag.along = drag.end ? undefined : o.sounds()
      track.dataset.partDrag = drag.end ? 'end' : 'whole'
    }
    const { move, own, part, end, along } = drag
    if (!move) return
    o.edges.pull(e, drag.last)
    drag.last = e.clientX
    const raw = (xOf(e) - drag.x) / o.scale()
    const caught = snapping.catchAt([...move.edges(raw), ...(along?.edges(raw) ?? [])], e, { not: (p) => own.has(p.of) || !!along?.own.includes(p.of), fits: (by) => move.fits(raw + by) && raw + by >= (along?.least ?? -Infinity) - 1e-9 })
    const by = caught ? raw + caught.by : Math.max(move.near(raw), along?.least ?? -Infinity)
    if (by !== drag.by) (hand.show(move.changes((drag.by = by))), along?.show(by))
    // After the clips are drawn, as the readout stands over this one.
    const [at, was] = [move.edges(by)[0] ?? part.start + by, move.edges(0)[0] ?? part.start]
    o.edges.show(at * o.scale(), end ? readoutOf(end === 'from' ? part.end - at : at - part.start, part.end - part.start) : readoutOf(at, was), o.clip(part))
  })
  track.addEventListener('pointerup', (e) => {
    if (e.pointerId !== drag?.id) return
    const { far, move, part, by, end, own, along } = finish()!
    const at = hand.at(part)
    if (!far) return void (at >= 0 && select.click('part', at, NO_KEYS), o.goTo(part))
    if (!move) return
    const changes = move.changes(by)
    if (at < 0) return hand.show(null), hand.say('Your Agent took this Part out meanwhile, so it was not moved')
    if (!Object.keys(changes).length) return hand.show(null), hand.hush()
    if (along) along.save(by, own.size, changes)
    else hand.save(end ? 'Trim Part' : own.size > 1 ? `Move ${own.size} Parts` : 'Move Part', changes)
  })
  track.addEventListener('lostpointercapture', (e) => e.pointerId === drag?.id && cancel()) // after a pointerup there is none left

  return {
    /** Begins one from a press on a Part that can be edited; the track has the pointer captured. */
    start: (e: PointerEvent, part: FilmPart, end?: PartEnd) => void (drag ??= { id: e.pointerId, x: xOf(e), last: e.clientX, part, end, far: false, own: new Set([`part ${partName(part)}`]), by: 0, free: onEscape(cancel) }),
  }
}
