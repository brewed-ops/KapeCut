import { fileKind } from '../files/kind'
import type { CursorId, Member } from './motion'

/**
 * What the Agent did, and which cursor goes where for it (#76). Pure: live-ui.ts finds the places in the window and sends
 * the cursors. Every source makes Steps: savedStep from a saved file, the activity log (#77) from its lines.
 */
export type Step = {
  /** The file it is about. Steps gathered together about one file are one. */
  file: string
  /** Whose line it is in the Crew log, and what that says. */
  member: Member
  did: string
  moves: Moves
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

/** Steps that came close together, oldest first: a log line for each file, and one move per cursor, the newest. */
export function gather(steps: Step[]): { lines: Step[]; moves: Moves } {
  const last = new Map(steps.map((s) => [s.file, s]))
  const lines = steps.filter((s) => last.get(s.file) === s)
  return { lines, moves: Object.assign({}, ...lines.map((s) => s.moves)) }
}
