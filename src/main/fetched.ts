import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { lstat, mkdir, readdir, rm, statfs } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { move } from './owned-writes'

// What KapeCut fetches once and then keeps (ADR 0020): the video tools (#121) and what hears speech (#120). Fixed files, each checked by its
// hash, made whole beside their place and moved in last. Who needs them waits for ready().

/** One file to fetch. addresses: the same file at each, the next one is asked when one fails. sha256: of the whole file. */
export type Fixed = { name: string; addresses: string[]; bytes: number; sha256: string }

/** offline: no address could be reached. full: no room on the disk. blocked: this computer does not let them be kept or run. failed: what came is not the file. */
export type Trouble = 'offline' | 'full' | 'blocked' | 'failed'
/** done: 0 to 1, never back. stopped: by the user. */
export type FetchState = { kind: 'ready' } | { kind: 'missing' } | { kind: 'getting'; done: number } | { kind: 'stopped' } | { kind: 'problem'; why: Trouble }

const MARGIN = 100 * 2 ** 20 // bytes left free on the disk
const QUIET = 30_000 // ms without a byte: the connection is gone
const WAITS = [1000, 3000, 10_000, 20_000, 30_000] // ms before each more try of a download that goes on where it was; from the first again once more of it came

/** Not the file it should be, or none at all. */
export class Unfit extends Error {}
/** This computer refuses it. */
export class Refused extends Error {}

const hashing = async (file: string) => {
  const hash = createHash('sha256')
  await pipeline(createReadStream(file, { highWaterMark: 2 ** 20 }), async (from: AsyncIterable<Buffer>) => {
    for await (const data of from) hash.update(data)
  })
  return hash
}
export const hashOf = async (file: string) => (await hashing(file)).digest('hex')

function troubleOf(e: unknown): Trouble {
  const { code, message } = e as NodeJS.ErrnoException
  if (code === 'ENOSPC' || /no space left|not enough space|disk full/i.test(message)) return 'full'
  if (e instanceof Refused || ['EACCES', 'EPERM', 'EROFS'].includes(code ?? '')) return 'blocked'
  return e instanceof Unfit ? 'failed' : 'offline'
}

export type Net = { fetch: typeof fetch; online: () => boolean; room?: () => Promise<number>; quiet?: number; waits?: number[] }

/**
 * dir: where they are kept. called: for the log. files: undefined where there are none for this computer. space: bytes they take once whole.
 * tell: every change, for the page. goesOn: half a file stays after a stop or a lost connection, and the next try begins there.
 * It then also tries again by itself, as a large file on a line that drops now and then would never come whole.
 * own: nothing need be fetched. whole: the folder holds just what it should. use: ours are used from now on. gone: ours are not there; cleared
 * says that the place is free. make: turns the files in `from` into what is kept, in `to`.
 */
export function fetched(o: Net & {
  dir: string
  called: string
  files: Fixed[] | undefined
  space: number
  tell: (state: FetchState) => void
  goesOn?: boolean
  own?: () => Promise<boolean>
  whole: (folder: string) => Promise<boolean>
  use?: () => void
  gone?: (cleared: boolean) => void
  make: (from: string, to: string, stop: AbortSignal) => Promise<void>
}) {
  const { dir } = o
  const files = o.files ?? []
  const total = files.reduce((sum, f) => sum + f.bytes, 0)
  const half = `${basename(dir)}-new-`
  let state: FetchState = { kind: 'missing' }
  let job: { stop: AbortController; ended: Promise<void> } | undefined
  let looking: Promise<void> | undefined
  const waiting = new Set<() => void>()
  let wanted = 0 // how many wait for the look, to fetch after it
  let stops = 0

  const set = (next: FetchState) => {
    state = next
    o.tell(state)
    if (state.kind === 'ready') (waiting.forEach((go) => go()), waiting.clear())
  }
  const use = () => (o.use?.(), set({ kind: 'ready' }))
  const clear = (path: string) => rm(path, { recursive: true, force: true, maxRetries: 5 })
  const sizeOf = async (path: string) => ((s) => (s?.isFile() ? s.size : 0))(await lstat(path).catch(() => null))

  /** on: bytes that are there. */
  async function load(file: Fixed, address: string, to: string, stop: AbortSignal, on: (bytes: number) => void) {
    const silent = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const heard = () => (clearTimeout(timer), (timer = setTimeout(() => silent.abort(), o.quiet ?? QUIET)))
    const signal = AbortSignal.any([stop, silent.signal])
    let got = o.goesOn ? await sizeOf(to) : 0
    if (got > file.bytes) got = 0
    let hash = got ? await hashing(to) : createHash('sha256')
    stop.throwIfAborted()
    heard()
    try {
      if (got < file.bytes) {
        const res = await o.fetch(address, { signal, ...(got && { headers: { range: `bytes=${got}-` } }) })
        if (!res.ok || !res.body) throw new Unfit(`${address} answered ${res.status}`)
        // An address that knows no pieces sends all of it again.
        if (got && !(res.status === 206 && res.headers.get('content-range')?.startsWith(`bytes ${got}-`))) (got = 0), (hash = createHash('sha256'))
        on(got)
        await pipeline(
          res.body as unknown as AsyncIterable<Uint8Array>,
          async function* (from: AsyncIterable<Uint8Array>) {
            for await (const data of from) {
              heard()
              if ((got += data.length) > file.bytes) throw new Unfit(`${address} sent too much`)
              hash.update(data)
              on(got)
              yield data
            }
          },
          createWriteStream(to, { flags: got ? 'a' : 'w' }),
          { signal },
        )
      }
      if (hash.digest('hex') !== file.sha256) throw new Unfit(`${address} sent another file`)
    } catch (e) {
      if (e instanceof Unfit) await rm(to, { force: true })
      throw e
    } finally {
      clearTimeout(timer)
    }
  }

  /** The folder to work in, once what a KapeCut that was killed left is cleared, or taken over to go on with. One that still runs may be at work on its own. */
  async function place(home: string) {
    const own = join(home, half + process.pid)
    if (!o.goesOn) await clear(own)
    for (const name of await readdir(home)) {
      const pid = name.startsWith(half) ? Number(name.slice(half.length)) : 0
      if (!pid || pid === process.pid || isAlive(pid)) continue
      if (o.goesOn && !(await lstat(own).catch(() => null))) await move(join(home, name), own)
      else await clear(join(home, name))
    }
    return own
  }

  async function get(stop: AbortSignal) {
    const home = dirname(dir)
    await mkdir(home, { recursive: true })
    const tmp = await place(home)
    const there = (await Promise.all(files.map((f) => sizeOf(join(tmp, f.name))))).reduce((a, b) => a + b, 0)
    const free = await (o.room ?? (async () => ((s) => s.bavail * s.bsize)(await statfs(home))))()
    if (free < total - there + o.space + MARGIN) throw Object.assign(new Error('no room'), { code: 'ENOSPC' })
    if (!o.online()) throw new Error('no internet')
    const made = join(tmp, 'made')
    let stays = false
    try {
      await clear(made)
      await mkdir(made, { recursive: true })
      let shown = 0
      let before = 0
      for (const file of files) {
        let first: unknown
        let done = false
        let most = 0 // bytes of it that came
        const waits = o.goesOn ? (o.waits ?? WAITS) : []
        for (let tries = 0; !done; tries++) {
          const had = most
          first = undefined
          for (const address of file.addresses) {
            try {
              await load(file, address, join(tmp, file.name), stop, (bytes) => {
                most = Math.max(most, bytes)
                const part = Math.floor((100 * (before + bytes)) / total) / 100
                if (part > shown) set({ kind: 'getting', done: (shown = part) })
              })
              done = true
              break
            } catch (e) {
              if (stop.aborted || ['full', 'blocked'].includes(troubleOf(e))) throw e
              console.error(`[kapecut] ${o.called} did not come from one address:`, e instanceof Error ? e.message : e)
              if (!(first instanceof Unfit)) first = e // one that answered says more than one that did not
            }
          }
          if (done) break
          if (most > had) tries = 0
          // With nothing of it here at all, it is no line that drops: the user hears so within seconds.
          if (first instanceof Unfit || !o.online() || tries >= (most ? waits.length : Math.min(2, waits.length))) throw first
          await new Promise<void>((go) => {
            const on = () => (clearTimeout(timer), stop.removeEventListener('abort', on), go())
            const timer = setTimeout(on, waits[tries])
            stop.addEventListener('abort', on, { once: true })
          })
          stop.throwIfAborted()
        }
        before += file.bytes
      }
      await o.make(tmp, made, stop)
      stop.throwIfAborted()
      // Another KapeCut may have been quicker.
      if (await o.whole(dir)) return
      await clear(dir)
      // A virus scanner on Windows holds new programs of this size for longer than the second move() waits.
      for (let i = 0; ; i++) {
        try {
          await move(made, dir)
          break
        } catch (e) {
          if (i >= 20 || stop.aborted || process.platform !== 'win32' || troubleOf(e) !== 'blocked') throw e
        }
      }
    } catch (e) {
      stays = !!o.goesOn && (stop.aborted || troubleOf(e) === 'offline')
      throw e
    } finally {
      await (stays ? clear(made) : clear(tmp)).catch((e) => console.error(`[kapecut] Half of it stays (${o.called}):`, e)) // the next try clears it
    }
  }

  /** Which ones there are. Fetches nothing. Again after an install, or when they are gone. */
  const look = () =>
    (looking = (async () => {
      if (job) return
      if (!o.files || (await o.own?.())) return set({ kind: 'ready' })
      if (await o.whole(dir)) return use()
      // One that is not what it should be goes.
      o.gone?.(await clear(dir).then(() => true, () => false))
      if (state.kind === 'ready') set({ kind: 'missing' }) // else what the last try came to stays said
    })())

  /** Fetches them unless they are there or on their way. A stop, or a signal that gives up, also holds while it still looks: that can take seconds. */
  async function begin(signal?: AbortSignal) {
    const before = stops
    wanted++
    await (looking ?? look()).finally(() => wanted--)
    if (job || state.kind === 'ready' || stops !== before || signal?.aborted) return
    const stop = new AbortController()
    set({ kind: 'getting', done: 0 })
    const ended = get(stop.signal).then(
      () => ((job = undefined), use()),
      (e) => {
        job = undefined
        if (stop.signal.aborted) return set({ kind: 'stopped' })
        console.error(`[kapecut] ${o.called} could not be fetched:`, e instanceof Error ? e.message : e)
        set({ kind: 'problem', why: troubleOf(e) })
      },
    )
    job = { stop, ended }
  }

  return {
    look,
    begin: () => begin(),
    state: () => state,
    /** Resolves once they can be used, and has them fetched when they are not there. Trouble does not end the wait: the user tries again. signal: gives up. */
    async ready(signal?: AbortSignal) {
      if (signal?.aborted) throw new Error('Stopped')
      await begin(signal)
      if (state.kind === 'ready') return
      await new Promise<void>((done, fail) => {
        const gone = () => (waiting.delete(go), fail(new Error('Stopped')))
        const go = () => (signal?.removeEventListener('abort', gone), done())
        if (signal?.aborted) return gone()
        waiting.add(go)
        signal?.addEventListener('abort', gone, { once: true })
      })
    },
    busy: () => !!job,
    /** Resolves once nothing half is left, or only what the next try goes on with. */
    async stop() {
      stops++
      if (wanted && !job && state.kind !== 'ready') set({ kind: 'stopped' })
      job?.stop.abort()
      await job?.ended
    },
  }
}
export type Fetched = ReturnType<typeof fetched>

function isAlive(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}
