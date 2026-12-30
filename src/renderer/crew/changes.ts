import type { PartEdit } from '../viewer/edits'
import type { PartLane } from '../viewer/parts'

/**
 * What a save changed in the film (#118): the film before it and after it go in, a short list of what is really different comes
 * out. Pure. Every thing has a name (key) that holds from one save to the next, so a clip that moved is that clip and not a new one.
 */
export type StripNow = { key: string; file: string; start: number; end: number; from?: number; speed?: number; hold?: number; off?: boolean }
/** from, to: Scene time. values: what its Scene gives it with the hand edits over that, when it can be edited (ADR 0015). */
export type PartNow = { key: string; strip: string; file: string; id?: string; lane: PartLane; label: string; from: number; to: number; color?: string; box?: { x: number; y: number; w: number; h: number }; values?: PartEdit }
export type SoundNow = { key: string; file: string; start: number; from?: number; to?: number; volume: number; muted?: boolean }
export type FilmNow = { strips: StripNow[]; parts: PartNow[]; sounds: SoundNow[] }

type On = 'strip' | 'part' | 'sound'
/** end: which end of it moved. by: seconds. */
export type Change = { on: On; key: string } & (
  | { kind: 'added' | 'removed' | 'moved' }
  | { kind: 'cut'; end: 'start' | 'end'; by: number }
  | { kind: 'words'; was: string; now: string }
  | { kind: 'colour'; was: string; now: string }
  /** Where it is in the picture, how large or how turned. */
  | { kind: 'place'; sized: boolean }
  /** The code that draws it is new or another (page-parts.ts). */
  | { kind: 'drawn' }
  /** Something else of it, which has no way to be shown moving. */
  | { kind: 'other' }
)

const HAIR = 1e-3
const differ = (a: number | undefined, b: number | undefined) => Math.abs((a ?? 0) - (b ?? 0)) > HAIR
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Names for a list whose entries may be alike: what they are, and the how manieth. */
export function keyed<T>(list: readonly T[], name: (it: T) => string): string[] {
  const seen = new Map<string, number>()
  return list.map((it) => {
    const n = seen.get(name(it)) ?? 0
    seen.set(name(it), n + 1)
    return n ? `${name(it)} ~${n}` : name(it)
  })
}

/** The keys that left their order, as few of them as explain it. */
export function movedIn(before: readonly string[], after: readonly string[]): string[] {
  const at = new Map(before.map((k, i) => [k, i]))
  const common = after.filter((k) => at.has(k))
  // The longest run that kept its order stayed; the rest was moved
  const best = common.map(() => 1)
  const from = common.map(() => -1)
  for (let i = 0; i < common.length; i++) for (let j = 0; j < i; j++) if (at.get(common[j])! < at.get(common[i])! && best[j] + 1 > best[i]) [best[i], from[i]] = [best[j] + 1, j]
  const stayed = new Set<string>()
  for (let i = best.indexOf(Math.max(0, ...best)); i >= 0; i = from[i]) stayed.add(common[i])
  return common.filter((k) => !stayed.has(k))
}

const byKey = <T extends { key: string }>(list: readonly T[]) => new Map(list.map((it) => [it.key, it]))

function partChanges(was: PartNow, now: PartNow): Change[] {
  const on = { on: 'part' as const, key: now.key }
  const out: Change[] = []
  const [a, b] = [was.values ?? {}, now.values ?? {}]
  const [start, end] = [differ(was.from, now.from), differ(was.to, now.to)]
  if (start && end && !differ(now.to - now.from, was.to - was.from)) out.push({ ...on, kind: 'moved' })
  else {
    if (start) out.push({ ...on, kind: 'cut', end: 'start', by: now.from - was.from })
    if (end) out.push({ ...on, kind: 'cut', end: 'end', by: now.to - was.to })
  }
  const boxes = [was.box, now.box]
  const values = !!was.values && !!now.values
  const sized = values ? !same([a.w, a.h, a.size], [b.w, b.h, b.size]) : !!boxes[0] && !!boxes[1] && (differ(boxes[0].w, boxes[1].w) || differ(boxes[0].h, boxes[1].h))
  if (values ? sized || !same([a.x, a.y, a.turn], [b.x, b.y, b.turn]) : !!boxes[0] && !!boxes[1] && !same(boxes[0], boxes[1])) out.push({ ...on, kind: 'place', sized })
  const [said, says] = values ? [a.text, b.text] : [was.lane === 'type' ? was.label : undefined, now.lane === 'type' ? now.label : undefined]
  if (said !== undefined && says !== undefined && said !== says) out.push({ ...on, kind: 'words', was: said, now: says })
  const [had, has] = values && a.color && b.color ? [a.color, b.color] : [was.color, now.color]
  if (had && has && had.toLowerCase() !== has.toLowerCase()) out.push({ ...on, kind: 'colour', was: had, now: has })
  if (!out.length && values && !same([a.opacity, a.ease], [b.opacity, b.ease])) out.push({ ...on, kind: 'other' })
  return out
}

/** Everything that is different, Scenes first, each thing in the order of the film. What went is by its key of before. drew: whether the page draws that Part in another way now. */
export function changesOf(before: FilmNow, after: FilmNow, drew: (part: PartNow) => boolean = () => false): Change[] {
  const out: Change[] = []
  const lists = <T extends { key: string }>(on: On, was: readonly T[], now: readonly T[], differs: (a: T, b: T) => Change[]) => {
    const [old, fresh] = [byKey(was), byKey(now)]
    for (const { key } of was) if (!fresh.has(key)) out.push({ on, key, kind: 'removed' })
    for (const it of now) {
      const had = old.get(it.key)
      if (had) out.push(...differs(had, it))
      else out.push({ on, key: it.key, kind: 'added' })
    }
  }
  const moved = new Set(movedIn(before.strips.map((s) => s.key), after.strips.map((s) => s.key)))
  lists('strip', before.strips, after.strips, (a, b) => {
    const on = { on: 'strip' as const, key: b.key }
    const by = b.end - b.start - (a.end - a.start)
    return [
      ...(moved.has(b.key) ? [{ ...on, kind: 'moved' as const }] : []),
      ...(Math.abs(by) > HAIR ? [{ ...on, kind: 'cut' as const, end: differ(a.from, b.from) && a.hold === undefined ? ('start' as const) : ('end' as const), by }] : []),
      ...(Math.abs(by) <= HAIR && (!same([a.speed, a.off], [b.speed, b.off]) || differ(a.from, b.from) || differ(a.hold, b.hold)) ? [{ ...on, kind: 'other' as const }] : []),
    ]
  })
  // A Part goes and comes with its Scene: only what changed in a Scene that was there and still is counts
  const [there, still] = [byKey(before.strips), byKey(after.strips)]
  const names = new Map(renamed(before.parts, after.parts))
  lists(
    'part',
    before.parts.filter((p) => still.has(p.strip)).map((p) => ({ ...p, key: names.get(p.key) ?? p.key })),
    after.parts.filter((p) => there.has(p.strip)),
    (a, b) => {
      const own = partChanges(a, b)
      return own.length || !drew(b) ? own : [{ on: 'part', key: b.key, kind: 'drawn' }]
    },
  )
  lists('sound', before.sounds, after.sounds, (a, b) => {
    const on = { on: 'sound' as const, key: b.key }
    const cut = differ(a.from, b.from) || differ(a.to, b.to)
    if (cut) return [{ ...on, kind: 'cut', end: differ(a.to, b.to) ? 'end' : 'start', by: 0 }]
    if (differ(a.start, b.start)) return [{ ...on, kind: 'moved' }]
    return same([a.volume, a.muted], [b.volume, b.muted]) ? [] : [{ ...on, kind: 'other' }]
  })
  return out
}

/** Parts without an id go by their words: one that got other words at the same moment of the same Lane is still that one. Old key, new key. */
export function renamed(before: readonly PartNow[], after: readonly PartNow[]): [string, string][] {
  const [old, fresh] = [byKey(before), byKey(after)]
  const free = after.filter((p) => !p.id && !old.has(p.key))
  return before.flatMap((p): [string, string][] => {
    if (p.id || fresh.has(p.key)) return []
    const i = free.findIndex((q) => q.strip === p.strip && q.lane === p.lane && !differ(q.from, p.from))
    return i < 0 ? [] : [[p.key, free.splice(i, 1)[0].key]]
  })
}
