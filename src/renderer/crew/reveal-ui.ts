import { $ } from '../dom'
import { scrollFor, type Span } from './reveal'

const TAG = 10 // px a tag hangs below its row: one so near the lower edge is not in view yet, unless there is no more to scroll
const AFTER = 1000 // ms a scroll may still come from the user's last touch: a wheel runs on

let wired = false
let [touched, own] = [-Infinity, false]
const wire = () => {
  if (wired) return
  wired = true
  const scroll = $('tl-scroll')
  for (const e of ['pointerdown', 'pointermove', 'wheel', 'keydown'])
    $('tl-body').addEventListener(e, (at) => (e !== 'pointermove' || (at as PointerEvent).buttons) && (touched = performance.now()), { capture: true, passive: true })
  // Back at the top there is no place of theirs to lose
  scroll.addEventListener('scroll', () => performance.now() - touched < AFTER && (own = scroll.scrollTop > 0), { passive: true })
}

/** The Timeline's rows as the Crew may use them. may: whether it may scroll now; never where the user has scrolled to a place of their own. */
export function wireReveal(may: () => boolean, still: () => boolean) {
  wire()
  const scroll = $('tl-scroll')
  return {
    /** What shows of it, from the top of its track. track: where that is in the window. */
    view(track: number): Span {
      const t = scroll.getBoundingClientRect().top - track
      const end = scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 1
      return { t, b: t + scroll.clientHeight - (end ? 0 : TAG) }
    },
    may: () => !own && performance.now() - touched > AFTER && may(),
    show(rows: readonly Span[], view: Span) {
      const by = scrollFor(rows, view)
      if (by) scroll.scrollBy({ top: by, behavior: still() ? 'auto' : 'smooth' })
    },
  }
}
