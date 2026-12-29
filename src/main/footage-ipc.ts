import { app, BrowserWindow, dialog, type WebContents } from 'electron'
import type { Seen, Taken } from '../renderer/footage/footage'
import { handle } from './app-sender'
import { readFootage, removeFootage, takeFootage } from './footage'
import type { Trash } from './templates'

const LOOK = 60_000 // ms the page has to open a clip and draw two pictures of it

/**
 * The user's own clips (#114): the page's side of footage.ts, one job at a time. Paths come from the preload, which takes them from a
 * real OS drop only (ADR 0004), or from the open dialog. busy: an Export runs. The page itself opens each copy before it goes
 * into the Project: only it knows what this computer can play.
 */
export function handleFootage(o: { project: () => string | null; trash: Trash; busy: () => boolean }) {
  let job: AbortController | undefined
  let asks = 0
  const waiting = new Map<number, { done: (seen: Seen) => void; fail: (e: Error) => void }>()

  const project = () => {
    const dir = o.project()
    if (!dir) throw new Error('Open a Project first, then add your clips')
    if (o.busy()) throw new Error('Add clips once the Export is done')
    if (job) throw new Error('KapeCut is still copying clips. Add more when it is done')
    return dir
  }
  const check = (page: WebContents) => async (file: string, stop: AbortSignal) => {
    const id = ++asks
    const time = AbortSignal.any([stop, AbortSignal.timeout(LOOK)])
    try {
      return await new Promise<Seen>((done, fail) => {
        waiting.set(id, { done, fail })
        time.addEventListener('abort', () => fail(new Error('KapeCut could not open it in time')), { once: true })
        page.send('footage:check', id, file)
      })
    } finally {
      waiting.delete(id)
    }
  }
  const take = async (page: WebContents, paths: string[]): Promise<Taken> => {
    const dir = project()
    const mine = (job = new AbortController())
    const stop = () => mine.abort()
    // The page is gone (another Project, a new project.json): nobody waits for the clips.
    page.once('did-navigate', stop)
    page.once('destroyed', stop)
    app.once('before-quit', stop)
    const tell = (channel: string, ...news: unknown[]) => page.isDestroyed() || page.send(channel, ...news)
    try {
      return await takeFootage(dir, paths, { signal: mine.signal, check: check(page), progress: (p) => tell('footage:progress', p) })
    } finally {
      job = undefined
      app.off('before-quit', stop)
      if (!page.isDestroyed()) (page.off('did-navigate', stop), page.off('destroyed', stop))
      tell('footage:progress', null)
    }
  }

  handle('footage:list', () => {
    const dir = o.project()
    return dir ? readFootage(dir) : []
  })
  handle('footage:take', (e, paths: unknown) => {
    if (!Array.isArray(paths) || !paths.length || !paths.every((p) => typeof p === 'string' && p)) throw new Error('Drop videos or a folder from disk')
    return take(e.sender, paths)
  })
  handle('footage:choose', async (e) => {
    project()
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win) return null
    // Only a Mac's dialog picks files and folders in one.
    const pick = await dialog.showOpenDialog(win, {
      title: 'Pick your clips',
      properties: ['openFile', 'multiSelections', ...(process.platform === 'darwin' ? (['openDirectory'] as const) : [])],
      filters: [{ name: 'Videos', extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'wmv', 'flv', 'mpg', 'mpeg', 'mts', 'm2ts', '3gp'] }, { name: 'All files', extensions: ['*'] }],
    })
    return pick.canceled || !pick.filePaths.length ? null : take(e.sender, pick.filePaths)
  })
  handle('footage:stop', () => job?.abort())
  handle('footage:remove', (_e, file: unknown) => removeFootage(project(), file, o.trash))
  handle('footage:checked', (_e, id: unknown, seen: Seen | null, why: unknown) => {
    const ask = waiting.get(id as number)
    if (seen && [seen.seconds, seen.width, seen.height].every((n) => Number.isFinite(n) && n > 0)) ask?.done({ seconds: seen.seconds, width: seen.width, height: seen.height })
    else ask?.fail(new Error(typeof why === 'string' && why ? why : 'KapeCut cannot play it'))
  })
  return take
}
