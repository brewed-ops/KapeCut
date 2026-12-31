import { BrowserWindow, net } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { CutNews } from '../renderer/cut-out/job'
import { piecePath, type CutPage } from './cut-out'
import { sessionBeside, shutIn, withPolicy } from './outside'

const CUT_URL = 'kapecut://app/cut-out.html'
const TYPES: Record<string, string> = { mjs: 'text/javascript', wasm: 'application/wasm' }

/**
 * Works a cut-out out in a window nobody sees (ADR 0033), as the check of the film does (film/look-window.ts): a process of its own that is gone, with all its
 * memory, once it is done. No Scene is ever in it. Its session is its own, as its pages alone are kept apart from all others, which is what lets the engine use
 * several threads. serve: as for the editor's own pages. engine: the folder with what is fetched, and names: the files of it.
 */
export function cutOutWindow(o: { serve: (req: Request) => Promise<Response>; dev?: string; project: () => string | null; engine: string; names: string[] }): CutPage {
  const { beside, empty } = sessionBeside('kapecut-cut-out')
  const file = async (path: string) => {
    const r = await net.fetch(pathToFileURL(path).href)
    return new Response(r.body, { headers: { 'content-type': TYPES[path.split('.').pop()!] ?? 'application/octet-stream', 'cache-control': 'no-store' } })
  }
  const answer = async (req: Request) => {
    const { pathname } = new URL(req.url)
    const [, name] = /^\/cut-out\/([\w.-]+)$/.exec(pathname) ?? []
    if (name && o.names.includes(name)) return file(join(o.engine, name))
    const [, piece] = /^\/cut-out-piece\/(\d+)\.webm$/.exec(pathname) ?? []
    const dir = o.project()
    if (piece && dir) return file(piecePath(dir, piece))
    return o.serve(req)
  }
  beside.protocol.handle('kapecut', async (req) => {
    const r = withPolicy(await answer(req).catch(() => new Response('Not found', { status: 404 })), o.dev)
    r.headers.set('cross-origin-opener-policy', 'same-origin')
    r.headers.set('cross-origin-embedder-policy', 'require-corp')
    return r
  })
  return async (job, hear, go, stop) => {
    await empty
    stop.throwIfAborted()
    const win = new BrowserWindow({
      show: false,
      skipTaskbar: true,
      focusable: false,
      title: 'KapeCut cuts out the speaker',
      webPreferences: { session: beside, preload: join(__dirname, '../preload/look.js'), backgroundThrottling: false, disableDialogs: true },
    })
    const page = win.webContents
    const own = (e: { senderFrame: Electron.WebFrameMain | null }) => {
      if (!e.senderFrame || e.senderFrame.parent || e.senderFrame.url !== CUT_URL) throw new Error('Refused: not the page that cuts out')
    }
    try {
      page.on('will-navigate', (e) => e.preventDefault())
      page.setWindowOpenHandler(() => ({ action: 'deny' }))
      page.ipc.handle('cut-out:job', (e) => (own(e), job))
      page.ipc.handle('cut-out:go', async (e) => (own(e), await go))
      const over = new Promise<void>((done, no) => {
        page.ipc.handle('cut-out:tell', async (e, news: CutNews) => {
          own(e)
          // What main cannot do, as on a full disk, ends it with that reason.
          await hear(news).catch((why) => (no(why), Promise.reject(why)))
          if (news.kind === 'done' || news.kind === 'nobody') done()
        })
        go.catch(no)
        stop.addEventListener('abort', () => no(new Error('stopped')), { once: true })
        page.on('render-process-gone', (_e, { reason }) => no(new Error(`its window is gone: ${reason}`)))
        page.on('console-message', ({ level, message }) => level === 'error' && console.error('[kapecut] cutting out:', message.slice(0, 300)))
        win.on('closed', () => no(new Error('its window was closed')))
      })
      over.catch(() => {}) // it may end while the page still loads
      await shutIn(page)
      win.loadURL(CUT_URL).catch(() => {}) // stopped while it loads
      await over
    } finally {
      if (!win.isDestroyed()) win.destroy()
    }
  }
}
