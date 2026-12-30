import { kapecut } from '../bridge'
import { $, errorText } from '../dom'
import { sayInHeader } from '../export/header-line'
import { menusChanged, provide } from '../menus/commands'
import { snap, type Catch, type SnapPoint } from './snap'

type Options = {
  /** Left out of it: the points of what is being dragged. */
  not?(point: SnapPoint): boolean
  /** Whether what is dragged could go `by` seconds from where the pointer has it. */
  fits?(by: number): boolean
}
export type Snapping = ReturnType<typeof wireSnapping>

/**
 * Snapping (#95): the one way in for every drag on the Timeline. On each move, give catchAt the Project times the
 * dragged edges are at under the pointer (not yet on a Frame); what it returns says where they go instead, and a line shows
 * what they caught on. Call end() when the drag is over, however it ended. Alt held on that move, or snapping turned off:
 * nothing is caught. A point may lie between two Frames (a beat, a sound's end): a drag that must stay on Frames rounds it.
 * points: all there is to catch on now. scale: px a second takes. Styles: snapping.css.
 */
export function wireSnapping(o: { points(): SnapPoint[]; scale(): number }) {
  const [button, line, label] = [$('snap'), $('snap-at'), $('snap-label')]
  let on = true
  const show = () => (button.setAttribute('aria-pressed', String(on)), menusChanged())
  void kapecut.settings.get().then((s) => ((on = !s.snappingOff), show()), () => {}) // unreadable: it stays on
  const toggle = async () => {
    const was = on
    on = !was
    show()
    try {
      await kapecut.settings.setSwitch('snappingOff', !on)
    } catch (e) {
      on = was
      show()
      sayInHeader(`Could not save Snapping: ${errorText(e)}`)
    }
  }
  button.addEventListener('click', toggle)
  provide({ snapping: { run: toggle, checked: () => on } })

  const end = () => void (line.hidden = true)
  /** What the edges would catch on, with no line: for an edge that is not the one moving. */
  const find = (edges: readonly number[], e: { altKey: boolean }, { not, fits }: Options = {}): Catch | undefined =>
    on && !e.altKey ? snap(edges, o.points().filter((p) => !not?.(p)), o.scale(), fits) : undefined
  return {
    /** Whether a drag with this press catches at all: the Stage's own lines go by it too (stage/stage-edit.ts). */
    catches: (e: { altKey: boolean }) => on && !e.altKey,
    find,
    end,
    catchAt(edges: readonly number[], e: { altKey: boolean }, options?: Options) {
      const caught = find(edges, e, options)
      if (!caught) return end()
      line.hidden = false
      label.textContent = caught.point.label
      const x = caught.point.time * o.scale()
      line.style.left = `${x}px`
      line.classList.toggle('back', x + label.offsetWidth > line.parentElement!.clientWidth) // no room for its name before the end
      return caught
    },
  }
}
