import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { chmod, copyFile, lstat, mkdir, readdir, rm, statfs } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { move } from './owned-writes'
import { ffmpegNewEnough, ffmpegVersion, findOnPath } from './setup-checks'

// The video tools (#121, ADR 0019): ffmpeg and ffprobe. The user's own when they can do what KapeCut needs; else one fixed build,
// fetched once into KapeCut's own folder and put first on PATH, for KapeCut and the programs it starts only. Everything that runs
// ffmpeg finds it by name, so nothing else has to know. Who needs them waits for ready().

const TOOLS = ['ffmpeg', 'ffprobe'] as const
type Tool = (typeof TOOLS)[number]

/** One build. Every hash is a SHA-256: of the archive, and of each program in it, checked again on every launch. */
export type Source = {
  version: string
  /** The same file at each: the next one is asked when one fails. */
  addresses: string[]
  bytes: number
  /** Bytes of both programs. */
  unpacked: number
  sha256: string
  files: Record<Tool, string>
}

const VERSION = '8.1.4-1'
const named = (file: string, folder: string) => {
  const name = `jellyfin-ffmpeg_${VERSION}_portable_${file}`
  return [`https://github.com/jellyfin/jellyfin-ffmpeg/releases/download/v${VERSION}/${name}`, `https://repo.jellyfin.org/files/ffmpeg/${folder}/${name}`]
}
/**
 * FFmpeg as the Jellyfin project builds it, for its own players: a GPL build whose source is at the same tag. Read on 2026-12-29, with
 * why this one, in ADR 0019. A new version: change VERSION and every number here, the notice in resources/licences and LICENSE.
 */
export const SOURCES: Record<'darwin-arm64' | 'darwin-x64' | 'win32-x64', Source> = {
  'darwin-arm64': {
    version: VERSION,
    addresses: named('macarm64-gpl.tar.xz', `macos/8.x/${VERSION}/arm64`),
    bytes: 33_180_796,
    unpacked: 115_396_528,
    sha256: '351dd6c83ddf1645faf00e837160ee8f63f64b34722baf593aa10c84c6471d7f',
    files: { ffmpeg: 'b60a26e86ebe86d1e0d1a7857fc184556c74fe22016b7980bd48503baa7a15d5', ffprobe: 'c213b83c40d9d480ac92e223bb68d25965b60c4f0ea4e7ccd4fa9a9efe1367ef' },
  },
  'darwin-x64': {
    version: VERSION,
    addresses: named('mac64-gpl.tar.xz', `macos/8.x/${VERSION}/x86_64`),
    bytes: 38_470_812,
    unpacked: 158_514_304,
    sha256: 'e91cdda8946919856b37df984298dedd7ef5ee41ab1f763236179af131e23cb5',
    files: { ffmpeg: 'fd94670cbb9e813b4ec8db4fcd0cab6e9e810817a486fc0f2525c198e0fb00e5', ffprobe: '2ab950840d6c0ee816999fc6119554533e461537521e79d9b7a2af2e73f65e09' },
  },
  'win32-x64': {
    version: VERSION,
    addresses: named('win64-clang-gpl.zip', `windows/8.x/${VERSION}/win64`),
    bytes: 69_315_198,
    unpacked: 187_803_136,
    sha256: 'df860b3624794a7b96ceed0010d5929a5a9074172a0ba1d81ba32ee172ba7439',
    files: { ffmpeg: '95a3bbd2a0d0ecfbdbfdc82ab09123b4a9381e1493f10c3fec6741303427b55d', ffprobe: '3114faa8d909670afebcbb8e321ded76975976a67a6e755547f819cee08686b4' },
  },
}
export const sourceFor = (platform: string = process.platform, arch: string = process.arch): Source | undefined => (SOURCES as Record<string, Source>)[`${platform}-${arch}`]

/** Where their licence and source code are, for Settings. */
export const ABOUT = { licence: 'https://www.gnu.org/licenses/gpl-3.0.html', source: `https://github.com/jellyfin/jellyfin-ffmpeg/tree/v${VERSION}` }

/** What KapeCut asks of ffmpeg, by the list each is in: convert.ts, footage.ts, mix.ts, reference.ts, save-template.ts, study/, and the contact sheet of SKILL.md (tile). */
export const NEEDS = {
  encoders: ['libx264', 'aac', 'flac', 'mjpeg', 'png'],
  decoders: ['h264', 'hevc', 'prores', 'vp8', 'vp9', 'mpeg2video', 'mpeg4', 'mjpeg', 'png', 'aac', 'mp3', 'opus', 'flac', 'pcm_s16le'],
  filters: ['scale', 'format', 'fps', 'select', 'setpts', 'setsar', 'setparams', 'yadif', 'lut3d', 'tile', 'aresample', 'pan', 'adelay', 'amix', 'apad', 'atrim', 'asetpts', 'aeval', 'volume'],
  bsfs: ['h264_metadata'],
}
/** Whether a list ffmpeg prints names them all: flags, then the name, then words; a bsf has its name alone. */
export function hasAll(list: string, names: string[]) {
  const has = new Set(list.split('\n').flatMap((line) => line.trim().split(/\s+/).slice(0, 2)))
  return names.every((n) => has.has(n))
}

/** offline: no address could be reached. full: no room on the disk. blocked: this computer does not let them be kept or run. failed: what came is not the file. */
export type Trouble = 'offline' | 'full' | 'blocked' | 'failed'
/** done: 0 to 1, never back. stopped: by the user. */
export type ToolsState = { kind: 'ready' } | { kind: 'missing' } | { kind: 'getting'; done: number } | { kind: 'stopped' } | { kind: 'problem'; why: Trouble }

type Env = Record<string, string | undefined>
const EXE = process.platform === 'win32' ? '.exe' : ''
const MARGIN = 100 * 2 ** 20 // bytes left free on the disk
const QUIET = 30_000 // ms without a byte: the connection is gone

/** Not the file it should be, or none at all. */
class Unfit extends Error {}
/** This computer refuses it. */
class Refused extends Error {}

const out = (program: string, args: string[], env: Env) =>
  new Promise<string | null>((done) => execFile(program, args, { windowsHide: true, timeout: 60_000, maxBuffer: 2 ** 24, env: env as NodeJS.ProcessEnv }, (e, said) => done(e ? null : said)))

async function hashOf(file: string) {
  const hash = createHash('sha256')
  await pipeline(createReadStream(file, { highWaterMark: 2 ** 20 }), hash)
  return hash.digest('hex')
}

function troubleOf(e: unknown): Trouble {
  const { code, message } = e as NodeJS.ErrnoException
  if (code === 'ENOSPC' || /no space left|not enough space|disk full/i.test(message)) return 'full'
  if (e instanceof Refused || ['EACCES', 'EPERM', 'EROFS'].includes(code ?? '')) return 'blocked'
  return e instanceof Unfit ? 'failed' : 'offline'
}

/**
 * dir: where ours are kept. source: undefined where there is no build of ours (Linux): the Setup window's then. licences: the folder
 * whose files go beside them. tell: every change, for the page. works: runs a program once to see that this computer allows it.
 */
export function videoTools(o: {
  dir: string
  source: Source | undefined
  licences: string
  fetch: typeof fetch
  online: () => boolean
  tell: (state: ToolsState) => void
  /** Whose PATH they go on: this process's. */
  env?: Env
  room?: () => Promise<number>
  works?: (program: string) => Promise<boolean>
  quiet?: number
  /** Tests: as if the user had none. */
  ignoreOwn?: boolean
}) {
  const { dir, source } = o
  const env = o.env ?? process.env
  const works = o.works ?? (async (program) => (await out(program, ['-version'], env)) !== null)
  let state: ToolsState = { kind: 'missing' }
  let job: { stop: AbortController; ended: Promise<void> } | undefined
  let looking: Promise<void> | undefined
  const waiting = new Set<() => void>()

  const set = (next: ToolsState) => {
    state = next
    o.tell(state)
    if (state.kind === 'ready') (waiting.forEach((go) => go()), waiting.clear())
  }
  const others = () => (env.PATH ?? '').split(delimiter).filter((d) => d && d !== dir)
  const use = () => ((env.PATH = [dir, ...others()].join(delimiter)), set({ kind: 'ready' }))

  /** The user's own can do all of it. env: without ours on PATH. */
  const ownWill = async (env: Env) => {
    const [ffmpeg, ffprobe] = o.ignoreOwn ? [] : TOOLS.map((t) => findOnPath(t, env))
    if (!ffmpeg || !ffprobe) return false
    const lists = Object.entries(NEEDS)
    const [version, probe, ...said] = await Promise.all([out(ffmpeg, ['-version'], env), out(ffprobe, ['-version'], env), ...lists.map(([list]) => out(ffmpeg, ['-hide_banner', `-${list}`], env))])
    return probe !== null && ffmpegNewEnough(ffmpegVersion(version ?? '') ?? '') && lists.every(([, names], i) => hasAll(said[i] ?? '', names))
  }
  /** Both programs are in the folder, each the very file it should be. */
  const whole = async (folder: string) => {
    for (const t of TOOLS) {
      const file = join(folder, t + EXE)
      if (!(await lstat(file).catch(() => null))?.isFile() || (await hashOf(file).catch(() => '')) !== source!.files[t]) return false
    }
    return true
  }

  async function load(address: string, to: string, stop: AbortSignal, on: (bytes: number) => void) {
    const silent = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const heard = () => (clearTimeout(timer), (timer = setTimeout(() => silent.abort(), o.quiet ?? QUIET)))
    const signal = AbortSignal.any([stop, silent.signal])
    heard()
    try {
      const res = await o.fetch(address, { signal })
      if (!res.ok || !res.body) throw new Unfit(`${address} answered ${res.status}`)
      const hash = createHash('sha256')
      let got = 0
      await pipeline(
        res.body as unknown as AsyncIterable<Uint8Array>,
        async function* (from: AsyncIterable<Uint8Array>) {
          for await (const data of from) {
            heard()
            if ((got += data.length) > source!.bytes) throw new Unfit(`${address} sent too much`)
            hash.update(data)
            on(got)
            yield data
          }
        },
        createWriteStream(to),
        { signal },
      )
      if (hash.digest('hex') !== source!.sha256) throw new Unfit(`${address} sent another file`)
    } finally {
      clearTimeout(timer)
    }
  }

  /** The two programs out of the archive, by name and nothing else, with the tar every Mac and Windows 10 has. */
  const unpack = (cwd: string, stop: AbortSignal) => {
    const tar = process.platform === 'win32' ? join(env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : '/usr/bin/tar'
    return new Promise<void>((done, fail) =>
      execFile(tar, ['-xf', 'archive', '-C', 'tools', ...TOOLS.map((t) => t + EXE)], { cwd, windowsHide: true, signal: stop }, (e, _out, said) => (e ? fail(new Unfit(`tar: ${said.trim() || e.message}`)) : done())),
    )
  }

  async function get(stop: AbortSignal) {
    const home = dirname(dir)
    await mkdir(home, { recursive: true })
    // Left by a KapeCut that was killed half way. One that still runs may be at work on its own.
    for (const name of await readdir(home)) {
      const pid = Number(/^video-tools-new-(\d+)$/.exec(name)?.[1])
      if (pid && (pid === process.pid || !isAlive(pid))) await rm(join(home, name), { recursive: true, force: true, maxRetries: 5 })
    }
    const free = await (o.room ?? (async () => ((s) => s.bavail * s.bsize)(await statfs(home))))()
    if (free < source!.bytes + source!.unpacked + MARGIN) throw Object.assign(new Error('no room'), { code: 'ENOSPC' })
    if (!o.online()) throw new Error('no internet')
    const tmp = join(home, `video-tools-new-${process.pid}`)
    const made = join(tmp, 'tools')
    try {
      await mkdir(made, { recursive: true })
      let shown = 0
      let first: unknown
      let done = false
      for (const address of source!.addresses) {
        try {
          await load(address, join(tmp, 'archive'), stop, (bytes) => {
            const part = Math.floor((100 * bytes) / source!.bytes) / 100
            if (part > shown) set({ kind: 'getting', done: (shown = part) })
          })
          done = true
          break
        } catch (e) {
          if (stop.aborted || ['full', 'blocked'].includes(troubleOf(e))) throw e
          console.error('[kapecut] The video tools did not come from one address:', e instanceof Error ? e.message : e)
          if (!(first instanceof Unfit)) first = e // one that answered says more than one that did not
        }
      }
      if (!done) throw first
      await unpack(tmp, stop)
      if (!(await whole(made))) throw new Unfit('a program in the archive is another one')
      for (const t of TOOLS) {
        await chmod(join(made, t + EXE), 0o755)
        if (!(await works(join(made, t + EXE)))) throw new Refused(`${t} may not run here`)
      }
      for (const name of await readdir(o.licences)) await copyFile(join(o.licences, name), join(made, name))
      stop.throwIfAborted()
      // Another KapeCut may have been quicker.
      if (await whole(dir)) return
      await rm(dir, { recursive: true, force: true, maxRetries: 5 })
      await move(made, dir)
    } finally {
      await rm(tmp, { recursive: true, force: true, maxRetries: 5 }).catch((e) => console.error('[kapecut] Half of the video tools stays:', e)) // the next try clears it
    }
  }

  /** Which ones there are. Fetches nothing. Again after an install, or when they are gone. */
  const look = () =>
    (looking = (async () => {
      if (job) return
      const PATH = others().join(delimiter)
      if (!source || (await ownWill({ ...env, PATH }))) return (env.PATH = PATH), set({ kind: 'ready' })
      if (await whole(dir)) return use()
      // One that is not what it should be goes. The folder is on PATH before anything is in it: an Agent started meanwhile finds them as they land.
      const gone = await rm(dir, { recursive: true, force: true, maxRetries: 5 }).then(() => true, () => false)
      env.PATH = gone ? [dir, ...others()].join(delimiter) : PATH
      if (state.kind === 'ready') set({ kind: 'missing' }) // else what the last try came to stays said
    })())

  /** Fetches them unless they are there or on their way. */
  async function begin() {
    await (looking ?? look())
    if (job || state.kind === 'ready') return
    const stop = new AbortController()
    set({ kind: 'getting', done: 0 })
    const ended = get(stop.signal).then(
      () => ((job = undefined), use()),
      (e) => {
        job = undefined
        if (stop.signal.aborted) return set({ kind: 'stopped' })
        console.error('[kapecut] The video tools could not be fetched:', e instanceof Error ? e.message : e)
        set({ kind: 'problem', why: troubleOf(e) })
      },
    )
    job = { stop, ended }
  }

  return {
    look,
    begin,
    state: () => state,
    /** Resolves once they can be used, and has them fetched when they are not there. Trouble does not end the wait: the user tries again. signal: gives up. */
    async ready(signal?: AbortSignal) {
      if (signal?.aborted) throw new Error('Stopped')
      await begin()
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
    /** Resolves once nothing half is left. */
    async stop() {
      job?.stop.abort()
      await job?.ended
    },
  }
}
export type VideoTools = ReturnType<typeof videoTools>

function isAlive(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}
