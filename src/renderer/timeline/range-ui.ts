import { $ } from '../dom'
import { menusChanged, provide } from '../menus/commands'
import { frameAt, frameCount } from '../viewer/project-time'
import type { createTransport } from '../viewer/transport'
import type { EdgeDrag } from './edge-drag'
import { onEscape } from './escape'
import { movedTo, rangeIn, rescaled, withEnd, withStart, type Frames, type Marks } from './range'
import type { Snapping } from './snapping'
import { readoutOf } from './trim'

const NEAR = 4 // px: a press that moves less is a click

/**
 * The range (#93): a stretch of the film to play again and again (Loop) or to export alone. I and O set its ends at the
 * playhead; on the ruler its edges drag, and the bar at its top moves the whole of it.
 *
 * A working mark, not part of the film: so not in project.json, where it would be a save, a step of Undo and something the
 * Agent reads. It is kept with the window (sessionStorage) under its Project's folder: it outlives the page's own reloads
 * and a look at another Project, and is gone when KapeCut closes.
 *
 * key: the Project's folder. frames: how long the film is. scale: px a second takes. adding: a Note's span is being
 * dragged, so a press on the bar is that drag's. Styles: range.css.
 */
export function wireRange(o: { fps: number; tr: ReturnType<typeof createTransport>; key: string; frames(): number; scale(): number; snapping: Snapping; edges: EdgeDrag; adding(): boolean }) {
  const { fps, tr, snapping } = o
  const [bar, start, end, grab, button] = ['range', 'range-start', 'range-end', 'range-grab', 'loop'].map($)
  const KEY = `range ${o.key}`
  const kept = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { fps: number; marks: Marks; loop: boolean } | null
  let marks = kept ? rescaled(kept.marks, kept.fps, fps) : {}
  let looping = !!kept?.loop

  const now = () => rangeIn(marks, o.frames())
  const layout = () => {
    const range = now()
    bar.hidden = !range
    button.setAttribute('aria-pressed', String(looping))
    if (range) {
      const px = o.scale() / fps
      bar.style.left = `${range.from * px}px`
      bar.style.width = `${(range.to - range.from) * px}px`
      for (const [el, frame] of [[start, range.from], [end, range.to]] as const) {
        el.setAttribute('aria-valuemax', String(o.frames()))
        el.setAttribute('aria-valuenow', String(frame))
        el.setAttribute('aria-valuetext', `${(frame / fps).toFixed(2)}s`)
      }
    }
    menusChanged()
  }
  const changed = () => {
    sessionStorage.setItem(KEY, JSON.stringify({ fps, marks, loop: looping }))
    layout()
  }
  const set = (next: Marks) => ((marks = next), changed())
  const clear = () => set({})
  const toggle = () => ((looping = !looping), changed())
  button.addEventListener('click', toggle)
  const film = () => o.frames() > 0
  provide({
    'range-start': { run: () => set(withStart(marks, tr.frame)), enabled: film },
    'range-end': { run: () => set(withEnd(marks, tr.frame)), enabled: film },
    'range-clear': { run: clear, enabled: () => !!now() },
    loop: { run: toggle, enabled: film, checked: () => looping },
  })

  const setStart = (range: Frames, frame: number) => set({ ...marks, from: Math.max(0, Math.min(frame, range.to - 1)) })
  const setEnd = (range: Frames, frame: number) => set({ ...marks, to: Math.min(o.frames(), Math.max(frame, range.from + 1)) })
  const xIn = (e: PointerEvent) => e.clientX - bar.parentElement!.getBoundingClientRect().left // in the track, so a scroll meanwhile counts
  /** ends: the edges that move with this element, by which they catch. to: puts them where the drag has them, from the range it began with. */
  const drags = (el: HTMLElement, ends: (keyof Frames)[], to: (range: Frames, edge: keyof Frames, frame: number) => void, click?: (e: PointerEvent) => void) => {
    let held: { id: number; x: number; range: Frames; far: boolean } | undefined
    el.addEventListener('pointerdown', (e) => {
      const range = now()
      if (e.button !== 0 || held || !range || o.adding()) return
      e.stopPropagation() // the track would seek
      el.setPointerCapture(e.pointerId)
      held = { id: e.pointerId, x: xIn(e), range, far: false }
      const was = marks
      onEscape(() => (set(was), over()))
    })
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== held?.id || !o.scale()) return
      const { range } = held
      held.far ||= Math.abs(xIn(e) - held.x) >= NEAR
      if (!held.far) return
      const times = ends.map((edge) => range[edge] / fps + (xIn(e) - held!.x) / o.scale())
      const fits = (by: number) =>
        ends.every((edge, i) => {
          const time = times[i] + by
          const [least, most] = ends.length > 1 ? [0, o.frames()] : edge === 'from' ? [0, range.to - 1] : [range.from + 1, o.frames()]
          return time > least / fps - 1e-6 && time < most / fps + 1e-6
        })
      const caught = snapping.catchAt(times, e, { fits })
      const edge = ends[caught?.edge ?? 0]
      // What it caught on may lie between two Frames: the range has the Frame it is in. Else the nearest Frame.
      const frame = caught ? (edge === 'from' ? frameAt : frameCount)(caught.point.time, fps) : frameAt(Math.max(0, times[0] + 0.5 / fps), fps)
      to(range, edge, frame)
      const [at, one] = [now()!, ends.length === 1]
      const long = ({ from, to }: Frames) => (to - from) / fps
      o.edges.show((at[ends[0]] / fps) * o.scale(), one ? readoutOf(long(at), long(range)) : readoutOf(at.from / fps, range.from / fps))
    })
    el.addEventListener('pointerup', (e) => void (e.pointerId === held?.id && !held.far && click?.(e)))
    const over = () => {
      held = undefined
      onEscape()
      snapping.end()
      o.edges.hide()
    }
    el.addEventListener('lostpointercapture', (e) => e.pointerId === held?.id && over())
  }
  drags(start, ['from'], (range, _, frame) => setStart(range, frame))
  drags(end, ['to'], (range, _, frame) => setEnd(range, frame))
  drags(
    grab,
    ['from', 'to'],
    (range, edge, frame) => set(movedTo(range, edge === 'from' ? frame : frame - (range.to - range.from), o.frames())),
    (e) => (tr.pause(), tr.seek(frameAt(Math.max(0, xIn(e)) / o.scale(), fps) / fps)),
  )
  for (const [el, edge, put] of [[start, 'from', setStart], [end, 'to', setEnd]] as const)
    el.addEventListener('keydown', (e) => {
      const range = now()
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (!range || e.altKey || e.ctrlKey || e.metaKey) return
      if (by) put(range, range[edge] + by)
      else if (e.key === 'Delete' || e.key === 'Backspace') clear()
      else return
      e.preventDefault()
      e.stopPropagation() // not the transport's Frame step, nor Delete Scene
    })

  return {
    /** The Timeline is laid out anew. */
    layout,
    now,
    /** What plays again and again, in Project time: the range, or the whole film without one. undefined: Loop is off. */
    loop() {
      if (!looping || !film()) return
      const { from, to } = now() ?? { from: 0, to: o.frames() }
      return { start: from / fps, end: to / fps }
    },
  }
}
