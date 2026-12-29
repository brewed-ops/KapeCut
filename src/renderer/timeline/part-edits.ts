import { $ } from '../dom'
import { runCommand } from '../menus/commands'
import { editKey, VALUES, type EditChanges, type Edits, type SceneEdits } from '../viewer/edits'
import type { FilmPart } from '../viewer/parts'
import type { SceneLayout } from '../viewer/scene-layout'
import { nudged, partMove, type HeldPart, type PartEnd } from './part-times'

/** What a Part is called in the selection and by snapping: one name, however many Strips show it. */
export const partName = (part: { file: string; id?: string }) => `${editKey(part.file)} ${part.id}`

/**
 * The Parts as things to edit by hand (#102, ADR 0015): the Timeline's drags (part-drag.ts) and the commands (select-ui.ts) both
 * change them through here. show() is a change under way, on the Stage and the clips at once; save() keeps it, as one step
 * for Undo. A Part with an `id` can be edited, any other cannot, and locked() says so.
 */
export function wirePartEdits(o: {
  fps: number
  /** Every Part of the film, as it shows now. */
  film(): readonly FilmPart[]
  /** A Part's times as its Scene has them, not cut to the Scene. */
  times(part: FilmPart): { from: number; to: number } | undefined
  clock: SceneLayout['clock']
  /** How many Strips in the film show this Scene. */
  strips(file: string): number
  /** The saved edits of a Scene. */
  saved(file: string): SceneEdits
  /** Shows values that are not saved; null takes them off. */
  show(edits: Edits | null): void
  save(name: string, changes: EditChanges, hold?: string): void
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
  prompt.addEventListener('click', () => (runCommand('editable-prompt'), hush()))

  // The same list while it names the same Parts, so the selection knows when it is another one.
  let names: string[] = []
  const list = () => {
    const now = [...new Set(o.film().filter((p) => p.id).map(partName))]
    if (now.length !== names.length || now.some((n, i) => n !== names[i])) names = now
    return names
  }
  const clips = (at: number) => o.film().filter((p) => p.id && partName(p) === list()[at])
  /** A Part as it is moved: in Strip `scene` when that shows it, else in the first where time passes. */
  const hold = (at: number, scene?: number): HeldPart | undefined => {
    const all = clips(at)
    const part = all.find((p) => p.scene === scene) ?? all.find((p) => o.clock(p.scene)) ?? all[0]
    const [times, clock] = [part && o.times(part), part && o.clock(part.scene)]
    return times && clock && { file: editKey(part.file), id: part.id!, ...times, clock }
  }
  const mayEdit = () => !o.paused() || (o.say('Change the Parts once the Export is done'), false)
  const inAll = (changes: EditChanges) => {
    const file = Object.keys(changes).find((f) => o.strips(f) > 1)
    if (file) tell(`${file} is in the film ${o.strips(file)} times. This changes all of them.`)
  }
  const still = () => o.say('The Scene holds one moment here, so no time passes in which to move a Part')
  const save = (name: string, changes: EditChanges, key?: string) => (o.save(name, changes, key), inAll(changes))

  return {
    list,
    at: (part: FilmPart) => (part.id ? list().indexOf(partName(part)) : -1),
    /** Begins a move of the Parts at `places` by the clip that was grabbed, or of one end of it. undefined: not now, and why is said. */
    grab(part: FilmPart, places: readonly number[], end?: PartEnd) {
      if (!mayEdit()) return
      const own = list().indexOf(partName(part))
      const held = [own, ...(end ? [] : places.filter((at) => at !== own))].map((at) => hold(at, part.scene))
      if (held.some((p) => !p)) return void still()
      return partMove(held as HeldPart[], end, o.fps)
    },
    show(changes: EditChanges | null) {
      o.show(changes as Edits | null) // a move sets values, it puts none back
      if (changes) inAll(changes)
    },
    save,
    /** False while an Export runs, and why is said. */
    mayEdit,
    /** Moves the Parts at `places` by whole Frames. */
    nudge(places: readonly number[], frames: number, name: string, key?: string) {
      if (!mayEdit()) return
      const held = places.map((at) => hold(at))
      if (held.some((p) => !p)) return still()
      const changes = nudged(held as HeldPart[], frames, o.fps)
      if (Object.keys(changes).length) save(name, changes, key)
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
    locked: (part: FilmPart) => tell(`"${part.label}" cannot be moved by hand yet. Copy this prompt for your Agent to change that.`, true),
    hush,
    say: o.say,
  }
}
export type PartEdits = ReturnType<typeof wirePartEdits>
