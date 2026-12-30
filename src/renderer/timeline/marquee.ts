import type { StartDrag } from './drag'
import { NEAR } from './press'
import type { Select } from './select-ui'
import { NONE, type Thing } from './selection'

/**
 * A drag around things on the Timeline (#94): what the box touches is picked, with Shift or Mod on top of what was.
 * Cancelled, it leaves what was picked before. timeline-ui.ts says which press begins one.
 */
export function wireMarquee(o: { track: HTMLElement; scroll: HTMLElement; box: HTMLElement; select: Select; drag: StartDrag; things(): (Thing & { el: Element })[] }) {
  const { track, scroll, box, select } = o
  return {
    /** Begins one from a press on the track. adds: on top of what is picked. click: it never moved. */
    start(e: PointerEvent, adds: boolean, click: () => void) {
      const t = track.getBoundingClientRect()
      const before = select.now()
      const kept = adds ? before : NONE
      const from = { x: Math.min(Math.max(e.clientX - t.left, 0), t.width), y: e.clientY - t.top } // from the track's corner, so it stays there while the view scrolls
      let far = false
      o.drag(track, e, {
        far: (dx, dy) => Math.hypot(dx, dy) >= NEAR,
        move(e, last) {
          far = true
          // Past an edge, moving further out scrolls by as much, as the playhead's drag does.
          const r = scroll.getBoundingClientRect()
          const past = (now: number, was: number, from: number, to: number) => (now > to ? Math.max(0, Math.min(now - was, now - to)) : now < from ? Math.min(0, Math.max(now - was, now - from)) : 0)
          scroll.scrollLeft += past(e.clientX, last.clientX, r.left, r.right)
          scroll.scrollTop += past(e.clientY, last.clientY, r.top, r.bottom)
          const t = track.getBoundingClientRect()
          const [x, y] = [Math.min(Math.max(e.clientX - t.left, 0), t.width), Math.min(Math.max(e.clientY - t.top, 0), t.height)]
          const [left, right, top, bottom] = [Math.min(x, from.x), Math.max(x, from.x), Math.min(y, from.y), Math.max(y, from.y)]
          box.hidden = false
          Object.assign(box.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` })
          select.around(
            o.things().filter(({ el }) => {
              const b = el.getBoundingClientRect()
              return b.left - t.left < right && b.right - t.left > left && b.top - t.top < bottom && b.bottom - t.top > top
            }),
            kept,
          )
        },
        click,
        end(dropped) {
          box.hidden = true
          if (far && !dropped) select.set(before)
        },
      })
    },
  }
}
