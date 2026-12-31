import { $ } from '../dom'
import type { FilmPart } from '../viewer/parts'
import { boxIn, clipAtRest, drawCard, drawClip, seenAs } from './carried'
import type { FilmNow, PartNow } from './changes'
import { crew, type Turn } from './crew-ui'
import type { Box } from './load'
import type { CursorId, Goal } from './motion'
import { drawnNow, partsWritten, type Written } from './page-parts'
import { inView } from './reveal'
import { wireReveal } from './reveal-ui'
import { createShow, short, type Thing } from './show'
import { unsavedKey, unsavedParts, type Spot } from './unsaved'

/** The page that is being written, all of its text so far; for an Edit, over has the words it takes the place of. */
type Typed = { file: string; text: string; over?: string }
/** The Timeline as this needs it: the editor's, or the one of a film that has no Scene yet (timeline/first-ui.ts). */
export type Board = {
  /** Where the Scene of this page is or will be. seconds: how long the page says it is. */
  spot(file: string, seconds?: number): Spot
  /** The Parts of the film. */
  film(): readonly FilmPart[]
  /** Lays the Timeline out with these beside its own. */
  set(list: FilmPart[]): void
  clips(): { part: FilmPart; el: HTMLElement }[]
  /** Where a Part's own clip is in the window, and where it rests in the picture when that shows it now. */
  clip(part: FilmPart): Box | undefined
  picture(part: FilmPart): Goal | undefined
  /** The Part's drawing is being written: the playhead may go to where it shows. */
  look(part: FilmPart): void
  /** A save is being carried out, or the film plays: nobody else is out. */
  busy(): boolean
  /** Where the last letter is that was written. */
  pen(): DOMRect | undefined
}

const OWN = 'unsaved ' // before the names of its loads: a save may have some of the same name
const NOTHING: FilmNow = { strips: [], parts: [], sounds: [] }

/**
 * The Parts of a page, seen as they are written (ADR 0022): as soon as an entry is whole in the text, the cursor of its kind takes its clip from there to its
 * place on the Timeline, dashed, as it is not saved yet. The saved page then takes their place. While the drawing of one is written, its cursor is at that Part.
 */
export function wireUnsaved(board: Board) {
  let page: { file: string; written: Written[]; seconds?: number } | undefined
  let list: FilmPart[] = []
  let things = new Map<string, Thing>()
  let els = new Map<string, HTMLElement>()
  let had = NOTHING
  let [running, track] = [false, { x: 0, y: 0 }]
  let source: DOMRect | undefined
  let hand: { id: CursorId; part: FilmPart } | undefined
  let hands = false // the user's, on the Timeline: from then on it stays where they have it, until the Run ends
  for (const e of ['pointerdown', 'wheel']) $('tl-scroll').addEventListener(e, () => (hands = true), { passive: true })

  const reveal = wireReveal(() => !hands, crew.still)

  const partOf = (p: FilmPart): PartNow => ({ key: unsavedKey(p.file, p), strip: p.file, file: p.file, id: p.id, lane: p.lane, label: p.label, from: p.from, to: p.to })
  const look = () => {
    const on = $('tl-track')
    things = new Map()
    els = new Map()
    for (const { part, el } of board.clips()) {
      const key = unsavedKey(part.file, part)
      els.set(key, el)
      things.set(key, { key, lane: part.lane, label: part.label, strip: part.file, box: boxIn(el, on) })
    }
  }
  const measure = () => {
    const r = $('tl-track').getBoundingClientRect()
    track = { x: r.left, y: r.top }
  }
  const show = createShow({
    // One that is not in the air yet is still the line of code it comes from
    seen: (name) => seenAs(show.drawn.get(name), crew.load(OWN + name), els.get(name), $('tl-scroll')) ?? (source && show.drawn.get(name)?.as === 'card' ? { l: source.left - 40, r: source.left + 40, t: source.top - 2, b: source.bottom + 2 } : null),
    track: () => track,
    thing: (key) => things.get(key),
    stage: () => null,
    shown: () => undefined,
    tile: () => undefined,
    swatch: () => undefined,
    from: () => source && { l: source.left - track.x - 30, r: source.left - track.x + 40, t: source.top - track.y - 2, b: source.top - track.y + 16 },
    seat: () => ({ x: 0, y: 0 }),
    cursor: crew.body,
    load: (name) => crew.load(OWN + name),
    tap: crew.tap,
    still: crew.still,
    rows: { view: () => reveal.view(track.y), may: reveal.may, show: (rows) => reveal.show(rows, reveal.view(track.y)) },
  })
  const paint = () => {
    for (const [key, el] of els) {
      const [d, thing] = [show.drawn.get(key), things.get(key)!]
      if (d) drawClip(el, thing.box, d, crew.load(OWN + key))
      else if (el.style.transform || el.style.visibility) clipAtRest(el, thing.box)
    }
  }
  const finish = () => {
    show.end()
    paint()
    if (running) crew.turn(null, turn)
    running = false
  }
  const turn: Turn = {
    step(seconds, real) {
      measure()
      const [goals, view] = [show.step(seconds, real), $('tl-scroll').getBoundingClientRect()]
      for (const goal of Object.values(goals)) if (goal) goal.edge = view.right
      return goals
    },
    loads: () => Object.fromEntries(Object.entries(show.loads()).map(([name, goal]) => [OWN + name, goal])),
    says: show.says,
    paint(g, style) {
      const ghost = getComputedStyle(document.documentElement).getPropertyValue('--panel-2').trim()
      for (const [name, d] of show.drawn) if (d.as === 'card') drawCard(g, d, crew.load(OWN + name), style, { ghost })
    },
    draw() {
      paint()
      if (show.over || show.late) finish()
    },
  }
  /** Lays out what the page has now that the film has not. */
  const place = () => {
    const next = page ? unsavedParts(page.file, page.written, board.spot(page.file, page.seconds), board.film()) : []
    const same = JSON.stringify(next) === JSON.stringify(list)
    if (same) return false
    list = next
    board.set(list)
    return true
  }
  /** While the drawing of a Part is written, its cursor is there. */
  const draws = (typed: Typed | undefined) => {
    const id = typed && drawnNow(typed.text)
    const part = id ? [...board.film(), ...list].find((p) => p.file === typed!.file && p.id === id) : undefined
    if (!part || board.busy()) return void (hand && (crew.say(hand.id, null), crew.home(hand.id), (hand = undefined)))
    if (hand?.part.id !== part.id || hand?.part.file !== part.file) {
      board.look(part)
      const b = !board.picture(part) && reveal.may() ? board.clip(part) : undefined
      if (b) reveal.show([b], reveal.view(0))
    }
    const at = (): Goal | null => {
      const p = board.picture(part)
      if (p) return p
      const b = board.clip(part)
      const view = $('tl-scroll').getBoundingClientRect()
      if (!b || !inView(b, reveal.view(0))) return null // scrolled away: nobody would see it there
      return { x: Math.min(b.r - 6, view.right - 74, Math.max(b.l + 8, b.l + (b.r - b.l) * 0.6)), y: (b.t + b.b) / 2, edge: view.right, held: () => b }
    }
    const to: CursorId = `${board.picture(part) ? 'stage' : 'timeline'}-${part.lane}`
    if (hand && hand.id !== to) (crew.say(hand.id, null), crew.home(hand.id))
    if (hand?.id !== to || hand.part !== part) crew.send(to, at)
    hand = { id: to, part }
    crew.say(to, `drawing “${short(part.label)}”`)
  }
  return {
    /** The page that is being written, on each piece of its text; undefined while none is. over: the Run has ended. */
    hear(typed: Typed | undefined, over = false) {
      if (over) (page = undefined), (hands = false), finish(), place()
      draws(typed)
      if (!typed) return
      if (page?.file !== typed.file) page = { file: typed.file, written: [] }
      const { parts, total } = partsWritten(typed.text)
      if (parts.length) [page.written, page.seconds] = [parts, total]
      if (board.busy()) return
      const [was, before] = [things, had]
      if (!place()) return
      look()
      had = { ...NOTHING, parts: list.map(partOf) }
      const known = new Set(before.parts.map((p) => p.key))
      const fresh = had.parts.filter((p) => !known.has(p.key))
      measure()
      source = board.pen()
      show.save(before, had, fresh.map((p) => ({ on: 'part', key: p.key, kind: 'added' })), was, [...things.values()])
      if (!running && !show.over) (running = true), crew.turn(turn)
      paint()
    },
    /** The film has other Parts now: those it has are its own. To be called before the Timeline is laid out with them. */
    saved() {
      finish()
      if (place()) had = { ...NOTHING, parts: list.map(partOf) }
    },
    /** The Timeline was laid out anew. */
    laid() {
      if (!list.length) return
      look()
      if (!running) return
      show.laid([...things.values()])
      paint()
    },
    /** The clips as they are laid out, for the save that takes their place. */
    things: (): ReadonlyMap<string, Thing> => things,
    end: finish,
  }
}
export type Unsaved = ReturnType<typeof wireUnsaved>
