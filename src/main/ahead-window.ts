import { BrowserWindow, type WebContents } from 'electron'
import { join } from 'node:path'
import type { AheadAnswer, AheadAsk } from '../renderer/viewer/ahead-job'
import { handle } from './app-sender'
import { shutIn } from './outside'

const AHEAD_URL = 'kapecut://app/ahead.html'
const LIMIT = 30_000 // ms for one answer, longer than the page itself waits for a Scene: then the Scene never lets go of it

/**
 * Draws pictures of the film ahead of Play in a window nobody sees (ADR 0025), as the check of the film does (film/look-window.ts): a process of its own, so
 * the editor goes on at its own pace and a Scene that hangs hangs only there. It is there while the editor asks and gone, with all its memory, once
 * that says it is done, loads again or closes.
 */
export function handleAhead(editor: WebContents) {
  let win: BrowserWindow | undefined
  let ready: Promise<unknown> | undefined
  let count = 0
  const waiting = new Map<number, (answer: AheadAnswer | null) => void>()
  const close = () => {
    const was = win
    win = ready = undefined
    if (was && !was.isDestroyed()) was.destroy()
    for (const done of waiting.values()) done(null)
    waiting.clear()
  }
  const open = async () => {
    const made = (win = new BrowserWindow({
      show: false,
      skipTaskbar: true,
      focusable: false,
      title: 'KapeCut draws the film',
      webPreferences: { preload: join(__dirname, '../preload/look.js'), nodeIntegrationInSubFrames: true, backgroundThrottling: false, disableDialogs: true },
    }))
    const page = made.webContents
    page.on('will-navigate', (e) => e.preventDefault())
    page.setWindowOpenHandler(() => ({ action: 'deny' }))
    page.on('render-process-gone', () => made === win && close())
    page.ipc.on('ahead:answer', (e, id: number, answer: AheadAnswer) => {
      if (!e.senderFrame || e.senderFrame.parent || e.senderFrame.url !== AHEAD_URL) return
      waiting.get(id)?.(answer)
    })
    const there = new Promise<void>((done, no) => (page.ipc.once('ahead:there', () => done()), made.on('closed', () => no(new Error('closed')))))
    there.catch(() => {}) // whoever asked hears of it below
    await shutIn(page)
    await made.loadURL(AHEAD_URL)
    await there
  }
  handle('ahead:draw', async (_e, ask: AheadAsk): Promise<AheadAnswer | null> => {
    const mine = (ready ??= open())
    const opened = await mine.then(() => true, () => false) // closed while it loads
    const page = win?.webContents
    if (!opened || mine !== ready || !page) return null
    const id = ++count
    let late: ReturnType<typeof setTimeout> | undefined
    const answer = await new Promise<AheadAnswer | null>((done) => {
      waiting.set(id, done)
      late = setTimeout(close, LIMIT)
      page.send('ahead:ask', id, ask)
    })
    clearTimeout(late)
    waiting.delete(id)
    return answer
  })
  handle('ahead:close', close)
  editor.on('did-navigate', close)
  editor.on('destroyed', close) // else KapeCut stays open for a window nobody sees
}
