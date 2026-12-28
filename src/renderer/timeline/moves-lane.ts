import { $ } from '../dom'
import type { FilmBeat } from '../viewer/events'
import { PART_LANES, type FilmPart } from '../viewer/parts'

const NEAR = 0.09 // s: a dot this close to the time on screen stands out
const ROWS = [...PART_LANES, 'sound'] // a height for each kind, so two that start together both show

/**
 * The moves Lane (#73): a dot where a Part starts, in its Lane's colour, and one for each beat of window.EVENTS, in the sound's,
 * as that is where a sound effect belongs. part-lanes.ts drives it, as the Parts button hides it too. Styles: moves-lane.css.
 */
export function wireMovesLane() {
  const row = $('moves')
  let dots: { time: number; el: HTMLElement; now: boolean }[] = []
  return {
    /** New Parts and beats; none hides the Lane. */
    set(film: readonly FilmPart[], beats: readonly FilmBeat[]) {
      const dot = (kind: string, name: string, time: number) => {
        const el = Object.assign(document.createElement('i'), { title: `${name}, ${time.toFixed(2)}s` })
        el.style.setProperty('--lane', `var(--crew-${kind})`)
        el.style.top = `calc(4px + (100% - 8px) * ${ROWS.indexOf(kind) / (ROWS.length - 1)})` // 4 px: half of one that stands out
        return { time, el, now: false }
      }
      dots = [...film.filter((p) => p.begins).map((p) => dot(p.lane, p.label, p.start)), ...beats.map((b) => dot('sound', b.name, b.time))]
      row.replaceChildren(...dots.map((d) => d.el))
      row.hidden = !dots.length
      row.toggleAttribute('data-lane', !!dots.length) // a row with a name has its label at the left (timeline-ui.ts)
      if (dots.length) row.dataset.lane = 'moves'
    },
    /** Project time t is t * px from the track's left. */
    layout(px: number) {
      for (const { time, el } of dots) el.style.left = `${time * px}px`
    },
    /** Project time t is on screen. */
    at(t: number) {
      for (const d of dots) if (d.now !== Math.abs(d.time - t) < NEAR) d.el.classList.toggle('now', (d.now = !d.now))
    },
  }
}
