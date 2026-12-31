import { isDeepStrictEqual as same } from 'node:util'

/**
 * What one edit changed in a file's JSON, from what to what, and nothing else of the file (#91). It can be applied to
 * the file as someone else left it since: each value goes to its new state only while it still has its old one.
 *
 * An entry of a list has no id, may be there twice and may have moved, so it is found by what it holds: its `file` (a
 * plain name is a file too) or `id`, then its values, then its place.
 */
export type Changes =
  | { from?: unknown; to?: unknown; placed?: true } // one value; left out, it is not there. placed: KapeCut puts it right by itself, so one that is another by now is nobody's
  | { keys: Record<string, Changes>; without?: 'from' | 'to' } // without: on that side the object itself was not there
  | { list: Entry[]; without?: 'from' | 'to' }
/** An entry that changed: no `from`, it was added; no `to`, it was removed. moved: its place in the order changed. */
type Entry = { from?: Side; to?: Side; moved?: true }
/** twins: how many entries just like it the other side has. prev, next: the tags of its neighbours. */
type Side = { value: unknown; at: number; twins: number; prev?: string; next?: string }

type Obj = Record<string, unknown>
const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
/** What names an entry, whatever else it says. */
const nameOf = (e: unknown) => (typeof e === 'string' ? e : isObject(e) ? (typeof e.kind === 'string' ? [e.id] : [e.file, e.id]).find((n) => typeof n === 'string') : undefined) as string | undefined
const tagOf = (e: unknown) => nameOf(e) ?? JSON.stringify(e)
/** An entry as an object: "a.html" says the same as { file: "a.html" }. */
const opened = (e: unknown) => (typeof e === 'string' ? { file: e } : e)

/** How much two entries look like one: 0 when they are not. */
function likeness(a: unknown, b: unknown) {
  if (same(a, b)) return 1e6
  const [x, y] = [opened(a), opened(b)]
  if (nameOf(a) !== nameOf(b) || !isObject(x) || !isObject(y)) return 0
  const equal = Object.keys(x).filter((k) => k in y && same(x[k], y[k])).length
  return equal && 1 + equal
}

/** What changed from `from` to `to`; undefined when nothing did. */
export const changesBetween = (from: unknown, to: unknown): Changes | undefined => between(from, to, false)

/** A value of a Part with points over time (ADR 0015): one value, as half of someone else's points between ours would be a path nobody made. */
const isPoints = (v: unknown) => isObject(v) && Array.isArray(v.points) && Object.keys(v).length === 1

// inEntry: a value that comes or goes inside an entry (a join, a list of points) is one value. Elsewhere an object or
// list that was not there counts as an empty one, so what someone else put in it since is kept.
function between(from: unknown, to: unknown, inEntry: boolean): Changes | undefined {
  if (same(from, to)) return
  if (isPoints(from) || isPoints(to)) return { from, to }
  const without = from === undefined ? { without: 'from' as const } : to === undefined ? { without: 'to' as const } : {}
  const both = (is: (v: unknown) => boolean) => (is(from) && is(to)) || (!inEntry && ((from === undefined && is(to)) || (to === undefined && is(from))))
  if (both(Array.isArray)) return { list: entriesBetween((from ?? []) as unknown[], (to ?? []) as unknown[]), ...without }
  if (both(isObject)) return { keys: keysBetween((from ?? {}) as Obj, (to ?? {}) as Obj, inEntry), ...without }
  return { from, to }
}

function keysBetween(from: Obj, to: Obj, inEntry: boolean) {
  const keys: Record<string, Changes> = {}
  for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) {
    // The volume points of music that goes down under a voice (ADR 0043) are one line: half of it from another film would count as the user's for good.
    const c: Changes | undefined = inEntry && k === 'points' && from.down && to.down ? (same(from[k], to[k]) ? undefined : { from: from[k], to: to[k], placed: true }) : between(from[k], to[k], inEntry)
    if (c) keys[k] = c
  }
  return keys
}

/**
 * Which entry of one list is which of the other. moved: its place in the order changed. gone and come: the places of those
 * only one list has.
 */
export function pairsBetween(from: unknown[], to: unknown[]) {
  // The pairs that kept their order and look most alike together.
  const best = Array.from({ length: from.length + 1 }, () => new Array<number>(to.length + 1).fill(0))
  const alike = from.map((a) => to.map((b) => likeness(a, b)))
  for (let i = from.length - 1; i >= 0; i--)
    for (let j = to.length - 1; j >= 0; j--) best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], alike[i][j] && alike[i][j] + best[i + 1][j + 1])
  const pairs: { i: number; j: number; moved: boolean }[] = []
  for (let i = 0, j = 0; i < from.length && j < to.length; ) {
    if (alike[i][j] && best[i][j] === alike[i][j] + best[i + 1][j + 1]) pairs.push({ i: i++, j: j++, moved: false })
    else if (best[i][j] === best[i + 1][j]) i++
    else j++
  }
  const keptFrom = new Set(pairs.map((p) => p.i))
  const keptTo = new Set(pairs.map((p) => p.j))
  // Of the rest, those that look alike moved; what is left was removed or added.
  const [gone, come] = [from, to].map((l, side) => l.map((_, i) => i).filter((i) => !(side ? keptTo : keptFrom).has(i)))
  const crossed = gone.flatMap((i) => come.map((j) => ({ i, j }))).filter(({ i, j }) => alike[i][j])
  for (const { i, j } of crossed.sort((a, b) => alike[b.i][b.j] - alike[a.i][a.j])) {
    if (!gone.includes(i) || !come.includes(j)) continue
    pairs.push({ i, j, moved: true })
    gone.splice(gone.indexOf(i), 1)
    come.splice(come.indexOf(j), 1)
  }
  return { pairs, gone, come, keptFrom, keptTo }
}

function entriesBetween(from: unknown[], to: unknown[]): Entry[] {
  const { pairs, gone, come, keptFrom, keptTo } = pairsBetween(from, to)
  const side = (list: unknown[], other: unknown[], kept: Set<number>, at: number): Side => {
    const next = list.findIndex((_, n) => n > at && kept.has(n))
    return { value: list[at], at, twins: other.filter((e) => same(e, list[at])).length, ...(at && { prev: tagOf(list[at - 1]) }), ...(next > 0 && { next: tagOf(list[next]) }) }
  }
  const [was, is] = [(i: number) => side(from, to, keptFrom, i), (j: number) => side(to, from, keptTo, j)]
  return [
    ...pairs.filter(({ i, j, moved }) => moved || !same(from[i], to[j])).map(({ i, j, moved }) => ({ from: was(i), to: is(j), ...(moved && { moved }) })),
    ...gone.map((i) => ({ from: was(i) })),
    ...come.map((j) => ({ to: is(j) })),
  ]
}

/** The same changes the other way: what undoes them. */
export function reversed(c: Changes): Changes {
  const without = 'without' in c && c.without ? { without: c.without === 'from' ? ('to' as const) : ('from' as const) } : {}
  if ('keys' in c) return { keys: Object.fromEntries(Object.entries(c.keys).map(([k, v]) => [k, reversed(v)])), ...without }
  if ('list' in c) return { list: c.list.map(({ from, to, moved }) => ({ from: to, to: from, ...(moved && { moved }) })), ...without }
  return { ...c, from: c.to, to: c.from }
}

/** How the app reads entry i of a list, when that says more than the file does (a volume left out is 1). */
type Read = (entry: any, i: number) => unknown
type Applied = { value: unknown; left: number }

/** Makes the changes in `now`, which is not touched. left: how many values were not as `from` has them, and stayed. */
export function applyChanges(now: unknown, c: Changes, read: Read = (e) => e): Applied {
  if ('keys' in c || 'list' in c) {
    if (now !== undefined && !('list' in c ? Array.isArray(now) : isObject(now))) return { value: now, left: 1 }
    const { value, left } = 'list' in c ? applyEntries((now ?? []) as unknown[], c.list, read) : applyKeys((now ?? {}) as Obj, (now ?? {}) as Obj, c.keys)
    const empty = !Object.keys(value as object).length
    return { value: empty && (c.without === 'to' || now === undefined && c.without !== 'from') ? undefined : value, left }
  }
  if (same(now, c.from)) return { value: c.to, left: 0 }
  return { value: now, left: same(now, c.to) || c.placed ? 0 : 1 }
}

// raw: the object to change. seen: the same as the app reads it.
function applyKeys(raw: Obj, seen: Obj, keys: Record<string, Changes>): Applied & { value: Obj } {
  const value = { ...raw }
  let left = 0
  for (const [k, c] of Object.entries(keys)) {
    const done = applyChanges(seen[k], c)
    left += done.left
    if (same(done.value, seen[k])) continue
    if (done.value === undefined) delete value[k]
    else value[k] = done.value
  }
  return { value, left }
}

const nearest = (all: number[], at: number) => (all.length ? all.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a)) : undefined)

function applyEntries(now: unknown[], entries: Entry[], read: Read): Applied {
  const seen = now.map(read)
  const all = now.map((_, i) => i)
  const taken = new Set<number>()
  const spots = new Map<Entry, number>()
  const claim = (e: Entry, i: number | undefined) => i !== undefined && (taken.add(i), spots.set(e, i))
  const free = (is: (v: unknown) => boolean) => all.filter((i) => !taken.has(i) && is(seen[i]))
  // An entry with new values. One just as it was gets them whole, so a plain name comes back as one.
  const changed = (i: number, { from, to }: Entry): Applied => {
    if (same(now[i], from!.value)) return { value: to!.value, left: 0 }
    const [a, b, raw, as] = [from!.value, to!.value, now[i], seen[i]].map(opened)
    if (![a, b, raw, as].every(isObject)) return { value: now[i], left: 1 }
    const { value, left } = applyKeys(raw as Obj, as as Obj, keysBetween(a as Obj, b as Obj, true))
    const plain = typeof to!.value === 'string' && Object.keys(value).length === 1
    return { value: same(value, raw) ? now[i] : plain ? to!.value : value, left }
  }

  // First every entry still just as the edit left it, then those with something else changed too.
  for (const e of entries) if (e.from) claim(e, nearest(free((v) => same(v, e.from!.value)), e.from.at))
  for (const e of entries) {
    const name = e.from && nameOf(e.from.value)
    if (!e.from || !e.to || spots.has(e) || name === undefined) continue
    const rated = free((v) => nameOf(v) === name).map((i) => {
      const { value, left } = changed(i, e)
      return { i, rate: (!left && (e.moved || !same(value, now[i])) ? 1e3 : 0) + likeness(seen[i], e.from!.value) - Math.abs(i - e.from!.at) / 1e6 }
    })
    claim(e, rated.sort((a, b) => b.rate - a.rate)[0]?.i)
  }

  // Whether an entry that moved is still between the neighbours the move gave it.
  const inPlace = (i: number, { prev, next }: Side) => {
    const tags = seen.map(tagOf)
    const [before, after] = [tags.slice(0, i), tags.slice(i + 1)]
    return (prev === undefined || before.includes(prev) || !after.includes(prev)) && (next === undefined || after.includes(next) || !before.includes(next))
  }
  const done = new Map<Entry, Applied>()
  for (const e of entries) {
    const i = spots.get(e)
    const name = nameOf((e.from ?? e.to)!.value)
    if (!e.from) done.set(e, { value: e.to!.value, left: 0 })
    else if (i === undefined) done.set(e, { value: undefined, left: !e.to && !(name !== undefined && seen.some((v) => nameOf(v) === name)) ? 0 : 1 })
    else if (!e.to) done.set(e, { value: undefined, left: 0 })
    else if (e.moved && !inPlace(i, e.from)) done.set(e, { value: now[i], left: same(now[i], e.to.value) && inPlace(i, e.to) ? 0 : 1 })
    else done.set(e, changed(i, e))
  }
  // Parts of one thing (a split, or one of a pair taken out) change together or not at all: half of it would play a
  // moment twice.
  const whole = new Set(entries.filter((e) => !e.from || !e.to).map((e) => nameOf((e.from ?? e.to)!.value)))
  const kept = new Set(entries.filter((e) => done.get(e)!.left).map((e) => nameOf((e.from ?? e.to)!.value)).filter((n) => n !== undefined && whole.has(n)))
  const stays = (e: Entry) => kept.has(nameOf((e.from ?? e.to)!.value))

  const out: { value: unknown }[] = now.map((value) => ({ value }))
  const slots = [...out]
  const drop = (i: number) => out.splice(out.indexOf(slots[i]), 1)
  const incoming: { value: unknown; to: Side }[] = []
  let left = 0
  for (const e of entries) {
    const [i, d] = [spots.get(e), done.get(e)!]
    if (stays(e)) left++
    else {
      left += d.left
      if (!e.from) {
        if (seen.filter((v) => same(v, e.to!.value)).length <= e.to!.twins) incoming.push({ value: d.value, to: e.to! }) // more: it is back already
      } else if (i === undefined) continue
      else if (!e.to) drop(i)
      else if (e.moved && inPlace(i, e.from)) (drop(i), incoming.push({ value: d.value, to: e.to }))
      else slots[i].value = d.value
    }
  }
  // In order, so each finds the one before it.
  for (const { value, to } of incoming.sort((a, b) => a.to.at - b.to.at)) {
    const tags = out.map((e) => tagOf(e.value))
    const like = (tag: string | undefined, by: number) => nearest(tags.flatMap((t, i) => (t === tag ? [i + by] : [])), to.at)
    out.splice((to.prev === undefined ? undefined : like(to.prev, 1)) ?? like(to.next, 0) ?? Math.min(to.at, out.length), 0, { value })
  }
  return { value: out.map((e) => e.value), left }
}
