import { app, clipboard, shell, type WebContents } from 'electron'
import { autoUpdater, CancellationToken, type UpdateInfo } from 'electron-updater'
import type { ClientRequest, IncomingMessage } from 'node:http'
import { access, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { handle, tell } from './app-sender'
import { bundleOf, cannotSwap, layBeside, leftBeside, openElsewhere, swapOnceClosed } from './mac-update'
import { ownSession } from './outside'
import { switches } from './switches'
import type { UpdateMemory } from './update-memory'
import { MAC_LINE, type UpdateStatus } from './update-status'

const AGAIN = 4 * 60 * 60_000 // ms between two quiet checks while KapeCut stays open
const MAX_NOTES = 20_000
const QUIET = 60_000 // ms a download may bring nothing: the connection is gone

/**
 * Updates from GitHub Releases (#138, ADR 0006). Nothing downloads without a click, and nothing is installed while something is at work. Windows downloads, then
 * installs on Restart to update; so does a Mac, by itself (mac-update.ts), or where it cannot, KapeCut helps with the line that installs it.
 * busy: a sentence saying what would be cut off, if anything. settled: what the user did last is on the disk.
 */
export function handleUpdates(page: WebContents, o: { memory: UpdateMemory; busy(): string | undefined; settled(): Promise<unknown> }) {
  // e2e points an unpackaged app at a local feed (a dev-app-update.yml); a packaged app always reads its own config.
  const feed = switches.KAPECUT_UPDATE_CONFIG
  if (feed) {
    autoUpdater.forceDevUpdateConfig = true
    autoUpdater.updateConfigPath = feed
  }
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false // only Restart to update installs
  autoUpdater.logger = null // its info lines would fill the console on every launch
  const mac = process.platform === 'darwin'
  const bundle = bundleOf(app.getPath('exe'))
  const dir = join(app.getPath('userData'), 'update') // the Mac's download

  let status: UpdateStatus = { state: 'idle' }
  let keep = false // a quiet check runs with an update already found: only a newer answer takes its place
  let beside: string | undefined // the Mac's new version, laid beside this one
  let job: { stop: AbortController; ended: Promise<void> } | undefined
  const set = (next: UpdateStatus) => {
    status = next
    tell(page, 'updates:status', status)
  }
  /** A download is not undone by a check that was still asking as it began. */
  const taken = () => status.state === 'downloading' || status.state === 'ready'
  const about = () => ('version' in status && status.version ? { version: status.version, ...(status.notes && { notes: status.notes }) } : undefined)
  // Its messages carry a stack and the server's whole reply: the first line is the news.
  const failed = (e: unknown) => {
    const message = String((e as Error)?.message ?? e).split('\n')[0].slice(0, 200)
    const at = about()
    set({ state: 'error', message, ...at, ...(at && mac && { byLine: true as const }) })
  }
  const found = async ({ version, releaseNotes }: UpdateInfo) => {
    // The feed's own notes are Markdown. Without them the updater takes the Release page's HTML, which nothing here shows.
    const notes = typeof releaseNotes === 'string' && !releaseNotes.trimStart().startsWith('<') ? releaseNotes.slice(0, MAX_NOTES) : undefined
    const newer = { version, ...(notes && { notes }), ...(o.memory.isQuiet(version) && { quiet: true as const }) }
    const why = !mac ? undefined : !app.isPackaged ? '' : o.memory.failed === version ? 'KapeCut could not put the new version in its place. This one still works as before.' : await cannotSwap(bundle)
    if (taken() || (status.state === 'error' && status.version === version)) return // a quiet check does not hide that getting it failed
    set(why === undefined ? { state: 'available', ...newer } : { state: 'out', ...newer, ...(why && { why }) })
  }
  let looked: Promise<void> = Promise.resolve()
  autoUpdater.on('checking-for-update', () => void (keep || set({ state: 'checking' })))
  autoUpdater.on('update-not-available', () => void (taken() || set({ state: 'latest' })))
  autoUpdater.on('update-available', (info) => (looked = found(info)))
  autoUpdater.on('download-progress', (p) => {
    const at = about()
    if (!at || status.state !== 'downloading') return
    heard()
    set({ state: 'downloading', ...at, percent: Math.floor(p.percent) })
  })
  autoUpdater.on('update-downloaded', ({ version }) => set({ state: 'ready', ...about(), version }))
  autoUpdater.on('error', (e: Error) => void (keep || status.state === 'downloading' || failed(e))) // of a download: getWindows says it

  const check = async (quiet = false) => {
    if (status.state === 'checking' || taken()) return
    keep = quiet && !!about()
    if (!keep) status = { state: 'checking' } // a check that fails is not a failed update
    const silent = setTimeout(() => end(), QUIET) // else it stays at 'checking', and no later check begins
    // null: an unpackaged app with no feed. A failure (undefined here) is already the 'error' status.
    const answer = await autoUpdater.checkForUpdates().catch(() => undefined)
    clearTimeout(silent)
    await looked
    keep = false
    if (answer === null) set({ state: 'off' })
  }

  // The dmg as the feed names it. The updater itself installs only a zip on a Mac.
  function dmgOf(version: string) {
    const { info, provider } = (autoUpdater as unknown as { updateInfoAndProvider: { info: UpdateInfo; provider: { resolveFiles(i: UpdateInfo): { url: URL; info: { sha512: string; size?: number } }[] } } }).updateInfoAndProvider
    const file = provider.resolveFiles(info).find(({ url }) => url.pathname.endsWith('-universal.dmg')) // Intel and Apple silicon
    if (info.version !== version || !file?.info.sha512 || !file.info.size) throw new Error('The new version could not be found. Try again later.')
    return { url: file.url, size: file.info.size, sha512: file.info.sha512, version }
  }
  let heard = () => {}
  let end = () => {} // of what the updater is asking for or getting now
  // The pieces of a smaller download do not hear of a cancelled token, and the library gives no other way to them.
  const web = (autoUpdater as unknown as { httpExecutor: { createRequest(options: unknown, then: (r: IncomingMessage) => void): ClientRequest } }).httpExecutor
  const ask = web.createRequest.bind(web)
  web.createRequest = (options, then) => {
    const gone = new Error('The connection was lost')
    const request = ask(options, (response) => {
      end = () => response.destroy(gone)
      then(response)
    })
    end = () => (request.abort(), request.emit('error', gone)) // no answer yet
    return request
  }
  /** The updater has no limit of its own: a connection that goes silent would leave it waiting for good. */
  async function getWindows() {
    const quiet = new CancellationToken()
    let timer: NodeJS.Timeout | undefined
    heard = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        quiet.cancel()
        end()
      }, QUIET)
    }
    heard()
    await autoUpdater.downloadUpdate(quiet).catch((e) => failed(quiet.cancelled ? new Error('The connection was lost. Check your internet, then try again.') : e))
    clearTimeout(timer)
  }
  async function getMac(at: NonNullable<ReturnType<typeof about>>, stop: AbortSignal) {
    let last = -1
    try {
      await mkdir(dir, { recursive: true })
      beside = await layBeside(dmgOf(at.version), {
        bundle, dir, stop,
        system: process.getSystemVersion(),
        fetch: (url, init) => ownSession().fetch(String(url), init),
        on: (percent) => percent !== last && set({ state: 'downloading', ...at, percent: (last = percent) }),
      })
      set({ state: 'ready', ...at })
    } catch (e) {
      if (!stop.aborted) failed(e)
    }
  }

  handle('updates:version', () => app.getVersion())
  handle('updates:status', () => status)
  handle('updates:check', () => check())
  handle('updates:later', async () => {
    const at = about()
    if (!at) return
    await o.memory.later(at.version)
    if (status.state === 'available' || status.state === 'out' || status.state === 'ready' || status.state === 'error') set({ ...status, quiet: true } as UpdateStatus)
  })
  handle('updates:download', () => {
    const at = about()
    if (!at || job || (status.state !== 'available' && status.state !== 'error')) return
    o.memory.wanted()
    set({ state: 'downloading', ...at, percent: 0 })
    if (!mac) return void getWindows()
    const stop = new AbortController()
    job = { stop, ended: getMac(at, stop.signal).finally(() => (job = undefined)) }
  })
  // Silent on Windows: the installer reuses the folder it was installed to; then KapeCut opens again.
  handle('updates:install', async () => {
    if (status.state !== 'ready') return
    const { version } = status
    const no = async () => o.busy() ?? (mac && (await openElsewhere(bundle)) ? 'Another user of this Mac has KapeCut open. Close it there first' : undefined)
    const why = await no()
    if (why) throw new Error(why)
    await o.settled() // the Windows installer gives KapeCut a second to close
    if (!mac) return autoUpdater.quitAndInstall(true, true)
    if (!beside || !(await access(beside).then(() => true, () => false))) return failed(new Error('The new version is not there any more. Try again.'))
    const again = o.busy() // begun meanwhile
    if (again) throw new Error(again)
    await o.memory.trying(version)
    const swap = swapOnceClosed({ bundle, beside, log: join(dir, 'last.log'), args: process.argv.slice(1) })
    swap.once('error', failed)
    swap.once('spawn', () => (swap.unref(), app.quit()))
  })
  // KapeCut only copies the command and opens Terminal; the user runs it. Its text is a constant of the app, never from the page or the update server.
  handle('updates:byLine', async () => {
    if (status.state !== 'out' && !(status.state === 'error' && status.byLine)) return
    clipboard.writeText(MAC_LINE)
    const problem = await shell.openPath('/System/Applications/Utilities/Terminal.app')
    if (problem) throw new Error(`The line is copied, but Terminal did not open: ${problem}`)
  })
  handle('updates:news', () => o.memory.news())
  handle('updates:seen', () => o.memory.seen())

  void check(true).then(() => (mac && status.state === 'latest' ? rm(dir, { recursive: true, force: true }) : undefined)) // the quiet check at launch; what was downloaded is in use now
  setInterval(() => void check(true), AGAIN).unref()
  // What an update that was cut off left there. Later, as the swap that opened this KapeCut may still be ending.
  if (mac && app.isPackaged) void leftBeside(bundle).then((left) => setTimeout(() => left.forEach((path) => void rm(path, { recursive: true, force: true }).catch(() => {})), 60_000).unref())

  return {
    /** The Mac's download goes on. */
    busy: () => !!job,
    /** Ends it, with nothing left mounted. */
    stop: async () => (job?.stop.abort(), await job?.ended),
  }
}
