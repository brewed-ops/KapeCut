import { BrowserWindow } from 'electron'
import { join } from 'node:path'
import type { LookAt, LookJob } from '../../renderer/agent/look-job'
import { shutIn } from '../outside'

const LOOK_URL = 'kapecut://app/look.html'

/** An error in a Scene's own script, which no page hears of. */
export type SceneError = { file: string; text: string }

/**
 * Draws and checks the film in a window nobody sees (ADR 0021): a process of its own, so the editor goes on at its own pace, and a Scene that hangs
 * hangs only there. Its Scenes are under the rules of all Scenes (ADR 0024): the same session, so no internet and no permission. Resolves to what the page
 * found, null when it could not or was stopped. By then the window and all its memory are gone.
 */
export async function lookIn(job: LookJob, stop: AbortSignal, at: (at: LookAt) => void, wrong: (error: SceneError) => void): Promise<unknown> {
  if (stop.aborted) return null
  const win = new BrowserWindow({
    show: false,
    skipTaskbar: true,
    focusable: false,
    title: 'KapeCut checks the film',
    // Nobody looks at it, so the system would slow it down.
    // The preload is in each Scene too, to have it draw in pieces.
    webPreferences: { preload: join(__dirname, '../preload/look.js'), nodeIntegrationInSubFrames: true, backgroundThrottling: false, disableDialogs: true },
  })
  const page = win.webContents
  const { ipc } = page // only this window's own messages
  const own = (e: { senderFrame: Electron.WebFrameMain | null }) => !!e.senderFrame && !e.senderFrame.parent && e.senderFrame.url === LOOK_URL
  try {
    page.on('will-navigate', (e) => e.preventDefault())
    page.setWindowOpenHandler(() => ({ action: 'deny' }))
    page.on('console-message', ({ level, message, frame, sourceId }) => {
      // Told late, when the Scene's page is gone, frame is the page around it: then its own script still names it.
      const [, file] = /\/project\/([^?]+)\?look=/.exec(`${frame?.url} ${sourceId}`) ?? []
      if (level === 'error' && file) wrong({ file: decodeURIComponent(file), text: message.slice(0, 300) })
    })
    ipc.handle('look:job', (e) => {
      if (!own(e)) throw new Error('Refused look:job: not the page that checks')
      return job
    })
    ipc.on('look:at', (e, where: LookAt) => own(e) && at({ file: String(where?.file).slice(0, 500), n: Number(where?.n), of: Number(where?.of) }))
    const over = new Promise<unknown>((done) => {
      ipc.on('look:done', (e, seen) => own(e) && done(seen))
      stop.addEventListener('abort', () => done(null), { once: true })
      page.on('render-process-gone', () => done(null))
      win.on('closed', () => done(null))
    })
    await shutIn(page)
    win.loadURL(LOOK_URL).catch(() => {}) // stopped while it loads
    return await over
  } finally {
    if (!win.isDestroyed()) win.destroy() // no page of it is asked first
  }
}
