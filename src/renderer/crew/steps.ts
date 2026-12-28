import { fileKind } from '../files/kind'
import type { FilmPart, PartLane } from '../viewer/parts'
import type { CursorId, Member } from './motion'

/**
 * What the Agent did, and which cursor goes where for it (#76). Pure: live-ui.ts finds the places in the window and sends
 * the cursors. Every source makes Steps: savedStep from a saved file, the activity log (#77) from its lines.
 */
export type Step = {
  /** The file it is about, '' for none. Saves of one file gathered together are one. */
  file: string
  /** Whose line it is in the Crew log, and what that says: '' for a save the Agent's own line tells already. */
  member: Member
  did: string
  moves: Moves
  /** The Agent's own line in the activity log (#77), not a save. */
  line?: true
}
export type Moves = Partial<Record<CursorId, Target>>
/** A thing of the Project, wherever the window shows it. */
export type Target =
  /** A Scene's strip on the Timeline: that Scene, or the first one that is not in newTo. */
  | { on: 'strip'; scene: string }
  | { on: 'strip'; newTo: string[] }
  /** The lines of a Scene's code a save changed. */
  | { on: 'code'; scene: string }
  /** An audio file: its Lane, or its Library tile when the film does not play it. */
  | { on: 'sound'; file: string }
  /** A Note in its list. */
  | { on: 'note'; n?: number }
  /** A file's Library tile. */
  | { on: 'tile'; file: string }
  /** A Part's clip on the Timeline; until the Scene has it, its place on the Lane. */
  | ({ on: 'part' } & PartName)
  /** Where a Part rests on the Stage, while its Scene is the one on screen. */
  | ({ on: 'box' } & PartName)
/** A Part as a line names it. at: Scene time. */
export type PartName = { scene: string; lane: PartLane; label?: string; at?: number }

/** The files the film names, before the save. */
export type Film = { scenes: string[]; audio: string[] }

/** The Step a saved file is, undefined for one the Library never lists. done: the Notes a saved notes.json newly marks done. */
export function savedStep(file: string, film: Film, done: number[] = []): Step | undefined {
  if (/(^|\/)(\.|node_modules\/)/.test(file)) return
  const step = (member: Member, moves: Moves, did = `saved ${file}`): Step => ({ file, member, did, moves })
  if (film.scenes.includes(file)) return step('scenes', { 'timeline-scenes': { on: 'strip', scene: file }, code: { on: 'code', scene: file } })
  if (file === 'project.json') return step('scenes', { 'timeline-scenes': { on: 'strip', newTo: film.scenes } })
  if (file === 'notes.json') return step('review', { review: { on: 'note', n: done.at(-1) } }, done.length ? `marked Note${done.length > 1 ? 's' : ''} ${done.join(', ')} done` : undefined)
  if (film.audio.includes(file) || fileKind(file) === 'audio') return step('sound', { 'timeline-sound': { on: 'sound', file } })
  return step('layout', { 'stage-layout': { on: 'tile', file } })
}

/** A Step that came in, at: when, in ms. */
export type Past = Step & { at: number }
const TOLD = 60_000 // ms: writing a whole Scene takes an Agent most of a minute, between its line and its save

/**
 * A step beside those before it: a line and the save of the file it is about are one step, whichever comes first (#77).
 * told: the saves before a line that it tells, so they have no line of their own. A save after its line comes back without
 * words: it sends code to what changed, and the line's members to their Parts again, as those are there only now.
 */
export function meet(step: Past, before: readonly Past[]): { step: Past; told: Past[] } {
  const tells = (line: Step, save: Step) => line.file === save.file || (line.member === 'scenes' && save.file === 'project.json')
  const near = before.filter((s) => !s.line !== !step.line && step.at - s.at < TOLD && (step.line ? tells(step, s) : tells(s, step)))
  if (step.line) return { step, told: near }
  return { step: near.length ? quiet(step, near) : step, told: [] }
}
/** A save as its lines tell it. */
export function quiet(save: Past, lines: readonly Step[]): Past {
  const moves: Moves = Object.assign({}, ...lines.map((l) => l.moves))
  const { 'timeline-scenes': strip, ...rest } = save.moves
  return { ...save, did: '', moves: { ...rest, ...(Object.keys(moves).length ? moves : strip && { 'timeline-scenes': strip }) } }
}

const CROWD = 8 // waiting steps, then they all go at once: the Crew never falls far behind the Agent
/** The steps that go together now: up to a line for a cursor another line has just sent, so it gets to both Parts. */
export function nextBeat<S extends Step>(steps: readonly S[]): S[] {
  const sent = new Set<string>()
  const cut = steps.length > CROWD ? -1 : steps.findIndex((s) => {
    const ids = s.line ? Object.keys(s.moves) : []
    return ids.some((id) => sent.has(id)) || (ids.forEach((id) => sent.add(id)), false)
  })
  return steps.slice(0, cut < 0 ? undefined : cut)
}

/** Steps that came close together, oldest first: a log line for each of the Agent's lines and each file saved, and one move per cursor, the newest. */
export function gather<S extends Step>(steps: S[]): { lines: S[]; moves: Moves } {
  const last = new Map(steps.filter((s) => !s.line).map((s) => [s.file, s]))
  const kept = steps.filter((s) => s.line || last.get(s.file) === s)
  return { lines: kept.filter((s) => s.did), moves: Object.assign({}, ...kept.map((s) => s.moves)) }
}

/** The Part a line names, undefined while its Scene does not have it. Without a label: the one that starts nearest to at. */
export function partOf(parts: readonly FilmPart[], { scene, lane, label, at }: PartName): FilmPart | undefined {
  if (label === undefined && at === undefined) return
  const far = (p: FilmPart) => Math.abs(p.from - (at ?? 0))
  return parts.filter((p) => p.file === scene && p.lane === lane && (label === undefined || p.label.toLowerCase() === label.toLowerCase())).sort((a, b) => far(a) - far(b))[0]
}

const SLIVER = 6 // px: less of a clip than this is no place to point at
type Span = { left: number; right: number }
/** The last piece of a clip that shows under the ones drawn over it; the whole clip when none does. */
export function inSight(clip: Span, over: readonly Span[]): Span {
  let shows: Span[] = [clip]
  for (const o of over) shows = shows.flatMap((s) => (o.right <= s.left || o.left >= s.right ? [s] : [{ left: s.left, right: o.left }, { left: o.right, right: s.right }].filter((p) => p.right - p.left > SLIVER)))
  return shows.at(-1) ?? clip
}
