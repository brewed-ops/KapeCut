import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { standInTools } from './stand-in-tools'
import { hasAll, NEEDS, SOURCES, videoTools, type ToolsState } from './video-tools'

const WIN = process.platform === 'win32'
const EXE = WIN ? '.exe' : ''
let root: string
let server: Awaited<ReturnType<typeof standInTools>>
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'kapecut-tools-'))
  server = await standInTools(root)
})
afterEach(async () => {
  await server.close()
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
})

/** The tools of a computer whose PATH is `bin`, empty until a test puts something there. */
function computer(more: Partial<Parameters<typeof videoTools>[0]> = {}) {
  const bin = join(root, 'bin')
  mkdirSync(bin, { recursive: true })
  const dir = join(root, 'data', 'video-tools')
  const env: Record<string, string | undefined> = { ...process.env, PATH: bin }
  delete env.Path
  const told: ToolsState[] = []
  // A stand-in is a script, which Windows does not run as an .exe.
  const tools = videoTools({ dir, source: server.source, licences: resolve('resources/licences'), fetch, online: () => true, tell: (s) => told.push(s), env, ...(WIN && { works: async () => true }), ...more })
  return { bin, dir, env, told, tools, left: () => (existsSync(join(root, 'data')) ? readdirSync(join(root, 'data')) : []) }
}
/** An ffmpeg of the user's own. lacks: names it does not list. */
const own = (bin: string, version = '7.1', lacks: string[] = []) => {
  const lists = Object.entries(NEEDS).map(([list, names]) => `-${list}) echo "${names.filter((n) => !lacks.includes(n)).map((n) => ` V....D ${n} words`).join('\n')}" ;;`)
  writeFileSync(join(bin, 'ffmpeg'), `#!/bin/sh\nfor last; do :; done\ncase "$last" in\n-version) echo "ffmpeg version ${version} Copyright" ;;\n${lists.join('\n')}\nesac\n`)
  writeFileSync(join(bin, 'ffprobe'), '#!/bin/sh\necho "ffprobe version 7.1"\n')
  for (const f of ['ffmpeg', 'ffprobe']) chmodSync(join(bin, f), 0o755)
}
const until = (what: () => boolean) => vi.waitFor(() => expect(what()).toBe(true), { timeout: 10_000, interval: 10 })

test('with none on the computer they are fetched, checked, put in the folder with their licence, and first on PATH', async () => {
  const { tools, dir, env, told, left, bin } = computer()
  await tools.look()
  expect(tools.state()).toEqual({ kind: 'missing' })
  expect(server.asked).toEqual([]) // nothing is fetched before somebody needs them
  await tools.ready()
  expect(tools.state()).toEqual({ kind: 'ready' })
  expect(env.PATH).toBe(dir + delimiter + bin)
  expect(readdirSync(dir).sort()).toEqual(['FFMPEG.txt', 'GPL-3.0.txt', `ffmpeg${EXE}`, `ffprobe${EXE}`])
  expect(readFileSync(join(dir, 'GPL-3.0.txt'), 'utf8')).toContain('GNU GENERAL PUBLIC LICENSE')
  if (!WIN) expect(statSync(join(dir, 'ffmpeg')).mode & 0o111).toBe(0o111)
  expect(left()).toEqual(['video-tools']) // no archive, no half
  const parts = told.flatMap((s) => (s.kind === 'getting' ? [s.done] : []))
  expect(parts.length).toBeGreaterThan(1)
  expect(parts).toEqual([...parts].sort((a, b) => a - b))
})

test('the next launch uses what is there, without the internet', async () => {
  await computer().tools.ready()
  const { tools, env, dir } = computer({ online: () => false })
  await tools.look()
  expect(tools.state()).toEqual({ kind: 'ready' })
  expect(env.PATH!.startsWith(dir + delimiter)).toBe(true)
  expect(server.asked).toHaveLength(1)
})

test('a file that was changed since is never used: they are fetched again', async () => {
  const first = computer()
  await first.tools.ready()
  writeFileSync(join(first.dir, `ffmpeg${EXE}`), 'something else')
  const { tools, env, bin, dir } = computer()
  await tools.look()
  expect([tools.state().kind, env.PATH, existsSync(dir)]).toEqual(['missing', dir + delimiter + bin, false]) // the changed one is gone, the place is kept
  await tools.ready()
  expect(readFileSync(join(dir, `ffmpeg${EXE}`), 'utf8')).toContain('stand-in')
})

test.skipIf(WIN)("the user's own wins when it is new enough and has all; too old or without an encoder it does not", async () => {
  for (const [version, lacks, kind] of [['7.1', [], 'ready'], ['4.4', [], 'ready'], ['4.2', [], 'missing'], ['7.1', ['libx264'], 'missing'], ['7.1', ['lut3d'], 'missing'], ['7.1', ['hevc'], 'missing']] as const) {
    const { tools, env, bin, dir } = computer()
    own(bin, version, [...lacks])
    await tools.look()
    expect([version, lacks, tools.state().kind]).toEqual([version, lacks, kind])
    expect(env.PATH).toBe(kind === 'ready' ? bin : dir + delimiter + bin)
  }
  const { tools, bin } = computer()
  own(bin)
  rmSync(join(bin, 'ffprobe'))
  await tools.look()
  expect(tools.state().kind).toBe('missing')
})

test.skipIf(WIN)("the user's own failed at real work: ours from then on, also at the next launch; not to be had, its own stays", async () => {
  const signal = new AbortController().signal
  const { tools, env, bin, dir } = computer()
  own(bin)
  await tools.ready()
  expect(env.PATH).toBe(bin)
  server.set('gone')
  expect(await tools.instead(signal)).toBe(false)
  expect([tools.state().kind, env.PATH]).toEqual(['ready', bin])
  server.set('fine')
  expect(await tools.instead(signal)).toBe(true)
  expect([tools.state().kind, env.PATH]).toEqual(['ready', dir + delimiter + bin])
  expect(await tools.instead(signal)).toBe(false) // ours failed too: the video it is
  const next = computer()
  await next.tools.look()
  expect([next.tools.state().kind, next.env.PATH]).toEqual(['ready', dir + delimiter + bin])
})

test.skipIf(WIN)('ours never counts as the user’s own, though PATH has it from an app that started this one', async () => {
  const { tools, env, bin, dir } = computer()
  mkdirSync(dir, { recursive: true })
  own(dir) // able, but not the file it should be
  env.PATH = dir + delimiter + bin
  await tools.look()
  expect([tools.state().kind, env.PATH, existsSync(dir)]).toEqual(['missing', dir + delimiter + bin, false])
})

test('what is not the file it should be is thrown away and never run', async () => {
  server.set('other')
  const works = vi.fn(async () => true)
  const { tools, left } = computer({ works })
  void tools.ready()
  await until(() => tools.state().kind === 'problem')
  expect(tools.state()).toEqual({ kind: 'problem', why: 'failed' })
  expect(works).not.toHaveBeenCalled()
  expect(left()).toEqual([])
})

test('a program in the archive with another hash is never run, whatever the archive says', async () => {
  const works = vi.fn(async () => true)
  const { tools, left } = computer({ works, source: { ...server.source, files: { ...server.source.files, ffprobe: '0'.repeat(64) } } })
  void tools.ready()
  await until(() => tools.state().kind === 'problem')
  expect([tools.state(), left()]).toEqual([{ kind: 'problem', why: 'failed' }, []])
  expect(works).not.toHaveBeenCalled()
})

test('an address that died gives way to the next one', async () => {
  const { tools } = computer({ source: { ...server.source, addresses: [`${server.at}/gone`, `${server.at}/tools`] } })
  await tools.ready()
  expect(server.asked).toEqual(['/gone', '/tools'])
  server.set('gone')
  rmSync(join(root, 'data'), { recursive: true })
  const second = computer()
  void second.tools.ready()
  await until(() => second.tools.state().kind === 'problem')
  expect(second.tools.state()).toEqual({ kind: 'problem', why: 'failed' })
})

test('without internet it says so, who waits goes on waiting, and one more try finishes it', async () => {
  let online = false
  const { tools, left } = computer({ online: () => online })
  const got = vi.fn()
  const waiting = tools.ready().then(got)
  await until(() => tools.state().kind === 'problem')
  expect(tools.state()).toEqual({ kind: 'problem', why: 'offline' })
  expect([left(), server.asked, got.mock.calls]).toEqual([[], [], []])
  online = true
  void tools.begin()
  await waiting
  expect(got).toHaveBeenCalled()
})

test('looking again, as Settings does, leaves what went wrong and its button', async () => {
  const { tools } = computer({ online: () => false })
  void tools.ready()
  await until(() => tools.state().kind === 'problem')
  await tools.look()
  expect(tools.state()).toEqual({ kind: 'problem', why: 'offline' })
})

test('a connection that breaks half way counts as no internet and leaves nothing', async () => {
  server.set('cut')
  const { tools, left } = computer()
  void tools.ready()
  await until(() => tools.state().kind === 'problem')
  expect([tools.state(), left()]).toEqual([{ kind: 'problem', why: 'offline' }, []])
})

test('a connection that goes silent is given up', async () => {
  server.set('slow')
  const { tools, left } = computer({ quiet: 150 })
  void tools.ready()
  await until(() => tools.state().kind === 'problem')
  expect([tools.state(), left()]).toEqual([{ kind: 'problem', why: 'offline' }, []])
})

test('a stop half way leaves nothing, and who waits is not let go; the next need fetches them again', async () => {
  server.set('slow')
  const { tools, left } = computer()
  const got = vi.fn()
  const waiting = tools.ready().then(got)
  await until(() => ((s) => s.kind === 'getting' && s.done > 0)(tools.state()))
  await tools.stop()
  expect([tools.state(), left(), got.mock.calls]).toEqual([{ kind: 'stopped' }, [], []])
  server.set('fine')
  await tools.ready()
  await waiting
})

test('one who waits can give up alone', async () => {
  server.set('slow')
  const { tools } = computer()
  const mine = new AbortController()
  const waiting = tools.ready(mine.signal)
  const other = tools.ready()
  mine.abort()
  await expect(waiting).rejects.toThrow('Stopped')
  await until(() => ((s) => s.kind === 'getting' && s.done > 0)(tools.state()))
  server.goOn()
  await other
})

test('no room on the disk: it says so before it fetches anything', async () => {
  const { tools, left } = computer({ room: async () => 1_000_000 })
  void tools.ready()
  await until(() => tools.state().kind === 'problem')
  expect([tools.state(), left(), server.asked]).toEqual([{ kind: 'problem', why: 'full' }, [], []])
})

test('a system that refuses the program: it says so and keeps nothing', async () => {
  const { tools, left } = computer({ works: async () => false })
  void tools.ready()
  await until(() => tools.state().kind === 'problem')
  expect([tools.state(), left()]).toEqual([{ kind: 'problem', why: 'blocked' }, []])
})

test('what a KapeCut that was killed left half is cleared; what another one is still at stays', async () => {
  const { tools, left } = computer()
  mkdirSync(join(root, 'data', 'video-tools-new-99999999'), { recursive: true })
  mkdirSync(join(root, 'data', `video-tools-new-${process.ppid}`))
  await tools.ready()
  expect(left().sort()).toEqual(['video-tools', `video-tools-new-${process.ppid}`])
})

test('two needs at once fetch once', async () => {
  const { tools } = computer()
  await Promise.all([tools.ready(), tools.ready(), tools.begin()])
  expect(server.asked).toHaveLength(1)
})

test('a computer there are none for is left to the Setup window', async () => {
  const { tools } = computer({ source: undefined })
  await tools.ready()
  expect(server.asked).toEqual([])
})

test('reads the lists ffmpeg prints, of old and new versions', () => {
  const lists = {
    encoders: 'Encoders:\n ------\n V....D libx264              libx264 H.264\n A....D aac   AAC\n A....D flac  FLAC\n VFS..D mjpeg  x\n VF...D png  x',
    filters: ' ... aeval             A->A       Filter\n T.C scale  V->V x',
    bsfs: 'Bitstream filters:\nh264_metadata\nnull',
  }
  expect(hasAll(lists.encoders, NEEDS.encoders)).toBe(true)
  expect(hasAll(lists.encoders.replace('libx264 ', 'libx265 '), NEEDS.encoders)).toBe(false) // its description still names it
  expect(hasAll(lists.filters, ['aeval', 'scale'])).toBe(true)
  expect(hasAll(lists.bsfs, NEEDS.bsfs)).toBe(true)
})

test('the real source: one version, https, two addresses and whole hashes for each computer', () => {
  expect(Object.keys(SOURCES).sort()).toEqual(['darwin-arm64', 'darwin-x64', 'win32-x64'])
  for (const s of Object.values(SOURCES)) {
    expect(s.version).toBe(SOURCES['darwin-arm64'].version)
    expect(s.addresses).toHaveLength(2)
    for (const a of s.addresses) expect(a).toMatch(new RegExp(`^https://.+${s.version.replaceAll('.', '\\.')}.+-gpl\\.(tar\\.xz|zip)$`))
    for (const h of [s.sha256, s.files.ffmpeg, s.files.ffprobe]) expect(h).toMatch(/^[0-9a-f]{64}$/)
  }
  const notice = readFileSync('resources/licences/FFMPEG.txt', 'utf8')
  expect(notice).toContain(SOURCES['darwin-arm64'].version)
  expect(readFileSync('LICENSE', 'utf8')).toContain('FFmpeg')
})
