import { BrowserWindow } from 'electron'
import { join } from 'node:path'
import type { StillJob, StillMade } from '../../renderer/home/film'
import { sessionBeside, shutIn } from '../outside'

const STILL_URL = 'kapecut://app/still.html'
const LIMIT = 90_000 // ms for one film, however many Scenes it has
const BIG = 2 ** 20 // bytes of a still

/**
 * Makes the stills of Home (ADR 0034), each in a window nobody sees, as the check of the film does (film/look-window.ts): a process of its own that is gone, with all
 * its memory, after each film. Its session is its own, where /project/ is the film at hand: no film is open in the editor meanwhile. serve: as for the editor's own pages, with the rules for all pages.
 */
export function stillWindow(serve: (req: Request, dir: string | null) => Promise<Response>) {
  const { beside, empty } = sessionBeside('kapecut-stills')
  let film: string | null = null
  beside.protocol.handle('kapecut', (req) => serve(req, film))
  /** One at a time. null: it was stopped, took too long or broke down. */
  return async (dir: string, job: StillJob, stop: AbortSignal): Promise<StillMade | null> => {
    await empty
    if (stop.aborted) return null
    film = dir
    const win = new BrowserWindow({
      show: false,
      skipTaskbar: true,
      focusable: false,
      title: 'KapeCut makes a still',
      webPreferences: { session: beside, preload: join(__dirname, '../preload/look.js'), nodeIntegrationInSubFrames: true, backgroundThrottling: false, disableDialogs: true },
    })
    const page = win.webContents
    const own = (e: { senderFrame: Electron.WebFrameMain | null }) => !!e.senderFrame && !e.senderFrame.parent && e.senderFrame.url === STILL_URL
    let late: ReturnType<typeof setTimeout> | undefined
    try {
      page.on('will-navigate', (e) => e.preventDefault())
      page.setWindowOpenHandler(() => ({ action: 'deny' }))
      page.ipc.handle('look:job', (e) => {
        if (!own(e)) throw new Error('Refused look:job: not the page that makes stills')
        return job
      })
      const over = new Promise<unknown>((done) => {
        page.ipc.on('look:done', (e, made) => own(e) && done(made))
        stop.addEventListener('abort', () => done(null), { once: true })
        page.on('render-process-gone', () => done(null))
        win.on('closed', () => done(null))
        late = setTimeout(done, LIMIT, null)
      })
      await shutIn(page)
      win.loadURL(STILL_URL).catch(() => {}) // stopped while it loads
      return asMade(await over)
    } finally {
      clearTimeout(late)
      if (!win.isDestroyed()) win.destroy()
      film = null
    }
  }
}

/** What the page says it made. A Scene shares its origin, so it is looked at like anything from outside. */
export function asMade(made: unknown): StillMade | null {
  if (typeof made !== 'object' || !made) return null
  const { picture, seconds } = made as StillMade
  const jpeg = picture instanceof Uint8Array && picture.length < BIG && picture[0] === 0xff && picture[1] === 0xd8
  return { ...(jpeg && { picture }), ...(typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 && { seconds }) }
}
