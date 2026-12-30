import { stripOf, type SceneEntry } from '../viewer/strips'

/**
 * notes.json, the hand-off file between the user and Claude (spec #9). Coordinates are Design-size pixels.
 * `next` is the number the next Note gets, kept in the file so a deleted Note's number is never handed out again.
 */
export type Point = { x: number; y: number }
/** A pencil drawing, line after line. lift: the pencil was taken up before this point, so a new line starts at it (a KapeCut from before that draws them joined). */
export type Stroke = (Point & { lift?: true })[]
export const linesOf = (stroke: Stroke) =>
  stroke.reduce<Stroke[]>((lines, p, i) => {
    if (!i || p.lift) lines.push([])
    lines.at(-1)!.push(p)
    return lines
  }, [])
/** The drawing with one more line. */
export const withLine = (stroke: Stroke, [first, ...rest]: Stroke): Stroke => (stroke.length ? [...stroke, { ...first, lift: true }, ...rest] : [first, ...rest])
export type Box = Point & { w: number; h: number }
/** Project time, may cross a cut. `end` is where the span's last Frame ends. */
export type Range = { start: number; end: number }
/** The span over whole-video Frames a to b, both included, in either order. */
export const spanOf = (a: number, b: number, fps: number): Range => ({ start: Math.min(a, b) / fps, end: (Math.max(a, b) + 1) / fps })
/** A span as drawn (`range`), moved to start at `start`: it keeps its length (ADR 0003). */
export const spanAt = (range: Range, start: number): Range => ({ start, end: start + range.end - range.start })
type OnScene = Pick<Note, 'scene' | 'scenes'>
/** The files of the Strips in play order, null for one that is off: it is nobody's neighbour. */
export type Order = readonly (string | null)[]
// The Strips the crossed Scenes of a span over a cut start on, best first: where they still follow each other, one Strip
// each; then where they do with the Strips of a split Scene taken as one, the Strip nearest the cut first.
function runs(scenes: string[], order: Order) {
  const on = order.flatMap((file, i) => (file === null ? [] : [{ file, strips: [i] }]))
  const at = (list: typeof on, run: string[]) => list.filter((_, i) => run.every((s, k) => list[i + k]?.file === s)).flatMap((g) => g.strips)
  const joined = on.reduce<typeof on>((all, { file, strips }) => {
    const last = all.at(-1)
    if (last?.file === file) last.strips.unshift(...strips)
    else all.push({ file, strips: [...strips] })
    return all
  }, [])
  return [...at(on, scenes), ...(scenes.some((s) => s !== scenes[0]) ? at(joined, onceEach(scenes)) : [])]
}
/** The files without the repeats that follow each other: a split Scene is still one Scene. */
export const onceEach = (files: string[]) => files.filter((f, i) => f !== files[i - 1])
/**
 * A span over a cut whose Scenes (`scenes`) are no longer next to each other, in that order, anywhere in `order` (a
 * Project may list one Scene file twice). Also true when one of them is gone, or `scenes` no longer starts at `scene`.
 */
export const crossedApart = ({ scene, scenes }: OnScene, order: Order) => !!scenes && (scenes[0] !== scene || !runs(scenes, order).length)
/**
 * The Strips a Note may be on, best first; none when its Scene is gone or off. A span over a cut takes the copy its
 * crossed Scenes still follow, so a Scene listed twice keeps it on the cut it was drawn on; any other Note takes the first copy.
 * shortcut: when the crossed Scenes repeat as a whole, the first run wins; store the Strip's index if that bites.
 */
export function noteStrips(note: OnScene, order: Order): number[] {
  if (note.scenes && !crossedApart(note, order)) return runs(note.scenes, order)
  return order.flatMap((f, i) => (f === note.scene ? [i] : []))
}
/** Where a Note's Scene is in `order`: the first Strip it may be on that `shows` its moment, else the first; -1 when it is gone. */
export function sceneIndex(note: OnScene, order: Order, shows: (i: number) => boolean = () => true) {
  const strips = noteStrips(note, order)
  return strips.find(shows) ?? strips[0] ?? -1
}
/**
 * The Notes that go with entry `index` of `entries` when it is deleted: Marked on its Scene, or a span that starts in it.
 * When `entries` lists that page again elsewhere, the page stays, and so do its Notes: only a span over a cut drawn from
 * this copy goes.
 */
export function notesOnScene<N extends OnScene & Partial<Pick<Note, 'sceneTime'>>>(notes: N[], index: number, entries: SceneEntry[]) {
  const strips = entries.map(stripOf)
  const { file } = strips[index]
  if (strips.filter((s) => s.file === file).length === 1) return notes.filter((n) => n.scene === file)
  const order = strips.map((s) => (s.off ? null : s.file))
  const shows = (t = 0) => (i: number) => {
    const { from = 0, to = Infinity, hold } = strips[i]
    return hold === undefined ? from <= t && t < to : hold === t
  }
  return notes.filter((n) => n.scenes && !crossedApart(n, order) && sceneIndex(n, order, shows(n.sceneTime)) === index)
}
export type Note = {
  n: number
  text: string
  done: boolean
  scene: string
  sceneTime: number
  time: number
  frame: number
  point?: Point
  box?: Box
  stroke?: Stroke
  range?: Range
  /** A span over a cut: the Scenes it covered when drawn, in order, from `scene`. Missing when it is inside one Scene. */
  scenes?: string[]
  image?: string
  created: string
  updated: string
}
export type NotesFile = { version: 1; next: number; notes: Note[] }
export type NewNote = Omit<Note, 'n' | 'done' | 'created' | 'updated'>

const isNoteNumber = (n: unknown) => Number.isSafeInteger(n) && (n as number) > 0
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
const str = (v: unknown) => typeof v === 'string'
const isPoint = (p?: Partial<Box>) => !!p && num(p.x) && num(p.y)
const isMark = {
  point: isPoint,
  box: (b: Partial<Box>) => isPoint(b) && num(b.w) && num(b.h),
  stroke: (s: unknown) => Array.isArray(s) && s.length >= 2 && s.every(isPoint),
  range: (r: Partial<Range>) => !!r && num(r.start) && num(r.end) && 0 <= r.start! && r.start! <= r.end!,
}
const MARKS = Object.keys(isMark) as (keyof typeof isMark)[]
// Exactly one Mark.
const isNote = (n: Partial<Note>) =>
  isNoteNumber(n?.n) &&
  str(n.text) && str(n.scene) && str(n.created) && str(n.updated) && (n.image === undefined || str(n.image)) &&
  typeof n.done === 'boolean' && num(n.sceneTime) && num(n.time) && num(n.frame) &&
  MARKS.filter((k) => n[k] !== undefined).length === 1 &&
  MARKS.every((k) => n[k] === undefined || isMark[k](n[k] as never)) &&
  // Shape only: a `scenes` out of step with `scene` is flagged in the list (crossedApart), never a file nobody can open.
  (n.scenes === undefined || (Array.isArray(n.scenes) && n.scenes.length >= 2 && n.scenes.every(str)))

/**
 * null = no notes.json yet. Throws on a version this app does not know, so it never overwrites a newer file, and on
 * any malformed Note, so neither the list nor main (which checks every write with this) ever takes one.
 */
export function parseNotes(json: unknown): NotesFile {
  if (json == null) return { version: 1, next: 1, notes: [] }
  const { version, next, notes } = json as Partial<NotesFile>
  if (version !== 1) throw new Error(`notes.json version ${version} is not one this KapeCut can read`)
  if (!Array.isArray(notes) || !notes.every(isNote)) throw new Error('notes.json has no valid notes list')
  if (new Set(notes.map((n) => n.n)).size < notes.length) throw new Error('notes.json has two Notes with one number')
  const after = Math.max(0, ...notes.map((n) => n.n)) + 1
  return { version, next: isNoteNumber(next) ? Math.max(next!, after) : after, notes }
}

export function addNote(file: NotesFile, fields: NewNote, now: string) {
  const { text, scene, sceneTime, time, frame, point, box, stroke, range, scenes, image } = fields
  // Key order is the spec's, so the file reads the same to Claude every time.
  const note: Note = { n: file.next, text, done: false, scene, sceneTime, time, frame, point, box, stroke, range, scenes, image, created: now, updated: now }
  for (const k of [...MARKS, 'scenes', 'image'] as const) if (note[k] === undefined) delete note[k]
  return { note, file: { ...file, next: file.next + 1, notes: [...file.notes, note] } }
}

export const editNote = (file: NotesFile, n: number, change: Partial<Pick<Note, 'text' | 'done'>>, now: string): NotesFile => ({
  ...file,
  notes: file.notes.map((note) => (note.n === n ? { ...note, ...change, updated: now } : note)),
})

/**
 * The app's next write, merged by Note number with notes.json as it is on disk now (`disk`, raw JSON; null = no file).
 * `base` is the file as the app last read or wrote it, `mine` is base plus the user's change. Claude owns `done` on the
 * Notes whose done it changed since base; the user owns the list itself (adds, deletes), text, Marks and every other
 * done. A Note numbered at or past base's `next` is someone else's addition and is kept. The higher `next` wins, so
 * no number is handed out twice. Throws, so nothing is written, on a file this app
 * cannot read (an unknown future version included).
 */
export function mergeNotes(base: NotesFile, mine: NotesFile, disk: unknown): NotesFile {
  const theirs = parseNotes(disk)
  const byN = (f: NotesFile) => new Map(f.notes.map((note) => [note.n, note]))
  const [was, now] = [byN(base), byN(theirs)]
  const kept = mine.notes.map((note) => {
    const [b, d] = [was.get(note.n), now.get(note.n)]
    return b && d && b.done !== d.done ? { ...note, done: d.done } : note
  })
  const mineByN = byN(mine)
  // A Note numbered past anything the app handed out was added by someone else: kept, so neither side loses a change.
  // A lower number the app no longer has is one the user deleted (a stale copy brings it back): it stays deleted.
  const added = theirs.notes.filter((d) => d.n >= base.next && !mineByN.has(d.n))
  return {
    ...mine,
    next: Math.max(mine.next, theirs.next),
    notes: added.length ? [...kept, ...added].sort((a, b) => a.n - b.n) : kept,
  }
}

export const deleteNote =(file: NotesFile, n: number): NotesFile => ({ ...file, notes: file.notes.filter((note) => note.n !== n) })

/**
 * notes.json as it is on disk now, unparsed; null when there is none. A 500 is a file main could not open: on Windows
 * a scanner, Claude or a test polling the file holds it for a moment (#137). Half a file is a write in place caught
 * midway. Both ask again for about a second, as writeAtomic does; one that never clears (a folder named notes.json,
 * broken JSON) shows its error that much later. The second is on the clock, from the first answer: a read is a fetch,
 * 100+ ms each on a slow machine (#29), and a slow first read still gets its retries.
 */
export async function readNotes(): Promise<unknown> {
  let until: number | undefined
  for (;;) {
    const res = await fetch('/project/notes.json', { cache: 'no-store' })
    until ??= performance.now() + 1000
    if (res.status === 404) return null
    const body = await res.text() // read on a 500 too, so no response stays open
    if (res.ok) {
      try {
        return JSON.parse(body)
      } catch (e) {
        if (performance.now() >= until) throw e
      }
    } else if (res.status !== 500 || performance.now() >= until) throw new Error(`HTTP ${res.status}`)
    await new Promise((r) => setTimeout(r, 25))
  }
}
