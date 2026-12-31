import { BrowserWindow, shell } from 'electron'
import { join } from 'node:path'
import type { KeyBegin } from '../../renderer/connect/key-bridge'
import { serviceOf, type ServiceId } from '../../renderer/connect/services'
import { sessionBeside, shutIn } from '../outside'
import type { Theme } from '../settings'
import type { KeyStore, Service } from './store'
import { takeKey, type Typed } from './take'

const KEY_URL = 'kapecut://app/key.html'
const WIDTH = 440

/** Its page loads files of the app and nothing else: no script or style in the page, no address, no frame. dev: Vite puts its styles and its socket in. */
const policy = (dev?: string) => `default-src 'none'; script-src 'self'${dev ? " 'unsafe-inline'" : ''}; style-src 'self'${dev ? " 'unsafe-inline'" : ''}; img-src 'self' data:; font-src 'self'${dev ? ` data:; connect-src 'self' ${dev.replace(/^http/, 'ws')}` : ''}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`

/**
 * Where the user's API key is typed (ADR 0028): a window of its own, as a Scene shares the editor's page and reads all that is typed there. It has a process
 * and a session of its own, and only files of the app load in it, never the Project's. What it says is heard from it alone; the editor's page hears
 * how it ended. One at a time. only: it is for the key of this service alone, which has a store of its own.
 */
export function keyWindow(o: { only?: ServiceId; over: BrowserWindow; hidden: boolean; dev?: string; theme: () => Theme; ground: () => string; file: (req: Request) => Promise<Response>; store: KeyStore; try: (service: Service, sees: boolean | null) => Promise<{ sees: boolean }>; dropped: () => Promise<unknown> }) {
  let open: BrowserWindow | undefined
  let own: Electron.Session | undefined
  const sessionOf = () => {
    if (own) return own
    own = sessionBeside(o.only ? `kapecut-key-${o.only}` : 'kapecut-key').beside
    own.protocol.handle('kapecut', async (req) => {
      const { host, pathname } = new URL(req.url)
      if (host !== 'app' || /^\/(project|templates)\//i.test(pathname)) return new Response('Not found', { status: 404 })
      const r = await o.file(req)
      const headers = new Headers(r.headers)
      headers.set('content-security-policy', policy(o.dev))
      return new Response(r.body, { status: r.status, statusText: r.statusText, headers })
    })
    return own
  }
  /** Resolves once it is closed: whether a key was taken. refused: the service does not take the one that is kept any more. */
  const ask = async (refused: boolean): Promise<boolean> => {
    if (open) return false
    const win = (open = new BrowserWindow({
      parent: o.over,
      modal: true, // the editor cannot take the keyboard while it is there
      ...(o.hidden && { opacity: 0, type: 'toolbar' }),
      show: false,
      width: WIDTH,
      height: 560,
      useContentSize: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      autoHideMenuBar: true,
      title: 'Your API key - KapeCut',
      backgroundColor: o.ground(),
      webPreferences: { preload: join(__dirname, '../preload/key.js'), session: sessionOf(), spellcheck: false, disableDialogs: true },
    }))
    const page = win.webContents
    let taken = false
    const hear = (channel: string, does: (...given: unknown[]) => unknown) =>
      page.ipc.handle(channel, (e, ...given) => {
        if (!e.senderFrame || e.senderFrame.parent || e.senderFrame.url !== KEY_URL) throw new Error(`Refused ${channel}: not the page for the key`)
        return does(...given)
      })
    page.on('will-navigate', (e) => e.preventDefault())
    page.setWindowOpenHandler(() => ({ action: 'deny' }))
    hear('key:begin', (): KeyBegin => ({ kept: o.store.info(), refused, only: o.only }))
    hear('key:take', async (typed) => {
      const how = await takeKey(o, (typed ?? {}) as Typed)
      if (how === 'ready') taken = true
      return how
    })
    hear('key:drop', async () => (await o.store.drop(), await o.dropped()))
    hear('key:page', (id) => {
      const url = serviceOf(id)?.keys
      if (url) void shell.openExternal(url)
    })
    /** As tall as what is in it, so nothing scrolls while the editor's window has the room. */
    hear('key:tall', (height) => {
      if (typeof height !== 'number' || !(height > 0)) return
      win.setContentSize(WIDTH, Math.min(Math.ceil(height), Math.max(400, o.over.getContentSize()[1])))
      if (!win.isVisible()) o.hidden ? win.showInactive() : win.show()
    })
    hear('key:close', () => win.close())
    page.ipc.on('key:theme', (e) => (e.returnValue = o.theme()))
    if (o.hidden) win.setIgnoreMouseEvents(true)
    try {
      const over = new Promise<void>((done) => (win.on('closed', done), page.on('render-process-gone', () => done())))
      await shutIn(page)
      win.loadURL(KEY_URL).catch(() => {}) // closed while it loads
      await over
      return taken
    } finally {
      open = undefined
      if (!win.isDestroyed()) win.destroy()
    }
  }
  return { ask, close: () => void (open && !open.isDestroyed() && open.close()) }
}
export type KeyWindow = ReturnType<typeof keyWindow>
