import { $ } from '../dom'
import { inTurn } from '../menus/turn'
import { EFFECTS, type OverFilm } from '../viewer/effects'
import { frameAt, tidyFine } from '../viewer/project-time'
import type { EdgeDrag } from './edge-drag'
import { placeIn } from './selection'
import { soundRows } from './sound-rows'
import { readoutOf } from './trim'

/**
 * The effects over the film (ADR 0032), project.json's `effects`: a row of their own that is there while there is one. A click opens its sliders
 * in the Effects tab, a drag moves it, its ends drag, the arrow keys move it a Frame and Delete removes it. Two at the same time lie under each other.
 * list, edit: as for the markers. open: shows the sliders of this one. end: Project time the Timeline is drawn to. Styles: effects.css.
 */
export function wireStretches(o: {
  fps: number
  track: HTMLElement
  list(): OverFilm[]
  edit(name: string, list: OverFilm[], hold?: string): void
  open(i: number): void
  scale(): number
  end(): number
  edges: EdgeDrag
  say(text: string): void
}) {
  const { fps } = o
  const row = $('stretch-lane')
  const nameOf = (e: OverFilm) => EFFECTS[e.kind].name
  const same = (a: OverFilm | undefined, b: OverFilm) => JSON.stringify(a) === JSON.stringify(b)
  const change = (what: string, i: number, was: OverFilm, to: Partial<OverFilm> | null, hold?: string) =>
    inTurn(() => {
      const now = o.list()
      if (now[i]?.kind !== was.kind || (!hold && !same(now[i], was))) return // a save has changed the list since
      o.edit(what, to ? now.map((e, n) => (n === i ? { ...e, ...to } : e)) : now.filter((_, n) => n !== i), hold)
    })

  let holding = '' // the arrow key press going on: its writes are one step
  const block = (e: OverFilm, i: number) => {
    const el = document.createElement('button')
    const place = (start: number, end: number) => Object.assign(el.style, { left: `${start * o.scale()}px`, width: `${Math.max(3, (end - start) * o.scale())}px` })
    const [start, end] = [Math.min(e.start, o.end()), Math.min(e.end, o.end())]
    place(start, end)
    el.append(Object.assign(document.createElement('span'), { textContent: nameOf(e) }), ...(['start', 'end'] as const).map((className) => Object.assign(document.createElement('i'), { className })))
    el.title = `${nameOf(e)} over the film, ${e.start.toFixed(2)}s to ${e.end.toFixed(2)}s\nClick to change it, drag to move it, drag an end to make it longer or shorter`
    el.setAttribute('aria-label', `${nameOf(e)} over the film, ${e.start.toFixed(2)}s to ${e.end.toFixed(2)}s`)
    el.setAttribute('aria-keyshortcuts', 'Enter ArrowLeft ArrowRight Delete')
    el.addEventListener('pointerdown', (press) => {
      if (press.button !== 0) return
      press.stopPropagation() // the track would seek
      const edge = (press.target as Element).closest('i')?.className
      const [frame, laid, long] = [1 / fps, o.list(), end - start]
      const to = (t: number) => (edge === 'start' ? { start: t, end } : edge === 'end' ? { start, end: t } : { start: t, end: t + long })
      o.track.setPointerCapture(press.pointerId)
      o.edges.start(press, {
        time: edge === 'end' ? end : start,
        least: edge === 'end' ? start + frame : 0,
        most: edge === 'start' ? end - frame : edge === 'end' ? o.end() : Math.max(0, o.end() - long),
        ...(!edge && { also: long }),
        move(t) {
          const now = to(t)
          place(now.start, now.end)
          return edge ? readoutOf(now.end - now.start, long) : readoutOf(now.start, start)
        },
        drop(t, who) {
          const now = o.list()
          const at = placeIn(laid, now, i)
          if (at === undefined) return o.say(`${who} changed this effect while you dragged, so it stayed as it was. Look at it, then try again`), false
          const { start, end } = to(t)
          o.edit(edge ? 'Change length of effect' : 'Move effect', now.map((x, n) => (n === at ? { ...x, start: tidyFine(start), end: tidyFine(end) } : x)))
          return true
        },
        click: () => o.open(i),
        end: (dropped) => void (dropped || place(start, end)),
      })
    })
    el.addEventListener('click', (c) => c.detail || o.open(i)) // by key; by mouse it is the drag's
    el.addEventListener('keydown', (key) => {
      if (key.altKey || key.metaKey || key.ctrlKey) return
      const by = { ArrowLeft: -1, ArrowRight: 1 }[key.key]
      if (!key.repeat) holding = crypto.randomUUID()
      if (key.key === 'Delete' || key.key === 'Backspace') key.repeat || change(`Remove ${nameOf(e).toLowerCase()}`, i, e, null)
      else if (by) {
        const now = o.list()[i]
        const start = Math.max(0, frameAt(now.start, fps) + by) / fps
        if (start + (now.end - now.start) <= o.end() + 1e-6) change('Move effect', i, now, { start: tidyFine(start), end: tidyFine(start + now.end - now.start) }, holding)
      } else return
      key.preventDefault()
      key.stopPropagation() // not the transport's Frame step, nor Delete Scene
    })
    return el
  }

  return {
    /** The Timeline is laid out: Project time t is t * scale() from the track's left. */
    layout() {
      const list = o.list()
      const focused = [...row.children].indexOf(document.activeElement as Element) // a relayout keeps it
      row.hidden = !list.length
      row.toggleAttribute('data-lane', !!list.length)
      if (list.length) row.dataset.lane = 'effects'
      const rows = soundRows(list.map((e) => ({ voice: true, pieces: [e] })))
      row.style.setProperty('--rows', String(Math.max(1, ...rows.map((r) => r + 1))))
      row.replaceChildren(...list.map(block))
      rows.forEach((r, i) => (row.children[i] as HTMLElement).style.setProperty('--row', String(r)))
      ;(row.children[focused] as HTMLElement | undefined)?.focus({ preventScroll: true })
    },
  }
}
