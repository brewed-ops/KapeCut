import { BrowserWindow, type WebContents } from 'electron'
import { join } from 'node:path'
import type { LookAt, LookJob } from '../../renderer/agent/look-job'
import { shutIn } from '../outside'

const LOOK_URL = 'kapecut://app/look.html'

/** An error in a Scene's own script, which no page hears of. */
export type SceneError = { file: string; text: string }

/**
 * Draws and checks the film in a window nobody sees (ADR 0021): a process of its own, so the editor goes on at its own pace, and a Scene that hangs
 * hangs only there. Its Scenes are under the rules of all Scenes (ADR 0024): the same session, so no internet and no permission. Resolves to what the page
 * found, null when it could not or was stopped. By then the window and all its memory are gone. then: what else is done in that page before it goes, with what it found.
 */
export async function lookIn(job: LookJob, stop: AbortSignal, at: (at: LookAt) => void, wrong: (error: SceneError) => void, then?: (page: WebContents, seen: unknown) => Promise<unknown>): Promise<unknown> {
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
    if (!then) return await over
    const gone = new Promise<null>((done) => {
      stop.addEventListener('abort', () => done(null), { once: true })
      page.on('render-process-gone', () => done(null))
      win.on('closed', () => done(null))
    })
    const seen = await over
    return seen === null ? null : await Promise.race([then(page, seen), gone])
  } finally {
    if (!win.isDestroyed()) win.destroy() // no page of it is asked first
  }
}

/**
 * Pictures of one Scene at these Scene times, as it draws alone, its captions and hand edits with it (ADR 0037). It runs in the page of the window above, where the Scene was opened and found to draw a moment
 * before, so it names nothing from out here. side: px, the shorter side of a picture.
 */
export async function drawMoments({ url, w, h, times, side }: { url: string; w: number; h: number; times: number[]; side: number }): Promise<{ time: number; jpeg: string }[]> {
  const frame = Object.assign(document.createElement('iframe'), { width: String(w), height: String(h) })
  document.body.append(frame)
  const loaded = new Promise((r) => frame.addEventListener('load', r, { once: true }))
  frame.src = url
  await loaded
  const win = frame.contentWindow as unknown as { document: Document; ready?: Promise<unknown>; TOTAL: number; renderAt(t: number): unknown }
  await (win.ready ?? win.document.fonts.ready)
  const k = Math.min(1, side / Math.min(w, h))
  const to = new OffscreenCanvas(Math.round(w * k), Math.round(h * k))
  const g = to.getContext('2d')!
  const pictures = []
  for (const asked of times) {
    const time = Math.min(asked, win.TOTAL)
    await win.renderAt(time)
    g.fillStyle = '#000' // what a Scene leaves clear is black in the Export
    g.fillRect(0, 0, to.width, to.height)
    g.drawImage(win.document.getElementById('c') as HTMLCanvasElement, 0, 0, to.width, to.height)
    const bytes = new Uint8Array(await (await to.convertToBlob({ type: 'image/jpeg', quality: 0.88 })).arrayBuffer())
    let text = ''
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768))
    pictures.push({ time, jpeg: btoa(text) })
  }
  return pictures
}
