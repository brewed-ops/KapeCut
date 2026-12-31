import { mkdirSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import { readNow } from './owned-writes'

// Which folders this user works in (ADR 0024). The pages of a film are programs, and what waits in it goes to the user's AI, so a Project KapeCut does not know is
// asked about once, before anything of it runs. The list is in app data: in the folder itself whoever made it could write that it is fine.

/** One folder: by the number the disk gives it and when it was made, which a rename or a move on the same disk keeps, and nobody can send along. */
type Known = { path: string; id?: string; born?: number }
const MOST = 2000

const idOf = (dir: string): Known | null => {
  try {
    const s = statSync(dir, { bigint: true })
    return { path: dir, id: String(s.ino), born: Number(s.birthtimeMs) }
  } catch {
    return null
  }
}

/** The same folder. By its path and when it was made too: some disks (a stick, a network folder) number theirs anew each time. */
const same = (a: Known, b: Known) => a.born === b.born && (a.id === b.id || a.path === b.path)

/**
 * file: the list in app data. before: the Projects an older KapeCut had open, which all count as the user's own when there is no list yet. One on a drive that is
 * not plugged in is known by its path until it is seen.
 */
export function knownProjects(file: string, before: () => string[]) {
  /** null: another program holds it. Nothing is written then, as the folders on it would be lost. */
  const read = (): Known[] | null => {
    let text: string | null
    try {
      text = readNow(file)
    } catch {
      return null
    }
    try {
      const { version, folders } = JSON.parse(text ?? 'null')
      if (version === 1 && Array.isArray(folders)) return folders.filter((f) => typeof f?.path === 'string')
    } catch {} // the first launch of a KapeCut that asks, or broken
    const all = before().map((path) => idOf(path) ?? { path })
    write(all)
    return all
  }
  const write = (all: Known[]) => {
    try {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(`${file}.new`, JSON.stringify({ version: 1, folders: all.slice(0, MOST) }))
      renameSync(`${file}.new`, file)
    } catch (e) {
      console.error('[kapecut] could not keep which Projects are known:', e) // asked again next time
    }
  }
  let all: Known[] | null = null
  let added: Known[] = [] // while the list was held
  const list = () => [...added, ...((all ??= read()) ?? [])]
  const add = (dir: string) => {
    const now = idOf(dir)
    if (!now) return
    const next = [now, ...list().filter((k) => !same(k, now) && !(k.id === undefined && k.path === dir))]
    if (!all) return void (added = next)
    added = []
    write((all = next))
  }
  return {
    has(dir: string) {
      const now = idOf(dir)
      const found = now && list().find((k) => same(k, now) || (k.id === undefined && k.path === dir))
      if (found && (found.path !== dir || found.id !== now.id)) add(dir) // moved, renamed, or seen for the first time
      return !!found
    },
    add,
    /** Where they were seen last. */
    paths: () => list().map((k) => k.path),
  }
}

/** Whether a folder holds anything of a film: what KapeCut would run, show or give to the AI. Any other folder is only a place to begin in. */
export function holdsFilm(dir: string) {
  try {
    return readdirSync(dir).some((name) => /^(project\.json|edits\.json|notes\.json|\.kapecut|style)$|\.html?$/i.test(name))
  } catch {
    return true
  }
}

/** The question, for somebody who knows nothing of files and programs. waits: what is asked of the AI in there already, the first of them. */
export function trustQuestion(dir: string, waits?: string) {
  const plain = (text: string, most: number) => {
    const line = text.replace(/[\p{C}\p{Zl}\p{Zp}\s]+/gu, ' ').trim()
    return line.length > most ? `${line.slice(0, most)}...` : line
  }
  return {
    type: 'warning' as const,
    buttons: ['Do not open', 'Open it'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    message: `Is “${plain(basename(dir), 60)}” from you or from somebody you trust?`,
    detail: [
      'KapeCut does not know this video project yet. A project can hold small programs, and they start when you open it.',
      ...(waits ? [`It also holds a request for your AI: “${plain(waits, 160)}”`] : []),
      'If you made it, or know who did, open it. KapeCut then does not ask again. If you are not sure, do not open it: nothing happens to the folder.',
    ].join('\n\n'),
  }
}
