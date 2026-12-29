import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { lstat, mkdir, open, readdir, readFile, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { MADE, readTemplate } from '../renderer/style/template'
import type { Reference, Sample, Still } from '../renderer/style/reference'
import { parseProject } from '../renderer/viewer/project'
import { fileOf } from '../renderer/viewer/strips'
import { staysUnder } from './file-under'
import { forgetCopied, markCopied, move } from './owned-writes'
import { filesOf, putStyle, readCard, stageFrom, type Trash } from './templates'

// A video or picture the user likes, as still pictures their Agent can look at (#84, ADR 0011). All of it is in one hidden
// folder of the Project: the Library lists none of it, no Scene is loaded again for it, and the Crew does not fly to it.
const HOME = '.kapecut'
const FOLDER = 'reference'
const LIST = 'reference.json'
/** The Style the Agent writes from the stills waits here until the user says yes. */
const DRAFT = 'style'

/** The most stills of one video: an Agent opens each one. */
export const MAX_STILLS = 60
const RATE = 10 // moments looked at in a second of video, so every still's time is a plain tenth
const MAX_SECONDS = 600
const MAX_BYTES = 4 * 2 ** 30
const MAX_WORK = 5 * 60_000 // ms, all of it
const LOOK = 64 // changes are measured on a copy of the picture this many pixels each way

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * What a file is by its first bytes, whatever it is called: the one ffmpeg reader it is given to. Never left to ffmpeg to
 * guess: a text file that is really a playlist would have it open other files. null: nothing KapeCut takes.
 */
export function readerOf(head: Buffer): { reader: string; picture: boolean } | 'heic' | null {
  const text = head.toString('latin1')
  const is = (reader: string, picture = false) => ({ reader, picture })
  if (text.startsWith('\xff\xd8\xff')) return is('jpeg_pipe', true)
  if (text.startsWith('\x89PNG')) return is('png_pipe', true)
  if (text.startsWith('BM')) return is('bmp_pipe', true)
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') return is('webp_pipe', true)
  if (text.startsWith('RIFF') && text.slice(8, 11) === 'AVI') return is('avi')
  if (text.startsWith('GIF8')) return is('gif')
  if (head.length > 4 && head.readUInt32BE(0) === 0x1a45dfa3) return is('matroska')
  if (text.slice(4, 8) === 'ftyp') {
    const brand = text.slice(8, 12)
    if (/^avi[fs]$/.test(brand)) return is('mov', true)
    return /^(hei|hev|mif1|msf1)/.test(brand) ? 'heic' : is('mov')
  }
  if (/^(moov|mdat|wide|free|skip)$/.test(text.slice(4, 8))) return is('mov') // an older QuickTime file
  if (head.length > 376 && [0, 188, 376].every((at) => head[at] === 0x47)) return is('mpegts')
  return null
}

/**
 * Ends a program at once, with what it started. On Windows the ffmpeg on PATH is often a small launcher (Chocolatey, Scoop):
 * ending that alone leaves the real one at work, holding our pipes and the file.
 */
function end(p: ChildProcess) {
  if (process.platform !== 'win32') return void p.kill('SIGKILL')
  execFile('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true }, (e) => e && p.kill('SIGKILL'))
}

/** Runs ffmpeg or ffprobe to its end. each: its output as it comes. Rejects with its last words, or once stop says so, after it is gone. */
export function run(tool: string, args: string[], o: { stop: AbortSignal; cwd?: string; each?: (data: Buffer) => void }) {
  return new Promise<void>((done, fail) => {
    if (o.stop.aborted) return fail(new Error('stopped'))
    const p = spawn(tool, args, { cwd: o.cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    const stop = () => end(p)
    if (p.pid !== undefined) o.stop.addEventListener('abort', stop, { once: true })
    let said = ''
    p.stdout.on('data', (d: Buffer) => o.each?.(d))
    p.stderr.on('data', (d: Buffer) => (said = (said + d).slice(-2000)))
    p.on('error', (e) => p.pid === undefined && fail(new Error(`Could not run ${tool}: ${e.message}`)))
    p.on('close', (code) => {
      o.stop.removeEventListener('abort', stop)
      if (o.stop.aborted) fail(new Error('stopped'))
      else if (code === 0) done()
      else fail(new Error(said.trim().split('\n').pop() || `${tool} failed (${code})`))
    })
  })
}

/** The size, length and codec of the picture in a file, null when it holds none. */
async function probe(file: string, input: string[], stop: AbortSignal) {
  let out = ''
  await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,sample_aspect_ratio,color_space,duration:stream_disposition=attached_pic:format=duration', '-of', 'json', ...input, file], { stop, each: (d) => (out += d) })
  const { streams = [], format } = JSON.parse(out) as { streams?: { codec_type?: string; width?: number; height?: number; sample_aspect_ratio?: string; color_space?: string; duration?: string; disposition?: { attached_pic?: number } }[]; format?: { duration?: string } }
  const video = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)
  if (!video) return null
  const [n, d] = (video.sample_aspect_ratio ?? '').split(':').map(Number)
  return { width: Math.round((video.width ?? 0) * (n > 0 && d > 0 ? n / d : 1)), height: video.height ?? 0, matrix: video.color_space, seconds: Number(video.duration) || Number(format?.duration) || 0 }
}

/**
 * The moments to keep, as places in changes: how much each one differs from the one before it (0 to 255, the mean over the
 * picture). Four tenths of them are spread evenly, so all of the video is covered; the rest go where the picture changes,
 * from the moment before to a few after, as that is where things come in. Always the first and the last, in order.
 */
export function pickSamples(changes: readonly number[]): number[] {
  const n = changes.length
  // Up to 0.5 is compression and grain. The root, so a word that comes in counts beside a cut.
  const change = changes.map((c, i) => (i ? Math.min(1, Math.sqrt(Math.max(0, c - 0.5) / 20)) : 0))
  const weight = change.map((c, i) => Math.max(c, 0.5 * Math.max(change[i + 1] ?? 0, change[i - 1] ?? 0, change[i - 2] ?? 0)))
  const total = weight.reduce((a, b) => a + b, 0)
  const even = total ? 0.4 : 1
  const count = Math.min(MAX_STILLS, n, 6 + Math.ceil(n / 20) + weight.filter(Boolean).length)
  const picked = new Set([0])
  let sum = 0
  for (let i = 0, next = 1; i < n; i++) {
    sum += even / n + (total && ((1 - even) * weight[i]) / total)
    for (; next < count - 1 && sum >= next / (count - 1); next++) picked.add(i)
  }
  return [...picked.add(n - 1)].sort((a, b) => a - b)
}

/** The picture upright, its pixels square, its longest side at most `most`. */
const fit = (most: number) => `scale=w='max(1,round(iw*sar))':h=ih,setsar=1,scale=w='min(${most},iw)':h='min(${most},ih)':force_original_aspect_ratio=decrease:force_divisible_by=1:flags=area`

/** Makes the stills of file in dir. Throws in plain words what is wrong with the file. */
async function makeStills(file: string, dir: string, stop: AbortSignal, progress: (done: number) => void): Promise<Omit<Reference, 'sample'>> {
  const name = basename(file)
  const found = await stat(file).catch(() => null)
  if (!found) throw new Error(`${name} is not there any more`)
  if (found.isDirectory()) throw new Error(`${name} is a folder. Use one video or picture`)
  if (!found.isFile()) throw new Error(`${name} is not a file`)
  if (!found.size) throw new Error(`${name} is empty`)
  if (found.size > MAX_BYTES) throw new Error(`${name} is over 4 GB. Use a shorter clip`)
  const head = Buffer.alloc(400)
  const from = await open(file, 'r')
  const { bytesRead } = await from.read(head, 0, head.length, 0).finally(() => from.close())
  const kind = readerOf(head.subarray(0, bytesRead))
  if (kind === 'heic') throw new Error(`${name} is a HEIC picture, which ffmpeg cannot read well. Save it as a JPG first`)
  if (!kind) throw new Error(`${name} is not a video or picture KapeCut can read. Use an MP4, MOV, WebM, GIF, JPG, PNG or WebP`)

  const broken = (e: unknown) => {
    if (stop.aborted) throw e
    console.error(`[kapecut] A reference could not be read: ${errorText(e)}`)
    throw new Error(`${name} is broken: ffmpeg cannot read a picture from it`)
  }
  const input = ['-protocol_whitelist', 'file', '-f', kind.reader, '-i']
  const info = await probe(file, input, stop).catch(broken)
  if (!info) throw new Error(`${name} has no picture in it, only sound`)
  if (!info.width || !info.height) return broken(new Error('it has no size'))
  const tooLong = () => new Error(`${name} is over ${MAX_SECONDS / 60} minutes. Cut out the part you like and use that`)
  if (info.seconds > MAX_SECONDS + 1) throw tooLong()
  const ffmpeg = (args: string[], o: { each: (data: Buffer) => void; tooMany?: AbortSignal }) =>
    run('ffmpeg', ['-v', 'error', '-nostdin', '-max_pixels', '200000000', ...input, file, '-map', '0:V:0', ...args], { stop: o.tooMany ? AbortSignal.any([stop, o.tooMany]) : stop, cwd: dir, each: o.each })

  // Once through it for how much each moment differs from the one before.
  const changes: number[] = []
  if (!kind.picture) {
    const [now, before] = [Buffer.alloc(LOOK * LOOK * 3), Buffer.alloc(LOOK * LOOK * 3)]
    let filled = 0
    const tooMany = new AbortController() // the length in the file's header may be missing or wrong
    await ffmpeg(['-vf', `fps=${RATE}:start_time=0,scale=${LOOK}:${LOOK}:flags=area,format=rgb24`, '-f', 'rawvideo', '-'], {
      tooMany: tooMany.signal,
      each: (data) => {
        for (let at = 0; at < data.length; ) {
          const n = data.copy(now, filled, at)
          at += n
          if ((filled += n) < now.length) continue
          filled = 0
          let sum = 0
          for (let i = 0; i < now.length; i++) sum += Math.abs(now[i] - before[i])
          now.copy(before)
          changes.push(sum / now.length)
        }
        if (changes.length > (MAX_SECONDS + 1) * RATE) tooMany.abort()
        progress(Math.min(0.5, changes.length / (2 * RATE * info.seconds || Infinity)))
      },
    }).catch((e) => {
      if (tooMany.signal.aborted) throw tooLong()
      return broken(e)
    })
    if (!changes.length) return broken(new Error('it has no Frames'))
  }

  // A JPEG is written in another colour matrix than a video, and ffmpeg would only copy the numbers: every colour an Agent
  // reads off would be a little wrong. An HD video that does not say is in the HD matrix, as every player takes it; ffmpeg would take it for the old one.
  const hd = !kind.picture && (!info.matrix || info.matrix === 'unknown') && Math.min(info.width, info.height) >= 720

  // Again for the pictures. A video of one Frame is a picture.
  const video = changes.length > 1
  const picked = video ? pickSamples(changes) : [0]
  const ext = video ? 'jpg' : 'png' // a picture keeps its exact colours, and what is see-through in it
  const which = video ? `fps=${RATE}:start_time=0,select='${picked.map((n) => `eq(n,${n})`).join('+')}',setpts=N/${RATE}/TB,` : ''
  // The names are plain and the folder is the working one, as a % in a path would count as a number to fill in.
  await ffmpeg(['-vf', which + fit(video ? 960 : 1600) + (video ? `,scale=in_color_matrix=${hd ? 'bt709' : 'auto'}:out_color_matrix=bt601:out_range=pc,format=yuvj420p` : ''), ...(video ? ['-r', String(RATE), '-q:v', '3'] : []), '-frames:v', String(picked.length), '-progress', 'pipe:1', `%02d.${ext}`], {
    each: (data) => {
      const made = Number(/frame=\s*(\d+)/.exec(String(data))?.[1] ?? 0)
      if (video && made) progress(0.5 + picked[Math.min(made, picked.length) - 1] / (2 * changes.length))
    },
  }).catch(broken)
  const stills: Still[] = []
  for (const [i, n] of picked.entries()) {
    const no = String(i + 1).padStart(2, '0')
    const time = n / RATE
    const still = { file: video ? `still-${no}-at-${time.toFixed(1)}s.jpg` : `still-${no}.png`, time }
    // The very last moments of a broken video may be missing the second time.
    if (await rename(join(dir, `${no}.${ext}`), join(dir, still.file)).then(() => true, () => false)) stills.push(still)
  }
  if (!stills.length) return broken(new Error('no still was made'))
  // A phone's file has its size as it lies on the sensor; the still is upright.
  const first = await probe(join(dir, stills[0].file), ['-f', video ? 'jpeg_pipe' : 'png_pipe', '-i'], stop).catch(broken)
  const turned = !!first && info.width !== info.height && first.width > first.height !== info.width > info.height
  const [width, height] = turned ? [info.height, info.width] : [info.width, info.height]
  progress(1)
  return { kind: video ? 'video' : 'picture', width, height, seconds: video ? changes.length / RATE : 0, stills }
}

const home = (project: string) => {
  const dir = join(project, HOME)
  if (!staysUnder(project, join(dir, FOLDER)) || !staysUnder(project, dir)) throw new Error(`${HOME} links outside the Project`)
  return dir
}
const there = async (path: string) => !!(await lstat(path).catch(() => null))
const STAGED = `${FOLDER}-new-`
const OLD = `${FOLDER}-old`

/**
 * Makes stills of a video or picture the Project's reference, in place of the one it had, which goes to the OS trash with
 * the Style draft in it. The file itself is only read. The stills are whole before the old ones go; a failure or a stop
 * leaves everything as it was. The caller runs one at a time. progress: 0 to 1.
 */
export async function takeReference(project: string, file: string, o: { signal: AbortSignal; progress: (done: number) => void; trash: Trash }): Promise<Omit<Reference, 'sample'>> {
  const dir = home(project)
  const isNew = !(await there(dir))
  await mkdir(dir, { recursive: true })
  for (const left of await readdir(dir)) if (left.startsWith(STAGED)) await rm(join(dir, left), { recursive: true, force: true }) // KapeCut was killed half way
  const tmp = join(dir, `${STAGED}${process.pid}-${Date.now()}`)
  const time = AbortSignal.timeout(MAX_WORK)
  const own = [tmp, join(dir, FOLDER)]
  for (const path of own) markCopied(path) // the app's work, not the Agent's
  try {
    await mkdir(tmp)
    const made = await makeStills(file, tmp, AbortSignal.any([o.signal, time]), o.progress)
    // No name of the file in it: an Agent must not learn whose video it was.
    await writeFile(join(tmp, LIST), JSON.stringify({ version: 1, ...made }, null, 2) + '\n')
    if (o.signal.aborted) throw new Error('stopped')
    await clear(dir, o.trash, () => move(tmp, join(dir, FOLDER)))
    return made
  } catch (e) {
    await rm(tmp, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
    if (isNew) await rmdir(dir).catch(() => {}) // only when nothing else came into it
    if (o.signal.aborted) throw new Error('Cancelled')
    if (time.aborted) throw new Error(`${basename(file)} took over ${MAX_WORK / 60_000} minutes. Use a shorter or smaller clip`)
    throw e
  } finally {
    for (const path of own) forgetCopied(path)
  }
}

/** Trashes the reference folder in dir, with next in its place first. Whatever fails, the old one is back. */
async function clear(dir: string, trash: Trash, next?: () => Promise<void>) {
  const [now, old] = [join(dir, FOLDER), join(dir, OLD)]
  if (!(await there(now))) return next?.()
  markCopied(old)
  try {
    if (await there(old)) await trash(old) // KapeCut was killed half way
    await move(now, old)
    try {
      await next?.()
      await trash(old).catch(async (e) => {
        if (await there(old)) throw e
      })
    } catch (e) {
      await rm(now, { recursive: true, force: true })
      await move(old, now)
      throw e
    }
  } finally {
    forgetCopied(old)
  }
}

/** Takes the reference out of the Project, to the OS trash. A Style made from it stays. */
export async function removeReference(project: string, trash: Trash) {
  const own = join(home(project), FOLDER)
  markCopied(own)
  await clear(home(project), trash).finally(() => forgetCopied(own))
}

/** The Project's reference and the Agent's sample as they are on the disk, null without one. Anyone can write there: checked. */
export async function readReference(project: string): Promise<Reference | null> {
  try {
    const dir = join(home(project), FOLDER)
    const file = join(dir, LIST)
    if ((await lstat(file)).size > 64 * 1024) return null
    const { version, kind, width, height, seconds, stills } = JSON.parse(await readFile(file, 'utf8'))
    const good = (s: Still) => /^still-\d\d(-at-\d+\.\ds)?\.(jpg|png)$/.test(s?.file) && Number.isFinite(s.time)
    if (version !== 1 || !['video', 'picture'].includes(kind) || ![width, height, seconds].every(Number.isFinite) || !Array.isArray(stills) || !stills.length || stills.length > MAX_STILLS || !stills.every(good)) return null
    return { kind, width, height, seconds, stills: stills.map(({ file, time }) => ({ file, time })), sample: await readSample(join(dir, DRAFT)) }
  } catch {
    return null
  }
}

/** The Style the Agent has written so far, null before its first example Scene. problems: why it cannot be used yet. */
async function readSample(dir: string): Promise<Sample | null> {
  if (!(await lstat(dir).catch(() => null))?.isDirectory()) return null
  const files = await filesOf(dir)
  if (!Object.keys(files).some((f) => /^examples\/.+\.html$/.test(f))) return null
  const problems: string[] = []
  const card = await readCard(dir).catch((e) => void problems.push(errorText(e)))
  const { template, problems: more } = card === undefined ? { template: null, problems: [] } : readTemplate(card, { ...files, ...Object.fromEntries(MADE.map((f) => [f, 1])) })
  problems.push(...more)
  let film: Pick<Sample, 'scene' | 'size'> = { scene: null, size: null }
  try {
    const { scenes, size } = parseProject(JSON.parse(await readFile(join(dir, 'project.json'), 'utf8')))
    const page = fileOf(scenes[0])
    if (!Object.hasOwn(files, page)) throw new Error(`it names ${page}, which is not there`)
    film = { scene: `${HOME}/${FOLDER}/${DRAFT}/${page}`, size }
  } catch (e) {
    problems.push(`project.json: ${errorText(e)}`)
  }
  return { name: template?.name ?? null, problems, ...film }
}

/**
 * The user said yes: the Agent's Style becomes the Project's, by the same way as a Template (changeStyle): 'edited' means
 * the one it has may hold the user's work, so ask and call again with sure. known: where Templates are, to know that.
 */
export async function useReference(project: string, known: string[], trash: Trash, sure: boolean): Promise<'done' | 'edited'> {
  const draft = join(home(project), FOLDER, DRAFT)
  const ready = async () => {
    const sample = (await readReference(project))?.sample
    if (!sample) throw new Error('Your Agent has not made the sample Scene yet')
    if (sample.problems.length) throw new Error(`The Style is not whole yet: ${sample.problems.join('; ')}`)
    return stageFrom(draft, Object.keys(await filesOf(draft)), project)
  }
  const done = await putStyle(ready, known, project, trash, sure)
  if (done === 'done') await rm(draft, { recursive: true, force: true, maxRetries: 5 }).catch((e) => console.error('[kapecut] The Style draft stays:', e)) // it is in style/ now
  return done
}
