import type { PartEase } from './parts'
// Plain JS without exports: a Scene loads the same file as a classic script. It puts kcParts on globalThis.
import '../../../skills/kapecut/kc-parts.js'

// The values the user changed by hand (ADR 0015): edits.json as the page holds it, and what a drag shows before it is saved.
// Nothing in here is checked value by value: kc-parts.js does that inside the Scene, for every reader alike.

/** One Part's changed values, by the names a Scene gives kcParts. Only the changed ones are there. */
export type PartEdit = { from?: number; to?: number; x?: number; y?: number; w?: number; h?: number; size?: number; text?: string; color?: string; ease?: PartEase }
/** A Scene's edits, by Part id. */
export type SceneEdits = Record<string, PartEdit>
/** Edits by Scene file, as `scenes` in edits.json. */
export type Edits = Record<string, SceneEdits>

const rules = (globalThis as unknown as { kcParts: { EASES: Record<PartEase, (p: number) => number>; readEdits(text: string): { scenes: Edits; problems: string[] } } }).kcParts
export const { EASES, readEdits } = rules

/** A Scene's path as edits.json has it: from the Project folder, without ./ or a doubled /. */
export const editKey = (file: string) => file.split('/').filter((p) => p && p !== '.').join('/')

/** The open Project's edits. */
export function createEdits() {
  let saved: Edits = {}
  let draft: Edits | null = null
  const at = (edits: Edits | null, file: string): SceneEdits => (edits && Object.hasOwn(edits, file) ? edits[file] : {})
  return {
    /** Takes edits.json's text ('' for no file) and returns what is wrong with it. A drag under way stays on top. */
    read(text: string) {
      const { scenes, problems } = readEdits(text)
      saved = scenes
      return problems
    },
    /** Lays values over the saved ones until the next call; null takes them off. */
    preview: (next: Edits | null) => void (draft = next && structuredClone(next)),
    /** A Scene's edits as they show now: a copy, as it goes to the Scene. */
    of(file: string): SceneEdits {
      const [below, above] = [at(saved, editKey(file)), at(draft, editKey(file))]
      const now = Object.entries(above).map(([id, values]) => [id, { ...(Object.hasOwn(below, id) ? below[id] : {}), ...values }])
      return structuredClone({ ...below, ...Object.fromEntries(now) })
    },
    /** The saved edits that change nothing, as their Part or Scene is not in the film. scenes: the film's, with the ids each has; none for one that did not open, whose edits say nothing yet. */
    left: (scenes: { file: string; ids?: string[] }[]) =>
      Object.entries(saved).flatMap(([file, parts]) => {
        const pages = scenes.filter((s) => editKey(s.file) === file)
        if (pages.some((s) => !s.ids)) return []
        const ids = pages.flatMap((s) => s.ids)
        return Object.keys(parts).filter((id) => !ids.includes(id)).map((id) => `"${id}" in ${file}`)
      }),
  }
}
