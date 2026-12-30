import { lstat, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

const DAY = 24 * 60 * 60_000

/**
 * Removes hidden folders of KapeCut's own that a crash or a power cut left in `dir`: by their whole name, once nothing in them was touched for a day.
 * Never a link. goes: whether one with these files may go. What cannot be read or removed stays, and is no fault.
 */
async function dropLeft(dir: string, name: RegExp, goes: (files: string[]) => boolean = () => true) {
  for (const found of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (!name.test(found.name) || !found.isDirectory()) continue
    const path = join(dir, found.name)
    try {
      const files = await readdir(path)
      const touched = await Promise.all([path, ...files.map((f) => join(path, f))].map(async (f) => (await lstat(f)).mtimeMs))
      if (goes(files) && Date.now() - Math.max(...touched) > DAY) await rm(path, { recursive: true, force: true, maxRetries: 5 })
    } catch (e) {
      console.warn('[kapecut] What an earlier KapeCut left could not be removed:', e)
    }
  }
}

/** Beside a film that is exported (export.ts). One with only the finished film in it stays: it had no other place, and the user was told where it is (place-export.ts). */
export const dropOldExports = (dir: string) =>
  dropLeft(dir, /^\.kapecut-export-[A-Za-z0-9]{6}$/, (files) => files.every((f) => ['encoded.mp4', 'filter.txt', 'remuxed.mp4'].includes(f)) && files.join() !== 'remuxed.mp4')

/** In a Project that gets a Style (templates.ts). */
export const dropOldStyles = (project: string) => dropLeft(project, /^\.kapecut-style-\d+-\d+$/)
