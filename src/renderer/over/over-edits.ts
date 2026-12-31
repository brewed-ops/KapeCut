import { logoEntry } from '../brand/in-film'
import type { PlatformId } from '../zone/zone'
import type { FilmPart } from '../viewer/parts'
import type { SceneEdits } from '../viewer/edits'
import type { CutOut } from '../cut-out/cut-out'
import type { Audio, Size } from '../viewer/project'
import { entryOf, pictureEntry, type Look } from './looks'
import { freshId, isOver, withHand, type OverEntry, type OverItem, type OverKind } from './over'
import type { OverActions } from './over-controls'

/** Puts things over the film and takes them out (ADR 0031): each is one edit of project.json's `over`, so one step for Undo. What is changed of one after is a hand edit like that of any Part. */
export function wireOverEdits(o: {
  size: Size
  platforms(): readonly PlatformId[]
  entries(): readonly OverEntry[]
  items(): OverItem[]
  /** The hand edits of all there ever were: a name is not used twice, or a new one would get the changes of one that went. */
  saved(): SceneEdits
  /** Project time on screen, on a Frame, and how long the film is. */
  time(): number
  duration(): number
  /** sounds: put into the film in the same step. */
  edit(name: string, over: OverEntry[], sounds?: Audio[]): void
  /** Picks these and shows their controls. */
  pick(ids: string[]): void
  paused(): boolean
  say(text: string): void
}) {
  const fresh = (kind: OverKind, more: string[] = []) => freshId(kind, [...o.entries().map((e) => e.id), ...Object.keys(o.saved()), ...more])
  const put = (name: string, over: OverEntry[], ids: string[], sounds?: Audio[]) => {
    if (o.paused()) return o.say('Change the film once the Export is done')
    o.edit(name, over, sounds)
    o.pick(ids)
  }
  const idsOf = (parts: readonly FilmPart[]) => [...new Set(parts.filter(isOver).map((p) => p.id!))]
  const remove = (parts: readonly FilmPart[]) => {
    const ids = idsOf(parts)
    put(ids.length > 1 ? `Remove ${ids.length} things` : 'Remove', o.entries().filter((e) => !ids.includes(e.id)), [])
  }
  /** A second one of each, a little lower and to the right, with all that was changed of the first in it. */
  const duplicate = (parts: readonly FilmPart[]) => {
    const now = withHand(o.items().filter((i) => idsOf(parts).includes(i.id)), o.saved(), o.size)
    const made: OverEntry[] = []
    const by = Math.round(Math.min(o.size.w, o.size.h) * 0.03)
    for (const item of now) {
      const { lane: _, ...entry } = item
      made.push({ ...entry, id: fresh(item.kind, made.map((m) => m.id)), ...(typeof item.x === 'number' && typeof item.y === 'number' && { x: item.x + by, y: item.y + by }) })
    }
    put('Duplicate', [...o.entries(), ...made], made.map((m) => m.id))
  }
  const actions: OverActions = {
    duration: o.duration,
    duplicate: (part) => duplicate([part]),
    remove: (part) => remove([part]),
    order(part, way) {
      const all = [...o.entries()]
      const at = all.findIndex((e) => e.id === part.id)
      const to = way === 'front' ? all.length - 1 : way === 'forward' ? at + 1 : at - 1
      if (at < 0 || to === at || to < 0 || to >= all.length) return o.say(way === 'back' ? 'It is under all the others already' : 'It is in front already')
      all.splice(to, 0, ...all.splice(at, 1))
      put(way === 'back' ? 'Move back' : 'Move to front', all, [part.id!])
    },
  }
  return {
    actions,
    /** Shows the speaker of a clip alone, or the clip with its background again (ADR 0033). All else of it stays. */
    cut(id: string, cut?: Omit<CutOut, 'of'>) {
      put(cut ? 'Cut out the speaker' : 'Put the background back', o.entries().map((e) => {
        if (e.id !== id) return e
        const { cut: _, ...clip } = e
        return cut ? { ...clip, cut } : clip
      }), [id])
    },
    remove,
    duplicate,
    look(look: Look) {
      const id = fresh(look.kind)
      put(`Add ${look.kind === 'words' ? 'words' : 'shape'}`, [...o.entries(), entryOf(look, o.size, o.time(), o.duration(), id)], [id])
    },
    /** The Brand's logo over the whole film, inside the Safe zone (ADR 0041). */
    logo(file: { file: string; width: number; height: number }) {
      const id = fresh('picture')
      put('Add logo', [...o.entries(), logoEntry(file, o.size, o.platforms(), o.duration(), id)], [id])
      return ''
    },
    /** Photos, logos and clips, each on its own; a clip's voice comes along as a sound of its own, under the film where the clip is. `at`: where on the Stage the first one's middle is to be. */
    pictures(files: { file: string; width: number; height: number; seconds: number; voice?: string | null }[], at?: { x: number; y: number }) {
      const made: OverEntry[] = []
      const sounds: Audio[] = []
      for (const { voice, ...file } of files) {
        const entry = pictureEntry(file, o.size, o.time(), o.duration(), fresh(file.seconds ? 'clip' : 'picture', made.map((m) => m.id)))
        const step = made.length * Math.round(o.size.w * 0.04)
        made.push({ ...entry, ...(at && { x: Math.round(at.x - (entry.w as number) / 2) + step, y: Math.round(at.y - (entry.h as number) / 2) + step }) })
        const [from, to] = [Number(entry.from ?? 0), Number(entry.to ?? o.duration())]
        if (voice) sounds.push({ file: voice, start: from, volume: 1, soft: true, ...(to - from < file.seconds - 0.001 && { to: to - from }) })
      }
      if (made.length) put(made.length > 1 ? `Add ${made.length} pictures` : `Add ${made[0].kind}`, [...o.entries(), ...made], made.map((m) => m.id), sounds)
      return sounds.length ? 'Its sound lies under it on the Timeline. Pick both to move them together' : ''
    },
  }
}
export type OverEdits = ReturnType<typeof wireOverEdits>
