import { execFile } from 'node:child_process'
import { chmod, copyFile, lstat, readdir } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { fetched, hashOf, Refused, Unfit, type FetchState, type Net } from './fetched'
import { ffmpegNewEnough, ffmpegVersion, findOnPath } from './setup-checks'

// The video tools (#121, ADR 0020): ffmpeg and ffprobe. The user's own when they can do what KapeCut needs; else one fixed build,
// fetched once into KapeCut's own folder and put first on PATH, for KapeCut and the programs it starts only. Everything that runs
// ffmpeg finds it by name, so nothing else has to know. How they are fetched: fetched.ts.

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
 * why this one, in ADR 0020. A new version: change VERSION and every number here, the notice in resources/licences and LICENSE.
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
  filters: ['scale', 'format', 'fps', 'select', 'setpts', 'setsar', 'setparams', 'yadif', 'lut3d', 'tile', 'aresample', 'aformat', 'pan', 'adelay', 'amix', 'apad', 'atrim', 'asetpts', 'aeval', 'volume'],
  bsfs: ['h264_metadata'],
}
/** Whether a list ffmpeg prints names them all: flags, then the name, then words; a bsf has its name alone. */
export function hasAll(list: string, names: string[]) {
  const has = new Set(list.split('\n').flatMap((line) => line.trim().split(/\s+/).slice(0, 2)))
  return names.every((n) => has.has(n))
}

export type ToolsState = FetchState

type Env = Record<string, string | undefined>
const EXE = process.platform === 'win32' ? '.exe' : ''

const out = (program: string, args: string[], env: Env) =>
  new Promise<string | null>((done) => execFile(program, args, { windowsHide: true, timeout: 60_000, maxBuffer: 2 ** 24, env: env as NodeJS.ProcessEnv }, (e, said) => done(e ? null : said)))

/**
 * dir: where ours are kept. source: undefined where there is no build of ours (Linux): the Setup window's then. licences: the folder
 * whose files go beside them. tell: every change, for the page. works: runs a program once to see that this computer allows it.
 */
export function videoTools(o: Net & {
  dir: string
  source: Source | undefined
  licences: string
  tell: (state: ToolsState) => void
  /** Whose PATH they go on: this process's. */
  env?: Env
  works?: (program: string) => Promise<boolean>
  /** Tests: as if the user had none. */
  ignoreOwn?: boolean
}) {
  const { dir, source } = o
  const env = o.env ?? process.env
  const works = o.works ?? (async (program) => (await out(program, ['-version'], env)) !== null)
  const others = () => (env.PATH ?? '').split(delimiter).filter((d) => d && d !== dir)
  const first = () => void (env.PATH = [dir, ...others()].join(delimiter))
  let failed = false // the user's own, at real work
  let trouble: (() => void) | undefined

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
  /** The two programs out of the archive, by name and nothing else, with the tar every Mac and Windows 10 has. */
  const unpack = (cwd: string, to: string, stop: AbortSignal) => {
    const tar = process.platform === 'win32' ? join(env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : '/usr/bin/tar'
    return new Promise<void>((done, fail) =>
      execFile(tar, ['-xf', 'archive', '-C', to, ...TOOLS.map((t) => t + EXE)], { cwd, windowsHide: true, signal: stop }, (e, _out, said) => (e ? fail(new Unfit(`tar: ${said.trim() || e.message}`)) : done())),
    )
  }

  const tools = fetched({
    ...o,
    tell: (state) => (o.tell(state), (state.kind === 'problem' || state.kind === 'stopped') && trouble?.()),
    called: 'The video tools',
    files: source && [{ name: 'archive', addresses: source.addresses, bytes: source.bytes, sha256: source.sha256 }],
    space: source?.unpacked ?? 0,
    whole,
    own: async () => {
      if (failed || (await whole(dir))) return false // once ours are here they stay in use: the user's own was not good enough
      const PATH = others().join(delimiter)
      const will = await ownWill({ ...env, PATH })
      if (will) env.PATH = PATH
      return will
    },
    use: first,
    // The folder is on PATH before anything is in it: an Agent started meanwhile finds them as they land.
    gone: (cleared) => (cleared ? first() : void (env.PATH = others().join(delimiter))),
    async make(from, to, stop) {
      await unpack(from, to, stop)
      if (!(await whole(to))) throw new Unfit('a program in the archive is another one')
      for (const t of TOOLS) {
        await chmod(join(to, t + EXE), 0o755)
        if (!(await works(join(to, t + EXE)))) throw new Refused(`${t} may not run here`)
      }
      for (const f of await readdir(o.licences, { withFileTypes: true })) if (f.isFile()) await copyFile(join(o.licences, f.name), join(to, f.name))
    },
  })
  return {
    ...tools,
    /** The user's own did not do real work, though its lists name all: ours from now on. Resolves with whether they are there and were not in use before, so that a second try is worth it. */
    async instead(signal: AbortSignal) {
      if (!source || failed || env.PATH?.split(delimiter)[0] === dir) return false
      failed = true
      const quit = new AbortController()
      trouble = () => quit.abort()
      try {
        await tools.look()
        await tools.ready(AbortSignal.any([signal, quit.signal]))
        return true
      } catch {
        // Not to be had now: the user's own goes on with all it can do.
        failed = false
        await tools.look()
        return false
      } finally {
        trouble = undefined
      }
    },
  }
}
export type VideoTools = ReturnType<typeof videoTools>
