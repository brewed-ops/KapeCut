import type { Board } from '../crew/unsaved-ui'
import { $ } from '../dom'
import type { FilmPart } from '../viewer/parts'
import { rulerTicks } from '../viewer/timeline'
import { rowName, wirePartLanes } from './part-lanes'
import { wireToCome, type Coming } from './to-come'

/**
 * The Timeline of a film that has no Scene yet, while the user's AI writes the first (ADR 0022): what is to come, and the Parts of the page in hand as they are
 * written. It is the editor's own Timeline, laid out by the same styles, so each clip is where the editor will have it once the page is saved. Nothing in it can be edited.
 */
export function wireFirst(fps: number, pen: Board['pen']) {
  const [body, scroll, track, labels, strips] = ['tl-body', 'tl-scroll', 'tl-track', 'tl-labels', 'strips'].map($)
  const lanes = wirePartLanes(fps, { goTo: () => {}, changed: () => {}, picked: () => false })
  const comes = wireToCome($('to-come'), strips)
  let coming: Coming[] = []
  let list: FilmPart[] = []
  let laid = () => {}
  const layout = () => {
    if (body.hidden) return
    const length = Math.max(1, coming.at(-1)?.to ?? 0, ...list.map((p) => p.end))
    const px = Math.max(0, scroll.clientWidth - 2 * parseFloat(getComputedStyle(scroll).paddingLeft)) / length
    track.style.width = `${length * px}px`
    $('ruler').replaceChildren(...rulerTicks(length, px).map(({ t, label }) => {
      const tick = Object.assign(document.createElement('span'), { textContent: label })
      tick.style.left = `${t * px}px`
      if (t > 0 && (length - t) * px < 24) tick.className = 'end'
      return tick
    }))
    lanes.layout(px)
    comes.place(px)
    const top = track.getBoundingClientRect().top
    labels.replaceChildren(...[...track.querySelectorAll<HTMLElement>('[data-lane]:not([hidden])')].map((row) => {
      const [el, r] = [Object.assign(document.createElement('span'), { textContent: rowName(row.dataset.lane!) }), row.getBoundingClientRect()]
      el.style.top = `${r.top - top}px`
      el.style.height = `${r.height / (Number(row.style.getPropertyValue('--rows')) || 1)}px`
      el.style.setProperty('--lane', `var(--crew-${row.dataset.lane}, var(--accent))`)
      return el
    }))
    laid()
  }
  new ResizeObserver(layout).observe(scroll)
  scroll.addEventListener('scroll', () => (labels.style.translate = `0 ${-scroll.scrollTop}px`), { passive: true }) // each name stays beside its row
  const board: Board = {
    spot(file, seconds) {
      const i = coming.findIndex((c) => c.file === file)
      const { from, to } = coming[i] ?? { from: 0, to: seconds ?? 600 }
      // Nothing comes after it: it is as long as its page says
      return { scene: Math.max(0, i), from, to: i === coming.length - 1 && seconds ? from + seconds : to }
    },
    film: () => [],
    set(next) {
      list = next
      // The Timeline takes the place of the row of Scenes to come
      const on = list.length > 0
      body.hidden = !on
      for (const id of ['loop', 'playhead']) $(id).hidden = on
      if (on) $('to-come-first').hidden = $('tl-waiting').hidden = true
      lanes.unsaved(list)
      layout()
    },
    clips: lanes.ghosts,
    clip: lanes.ghostBox,
    picture: () => undefined,
    look: () => {},
    busy: () => false,
    pen,
  }
  return {
    board,
    onLaid: (told: () => void) => void (laid = told),
    /** The Scenes that are to come. True: they are shown here, as clips are. */
    toCome(next: Coming[]) {
      coming = next
      comes.set(next)
      layout()
      return !body.hidden
    },
  }
}
