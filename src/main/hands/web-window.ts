import { BrowserWindow, type Session } from 'electron'
import { sessionBeside } from '../outside'
import { openGuard } from './guard'
import { readPage, scrollThrough } from './read-page'
import { NotOpened, type Opened, type Web } from './web'

const SIZE = { width: 1280, height: 800 } // drawn twice as fine: a Scene may show the picture
const LONGEST = 26_000 // ms for one page, all of it: an AI's program waits a minute at most
const LOADS = 14_000 // ms of those until it is read as far as it is there
const SHOTS = 3 // of one page, from the top down
const OURS = 1037 // a world in the page for what KapeCut runs there

let kept: { beside: Session; empty: Promise<unknown> } | undefined
/** The session of these pages: nothing of the user's is in it, and it gives a page nothing it asks for. */
function ownSession() {
  if (kept) return kept
  kept = sessionBeside('kapecut-web')
  const { beside } = kept
  beside.setPermissionRequestHandler((_page, _what, answer) => answer(false)) // not the whole screen either
  beside.on('will-download', (e) => e.preventDefault())
  beside.webRequest.onBeforeRequest(({ url }, answer) => answer({ cancel: !/^(https?|wss?|data|blob):/i.test(url) }))
  beside.setUserAgent(beside.getUserAgent().replace(/ (KapeCut|kapecut|Electron)\/\S+/g, '')) // which app this is, is nobody's business
  return kept
}

/** names: see openGuard. */
export async function openWeb(names?: Record<string, string>): Promise<Web> {
  const { beside, empty } = ownSession()
  await empty
  const guard = await openGuard(names)
  await beside.setProxy({ mode: 'fixed_servers', proxyRules: guard.address, proxyBypassRules: '<-loopback>' }) // this computer's own addresses go there too, and are refused
  const windows = new Set<BrowserWindow>()

  async function open(address: string, stop: AbortSignal): Promise<Opened> {
    // Drawn off the screen: it is never shown and never takes the keyboard, and the page is drawn as if somebody looked.
    const win = new BrowserWindow({ ...SIZE, show: false, skipTaskbar: true, focusable: false, title: 'KapeCut opens a page', webPreferences: { session: beside, offscreen: { deviceScaleFactor: 2 }, sandbox: true, contextIsolation: true, backgroundThrottling: false, disableDialogs: true, spellcheck: false } })
    windows.add(win)
    const page = win.webContents
    let late: NodeJS.Timeout | undefined
    const over = new Promise<never>((_, no) => {
      late = setTimeout(() => no(new NotOpened('It took too long to open.')), LONGEST)
      stop.addEventListener('abort', () => no(new NotOpened('Stopped.')), { once: true })
      page.on('render-process-gone', () => no(new NotOpened('The page broke down.')))
      win.on('closed', () => no(new NotOpened('Stopped.')))
    })
    over.catch(() => {})
    const run = <T>(what: () => T | Promise<T>) => page.executeJavaScriptInIsolatedWorld(OURS, [{ code: `(${what})()` }]) as Promise<T>
    try {
      page.setAudioMuted(true)
      page.setFrameRate(20)
      page.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
      page.setWindowOpenHandler(() => ({ action: 'deny' }))
      page.on('select-client-certificate', (e, _url, _all, answer) => (e.preventDefault(), (answer as unknown as () => void)())) // else the first one of the user's is given
      let status = 0
      let file = false
      page.on('did-navigate', (_e, _url, code) => (status = code))
      const noFile = () => (file = true)
      beside.on('will-download', noFile)
      const loaded = new Promise<void>((done, no) => {
        page.on('did-finish-load', () => done())
        page.on('did-fail-load', (_e, code, why, url, main) => {
          if (!main || code === -3) return // -3: another page took its place
          const host = URL.canParse(url) ? new URL(url).hostname : ''
          no(new NotOpened(guard.closed(host) ? `It leads to ${host}, which is not on the public internet, so it is closed to you.` : `It could not be opened (${why || code}).`))
        })
      })
      loaded.catch(() => {})
      win.loadURL(address).catch(() => setTimeout(() => file && win.destroy(), 50))
      const slow = new Promise<void>((done) => setTimeout(done, LOADS).unref())
      const all = (async (): Promise<Opened> => {
        await Promise.race([loaded, slow.then(() => status && page.stop())]) // what there is by then is read
        if (!status) throw new NotOpened('It did not answer in time.')
        await run(scrollThrough)
        const read = await run(readPage)
        const pictures: Opened['pictures'] = []
        const tall = await run(() => innerHeight) // less than asked for where the screen is small: Windows makes no window larger than it
        for (let n = 0; n < SHOTS; n++) {
          const y = Math.min(n * tall, Math.max(0, read.height - tall))
          if (n && y <= pictures[n - 1].y) break
          await page.executeJavaScriptInIsolatedWorld(OURS, [{ code: `scrollTo({ top: ${y}, behavior: 'instant' }); new Promise((r) => setTimeout(r, 350))` }])
          const picture = await page.capturePage()
          if (picture.isEmpty()) break
          pictures.push({ y, jpeg: picture.toJPEG(82) })
        }
        return { address: page.getURL(), status, page: read, pictures }
      })()
      all.catch(() => {})
      try {
        return await Promise.race([all, over])
      } catch (e) {
        if (file) throw new NotOpened('That is a file and no page. Use save_from_web for a picture, video, sound or font.')
        throw e instanceof NotOpened ? e : new NotOpened('It could not be read.')
      } finally {
        beside.off('will-download', noFile)
      }
    } finally {
      clearTimeout(late)
      windows.delete(win)
      if (!win.isDestroyed()) win.destroy()
    }
  }
  return {
    open,
    fetch: (address, init) => beside.fetch(address, init),
    closed: guard.closed,
    close: async () => {
      for (const win of windows) if (!win.isDestroyed()) win.destroy()
      guard.close()
      await beside.closeAllConnections()
      await beside.clearStorageData().catch((e) => console.error('[kapecut] What pages kept could not be taken away:', e))
    },
  }
}
