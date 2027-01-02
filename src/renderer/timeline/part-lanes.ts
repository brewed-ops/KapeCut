import { $ } from '../dom'
import { menusChanged, provide } from '../menus/commands'
import type { FilmBeat } from '../viewer/events'
import { isCaption, isOver, laneOf } from '../over/over'
import { PART_LANES, type FilmPart } from '../viewer/parts'
import { frameAt, frameCount } from '../viewer/project-time'
import { wireMovesLane } from './moves-lane'
import { partRows } from './part-rows'

const CLEAR = 13 // px from an end of a clip to the middle of a point: a trim handle and half a point
const TINY = 2 * CLEAR + 12 // px: a clip narrower than this has no room for a press beside its points, so it gets theirs

/** What a row of the Timeline is called beside it. */
export const rowName = (lane: string) => ({ over: 'on top', scenes: 'clips' })[lane] ?? lane

/**
 * The Part Lanes (#72, ADR 0009): a row per kind of Part in #part-lanes, between the Scene strips and the Audio lanes,
 * with a clip per Part; Parts of a Lane that are on together get a row of it each (part-rows.ts). Shown once a Scene has
 * Parts, until the user hides them. An element with data-lane="<name>" gets its label at the Timeline's left from
 * timeline-ui.ts. Their styles are part-lanes.css.
 * Captions and what lies over the film have a row each above the clips (part-lanes.css), whatever the button says.
 * The moves Lane under them comes and goes with them; a film with beats but no Parts has it alone.
 * A clip of a Part that can be edited has an end to grab at either side; part-drag.ts moves it.
 * goTo: shows a clip's first Frame and picks it, from the keyboard. picked: whether it is. changed: the rows came or went, so the Timeline lays out anew.
 */
export function wirePartLanes(fps: number, { goTo, changed, picked }: { goTo(part: FilmPart, e: MouseEvent): void; changed(): void; picked(part: FilmPart): boolean }) {
  const [box, button] = [$('part-lanes'), $('part-lanes-toggle')]
  const moves = wireMovesLane()
  let parts: FilmPart[] = []
  let ghosts: FilmPart[] = [] // Parts of a page that is still being written (crew/unsaved-ui.ts): seen, and nothing else
  let beats: FilmBeat[] = []
  let open = true // the user's choice; with no Parts there is nothing to show either way
  let forced = false // a Replay build shows them whatever the choice
  let stale = false // the clips are drawn from an older list, or shown when they should not be
  // next: when the one after it in its row starts
  let clips: { part: FilmPart; key: string; el: HTMLElement; on: boolean; row: number; rows: number; next: number }[] = []
  const isGhost = ({ part }: { part: FilmPart }) => ghosts.includes(part)
  let clipOf = new Map<FilmPart, (typeof clips)[number]>()
  // While Parts are dragged each clip stays in its row, and each Lane as high as it is: nothing jumps under the pointer.
  let kept: { rows: Map<string, number>; lanes: Map<string, number> } | undefined
  /** What names a clip from one list to the next: its Strip and its Part. */
  const keysOf = (list: readonly FilmPart[]) => {
    const seen = new Map<string, number>()
    return list.map((p) => {
      const name = p.id ? `${p.scene} #${p.id}` : `${p.scene} ${p.lane} ${p.label}`
      const n = seen.get(name) ?? 0
      seen.set(name, n + 1)
      return p.id ? name : `${name} ${n}`
    })
  }
  const mark = () => {
    for (const { part, el } of clips) {
      if (isGhost({ part })) continue
      const on = !!part.id && picked(part)
      el.classList.toggle('picked', on)
      const says = [on && 'selected', part.edited && 'changed by hand'].filter(Boolean).join(', ')
      if (says) el.setAttribute('aria-description', says)
      else el.removeAttribute('aria-description')
    }
  }

  const draw = () => {
    stale = false
    const seen = open || forced
    moves.set(seen ? parts : [], seen ? beats : [])
    const all = ghosts.length ? [...parts, ...ghosts].sort((a, b) => a.start - b.start) : parts
    const placed = partRows(all)
    const keys = keysOf(all)
    const active = document.activeElement
    const focused = clips.find((c) => c.el.contains(active))?.key
    const onPoint = active instanceof HTMLElement ? active.dataset.n : undefined
    const own = (part: FilmPart) => isOver(part) || isCaption(part) // the user's: in sight also while the Parts of the clips are not
    clips = all.flatMap((part, i) => (seen || own(part) ? [{ part, i }] : [])).map(({ part, i }) => {
      const key = keys[i]
      // One that a drag brings into another Strip has no row yet: it waits in the first.
      const { row, rows } = kept ? { row: kept.rows.get(key) ?? 0, rows: kept.lanes.get(laneOf(part)) ?? 1 } : placed.get(part)!
      const el = Object.assign(document.createElement('button'), { title: `${part.label}, ${part.start.toFixed(2)}s to ${part.end.toFixed(2)}s${part.edited ? '\nChanged by hand. Edit > Put Part back takes that out' : ''}` })
      el.append(Object.assign(document.createElement('span'), { textContent: part.label })) // a Scene's own words: text, never markup
      if (ghosts.includes(part)) {
        el.className = 'unsaved'
        el.tabIndex = -1
        el.setAttribute('aria-disabled', 'true')
        el.setAttribute('aria-description', 'being written, not saved yet')
        el.style.setProperty('--row', String(row))
        return { part, key, el, on: false, row, rows, next: Infinity }
      }
      if (part.id) el.append(...(part.points ?? []).map(({ time }, n) => {
        const point = Object.assign(document.createElement('i'), { className: 'point', tabIndex: -1, title: 'Point: drag to move it in time, double-click or Delete to take it out' })
        point.dataset.n = String(n)
        point.setAttribute('aria-label', `Point ${n + 1} of ${part.points!.length}, at ${time.toFixed(2)}s`)
        return point
      }))
      if (part.id) el.append(...(['from', 'to'] as const).map((end) => Object.assign(document.createElement('i'), { className: end })))
      el.classList.toggle('editable', !!part.id)
      el.classList.toggle('edited', !!part.edited)
      el.addEventListener('click', (e) => e.detail === 0 && goTo(part, e)) // Enter; a press is the track's (partAt)
      // A press never takes the focus, so Space still plays; what had it lets go, as for a press anywhere on the track.
      el.addEventListener('mousedown', (e) => (e.preventDefault(), (document.activeElement as HTMLElement | null)?.blur()))
      el.style.setProperty('--row', String(row))
      return { part, key, el, on: false, row, rows, next: Infinity }
    })
    clipOf = new Map(clips.map((c) => [c.part, c]))
    const last = new Map<string, (typeof clips)[number]>()
    for (const c of clips) {
      const key = `${laneOf(c.part)} ${c.row}`
      const before = last.get(key)
      if (before && !kept) before.next = c.part.start
      last.set(key, c)
    }
    box.replaceChildren(
      ...(clips.length ? [...(all.some(isCaption) ? ['captions' as const] : []), ...(all.some(isOver) ? ['over' as const] : []), ...(seen && all.some((part) => !own(part)) ? PART_LANES : [])] : []).map((lane) => {
        const row = document.createElement('div')
        row.dataset.lane = lane
        const own = clips.filter((c) => laneOf(c.part) === lane)
        row.style.setProperty('--rows', String(kept?.lanes.get(lane) ?? own[0]?.rows ?? 1))
        row.append(...own.map((c) => c.el)) // in film order, so Tab goes by time
        return row
      }),
    )
    mark()
    const again = focused && clips.find((c) => c.key === focused)?.el
    if (again) (again.querySelector<HTMLElement>(`.point[data-n="${onPoint}"]`) ?? again).focus({ preventScroll: true })
  }
  const any = () => parts.length + beats.length > 0
  const show = () => {
    stale = true
    button.hidden = !any()
    button.setAttribute('aria-pressed', String(open))
    menusChanged()
  }
  const toggle = () => ((open = !open), show(), changed())
  button.addEventListener('click', toggle)
  provide({ 'part-lanes': { run: toggle, enabled: any, checked: () => open && any() } })

  const lanes = {
    /** The film's Parts and beats, new after a reload; drawn on the next layout. */
    set(next: FilmPart[], hits: FilmBeat[]) {
      ;[parts, beats] = [next, hits]
      show()
    },
    /** Parts are being dragged, or no more. */
    hold(on: boolean) {
      kept = on ? { rows: new Map(clips.map((c) => [c.key, c.row])), lanes: new Map(clips.map((c) => [laneOf(c.part), c.rows])) } : undefined
      stale = true
    },
    /** Another selection. */
    mark,
    clips: () => clips.filter((c) => !isGhost(c)),
    /** Parts that are being written, beside the film's own; drawn on the next layout. */
    unsaved(next: FilmPart[]) {
      ghosts = next
      stale = true
    },
    ghosts: () => clips.filter(isGhost),
    /** Which point of its clip a press is on, or has the focus. */
    pointAt(target: Element | null) {
      const point = target?.closest<HTMLElement>('#part-lanes .point')
      return point ? Number(point.dataset.n) : undefined
    },
    focusPoint: (part: FilmPart, n: number) => clips.find((c) => c.part.id === part.id && c.part.file === part.file && c.part.scene === part.scene)?.el.querySelector<HTMLElement>(`.point[data-n="${n}"]`)?.focus({ preventScroll: true }),
    /** The end of a clip a press is on, if it is on one. */
    endAt: (target: Element) => (['from', 'to'] as const).find((end) => target.matches(`#part-lanes i.${end}`)),
    /** Whether they show, so a drag may catch on them. */
    shown: () => open || forced,
    /** A Replay build shows every Lane, then gives the user's choice back; drawn on the next layout. */
    force(on: boolean) {
      if (!open) stale = true
      forced = on
    },
    /** The Timeline is laid out: Project time t is t * px from the track's left. */
    layout(px: number) {
      if (stale) draw()
      moves.layout(px)
      for (const { part, el, next } of clips) {
        el.style.left = `${part.start * px}px`
        // A gap before the next one, and never so short that it is gone, unless the next one needs the room
        const width = Math.max(0, Math.min(Math.max(3, (part.end - part.start) * px - 2), (next - part.start) * px))
        el.style.width = `${width}px`
        el.classList.toggle('tiny', width < TINY)
        // One at an end stands clear of the handle that trims there.
        el.querySelectorAll<HTMLElement>('.point').forEach((point, n) => (point.style.left = `${Math.min(Math.max(CLEAR, (part.points![n].time - part.start) * px), Math.max(width / 2, width - CLEAR))}px`))
      }
    },
    /** Project time t of a film `duration` s long is on screen; called on every draw. The clips on now brighten. */
    at(t: number, duration: number) {
      moves.at(t)
      const frame = Math.min(frameAt(t, fps), frameCount(duration, fps) - 1)
      for (const c of clips) if (c.part.points?.length) c.el.querySelectorAll('.point').forEach((point, n) => point.classList.toggle('here', Math.abs(c.part.points![n].time - t) < 0.49 / fps))
      for (const c of clips) {
        const on = c.part.firstFrame <= frame && frame < c.part.endFrame
        if (on === c.on) continue
        c.on = on
        if (on) c.el.setAttribute('aria-current', 'true')
        else c.el.removeAttribute('aria-current')
      }
    },
    /** The Part whose clip is at a point, by the element there: a press's target. No clip lies on another. */
    partAt: (target: EventTarget | null) => clips.find((c) => !isGhost(c) && c.el.contains(target as Node | null))?.part,
    /** The same as a box, for one that is not saved yet too. */
    ghostBox(part: FilmPart) {
      const b = lanes.clipBox(part)
      return b && { l: b.left, r: b.right, t: b.top, b: b.bottom }
    },
    /** Where a Part's clip is in the window, as high as its row; it may be scrolled away. undefined while it has none. */
    clipBox(part: FilmPart) {
      const clip = clipOf.get(part)
      const lane = clip?.el.parentElement?.getBoundingClientRect()
      if (!clip || !lane) return
      const { left, right } = clip.el.getBoundingClientRect() // its height is not asked: a Replay build stretches it
      const high = lane.height / clip.rows
      return { left, right, top: lane.top + clip.row * high, bottom: lane.top + (clip.row + 1) * high }
    },
  }
  return lanes
}
export type PartLanes = ReturnType<typeof wirePartLanes>
