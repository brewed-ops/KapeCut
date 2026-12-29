import { $ } from '../dom'
import { menusChanged, provide } from '../menus/commands'
import { inTurn } from '../menus/turn'
import type { Marker } from '../viewer/project'
import { frameAt, frameCount } from '../viewer/project-time'
import type { createTransport } from '../viewer/transport'
import type { SnapPoint } from './snap'
import type { EdgeDrag } from './edge-drag'
import { NEAR, onEscape } from './press'
import type { Snapping } from './snapping'
import { readoutOf } from './trim'

const FLAG = 12 // px: a marker with no room for its name still shows this much

/**
 * The markers (#95): named moments in Project time, in project.json's `markers`, on a row of their own that is there while
 * there is one. A click jumps to it, a double click or F2 names it, a drag or the arrow keys move it, Delete removes it.
 * timeline-ui.ts drives it. list, edit: project.json's list as the page has it, and the way to change it (see wireTimeline's `audio`).
 * scale: px a second takes. end: Project time the Timeline is drawn to. held: a drag began or ended, so a layout waits for it.
 */
export function wireMarkers(o: {
  fps: number
  tr: ReturnType<typeof createTransport>
  list(): Marker[]
  edit(name: string, list: Marker[], hold?: string): void
  scale(): number
  end(): number
  snapping: Snapping
  edges: EdgeDrag
  held(on: boolean): void
}) {
  const { fps, tr } = o
  const row = $('marker-lane')
  const pop = $('marker-pop') as HTMLFormElement
  const field = pop.querySelector('input')!
  const frameOf = (m: Marker) => frameAt(m.time, fps)
  const text = (m: Marker) => `${m.name ?? 'Marker'}, ${m.time.toFixed(2)}s`
  // A marker acts on its place in the list only while it is still the one there: a save may have changed the list since.
  const still = (i: number, m: Marker) => {
    const now = o.list()[i]
    return now && now.id === m.id && (m.id !== undefined || now.name === m.name) ? now : undefined
  }
  const change = (what: string, i: number, m: Marker, to: (now: Marker) => Marker | null, hold?: string) =>
    inTurn(() => {
      const now = still(i, m)
      const next = now && to(now)
      if (now && !(next && next.time === now.time && next.name === now.name)) o.edit(what, o.list().flatMap((x, j) => (j !== i ? [x] : next ? [next] : [])), hold)
    })
  const remove = (i: number, m: Marker) => change('Remove marker', i, m, () => null)
  const move = (i: number, m: Marker, to: (now: number) => number, hold?: string) => change('Move marker', i, m, (now) => ({ ...now, time: Math.max(0, to(now.time)) }), hold)

  // Its name, asked in a small window over it. However that closes, what was typed is kept, but for Escape and Remove.
  let naming: { i: number; marker: Marker } | undefined
  const closeName = (keep: boolean) => {
    const was = naming
    naming = undefined // first: hidePopover comes back here
    if (pop.matches(':popover-open')) pop.hidePopover()
    if (pop.contains(document.activeElement)) (document.activeElement as HTMLElement).blur() // hidden it would still take the next key as typing
    const name = field.value.trim()
    if (was && keep) change('Name marker', was.i, was.marker, ({ name: _, ...rest }) => (name ? { ...rest, name } : rest))
  }
  const askName = (i: number) => {
    const marker = o.list()[i]
    const at = (row.children[i] as HTMLElement | undefined)?.getBoundingClientRect()
    if (!marker || !at) return
    tr.pause()
    naming = { i, marker }
    $('marker-pop-title').textContent = `Marker, ${marker.time.toFixed(2)}s`
    field.value = marker.name ?? ''
    pop.showPopover()
    pop.style.left = `${Math.max(8, Math.min(at.left, innerWidth - pop.offsetWidth - 8))}px`
    pop.style.top = `${Math.max(8, at.top - pop.offsetHeight - 6)}px`
    field.select()
  }
  pop.addEventListener('submit', (e) => (e.preventDefault(), closeName(true)))
  pop.addEventListener('keydown', (e) => e.key === 'Escape' && (e.preventDefault(), e.stopPropagation(), closeName(false)))
  pop.addEventListener('beforetoggle', (e) => e.newState === 'closed' && closeName(true)) // a press outside it
  $('marker-remove').addEventListener('click', () => {
    const was = naming
    closeName(false)
    if (was) remove(was.i, was.marker)
  })

  let now = 0
  const here = () => o.list().findIndex((m) => frameOf(m) === frameAt(now, fps))
  let wasHere = false
  provide({
    marker: {
      label: () => (here() < 0 ? 'Add marker' : 'Name marker...'),
      run: () => {
        const i = here()
        if (i >= 0) return tr.playing ? undefined : askName(i)
        const last = Math.max(0, ...o.list().map((m) => Number(/^m(\d+)$/.exec(m.id ?? '')?.[1] ?? 0)))
        o.edit('Add marker', [...o.list(), { id: `m${last + 1}`, time: tr.frame / fps }])
      },
    },
    'remove-marker': { run: () => here() >= 0 && remove(here(), o.list()[here()]), enabled: () => here() >= 0 },
    'go-to-marker': {
      run: (i) => goTo(o.list()[Number(i)]),
      items: () => o.list().map((m, i) => ({ m, arg: String(i) })).sort((a, b) => a.m.time - b.m.time).map(({ m, arg }) => ({ arg, label: text(m) })),
    },
  })
  const goTo = (m: Marker) => (tr.pause(), tr.seek(m.time))

  let holding = '' // the arrow key press going on: its writes are one step
  const button = (m: Marker, i: number) => {
    const el = Object.assign(document.createElement('button'), { title: `${text(m)}\nClick to go to it, double click to name it, drag to move it` })
    el.append(Object.assign(document.createElement('span'), { textContent: m.name ?? '' }))
    el.setAttribute('aria-label', m.name ? `Marker ${text(m)}` : text(m))
    el.setAttribute('aria-keyshortcuts', 'Enter F2 ArrowLeft ArrowRight Delete')
    let drag: { id: number; x: number; to: number; far: boolean; free(): void } | undefined
    const over = () => {
      drag?.free()
      drag = undefined
      o.snapping.end()
      o.edges.hide()
      el.style.translate = ''
      o.held(false)
    }
    let dragged = false // the click that ends a drag is not one
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      e.stopPropagation() // the track would seek
      if (drag) return
      el.setPointerCapture(e.pointerId)
      dragged = false
      drag = { id: e.pointerId, x: e.clientX, to: m.time, far: false, free: onEscape(() => ((dragged = true), over())) } // the click that comes of it goes nowhere
      o.held(true)
    })
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== drag?.id || !o.scale()) return
      const dx = e.clientX - drag.x
      drag.far ||= Math.abs(dx) >= NEAR
      if (!drag.far) return
      const last = (frameCount(o.end(), fps) - 1) / fps
      const time = Math.min(m.time, o.end()) + dx / o.scale()
      const caught = o.snapping.catchAt([time], e, { not: (p) => p.of === `marker ${i}`, fits: (by) => time + by <= last })
      drag.to = Math.min(Math.max(0, frameAt(caught?.point.time ?? time, fps) / fps), last)
      el.style.translate = `${(drag.to - Math.min(m.time, o.end())) * o.scale()}px`
      o.edges.show(drag.to * o.scale(), readoutOf(drag.to, m.time))
    })
    el.addEventListener('pointerup', (e) => {
      if (e.pointerId !== drag?.id || !drag.far) return
      dragged = true
      const { to } = drag
      move(i, m, () => to)
    })
    el.addEventListener('lostpointercapture', (e) => e.pointerId === drag?.id && over())
    el.addEventListener('click', () => dragged || goTo(m))
    el.addEventListener('dblclick', () => askName(i))
    el.addEventListener('keydown', (e) => {
      if (!e.repeat) holding = crypto.randomUUID()
      if (e.key === 'Delete' || e.key === 'Backspace') e.repeat || remove(i, m) // held, it would go on with the next one
      else if (e.key === 'F2') askName(i)
      else if (e.key === 'ArrowLeft') move(i, m, (at) => (frameCount(at, fps) - 1) / fps, holding)
      else if (e.key === 'ArrowRight') move(i, m, (at) => (frameAt(at, fps) + 1) / fps, holding)
      else return
      e.preventDefault()
      e.stopPropagation() // not the transport's Frame step, nor Delete Scene
    })
    return el
  }

  return {
    points: (): SnapPoint[] => o.list().map((m, i) => ({ time: m.time, label: m.name ?? 'Marker', kind: 'marker', of: `marker ${i}` })),
    /** The Timeline is laid out: Project time t is t * scale() from the track's left. */
    layout() {
      const list = o.list()
      const focused = [...row.children].indexOf(document.activeElement as Element) // a relayout keeps it
      row.hidden = !list.length
      row.toggleAttribute('data-lane', !!list.length) // a row with a name has its label at the left (timeline-ui.ts)
      if (list.length) row.dataset.lane = 'markers'
      row.replaceChildren(...list.map(button))
      const width = o.end() * o.scale()
      const at = (m: Marker) => Math.min(m.time * o.scale(), width) // one past the end waits at it
      const order = list.map((m, i) => ({ x: at(m), el: row.children[i] as HTMLElement })).sort((a, b) => a.x - b.x)
      order.forEach(({ x, el }, n) => {
        const [before, after] = [x - (order[n - 1]?.x ?? 0), (order[n + 1]?.x ?? width) - x]
        const back = n === order.length - 1 && after < 60 && before > after // its name goes left of it, not past the end
        el.classList.toggle('back', back)
        el.style.left = `${x}px`
        el.style.maxWidth = `${Math.max(FLAG, (back ? before : after) - 2)}px`
      })
      ;(row.children[focused] as HTMLElement | undefined)?.focus({ preventScroll: true })
      menusChanged()
    },
    /** Project time t is on screen. */
    at(t: number) {
      now = t
      if (wasHere !== here() >= 0) ((wasHere = !wasHere), menusChanged())
    },
  }
}
