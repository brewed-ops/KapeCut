import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron'
import type { AskedInStep, Calls, News } from '../renderer/bridge'

/** The app page, as main loads it. */
export const APP_URL = 'kapecut://app/index.html'

/** Whether a URL is the app page, whatever its query or hash. */
export const isAppPage = (url: string) => url.split(/[?#]/)[0] === APP_URL

// Main keeps the window on the app page and opens no other (index.ts). Should a page still get past that, the preload
// runs in it with a bridge nobody has taken: main answers only the window's top frame on the app page itself (#126).
const fromApp = ({ senderFrame: f }: IpcMainEvent | IpcMainInvokeEvent) => !!f && !f.parent && isAppPage(f.url)

type Answer<R> = [R] extends [void] ? unknown : R | Promise<R>

/** ipcMain.handle, for the app page only: any other sender is refused. Every invoke channel goes through it.
 *  The types are what an honest page sends: a handler that acts on an argument takes it as unknown and checks it. */
export function handle<C extends keyof Calls>(channel: C, fn: (e: IpcMainInvokeEvent, ...args: Parameters<Calls[C]>) => Answer<Awaited<ReturnType<Calls[C]>>>) {
  ipcMain.handle(channel, (e, ...args) => {
    if (!fromApp(e)) throw new Error(`Refused ${channel}: not the app page`)
    return fn(e, ...(args as Parameters<Calls[C]>))
  })
}

/** Answers a sync message, for the app page only: any other sender gets null. */
export function answerInStep<C extends keyof AskedInStep>(channel: C, now: () => AskedInStep[C]) {
  ipcMain.on(channel, (e) => (e.returnValue = fromApp(e) ? now() : null))
}

/** Tells a page something, unless it is gone. */
export function tell<C extends keyof News>(page: WebContents, channel: C, ...news: News[C]) {
  if (!page.isDestroyed()) page.send(channel, ...news)
}
