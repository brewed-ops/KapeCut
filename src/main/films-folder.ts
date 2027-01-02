import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * Where new videos are made: KapeCut in the user's Videos (Movies on a Mac). Windows has no path for a Videos folder
 * that is gone, and the lookup throws: then it is the one in the user's own folder, made with the first video.
 */
export function filmsFolder(app: { getPath(name: 'videos'): string }) {
  try {
    return join(app.getPath('videos'), 'KapeCut')
  } catch {
    return join(homedir(), process.platform === 'darwin' ? 'Movies' : 'Videos', 'KapeCut')
  }
}

/** Where new videos are made when no file can be saved there: KapeCut in the user's own folder, which Windows does not protect by itself. */
export const spareFolder = () => join(homedir(), 'KapeCut')
