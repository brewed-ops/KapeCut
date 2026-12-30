import type { EditChanges } from '../viewer/edits'
import type { FilmPart } from '../viewer/parts'
import type { StartDrag } from './drag'
import type { EdgeDrag } from './edge-drag'
import type { PartEdits } from './part-edits'
import type { PartEnd, PartMove } from './part-times'
import { NO_KEYS } from './press'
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
 * letting go saves it as one step. A Part that is picked takes the other picked Parts and the picked sounds along. A click picks
 * it and goes to its start. timeline-ui.ts says which press begins one.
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
  /** Clips keep their rows until it is over. */
  keepRows(on: boolean): void
  drag: StartDrag
}) {
  const { track, snapping, select, hand } = o
  const xOf = (e: PointerEvent) => e.clientX - track.getBoundingClientRect().left // in the track, so scrolling moves it too

  return {
    /** Begins one from a press on a Part that can be edited. */
    start(e: PointerEvent, part: FilmPart, end?: PartEnd) {
      const x = xOf(e)
      let far = false
      let move: PartMove | undefined // none: it cannot be moved now
      let along: SoundsAlong | undefined
      let own = new Set<string>()
      let by = 0
      /** It is a drag: takes what is picked. */
      const grab = () => {
        far = true
        const at = hand.at(part)
        if (at < 0) return // it went meanwhile
        if (!select.has('part', at)) select.click('part', at, NO_KEYS)
        const places = end ? [at] : select.now().part
        move = hand.grab(part, places, end)
        if (!move) return
        own = new Set(places.map((i) => `part ${hand.list()[i]}`))
        o.pause()
        o.keepRows(true)
        along = end ? undefined : o.sounds()
        track.dataset.partDrag = end ? 'end' : 'whole'
      }
      o.drag(track, e, {
        move(e, last) {
          if (!o.scale()) return
          if (!far) grab()
          if (!move) return
          o.edges.pull(e, last)
          const raw = (xOf(e) - x) / o.scale()
          const least = along?.least ?? -Infinity
          const caught = snapping.catchAt([...move.edges(raw), ...(along?.edges(raw) ?? [])], e, { not: (p) => own.has(p.of) || !!along?.own.includes(p.of), fits: (more) => move!.fits(raw + more) && raw + more >= least - 1e-9 })
          const now = caught ? raw + caught.by : Math.max(move.near(raw), least)
          if (now !== by) (hand.show(move.changes((by = now))), along?.show(by))
          // After the clips are drawn, as the readout stands over this one.
          const [at, was] = [move.edges(by)[0] ?? part.start + by, move.edges(0)[0] ?? part.start]
          o.edges.show(at * o.scale(), end ? readoutOf(end === 'from' ? part.end - at : at - part.start, part.end - part.start) : readoutOf(at, was), o.clip(part))
        },
        drop(who) {
          if (!move) return false
          if (hand.at(part) < 0) return hand.say(`${who} took this Part out meanwhile, so it was not moved`), false
          const changes = move.changes(by)
          if (!Object.keys(changes).length) return false
          if (along) along.save(by, own.size, changes)
          else hand.save(end ? 'Trim Part' : own.size > 1 ? `Move ${own.size} Parts` : 'Move Part', changes)
          return true
        },
        click() {
          const at = hand.at(part)
          if (at >= 0) select.click('part', at, NO_KEYS)
          o.goTo(part)
        },
        end(dropped) {
          if (!move) return
          along?.end()
          delete track.dataset.partDrag
          o.keepRows(false)
          if (!dropped) (hand.show(null), hand.hush())
        },
      })
    },
  }
}
