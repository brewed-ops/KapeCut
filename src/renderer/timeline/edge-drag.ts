import { $ } from '../dom'
import { frameAt } from '../viewer/project-time'
import { rubberband } from '../viewer/timeline'
import type { StartDrag } from './drag'
import type { SnapPoint } from './snap'
import type { Snapping } from './snapping'

const SOFT = 24 // px: past where it can go, the edge gives at most this much

/** What a drag does to the edge it holds. Times are Project time. */
export type Edged = {
  /** Where the edge is as the drag begins, on a Frame. */
  time: number
  /** As far as it goes. */
  least: number
  most: number
  /** Seconds from it to another edge that goes along, and catches too. */
  also?: number
  /** Where the readout stays, for a drag that moves no edge. */
  says?: number
  /** What it does not catch on: what moves with it. */
  not?(point: SnapPoint): boolean
  /** It is at `time` now, on a Frame, shown `over` px further where it can go no more: draw it, and say what the readout reads. */
  move(time: number, over: number): string
  /** Let go at another time than it began at. This and the rest: as in drag.ts. */
  drop(time: number, who: string): boolean
  click(e: PointerEvent): void
  end(dropped: boolean): void
}

/**
 * The drag of an edge on the Timeline (#96): a trim, and whatever else moves one time along it. Call start() from a press on
 * the track. It lands on Frames, catches on what is near, scrolls the view when pulled past its side, gives softly past where it
 * can go, and shows a readout at the edge.
 */
export function wireEdgeDrag(o: { fps: number; track: HTMLElement; scroll: HTMLElement; snapping: Snapping; scale(): number; drag: StartDrag }) {
  const { fps, track, scroll, snapping, scale, drag } = o
  const readout = $('edge-at')
  const xOf = (e: PointerEvent) => e.clientX - track.getBoundingClientRect().left

  /** by: a block the drag is of, which the readout stands over. Left out: it is under the Scenes. */
  const show = (x: number, text: string, by?: Element) => {
    readout.hidden = false
    readout.textContent = text
    // Beside the edge and inside the view, also when the edge is out of it.
    const [left, width] = [scroll.scrollLeft, scroll.clientWidth]
    readout.style.left = `${Math.max(left, Math.min(x - readout.offsetWidth / 2, left + width - readout.offsetWidth - 28))}px`
    readout.style.top = `${by ? by.getBoundingClientRect().top - track.getBoundingClientRect().top - readout.offsetHeight - 2 : $('strips').offsetTop + $('strips').offsetHeight + 3}px`
  }
  /** Scrolls the view when a drag is past its side, by as much as the pointer went further since `last`. */
  const pull = (e: PointerEvent, last: PointerEvent) => {
    const [view, moved] = [scroll.getBoundingClientRect(), e.clientX - last.clientX]
    if (e.clientX > view.right) scroll.scrollLeft += Math.max(0, Math.min(moved, e.clientX - view.right))
    else if (e.clientX < view.left) scroll.scrollLeft += Math.min(0, Math.max(moved, e.clientX - view.left))
  }

  return {
    start(e: PointerEvent, edge: Edged) {
      const { least, most, also } = edge
      const grab = xOf(e) - edge.time * scale()
      const offs = also === undefined ? [0] : [0, also]
      let time = edge.time
      drag(track, e, {
        move(e, last) {
          if (!scale()) return
          pull(e, last)
          const at = (xOf(e) - grab) / scale()
          const caught = snapping.catchAt(offs.map((off) => at + off), e, { not: edge.not, fits: (by) => at + by > least - 1e-6 && at + by < most + 1e-6 })
          time = Math.min(Math.max(frameAt((caught ? at + caught.by : at) + 0.5 / fps, fps) / fps, least), most)
          const past = caught ? 0 : at < least ? at - least : at > most ? at - most : 0
          const over = past && Math.sign(past) * rubberband(Math.abs(past) * scale(), SOFT)
          const text = edge.move(time, over)
          show((edge.says ?? time) * scale() + over, text)
        },
        drop: (who) => Math.abs(time - edge.time) > 1e-6 && edge.drop(time, who),
        click: edge.click,
        end: edge.end,
      })
    },
    show,
    pull,
    hide: () => void (readout.hidden = true),
  }
}
export type EdgeDrag = ReturnType<typeof wireEdgeDrag>
