import { isDeepStrictEqual as same } from 'node:util'
import { withChanges, type Edits } from '../renderer/viewer/edits'
import { EFFECTS, type EffectKind } from '../renderer/viewer/effects'
import { fileOf } from '../renderer/viewer/strips'
import { pairsBetween } from './changes'

// A hand edit wins (#105, ADR 0015): what the user set by hand in project.json and edits.json, and what became of it when
// someone else saved those files. Pure: project-files.ts reads and writes, and tells it whose write it was.

/** One thing a save from outside took from the user. what: the values that are no longer theirs, or that it was dropped, is in
 *  the film again (they had taken it out) or lost its place. film: what is said of the whole film, by its key. in: a Part's Scene. gone: its file is not there, so it cannot
 *  come back. */
export type Lost = { kind: 'scene' | 'sound' | 'marker' | 'over' | 'effect' | 'film' | 'part'; name: string; in?: string; what: string[] | 'dropped' | 'back' | 'moved'; gone?: true }

type Obj = Record<string, unknown>
const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const keysOf = (...all: (Obj | undefined)[]) => [...new Set(all.flatMap((o) => Object.keys(o ?? {})))].filter((k) => k !== '__proto__')
const MAX_LIST = 1000 // entries: a list is compared with itself pair by pair, and anyone can write the file

/** The lists of project.json that hold hand edits. read: an entry as the app takes it, what it leaves out filled in. */
const LISTS = {
  scenes: { kind: 'scene', read: (e: unknown) => (typeof e === 'string' ? { file: e } : e) as Obj },
  audio: { kind: 'sound', read: (e: unknown) => ({ volume: 1, ...(e as Obj) }) as Obj },
  markers: { kind: 'marker', read: (e: unknown) => e as Obj },
  over: { kind: 'over', read: (e: unknown) => e as Obj }, // what lies over the film (ADR 0031)
  effects: { kind: 'effect', read: (e: unknown) => e as Obj },
} as const
type List = keyof typeof LISTS
const nameOf = (e: Obj) => (e.kind ? e.id : (e.file ?? e.id)) as string | undefined
/** What an entry is known by from one day to the next: a clip's voice belongs to its Scene. */
const keyOf = (e: Obj) => JSON.stringify(e.scene === undefined ? nameOf(e) : [nameOf(e), e.scene])
const shownAs = (e: Obj) => String(e.text ?? e.file ?? e.name ?? EFFECTS[e.kind as EffectKind]?.name ?? '').slice(0, 40)

/**
 * `now` with the user's hand edits, which are all that `mine` has and `base` has not. mine: with every one of them, each value
 * alone beside what else is new in its entry; the whole entry where the two do not go together. base: without any that
 * are still there. lost: those `now` does not have.
 */
function mergeList(key: List, base: unknown[], mine: unknown[], now: unknown[], there: (file: string) => boolean, fits: (key: List, entry: Obj) => boolean) {
  const { kind, read } = LISTS[key]
  if ([base, mine, now].some((l) => l.length > MAX_LIST)) return { base: now, mine: now, lost: [] }
  const [b, m, n] = [base, mine, now].map((l) => l.map(read))
  const [own, theirs] = [pairsBetween(b, m), pairsBetween(m, n)]
  const wasAt = new Map(own.pairs.map((p) => [p.j, p.i]))
  const nowAt = new Map(theirs.pairs.map((p) => [p.i, p.j]))
  type Row = { value: unknown }
  const [withHand, without]: Row[][] = [now.map((value) => ({ value })), now.map((value) => ({ value }))]
  const [handRows, plainRows] = [[...withHand], [...without]] // by place in `now`, however the lists change
  const drop = (rows: Row[], row: Row) => rows.splice(rows.indexOf(row), 1)
  /** Puts entry i of a list beside the one it had before it there, or else the one after it. */
  const place = (rows: Row[], row: Row, i: number, rowOf: (i: number) => Row | undefined, length: number) => {
    const at = (p: number) => rows.indexOf(rowOf(p)!)
    for (let p = i - 1; p >= 0; p--) if (at(p) >= 0) return rows.splice(at(p) + 1, 0, row)
    for (let p = i + 1; p < length; p++) if (at(p) >= 0) return rows.splice(at(p), 0, row)
    rows.push(row)
  }
  const set = (to: Obj, from: Obj, keys: string[]) => {
    const next = { ...to }
    for (const k of keys) from[k] === undefined ? delete next[k] : (next[k] = from[k])
    return next
  }

  const lost: Lost[] = []
  const back = new Map<number, Row>() // of `mine`, to put in place once every entry has its row
  const moved = new Set(own.pairs.filter((p) => p.moved).map((p) => p.j))
  const rowsOfMine = new Map([...nowAt].map(([i, j]) => [i, handRows[j]]))
  const rowsOfBase = new Map(own.pairs.flatMap((p) => (nowAt.has(p.j) ? [[p.i, plainRows[nowAt.get(p.j)!]] as const] : [])))
  m.forEach((entry, i) => {
    const [was, j] = [b[wasAt.get(i)!] as Obj | undefined, nowAt.get(i)]
    const hand = keysOf(was, entry).filter((k) => !same(was?.[k], entry[k]))
    const say = (what: Lost['what'], more: object = {}) => lost.push({ kind, name: shownAs(entry), what, ...more })
    if (j === undefined) {
      if (!hand.length) return // taken out by someone else, with nothing of the user's on it
      if (typeof entry.file === 'string' && !there(entry.file)) return say('dropped', { gone: true })
      const row = { value: mine[i] }
      rowsOfMine.set(i, row)
      back.set(i, row)
      return say('dropped')
    }
    const what = hand.filter((k) => !same(n[j][k], entry[k]))
    if (what.length) {
      const value = set(n[j], entry, what)
      handRows[j].value = fits(key, value) ? value : mine[i]
      say(what)
    }
    if (!was) return what.length ? undefined : void drop(without, plainRows[j])
    const kept = hand.filter((k) => !what.includes(k))
    if (kept.length) plainRows[j].value = set(n[j], was, kept)
    if (!moved.has(i)) return
    // Its place is lost when it is on the other side of some entry again, as it was before the user moved it.
    const turned = [...nowAt].some(([x, at]) => x !== i && wasAt.has(x) && i < x !== j < at && wasAt.get(i)! < wasAt.get(x)! === j < at)
    if (turned) {
      drop(withHand, handRows[j])
      back.set(i, handRows[j])
      if (!what.length) say('moved')
    } else {
      drop(without, plainRows[j])
      place(without, plainRows[j], wasAt.get(i)!, (p) => rowsOfBase.get(p), b.length)
    }
  })
  for (const [i, row] of [...back].sort(([a], [z]) => a - z)) place(withHand, row, i, (p) => rowsOfMine.get(p), m.length)
  // What the user took out: in `now` again, or still out.
  const extra = [...theirs.come]
  for (const i of own.gone) {
    const at = [extra.findIndex((j) => same(n[j], b[i])), extra.findIndex((j) => nameOf(b[i]) !== undefined && nameOf(n[j]) === nameOf(b[i]))].find((x) => x >= 0)
    if (at !== undefined) {
      drop(withHand, handRows[extra.splice(at, 1)[0]])
      lost.push({ kind, name: shownAs(b[i]), what: 'back' })
    } else {
      const row = { value: base[i] }
      rowsOfBase.set(i, row)
      place(without, row, i, (p) => rowsOfBase.get(p), b.length)
    }
  }
  return { base: without.map((r) => r.value), mine: withHand.map((r) => r.value), lost }
}

/** What project.json says once for the whole film. */
const VALUES = ['name', 'platforms', 'soundFollows', 'captions'] as const
/** These as one flat list, so that each thing in an object (the look of the captions) is kept by itself: `captions` says that it is there, `captions.look` what is in it. */
const flat = (json: Obj): Obj =>
  Object.fromEntries(VALUES.flatMap((key) => {
    const value = json[key] ?? undefined
    return value === undefined ? [] : isObject(value) ? [[key, {}], ...Object.entries(value).map(([k, v]) => [`${key}.${k}`, v])] : [[key, value]]
  }))
const inKey = (key: string, values: Obj) => Object.keys(values).filter((k) => k === key || k.startsWith(`${key}.`))
/** One of them as the file has it; undefined when it is not there. */
const whole = (key: string, values: Obj) => {
  const fields = inKey(key, values).filter((k) => k !== key)
  return fields.length ? Object.fromEntries(fields.map((k) => [k.slice(key.length + 1), values[k]])) : values[key]
}

/** The same as mergeList for those. */
function mergeValues(base: Obj, mine: Obj, now: Obj) {
  const hand = keysOf(base, mine).filter((k) => !same(base[k], mine[k]))
  const gone = hand.filter((k) => !same(now[k], mine[k]))
  const lost: Lost[] = []
  const [withHand, without] = [{ ...now }, { ...now }]
  const set = (to: Obj, from: Obj, k: string) => void (from[k] === undefined ? delete to[k] : (to[k] = from[k]))
  for (const k of hand) gone.includes(k) ? set(withHand, mine, k) : set(without, base, k)
  for (const key of VALUES) {
    const its = gone.filter((k) => k === key || k.startsWith(`${key}.`))
    if (!its.length) continue
    const [has, had] = [inKey(key, now).length > 0, inKey(key, mine).length > 0]
    if (!had) for (const k of inKey(key, now)) delete withHand[k]
    lost.push({ kind: 'film', name: key, what: !has ? 'dropped' : !had ? 'back' : its.map((k) => k.slice(key.length + 1) || key) })
  }
  return { base: without, mine: withHand, lost }
}

/** The same for the Parts' values in edits.json. */
function mergeParts(base: Edits, mine: Edits, now: Edits) {
  const partOf = (edits: Edits, file: string, id: string) => {
    const scene: unknown = Object.hasOwn(edits, file) ? edits[file] : undefined
    const part = isObject(scene) && Object.hasOwn(scene, id) ? scene[id] : undefined
    return isObject(part) ? part : {}
  }
  const lost: Lost[] = []
  const [toMine, toBase]: Record<string, Record<string, Obj>>[] = [{}, {}]
  for (const file of keysOf(base, mine)) {
    for (const id of keysOf(isObject(base[file]) ? base[file] : {}, isObject(mine[file]) ? mine[file] : {})) {
      const [b, m, n] = [base, mine, now].map((edits) => partOf(edits, file, id))
      const hand = keysOf(b, m).filter((k) => !same(b[k], m[k]))
      const what = hand.filter((k) => !same(n[k], m[k]))
      const pick = (from: Obj, keys: string[]) => Object.fromEntries(keys.map((k) => [k, from[k] ?? null]))
      const kept = hand.filter((k) => !what.includes(k))
      if (kept.length) (toBase[file] ??= {})[id] = pick(b, kept)
      if (!what.length) continue
      const put = pick(m, what)
      const then = { ...n, ...put }
      if (typeof then.from === 'number' && typeof then.to === 'number' && then.from >= then.to) Object.assign(put, pick(m, ['from', 'to']))
      ;(toMine[file] ??= {})[id] = put
      lost.push({ kind: 'part', name: id, in: file, what })
    }
  }
  return { base: withChanges(now, toBase), mine: withChanges(now, toMine), lost }
}

/** What of project.json holds hand edits, and edits.json's Scenes. values: flat. */
type Film = { [K in List]: unknown[] } & { values: Obj; parts: Edits }
type State = { base: Film; mine: Film; known: Film }
/** What is the user's where the film alone does not say it: what they put in, by keyOf, and which of the values they set. */
export type ByHand = Partial<Record<'scenes' | 'audio' | 'over' | 'values', string[]>>

/**
 * The hand edits of the open Project. known: the files as last seen. mine: with every hand edit. base: without them. What the
 * files hold as a Project opens tells hand edits from the Agent's only in part: a Strip's cut, a sound's cut and fades, every
 * marker, every effect over the film and all of edits.json are the user's, while a sound's place and volume are only once they are changed here.
 * ai: the Scene entries as the AI wrote them, when a Run noted that: what still is so is not the user's.
 * own: what the user had put in when that was last noted (byHand).
 * fits: whether project.json can have this entry. changed: hears what is lost, on each change.
 */
export function createHandWins(o: { ai?(): Obj[]; own?(): ByHand; there(file: string): boolean; fits(key: List, entry: Obj): boolean; changed(lost: Lost[]): void }) {
  const none: Film = { scenes: [], audio: [], markers: [], over: [], effects: [], values: {}, parts: {} }
  let state: State = { base: none, mine: none, known: none }
  const met = new Set<string>()
  const merge = (base: Film, mine: Film, now: Film, there: (file: string) => boolean = () => true) => {
    const list = (key: List) => mergeList(key, base[key], mine[key], now[key], there, o.fits)
    const all = { scenes: list('scenes'), audio: list('audio'), markers: list('markers'), over: list('over'), effects: list('effects'), values: mergeValues(base.values, mine.values, now.values), parts: mergeParts(base.parts, mine.parts, now.parts) }
    const side = (s: 'base' | 'mine') => Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v[s]])) as unknown as Film
    return { base: side('base'), mine: side('mine'), lost: Object.values(all).flatMap((v) => v.lost) }
  }
  let round: Pick<State, 'base' | 'known'> | undefined // the film as a round of the AI's found it, with what the user did since
  /** taken: only what this round took. What was gone before it stays the user's to decide: it may be what they asked for. */
  const all = (taken = false) => merge((taken && round ? round : state).base, taken && round ? round.known : state.mine, state.known, o.there)
  const lost = (taken = false) => all(taken).lost
  let told = '[]'
  const tell = () => {
    const now = lost()
    if (told !== (told = JSON.stringify(now))) o.changed(now)
  }
  const kept = (o: Obj) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) // a clip's voice is cut by the Agent, as its picture is
  const byAi = (ai: Obj[]) => (entry: unknown) => {
    if (typeof entry === 'string') return entry
    const file = fileOf(entry as string)
    const own = Object.entries(entry as Obj).filter(([k, v]) => k !== 'file' && ai.some((a) => a.file === file && same(a[k], v)))
    return own.length ? { file, ...Object.fromEntries(own) } : file
  }
  const others = (key: 'scenes' | 'audio' | 'over', list: unknown[]) => {
    const own = o.own?.()[key] ?? []
    return list.filter((e) => !own.includes(keyOf(LISTS[key].read(e))))
  }
  const first = (film: Partial<Film>): Partial<Film> => ({
    ...(film.scenes && { scenes: others('scenes', film.scenes).map(byAi(o.ai?.() ?? [])) }),
    ...(film.audio && { audio: others('audio', film.audio).map((e) => (({ file, start, volume = 1, scene, part, from, to }) => ({ file, start, volume, ...(scene !== undefined && kept({ scene, part, from, to })) }))(e as Obj)) }),
    ...(film.markers && { markers: [] }),
    ...(film.over && { over: others('over', film.over) }),
    ...(film.effects && { effects: [] }),
    // null: something else than it is now, though nobody knows what.
    ...(film.values && { values: { ...film.values, ...Object.fromEntries((o.own?.().values ?? []).map((k) => [k, null])) } }),
    ...(film.parts && { parts: {} }),
  })
  const partOf = (file: 'project' | 'parts', json: Obj): Partial<Film> =>
    file === 'parts' ? { parts: json as Edits } : { scenes: json.scenes as unknown[], audio: (json.audio ?? []) as unknown[], markers: (json.markers ?? []) as unknown[], over: (json.over ?? []) as unknown[], effects: (json.effects ?? []) as unknown[], values: flat(json) }
  return {
    lost,
    /** A file as it is on disk now, before a write of the app or after one of someone else. Returns whether it lost a hand edit just now. */
    see(file: 'project' | 'parts', json: Obj) {
      const now = partOf(file, json)
      if (!met.has(file)) {
        met.add(file)
        state = { base: { ...state.base, ...first(now) }, mine: { ...state.mine, ...now }, known: { ...state.known, ...now } }
        return false
      }
      const known = { ...state.known, ...now }
      if (same(known, state.known)) return false
      const news = merge(state.base, state.known, known).lost.length > 0
      const { base, mine } = merge(state.base, state.mine, known)
      state = { base, mine, known }
      tell()
      return news
    },
    /** The app wrote a file: an edit by hand. What was lost before it stays lost, but for what this edit set anew. */
    wrote(file: 'project' | 'parts', json: Obj) {
      met.add(file) // the first files make the film, so there was none to see before
      const known = { ...state.known, ...partOf(file, json) }
      if (round) round = { ...round, known: merge(state.known, known, round.known).mine }
      const mine = same(state.mine, state.known) ? known : merge(state.known, known, state.mine).mine
      state = { ...state, mine, known }
      tell()
    },
    /** The files as they are now are what the user wants. */
    keep() {
      state = { ...state, mine: state.known }
      tell()
    },
    /** A round of the AI's begins, or is over (false). empty: the film has no Scenes yet, so all that comes is the AI's. */
    round(on: boolean, empty = false) {
      if (empty) met.add('project')
      round = on ? { base: state.base, known: state.known } : undefined
    },
    /** The Scene entries as the AI wrote them, those that say more than a file. */
    ai: () => state.base.scenes.filter(isObject),
    /** What the user put in, to be noted for the next time the Project opens. Half of a Scene that was split is not put in. */
    byHand(): ByHand {
      const put = (key: 'scenes' | 'audio' | 'over') => {
        const [mine, base] = [state.mine, state.base].map((film) => new Set(film[key].map((e) => keyOf(LISTS[key].read(e)))))
        return [...mine].filter((k) => !base.has(k))
      }
      return { scenes: put('scenes'), audio: put('audio'), over: put('over'), values: keysOf(state.base.values, state.mine.values).filter((k) => !same(state.base.values[k], state.mine.values[k])) }
    },
    /** What to write to have every lost hand edit back that can be, only the lists that change; null when none can. */
    back(taken = false): { [key: string]: unknown; scenes?: unknown[]; parts?: Edits } | null {
      const { mine, lost } = all(taken)
      if (!lost.some((l) => !l.gone)) return null
      const { values, ...lists } = mine
      return Object.fromEntries([...Object.entries(lists), ...VALUES.map((key) => [key, whole(key, values)] as const)].filter(([k, v]) => !same(v, k in lists ? state.known[k as List] : whole(k, state.known.values))))
    },
  }
}
export type HandWins = ReturnType<typeof createHandWins>
