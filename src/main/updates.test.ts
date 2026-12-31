import { EventEmitter } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

// What main does with the updater, on each system: the updater, the window and the Mac's own steps are stand-ins.
const it = vi.hoisted(() => ({
  answers: new Map<string, (...args: unknown[]) => unknown>(),
  told: [] as { state: string; [more: string]: unknown }[],
  packaged: true,
  quit: 0,
  why: undefined as string | undefined,
  elsewhere: false,
  lay: async (): Promise<string> => '/tmp',
  swaps: [] as unknown[],
}))
vi.mock('electron', () => ({
  app: { getPath: (what: string) => (what === 'exe' ? '/Applications/KapeCut.app/Contents/MacOS/KapeCut' : join(tmpdir(), 'kapecut-no-such-user')), getVersion: () => '0.2.0', get isPackaged() { return it.packaged }, quit: () => it.quit++ },
  clipboard: { writeText: () => {} },
  shell: { openPath: async () => '' },
}))
vi.mock('./switches', () => ({ switches: {} }))
vi.mock('./outside', () => ({ ownSession: () => ({}) }))
vi.mock('./app-sender', () => ({ handle: (channel: string, f: () => unknown) => it.answers.set(channel, f), tell: (_page: unknown, _channel: string, s: (typeof it.told)[number]) => it.told.push(s) }))
vi.mock('./mac-update', () => ({
  bundleOf: () => '/Applications/KapeCut.app', cannotSwap: async () => it.why, openElsewhere: async () => it.elsewhere, leftBeside: async () => [],
  layBeside: () => it.lay(),
  swapOnceClosed: (o: unknown) => (it.swaps.push(o), Object.assign(new EventEmitter(), { unref() {}, once(this: EventEmitter, e: string, f: () => void) { if (e === 'spawn') f(); return this } })),
}))
const updater = vi.hoisted(() => ({ on: {} as Record<string, (x?: unknown) => void>, latest: '0.3.0' as string | null, installs: 0, downloads: 0, slow: undefined as Promise<void> | undefined, fail: (_e: Error) => {}, closed: 0, silent: false }))
vi.mock('electron-updater', () => ({
  CancellationToken: class {
    cancelled = false
    cancel() { this.cancelled = true, updater.fail(new Error('cancelled')) }
  },
  autoUpdater: {
    on: (e: string, f: () => void) => (updater.on[e] = f),
    async checkForUpdates() {
      updater.on['checking-for-update']()
      await updater.slow
      if (updater.silent) await new Promise((_, no) => {
        const ask = this.httpExecutor.createRequest({}, () => {})
        Object.assign(ask, { abort: () => {}, emit: (_: string, e: Error) => (updater.on.error(e), no(e)) })
      })
      if (!updater.latest) return updater.on.error(new Error('net::ERR_INTERNET_DISCONNECTED\n at stack')), Promise.reject(new Error('x'))
      const info = { version: updater.latest, releaseNotes: '- **New.**' }
      updater.on[updater.latest === '0.2.0' ? 'update-not-available' : 'update-available'](info)
      return {}
    },
    get updateInfoAndProvider() {
      const info = { version: updater.latest }
      return { info, provider: { resolveFiles: () => [{ url: new URL('https://feed.example/KapeCut-0.3.0-universal.dmg'), info: { sha512: 'x', size: 5 } }] } }
    },
    httpExecutor: { createRequest: (_: unknown, then: (r: unknown) => void) => (updater.silent || queueMicrotask(() => then({ destroy: () => updater.closed++ })), {}) },
    // As the real one: a failure is an event and then a rejection, a cancelled one only the second
    downloadUpdate(token: { cancelled: boolean }) {
      updater.downloads++
      this.httpExecutor.createRequest({}, () => {})
      return new Promise((done, no) => {
        updater.fail = (e) => (token.cancelled || updater.on.error(e), no(e))
        updater.on['update-downloaded'] = ((told) => (info) => (told(info), done([])))(updater.on['update-downloaded'])
      })
    },
    quitAndInstall: () => updater.installs++,
  },
}))
const { handleUpdates } = await import('./updates')

Object.assign(process, { getSystemVersion: () => '15.0' }) // Electron's own
const real = process.platform
const as = (platform: string) => Object.defineProperty(process, 'platform', { value: platform })
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
  Object.assign(it, { packaged: true, quit: 0, why: undefined, elsewhere: false, lay: async () => '/tmp' })
  Object.assign(updater, { latest: '0.3.0', installs: 0, downloads: 0, slow: undefined, closed: 0, silent: false })
  it.told.length = it.swaps.length = 0
})
afterEach(() => (as(real), vi.useRealTimers()))

const memory = (o: { quiet?: string; failed?: string } = {}) => {
  let quiet = o.quiet
  return { news: () => null, seen: async () => {}, isQuiet: (v: string) => v === quiet, later: async (v: string) => void (quiet = v), wanted: () => void (quiet = undefined), failed: o.failed, trying: vi.fn(async () => {}) }
}
async function begin(platform: string, o: { busy?: () => string | undefined; memory?: ReturnType<typeof memory> } = {}) {
  as(platform)
  const settled = vi.fn(async () => {})
  handleUpdates({} as never, { memory: o.memory ?? memory(), busy: o.busy ?? (() => undefined), settled })
  await vi.waitFor(() => expect(['checking', 'idle']).not.toContain(now().state))
  return { settled }
}
const now = () => it.told.at(-1) ?? { state: 'idle' }
const ask = async (what: string) => it.answers.get(`updates:${what}`)!()

test('Windows: told at launch, downloads on a click, installs on a second one', async () => {
  const { settled } = await begin('win32')
  expect(now()).toEqual({ state: 'available', version: '0.3.0', notes: '- **New.**' })
  await ask('install')
  expect([updater.downloads, updater.installs]).toEqual([0, 0])
  await ask('download')
  expect([updater.downloads, now().state]).toEqual([1, 'downloading'])
  updater.on['download-progress']({ percent: 41.7 })
  expect(now()).toMatchObject({ state: 'downloading', percent: 41, version: '0.3.0' })
  updater.on['update-downloaded']({ version: '0.3.0' })
  await ask('install')
  expect([updater.installs, settled.mock.calls.length]).toEqual([1, 1])
})

test('an Export or an AI at work is never cut off', async () => {
  let busy: string | undefined = 'Your AI is still at work'
  await begin('win32', { busy: () => busy })
  await ask('download')
  updater.on['update-downloaded']({ version: '0.3.0' })
  await expect(ask('install')).rejects.toThrow('still at work')
  expect(updater.installs).toBe(0)
  busy = undefined
  await ask('install')
  expect(updater.installs).toBe(1)
})

test('without internet: a later quiet check loses nothing that was found, and one the user asks for says so', async () => {
  await begin('win32')
  const before = it.told.length
  updater.latest = null
  await vi.advanceTimersByTimeAsync(4 * 60 * 60_000)
  expect(it.told.length).toBe(before)
  await ask('check')
  expect(now()).toEqual({ state: 'error', message: 'net::ERR_INTERNET_DISCONNECTED' }) // no version: no notice
  updater.latest = '0.4.0'
  await vi.advanceTimersByTimeAsync(4 * 60 * 60_000) // it goes on looking
  expect(now()).toMatchObject({ state: 'available', version: '0.4.0' })
})

test('a download that fails says so, and can be tried again', async () => {
  await begin('win32')
  await ask('download')
  updater.fail(new Error('sha512 checksum mismatch\nstack'))
  await vi.waitFor(() => expect(now().state).toBe('error'))
  expect(now()).toEqual({ state: 'error', message: 'sha512 checksum mismatch', version: '0.3.0', notes: '- **New.**' })
  await ask('download')
  expect(updater.downloads).toBe(2)
})

test.each(['the check fails too', 'the check finds the same version'])('Windows: a download that fails while the check of every four hours still asks says so, and can be tried again: %s', async (how) => {
  await begin('win32')
  let answer = () => {}
  updater.slow = new Promise<void>((done) => (answer = done))
  await vi.advanceTimersByTimeAsync(4 * 60 * 60_000)
  await ask('download')
  expect(now().state).toBe('downloading')
  updater.fail(new Error('net::ERR_CONNECTION_RESET'))
  if (how === 'the check fails too') updater.latest = null
  answer()
  await vi.advanceTimersByTimeAsync(50)
  expect(now()).toMatchObject({ state: 'error', message: 'net::ERR_CONNECTION_RESET', version: '0.3.0' })
  await ask('download')
  expect([now().state, updater.downloads]).toEqual(['downloading', 2])
})
test.each([null, '0.3.0', '0.2.0'])('Windows: a check that ends while a download goes on changes nothing of it: %s', async (latest) => {
  await begin('win32')
  let answer = () => {}
  updater.slow = new Promise<void>((done) => (answer = done))
  await vi.advanceTimersByTimeAsync(4 * 60 * 60_000)
  await ask('download')
  updater.latest = latest
  answer()
  await vi.advanceTimersByTimeAsync(50)
  expect(now().state).toBe('downloading')
})
test('Windows: a download whose connection goes silent is ended after a minute, and says so', async () => {
  await begin('win32')
  await ask('download')
  for (let i = 0; i < 3; i++) await vi.advanceTimersByTimeAsync(50_000), updater.on['download-progress']({ percent: 10 + i }) // slow is not silent
  await vi.advanceTimersByTimeAsync(59_000)
  expect(now()).toMatchObject({ state: 'downloading', percent: 12 })
  await vi.advanceTimersByTimeAsync(2000)
  expect(now()).toMatchObject({ state: 'error', message: expect.stringContaining('connection was lost'), version: '0.3.0' })
  expect(updater.closed).toBe(1)
})

test.each(['darwin', 'win32'])('%s: a check that gets no answer ends after a minute, and the next one finds the update', async (platform) => {
  updater.silent = true
  const begun = begin(platform)
  await vi.advanceTimersByTimeAsync(59_000)
  expect(now().state).toMatch(/idle|checking/)
  await vi.advanceTimersByTimeAsync(1_000)
  await begun
  expect(now()).toMatchObject({ state: 'error', message: 'The connection was lost' })
  updater.silent = false
  await ask('check')
  expect(now()).toMatchObject({ version: '0.3.0' })
})

test('Later: quiet, until the user wants it', async () => {
  await begin('win32')
  await ask('later')
  expect(now()).toMatchObject({ state: 'available', quiet: true })
  await ask('check')
  expect(now()).toMatchObject({ state: 'available', quiet: true })
  await ask('download')
  updater.on['update-downloaded']({ version: '0.3.0' })
  expect(now().quiet).toBeUndefined()
})

test.skipIf(process.platform === 'win32')('a Mac gets it by itself, and leaves the swap to the script as it closes', async () => {
  const m = memory()
  await begin('darwin', { memory: m })
  expect(now().state).toBe('available')
  await ask('download')
  await vi.waitFor(() => expect(now()).toMatchObject({ state: 'ready', version: '0.3.0' }))
  expect(updater.downloads).toBe(0) // the updater itself takes no dmg
  it.elsewhere = true
  await expect(ask('install')).rejects.toThrow('Another user')
  expect(it.swaps).toEqual([])
  it.elsewhere = false
  await ask('install')
  expect(it.swaps).toMatchObject([{ bundle: '/Applications/KapeCut.app', beside: '/tmp' }])
  expect(m.trying).toHaveBeenCalledWith('0.3.0')
  expect([it.quit, updater.installs]).toEqual([1, 0])
})

test('a Mac where it cannot, or where it just failed, is told why and keeps the line for Terminal', async () => {
  it.why = 'Your account may not.'
  await begin('darwin')
  expect(now()).toMatchObject({ state: 'out', why: 'Your account may not.' })
  await ask('download')
  expect(now().state).toBe('out')
  it.why = undefined
  await begin('darwin', { memory: memory({ failed: '0.3.0' }) })
  expect(now()).toMatchObject({ state: 'out', why: expect.stringContaining('could not put the new version') })
  await begin('darwin')
  it.lay = () => Promise.reject(new Error('There is not enough room on the disk.'))
  await ask('download')
  await vi.waitFor(() => expect(now()).toMatchObject({ state: 'error', byLine: true, version: '0.3.0' }))
})
