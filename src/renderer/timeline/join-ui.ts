import { $ } from '../dom'
import { provide } from '../menus/commands'
import { inTurn } from '../menus/turn'
import type { SceneEntry } from '../viewer/project'
import { frameAt, frameCount, tidyFine } from '../viewer/project-time'
import type { SceneCut } from '../viewer/scene-layout'
import { fileOf, plainEntry, stripOf, type Join, type JoinKind, type Side } from '../viewer/strips'
import type { EdgeDrag } from './edge-drag'
import { colourOf, JOIN_NAMES, JOIN_ROWS, joinLike, nameOf, rowOf, SIDE_NAMES, takes, withColour, withSide } from './join-rows'
import type { Select } from './select-ui'
import { NONE, placeIn } from './selection'
import { readoutOf } from './trim'

const LENGTH = 0.5 // s: a new join, where there is room
const ROOM = 26 // px: a Strip narrower than this shows no place to add one, which would lie over its ends

/** What the joins need of the film as the page has it. */
export type JoinFilm = { scenes(): SceneEntry[]; cuts(): SceneCut[]; time(): number }

/**
 * The joins on the Timeline (#107), over the Strips: a band across each cut that has one, with a bar at its foot. A click on the
 * bar picks the join and opens its settings; its ends drag, both sides alike, as a join lies around its cut. A cut without one has
 * a small handle there: a click gives it a cross fade, a drag sets how long. Picked, comma and full stop change the length by a
 * Frame and Delete removes it (select-ui.ts, Alone). Styles: join.css.
 */
export function wireJoins(o: { fps: number; strips: HTMLElement; track: HTMLElement; drag: EdgeDrag; select: Select; film: JoinFilm; scale(): number; layout(): void; adding(): boolean }) {
  const { fps, drag, select, film } = o
  const layer = $('joins')
  const pop = $('join-pop')
  const [title, kind, side, colour] = [$('join-pop-title'), $('join-kind') as HTMLSelectElement, $('join-side') as HTMLSelectElement, $('join-colour') as HTMLInputElement]
  const options = (names: Record<string, string>) => Object.entries(names).map(([value, textContent]) => Object.assign(document.createElement('option'), { value, textContent }))
  kind.replaceChildren(...options(JOIN_NAMES))
  side.replaceChildren(...options(SIDE_NAMES))

  let cuts: SceneCut[] = [] // as drawn
  let held: { at: number; scenes: SceneEntry[] } | undefined // the join picked, by its Strip's place in that list
  /** The one picked, wherever its Strip is now; undefined once it is gone. */
  const picked = () => {
    const scenes = film.scenes()
    if (held && held.scenes !== scenes) {
      const at = placeIn(held.scenes, scenes, held.at)
      held = at === undefined ? undefined : { at, scenes }
    }
    const join = held && stripOf(scenes[held.at]).join
    return join ? { at: held!.at, join } : (held = undefined)
  }
  const cutAt = (at: number) => film.cuts().find((c) => c.scene === at)
  const framesOf = (c: SceneCut) => frameCount(c.end - c.start, fps)
  const says = (c: SceneCut, join: Join) => `${nameOf(join)} into ${fileOf(film.scenes()[c.scene])}, ${framesOf(c) ? `${(c.end - c.start).toFixed(2)}s` : 'no room for it'}`

  let told: string | undefined // of the one picked, as the line under the Timeline has it
  const about = () => {
    const on = picked()
    const cut = on && cutAt(on.at)
    return on && (cut ? `${says(cut, on.join)}. Comma and full stop change its length, Delete removes it` : `${nameOf(on.join)}, not shown here`)
  }
  const changed = select.also({
    says: () => (told = about()),
    letGo: () => void ((held = undefined), close()),
    remove() {
      const on = picked()
      if (on && select.joinTo(on.at, undefined, 'Remove join')) ((held = undefined), close(), changed())
    },
    nudge: (by, hold) => nudge(by, hold),
  })
  /** The join picked, `by` Frames longer. Counted from its entry: a held key presses again before the film is laid out anew. */
  const nudge = (by: number, hold: string) => {
    const on = picked()
    const cut = on && cutAt(on.at)
    if (!on || !cut) return
    const now = Math.min(frameCount(on.join.length, fps), cut.most)
    const next = Math.min(Math.max(now + by, 1), cut.most)
    if (next === now || !cut.most) return select.say(by > 0 ? 'A join takes at most half of each Scene, so this one is as long as it can be' : 'A join has at least one Frame. Delete removes it')
    set(on.at, { ...on.join, length: tidyFine(next / fps) }, hold)
  }
  const mark = () => {
    const at = picked()?.at
    for (const el of layer.children) el.classList.toggle('picked', Number((el as HTMLElement).dataset.at) === at)
  }
  select.watch(mark)
  const pick = (at: number) => {
    select.set(NONE)
    held = { at, scenes: film.scenes() }
    changed()
  }
  /** Gives the cut into Strip `at` this join, and picks it. */
  const set = (at: number, join: Join, hold?: string) => {
    const was = stripOf(film.scenes()[at]).join
    const open = pop.matches(':popover-open')
    if (JSON.stringify(was) === JSON.stringify(join)) return true
    if (!select.joinTo(at, join, was ? 'Change join' : 'Add join', hold)) return false
    if (picked()?.at !== at) pick(at)
    else changed()
    if (open) fill()
    return true
  }
  const newLength = (c: SceneCut) => tidyFine(Math.min(frameCount(LENGTH, fps), c.most) / fps)
  const noRoom = () => select.say('The two Scenes are too short for a join: it takes at most half of each, and one of them has a single Frame')
  /** The cut a command is for: the join picked, else the cut the one Scene picked begins at, else the one nearest to the playhead. */
  const target = () => {
    const all = film.cuts()
    const { strip } = select.now()
    const at = picked()?.at ?? (strip.length === 1 ? strip[0] : undefined)
    return all.find((c) => c.scene === at) ?? all.reduce<SceneCut | undefined>((a, b) => (a && Math.abs(a.cut - film.time()) <= Math.abs(b.cut - film.time()) ? a : b), undefined)
  }

  const close = () => pop.matches(':popover-open') && pop.hidePopover()
  const fill = () => {
    const on = picked()
    const cut = on && cutAt(on.at)
    if (!on || !cut) return void close()
    title.textContent = `Join, ${framesOf(cut) ? `${(cut.end - cut.start).toFixed(2)}s` : 'no room'}`
    kind.value = on.join.kind
    side.parentElement!.hidden = !takes(on.join.kind, 'side')
    side.value = on.join.side ?? 'right'
    colour.parentElement!.hidden = !takes(on.join.kind, 'color')
    colour.value = colourOf(on.join)
  }
  const show = () => {
    const el = layer.querySelector('.picked')?.getBoundingClientRect()
    if (!el || pop.matches(':popover-open')) return
    fill()
    pop.showPopover()
    pop.style.left = `${Math.max(8, Math.min(el.left + el.width / 2 - pop.offsetWidth / 2, innerWidth - pop.offsetWidth - 8))}px`
    pop.style.top = `${Math.max(8, el.top - pop.offsetHeight - 6)}px`
  }
  // Each waits for an undo on its way, and is for the join that is picked then.
  const change = (to: (join: Join) => Join) => inTurn(() => {
    const on = picked()
    if (on && !set(on.at, to(on.join))) fill()
  })
  kind.addEventListener('change', () => change((join) => joinLike(kind.value as JoinKind, join)))
  side.addEventListener('change', () => change((join) => withSide(join, side.value as Side)))
  colour.addEventListener('change', () => change((join) => (takes(join.kind, 'color') ? withColour(join, colour.value) : join)))
  $('join-remove').addEventListener('click', () => inTurn(() => {
    const on = picked()
    if (on && select.joinTo(on.at, undefined, 'Remove join')) ((held = undefined), changed())
    close()
  }))

  const none = () => select.say('A join lies between two Scenes, and this film has no cut yet. Add a Scene first')
  provide({
    join: {
      items: () => {
        const cut = target()
        if (!cut) return []
        const { join } = cut
        const rows = JOIN_ROWS.map((r) => ({ arg: r.id, label: r.label, checked: !!join && rowOf(join) === r.id }))
        const now = framesOf(cut)
        const lengths = join ? [{ arg: 'longer', label: 'A Frame longer', enabled: now < cut.most }, { arg: 'shorter', label: 'A Frame shorter', enabled: now > 1 }] : []
        return [{ arg: 'none', label: 'No join', checked: !join }, ...rows, ...lengths]
      },
      run(id) {
        const cut = target()
        if (!cut) return none()
        if (id === 'none') return cut.join && select.joinTo(cut.scene, undefined, 'Remove join') && ((held = undefined), changed())
        if (id === 'longer' || id === 'shorter') return pick(cut.scene), nudge(id === 'longer' ? 1 : -1, crypto.randomUUID())
        if (!cut.most && !cut.join) return noRoom()
        const { like } = JOIN_ROWS.find((r) => r.id === id)!
        if (set(cut.scene, { ...like, length: cut.join?.length ?? newLength(cut) }) && id === 'dip') requestAnimationFrame(show)
      },
    },
    'join-fade': {
      enabled: () => !!target(),
      refused: none,
      run() {
        const cut = target()!
        if (cut.join) return pick(cut.scene)
        if (!cut.most) return noRoom()
        set(cut.scene, { kind: 'fade', length: newLength(cut) })
      },
    },
  })

  const place = (el: HTMLElement, start: number, end: number) => Object.assign(el.style, { left: `${start * o.scale()}px`, width: `${(end - start) * o.scale()}px` })
  /** A press on an end of a join, or on the handle of a cut without one (`edge` undefined, which goes either way). */
  const press = (e: PointerEvent, el: HTMLElement, c: SceneCut, edge?: 'start' | 'end') => {
    const before = film.scenes()
    const file = fileOf(before[c.scene] ?? '')
    const time = edge === 'start' ? c.start : edge === 'end' ? c.end : c.cut
    const half = c.most / 2
    const least = edge ? 1 : 0
    const sideOf = (t: number) => Math.min(frameAt(Math.abs(t - c.cut) + 0.5 / fps, fps), half)
    let moved = false
    drag.start(e, {
      time,
      least: edge === 'end' ? c.cut + least / fps : c.cut - half / fps,
      most: edge === 'start' ? c.cut - least / fps : c.cut + half / fps,
      not: (p) => Math.abs(p.time - c.cut) < 1e-6, // there it has no length
      move(t) {
        moved = true
        const side = sideOf(t) / fps
        el.classList.add('dragged')
        place(el, c.cut - side, c.cut + side)
        return readoutOf(2 * side, c.end - c.start)
      },
      drop(t, who) {
        const now = film.scenes()
        const at = now === before ? c.scene : placeIn(before, now, c.scene)
        const side = sideOf(t)
        if (at === undefined) return select.say(`${who} changed ${file} while you dragged, so its join stayed as it was. Look at it, then try again`), false
        return side > 0 && set(at, { ...(stripOf(now[at]).join ?? { kind: 'fade' }), length: tidyFine((2 * side) / fps) })
      },
      click: () => inTurn(() => c.join ? choose(c.scene) : c.most ? set(c.scene, { kind: 'fade', length: newLength(c) }) : noRoom()),
      end(dropped) {
        if (moved && !dropped) o.layout()
      },
    })
  }
  const choose = (at: number) => {
    const open = pop.matches(':popover-open')
    pick(at)
    if (!open) setTimeout(show) // after this press: the browser closes a window opened while its button comes up, as a press outside it
  }
  const draw = (c: SceneCut) => {
    const file = fileOf(film.scenes()[c.scene] ?? '')
    const el = document.createElement('div')
    el.dataset.at = String(c.scene)
    const has = !!c.join && c.end > c.start
    el.className = has ? 'join' : 'join add'
    place(el, c.start, c.end)
    const bar = el.appendChild(document.createElement('button'))
    bar.className = 'bar'
    bar.tabIndex = has ? 0 : -1
    bar.ariaHidden = has ? null : 'true' // a cut without one is for the mouse: the menu and Shift+J reach it
    const text = c.join ? says(c, c.join) : c.most ? 'Click for a cross fade here, or drag to say how long' : 'No room for a join: one of the two Scenes has a single Frame'
    bar.setAttribute('aria-label', c.join ? text : `Join into ${file}`)
    bar.setAttribute('aria-keyshortcuts', 'Enter ArrowLeft ArrowRight Delete')
    bar.title = has ? `${text}\nClick to change it, drag an end to set how long, Delete to remove it` : text
    if (has) {
      bar.append(Object.assign(document.createElement('span'), { textContent: nameOf(c.join!).split(' from ')[0] })) // its side is in the title
      for (const edge of ['start', 'end']) el.append(Object.assign(document.createElement('i'), { className: edge, title: 'Drag to make the join longer or shorter' }))
    }
    el.addEventListener('mousedown', (e) => (e.preventDefault(), (document.activeElement as HTMLElement | null)?.blur())) // as on a Strip: the arrows still step a Frame
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || o.adding() || select.adds(e) || !select.is('strip', c.scene, file)) return // the track's
      e.stopPropagation()
      o.track.setPointerCapture(e.pointerId)
      const edge = (e.target as Element).closest('i')?.className as 'start' | 'end' | undefined
      if (edge || !has) return press(e, el, c, edge)
      o.track.addEventListener('pointerup', () => inTurn(() => choose(c.scene)), { once: true })
    })
    let hold = ''
    bar.addEventListener('keydown', (e) => {
      if (!has || e.altKey || e.metaKey || e.ctrlKey || !select.is('strip', c.scene, file)) return
      if (!e.repeat) hold = crypto.randomUUID()
      if (e.key === 'Delete' || e.key === 'Backspace') return void (picked()?.at === c.scene || pick(c.scene)) // the Remove command's
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (by) inTurn(() => (picked()?.at === c.scene || pick(c.scene), nudge(by, hold)))
      else if (e.key === 'Enter') choose(c.scene)
      else return
      e.preventDefault()
      e.stopPropagation() // not the transport's Frame step
    })
    return el
  }

  /** The cut nearest to x px from the track's left, for a tile that is dragged over the Timeline. */
  const cutNear = (x: number) => film.cuts().reduce<SceneCut | undefined>((a, b) => (a && Math.abs(a.cut * o.scale() - x) <= Math.abs(b.cut * o.scale() - x) ? a : b), undefined)
  return {
    /** The cut that a tile of the Effects tab is for, and the join there. */
    target,
    cutNear,
    /** Gives that cut a join of this kind, or takes the one there out; and picks it. */
    put(cut: SceneCut | undefined, kind: JoinKind | undefined) {
      if (!cut) return none(), false
      if (!kind) return !!cut.join && select.joinTo(cut.scene, undefined, 'Remove join') && ((held = undefined), changed(), true)
      if (!cut.most && !cut.join) return noRoom(), false
      return set(cut.scene, joinLike(kind, cut.join ?? { length: newLength(cut) }))
    },
    /** Changes the join there. hold: as in select-ui.ts. */
    change: (cut: SceneCut, join: Join, hold?: string) => set(cut.scene, join, hold),
    /** The same join on every cut that has room, as one step for Undo. */
    putAll(join: Join) {
      const to = new Set(film.cuts().filter((c) => c.most).map((c) => c.scene))
      if (!to.size) return none()
      select.change('Same join on all cuts', { scenes: film.scenes().map((s, i) => (to.has(i) ? plainEntry({ ...stripOf(s), join }) : s)) }, [], NONE)
    },
    /** The Timeline is laid out: Project time t is t * scale() from the track's left. rows: the Strips as drawn. */
    layout(rows: readonly { start: number; end: number }[]) {
      cuts = film.cuts()
      const focused = (document.activeElement?.closest('#joins > *') as HTMLElement | null)?.dataset.at // a relayout keeps it
      const wide = (i: number) => !!rows[i] && (rows[i].end - rows[i].start) * o.scale() >= ROOM
      layer.replaceChildren(...cuts.filter((c) => c.end > c.start || (wide(c.scene) && wide(c.before))).map(draw))
      for (const c of cuts) if (c.end > c.start) (o.strips.children[c.before] as HTMLElement | undefined)?.style.setProperty('--join', `${(c.cut - c.start) * o.scale()}px`) // the length written there stays clear of the band
      Object.assign(layer.style, { top: `${o.strips.offsetTop}px`, height: `${o.strips.offsetHeight}px` })
      if (focused !== undefined) layer.querySelector<HTMLElement>(`[data-at="${focused}"] > .bar`)?.focus({ preventScroll: true })
      if (told === about()) mark()
      else changed() // an edit is told of before the film is laid out with it, so its length was the old one
      if (pop.matches(':popover-open')) fill()
    },
  }
}
