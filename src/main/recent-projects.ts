import { readNow, writeAtomic } from './owned-writes'

/** A JSON file of KapeCut's own in app data. from: what it says, or what to begin with when it is not there or no JSON (undefined). */
export function keptFile<T>(file: string, from: (json: unknown) => T) {
  /** Throws when another program holds the file: a change made from nothing would lose all that is in it. */
  const read = (): T => {
    const text = readNow(file)
    let json: unknown
    try {
      json = JSON.parse(text ?? '')
    } catch {} // not JSON: nothing in it can be used
    return from(json)
  }
  let last: Promise<unknown> = Promise.resolve()
  return {
    /** As saved; as if there were none while another program holds it. */
    saved(): T {
      try {
        return read()
      } catch {
        return from(undefined)
      }
    },
    /** Changes go in turn, each made from what the one before wrote. Resolves to what is saved now. */
    change(to: (now: T) => T): Promise<T> {
      const write = last.then(async () => {
        const next = to(read())
        await writeAtomic(file, JSON.stringify(next))
        return next
      })
      last = write.catch(() => {}) // a failed write never blocks the next
      return write
    },
  }
}

/** Every film KapeCut knows (ADR 0034), in `file`: a JSON list of folders, newest first. Folders that are gone included: a drive plugged back in brings them back. */
export const recentProjects = (file: string) => keptFile(file, (list): string[] => (Array.isArray(list) ? list.filter((d) => typeof d === 'string') : []))

const MOST = 2000 // as many as KapeCut trusts (trust.ts)
/** How many of them File > Recent Projects and Settings show. */
export const RECENT = 8
/** The list after opening dir: dir first, no duplicates. */
export const addRecent = (list: string[], dir: string) => [dir, ...list.filter((d) => d !== dir)].slice(0, MOST)

/** The list without dir. Only a Project already on it: the page names which, it never names a path to act on. */
export function removeRecent(list: string[], dir: unknown) {
  if (typeof dir !== 'string' || !list.includes(dir)) throw new Error(`${dir} is not a recent Project`)
  return list.filter((d) => d !== dir)
}
