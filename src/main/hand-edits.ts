import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { editKey, readEdits, VALUES, type EditChanges, type Edits } from '../renderer/viewer/edits'
import { staysUnder } from './file-under'
import { readText, unlessHalf, writeOwned } from './owned-writes'

// edits.json on disk (ADR 0015). project-files.ts queues its writes with project.json's and gives them to Undo.
export const EDITS = 'edits.json'
/** The file whole, with what it says beside its Scenes. */
export type HandEdits = { version: 1; scenes: Edits }
const MAX_FILE = 2 ** 20 // kc-parts.js reads no more

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** edits.json as it is now, and its text, which writeHandEdits asks for; without one, one with no edits. Throws on a file that KapeCut cannot take whole, as a write would lose what is in it. */
export async function readHandEdits(dir: string): Promise<{ text: string; edits: HandEdits }> {
  const file = join(dir, EDITS)
  if (!staysUnder(dir, file)) throw new Error('edits.json links outside the Project, so your change was not saved')
  const text = await readText(file).catch((e: NodeJS.ErrnoException) => {
    throw e.code ? new Error('edits.json could not be read, so your change was not saved. Try again') : e
  })
  if (!text && !existsSync(file)) return { text, edits: { version: 1, scenes: {} } }
  const { problems } = readEdits(text)
  if (problems.length || !text) await unlessHalf(file, text)
  if (problems.length) throw new Error(`${problems[0]}. Your change was not saved, so that nothing in that file is lost`)
  if (!text) throw new Error('edits.json is empty, so your change was not saved. Move it out of the Project folder, then try again')
  return { text, edits: JSON.parse(text) }
}

/** was: its text as it was read; a save that landed since is not written over. */
export async function writeHandEdits(dir: string, edits: HandEdits, was: string) {
  const text = JSON.stringify(edits, null, 2) + '\n'
  if (text.length > MAX_FILE) throw new Error('edits.json would be too large, so your change was not saved')
  await writeOwned(join(dir, EDITS), text, was)
}

/** One edit as the page sends it, checked: each value by the rules a Scene reads it with. */
export function readHandChange(edit: unknown): { name: string; changes: EditChanges; hold?: string } {
  const { name, changes, hold } = (isObject(edit) ? edit : {}) as { name?: unknown; changes?: unknown; hold?: unknown }
  const wrong = () => new Error('That is not an edit KapeCut can make')
  if (typeof name !== 'string' || !name || name.length > 60 || !isObject(changes) || !Object.keys(changes).length) throw wrong()
  for (const [file, parts] of Object.entries(changes)) {
    if (!file || file !== editKey(file) || file === '__proto__' || !isObject(parts) || !Object.keys(parts).length) throw wrong()
    for (const [id, values] of Object.entries(parts)) {
      if (!/^[\w-]{1,60}$/.test(id) || id === '__proto__' || !isObject(values) || !Object.keys(values).length) throw wrong()
      for (const [value, now] of Object.entries(values)) {
        const [test, needs] = VALUES.get(value) ?? []
        if (!test) throw wrong()
        if (now !== null && !test(now)) throw new Error(`${value} must be ${needs}, so your change was not saved`)
      }
      if (typeof values.from === 'number' && typeof values.to === 'number' && values.from >= values.to) throw new Error('A Part must end after it starts, so your change was not saved')
    }
  }
  return { name, changes: changes as EditChanges, ...(typeof hold === 'string' && { hold }) }
}
