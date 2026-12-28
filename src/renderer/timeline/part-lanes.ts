import { $ } from '../dom'
import { menusChanged, provide } from '../menus/commands'
import { PART_LANES, type FilmPart } from '../viewer/parts'
import { frameAt, frameCount } from '../viewer/project-time'

/**
 * The Part Lanes (#72, ADR 0009): a row per kind of Part in #part-lanes, between the Scene strips and the Audio lanes,
 * with a clip per Part. Shown once a Scene has Parts, until the user hides them. A row with data-lane="<name>" gets its
 * label at the Timeline's left from timeline-ui.ts. Their styles are part-lanes.css.
 * goTo: shows a clip's first Frame. changed: the rows came or went, so the Timeline lays out anew.
 */
export function wirePartLanes(fps: number, { goTo, changed }: { goTo(part: FilmPart): void; changed(): void }) {
  const [box, button] = [$('part-lanes'), $('part-lanes-toggle')]
  let parts: FilmPart[] = []
  let open = true // the user's choice; with no Parts there is nothing to show either way
  let stale = false // the clips are drawn from an older list, or shown when they should not be
  let clips: { part: FilmPart; el: HTMLElement; on: boolean }[] = []

  const draw = () => {
    stale = false
    clips = (open ? parts : []).map((part) => {
      const el = Object.assign(document.createElement('button'), { title: `${part.label}, ${part.start.toFixed(2)}s to ${part.end.toFixed(2)}s` })
      el.append(Object.assign(document.createElement('span'), { textContent: part.label })) // a Scene's own words: text, never markup
      el.addEventListener('click', (e) => e.detail === 0 && goTo(part)) // Enter; a press is the track's (partAt)
      // A press never takes the focus, so Space still plays; what had it lets go, as for a press anywhere on the track.
      el.addEventListener('mousedown', (e) => (e.preventDefault(), (document.activeElement as HTMLElement | null)?.blur()))
      return { part, el, on: false }
    })
    box.replaceChildren(
      ...(clips.length ? PART_LANES : []).map((lane) => {
        const row = document.createElement('div')
        row.dataset.lane = lane
        row.append(...clips.filter((c) => c.part.lane === lane).map((c) => c.el))
        return row
      }),
    )
  }
  const show = () => {
    stale = true
    button.hidden = !parts.length
    button.setAttribute('aria-pressed', String(open))
    menusChanged()
  }
  const toggle = () => ((open = !open), show(), changed())
  button.addEventListener('click', toggle)
  provide({ 'part-lanes': { run: toggle, enabled: () => parts.length > 0, checked: () => open && parts.length > 0 } })

  return {
    /** The film's Parts, new after a reload; drawn on the next layout. */
    set(next: FilmPart[]) {
      parts = next
      show()
    },
    /** The Timeline is laid out: Project time t is t * px from the track's left. */
    layout(px: number) {
      if (stale) draw()
      for (const { part, el } of clips) {
        el.style.left = `${part.start * px}px`
        el.style.width = `${Math.max(3, (part.end - part.start) * px - 2)}px` // a gap before the next one
      }
    },
    /** Project time t of a film `duration` s long is on screen; called on every draw. The clips on now brighten. */
    at(t: number, duration: number) {
      const frame = Math.min(frameAt(t, fps), frameCount(duration, fps) - 1)
      for (const c of clips) {
        const on = c.part.firstFrame <= frame && frame < c.part.endFrame
        if (on === c.on) continue
        c.on = on
        if (on) c.el.setAttribute('aria-current', 'true')
        else c.el.removeAttribute('aria-current')
      }
    },
    /** The Part whose clip a press landed on. */
    partAt: (target: EventTarget | null) => clips.find((c) => c.el.contains(target as Node | null))?.part,
  }
}
