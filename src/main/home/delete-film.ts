import { lstatSync, realpathSync } from 'node:fs'
import { lstat, readdir } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { FilmFolder } from '../../renderer/home/film'
import { inside } from '../file-under'

const MOST = 100_000 // files looked at

/** The real name of a path. What of it is not there now, as on a disk that is not plugged in, stays as it is written: Windows has two names for one folder, and a link may lead to it. */
function realOf(path: string): string {
  try {
    return realpathSync.native(path)
  } catch {
    const up = dirname(path)
    return up === path ? path : join(realOf(up), basename(path))
  }
}

/**
 * Whether a film's folder may go to the trash (ADR 0034), looked at as it is now: what goes with it, or a throw that says why not. The trash can give it back, but the
 * user may not notice for weeks, so whatever is not surely one film and nothing else stays.
 * knows: the very folder KapeCut knows as a Project (trust.ts), not another one in its place. keep: folders of the user's and the system's that never go. films: all others on the list.
 */
export async function lookToDelete(dir: string, { knows, keep, films }: { knows: (dir: string) => boolean; keep: string[]; films: string[] }): Promise<FilmFolder> {
  const name = `“${basename(dir)}”`
  const found = lstatSync(dir, { throwIfNoEntry: false })
  if (!found) throw new Error(`${name} is not there now. Its disk may not be plugged in`)
  if (found.isSymbolicLink()) throw new Error(`${name} is only a link to a folder somewhere else, so KapeCut leaves it alone`)
  if (!found.isDirectory()) throw new Error(`${name} is not a folder`)
  if (!knows(dir)) throw new Error('This is another folder than the one KapeCut knew by that name. Open it first, if it is yours')
  const film = lstatSync(join(dir, 'project.json'), { throwIfNoEntry: false })
  if (!film?.isFile()) throw new Error('There is no film in this folder, only files. KapeCut leaves it alone')
  const root = realpathSync.native(dir)
  const holds = (other: string) => {
    const real = realOf(other)
    return real === root || inside(root, real)
  }
  if (dirname(root) === root || lstatSync(dirname(root)).dev !== found.dev || keep.some(holds)) throw new Error('This film lies loose in a folder with your other things, so KapeCut leaves it alone')
  const other = films.find((f) => f !== dir && holds(f))
  if (other) throw new Error(`Another film is in this folder: “${basename(other)}”. KapeCut leaves both alone`)

  let [files, bytes] = [0, 0]
  const walk = async (at: string, ours: boolean) => {
    for (const d of await readdir(at, { withFileTypes: true })) {
      const path = join(at, d.name)
      // ours: what KapeCut or a program keeps for itself may be named alike
      if (at !== dir && !ours && d.name.toLowerCase() === 'project.json') throw new Error(`Another film is in this folder: “${basename(at)}”. KapeCut leaves both alone`)
      if (d.isDirectory()) await walk(path, ours || (at === dir && d.name === '.kapecut') || d.name === 'node_modules')
      else (files++, (bytes += (await lstat(path)).size))
      if (files > MOST) throw new Error('There are too many files in this folder to be only a film. KapeCut leaves it alone')
    }
  }
  await walk(dir, false).catch((e: NodeJS.ErrnoException) => {
    throw e.code ? new Error(`KapeCut could not look through ${name}, so it leaves it alone (${e.code})`) : e
  })
  return { folder: dir, files, bytes }
}
