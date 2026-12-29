import { $ } from '../dom'
import { inTurn } from '../menus/turn'
import type { PartEdits } from '../timeline/part-edits'
import type { Select } from '../timeline/select-ui'
import { pathOf, setAt } from '../timeline/point-edits'
import { editKey, valuesAt, type EditChanges, type MovingName, type PartEdit, type PartValues } from '../viewer/edits'
import type { FilmPart } from '../viewer/parts'
import type { Size } from '../viewer/project'
import { around, CORNERS, hits, moved, neat, shifted, sized, type Corner, type Guide, type Rect } from './boxes'
import { wireWords } from './words'

const NEAR = 4 // px: a press that moves less is a click
const THIN = 14 // px: a thinner box is clicked as if it were this thick
const [HALF, APART] = [7, 24] // px: half a handle with its ring; the least between two
const TWICE = 400 // ms: a second click this soon is a double click
const DOT = 10 // px: half of what takes a press on a point
const GAP = 11 // px between a box and its name
const ALONE = { shiftKey: false, ctrlKey: false, metaKey: false }
const ADD = { shiftKey: false, ctrlKey: true, metaKey: true }

type Held = { part: FilmPart; at: number; box: Rect; size?: number }

/**
 * The Parts on the Stage (#103): a click picks one, the same as on the Timeline; a drag moves what is picked, a corner sizes
 * it, the arrow keys move it while the Stage has the focus, a double click or Enter types its words. Every change goes through
 * `hand` (part-edits.ts), a drag as one step.
 * Where Parts overlap a click takes the smallest, a second click there the one under it, and so on round; the button in its
 * name tag does the same. One got at that way, or on the Timeline, is the one a drag then takes, whatever lies over it.
 * One whose place has points (#106) shows the way it goes, with a dot for each: a drag of a dot moves that point, a click goes to it. A drag
 * of the Part itself is for the moment on screen (part-edits.ts).
 * It is a layer of the page over the picture, under the Notes' own: while a Note is put in that one has the clicks. No Scene's
 * canvas has any of it, so no still, thumbnail or Export does. Styles: stage-edit.css.
 */
export function wireStageEdit(o: {
  size: Size
  hand: PartEdits
  select: Select
  /** The Parts on in the Frame on screen, of the Strip that shows it. */
  parts(): readonly FilmPart[]
  /** A Part's values as they show now; undefined for one that cannot be edited. */
  values(part: FilmPart): PartValues | undefined
  /** The same with their points over time. */
  given(part: FilmPart): PartEdit | undefined
  fps: number
  /** Whether a drag with this press catches on lines. */
  snaps(e: { altKey: boolean }): boolean
  /** The safe zone's free area while it shows. */
  free(): readonly Rect[] | undefined
  /** It plays, or a trim has it show another Frame: nothing is drawn over it. */
  playing(): boolean
  pause(): void
  /** A Note is being put in. */
  busy(): boolean
  /** One was picked here. */
  chose(): void
}) {
  const layer = $('part-stage')
  const pop = $('words-pop') as HTMLFormElement
  const { size, hand, select } = o
  const el = (className: string, tag = 'div') => Object.assign(document.createElement(tag), { className })
  const [frames, hover, tag, name, next] = [el('frames'), el('over'), el('tag'), el('name', 'span'), el('next', 'button') as HTMLButtonElement]
  const lines = { x: el('guide x'), y: el('guide y') }
  const handles = CORNERS.map((corner) => {
    const at = el(`handle ${corner}`, 'i')
    at.dataset.corner = corner
    return at
  })
  for (const line of Object.values(lines)) line.append(document.createElement('span'))
  next.type = 'button'
  tag.append(name, next)
  // The way a moving Part goes: page furniture over the picture, as all of this layer is.
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  path.setAttribute('class', 'path')
  path.setAttribute('viewBox', `0 0 ${size.w} ${size.h}`)
  path.append(...['under', 'line'].map((name) => {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline')
    line.setAttribute('class', name)
    return line
  }))
  const dots = el('dots')
  layer.append(hover, frames, path, lines.x, lines.y, ...handles, dots, tag)

  let drag: { id: number; x: number; y: number; far: boolean; corner?: Corner; adds: boolean; point?: number; held?: Held[]; was?: PartEdit; changes?: EditChanges; says?: string; guides: Guide[] } | undefined
  let pointer: { x: number; y: number } | undefined // over the Stage, in the window
  let under: { x: number; y: number; name: string } | undefined // where the last click was, and what it picked
  let clicked = -TWICE // when that was
  let deep = false // picked on the Timeline or from under another: a drag takes it, whatever lies over it
  let mine = false // the pick being made is this layer's
  let past: string | undefined // the name of a Part whose words do not fit

  const k = () => layer.clientWidth / size.w
  const nameOf = (part: FilmPart) => `${part.file} ${part.id}`
  const boxOf = (part: FilmPart): Rect | undefined => {
    const v = part.id === undefined ? undefined : o.values(part)
    return v?.x === undefined ? undefined : { x: v.x, y: v.y!, w: v.w!, h: v.h! }
  }
  /** The Parts a click can take, in the Frame's own order. Those nobody can edit only where no other is. */
  const shown = () => o.parts().flatMap((part) => {
    const box = boxOf(part) ?? (part.id ? undefined : part.box)
    return box ? [{ part, at: hand.at(part), box }] : []
  })
  const picked = (): Held[] => shown().filter((p) => p.at >= 0 && select.has('part', p.at)).map((p) => ({ ...p, size: o.values(p.part)?.size }))
  const toDesign = (e: { x: number; y: number }) => {
    const r = layer.getBoundingClientRect()
    return { x: (e.x - r.left) / k(), y: (e.y - r.top) / k() }
  }
  const allAt = (e: { x: number; y: number }) => {
    const all = shown()
    const found = hits(all.map((p) => p.box), toDesign(e), THIN / k()).map((i) => all[i])
    const editable = found.filter((p) => p.at >= 0)
    return editable.length ? editable : found
  }
  /** What a drag from there takes. */
  const targetOf = (e: { x: number; y: number }) => {
    const found = allAt(e)
    return (deep && found.find((p) => p.at >= 0 && select.has('part', p.at))) || found[0]
  }
  const pick = (at: number, keys: typeof ALONE, isDeep: boolean) => {
    mine = true
    select.click('part', at, keys)
    mine = false
    deep = isDeep
    if (select.has('part', at)) o.chose()
    draw()
  }
  /** A click there goes on from the one the last click took. */
  const goesUnder = (e: { x: number; y: number }) =>
    !!under && Math.hypot(e.x - under.x, e.y - under.y) < NEAR && select.now().part.length === 1 && allAt(e).some((p) => p.at >= 0 && select.has('part', p.at) && nameOf(p.part) === under!.name)
  /** The one under what is picked where the last click was; round to the top one after the last. */
  const goUnder = () => {
    const found = under ? allAt(under).filter((p) => p.at >= 0) : []
    const at = found.findIndex((p) => select.has('part', p.at))
    const to = found[(at + 1) % found.length]
    if (!to) return
    under!.name = nameOf(to.part)
    pick(to.at, ALONE, true)
  }

  const place = (at: HTMLElement, box: { x: number; y: number; w?: number; h?: number }) =>
    Object.assign(at.style, { left: `${box.x}px`, top: `${box.y}px`, ...(box.w !== undefined && { width: `${box.w}px`, height: `${box.h}px` }) })
  /** The part of a box that is in the picture, in whole screen px, or its lines would blur. They lie inside, so none is cut off. */
  const inView = (box: Rect) => {
    const [w, h] = [layer.clientWidth, layer.clientHeight]
    const hold = (n: number, max: number) => Math.round(Math.min(Math.max(n * k(), 0), max))
    const [x, y] = [hold(box.x, w), hold(box.y, h)]
    return { x, y, w: Math.max(2, hold(box.x + box.w, w) - x), h: Math.max(2, hold(box.y + box.h, h) - y) }
  }

  const draw = () => {
    const quiet = o.playing() || o.busy()
    const held = quiet ? [] : picked()
    const [w, h] = [layer.clientWidth, layer.clientHeight]
    while (frames.children.length > held.length) frames.lastChild!.remove()
    while (frames.children.length < held.length) frames.append(el('frame'))
    held.forEach((p, i) => place(frames.children[i] as HTMLElement, inView(p.box)))
    layer.classList.toggle('has', held.length > 0)

    const one = held.length === 1 ? held[0] : undefined
    for (const handle of handles) handle.hidden = !one || (!!drag?.far && !drag.corner)
    const ys = [Infinity, -Infinity] // of the corners: on a thin box they stand off it
    if (one) {
      const v = inView(one.box)
      // Far enough apart to tell them on a thin line, and whole inside the picture.
      const ends = (from: number, length: number, room: number) => {
        const more = Math.max(0, APART - length) / 2
        const [a, b] = [Math.max(HALF, from - more), Math.min(room - HALF, from + length + more)]
        return b - a >= APART ? [a, b] : a === HALF ? [a, a + APART] : [b - APART, b]
      }
      const xs = ends(v.x, v.w, w)
      ys.splice(0, 2, ...ends(v.y, v.h, h))
      for (const handle of handles) place(handle, { x: xs[handle.dataset.corner!.includes('e') ? 1 : 0], y: ys[handle.dataset.corner!.includes('s') ? 1 : 0] })
    }

    const way = one && o.given(one.part) && pathOf(o.given(one.part)!, o.fps)
    path.toggleAttribute('hidden', !way)
    for (const line of path.children) line.setAttribute('points', way ? way.line.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') : '')
    const spots = way?.points ?? []
    while (dots.children.length > spots.length) dots.lastChild!.remove()
    while (dots.children.length < spots.length) dots.append(Object.assign(el('dot', 'i'), { title: 'Point: drag to move it, click to go to it' }))
    const here = one && spots.length ? hand.moment(one.part) : undefined
    spots.forEach((p, i) => {
      const dot = dots.children[i] as HTMLElement
      dot.dataset.t = String(p.t)
      dot.classList.toggle('here', !!here && Math.abs(p.t - here.s) <= here.near + 1e-6)
      // One in the middle of the Part as it is now lets a press through to it: a drag there is of the Part, at this moment.
      dot.classList.toggle('under', Math.hypot(p.x - one!.box.x - one!.box.w / 2, p.y - one!.box.y - one!.box.h / 2) * k() < DOT)
      place(dot, { x: p.x * k(), y: p.y * k() })
    })

    tag.hidden = !held.length || !pop.hidden
    if (!tag.hidden) {
      const found = one && under?.name === nameOf(one.part) && !drag?.far ? allAt(under).filter((p) => p.at >= 0) : []
      next.hidden = found.length < 2
      if (!next.hidden) {
        next.textContent = `${found.findIndex((p) => p.at === one!.at) + 1} of ${found.length}`
        next.title = 'More Parts lie here. Click for the one under this'
        next.setAttribute('aria-label', `Part ${next.textContent} here: pick the one under this`)
      }
      const long = one && past === nameOf(one.part) && !drag?.far
      name.textContent = drag?.says ?? (one ? (long ? 'Words go past their box' : one.part.label) : `${held.length} Parts`)
      const all = inView(around(held.map((p) => p.box)))
      const [tw, th] = [tag.offsetWidth, tag.offsetHeight]
      const [low, above] = [Math.max(all.y + all.h, ys[1]) + GAP, Math.min(all.y, ys[0]) - GAP - th]
      // Over the box is where the safe zone says what covers it.
      const top = low + th <= h - 2 ? low : above >= 2 && !o.free() ? above : Math.max(2, Math.min(all.y + all.h, h) - GAP - HALF - th)
      place(tag, { x: Math.max(2, Math.min(all.x, w - tw - 2)), y: top })
    }
    for (const frame of frames.children) frame.classList.toggle('past', !!one && past === nameOf(one.part))

    // What a click would take, before it is made.
    const at = !quiet && !drag && pop.hidden ? pointer : undefined
    const over = at && allAt(at)[0]
    hover.hidden = !over || (over.at >= 0 && select.has('part', over.at)) || goesUnder(at!)
    if (over) place(hover, inView(over.box))
    layer.classList.toggle('grab', !!over && over.at >= 0)

    const guides = drag?.guides ?? []
    for (const axis of ['x', 'y'] as const) {
      const guide = guides.find((g) => g.axis === axis)
      const line = lines[axis]
      line.hidden = !guide
      if (!guide) continue
      const [at, room] = [Math.round(guide.at * k()), axis === 'x' ? w : h]
      line.style[axis === 'x' ? 'left' : 'top'] = `${Math.min(Math.max(at - 1, 1), room - 3)}px` // whole at the picture's own edge
      line.classList.toggle('back', at > room / 2) // its name on the side with room
      const other = guides.find((g) => g.axis === 'y')
      if (axis === 'x') line.classList.toggle('low', !!other && other.at < size.h / 2) // clear of the other line's
      line.firstElementChild!.textContent = guide.label
    }
  }

  // Moving and sizing
  const changesOf = (held: Held[], to: (p: Held) => PartValues) => {
    const changes: EditChanges = {}
    for (const p of held) {
      const now: PartValues = { ...p.box, size: p.size }
      const set = Object.fromEntries(Object.entries(to(p)).map(([key, v]) => [key, neat(v as number)]).filter(([key, v]) => v !== neat(now[key as 'x']!)))
      if (Object.keys(set).length) changes[editKey(p.part.file)] = { ...changes[editKey(p.part.file)], [p.part.id!]: set }
    }
    return changes
  }
  const movedTo = (dx: number, dy: number) => (p: Held) => ({ x: p.box.x + dx, y: p.box.y + dy })
  const follow = (e: PointerEvent) => {
    const { held, corner } = drag!
    if (!held) return
    const [dx, dy] = [(e.clientX - drag!.x) / k(), (e.clientY - drag!.y) / k()]
    const room = { size, k: k(), snap: o.snaps(e), free: o.free() }
    if (drag!.point !== undefined) {
      const { x, y, w, h } = valuesAt(drag!.was!, drag!.point)
      const box = { x: x!, y: y!, w: w!, h: h! }
      const by = moved([box], dx, dy, room)
      const to: Partial<Record<MovingName, number>> = { x: neat(box.x + by.dx), y: neat(box.y + by.dy) }
      const same = to.x === neat(box.x) && to.y === neat(box.y)
      Object.assign(drag!, { guides: by.guides, says: `${Math.round(to.x!)}, ${Math.round(to.y!)}`, changes: same ? {} : hand.change(held[0].part, setAt(drag!.was!, to, drag!.point, 0)) })
    } else if (corner) {
      const [one] = held
      // Words grow with their box, anything else is pulled freely; Shift does it the other way.
      const words = one.size !== undefined
      const { box, by, guides } = sized(one.box, corner, dx, dy, words !== e.shiftKey, room)
      const letters = words && !e.shiftKey ? { size: Math.min(20000, Math.max(1, Math.round(one.size! * by))) } : {}
      Object.assign(drag!, { guides, says: `${Math.round(box.w)} x ${Math.round(box.h)}`, changes: changesOf(held, () => ({ ...box, ...letters })) })
    } else {
      const by = moved(held.map((p) => p.box), dx, dy, room)
      const at = around(held.map((p) => p.box))
      Object.assign(drag!, { guides: by.guides, says: `${Math.round(at.x + by.dx)}, ${Math.round(at.y + by.dy)}`, changes: changesOf(held, movedTo(by.dx, by.dy)) })
    }
    hand.show(drag!.changes!) // draws this layer too
  }
  const finish = () => {
    const was = drag
    drag = undefined
    delete layer.dataset.drag
    return was
  }
  const cancel = () => {
    if (finish()?.held) (hand.show(null), hand.hush())
    draw()
  }

  layer.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag || o.busy() || (e.target as Element).closest('.next')) return
    e.preventDefault() // no text is marked; the focus goes by hand
    hand.hush()
    layer.focus({ preventScroll: true }) // a field of the panel keeps what was typed in it
    layer.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, far: false, corner: (e.target as HTMLElement).dataset.corner as Corner | undefined, point: (e.target as HTMLElement).matches('.dot') ? Number((e.target as HTMLElement).dataset.t) : undefined, adds: select.adds(e), guides: [] }
  })
  layer.addEventListener('pointermove', (e) => {
    pointer = { x: e.clientX, y: e.clientY }
    if (!drag) return draw()
    if (e.pointerId !== drag.id) return
    if (!drag.far) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < NEAR) return
      drag.far = true
      if (!drag.corner && drag.point === undefined) {
        const target = targetOf(drag)
        if (!target) return
        if (target.at < 0) return hand.locked(target.part)
        if (!hand.mayEdit()) return
        if (!select.has('part', target.at)) pick(target.at, drag.adds ? ADD : ALONE, false)
      } else if (!hand.mayEdit()) return
      o.pause()
      drag.held = picked()
      if (!drag.held.length) return void (drag.held = undefined)
      drag.was = hand.values(drag.held[0].part)
      layer.dataset.drag = drag.corner ?? 'whole'
    }
    follow(e)
  })
  layer.addEventListener('pointerup', (e) => {
    if (e.pointerId !== drag?.id) return
    const was = finish()!
    if (was.held) {
      if (was.held.some((p) => hand.at(p.part) < 0)) (hand.show(null), hand.say('Your Agent took this Part out meanwhile, so it was not changed'))
      else if (!was.changes || !Object.keys(was.changes).length) (hand.show(null), hand.hush())
      else hand.save(was.point !== undefined ? 'Move point' : was.corner ? 'Size Part' : was.held.length > 1 ? `Move ${was.held.length} Parts` : 'Move Part', was.changes)
      return draw()
    }
    if (was.point !== undefined && !was.far) {
      const [one] = picked()
      if (one) (o.pause(), hand.goToPoint(one.part, was.point))
      return draw()
    }
    if (was.far || was.corner) return draw()
    // A click
    o.pause()
    const at = { x: e.clientX, y: e.clientY }
    const [target] = allAt(at)
    if (!target) return void ((under = undefined), was.adds || select.clear(), draw())
    if (target.at < 0) return void (was.adds || select.clear(), hand.locked(target.part), draw())
    if (was.adds) return pick(target.at, ADD, false)
    const again = goesUnder(at)
    const twice = again && e.timeStamp - clicked < TWICE
    clicked = twice ? -TWICE : e.timeStamp
    const words = twice ? allAt(at).find((p) => p.at >= 0 && o.values(p.part)?.text !== undefined) : undefined
    if (words) {
      under = { ...at, name: nameOf(words.part) }
      pick(words.at, ALONE, false)
      return type()
    }
    if (again) return goUnder()
    under = { ...at, name: nameOf(target.part) }
    pick(target.at, ALONE, false)
  })
  layer.addEventListener('lostpointercapture', () => drag && cancel()) // after a pointerup there is none left
  layer.addEventListener('pointerleave', () => ((pointer = undefined), draw()))
  next.addEventListener('click', (e) => (goUnder(), e.detail && layer.focus({ preventScroll: true }))) // by a mouse: the arrows are the Stage's
  // First, so Escape does nothing else; the pointer is still down, and what it does from here is nothing.
  window.addEventListener('keydown', (e) => e.key === 'Escape' && drag && (e.preventDefault(), e.stopImmediatePropagation(), cancel()), true)

  let press = '' // the key press going on: what it moves is one step
  layer.addEventListener('keydown', (e) => {
    if (e.target !== layer || e.altKey || e.ctrlKey || e.metaKey || o.busy() || drag) return
    if (!picked().length) return
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!way && e.key !== 'Enter') return
    e.preventDefault() // the arrows step no Frame
    if (!hand.mayEdit()) return
    o.pause()
    if (!way) return type()
    if (!e.repeat) press = crypto.randomUUID()
    const far = e.shiftKey ? 10 : 1
    const hold = press
    inTurn(() => {
      const held = picked()
      if (!held.length) return
      const by = shifted(held.map((p) => p.box), way[0] * far, way[1] * far, size)
      const changes = changesOf(held, movedTo(by.dx, by.dy))
      if (Object.keys(changes).length) hand.save(held.length > 1 ? `Move ${held.length} Parts` : 'Move Part', changes, hold)
    })
  })

  // Words typed in place: the picture has them as they come, the field stands beside them.
  const field = pop.querySelector('textarea')!
  let typing: FilmPart | undefined
  const said = (text: string): EditChanges => ({ [editKey(typing!.file)]: { [typing!.id!]: { text } } })
  const words = wireWords(field, {
    show: (text) => typing && hand.show(said(text)),
    keep: (text) => {
      if (!typing) return
      const changes = said(text)
      inTurn(() => hand.save('Change words', changes))
    },
    drop: () => void hand.show(null),
    done: () => close(),
  })
  const close = () => {
    if (pop.hidden) return
    const inside = pop.contains(document.activeElement)
    typing = undefined
    pop.hidden = true
    if (inside) layer.focus({ preventScroll: true })
    draw()
  }
  const type = () => {
    const [one, more] = picked()
    const text = one && o.values(one.part)?.text
    if (more || text === undefined || !hand.mayEdit()) return
    typing = one.part
    words.set(text)
    pop.hidden = false
    const [view, frame, v] = [pop.parentElement!.getBoundingClientRect(), layer.getBoundingClientRect(), inView(one.box)]
    const [x, y] = [frame.left - view.left + v.x, frame.top - view.top + v.y]
    const [low, above] = [y + v.h + 10, y - 10 - pop.offsetHeight]
    const most = view.height - pop.offsetHeight - 6
    place(pop, { x: Math.max(6, Math.min(x + v.w / 2 - pop.offsetWidth / 2, view.width - pop.offsetWidth - 6)), y: low <= most ? low : above >= 6 ? above : most })
    field.focus()
    field.select()
    draw()
  }
  pop.addEventListener('submit', (e) => (e.preventDefault(), words.keep(), close()))
  pop.addEventListener('pointerdown', (e) => e.target !== field && e.preventDefault()) // its buttons take no focus, which would keep the words
  $('words-cancel').addEventListener('click', () => (words.drop(), close()))

  select.watch(() => {
    if (!mine) (deep = true), (under = undefined)
    draw()
  })
  new ResizeObserver(draw).observe(layer)

  return {
    /** Another Frame, other Parts or other values are on screen. */
    draw() {
      const any = o.parts().some((p) => p.box)
      layer.tabIndex = o.parts().some((p) => p.id && p.box) ? 0 : -1
      if (!drag && layer.hidden === any) layer.hidden = !any
      if (typing && !picked().length) (words.keep(), close())
      draw()
    },
    /** The words of this Part go past their box; undefined: of none. */
    past(part: FilmPart | undefined) {
      past = part && nameOf(part)
      $('words-past').hidden = !past
      draw()
    },
  }
}
export type StageEdit = ReturnType<typeof wireStageEdit>
