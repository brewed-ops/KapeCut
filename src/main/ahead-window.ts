import { app, BrowserWindow, nativeTheme, type IpcMainEvent, type WebContents } from 'electron'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { atKey, type AheadAnswer, type AheadAsk, type AheadKept } from '../renderer/viewer/ahead-job'
import { aheadKept, madeBy, sumOf } from './ahead-kept'
import { aheadSeen } from './ahead-seen'
import { handle } from './app-sender'
import { switches } from './switches'
import { sessionBeside, shutIn } from './outside'

const AHEAD_URL = 'kapecut://app/ahead.html'
const LIMIT = 30_000 // ms for one answer, longer than the page itself waits for a Scene: then the Scene never lets go of it
const CLEAN = 10_000 // ms after KapeCut opened, when nobody waits for the disk

type Served = {
  project: () => string | null
  /** As for the editor's own pages, with the rules for all pages. */
  serve: (req: Request) => Promise<Response>
  /** Where a file of the open Project is served from; null: nowhere. */
  fileOf: (file: string) => string | null
}

/**
 * Draws pictures of the film ahead of Play in a window nobody sees (ADR 0025), as the check of the film does (film/look-window.ts): a process of its own, so
 * the editor goes on at its own pace and a Scene that hangs hangs only there. It is there while the editor asks and gone, with all its memory, once
 * that says it is done, loads again or closes. What it draws is kept on disk as well (ahead-kept.ts), under all it was given: its session is its own, so
 * whatever is asked for there is for a picture.
 */
export function handleAhead(editor: WebContents, { project, serve, fileOf }: Served) {
  let win: BrowserWindow | undefined
  let ready: Promise<unknown> | undefined
  let count = 0
  const waiting = new Map<number, (answer: AheadAnswer | null, page?: number) => void>()

  const kept = aheadKept({ root: join(app.getPath('userData'), 'drawn-ahead') })
  const ours = switches.ELECTRON_RENDERER_URL ? undefined : madeBy([join(__dirname, '../renderer'), join(__dirname, '../preload')], process.versions.electron, cpus()[0]?.model) // Vite's pages change while KapeCut runs: nothing is kept then
  ours?.catch((e) => console.error('[kapecut] Pictures drawn ahead are not kept:', e))
  /** What a picture depends on beside the Scene's own files and what the page around it gives it. */
  const setOf = async ({ size, scale, fps }: Pick<AheadAsk, 'size' | 'scale' | 'fps'>) => JSON.stringify([await ours, size.w, size.h, scale, fps, nativeTheme.shouldUseDarkColors])
  const givenOf = (ask: Pick<AheadAsk, 'given'>) => sumOf(JSON.stringify(ask.given))
  setTimeout(() => void kept.clean(), CLEAN).unref()

  let seen = aheadSeen(serve, fileOf)
  const { beside: own, empty } = sessionBeside('kapecut-ahead')
  own.protocol.handle('kapecut', (req) => seen.serve(req))
  let records = new Map<string, ReturnType<typeof kept.record>>() // by the page that draws it, and what it is given
  /** Keeps what a page of the window drew, once it is known what it was drawn from. */
  const keep = async (dir: string, ask: AheadAsk, answer: AheadAnswer, page: number) => {
    const what = 'picture' in answer && 'at' in ask ? { at: atKey(ask.at), bytes: answer.picture } : 'light' in answer && answer.light ? ({ light: true } as const) : undefined
    if (!what || ask.quick) return
    const mine = records // of this window: the next one counts its pages from 1 again
    const needs = seen.needs(page) // now, before it is given more
    needs.catch(() => {}) // then nothing more of this page is kept
    const [set, given] = [await setOf(ask), givenOf(ask)]
    const id = [page, set, given].join()
    if (!mine.has(id)) mine.set(id, kept.record(dir, ask.file, set, given))
    mine.get(id)!.add(needs, what)
  }

  const close = () => {
    const was = win
    win = ready = undefined
    if (was && !was.isDestroyed()) was.destroy()
    for (const done of waiting.values()) done(null)
    waiting.clear()
    const last = [...records.values()]
    records = new Map()
    seen = aheadSeen(serve, fileOf)
    if (last.length) void Promise.all(last.map((r) => r.done())).then(() => kept.clean())
  }
  const open = async () => {
    const made = (win = new BrowserWindow({
      show: false,
      skipTaskbar: true,
      focusable: false,
      title: 'KapeCut draws the film',
      webPreferences: { session: own, preload: join(__dirname, '../preload/look.js'), nodeIntegrationInSubFrames: true, backgroundThrottling: false, disableDialogs: true },
    }))
    const page = made.webContents
    page.on('will-navigate', (e) => e.preventDefault())
    page.setWindowOpenHandler(() => ({ action: 'deny' }))
    page.on('render-process-gone', () => made === win && close())
    const mine = (e: IpcMainEvent) => !!e.senderFrame && !e.senderFrame.parent && e.senderFrame.url === AHEAD_URL
    page.ipc.on('ahead:answer', (e, id: number, answer: AheadAnswer, page?: number) => {
      if (mine(e)) waiting.get(id)?.(answer, page)
    })
    const there = new Promise<void>((done, no) => (page.ipc.once('ahead:there', () => done()), made.on('closed', () => no(new Error('closed')))))
    there.catch(() => {}) // whoever asked hears of it below
    await empty // a Scene finds nothing it kept the last time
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
    const dir = project()
    let late: ReturnType<typeof setTimeout> | undefined
    const answer = await new Promise<AheadAnswer | null>((done) => {
      waiting.set(id, (answer, page) => {
        if (answer && dir && ours && page !== undefined) keep(dir, ask, answer, page).catch(() => {})
        done(answer)
      })
      late = setTimeout(close, LIMIT)
      page.send('ahead:ask', id, ask)
    })
    clearTimeout(late)
    waiting.delete(id)
    return answer
  })
  handle('ahead:kept', async (_e, scene: Omit<AheadAsk, 'v' | 'piece' | 'quick' | 'at'>): Promise<AheadKept | null> => {
    const dir = project()
    if (!dir || !ours) return null
    return kept.find(dir, scene.file, await setOf(scene), givenOf(scene), fileOf).catch(() => null)
  })
  handle('ahead:close', close)
  editor.on('did-navigate', close)
  editor.on('destroyed', close) // else KapeCut stays open for a window nobody sees
}
