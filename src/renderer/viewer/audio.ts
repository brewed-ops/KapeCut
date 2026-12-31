import type { Audio } from './project'
import { gainAt, gainPoints, isLoud, playSound } from './sounds'
import { withThem, without, type LeftOut } from './left-out'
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
  let limiter: Promise<void> | undefined
  /** With something louder than recorded all goes through a limiter, as in the Export (ADR 0031); no other film does. */
  const limit = () => {
    if (limiter || !isLoud(lanes)) return
    limiter = ctx.audioWorklet.addModule('/kc-limiter.js').then(() => {
      const node = new AudioWorkletNode(ctx, 'kc-limiter', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] })
      master.disconnect()
      master.connect(node).connect(ctx.destination)
    }).catch((e) => console.warn('[kapecut] Louder sounds play without a limiter here; the Export has one:', e))
  }
  let lanes: PlacedLane[] = []
  let sources: AudioBufferSourceNode[] = []
  let ends = new Map<number, number>() // by place in lanes: the second of its piece up to which a voice is on its way to the speaker
  let solo: readonly number[] = [] // places in project.json's `audio`
  let out: LeftOut = []

  let begun: { t: number; at: number } | undefined // Project time t was due at the context's time `at`
  let on: { t: number; at: number; lanes: PlacedLane[] } | undefined // the same for what play() last began, whether any of it is heard yet

  const stop = () => {
    begun = on = undefined
    for (const s of sources) (s.stop(), s.disconnect())
    sources = []
    ends = new Map()
  }
  /** Schedules sound i from second `into` of its piece on, as far as it is decoded, at the context's time `now`. */
  const begin = (i: number, into: number, now: number) => {
    const sound = on!.lanes[i]
    const seconds = secondsOf(sound)
    if (seconds === undefined || (solo.length && !solo.includes(sound.entry ?? i))) return
    const play = playSound(sound, seconds)
    if (into >= play.len) return
    const first = play.from + Math.max(0, into)
    const part = partOf(sound, play) ?? sound.voice?.parts.find((p) => p.at <= first + 1e-3 && p.at + p.buffer.duration > first + 1e-3)
    if (!part) return void (sound.voice && ends.set(i, Math.max(0, into)))
    const len = Math.min(play.len, part.at + part.buffer.duration - play.from)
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
    src.start(now + Math.max(0, -into), first - part.at, len - Math.max(0, into))
    sources.push(src)
    if (len < play.len) ends.set(i, len)
    else ends.delete(i)
  }
  return {
    master,
    context: ctx,
    /** New lanes take effect on the next play(). only: as setSolo. */
    setLanes(next: PlacedLane[], only: readonly number[] = []) {
      ;[lanes, solo] = [next, only]
      limit()
    },
    /** From the next play() on only these lanes are heard, none: all. For listening: the Export never asks this player. */
    setSolo(only: readonly number[]) {
      solo = only
    },
    /** From the next play() on the film is heard without these stretches, and the lanes are those of that shorter film. */
    leaveOut(next: LeftOut) {
      out = next
    },
    play(t: number) {
      stop()
      t = without(out, t)
      const now = ctx.currentTime
      const lag = ctx.outputLatency || 0 // a sample started now is heard this much later, when the video is further on
      on = { t: t + lag, at: now, lanes }
      for (const [i, { start }] of lanes.entries()) begin(i, t + lag - start, now) // under 0: it starts later
      if (sources.length) begun = { t: t + lag, at: now }
    },
    /** While it plays: more of a long voice is decoded, and goes on right where what was there ends. One that had nothing yet begins now. */
    join() {
      if (!on) return
      const { t, at, lanes } = on
      for (const [i, end] of [...ends]) {
        const now = Math.max(ctx.currentTime, at + lanes[i].start + end - t)
        begin(i, t + now - at - lanes[i].start, now)
      }
      if (sources.length) begun ??= { t, at }
    },
    /** The Project time that leaves the speaker now, which the picture keeps to; undefined while no sound is due. */
    heard(): number | undefined {
      const { contextTime = 0, performanceTime = 0 } = begun ? (ctx.getOutputTimestamp?.() ?? {}) : {}
      return begun && contextTime ? withThem(out, begun.t + contextTime + (performance.now() - performanceTime) / 1000 - begun.at) : undefined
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

/** The peaks from bucket a up to b as at most n steps, each the loudest of its buckets: [bucket it begins at, loudest]. Steps begin at the same buckets whatever a is, so a scroll changes none. */
export function peaksBetween(p: readonly number[], a: number, b: number, n: number): [at: number, top: number][] {
  const step = Math.max(1, Math.ceil((b - a) / Math.max(1, n)))
  const steps: [number, number][] = []
  for (let i = Math.floor(Math.max(0, a) / step) * step; i < Math.min(b, p.length); i += step) {
    let top = 0
    for (let j = i; j < i + step && j < p.length; j++) top = Math.max(top, p[j])
    steps.push([i, top])
  }
  return steps
}
/** wavePath of such steps, up to bucket `end`, in the units of the whole wave. */
export function pathBetween(steps: [at: number, top: number][], end: number) {
  if (!steps.length) return ''
  const ends = steps.map((_, i) => steps[i + 1]?.[0] ?? end)
  const top = steps.map(([at, v], i) => `L${at} ${num(-v)}L${ends[i]} ${num(-v)}`).join('')
  const bottom = steps.map(([at, v], i) => `L${ends[i]} ${num(v)}L${at} ${num(v)}`).reverse().join('')
  return `M${steps[0][0]} 0${top}${bottom}Z`
}

const num = (n: number) => +n.toFixed(3)
/** An SVG path of the peaks, mirrored about y 0, one unit wide per bucket: viewBox `0 -1 peaks.length 2`. */
export function wavePath(p: number[]) {
  const top = p.map((v, i) => `L${i} ${num(-v)}L${i + 1} ${num(-v)}`).join('')
  const bottom = p.map((v, i) => `L${i + 1} ${num(v)}L${i} ${num(v)}`).reverse().join('')
  return `M0 0${top}${bottom}Z`
}
