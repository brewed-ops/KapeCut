import { isDeepStrictEqual as same } from 'node:util'
import { applyChanges, changesBetween, reversed, type Changes } from './changes'

export const KEPT_STEPS = 200

/** What Undo and Redo would take now. cannot: that one cannot be undone, and why. */
export type UndoNames = { undo?: { name: string; cannot?: string }; redo?: { name: string } }
type Way = 'undo' | 'redo'
/** changes: from before the edit to after it. hold: the key press it came from, while that is held. under: what came after it that
 *  changed the film and could not be undone. */
type Edit = { name: string; changes: Changes; hold?: string; cannot?: undefined; under?: string }
/** changed: it changed the film's files too, so an edit under it may find its own values gone. */
type Fixed = { name: string; cannot: string; changed?: boolean }

/**
 * The edits of the open Project, newest last, as one list of steps (#91). It holds what each edit changed and never
 * touches a file: project-files.ts reads and writes, and calls a step's done() once its write is on disk, so a failed one leaves
 * the list as it was. `files` is any JSON: main gives it { '<file name>': its JSON }, so one step may span two files.
 */
export function createUndoList(changed: (names: UndoNames) => void = () => {}) {
  const steps: { undo: (Edit | Fixed)[]; redo: Edit[] } = { undo: [], redo: [] }
  const names = (): UndoNames => {
    const [undo, redo] = [steps.undo.at(-1), steps.redo.at(-1)]
    return { ...(undo && { undo: { name: undo.name, ...(undo.cannot !== undefined && { cannot: undo.cannot }) } }), ...(redo && { redo: { name: redo.name } }) }
  }
  const push = (step: Edit | Fixed) => {
    steps.undo.push(step)
    if (steps.undo.length > KEPT_STEPS) steps.undo.shift()
  }
  /** The newest step made one with what was written after it: from before it to `after`. undefined: that write found something else in its place. What others wrote meanwhile is left out of it, and
   *  a file this write did not touch stays in the step as it is, as one step may be of two files. */
  const grown = (last: Edit, before: unknown, after: unknown): { changes?: Changes } | undefined => {
    const files = Object.entries('keys' in last.changes ? last.changes.keys : {})
    const isMine = ([file]: [string, unknown]) => Object.hasOwn(before as object, file)
    const start = applyChanges(before, reversed({ keys: Object.fromEntries(files.filter(isMine)) }))
    if (start.left) return
    const now = changesBetween(start.value, after)
    const keys = { ...Object.fromEntries(files.filter((f) => !isMine(f))), ...(now && 'keys' in now ? now.keys : {}) }
    return { changes: Object.keys(keys).length ? { keys } : undefined }
  }
  return {
    names,
    /** An edit was written: the files before and after it. hold: writes of one held key share it, and are one step. */
    add(name: string, before: unknown, after: unknown, hold?: string) {
      let changes = changesBetween(before, after)
      if (!changes) return
      steps.redo = []
      const last = steps.undo.at(-1)
      if (hold && last?.cannot === undefined && last?.hold === hold && last.name === name) {
        const all = grown(last, before, after) // from where the key press began
        if (all) (steps.undo.pop(), (changes = all.changes))
      }
      if (changes) push({ name, changes, hold })
      changed(names())
    },
    /** KapeCut wrote this because of the newest edit: it is taken back with that, and Redo stays. */
    join(before: unknown, after: unknown) {
      const last = steps.undo.at(-1)
      if (!last || last.cannot !== undefined) return
      const all = grown(last, before, after)
      if (all?.changes) last.changes = all.changes
      else if (all) (steps.undo.pop(), changed(names()))
    },
    /** Something was done that undo cannot take back. Undo says so once, then goes on to the edit before it. */
    addFixed(name: string, cannot: string, changesFilm = false) {
      steps.redo = []
      push({ name, cannot, changed: changesFilm })
      changed(names())
    },
    /**
     * The step to take now. apply gives the files with it taken back (or made again), and how many values someone else
     * had changed, which stay. done: that is on disk, so the other way now has exactly what it changed (nothing, when all
     * of it stayed). One that cannot be undone only has done, for once the user was told. files: the names of those it changed.
     */
    next(way: Way) {
      const step = steps[way].at(-1)
      if (!step) return
      const done = (before?: unknown, after?: unknown) => {
        if (steps[way].at(-1) !== step) return
        steps[way].pop()
        if (step.cannot === undefined && !same(before, after)) {
          if (way === 'undo') steps.redo.push({ name: step.name, changes: changesBetween(after, before)! })
          else push({ name: step.name, changes: changesBetween(before, after)! })
        }
        if (step.cannot !== undefined && step.changed) for (const s of steps.undo) if (s.cannot === undefined) s.under = step.name
        changed(names())
      }
      if (step.cannot !== undefined) return { name: step.name, cannot: step.cannot, done }
      const changes = way === 'undo' ? reversed(step.changes) : step.changes
      return { name: step.name, cannot: undefined, under: step.under, files: Object.keys('keys' in changes ? changes.keys : {}), apply: (files: unknown) => applyChanges(files, changes), done }
    },
  }
}
export type UndoList = ReturnType<typeof createUndoList>
