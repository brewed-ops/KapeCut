import { clipName } from '../viewer/clip-name'
import type { Member } from '../crew/motion'
import { currentPart, fullColour, lightColours, PART_EASES } from '../viewer/parts'
import type { Clip, Film, Rect, View } from './replay'
import { BY, type Drew, type Fix } from './story'

/**
 * What there is to do in a Replay build (ADR 0026): the film taken apart into true steps, each once and each with its reason. Pure, and
 * without times but for those of the Stage: replay.ts says when each is done and by which arrow. An arrow has no other work than these.
 */
export type Spot =
  /** A thing of the window the first ones wait at before the key: a tab, a button, a corner of the Stage. */
  | { on: 'home'; k: number }
  /** A clip: where it is carried, one of its ends, the letter that is typed, all along it, or a moment of the film on it. */
  | { on: 'clip'; i: number; at: 'body' | 'start' | 'end' | 'words' | 'along' | number }
  | { on: 'card'; v: number; i: number }
  /** What is drawn round a Part on the Stage: its corner, a side, where it stands, or along it. */
  | { on: 'mark'; what: string; at: 'corner' | 'right' | 'foot' | 'top' | 'along' }
  | { on: 'code'; scene: number; row: number }
  /** A moment on a Lane without clips of ours: the dots, a sound. */
  | { on: 'lane'; lane: 'moves' | 'sound'; row: number; from: number; to: number }
  | { on: 'panel'; panel: 'motion' | 'light' | 'scenes' | 'parts'; k: number }
  | { on: 'meet'; x: number; y: number }
  | { on: 'dock' }

/** start, end: that end is drawn out from one share of its length to another. words: from one text to another, a letter at a time. */
export type ClipWork = { how: 'start' | 'end'; from: number; to: number } | { how: 'words'; was: string; now: string }
/** Drawn round a Part on the Stage while an arrow gives it a value. box: Design px, as it is in the end. grow: the share it starts from. by: how far off it was. */
export type Mark = { /** What of it is drawn: its left and right, its top and bottom, its corners, the lines it stands on, or all of it. */ draws: 'wide' | 'high' | 'corners' | 'lines' | 'whole'; box: Rect; grow: [number, number]; by: [number, number]; turn: number; color?: string; says?: string }
export type Step = {
  /** Its name, and the only one of that name in a replay. */
  what: string
  /** In words, for the Crew log. */
  says: string
  who: Member
  on: Spot
  /** Frames it takes. */
  len: number
  /** The clip it is about; replay.ts has it wait until that lies there. */
  clip: number
  /** Later ones are done later, and left out first when a film has too many. */
  rank: number
  /** Fixed: the Frame it begins. */
  at?: number
  /** Not before these are done. */
  needs?: string[]
  /** Not before all that came with this save or an earlier one is there. */
  save?: number
  work?: ClipWork
  mark?: Mark
  code?: { scene: number; line: number; text: string }
  /** It is done with a press. */
  tap?: true
  /** The log is silent about it. */
  quiet?: true
}

const { min, max, round, abs, ceil } = Math
const seconds = (t: number) => `${t.toFixed(2)}s`
const px = (n: number) => String(round(n))
const LETTERS = 60 // of a name that is typed

/** The lines of a Scene's page that are about something of it, as they stand in the file: each line for one thing only. */
export function linesAbout(text: string, parts: readonly { id?: string; label: string }[]) {
  const lines = text.slice(0, 400_000).split('\n').map((l) => l.replace(/\r$/, ''))
  const free = new Set(lines.flatMap((l, i) => (/[\w'"]/.test(l) && !/^\s*(\/\/|\/?\*|<!--)/.test(l) ? [i] : [])))
  const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const find = (test: RegExp) => [...free].filter((i) => test.test(lines[i]))
  // First where each is declared, so that no other takes that line
  const own = parts.map((p) => {
    const [line] = p.id ? find(new RegExp(`\\bid:\\s*['"\`]${escaped(p.id)}['"\`]`)) : p.label ? find(new RegExp(`['"\`]${escaped(p.label)}['"\`]`)) : []
    if (line !== undefined) free.delete(line)
    return line === undefined ? [] : [line]
  })
  const page = find(/<canvas|\bTOTAL\s*=|\bPARTS\s*=|\bEVENTS\s*=|\brenderAt\s*=/)
  for (const i of page) free.delete(i)
  const more = parts.map((p) => (p.id ? find(new RegExp(`\\b${escaped(p.id)}\\b`)) : []))
  for (let n = 0; more.some((m) => n < m.length); n++) for (const [i, m] of more.entries()) if (n < m.length && free.delete(m[n])) own[i].push(m[n])
  const rest = find(/^\s*(async )?function\b|^\s*(const|let|class) \w+/)
  return { lines, own, page, rest }
}

type Told = { film: Film; clips: readonly Clip[]; views: readonly View[]; moments: readonly number[]; here: readonly Member[]; fixes: readonly Fix[]; drew: readonly Drew[]; /** The last Frame of work. */ last: number }

/** Every step of a film. Of a clip that no arrow brings there is none. */
export function stepsOf({ film, clips, views, moments, here, fixes, drew, last }: Told): Step[] {
  const { scenes, parts, sounds, size } = film
  const steps: Step[] = []
  const under = film.unseen
  // What is out of view is there in the end, but no arrow goes to it: it would hang at the edge of the panel, or over nothing
  const add = (s: Step) => {
    if (under && s.on.on === 'panel' && (s.on.panel === 'scenes' ? under.tiles[s.on.k] : s.on.panel === 'parts' ? s.on.k >= under.rows : under.panels.includes(s.on.panel))) return
    if (under && s.on.on === 'code' && under.panels.includes('code')) return
    if (under && (s.on.on === 'clip' ? under.clips[s.on.i] : s.on.on === 'lane' && (s.on.lane === 'moves' ? under.moves : under.sounds[s.on.row]))) return
    steps.push(s)
  }
  const can = (m: Member, or: Member = 'scenes'): Member => (here.includes(m) ? m : here.includes(or) ? or : 'scenes')
  const partClip = (i: number) => scenes.length + i
  const colours = lightColours(parts).map((c) => c.color) // a swatch each
  const boxOf = (i: number): Rect | undefined => parts[i].box
  const fixesOf = (key: string, what: Fix['what']) => fixes.filter((f) => f.key === key && f.what === what)
  /** The views that show Part i, its own first. */
  const showing = (i: number) => views.flatMap((v, n) => (moments[v.picture] >= parts[i].start && moments[v.picture] < parts[i].end ? [n] : [])).sort((a, b) => Number(views[b].part === i) - Number(views[a].part === i) || a - b)
  /** The picture that lies on the Stage at a Frame shows Part i. */
  const shownAt = (i: number, f: number) => {
    const t = moments[views.filter((v) => v.a + 2 <= f).at(-1)!.picture]
    return t >= parts[i].start && t < parts[i].end
  }
  const busy = new Map<number, number>() // how many are at work on the picture of a view
  const drawnAt = new Map<number, { at: number; stage: boolean }>() // when a Part gets its drawing, if that came later than itself
  /** When something is done to Part i on the Stage: while its picture is there, and it is drawn. from, to: and then only. most: with so many at work there. */
  const onStage = (i: number, only?: number, from = 0, to = last - 6, most = 8): number | undefined => {
    for (const view of only === undefined ? showing(i).filter((v) => !views[v].fix) : [only]) {
      const n = busy.get(view) ?? 0
      const at = max(views[view].a + 11 + n * 2, from)
      if (n >= most || at < clips[partClip(i)].land || at > to || at < (drawnAt.get(i)?.at ?? 0)) continue
      if (!shownAt(i, at)) continue
      busy.set(view, n + 1)
      return at
    }
  }

  // The list of Parts is that of the Scene on the Stage: from when until when each has it, and when a Part goes into it
  const shows = scenes.map((_, i) => {
    const runs = views.flatMap((v, n) => (v.scene === i && views[n - 1]?.scene !== i ? [{ from: v.a, to: (views.slice(n).find((w) => w.scene !== i)?.a ?? last) - 6 }] : []))
    return runs.sort((a, b) => b.to - b.from - (a.to - a.from))[0]
  })
  // The Motion panel has the curve of one Part at a time: while a picture is there in which it is this one's
  const curveOf = (t: number) => currentPart(parts.filter((p) => p.start <= t && t < p.end))
  const curveAt = (i: number): { at: number; len: number } | undefined => {
    for (const [n, v] of views.entries()) {
      const [at, to] = [max(v.a + 1, clips[partClip(i)].land - 5), (views[n + 1]?.a ?? last) - 6]
      const len = min(18, to - at)
      const t = moments[v.picture]
      if (len >= 7 && [t, t + ((at + len - v.a) * 0.4) / 60].every((t) => curveOf(t) === parts[i])) return { at, len } // the film goes on a little under it
    }
  }
  const inList = new Map<number, number>()
  const listAt = (i: number, row: number): number | undefined => {
    const run = shows[parts[i].scene]
    if (!run || (under && row >= under.rows)) return
    const mine = inList.get(parts[i].scene) ?? 0
    const at = max(clips[partClip(i)].land + 8, run.from + 14 + mine * 4)
    if (at + 12 > run.to) return // it is just there
    inList.set(parts[i].scene, mine + 1)
    return at
  }

  // The drawings come in the order they were saved: each save has the time from its first picture to that of the next one
  const later = drew.flatMap((d) => {
    const i = clips.findIndex((c) => c.key === d.key) - scenes.length
    return d.again || i < 0 || !clips[partClip(i)].flies ? [] : [{ i, save: d.save }]
  })
  const saveOf = new Map(later.map((d) => [d.i, d.save]))
  const pictured = views.flatMap((v) => (v.own && v.part !== null && saveOf.has(v.part) ? [{ part: v.part, a: v.a, save: saveOf.get(v.part)! }] : []))
  const saves = [...new Set(later.map((d) => d.save))].sort((a, b) => a - b)
  let earliest = 0
  for (const save of saves) {
    const from = max(earliest, pictured.find((v) => v.save >= save)?.a ?? 0)
    const to = max(from, min(last - 14, (pictured.find((v) => v.save > save)?.a ?? last) - 4))
    // On the Stage first the one its picture is for, then one whose clip is out of view: it is seen nowhere else
    const first = ({ i }: { i: number }) => (pictured.some((v) => v.part === i) ? 0 : under?.clips[partClip(i)] ? 1 : 2)
    const these = later.filter((d) => d.save === save).sort((a, b) => first(a) - first(b))
    for (const [k, { i }] of these.entries()) {
      const stage = boxOf(i) && parts[i].lane !== 'camera' ? onStage(i, undefined, from, to, 4) : undefined
      const at = stage ?? min(last - 14, max(from + 7 + round((k * max(0, to - from - 7)) / these.length), clips[partClip(i)].land + 7))
      drawnAt.set(i, { at, stage: stage !== undefined })
      earliest = max(earliest, at)
    }
  }

  for (const [i, s] of scenes.entries()) {
    const c = clips[i]
    if (!c.flies) continue
    const name = `scene ${i}`
    add({ what: `${name} comes`, says: `cut ${clipName(s.file)} at ${seconds(s.start)}`, who: 'scenes', on: { on: 'clip', i, at: 'body' }, len: 0, clip: i, rank: 0 })
    if (s.end <= s.start) continue
    add({ what: `${name} length`, says: `${clipName(s.file)} plays ${seconds(s.end - s.start)}`, who: 'scenes', on: { on: 'clip', i, at: 'end' }, len: 16, clip: i, rank: 0.2, at: c.land + 5, work: { how: 'end', from: 0.14, to: 1 } })
    if (s.speed && s.speed !== 1) add({ what: `${name} speed`, says: `${clipName(s.file)} at ${s.speed}x`, who: 'scenes', on: { on: 'clip', i, at: 'body' }, len: 10, clip: i, rank: 2, needs: [`${name} length`], tap: true })
    const join = film.joins?.find((j) => j.scene === i)
    if (join) add({ what: `${name} join`, says: `${join.kind} into ${clipName(s.file)}`, who: 'scenes', on: { on: 'clip', i, at: 'start' }, len: 12, clip: i, rank: 2, needs: [`${name} length`], tap: true })
    add({ what: `${name} listed`, says: `${clipName(s.file)} in Media`, who: 'scenes', on: { on: 'panel', panel: 'scenes', k: i }, len: 10, clip: i, rank: 2.5, tap: true })
  }

  for (const [i, p] of parts.entries()) {
    const n = partClip(i)
    if (!clips[n].flies) continue
    const [name, key] = [`part ${i}`, clips[n].key]
    const v = film.values?.[i]
    const lane = p.lane
    const needs: string[] = []
    const own = (s: Omit<Step, 'clip' | 'what'> & { name: string }) => {
      const { name: what, ...rest } = s
      add({ ...rest, clip: n, what: `${name} ${what}` })
      needs.push(`${name} ${what}`)
    }
    add({ what: `${name} comes`, says: `${p.label} placed`, who: lane, on: { on: 'clip', i: n, at: 'body' }, len: 0, clip: n, rank: 0 })

    // Its times: it lands as a short piece and each end is drawn to where it is, or to where it was first
    const long = p.end - p.start
    const whole = p.begins && abs(long - (p.to - p.from)) < 0.01
    const chain = (what: 'start' | 'end') => {
      const all = whole ? fixesOf(key, what) : [] // one that its Strip cuts or slows down has other lengths here
      const share = (t: number) => (t - p.from) / max(1e-6, p.to - p.from)
      const first = all.length ? share(all[0].was as number) : what === 'start' ? 0 : 1
      own({ name: what, says: `${p.label} ${what === 'start' ? 'from' : 'to'} ${seconds(what === 'start' ? p.start : p.end)}`, who: lane, on: { on: 'clip', i: n, at: what }, len: 12 + min(16, round(30 * (long / film.duration))), rank: what === 'start' ? 0.5 : 0.7, work: { how: what, from: what === 'start' ? 0.3 : 0.62, to: first } })
      all.forEach((f, k) => own({ name: `${what} fix ${k}`, says: f.says, who: fixer(f, lane), on: { on: 'clip', i: n, at: what }, len: 16, rank: 5, save: f.save, needs: [`${name} ${k ? `${what} fix ${k - 1}` : what}`], work: { how: what, from: share(f.was as number), to: share(f.now as number) } }))
    }
    if (p.begins) chain('start')
    chain('end')
    if (lane === 'type' && p.label) {
      const said = fixesOf(key, 'words')
      const text = (s: unknown) => String(s).slice(0, LETTERS)
      const first = said.length ? text(said[0].was) : p.label.slice(0, LETTERS)
      own({ name: 'words', says: `typed ${first}`, who: 'type', on: { on: 'clip', i: n, at: 'words' }, len: 8 + min(34, ceil(first.length * 1.3)), rank: 0.6, work: { how: 'words', was: '', now: first } })
      said.forEach((f, k) => own({ name: `words fix ${k}`, says: f.says, who: fixer(f, 'type'), on: { on: 'clip', i: n, at: 'words' }, len: 20, rank: 5, save: f.save, needs: [`${name} ${k ? `words fix ${k - 1}` : 'words'}`], work: { how: 'words', was: text(f.was), now: k === said.length - 1 ? p.label.slice(0, LETTERS) : text(f.now) } }))
    }

    // Its values on the Stage, while its picture is there
    const box = boxOf(i)
    const stage = (what: string, says: string, who: Member, mark: Omit<Mark, 'box'>, len = 13, at: (Spot & { on: 'mark' })['at'] = 'corner', view?: number) => {
      const from = box && onStage(i, view)
      if (!box || from === undefined) return false
      const id = `${name} ${what}`
      add({ what: id, says, who, on: { on: 'mark', what: id, at }, len, clip: n, rank: 1, at: from, mark: { ...mark, box } })
      return true
    }
    const plain = { draws: 'whole' as const, grow: [1, 1] as [number, number], by: [0, 0] as [number, number], turn: 0 }
    // It was there without a drawing, and got one with a later save
    const mine = drew.filter((d) => d.key === key)
    const first = mine.find((d) => !d.again)
    if (first) {
      const { at, stage: there } = drawnAt.get(i)!
      const one = { name: 'drawn', says: `${p.label} drawn${BY[first.by]}`, who: lane, at }
      if (there) own({ ...one, on: { on: 'mark', what: `${name} drawn`, at: 'corner' }, len: 16, rank: 1, mark: { ...plain, grow: [1, 0.04], box: box! } })
      else own({ ...one, on: { on: 'clip', i: n, at: 'body' }, len: 12, rank: 1, tap: true })
    }
    for (const [k, d] of mine.filter((d) => d.again).entries()) own({ name: `drawn again ${k}`, says: `${p.label} drawn again${BY[d.by]}`, who: d.by === 'check' ? 'review' : lane, on: { on: 'clip', i: n, at: 'body' }, len: 12, rank: 5, save: d.save, needs: [...needs], tap: true })
    if (box && lane !== 'camera') {
      stage('stands', `${p.label} at ${px(box.x)}, ${px(box.y)}`, lane, { ...plain, draws: 'lines', by: [size.w * 0.12, size.h * 0.08] }, 13, 'top')
      stage('width', `${p.label} ${px(box.w)} px wide`, lane, { ...plain, draws: 'wide', grow: [0.3, 1], says: `${px(box.w)} px` }, 14, 'right')
      stage('height', `${p.label} ${px(box.h)} px high`, lane, { ...plain, draws: 'high', grow: [1, 0.4] }, 14, 'foot')
      if (lane === 'type' && typeof v?.size === 'number') stage('letters', `${p.label} in letters of ${px(v.size)} px`, lane, { ...plain, draws: 'corners', grow: [0.5, 0.5], says: `letters ${px(v.size)} px` }, 14)
      if (typeof v?.turn === 'number' && abs(v.turn) > 0.05) stage('turn', `${p.label} turned ${round(v.turn)} degrees`, lane, { ...plain, turn: v.turn })
      if (p.color && lane !== 'light') stage('colour', `${p.label} in ${fullColour(p.color)}`, can('light', lane), { ...plain, color: fullColour(p.color) }, 13, 'along')
    } else if (p.color && lane !== 'light') own({ name: 'colour', says: `${p.label} in ${fullColour(p.color)}`, who: can('light', lane), on: { on: 'clip', i: n, at: 'body' }, len: 10, rank: 2, tap: true })
    if (lane === 'camera') {
      const from = onStage(i)
      if (from !== undefined) {
        const id = `${name} move`
        add({ what: id, says: `${p.label}, ${seconds(p.end - p.start)}`, who: 'camera', on: { on: 'mark', what: id, at: 'corner' }, len: 20, clip: n, rank: 1, at: from, mark: { ...plain, ...moveOf(p.label, size) } })
      }
    }
    // What was put right: in its own picture, or right after the one before; and on its clip where the Stage has no time for it
    let before: { what: string; at?: number } | null = null
    const onIt = fixes.filter((f) => f.key === key && (f.what === 'size' || f.what === 'place'))
    for (const [k, f] of onIt.entries()) {
      const view = views.findIndex((w) => w.fix === f)
      const next: number | undefined = before && before.at !== undefined ? before.at + 20 : undefined
      // None on the Stage so late that there is no time for those after it
      let at: number | undefined = !box || (before && next === undefined) ? undefined : view >= 0 ? onStage(i, view) : next
      if (at !== undefined && next !== undefined) at = max(at, next)
      if (at !== undefined && (at > last - 20 || !shownAt(i, at) || (k < onIt.length - 1 && at + 24 * (onIt.length - k) > last - 14))) at = undefined
      const what = `${name} ${f.what} fix ${k}`
      const [was, now] = [f.was as number[], f.now as number[]]
      const off: Pick<Mark, 'grow' | 'by'> = f.what === 'size' ? { grow: [was[0] / max(1, now[0]), was[1] / max(1, now[1])], by: [0, 0] } : { grow: [1, 1], by: [was[0] - now[0], was[1] - now[1]] }
      const one = { what, says: f.says, who: fixer(f, lane), clip: n, len: 18 }
      if (at !== undefined) add({ ...one, on: { on: 'mark', what, at: 'corner' }, rank: 1, at, mark: { ...plain, ...off, says: f.short, box: box! } })
      else add({ ...one, on: { on: 'clip', i: n, at: 'body' }, len: 12, rank: 5, save: f.save, needs: before ? [before.what] : [], tap: true })
      before = { what, at }
    }

    for (const [k, f] of fixes.filter((f) => f.key === key && (f.what === 'colour' || f.what === 'ease')).entries())
      own({ name: `value fix ${k}`, says: f.says, who: fixer(f, f.what === 'colour' ? can('light', lane) : lane), on: { on: 'clip', i: n, at: 'body' }, len: 12, rank: 5, save: f.save, needs: [...needs], tap: true })
    if (lane === 'light' && p.color) own({ name: 'light', says: `${p.label} ${fullColour(p.color)}`, who: 'light', on: { on: 'panel', panel: 'light', k: colours.indexOf(fullColour(p.color)) }, len: 12, rank: 1, tap: true })
    const curve = p.ease && curveAt(i)
    if (p.ease && curve) own({ name: 'ease', says: `${p.label} comes in with ${p.ease}`, who: lane, on: { on: 'panel', panel: 'motion', k: PART_EASES.indexOf(p.ease) }, ...curve, rank: 1.4 })
    for (const [k, point] of (p.points ?? []).slice(0, 24).entries()) own({ name: `point ${k}`, says: `${p.label} point at ${seconds(point.time)}`, who: lane, on: { on: 'clip', i: n, at: point.time }, len: 7, rank: 2 + k * 0.1, needs: [`${name} end`], tap: true })
    if (p.begins) own({ name: 'moment', says: `${p.label} begins at ${seconds(p.start)}`, who: lane, on: { on: 'lane', lane: 'moves', row: 0, from: p.start, to: p.start }, len: 12, rank: 1.8, tap: true })
    const listed = parts.flatMap((q, k) => (q.scene === p.scene ? [k] : [])).indexOf(i)
    const at = listAt(i, listed)
    if (at !== undefined) own({ name: 'listed', says: `${p.label} in the list of Parts`, who: lane, on: { on: 'panel', panel: 'parts', k: listed }, len: 12, rank: 2.2, at, tap: true })
    add({ what: `${name} checked`, says: `${p.label} in its place`, who: 'review', on: { on: 'clip', i: n, at: 'along' }, len: 26, clip: n, rank: 6, needs: [...needs], tap: true })
    for (const end of p.begins ? (['start', 'end'] as const) : (['end'] as const)) add({ what: `${name} ${end} checked`, says: `${p.label} ${end === 'start' ? 'begins' : 'ends'} where it should`, who: 'review', on: { on: 'clip', i: n, at: end }, len: 14, clip: n, rank: 6.5, needs: [...needs], tap: true, quiet: true })
  }

  // And each Part is looked at again in the later pictures that have it, along the whole of it: by its own member and by review in turn
  for (const [n, v] of views.entries()) {
    const t = moments[v.picture]
    const again = parts.flatMap((p, i) => (p.box && p.lane !== 'camera' && i !== v.part && clips[partClip(i)].flies && clips[partClip(i)].land + 25 < v.a && p.start <= t && t < p.end ? [i] : []))
    for (const [k, i] of again.slice(-5).entries()) {
      const at = onStage(i, n)
      if (at === undefined) continue
      const what = `part ${i} seen ${n}`
      add({ what, says: `${parts[i].label} seen at ${seconds(t)}`, who: (n + k) % 2 ? 'review' : parts[i].lane, on: { on: 'mark', what, at: 'along' }, len: 13, clip: partClip(i), rank: 1, at, mark: { draws: 'whole', grow: [1, 1], by: [0, 0], turn: 0, box: parts[i].box! }, quiet: true })
    }
  }

  for (const [n, v] of views.entries())
    v.cards.forEach((_, i) => {
      const about = v.of[i]
      const t = moments[v.picture]
      const comes = about !== null && about === v.part && !v.fix && v.own
      const name = about === null ? (scenes[v.scene] ? clipName(scenes[v.scene].file) : 'the film') : parts[about].label
      add({ what: `picture ${n} piece ${i}`, says: comes ? `${name} on the Stage` : `${name} at ${seconds(t)}`, who: about === null ? 'scenes' : parts[about].lane, on: { on: 'card', v: n, i }, len: 16, clip: -1, rank: 0, at: v.a - 4 + i * 3, ...(!comes && { quiet: true as const }) })
    })

  // The code: where each thing of the film is written
  const row = new Map<number, number>()
  const code = (scene: number, clip: number, line: number, lines: readonly string[], about: string, rank: number, needs?: string[]) => {
    const at = row.get(scene) ?? 0
    row.set(scene, at + 1)
    const text = lines[line].slice(0, 200)
    add({ what: `code ${scene}:${line + 1}`, says: `line ${line + 1}, ${about}`, who: 'code', on: { on: 'code', scene, row: at }, len: 14 + min(20, ceil(text.trim().length / 4)), clip, rank, needs, code: { scene, line, text } })
  }
  for (const [i, s] of scenes.entries()) {
    const text = film.code?.[i]
    if (!text || !clips[i].flies) continue
    const mine = parts.flatMap((p, n) => (p.scene === i && clips[partClip(n)].flies ? [n] : []))
    const { lines, own, page, rest } = linesAbout(text, mine.map((n) => parts[n]))
    page.forEach((line, k) => code(i, i, line, lines, s.file, 0.9 + k * 0.3))
    own.forEach((all, k) => all.slice(0, 12).forEach((line, r) => code(i, partClip(mine[k]), line, lines, parts[mine[k]].label, 1.2 + r * 0.6, r ? [`part ${mine[k]} drawn`] : undefined)))
    rest.slice(0, 90).forEach((line, k) => code(i, i, line, lines, s.file, 7 + k * 0.4))
  }

  for (const [i, s] of sounds.entries()) {
    if (i >= 12) break
    const name = `sound ${i}`
    add({ what: `${name} drawn`, says: `${s.name ?? 'sound'} placed`, who: 'sound', on: { on: 'lane', lane: 'sound', row: i, from: s.start, to: min(s.end, film.duration) }, len: 0, clip: -1, rank: 0 })
    if (s.volume !== undefined && s.volume !== 1) add({ what: `${name} volume`, says: `${s.name ?? 'sound'} at ${round(s.volume * 100)}%`, who: 'sound', on: { on: 'lane', lane: 'sound', row: i, from: s.start, to: s.start }, len: 10, clip: -1, rank: 3, needs: [`${name} drawn`], tap: true })
  }
  for (const [i, b] of (film.beats ?? []).slice(0, 60).entries()) add({ what: `beat ${i}`, says: `${b.name} at ${seconds(b.time)}`, who: can('sound'), on: { on: 'lane', lane: 'moves', row: 1, from: b.time, to: b.time }, len: 7, clip: max(0, scenes.findIndex((s) => b.time >= s.start && b.time < s.end)), rank: 2 + i * 0.05, tap: true })
  return steps
}

/** Who puts something right: `review` what the check found, else the one whose Lane it is on. */
const fixer = (f: Fix, lane: Member): Member => (f.by === 'check' ? 'review' : lane)

/** How the frame of a camera move goes, as its own name says it. Without a word for it: a little closer. */
function moveOf(label: string, { w, h }: { w: number; h: number }): Pick<Mark, 'box' | 'grow' | 'by'> {
  const says = (r: RegExp) => r.test(label.toLowerCase())
  const grow = says(/\b(out|away|wide|back)\b/) ? 0.72 : says(/\b(up|down|left|right|pan|tilt|slide)\b/) ? 1 : 1.18
  const by: [number, number] = [says(/\bleft\b/) ? 0.14 * w : says(/\bright\b/) ? -0.14 * w : 0, says(/\bup\b/) ? 0.12 * h : says(/\bdown\b/) ? -0.12 * h : 0]
  return { box: { x: w * 0.12, y: h * 0.12, w: w * 0.76, h: h * 0.76 }, grow: [grow, grow], by }
}
