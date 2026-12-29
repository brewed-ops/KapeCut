import { cameraOf, type CameraTold } from './camera-path.ts'
import { Camera, type Seen, type Shift } from './camera.ts'
import { AHEAD, HardCuts, lookOf, slowCuts, type Cut, type Look } from './cuts.ts'
import { eachFrame, probe, type Info, type Source, type View } from './frames.ts'
import { soundStarts, type Sound } from './sounds.ts'
import { CELL, changeOf, grid, mainColors, Things, type Color, type Move } from './things.ts'

// Measures a video from its Frames: where it cuts, how the camera moves, what else moves, from which Frame, how long and on which
// curve, its colours and where its sounds start (#116). No AI, and nothing of its picture or sound comes out: numbers only.
// Imports nothing but Node and its own folder, by full names: Node runs it as it is, for scripts/template-video.mjs too.

export type { CameraMove, CameraTold } from './camera-path.ts'
export type { Curve } from './curves.ts'
export type { Cut } from './cuts.ts'
export type { Source } from './frames.ts'
export type { Move } from './things.ts'

const SHORT = 270 // the short side the Frames are read at: small enough to be quick, a move of 0.2% of the picture still shows
const LOOSE = 0.03 // a curve further off than this is not the move's

/** What is being done. Frames only: done of `of` are measured. `of` is right from the start when the file's own length is. */
export type Progress = { doing: 'sound' | 'frames'; done: number; of: number }

/** Between two cuts. from: its first Frame; to: the first of the next one. rests: where nothing at all moves, for 0.2 s or more. colors: most first, none for HDR. */
export type Scene = { from: number; to: number; colors: { color: string; share: number }[]; camera: CameraTold; rests: { from: number; to: number }[] }

/** Frame f is at f / fps seconds. */
export type Measured = {
  width: number
  height: number
  fps: number
  /** False: a phone or screen recording. Its Frames are counted at a steady rate, so a time can be one Frame off. */
  steady: boolean
  frames: number
  seconds: number
  cuts: (Cut & { time: number })[]
  /** The video itself fades in, or out. */
  opens: Cut | null
  closes: Cut | null
  flashes: { frame: number; time: number }[]
  scenes: Scene[]
  moves: Move[]
  sound: boolean
  sounds: (Sound & { frame: number })[]
  pace: { cutsPerMinute: number; middle: number; shortest: number; longest: number; startsPerSecond: number }
}

const round = (n: number, d = 1000) => Math.round(n * d) / d
const hex = (rgb: number[]) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`

/** The video is longer than was allowed. */
export class TooLong extends Error {}

type Options = {
  stop: AbortSignal
  progress?: (p: Progress) => void
  /** [x, y, w, h] in the video's pixels, to look at one thing only, closer. */
  box?: number[]
  /** Seconds. A longer one throws TooLong. */
  most?: number
  /** Frames of a move that can be looked at in one go: each takes 0.4 MB while it runs. */
  keep?: number
  /** Every move, however small, and how far it is in each Frame. */
  steps?: boolean
}

export async function measure(source: Source, o: Options): Promise<Measured> {
  const info = await probe(source, o.stop)
  if (!info) throw new Error('it is not a video ffmpeg can read')
  const { box, most = Infinity } = o
  if (box && !(box.length === 4 && box.every(Number.isInteger) && box[0] >= 0 && box[1] >= 0 && box[2] >= 8 && box[3] >= 8 && box[0] + box[2] <= info.width && box[1] + box[3] <= info.height))
    throw new Error(`the box must be x,y,w,h in whole pixels inside the ${info.width}x${info.height} picture, at least 8 each way`)
  if (info.duration > most + 1) throw new TooLong()
  const guess = Math.max(1, Math.round(info.duration * info.fps))
  o.progress?.({ doing: 'sound', done: 0, of: guess })
  // Some files name a sound they do not hold, or one no ffmpeg knows: the picture is worth measuring all the same.
  let sound = info.sound
  const sounds = sound
    ? await soundStarts(source, o.stop).catch((e) => {
        if (o.stop.aborted) throw e
        sound = false
        return []
      })
    : []
  o.progress?.({ doing: 'frames', done: 0, of: guess })
  const whole = await look(source, info, viewOf(info), o)
  const { frames, looks, seen, colors, hard, flashes } = whole
  const { fps } = info
  // The box has its own moves; the cuts are the whole picture's.
  const { moves } = box ? await look(source, info, viewOf(info, box), o, hard) : whole
  const { cuts, opens, closes } = slowCuts(looks, hard, flashes, fps, {
    wide: Math.ceil(grid(viewOf(info)).cols / 2),
    cell: 2 * CELL,
    moved: (from, to) => seen.slice(from + 1, to + 1).reduce((all: Shift, { step }) => (step ? Camera.both(step, all) : all), { a: 1, b: 0, tx: 0, ty: 0 }),
  })
  const view = viewOf(info)
  const scenes: Scene[] = []
  for (const [i, from] of [0, ...cuts.map((c) => c.frame)].entries()) {
    await new Promise(setImmediate) // so a stop comes through
    if (o.stop.aborted) throw new Error('stopped')
    const to = cuts[i]?.frame ?? frames
    // While one picture goes over into the other, neither says what its camera does.
    const calm = [Math.max(from, i ? cuts[i - 1].to : 0), cuts[i] ? Math.min(to, cuts[i].from + (cuts[i].from < to ? 1 : 0)) : to]
    const rests: Scene['rests'] = []
    for (let f = from + 1, start = from; f <= to; f++)
      if (f === to || looks[f].share > 0) {
        if (f - start >= 0.2 * fps) rests.push({ from: start, to: f })
        start = f
      }
    const last = Math.max(from, cuts[i] ? Math.min(to, cuts[i].from) - 1 : to - 1)
    scenes.push({ from, to, colors: info.hdr ? [] : colors[last].map((c) => ({ color: hex(c.rgb), share: round(c.share) })), camera: cameraOf(seen, calm[0], Math.max(calm[0], calm[1]), { ...view, fps }), rests })
  }
  // What the camera does is told once, not again as one large thing that moves; nor is a change from scene to scene.
  const own = box
    ? moves
    : moves.filter((m) => {
        if (cuts.some((c) => c.to > c.from && m.first >= c.from - 1 && m.last <= c.to + 1)) return false
        const { camera } = scenes.filter((s) => m.first >= s.from).at(-1) ?? scenes[0]
        const large = m.box.w * m.box.h > 0.5 * info.width * info.height
        // A speck that follows no curve: hair, a hand, grain.
        if (!o.steps && m.off > 0.1 && m.way !== 'changes' && m.box.w * m.box.h < 0.01 * info.width * info.height) return false
        return !(large && (m.off > LOOSE || m.curve === null) && (camera.state !== 'still' || m.last - m.first > fps))
      })
  const longs = scenes.map((s) => (s.to - s.from) / fps).sort((a, b) => a - b)
  const seconds = frames / fps
  const at = (frame: number) => ({ frame, time: round(frame / fps) })
  return {
    width: info.width,
    height: info.height,
    fps,
    steady: info.steady,
    frames,
    seconds: round(seconds),
    cuts: cuts.map((c) => ({ ...c, time: round(c.frame / fps) })),
    opens,
    closes,
    flashes: flashes.sort((a, b) => a.frame - b.frame).map((f) => at(f.frame)),
    scenes,
    moves: own,
    sound,
    sounds: sounds.filter((s) => s.time < seconds).map((s) => ({ ...s, frame: Math.round(s.time * fps) })),
    pace: { cutsPerMinute: round((cuts.length * 60) / seconds, 10), middle: round(longs[longs.length >> 1]), shortest: round(longs[0]), longest: round(longs.at(-1)!), startsPerSecond: round((own.length + cuts.length) / seconds, 100) },
  }
}

function viewOf(info: Info, box?: number[]): View {
  const [bw, bh] = box ? [box[2], box[3]] : [info.width, info.height]
  // The whole picture with a short side of SHORT; a box as sharp as it is, up to the same number of pixels.
  const scale = box ? Math.min(1, Math.sqrt((SHORT * SHORT * 2) / (bw * bh))) : SHORT / Math.min(bw, bh)
  return { box, scale, w: Math.round(bw * scale), h: Math.round(bh * scale) }
}

/** Once through the video. known: its cuts, when they are not to be looked for. */
async function look(source: Source, info: Info, view: View, o: Options, known?: Cut[]) {
  const looks: Look[] = []
  const seen: Seen[] = []
  const colors: Color[][] = []
  const finder = new HardCuts()
  const hard = known ?? finder.cuts
  const isCut = known ? ((all) => (f: number) => all.has(f))(new Set(known.map((c) => c.frame))) : (f: number) => finder.cuts.some((c) => c.frame === f)
  const camera = known ? null : new Camera(view.w, view.h)
  const things = new Things(view, { lag: Math.max(AHEAD + 6, Math.round(info.fps)), keep: o.keep ?? 240, progress: !!o.steps })
  const guess = Math.max(1, Math.round(info.duration * info.fps))
  const { cols, rows } = grid(view)
  const [sw, sh] = [Math.ceil(cols / 2), Math.ceil(rows / 2)]
  const tooLong = new AbortController()
  let told = 0
  const frames = await eachFrame(source, info, view, AbortSignal.any([o.stop, tooLong.signal]), (px, f) => {
    if (o.most && f > (o.most + 1) * info.fps) return tooLong.abort() // the length in the file's header may be missing or wrong
    const before = things.before()
    const change = before && changeOf(px, before, view, colors[f - 1][0].rgb)
    colors.push(mainColors(px))
    if (camera) {
      const small = smaller(px, view, sw, sh)
      const { step, ...rest } = camera.next(px)
      seen.push({ step, ...rest })
      looks.push({ diff: change?.diff ?? 0, replaced: !!change?.replaced, mostly: !!change?.mostly, share: change?.share ?? 0, small, ...lookOf(small), ...rest })
      if (f > AHEAD) finder.at(looks, f - AHEAD)
    }
    things.next(px, change, isCut)
    if (!known && (Date.now() - told > 100 || f + 1 === guess)) {
      told = Date.now()
      o.progress?.({ doing: 'frames', done: f + 1, of: Math.max(guess, f + 1) })
    }
  }).catch((e) => {
    if (tooLong.signal.aborted && !o.stop.aborted) throw new TooLong()
    throw e
  })
  if (camera) for (let f = Math.max(1, frames - AHEAD); f < frames; f++) finder.at(looks, f)
  things.end(isCut)
  if (!known) o.progress?.({ doing: 'frames', done: frames, of: frames })
  return { frames, looks, seen, colors, hard, flashes: finder.flashes, moves: things.moves }
}

/** The picture a few colours wide: each the mean of a square of 2 cells. */
function smaller(px: Uint8Array, { w, h }: View, sw: number, sh: number) {
  const sums = new Float64Array(sw * sh * 3)
  const counts = new Uint16Array(sw * sh)
  for (let y = 0, i = 0; y < h; y++) {
    const row = Math.floor(y / (2 * CELL)) * sw
    for (let x = 0; x < w; x++, i += 3) {
      const at = row + ((x / (2 * CELL)) | 0)
      counts[at]++
      sums[3 * at] += px[i]
      sums[3 * at + 1] += px[i + 1]
      sums[3 * at + 2] += px[i + 2]
    }
  }
  return Uint8Array.from(sums, (v, i) => Math.round(v / counts[Math.floor(i / 3)]))
}
