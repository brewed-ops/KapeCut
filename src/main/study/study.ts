import { open, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import { readerOf } from './ffmpeg.ts'
import type { Job, News } from './measure-worker.ts'
import type { Measured, Progress, Source } from './measure.ts'

export type { CameraMove, CameraTold, Curve, Cut, Measured, Move, Progress, Scene } from './measure.ts'

const MAX_MINUTES = 10
const GRACE = 2000 // ms the thread has to end its ffmpeg after a stop

/** ffmpeg could not get a picture out of it, which another ffmpeg may. */
export class Unread extends Error {
  /** ffmpeg's last words. */
  why = ''
}

/** ffmpeg's last words without which part of it spoke, and without the user's folders. */
const plain = (why: unknown, file: string) => (why instanceof Error ? why.message : String(why)).replaceAll(file, basename(file)).replace(/^(\[[^\]]*\]\s*)+/, '').replace(/\.$/, '').slice(0, 200)

/** The video and how to read it, by its first bytes and never its name. Throws a sentence for the user. */
export async function sourceOf(file: string): Promise<Source> {
  const name = basename(file)
  const found = await stat(file).catch(() => null)
  if (!found) throw new Error(`${name} is not there any more`)
  if (!found.isFile()) throw new Error(`${name} is not a file`)
  if (!found.size) throw new Error(`${name} is empty`)
  const head = Buffer.alloc(400)
  const from = await open(file, 'r')
  const { bytesRead } = await from.read(head, 0, head.length, 0).finally(() => from.close())
  const kind = readerOf(head.subarray(0, bytesRead))
  if (kind === 'heic' || kind?.picture) throw new Error(`${name} is a picture, not a video`)
  if (!kind) throw new Error(`${name} cannot be read. Use an MP4, MOV or WebM`)
  return { file, input: ['-protocol_whitelist', 'file', '-f', kind.reader] }
}

/**
 * Measures every Frame of the video to follow (#116): cuts, camera, what starts and stops, pace, sound hits. The file is only read, and
 * nothing is written anywhere. The work is on a thread of its own, with one ffmpeg at a time that lets other programs go first.
 * progress: about 10 times a second; `done` never goes back. On a stop it rejects with "Cancelled" once thread and ffmpeg are gone.
 * Every other error is a plain sentence for the user.
 */
export async function measureVideo(file: string, o: { signal: AbortSignal; progress?: (p: Progress) => void }): Promise<Measured> {
  const name = basename(file)
  const source = await sourceOf(file)
  if (o.signal.aborted) throw new Error('Cancelled')

  const job: Job = { source, most: MAX_MINUTES * 60 }
  // Built, it is a file beside the app's own; from the sources Node runs it as it is.
  const here = import.meta.url
  const worker = new Worker(fileURLToPath(new URL(here.endsWith('.ts') ? 'measure-worker.ts' : 'measure-worker.js', here)), { workerData: job })
  let last: News | undefined
  let crash: unknown
  worker.on('message', (news: News) => {
    if ('progress' in news) return void (o.signal.aborted || o.progress?.(news.progress))
    last = news
  })
  worker.on('error', (e) => (crash = e))
  let late: ReturnType<typeof setTimeout> | undefined
  const stop = () => {
    worker.postMessage('stop')
    late = setTimeout(() => worker.terminate(), GRACE) // its ffmpeg then ends by itself: nobody reads what it writes
  }
  o.signal.addEventListener('abort', stop, { once: true })
  await new Promise((done) => worker.once('exit', done))
  clearTimeout(late)
  o.signal.removeEventListener('abort', stop)
  if (o.signal.aborted) throw new Error('Cancelled')
  if (last && 'done' in last) return last.done
  if (last && 'failed' in last && last.failed === 'long') throw new Error(`${name} is over ${MAX_MINUTES} minutes. Cut out the part you like and use that`)
  const why = crash ?? (last && 'failed' in last ? last.text : 'it ended without a word')
  console.error(`[kapecut] A video could not be measured: ${why instanceof Error ? why.message : why}`)
  if (/^Could not run/.test(String(why))) throw new Error('The video tools are not here yet, so the video cannot be studied. Try again in a moment')
  const said = plain(why, file)
  throw Object.assign(new Unread(`${name} could not be studied. Use another one, or send us this reason: ${said}`), { why: said })
}
