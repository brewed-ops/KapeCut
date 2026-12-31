import { $ } from '../dom'
import { inTurn } from '../menus/turn'
import { EFFECTS, type OverFilm } from '../viewer/effects'
import { frameAt, tidyFine } from '../viewer/project-time'
import type { EdgeDrag } from './edge-drag'
import type { Select } from './select-ui'
import { only, placeIn } from './selection'
import { soundRows } from './sound-rows'
import { readoutOf } from './trim'

/**
 * The effects over the film (ADR 0032), project.json's `effects`: a row of their own that is there while there is one. A click picks one and opens its
 * sliders in the Effects tab, a drag moves it, its ends drag, the arrow keys, comma and full stop move it and Delete removes it (select-ui.ts, Hands). Two at
 * the same time lie under each other. list, edit: as for the markers. open: shows the sliders of the one picked. end: Project time the Timeline is drawn to. Styles: effects.css.
 */
export function wireStretches(o: {
  fps: number
  track: HTMLElement
  list(): OverFilm[]
  edit(name: string, list: OverFilm[], hold?: string): void
  open(): void
  scale(): number
  end(): number
  edges: EdgeDrag
  select: Select
}) {
  const { fps, select } = o
  const row = $('stretch-lane')
  const nameOf = (e: OverFilm) => EFFECTS[e.kind].name
  const says = (e: OverFilm) => `${nameOf(e)} over the film, ${e.start.toFixed(2)}s to ${e.end.toFixed(2)}s`
  const mark = () => [...row.children].forEach((el, i) => el.classList.toggle('picked', select.has('effect', i)))
  const pick = (i: number) => select.has('effect', i) || select.set(only('effect', i))
  /** Moves one by whole Frames, as far as the film goes. */
  const nudge = (at: number, by: number, hold: string) => {
    const e = o.list()[at]
    const long = e.end - e.start
    const last = frameAt(Math.max(0, o.end() - long) + 1e-6, fps)
    const start = tidyFine(Math.min(Math.max(0, frameAt(e.start, fps) + by), last) / fps)
    if (start !== e.start) o.edit('Move effect', o.list().map((x, n) => (n === at ? { ...x, start, end: tidyFine(start + long) } : x)), hold)
  }
  select.also('effect', {
    says: (at) => `${says(o.list()[at])}. Comma and full stop move it, Delete removes it`,
    remove: (at) => o.edit(`Remove ${nameOf(o.list()[at]).toLowerCase()}`, o.list().filter((_, n) => n !== at)),
    nudge,
  })
  select.watch(mark)

  let holding = '' // the arrow key press going on: its writes are one step
  const block = (e: OverFilm, i: number) => {
    const el = document.createElement('button')
    const place = (start: number, end: number) => Object.assign(el.style, { left: `${start * o.scale()}px`, width: `${Math.max(3, (end - start) * o.scale())}px` })
    const [start, end] = [Math.min(e.start, o.end()), Math.min(e.end, o.end())]
    place(start, end)
    el.append(Object.assign(document.createElement('span'), { textContent: nameOf(e) }), ...(['start', 'end'] as const).map((className) => Object.assign(document.createElement('i'), { className })))
    el.title = `${says(e)}\nClick to change it, drag to move it, drag an end to make it longer or shorter`
    el.setAttribute('aria-label', says(e))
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
          if (at === undefined) return select.say(`${who} changed this effect while you dragged, so it stayed as it was. Look at it, then try again`), false
          const { start, end } = to(t)
          o.edit(edge ? 'Change length of effect' : 'Move effect', now.map((x, n) => (n === at ? { ...x, start: tidyFine(start), end: tidyFine(end) } : x)))
          pick(at)
          return true
        },
        click() {
          const at = placeIn(laid, o.list(), i)
          if (at !== undefined) (pick(at), o.open())
        },
        end: (dropped) => void (dropped || place(start, end)),
      })
    })
    el.addEventListener('click', (c) => c.detail || (pick(i), o.open())) // by key; by mouse it is the drag's
    el.addEventListener('keydown', (key) => {
      if (key.altKey || key.metaKey || key.ctrlKey) return
      const by = { ArrowLeft: -1, ArrowRight: 1 }[key.key]
      if (!key.repeat) holding = crypto.randomUUID()
      const gone = key.key === 'Delete' || key.key === 'Backspace'
      if (gone && !key.repeat) return void pick(i) // the Remove command's
      if (!gone && !by) return
      key.preventDefault()
      key.stopPropagation() // not the transport's Frame step, nor a held Delete for the one that has the focus next
      if (!by) return
      pick(i)
      const hold = holding
      inTurn(() => {
        const [at] = select.now().effect // an undo on its way may have moved or taken it
        if (at !== undefined) nudge(at, by, hold)
      })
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
      mark()
      select.laidOut()
    },
  }
}
