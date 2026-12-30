import { app, BrowserWindow, nativeTheme, session, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { atKey, type AheadAnswer, type AheadAsk, type AheadKept } from '../renderer/viewer/ahead-job'
import { aheadKept, madeBy, sumOf, type Needs } from './ahead-kept'
import { aheadSeen, projectPath } from './ahead-seen'
import { handle } from './app-sender'
import { shutIn } from './outside'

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
  const waiting = new Map<number, (answer: AheadAnswer | null, loaded: string[]) => void>()

  const kept = aheadKept({ root: join(app.getPath('userData'), 'drawn-ahead') })
  const ours = process.env.ELECTRON_RENDERER_URL ? undefined : madeBy([join(__dirname, '../renderer'), join(__dirname, '../preload')], process.versions.electron, cpus()[0]?.model) // Vite's pages change while KapeCut runs: nothing is kept then
  ours?.catch((e) => console.error('[kapecut] Pictures drawn ahead are not kept:', e))
  /** What a picture depends on beside the Scene's own files and what the page around it gives it. */
  const setOf = async ({ size, scale, fps }: Pick<AheadAsk, 'size' | 'scale' | 'fps'>) => JSON.stringify([await ours, size.w, size.h, scale, fps, nativeTheme.shouldUseDarkColors])
  const givenOf = (ask: Pick<AheadAsk, 'given'>) => sumOf(JSON.stringify(ask.given))
  setTimeout(() => void kept.clean(), CLEAN).unref()

  let seen = aheadSeen(serve, fileOf)
  const own = session.fromPartition('kapecut-ahead') // in memory only
  own.protocol.handle('kapecut', (req) => seen.serve(req))
  type Page = { v: number; from: number; needs: Promise<Needs>; records: Map<string, ReturnType<typeof kept.record>> }
  let pages = new Map<string, Page>() // by Scene, as the window has them
  const turns = new Map<number, number>()
  let dirty = false
  /** Keeps what came for `ask`, once it is known what it was drawn from. */
  const keep = async (dir: string, ask: AheadAsk, answer: AheadAnswer, loaded: string[], since: number) => {
    let page = pages.get(ask.file)
    if (page?.v !== ask.v) pages.set(ask.file, (page = { v: ask.v, from: since, needs: Promise.resolve(new Map()), records: new Map() }))
    // All since its page began to open, also what it asked for while it drew something else.
    const more = seen.needs(ask.file, loaded.flatMap((url) => projectPath(url) ?? []), page.from, since)
    const needs = (page.needs = Promise.all([page.needs, more()]).then(([was, now]) => {
      for (const [file, sum] of now) if (was.has(file) && was.get(file) !== sum) throw new Error(`${file} was saved meanwhile`)
      return new Map([...was, ...now])
    }))
    needs.catch(() => {}) // then nothing of this page is kept
    const what = 'picture' in answer && 'at' in ask ? { at: atKey(ask.at), bytes: answer.picture } : 'light' in answer && answer.light ? ({ light: true } as const) : undefined
    if (!what) return
    const given = givenOf(ask)
    const { records } = page
    const made = `${await setOf(ask)}\n${given}`
    if (!records.has(made)) records.set(made, kept.record(dir, ask.file, made.split('\n')[0], given))
    records.get(made)!.add(needs, what)
    dirty = true
  }

  const close = () => {
    const was = win
    win = ready = undefined
    if (was && !was.isDestroyed()) was.destroy()
    for (const done of waiting.values()) done(null, [])
    waiting.clear()
    turns.clear()
    const last = [...pages.values()].flatMap((p) => [...p.records.values()])
    pages = new Map()
    seen = aheadSeen(serve, fileOf)
    if (dirty) void Promise.all(last.map((r) => r.done())).then(() => kept.clean())
    dirty = false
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
    const mine = (e: IpcMainEvent | IpcMainInvokeEvent) => !!e.senderFrame && !e.senderFrame.parent && e.senderFrame.url === AHEAD_URL
    page.ipc.handle('ahead:turn', (e, id: number) => void (mine(e) && waiting.has(id) && turns.set(id, seen.mark())))
    page.ipc.on('ahead:answer', (e, id: number, answer: AheadAnswer, loaded: unknown) => {
      if (mine(e)) waiting.get(id)?.(answer, Array.isArray(loaded) ? loaded.filter((url) => typeof url === 'string' && URL.canParse(url)) : [])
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
    const dir = project()
    let late: ReturnType<typeof setTimeout> | undefined
    const answer = await new Promise<AheadAnswer | null>((done) => {
      waiting.set(id, (answer, loaded) => {
        const since = turns.get(id)
        // At once, before anything else is asked for.
        if (answer && !ask.quick && dir && ours && since !== undefined) keep(dir, ask, answer, loaded, since).catch(() => {})
        done(answer)
      })
      late = setTimeout(close, LIMIT)
      page.send('ahead:ask', id, ask)
    })
    clearTimeout(late)
    waiting.delete(id)
    turns.delete(id)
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
