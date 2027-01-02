import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { SHAPES } from '../renderer/new-project/choice'
import { parseStart } from '../renderer/viewer/project'
import { readPlatforms } from '../renderer/zone/zone'
import { staysUnder } from './file-under'
import { isRefused, overSaves, readText, writeOwned } from './owned-writes'

/**
 * Writes what the first screen of a new Project was told (#113) into project.json: the size and the Platforms, with no Scenes
 * yet. Again while there are still none, what else the file says is kept. Refuses a folder that has a film.
 */
export function startProject(dir: string, choice: unknown): Promise<void> {
  return overSaves(async () => {
    const { platforms, shape } = (choice ?? {}) as { platforms?: unknown; shape?: unknown }
    const size = SHAPES.find((s) => s.id === shape)?.size
    if (!size) throw new Error('Pick a size first')
    const picked = readPlatforms(platforms)
    const file = join(dir, 'project.json')
    if (!staysUnder(dir, file)) throw new Error('project.json links outside the Project')
    const before = await readText(file)
    await writeOwned(file, JSON.stringify({ fps: 30, ...started(before), size, platforms: picked, scenes: [] }, null, 2) + '\n', before)
  })
}

function started(text: string): Record<string, unknown> {
  if (!text) return {}
  try {
    const json = JSON.parse(text)
    if (parseStart(json)) return json
  } catch {} // not a file KapeCut wrote
  throw new Error('This folder already has a film')
}

// What Finder and Explorer leave in a folder they showed.
export const OS_FILES = ['.DS_Store', 'Thumbs.db', 'desktop.ini']

/** An empty folder in `root` for a new video: "New video", "New video 2"... One made before and left empty is used again. */
export function newFolder(root: string) {
  mkdirSync(root, { recursive: true })
  for (let i = 1; i < 1000; i++) {
    const dir = join(root, i === 1 ? 'New video' : `New video ${i}`)
    try {
      mkdirSync(dir)
      return dir
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
    try {
      if (readdirSync(dir).every((f) => OS_FILES.includes(f))) return dir
    } catch {} // a file, or a folder that cannot be read
  }
  throw new Error(`Too many new videos in ${root}. Give some of them a name`)
}

const TRY = '.kapecut-try'
const canSave = (dir: string) => {
  writeFileSync(join(dir, TRY), '')
  rmSync(join(dir, TRY), { force: true, maxRetries: 5 })
}

/**
 * The folder for a new video, in the first of `roots` that takes files. Windows can keep programs it does not know from saving in Videos (Controlled
 * folder access): no folder and no file is made there, and the error is ENOENT. The video tools and the user's AI are programs of their own and would be refused
 * too, so the whole film goes elsewhere.
 */
export function newFilm(roots: string[], tried: (dir: string) => void = canSave) {
  for (const [i, root] of roots.entries()) {
    try {
      const dir = newFolder(root)
      tried(dir)
      return dir
    } catch (e) {
      if (i === roots.length - 1 || !isRefused(e)) throw e
      console.error(`[kapecut] No file can be saved in ${root}, so the new video goes elsewhere:`, e)
    }
  }
  throw new Error('There is no folder for new videos')
}
