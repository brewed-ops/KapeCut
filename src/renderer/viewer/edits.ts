import type { PartEase } from './parts'
import type { Size } from './project'
// Plain JS without exports: a Scene loads the same file as a classic script. It puts kcParts on globalThis.
import '../../../skills/kapecut/kc-parts.js'

// The values the user changed by hand (ADR 0015): edits.json as the page holds it, and what a drag shows before it is saved.
// Nothing in here is checked value by value: kc-parts.js does that inside the Scene, for every reader alike.

/** One Part's values as they are at one moment, by the names a Scene gives kcParts. */
export type PartValues = { from?: number; to?: number; x?: number; y?: number; w?: number; h?: number; size?: number; turn?: number; opacity?: number; text?: string; color?: string; ease?: PartEase; zoom?: number; panx?: number; pany?: number; flip?: '' | 'x' | 'y' | 'xy'
  font?: string; weight?: number; caps?: boolean; align?: 'left' | 'center' | 'right'; form?: string; shape?: string; ground?: string; accent?: string; edge?: string; edgew?: number; shadow?: number; round?: number; in?: Way; out?: Way; inlen?: number; outlen?: number
  /** Of a clip over the film: seconds into its file at `from`. */
  start?: number }
/** How a thing over the film comes and goes (ADR 0031). */
export type Way = 'none' | 'fade' | 'pop' | 'up' | 'side' | 'typed' | 'words' | 'blur'
export type PointEase = 'even' | 'smooth' | PartEase
/** Seconds from the Part's own from, the value then, and how it is got to from the point before. */
export type Point = [t: number, value: number, ease?: PointEase]
export type Points = { points: Point[] }
/** The values that may have points over time (#106). */
export type MovingName = 'x' | 'y' | 'w' | 'h' | 'size' | 'turn' | 'opacity'
/** One Part's changed values. Only the changed ones are there. */
export type PartEdit = { [K in keyof PartValues]: PartValues[K] | (K extends MovingName ? Points : never) }
/** A Scene's edits, by Part id. */
export type SceneEdits = Record<string, PartEdit>
/** Edits by Scene file, as `scenes` in edits.json. */
export type Edits = Record<string, SceneEdits>
/** What one edit sets, by Scene file and Part id; null puts that value back to the Scene's own. */
export type EditChanges = Record<string, Record<string, { [K in keyof PartEdit]: PartEdit[K] | null }>>

type Rules = {
  EASES: Record<PartEase, (p: number) => number>
  POINT_EASES: Record<PointEase, (p: number) => number>
  POINTED: Record<MovingName, [min: number, max: number]>
  /** What a value may be, by its name: the test, and what it needs when that fails. */
  VALUES: ReadonlyMap<string, readonly [(value: unknown) => boolean, string]>
  drawOver(g: CanvasRenderingContext2D, k: number, values: object, t: number, picture?: CanvasImageSource): void
  /** A caption as a Scene has it, at Scene time t. */
  drawCaption(g: CanvasRenderingContext2D, k: number, values: object, t: number): void
  readEdits(text: string): { scenes: Edits; problems: string[] }
  /** A Part's own values with its edit over them: what a Scene has of it, points and all. */
  merge(own: PartEdit, edit: PartEdit, scene: { total: number; size: Size }): PartEdit
  /** Those values s seconds after its from. */
  valuesAt(values: PartEdit, s: number): PartValues
}
const rules = (globalThis as unknown as { kcParts: Rules }).kcParts
export const { EASES, POINT_EASES, POINTED, VALUES, readEdits, merge, valuesAt, drawOver, drawCaption } = rules

/** A Scene's path as edits.json has it: from the Project folder, without ./ or a doubled /. */
export const editKey = (file: string) => file.split('/').filter((p) => p && p !== '.').join('/')

/** The edits with these changes made, what they do not name kept as it is. A Part or Scene with no value left goes. */
export function withChanges(edits: Edits, changes: EditChanges): Edits {
  const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
  const put = (into: Record<string, unknown>, named: Record<string, unknown>, make: (was: Record<string, unknown>, change: any) => unknown) => {
    const next = { ...into }
    for (const [name, change] of Object.entries(named)) {
      const value = make(Object.hasOwn(into, name) && isObject(into[name]) ? into[name] : {}, change)
      if (value === null || (isObject(value) && !Object.keys(value).length)) delete next[name]
      else next[name] = value
    }
    return next
  }
  return put(edits, changes, (scene, parts) => put(scene, parts, (part, values) => put(part, values, (_was, value) => value))) as Edits
}

/** The open Project's edits. */
export function createEdits() {
  let saved: Edits = {}
  let draft: Edits | null = null
  let version = 0
  const at = (edits: Edits | null, file: string): SceneEdits => (edits && Object.hasOwn(edits, file) ? edits[file] : {})
  return {
    /** Takes edits.json's text ('' for no file) and returns what is wrong with it. A drag under way stays on top. */
    read(text: string) {
      const { scenes, problems } = readEdits(text)
      saved = scenes
      version++
      return problems
    },
    /** Makes an edit that is on its way to the file. A drag that showed it is over. */
    change(changes: EditChanges) {
      saved = withChanges(saved, changes)
      draft = null
      version++
    },
    /** Lays values over the saved ones until the next call; null takes them off. */
    preview: (next: Edits | null) => void (version++, (draft = next && structuredClone(next))),
    /** Another number after each of these. */
    version: () => version,
    /** A Scene's edits as they show now: a copy, as it goes to the Scene. */
    of(file: string): SceneEdits {
      const [below, above] = [at(saved, editKey(file)), at(draft, editKey(file))]
      const now = Object.entries(above).map(([id, values]) => [id, { ...(Object.hasOwn(below, id) ? below[id] : {}), ...values }])
      return structuredClone({ ...below, ...Object.fromEntries(now) })
    },
    /** A Scene's saved edits, without a drag's. */
    saved: (file: string): SceneEdits => structuredClone(at(saved, editKey(file))),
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
