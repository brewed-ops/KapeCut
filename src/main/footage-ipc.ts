import { app, BrowserWindow, dialog, type WebContents } from 'electron'
import { basename } from 'node:path'
import type { Into, Look, Opens, Picked, Taken } from '../renderer/footage/footage'
import { handle, tell } from './app-sender'
import { guessOlder, moveClip, needTools, readAssets, readFootage, removeFootage, setVoice, takeFootage } from './footage'
import type { Trash } from './templates'
import type { VideoTools } from './video-tools'
import { pacedVoice } from './paced'
import { voiceWave } from './voice-wave'

const LOOK = 10 * 60_000 // ms the page has to open a clip and draw two pictures of it. Long, as a slow computer is no reason to turn a clip away: the user has Stop, and this only ends a decoder that hangs

/**
 * The user's own clips (#114): the page's side of footage.ts, one job at a time. Paths come from the preload, which takes them from a
 * real OS drop only (ADR 0004), or from the open dialog. busy: an Export runs. The page itself opens each copy before it goes
 * into the Project: only it knows what this computer can play.
 */
export function handleFootage(o: { project: () => string | null; trash: Trash; busy: () => boolean; tools: VideoTools }) {
  let job: AbortController | undefined
  let ended: Promise<unknown> = Promise.resolve()
  let picks = 0
  let picked: { id: number; paths: string[] }[] = [] // by the open dialog, until the page has them taken
  let asks = 0
  let guessing: Promise<unknown> | undefined // sounds that came in with an older KapeCut
  const waiting = new Map<number, { kind: Opens; done: (seen: Look) => void; fail: (e: Error) => void }>()

  const open = () => {
    const dir = o.project()
    if (!dir) throw new Error('Open a Project first, then add your files')
    if (o.busy()) throw new Error('Add files once the Export is done')
    return dir
  }
  const project = () => {
    const dir = open()
    if (job) throw new Error('KapeCut is still copying files. Add more when it is done')
    return dir
  }
  const check = (page: WebContents) => async (file: string, stop: AbortSignal, kind: Opens) => {
    const id = ++asks
    const time = AbortSignal.any([stop, AbortSignal.timeout(LOOK)])
    try {
      return await new Promise<Look>((done, fail) => {
        waiting.set(id, { kind, done, fail })
        time.addEventListener('abort', () => fail(new Error('KapeCut could not open it in time')), { once: true })
        tell(page, 'footage:check', id, file, kind)
      })
    } finally {
      waiting.delete(id)
    }
  }
  const take = async (page: WebContents, paths: string[], into: Into = 'footage'): Promise<Taken> => {
    const dir = project()
    const mine = (job = new AbortController())
    const stop = () => mine.abort()
    // The page is gone (another Project, a new project.json): nobody waits for the clips.
    page.once('did-navigate', stop)
    page.once('destroyed', stop)
    app.once('before-quit', stop)
    try {
      // Waits for the video tools as long as it takes. After a stop takeFootage says so itself.
      const wants = await needTools(paths) // a picture or a font comes in without them
      if (wants && o.tools.state().kind !== 'ready') tell(page, 'footage:progress', { name: basename(paths[0]), at: 1, of: paths.length, done: 0, waiting: true, ...(into === 'follow' && { follow: true }) })
      if (wants) await o.tools.ready(mine.signal).catch(() => {})
      const work = takeFootage(dir, paths, { signal: mine.signal, check: check(page), progress: (p) => tell(page, 'footage:progress', p), into, trash: o.trash })
      ended = work.catch(() => {})
      return await work
    } finally {
      job = undefined
      app.off('before-quit', stop)
      if (!page.isDestroyed()) (page.off('did-navigate', stop), page.off('destroyed', stop))
      tell(page, 'footage:progress', null)
    }
  }

  handle('footage:list', () => {
    const dir = o.project()
    return dir ? readFootage(dir) : []
  })
  handle('footage:files', () => {
    const dir = o.project()
    if (dir && !guessing && o.tools.state().kind === 'ready') guessing = guessOlder(dir, new AbortController().signal).catch((e) => console.error('[kapecut] The sounds of this Project could not be looked at:', e)).finally(() => (guessing = undefined))
    return dir ? readAssets(dir) : []
  })
  const asInto = (into: unknown): Into => (into === 'follow' ? 'follow' : 'footage')
  handle('footage:take', (e, what: unknown, into: unknown) => {
    const pick = picked.find((p) => p.id === what)
    if (pick) picked = picked.filter((p) => p !== pick)
    const paths = pick ? pick.paths : what
    if (!Array.isArray(paths) || !paths.length || !paths.every((p) => typeof p === 'string' && p)) throw new Error('This is not a file on your computer. Save it first, then drop it here')
    return take(e.sender, paths, asInto(into))
  })
  handle('footage:pick', async (e, into: unknown): Promise<Picked | null> => {
    open()
    const follow = asInto(into) === 'follow'
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win) return null
    // Only a Mac's dialog picks files and folders in one.
    const pick = await dialog.showOpenDialog(win, {
      title: follow ? 'Pick the video to follow' : 'Pick your files',
      properties: ['openFile', ...(follow ? [] : ['multiSelections' as const, ...(process.platform === 'darwin' ? (['openDirectory'] as const) : [])])],
      filters: [{ name: follow ? 'Videos' : 'Videos, pictures, sound, fonts', extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'wmv', 'flv', 'mpg', 'mpeg', 'mts', 'm2ts', '3gp', ...(follow ? [] : ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'heic', 'heif', 'avif', 'bmp', 'mp3', 'wav', 'm4a', 'flac', 'aac', 'ogg', 'ttf', 'otf', 'woff', 'woff2'])] }, { name: 'All files', extensions: ['*'] }],
    })
    if (pick.canceled || !pick.filePaths.length) return null
    picked.push({ id: ++picks, paths: pick.filePaths })
    return { id: picks, name: basename(pick.filePaths[0]) }
  })
  handle('footage:stop', () => job?.abort())
  // Also while others are still copied: each waits for its turn at the lists.
  handle('footage:remove', (_e, file: unknown) => removeFootage(open(), file, o.trash))
  // The page and the captions hear of it as of any change of that file.
  handle('footage:voice', (_e, file: unknown, voice: unknown) => {
    const dir = o.project()
    if (!dir) throw new Error('No Project open')
    return setVoice(dir, file, voice)
  })
  handle('footage:wave', (_e, file: unknown) => {
    const dir = o.project()
    return dir ? voiceWave(dir, file, o.tools.state().kind === 'ready') : null
  })
  handle('footage:pace', async (_e, file: unknown, speed: unknown) => {
    const dir = open()
    await o.tools.ready(new AbortController().signal)
    return pacedVoice(dir, file, speed)
  })
  handle('footage:move', (_e, file: unknown) => moveClip(open(), file))
  handle('footage:checked', (_e, id: unknown, seen: Look | null, why: unknown) => {
    const ask = waiting.get(id as number)
    const bytes = (b: unknown) => (b instanceof Uint8Array ? b : undefined)
    const sizes = seen && [seen.width, seen.height, ...(ask?.kind === 'video' ? [seen.seconds] : [])]
    if (seen && sizes!.every((n) => Number.isFinite(n) && n > 0)) ask?.done({ seconds: seen.seconds, width: seen.width, height: seen.height, clear: seen.clear === true, small: bytes(seen.small), made: bytes(seen.made) })
    else ask?.fail(new Error(typeof why === 'string' && why ? why : 'KapeCut cannot play it'))
  })
  return { take, busy: () => !!job, ended: () => ended }
}
