import { lstat, readdir, rm } from 'node:fs/promises'
import { basename, join, parse } from 'node:path'
import { markLanded, move, ownLanded } from './owned-writes'

const free = async (target: string) => {
  const { dir, name, ext } = parse(target)
  for (let i = 2; ; i++) {
    const file = join(dir, `${name}-${i}${ext}`)
    if (!(await lstat(file).catch(() => null))) return file
  }
}

/**
 * Puts a finished film, made in the folder `scratch`, over `target`. Another app may have that open (Windows) or it is locked: after
 * about a second of trying the film goes beside it under a free name. The scratch folder goes only once the film has a place: with
 * none at all it stays there, and the error says where. Returns the file the film is in.
 */
export async function placeExport(scratch: string, film: string, target: string): Promise<string> {
  const put = async (to: string) => {
    markLanded(to) // before the rename: the watcher may report it first
    await move(film, to).catch((e) => (ownLanded(to), Promise.reject(e)))
    return to
  }
  const clean = (path: string) => rm(path, { recursive: true, force: true, maxRetries: 5 }).catch((e) => console.warn('[kapecut] Could not remove the Export scratch folder:', e))
  try {
    const at = await put(target).catch(async (e) => {
      console.error('[kapecut] The film could not go where the user wanted it:', e)
      return put(await free(target))
    })
    await clean(scratch)
    return at
  } catch (e) {
    for (const file of await readdir(scratch).catch(() => [])) if (file !== basename(film)) await clean(join(scratch, file))
    throw new Error(`the film is done, but could not be saved there. It is kept as ${film}`, { cause: e })
  }
}
