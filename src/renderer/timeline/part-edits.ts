import { isOurs, onOurs } from '../agent/ours'
import { $ } from '../dom'
import { runCommand } from '../menus/commands'
import { editKey, POINTED, VALUES, type EditChanges, type Edits, type MovingName, type PartEdit, type SceneEdits } from '../viewer/edits'
import type { FilmPart } from '../viewer/parts'
import type { SceneLayout } from '../viewer/scene-layout'
import { kindsOf, pointAdded, pointNear, pointRemoved, pointTimes, setAt, type PointKind } from './point-edits'
import { nudged, partMove, type HeldPart, type PartEnd } from './part-times'

/** What a Part is called in the selection and by snapping: one name, however many Strips show it. */
export const partName = (part: { file: string; id?: string }) => `${editKey(part.file)} ${part.id}`

/**
 * The Parts as things to edit by hand (#102, ADR 0015): the Timeline's drags (part-drag.ts) and the commands (select-ui.ts) both
 * change them through here. show() is a change under way, on the Stage and the clips at once; save() keeps it, as one step
 * for Undo. A Part with an `id` can be edited, any other cannot, and locked() says so.
 * A number for a value that has points (#106) is for the moment at the playhead, whoever sends it: the point there moves, or a new one
 * is put there.
 */
export function wirePartEdits(o: {
  fps: number
  /** Every Part of the film, as it shows now. */
  film(): readonly FilmPart[]
  /** A Part's times as its Scene has them, not cut to the Scene. */
  times(part: FilmPart): { from: number; to: number } | undefined
  clock: SceneLayout['clock']
  /** How fast a clip over the film plays; undefined for any other Part. */
  speed(part: FilmPart): number | undefined
  /** How many Strips in the film show this Scene. */
  strips(file: string): number
  /** A Part's saved values, points and all, by Scene file and id. */
  values(file: string, id: string): PartEdit | undefined
  /** The Scene time at the playhead while that is on this Scene, and how much of it is half a Frame of film. */
  here(file: string): { time: number; near: number } | undefined
  seek(t: number): void
  /** The saved edits of a Scene. */
  saved(file: string): SceneEdits
  /** Shows values that are not saved; null takes them off. */
  show(edits: Edits | null): void
  save(name: string, changes: EditChanges, hold?: string): void
  /** Whether this Part shows a clip whose voice is in the film (ADR 0017). */
  voiced(file: string, id: string): boolean
  /** True while an Export runs. */
  paused(): boolean
  /** Says why something did not happen, until the next message. */
  say(text: string): void
}) {
  const [note, text, prompt] = ['part-note', 'part-note-text', 'part-note-prompt'].map($)
  let timer: ReturnType<typeof setTimeout> | undefined
  const hush = () => (clearTimeout(timer), (note.hidden = true))
  const tell = (line: string, offer = false) => {
    clearTimeout(timer)
    note.hidden = false
    prompt.hidden = !offer
    if (text.textContent !== line) text.textContent = line
    if (!offer) timer = setTimeout(hush, 6000) // one with a button stays until the next press on the Timeline
  }
  onOurs(() => (prompt.textContent = isOurs() ? 'Ask your AI' : 'Copy prompt'))
  prompt.addEventListener('click', () => (runCommand('editable-prompt'), hush()))

  // The same list while it names the same Parts, so the selection knows when it is another one.
  // Worked out once for each film: it is asked for every Part, on every picture (#108).
  let names: string[] = []
  let of: readonly FilmPart[] | undefined
  let places = new Map<FilmPart, number>()
  const list = () => {
    const film = o.film()
    if (film === of) return names
    of = film
    const first = new Map<string, number>()
    places = new Map()
    for (const p of film) {
      if (!p.id) continue
      const name = partName(p)
      if (!first.has(name)) first.set(name, first.size)
      places.set(p, first.get(name)!)
    }
    const now = [...first.keys()]
    if (now.length !== names.length || now.some((n, i) => n !== names[i])) names = now
    return names
  }
  const placeOf = (part: FilmPart) => (part.id ? (list(), places.get(part) ?? names.indexOf(partName(part))) : -1) // one of an older film is found by its name
  const clips = (at: number) => o.film().filter((p) => p.id && placeOf(p) === at)
  /** A Part as it is moved: in Strip `scene` when that shows it, else in the first where time passes. */
  const hold = (at: number, scene?: number): HeldPart | undefined => {
    const all = clips(at)
    const part = all.find((p) => p.scene === scene) ?? all.find((p) => o.clock(p.scene)) ?? all[0]
    const [times, clock] = [part && o.times(part), part && o.clock(part.scene)]
    return times && clock && { file: editKey(part.file), id: part.id!, ...times, moving: o.values(editKey(part.file), part.id!), speed: o.speed(part), clock }
  }
  const mayEdit = () => !o.paused() || (o.say('Change the Parts once the Export is done'), false)
  /** Its times are its voice's too, which only goes with the Scene: says so. */
  const stays = (id: string) => (o.say(`"${id}" shows a clip with its voice, so it stays at its time. Trim or move its Scene, and both come along`), true)
  const voiced = (places: readonly number[]) => {
    const part = places.map((at) => clips(at)[0]).find((p) => p && o.voiced(editKey(p.file), p.id!))
    return !!part && stays(part.id!)
  }
  const inAll = (changes: EditChanges) => {
    const file = Object.keys(changes).find((f) => o.strips(f) > 1)
    if (file) tell(`${file} is in the film ${o.strips(file)} times. This changes all of them.`)
  }
  const still = () => o.say('The Scene holds one moment here, so no time passes in which to move a Part')
  /** Where the playhead is in a Part, in seconds from its start; on: it is there then. near: half a Frame, so a point that close is the one here. */
  const momentOf = (file: string, id: string) => {
    const [values, here] = [o.values(file, id), o.here(file)]
    if (!values || !here) return { s: 0, near: 0, on: false }
    const s = here.time - values.from!
    return { s, near: here.near, on: s > -1e-6 && s < values.to! - values.from! + 1e-6 }
  }
  /** The changes as they are kept: a number for a value with points is for the moment at the playhead. undefined: it is on no such moment, and that is said. */
  const here = (changes: EditChanges): EditChanges | undefined => {
    const next: EditChanges = {}
    for (const [file, parts] of Object.entries(changes)) {
      next[file] = {}
      for (const [id, given] of Object.entries(parts)) {
        const numbers = Object.fromEntries(Object.entries(given).filter(([name, v]) => name in POINTED && typeof v === 'number')) as Partial<Record<MovingName, number>>
        const values = o.values(file, id)
        next[file][id] = given
        if (!values || !Object.keys(numbers).length) continue
        const { s, near, on } = momentOf(file, id)
        const set = setAt(values, numbers, s, near)
        if (!on && Object.values(set).some((v) => typeof v === 'object')) return void o.say('This Part has points, so a change is for one moment of it. Put the playhead on the Part, then try again')
        if (Object.entries(set).some(([name, v]) => !VALUES.get(name)![0](v))) return void o.say('This Part has as many points as it can have. Take one out first')
        next[file][id] = { ...given, ...set }
      }
    }
    return next
  }
  const keep = (name: string, changes: EditChanges, key?: string) => {
    if (!mayEdit()) return o.show(null) // an Export began in the middle of a drag
    // A time typed in the Motion panel comes here only. One put back is as the Scene has it, where the voice is too.
    for (const [file, parts] of Object.entries(changes)) for (const [id, v] of Object.entries(parts)) if ((typeof v.from === 'number' || typeof v.to === 'number') && o.voiced(file, id)) return stays(id), o.show(null)
    o.save(name, changes, key)
    inAll(changes)
  }
  const save = (name: string, given: EditChanges, key?: string) => {
    const changes = here(given)
    if (changes) keep(name, changes, key)
    else o.show(null)
  }
  const changeOf = (part: FilmPart, values: EditChanges[string][string]): EditChanges => ({ [editKey(part.file)]: { [part.id!]: values } })
  /** Takes the point at t out. The number that the last one leaves is for the whole Part, so it is kept as it is. */
  const removePoint = (part: FilmPart, t: number, kind?: PointKind) => {
    const values = o.values(editKey(part.file), part.id!)
    if (values && mayEdit()) keep('Remove point', changeOf(part, pointRemoved(values, t, kind)))
  }
  /** Puts a point at the playhead, or takes the one there out. No kind: of all that has points, else of the first the Part gives. */
  const togglePoint = (part: FilmPart, kind?: PointKind) => {
    const values = o.values(editKey(part.file), part.id!)
    if (!values || !mayEdit()) return
    const { s, near, on } = momentOf(editKey(part.file), part.id!)
    if (!on) return o.say('Put the playhead on this Part, then try again')
    const t = pointNear(values, s, near, kind)
    if (t !== undefined) return removePoint(part, t, kind)
    const given = kindsOf(values)
    if (!given.length) return o.say('Its Scene gives this Part no place, size, turn or opacity, so there is nothing to put a point on')
    const moving = given.filter((k) => pointTimes(values, k).length)
    const kinds = kind ? [kind] : moving.length ? moving : [given[0]]
    // Beside a point of another kind it is at that very time, so both are one dot.
    const at = pointNear(values, s, near) ?? s
    save('Add point', changeOf(part, Object.assign({}, ...kinds.map((k) => pointAdded(values, k, at, near)))))
  }

  return {
    list,
    at: placeOf,
    /** The Parts at `places` as a sound's drag takes them along. undefined: not now, and why is said. */
    grabAll(places: readonly number[]) {
      if (!mayEdit() || voiced(places)) return
      const held = places.map((at) => hold(at))
      return held.some((p) => !p) ? void still() : partMove(held as HeldPart[], undefined, o.fps)
    },
    /** Begins a move of the Parts at `places` by the clip that was grabbed, or of one end of it. undefined: not now, and why is said. */
    grab(part: FilmPart, places: readonly number[], end?: PartEnd) {
      if (!mayEdit()) return
      const own = placeOf(part)
      if (voiced([own, ...(end ? [] : places)])) return
      const held = [own, ...(end ? [] : places.filter((at) => at !== own))].map((at) => hold(at, part.scene))
      if (held.some((p) => !p)) return void still()
      return partMove(held as HeldPart[], end, o.fps)
    },
    show(given: EditChanges | null) {
      const changes = given && here(given)
      o.show((changes ?? null) as Edits | null) // a move sets values, it puts none back
      if (changes) inAll(changes)
    },
    save,
    /** As save, but a number is for the whole Part, also where the value had points: they go. */
    put: keep,
    change: changeOf,
    clock: o.clock,
    /** A Part's values without a change under way, points and all. */
    values: (part: FilmPart) => o.values(editKey(part.file), part.id!),
    moment: (part: FilmPart) => momentOf(editKey(part.file), part.id!),
    togglePoint,
    removePoint,
    /** The same for the Part at this place of the list. */
    togglePointAt: (at: number) => clips(at)[0] && togglePoint(clips(at)[0]),
    /** Shows the Frame of a point, in this clip or in another of the same Part. */
    goToPoint(part: FilmPart, t: number) {
      const all = clips(placeOf(part)).sort((a, b) => Number(b.scene === part.scene) - Number(a.scene === part.scene))
      const point = all.flatMap((p) => p.points ?? []).find((p) => Math.abs(p.t - t) < 1e-6)
      if (point) o.seek(point.time)
      else o.say('This point is not on screen: that moment is cut off. Pull the end of the Part or its Scene out to see it')
    },
    /** False while an Export runs, and why is said. */
    mayEdit,
    /** Moves the Parts at `places` by whole Frames. */
    nudge(places: readonly number[], frames: number, name: string, key?: string) {
      if (!mayEdit() || voiced(places)) return
      const held = places.map((at) => hold(at))
      if (held.some((p) => !p)) return still()
      const changes = nudged(held as HeldPart[], frames, o.fps)
      if (Object.keys(changes).length) save(name, changes, key)
    },
    /** Has the Parts at `places` start or end at Project time t, those that can. False: none of them. */
    trim(places: readonly number[], edge: 'start' | 'end', t: number) {
      if (!mayEdit() || voiced(places)) return true // why is said
      const changes: EditChanges = {}
      let n = 0
      for (const at of places) {
        // In the Strip at t, when that shows it.
        const part = clips(at).find((p) => { const c = o.clock(p.scene); return !!c && t > c.start - 1e-6 && t < c.end + 1e-6 })
        const held = part && hold(at, part.scene)
        if (!held) continue
        const move = partMove([held], edge === 'start' ? 'from' : 'to', o.fps)
        const by = t - move.edges(0)[0]
        if (Math.abs(by) < 1e-6 || !move.fits(by)) continue
        for (const [file, values] of Object.entries(move.changes(by))) changes[file] = { ...changes[file], ...values }
        n++
      }
      if (n) save(n > 1 ? `Trim ${n} Parts` : 'Trim Part', changes)
      return n > 0
    },
    /** Those of `places` the user changed. */
    edited: (places: readonly number[]) => places.filter((at) => clips(at).some((p) => p.edited)),
    /** Takes out every value the user set of these Parts, so that they are as their Scene has them. */
    putBack(places: readonly number[], name: string) {
      if (!mayEdit()) return
      const changes: EditChanges = {}
      for (const at of places) {
        const [part] = clips(at)
        const file = editKey(part.file)
        const values = Object.keys(o.saved(file)[part.id!] ?? {}).filter((v) => VALUES.has(v))
        if (values.length) changes[file] = { ...changes[file], [part.id!]: Object.fromEntries(values.map((v) => [v, null])) }
      }
      if (Object.keys(changes).length) save(name, changes)
    },
    /** A Part nobody can edit was grabbed: says so, with the prompt that changes it. */
    locked: (part: FilmPart) => tell(`"${part.label}" cannot be moved by hand yet. Your AI can change that.`, true),
    hush,
    say: o.say,
  }
}
export type PartEdits = ReturnType<typeof wirePartEdits>
