import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { FetchState } from './fetched'
import { writeAtomic } from './owned-writes'
import { run } from './study/ffmpeg'
import { measureVideo, Unread } from './study/study'

// Getting KapeCut ready (ADR 0044): the video tools are there and have read a real video on this computer, before a film is begun. That a program
// starts does not say that it works, and the user then hears that their own video is broken.

/** video: whether the tools read KapeCut's own sample. why: ffmpeg's last words. */
export type VideoTest = { kind: 'waiting' } | { kind: 'testing' } | { kind: 'fine' } | { kind: 'failed'; why: string }
/** first: the first time here, so the window opens by itself. done: films can be begun. passed: the user went on without it. */
export type Ready = { first: boolean; done: boolean; passed: boolean; computer: string; tools: FetchState; video: VideoTest }

const LONGEST = 120_000 // ms for the sample, of one second: a virus scanner looks at a new program first

/** The sample through all that a video to follow and an Export ask of the tools. Throws ffmpeg's words. */
export async function readSample(file: string, longest = LONGEST) {
  const signal = AbortSignal.timeout(longest)
  try {
    await measureVideo(file, { signal })
    await run('ffmpeg', ['-v', 'error', '-nostdin', '-i', file, '-c:v', 'libx264', '-preset', 'veryfast', '-c:a', 'aac', '-f', 'null', '-'], { stop: signal })
  } catch (e) {
    if (signal.aborted) throw new Error(`no answer after ${longest / 1000} seconds`)
    throw e instanceof Unread ? new Error(e.why) : e
  }
}

/**
 * dir: app data, where what passed is kept. known: there were films before, so this is no first time. version: what the tools in use call themselves, which
 * with the system is what a pass counts for: another one is tried again. instead: KapeCut's own tools in place of the user's, where that is possible.
 */
export function gettingReady(o: {
  dir: string
  known: () => boolean
  computer: string
  tools: { state: () => FetchState; begin: () => Promise<void>; instead: (signal: AbortSignal) => Promise<boolean> }
  version: () => Promise<string | null>
  test: () => Promise<void>
  tell: (ready: Ready) => void
}) {
  const file = join(o.dir, 'ready.json')
  const stop = new AbortController()
  const kept = (() => {
    try {
      const { version, passed } = JSON.parse(readFileSync(file, 'utf8'))
      return version === 1 && typeof passed === 'string' ? passed : null
    } catch {
      return null // none, or broken
    }
  })()
  let good = kept
  let video: VideoTest = { kind: 'waiting' }
  let passed = false
  let working = false
  const first = kept === null && !o.known()

  const state = (): Ready => ({ first, done: video.kind === 'fine' && o.tools.state().kind === 'ready', passed, computer: o.computer, tools: o.tools.state(), video })
  const set = (next: VideoTest) => ((video = next), o.tell(state()))
  const called = async () => `${o.computer}, ${(await o.version()) ?? 'no tools'}`

  async function test() {
    if (working) return
    working = true
    try {
      if (good !== null && (await called()) === good) return set({ kind: 'fine' })
      // KapeCut's own ones from now on, whatever is on the computer: that one is another on each. Not to be had now, the user's own is tried.
      await o.tools.instead(stop.signal)
      set({ kind: 'testing' })
      await o.test()
      good = await called()
      set({ kind: 'fine' })
      await writeAtomic(file, JSON.stringify({ version: 1, passed: good })).catch((e) => console.error('[kapecut] That the video tools work could not be kept:', e)) // tried again at the next start
    } catch (e) {
      console.error('[kapecut] The video tools did not read the sample:', e instanceof Error ? e.message : e)
      if (!stop.signal.aborted) set({ kind: 'failed', why: e instanceof Error ? e.message : String(e) })
    } finally {
      working = false
    }
  }

  return {
    state,
    /** The tools have news. */
    heard() {
      o.tell(state())
      if (o.tools.state().kind === 'ready' && video.kind === 'waiting') void test()
    },
    /** All of it again, also what passed. */
    async again() {
      if (working) return
      good = null
      video = { kind: 'waiting' }
      o.tell(state())
      await o.tools.begin()
      if (o.tools.state().kind === 'ready') await test()
    },
    /** The user goes on without it, until KapeCut closes. A test that is wrong must lock nobody out. */
    pass: () => ((passed = true), o.tell(state())),
    stop: () => stop.abort(),
    /** What to send to who makes KapeCut. No name, folder or file of the user's. */
    details: async (app: string) => {
      const tools = o.tools.state()
      return [
        `KapeCut ${app}`,
        `Computer: ${o.computer}`,
        `Video tools: ${tools.kind === 'problem' ? `not here, ${tools.why}` : tools.kind}, ${(await o.version()) ?? 'they do not start'}`,
        `Video test: ${video.kind === 'failed' ? `failed, ${video.why}` : video.kind}`,
      ].join('\n')
    },
  }
}
