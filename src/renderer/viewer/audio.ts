import type { Audio } from './project'
import { gainAt, gainPoints, playSound } from './sounds'
import { partWith, type Part, type Voice } from './voices'

/** An Audio file of the open Project: decoded whole (buffer), a clip's voice (voice), of which only what is heard is decoded, or failed (error). */
export type Lane = Audio & { buffer?: AudioBuffer; voice?: Voice; error?: string }
/** One as it is heard, `start` in Project time. entry: its place in project.json's `audio`, which several pieces of a clip's voice share. */
export type PlacedLane = Lane & { entry?: number }

/** Seconds its file is long; undefined while that is not known. */
export const secondsOf = (lane?: Lane) => lane?.voice?.seconds ?? lane?.buffer?.duration
/** Its sound from second `from` of the file for `len` seconds; undefined while that is not decoded. */
export const partOf = ({ voice, buffer }: Lane, { from, len }: { from: number; len: number }): Part | undefined => (voice ? partWith(voice.parts, from, from + len) : buffer && { at: 0, buffer })

/** Plays the Audio files in step with the transport: play(t) schedules every file against Project time t, stop() silences. */
export function createAudio(ctx: AudioContext) {
  const master = ctx.createGain()
  master.connect(ctx.destination)
  let lanes: PlacedLane[] = []
  let sources: AudioBufferSourceNode[] = []
  let solo: readonly number[] = [] // places in project.json's `audio`

  let begun: { t: number; at: number } | undefined // Project time t was due at the context's time `at`

  const stop = () => {
    begun = undefined
    for (const s of sources) (s.stop(), s.disconnect())
    sources = []
  }
  return {
    master,
    context: ctx,
    /** New lanes take effect on the next play(). only: as setSolo. */
    setLanes(next: PlacedLane[], only: readonly number[] = []) {
      ;[lanes, solo] = [next, only]
    },
    /** From the next play() on only these lanes are heard, none: all. For listening: the Export never asks this player. */
    setSolo(only: readonly number[]) {
      solo = only
    },
    play(t: number) {
      stop()
      const now = ctx.currentTime
      const lag = ctx.outputLatency || 0 // a sample started now is heard this much later, when the video is further on
      for (const [i, sound] of lanes.entries()) {
        const { start } = sound
        const seconds = secondsOf(sound)
        if (seconds === undefined || (solo.length && !solo.includes(sound.entry ?? i))) continue
        const play = playSound(sound, seconds)
        const into = t + lag - start // seconds into the piece that plays; negative: it starts later
        const part = partOf(sound, play)
        if (into >= play.len || !part) continue
        const src = ctx.createBufferSource()
        const gain = ctx.createGain()
        src.buffer = part.buffer
        const points = gainPoints(sound, play)
        gain.gain.value = gainAt(points, Math.max(0, into))
        if (points.length > 1) {
          gain.gain.setValueAtTime(gain.gain.value, now + Math.max(0, -into))
          for (const p of points) if (p.time > into && p.time > 0) gain.gain.linearRampToValueAtTime(p.gain, now + p.time - into)
        }
        src.connect(gain).connect(master)
        src.start(now + Math.max(0, -into), play.from - part.at + Math.max(0, into), play.len - Math.max(0, into))
        sources.push(src)
      }
      if (sources.length) begun = { t: t + lag, at: now }
    },
    /** The Project time that leaves the speaker now, which the picture keeps to; undefined while no sound is due. */
    heard(): number | undefined {
      const { contextTime = 0, performanceTime = 0 } = begun ? (ctx.getOutputTimestamp?.() ?? {}) : {}
      return begun && contextTime ? begun.t + contextTime + (performance.now() - performanceTime) / 1000 - begun.at : undefined
    },
    stop,
    /** Silences the editor only: Export mixes project.json's list with ffmpeg, never through this player. */
    mute(on: boolean) {
      master.gain.value = on ? 0 : 1
    },
  }
}

/** Decodes each Audio file of the Project; a file that is missing or will not decode gets an error on its own lane. voiceOf: a clip's voice, which is not decoded here (voices.ts); null for any other. */
export const loadLanes = (ctx: BaseAudioContext, list: Audio[], url: (file: string) => string, voiceOf?: (file: string) => Promise<Voice | null>) => {
  const decode = async (file: string): Promise<Pick<Lane, 'buffer' | 'voice' | 'error'>> => {
    try {
      const voice = await voiceOf?.(file).catch(() => null)
      if (voice) return { voice }
      const res = await fetch(url(file), { cache: 'no-store' })
      if (!res.ok) throw new Error(res.status === 404 ? 'not found in the Project' : 'could not be read')
      return { buffer: await ctx.decodeAudioData(await res.arrayBuffer()) }
    } catch (e) {
      return { error: `${file}: ${e instanceof DOMException ? 'not a sound file this app can play' : e instanceof Error ? e.message : e}` }
    }
  }
  // Once per file: a song cut in 20 pieces is 20 sounds, and decoded it takes some 80 MB for 4 minutes.
  const files = new Map([...new Set(list.map((a) => a.file))].map((file) => [file, decode(file)]))
  return Promise.all(list.map(async (a): Promise<Lane> => ({ ...a, ...(await files.get(a.file)!) })))
}

/** The loudest sample across all channels in each of n even buckets (fewer when there are fewer samples). */
export function peaks(channels: Float32Array[], n: number) {
  const len = channels[0]?.length ?? 0
  n = Math.min(n, len)
  return Array.from({ length: n }, (_, i) => {
    let max = 0
    for (const c of channels) for (let j = Math.floor((i * len) / n); j < Math.floor(((i + 1) * len) / n); j++) max = Math.max(max, Math.abs(c[j]))
    return max
  })
}

/** The bucket from `a` up to `b` where a sound gets louder the most, its hit; undefined for one that is even. */
export function strongestHit(p: number[], a: number, b: number) {
  let [best, rise] = [-1, 0]
  let top = 0
  for (let i = a; i < b && i < p.length; i++) {
    top = Math.max(top, p[i])
    if (i > a && p[i] - p[i - 1] > rise) [best, rise] = [i, p[i] - p[i - 1]]
  }
  return rise > top / 4 ? best : undefined
}

const num = (n: number) => +n.toFixed(3)
/** An SVG path of the peaks, mirrored about y 0, one unit wide per bucket: viewBox `0 -1 peaks.length 2`. */
export function wavePath(p: number[]) {
  const top = p.map((v, i) => `L${i} ${num(-v)}L${i + 1} ${num(-v)}`).join('')
  const bottom = p.map((v, i) => `L${i + 1} ${num(v)}L${i} ${num(v)}`).reverse().join('')
  return `M0 0${top}${bottom}Z`
}
