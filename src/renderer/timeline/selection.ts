/**
 * What is picked on the Timeline (#94), one selection for every kind of thing on it. A thing is its place in its own list:
 * a Strip its index in project.json's `scenes`, a sound its index in `audio`, a Part its index in the film's Parts that can
 * be edited, by name (part-edits.ts). A new kind is one more word in KINDS and
 * its list in Lists; what a kind can do is up to the commands (select-ui.ts), which ask for the kinds they know.
 */
export const KINDS = ['strip', 'sound', 'part'] as const
export type Kind = (typeof KINDS)[number]
export type Thing = { kind: Kind; at: number }
/** Per kind the places picked, in order. anchor: where a Shift+click counts from. */
export type Selection = Readonly<Record<Kind, readonly number[]>> & { readonly anchor?: Thing }
/** The lists the places are in, as project.json (or for Parts the Scenes) has them. */
export type Lists = Readonly<Record<Kind, readonly unknown[]>>

export const NONE: Selection = { strip: [], sound: [], part: [] }
export const has = (s: Selection, kind: Kind, at: number) => s[kind].includes(at)
export const count = (s: Selection) => KINDS.reduce((n, kind) => n + s[kind].length, 0)
const sorted = (places: Iterable<number>) => [...new Set(places)].sort((a, b) => a - b)

export const only = (kind: Kind, at: number): Selection => ({ ...NONE, [kind]: [at], anchor: { kind, at } })
export const toggled = (s: Selection, kind: Kind, at: number): Selection => ({
  ...s,
  [kind]: has(s, kind, at) ? s[kind].filter((i) => i !== at) : sorted([...s[kind], at]),
  anchor: { kind, at },
})
/** All from the one clicked last to this one, in place of what was picked of its kind. Another kind has no way between: only this one is added. */
export function upTo(s: Selection, kind: Kind, at: number): Selection {
  if (s.anchor?.kind !== kind) return { ...s, [kind]: sorted([...s[kind], at]), anchor: { kind, at } }
  const [a, b] = sorted([s.anchor.at, at])
  return { ...s, [kind]: Array.from({ length: (b ?? a) - a + 1 }, (_, i) => a + i) }
}
export const all = (lists: Lists): Selection => ({ strip: [...lists.strip.keys()], sound: [...lists.sound.keys()], part: [...lists.part.keys()] })
export function joined(s: Selection, things: Iterable<Thing>): Selection {
  const more = [...things]
  return { ...s, ...Object.fromEntries(KINDS.map((kind) => [kind, sorted([...s[kind], ...more.filter((t) => t.kind === kind).map((t) => t.at)])])) }
}

const nameOf = (entry: unknown) => (typeof entry === 'string' ? entry : (entry as { file?: string; id?: string } | null)?.file ?? (entry as { id?: string } | null)?.id)

/** Where the thing at `at` is in the list as it is now; undefined when it is gone, or cannot be told from one like it. */
export function placeIn(before: readonly unknown[], after: readonly unknown[], at: number) {
  // The n-th of those that look the same is still the n-th, as long as there are as many.
  const nth = (key: (entry: unknown) => unknown) => {
    const [was, is] = [before, after].map((list) => list.flatMap((entry, i) => (key(entry) === key(before[at]) ? [i] : [])))
    return was.length === is.length ? is[was.indexOf(at)] : undefined
  }
  const whole = nth((entry) => JSON.stringify(entry))
  if (whole !== undefined) return whole
  // Changed itself: the same files in the same order, or as many of its own.
  if (before.length === after.length && before.every((entry, i) => nameOf(entry) === nameOf(after[i]))) return at
  return nth(nameOf)
}

/**
 * The selection after the lists changed under it: the Agent saved others, or an undo. Each thing stays picked wherever it
 * went. One that is gone, or that has a twin come or go so nobody can say which it was, is dropped: a command never
 * works on something the user did not pick.
 */
export function follow(s: Selection, before: Lists, after: Lists): Selection {
  const place = ({ kind, at }: Thing) => (before[kind] === after[kind] ? at : placeIn(before[kind], after[kind], at))
  const next = Object.fromEntries(KINDS.map((kind) => [kind, sorted(s[kind].flatMap((at) => place({ kind, at }) ?? []))])) as Record<Kind, number[]>
  const from = s.anchor && place(s.anchor)
  return { ...next, ...(from !== undefined && { anchor: { kind: s.anchor!.kind, at: from } }) }
}
