import { inTurn, whoSince } from '../menus/turn'
import { NEAR } from './press'

/** What one kind of drag does. */
export type Drag = {
  /** Whether it went far enough from the press to be a drag, and no click. Left out: NEAR px to a side. */
  far?(dx: number, dy: number): boolean
  /** On every move from there on. last: the move before it, at first the press. */
  move(e: PointerEvent, last: PointerEvent): void
  /** Let go: saves it, once the undos on their way are done. who: who changed the film meanwhile, if it did change. False: nothing was saved. Left out: there is nothing to save. */
  drop?(who: string): boolean
  /** Let go before it was a drag. */
  click?(e: PointerEvent): void
  /** Over, however it ended, once. dropped: what the drag did stays; else all goes back to how it was. */
  end(dropped: boolean): void
}

type Going = { id?: number; el: Element; move(e: PointerEvent): void; up(e: PointerEvent): void; cancel(): void }
const going: Going[] = [] // in the order they began. One without an id was let go and waits for an undo
const of = (e: PointerEvent) => going.find((d) => d.id === e.pointerId)

/**
 * The life of a drag, for all of them on the Timeline and the Stage. Call it from a press; el then has the pointer. Escape, or the OS taking
 * the pointer back, cancels it. While it goes on another finger does nothing. One that was let go and waits for an undo lands
 * on its own, whatever is dragged by then. Begun with a pointer that has a drag already, it takes over from that one.
 */
export function startDrag(el: Element, press: PointerEvent, { far = (dx) => Math.abs(dx) >= NEAR, move, drop, click, end }: Drag) {
  const who = whoSince()
  const before = of(press)
  let last = press
  let moved = false
  const over = (dropped: boolean) => {
    if (!going.includes(me)) return
    going.splice(going.indexOf(me), 1)
    end(dropped)
  }
  const me: Going = {
    id: press.pointerId,
    el,
    move(e) {
      if (!(moved ||= far(e.clientX - press.clientX, e.clientY - press.clientY))) return
      move(e, last)
      last = e
    },
    up(e) {
      me.id = undefined
      if (!moved) return over(false), click?.(e)
      if (!drop) return over(true)
      inTurn(() => {
        if (!going.includes(me)) return // Escape, while an undo was on its way
        let dropped = false
        try {
          dropped = drop(who())
        } finally {
          over(dropped)
        }
      })
    },
    cancel: () => over(false),
  }
  el.setPointerCapture(press.pointerId)
  going.push(me)
  before?.cancel()
}
export type StartDrag = typeof startDrag

// All on the window and first, so that what a drag has is nobody else's.
window.addEventListener('pointermove', (e) => of(e)?.move(e), true)
window.addEventListener('pointerup', (e) => of(e)?.up(e), true)
window.addEventListener('pointercancel', (e) => of(e)?.cancel(), true)
// Also when el left the page. One that lost it to the drag that took over is over already.
window.addEventListener('lostpointercapture', (e) => of(e)?.el.hasPointerCapture(e.pointerId) === false && of(e)!.cancel(), true)
window.addEventListener('pointerdown', (e) => {
  if (of(e)) of(e)!.cancel() // its end never came
  else if (going.some((d) => d.id !== undefined)) e.stopImmediatePropagation()
}, true)
// The pointer is still down, and what it does from here is nothing. Of two, the one that began last has the key.
window.addEventListener('keydown', (e) => e.key === 'Escape' && going.length && (e.preventDefault(), e.stopImmediatePropagation(), going.at(-1)!.cancel()), true)
