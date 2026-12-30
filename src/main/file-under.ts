import { realpathSync } from 'node:fs'
import path, { resolve } from 'node:path'

/** True when file is in the folder root, by its name alone: not root itself, nor /film-2 for /film. root may be the top of a disk. on: whose rules for names count, else this computer's. */
export function inside(root: string, file: string, on: typeof path.posix = path): boolean {
  const rel = on.relative(root, file)
  return !!rel && rel.split(on.sep)[0] !== '..' && !on.isAbsolute(rel)
}

/** True when a path on disk, followed through every symlink or junction, is still inside root. Missing: nothing to reach. */
export function staysUnder(root: string, file: string): boolean {
  try {
    return inside(realpathSync(root), realpathSync(file))
  } catch {
    return true
  }
}

/** The file a URL path names inside root, or null if it escapes root (by name or by a link), is root, or is malformed. */
export function fileUnder(root: string, urlPath: string): string | null {
  let name: string
  try {
    name = decodeURIComponent(urlPath)
  } catch {
    return null // malformed %-escape
  }
  if (name.includes('\\')) return null // a separator on Windows only; refuse it everywhere so all platforms agree
  const file = resolve(root, '.' + name)
  return inside(root, file) && staysUnder(root, file) ? file : null
}
