import { changesOf, keyed, renamed, type FilmNow, type PartNow } from '../crew/changes'
import { drawings } from '../crew/page-parts'
import type { PartEdit } from '../viewer/edits'
import { fullColour, type FilmPart } from '../viewer/parts'

/**
 * How a film was really made (ADR 0026): what each save of it changed, by whom and when. Pure. KapeCut keeps it in the Project
 * (src/main/build-history.ts) and a Replay build goes by it. What differs between two states is what crew/changes.ts says; here it is
 * put down with its values, joined to what was known, and read back for a film as it is now.
 */
export type By = 'ai' | 'check' | 'hand'
type What = 'start' | 'end' | 'words' | 'colour' | 'size' | 'place' | 'ease'
type Value = number | string | number[]
/** One thing that got another value. key: as crew/changes.ts names it. */
type Fixed = { key: string; what: What; was: Value; now: Value }
/** drew: Parts that were there and got their drawing with this save (a long Scene is saved in steps, ADR 0022). redrew: whose drawing became another. */
export type Save = { at: number; by: By; came: string[]; gone: string[]; fixed: Fixed[]; drew: string[]; redrew: string[] }
/** The code that draws each Part, by its page and id, as a short sum of it: only whether it is another is asked. */
export type Draws = Record<string, string>
/** film, draws: as last seen. base: what was there when KapeCut began to look: how that was made is not known. */
export type History = { version: 1; film: FilmNow; draws: Draws; base: string[]; saves: Save[] }

export const MOST_SAVES = 150
export const MOST_FIXES = 600
/** A film of more than this has none: it would be a file of many MB, written at each save. */
export const MOST_THINGS = 1500
export const MOST_BYTES = 2 ** 20
const TEXT = 120

type Row = { file: string; start: number; end: number; speed?: number; hold?: number; off?: boolean; error?: string }
type Sound = { file: string; start: number; from?: number; to?: number; volume?: number; muted?: boolean }

/** The film as changes.ts compares it, under the same names as in the Crew's own show of a save. values: a Part's, with the hand edits over them. */
export function filmNow(rows: readonly Row[], parts: readonly FilmPart[], values: (part: FilmPart) => PartEdit | undefined, sounds: readonly Sound[]): FilmNow {
  const names = keyed(rows, (r) => r.file)
  const heard = keyed(sounds, (s) => s.file)
  const keys = partKeys(names, parts)
  return {
    strips: rows.map(({ file, start, end, speed, hold, off }, i) => ({ key: names[i], file, start, end, speed, hold, off })),
    parts: parts.map((p, i) => ({ key: keys[i], strip: names[p.scene], file: p.file, id: p.id, lane: p.lane, label: p.label, from: p.from, to: p.to, color: p.color && fullColour(p.color), box: p.box, values: p.moves ? undefined : values(p) })),
    sounds: sounds.map(({ file, start, from, to, volume = 1, muted }, i) => ({ key: `sound ${heard[i]}`, file, start, from, to, volume, muted })),
  }
}
const partKeys = (names: readonly string[], parts: readonly FilmPart[]) => keyed(parts, (p) => (p.id ? `${names[p.scene]} #${p.id}` : `${names[p.scene]} ${p.lane} ${p.label}`))
/** The names of a film's Scenes and Parts, in its own order. */
export function namesOf(scenes: readonly { file: string }[], parts: readonly FilmPart[]) {
  const names = keyed(scenes, (s) => s.file)
  return [...names, ...partKeys(names, parts)]
}

/** Of pages built in steps; in others no Part has a drawing of its own to tell. */
export function drawsOf(pages: ReadonlyMap<string, string>): Draws {
  const sum = (text: string) => {
    let h = 0x811c9dc5
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
    return (h >>> 0).toString(36)
  }
  return Object.fromEntries([...pages].flatMap(([file, text]) => [...drawings(text)].map(([id, code]) => [`${file} ${id}`, sum(code)])))
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const cut = (s: string) => s.slice(0, TEXT)
const sizeOf = (p: PartNow) => [p.values?.w ?? p.box?.w, p.values?.h ?? p.box?.h, p.values?.size].filter(num)
const placeOf = (p: PartNow) => [p.values?.x ?? p.box?.x, p.values?.y ?? p.box?.y].filter(num)
const easeOf = (p: PartNow) => p.values?.ease
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** What a save did, null for nothing. was, is: how the Parts are drawn before and after it. */
export function saveOf(before: FilmNow, after: FilmNow, by: By, at: number, was: Draws = {}, is: Draws = {}): Save | null {
  const names = new Map(renamed(before.parts, after.parts))
  const old = new Map(before.parts.map((p) => [names.get(p.key) ?? p.key, p]))
  const now = new Map(after.parts.map((p) => [p.key, p]))
  const save: Save = { at, by, came: [], gone: [], fixed: [], drew: [], redrew: [] }
  const put = (key: string, what: What, was: Value, is: Value) => void (same(was, is) || save.fixed.push({ key, what, was, now: is }))
  for (const c of changesOf(before, after)) {
    if (c.kind === 'added') save.came.push(c.key)
    if (c.kind === 'removed') save.gone.push(c.key)
    const [a, b] = c.on === 'part' ? [old.get(c.key), now.get(c.key)] : []
    if (!a || !b) continue
    if (c.kind === 'moved' || (c.kind === 'cut' && c.end === 'start')) put(c.key, 'start', a.from, b.from)
    if (c.kind === 'moved' || (c.kind === 'cut' && c.end === 'end')) put(c.key, 'end', a.to, b.to)
    if (c.kind === 'words') put(c.key, 'words', cut(c.was), cut(c.now))
    if (c.kind === 'colour') put(c.key, 'colour', c.was, c.now)
    if (c.kind === 'place') for (const [what, of] of [['size', sizeOf], ['place', placeOf]] as const) if (of(a).length > 1 && of(a).length === of(b).length) put(c.key, what, of(a), of(b))
    if (c.kind === 'other' && easeOf(a) && easeOf(b)) put(c.key, 'ease', easeOf(a)!, easeOf(b)!)
  }
  // A Scene that comes brings its Parts, which changes.ts does not list
  const came = new Set(save.came)
  for (const p of after.parts) if (came.has(p.strip)) (save.came.push(p.key), came.add(p.key))
  const seen = new Set<string>()
  for (const { key, file, id } of after.parts) {
    const name = `${file} ${id}`
    if (!id || seen.has(name) || came.has(key) || !is[name] || is[name] === was[name]) continue
    seen.add(name) // a page that plays twice is drawn once
    ;(was[name] ? save.redrew : save.drew).push(key)
  }
  return save.came.length + save.gone.length + save.fixed.length + save.drew.length + save.redrew.length ? save : null
}

/** The history with one more state of the film. begun: KapeCut has seen this film from its first Scene on. draws: undefined for pages that could not be read. null: too much to keep. */
export function withFilm(history: History | null, film: FilmNow, by: By, at: number, begun = false, draws?: Draws): History | null {
  if (film.strips.length + film.parts.length + film.sounds.length > MOST_THINGS) return null
  const nothing: FilmNow = { strips: [], parts: [], sounds: [] }
  if (!history && !begun) return { version: 1, film, draws: draws ?? {}, base: [...film.strips, ...film.parts].map((t) => t.key), saves: [] }
  const was = history ?? { version: 1, film: nothing, draws: {}, base: [], saves: [] }
  const is = draws ?? was.draws
  const save = saveOf(was.film, film, by, at, was.draws, is)
  if (!save) return same([was.film, was.draws], [film, is]) ? was : { ...was, film, draws: is }
  // One without an id goes by its words: what was known of it stays known under the new ones
  const names = new Map(renamed(was.film.parts, film.parts))
  const name = (key: string) => names.get(key) ?? key
  const next: History = {
    version: 1,
    film,
    draws: is,
    base: names.size ? was.base.map(name) : was.base,
    saves: [...(names.size ? was.saves.map((s) => ({ ...s, came: s.came.map(name), drew: s.drew.map(name), redrew: s.redrew.map(name), fixed: s.fixed.map((f) => ({ ...f, key: name(f.key) })) })) : was.saves), save],
  }
  return bounded(next)
}
/** What is too old to keep is only known to have been there. */
function bounded(h: History): History {
  let count = h.saves.reduce((sum, s) => sum + s.fixed.length, 0)
  let from = 0
  while (from < h.saves.length - 1 && (h.saves.length - from > MOST_SAVES || count > MOST_FIXES)) count -= h.saves[from++].fixed.length
  if (!from && count <= MOST_FIXES) return h
  const there = new Set([...h.film.strips, ...h.film.parts].map((t) => t.key))
  const saves = h.saves.slice(from)
  if (count > MOST_FIXES) saves[0] = { ...saves[0], fixed: saves[0].fixed.slice(0, MOST_FIXES) }
  return { ...h, base: [...new Set([...h.base, ...h.saves.slice(0, from).flatMap((s) => s.came)])].filter((k) => there.has(k)), saves }
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.length <= 1000
const WHAT: readonly What[] = ['start', 'end', 'words', 'colour', 'size', 'place', 'ease']
const isValue = (what: What, v: unknown) => (what === 'start' || what === 'end' ? num(v) : what === 'size' || what === 'place' ? Array.isArray(v) && v.length >= 2 && v.length <= 3 && v.every(num) : isText(v))
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
/** A history out of a file, which anyone can write: a checked copy, null when it is none. */
export function asHistory(json: any): History | null {
  if (json?.version !== 1 || typeof json.film !== 'object' || !json.film) return null
  const { strips, parts, sounds } = json.film
  const things = (l: unknown) => Array.isArray(l) && l.every((t: any) => typeof t === 'object' && t && isText(t.key) && isText(t.file))
  if (!things(strips) || !things(parts) || !things(sounds) || strips.length + parts.length + sounds.length > MOST_THINGS) return null
  if (!strips.every((s: any) => num(s.start) && num(s.end)) || !parts.every((p: any) => isText(p.strip) && isText(p.lane) && isText(p.label) && num(p.from) && num(p.to)) || !sounds.every((s: any) => num(s.start))) return null
  const saves = list(json.saves).slice(-MOST_SAVES).flatMap((s: any): Save[] => {
    if (!s || !num(s.at) || !['ai', 'check', 'hand'].includes(s.by)) return []
    const fixed = list(s.fixed).slice(0, MOST_FIXES).flatMap((f: any): Fixed[] => (f && isText(f.key) && WHAT.includes(f.what) && isValue(f.what, f.was) && isValue(f.what, f.now) ? [{ key: f.key, what: f.what, was: f.was, now: f.now }] : []))
    return [{ at: s.at, by: s.by, came: list(s.came).filter(isText), gone: list(s.gone).filter(isText), fixed, drew: list(s.drew).filter(isText), redrew: list(s.redrew).filter(isText) }]
  })
  const draws = Object.fromEntries(Object.entries(typeof json.draws === 'object' && json.draws ? json.draws : {}).filter((e): e is [string, string] => isText(e[0]) && isText(e[1])).slice(0, MOST_THINGS))
  return { version: 1, film: { strips, parts, sounds }, draws, base: list(json.base).filter(isText), saves }
}

/** A correction as a replay shows it, once. save: with which it came. short: for the picture. */
export type Fix = Fixed & { by: By; save: number; says: string; short: string }
/** A Part that got its drawing after it came, or another one. */
export type Drew = { key: string; save: number; by: By; again: boolean }
/** came: by name, the save a thing came with; 0 for what was there before. drew: in the order it was. gone: what was taken out again, for the log. */
export type Story = { came: ReadonlyMap<string, number>; fixes: Fix[]; drew: Drew[]; gone: { save: number; name: string }[] }
const MOST_SHOWN = 24

/**
 * What the history says about the film as it is now. Only what leads to it: a value that was put back is no correction, and where
 * the last one known is not the film's own nothing is said of it at all.
 */
export function storyOf(history: History | null, now: FilmNow): Story | null {
  if (!history || !history.saves.length) return null
  const parts = new Map(now.parts.map((p) => [p.key, p]))
  const there = new Set([...now.strips, ...now.parts].map((t) => t.key))
  const came = new Map<string, number>(history.base.map((k) => [k, 0]))
  const chains = new Map<string, Fix[]>()
  const gone: Story['gone'] = []
  let drew: Drew[] = []
  for (const [i, s] of history.saves.entries()) {
    for (const key of s.gone) {
      if (!there.has(key) && !key.startsWith('sound ')) gone.push({ save: i + 1, name: nameIn(key) })
      for (const what of WHAT) chains.delete(`${what} ${key}`) // it is another one if it comes again
      drew = drew.filter((d) => d.key !== key)
    }
    for (const key of s.came) came.set(key, i + 1)
    for (const again of [false, true]) for (const key of again ? s.redrew : s.drew) if (parts.has(key)) drew.push({ key, save: i + 1, by: s.by, again })
    for (const f of s.fixed) {
      const part = parts.get(f.key)
      if (!part) continue
      const at = `${f.what} ${f.key}`
      const chain = chains.get(at) ?? []
      const back = chain.findIndex((c) => same(c.was, f.now))
      if (back >= 0) chain.splice(back)
      else chain.push({ ...f, by: s.by, save: i + 1, says: '', short: '' })
      chains.set(at, chain)
    }
  }
  const isNow = (f: Fix) => {
    const p = parts.get(f.key)!
    const value: Record<What, unknown> = { start: p.from, end: p.to, words: cut(p.values?.text ?? p.label), colour: p.values?.color ?? p.color, size: sizeOf(p), place: placeOf(p), ease: easeOf(p) }
    const is = value[f.what]
    return f.what === 'colour' ? String(is).toLowerCase() === String(f.now).toLowerCase() : num(is) ? Math.abs(is - (f.now as number)) < 2e-3 : same(is, f.now)
  }
  const fixes = [...chains.values()].filter((c) => c.length && isNow(c.at(-1)!) && c.every((f, i) => !i || same(c[i - 1].now, f.was))).flat()
  const shown = fixes.sort((a, b) => a.save - b.save).slice(-MOST_SHOWN)
  // One whose earlier values are not told would start from the wrong one
  const whole = shown.filter((f) => fixes.filter((g) => g.key === f.key && g.what === f.what).every((g) => shown.includes(g)))
  // A thing whose coming is not known was there before all that is
  for (const key of there) if (!came.has(key)) came.set(key, 0)
  return { came, fixes: whole.map((f) => ({ ...f, ...wordsOf(f, parts.get(f.key)!.label) })), drew: [...drew.filter((d) => !d.again), ...drew.filter((d) => d.again).slice(-MOST_SHOWN)].sort((a, b) => a.save - b.save), gone }
}
const nameIn = (key: string) => key.replace(/^.*?(?: #| (?:layout|type|camera|light) )/, '')
export const BY: Record<By, string> = { ai: '', check: ' after the check', hand: ' by hand' }
function wordsOf({ what, was, now, by }: Fix, label: string): { says: string; short: string } {
  const at = (v: Value) => `${(v as number).toFixed(2)}s`
  const [a, b] = [was as number[], now as number[]]
  const px = (v: number) => String(Math.round(v))
  // Letters are what one sees of words: their size, where that is what changed; else the side that changed
  const side = a.length > 2 && a[2] !== b[2] ? 2 : a[0] !== b[0] ? 0 : 1
  const short = what === 'size' ? `${px(a[side])} to ${px(b[side])} px` : what === 'place' ? `${a.map(px).join(', ')} to ${b.map(px).join(', ')}` : what === 'start' || what === 'end' ? `${at(was)} to ${at(now)}` : `${was} to ${now}`
  const verb = what === 'start' ? 'starts' : what === 'end' ? 'ends' : what === 'words' ? 'says' : what === 'colour' ? 'in' : what === 'ease' ? 'comes in with' : 'from'
  return { says: `${label} ${verb} ${short}${BY[by]}`, short }
}
