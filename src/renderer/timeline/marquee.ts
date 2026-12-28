import type { Select } from './select-ui'
import { NONE, type Selection, type Thing } from './selection'

const NEAR = 4 // px: a press that moves less is a click

/**
 * A drag around things on the Timeline (#94): what the box touches is picked, with Shift or Mod on top of what was.
 * Escape, or the OS taking the pointer back, leaves what was picked before. timeline-ui.ts says which press begins one.
 */
export function wireMarquee(o: { track: HTMLElement; scroll: HTMLElement; box: HTMLElement; select: Select; things(): (Thing & { el: Element })[] }) {
  const { track, scroll, box, select } = o
  // x, y: where it began, from the track's corner, so it stays there while the view scrolls.
  let drag: { id: number; x: number; y: number; px: number; py: number; far: boolean; before: Selection; kept: Selection; click(): void } | undefined
  const end = () => {
    drag = undefined
    box.hidden = true
  }
  track.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag?.id) return
    if (!(drag.far ||= Math.hypot(e.clientX - drag.px, e.clientY - drag.py) >= NEAR)) return
    // Past an edge, moving further out scrolls by as much, as the playhead's drag does.
    const r = scroll.getBoundingClientRect()
    const past = (now: number, was: number, from: number, to: number) => (now > to ? Math.max(0, Math.min(now - was, now - to)) : now < from ? Math.min(0, Math.max(now - was, now - from)) : 0)
    scroll.scrollLeft += past(e.clientX, drag.px, r.left, r.right)
    scroll.scrollTop += past(e.clientY, drag.py, r.top, r.bottom)
    ;[drag.px, drag.py] = [e.clientX, e.clientY]
    const t = track.getBoundingClientRect()
    const [x, y] = [Math.min(Math.max(e.clientX - t.left, 0), t.width), Math.min(Math.max(e.clientY - t.top, 0), t.height)]
    const [left, right, top, bottom] = [Math.min(x, drag.x), Math.max(x, drag.x), Math.min(y, drag.y), Math.max(y, drag.y)]
    box.hidden = false
    Object.assign(box.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` })
    select.around(
      o.things().filter(({ el }) => {
        const b = el.getBoundingClientRect()
        return b.left - t.left < right && b.right - t.left > left && b.top - t.top < bottom && b.bottom - t.top > top
      }),
      drag.kept,
    )
  })
  track.addEventListener('pointerup', (e) => {
    if (e.pointerId !== drag?.id) return
    const { far, click } = drag
    end()
    if (!far) click()
  })
  const cancel = () => {
    if (!drag) return
    if (drag.far) select.set(drag.before)
    end()
  }
  track.addEventListener('lostpointercapture', cancel) // after a pointerup there is none left
  // First, so Escape does nothing else; the pointer is still down, and what it does from here is nothing.
  window.addEventListener('keydown', (e) => e.key === 'Escape' && drag && (e.preventDefault(), e.stopImmediatePropagation(), cancel()), true)

  return {
    /** Begins one from a press on the track, which has the pointer captured. adds: on top of what is picked. click: it never moved. */
    start(e: PointerEvent, adds: boolean, click: () => void) {
      const t = track.getBoundingClientRect()
      const before = select.now()
      const kept = adds ? before : NONE
      drag = { id: e.pointerId, x: Math.min(Math.max(e.clientX - t.left, 0), t.width), y: e.clientY - t.top, px: e.clientX, py: e.clientY, far: false, before, kept, click }
    },
  }
}
