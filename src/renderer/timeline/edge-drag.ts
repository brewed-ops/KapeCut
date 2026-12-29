import { $ } from '../dom'
import { frameAt } from '../viewer/project-time'
import { rubberband } from '../viewer/timeline'
import type { SnapPoint } from './snap'
import type { Snapping } from './snapping'

const NEAR = 4 // px: a press that moves less is a click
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
  /** Let go at another time than it began at. False: it did not go well, so all goes back. */
  drop(time: number): boolean
  /** It never moved. */
  click(e: PointerEvent): void
  /** Over, however it ended. dropped: and it went well. */
  end(dropped: boolean): void
}

/**
 * The drag of an edge on the Timeline (#96): a trim, and whatever else moves one time along it. Call start() from a press on
 * the track, which then has the pointer; one at a time. It lands on Frames, catches on what is near, scrolls the view when
 * pulled past its side, gives softly past where it can go, and shows a readout at the edge. Escape, or the OS taking the
 * pointer back, puts all back. held: a layout waits while it goes on.
 */
export function wireEdgeDrag(o: { fps: number; track: HTMLElement; scroll: HTMLElement; snapping: Snapping; scale(): number; held(on: boolean): void }) {
  const { fps, track, scroll, snapping, scale } = o
  const readout = $('edge-at')
  let drag: { id: number; edge: Edged; x: number; grab: number; last: number; time: number; far: boolean } | undefined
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
  /** Scrolls the view when a drag is past its side, by as much as the pointer went further since x `last`. */
  const pull = (e: PointerEvent, last: number) => {
    const [view, moved] = [scroll.getBoundingClientRect(), e.clientX - last]
    if (e.clientX > view.right) scroll.scrollLeft += Math.max(0, Math.min(moved, e.clientX - view.right))
    else if (e.clientX < view.left) scroll.scrollLeft += Math.min(0, Math.max(moved, e.clientX - view.left))
  }
  const end = (dropped: boolean) => {
    const was = drag
    if (!was) return
    drag = undefined
    snapping.end()
    readout.hidden = true
    was.edge.end(dropped)
    o.held(false)
  }
  track.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag?.id || !scale()) return
    if (!(drag.far ||= Math.abs(e.clientX - drag.x) >= NEAR)) return
    pull(e, drag.last)
    drag.last = e.clientX
    const { least, most, also, not, move } = drag.edge
    const offs = also === undefined ? [0] : [0, also]
    const at = (xOf(e) - drag.grab) / scale()
    const caught = snapping.catchAt(offs.map((off) => at + off), e, { not, fits: (by) => at + by > least - 1e-6 && at + by < most + 1e-6 })
    const time = Math.min(Math.max(frameAt((caught ? at + caught.by : at) + 0.5 / fps, fps) / fps, least), most)
    const past = caught ? 0 : at < least ? at - least : at > most ? at - most : 0
    const over = past && Math.sign(past) * rubberband(Math.abs(past) * scale(), SOFT)
    drag.time = time
    const text = move(time, over)
    show((drag.edge.says ?? time) * scale() + over, text)
  })
  track.addEventListener('pointerup', (e) => {
    if (e.pointerId !== drag?.id) return
    const { edge, far, time } = drag
    if (far) return end(Math.abs(time - edge.time) > 1e-6 && edge.drop(time))
    end(false)
    edge.click(e)
  })
  track.addEventListener('lostpointercapture', (e) => e.pointerId === drag?.id && end(false))
  // First, so Escape does nothing else; the pointer is still down, and what it does from here is nothing.
  window.addEventListener('keydown', (e) => e.key === 'Escape' && drag && (e.preventDefault(), e.stopImmediatePropagation(), end(false)), true)

  return {
    start(e: PointerEvent, edge: Edged) {
      if (drag) return
      drag = { id: e.pointerId, edge, x: e.clientX, grab: xOf(e) - edge.time * scale(), last: e.clientX, time: edge.time, far: false }
      o.held(true)
    },
    show,
    pull,
    /** Takes the readout away, unless a drag has it. */
    hide: () => void (drag || (readout.hidden = true)),
  }
}
export type EdgeDrag = ReturnType<typeof wireEdgeDrag>
