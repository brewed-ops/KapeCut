// Measures a video from its Frames: where it cuts, what moves, from which Frame, how long and on which curve, its colours
// and where its sounds start. For scripts/template-video.mjs; what the numbers mean is in docs/agents/template-from-video.md.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

const SHORT = 270 // the short side the Frames are read at: small enough to be quick, a move of 0.2% of the picture still shows
const CELL = 9 // changes are looked for in squares of this many pixels
const GAP = 3 // a move may hold still this many Frames (one drawn at 8 to 15 pictures a second) and is still one move
const HZ = 16_000

/** What ffprobe says. Frames are counted at one steady rate, so Frame f is always at f / fps, also in a phone's video. */
export function probe(file) {
  if (!existsSync(file)) throw new Error(`${file} is not there`)
  let info
  try {
    info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate,avg_frame_rate,duration:stream_side_data=rotation:stream_disposition=attached_pic:format=duration', '-of', 'json', file], { encoding: 'utf8', timeout: 30_000, stdio: ['ignore', 'pipe', 'ignore'] }))
  } catch {
    throw new Error(`${file} is not a video ffmpeg can read`)
  }
  const video = info.streams?.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)
  const rate = (text) => {
    const [n, d] = String(text).split('/').map(Number)
    return n / d
  }
  const [real, average] = [rate(video?.r_frame_rate), rate(video?.avg_frame_rate)]
  if (!video || !(average > 0)) throw new Error(`${file} is not a video ffmpeg can read`)
  const steady = Math.abs(real - average) < 0.02 * average
  // An uneven one names the rate that fits all its Frames: good when it is a normal one, else (90000) their average.
  const named = steady || (real > average && real <= 61)
  const fpsText = named ? video.r_frame_rate : String(Math.max(1, Math.round(average)))
  const turned = (video.side_data_list ?? []).some((d) => Math.abs(d.rotation ?? 0) % 180 === 90)
  const [width, height] = turned ? [video.height, video.width] : [video.width, video.height]
  return { width, height, fps: named ? real : Number(fpsText), fpsText, steady, duration: Number(video.duration) || Number(info.format?.duration) || 0, sound: info.streams.some((s) => s.codec_type === 'audio') }
}

/** Calls each(pixels, f) for every Frame in order, as rgb24 at w x h, of the whole picture or of a box in it. pixels is only good during the call. */
async function eachFrame(file, { fpsText }, { w, h, box }, each) {
  const ff = spawn('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:V:0', '-vf', `fps=${fpsText}:start_time=0,format=rgb24${box ? `,crop=${box[2]}:${box[3]}:${box[0]}:${box[1]}` : ''},scale=${w}:${h}:flags=area`, '-f', 'rawvideo', '-'], { stdio: ['ignore', 'pipe', 'pipe'] })
  let said = ''
  ff.stderr.on('data', (d) => (said += d))
  const ended = new Promise((done, fail) => ff.on('error', fail).on('close', done))
  ended.catch(() => {}) // awaited below
  const frame = Buffer.alloc(w * h * 3)
  let [filled, f] = [0, 0]
  for await (const chunk of ff.stdout)
    for (let at = 0; at < chunk.length; ) {
      const n = chunk.copy(frame, filled, at)
      at += n
      filled += n
      if (filled === frame.length) {
        each(frame, f++)
        filled = 0
      }
    }
  if ((await ended) !== 0 || !f) throw new Error(`ffmpeg could not read ${file}: ${said.trim().split('\n')[0]}`)
  return f
}

const hex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`

/** The colours that fill a picture, most first: [{ rgb, share }]. Near ones count as one. */
function mainColors(px, max = 6) {
  const bins = new Map()
  for (let i = 0; i < px.length; i += 3) {
    const key = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4)
    const bin = bins.get(key) ?? [0, 0, 0, 0]
    bin[0]++, (bin[1] += px[i]), (bin[2] += px[i + 1]), (bin[3] += px[i + 2])
    bins.set(key, bin)
  }
  const out = []
  for (const [n, r, g, b] of [...bins.values()].sort((a, b) => b[0] - a[0])) {
    const rgb = [r / n, g / n, b / n]
    const near = out.find((c) => c.rgb.every((v, i) => Math.abs(v - rgb[i]) < 24))
    if (near) near.share += (n * 3) / px.length
    else if (out.length < 24) out.push({ rgb, share: (n * 3) / px.length })
  }
  return out.sort((a, b) => b.share - a.share).filter((c) => c.share >= 0.004).slice(0, max)
}

const CURVES = {
  linear: (x) => x,
  'out-2': (x) => 1 - (1 - x) ** 2,
  'out-3': (x) => 1 - (1 - x) ** 3,
  'out-4': (x) => 1 - (1 - x) ** 4,
  'out-5': (x) => 1 - (1 - x) ** 5,
  'in-2': (x) => x ** 2,
  'in-3': (x) => x ** 3,
  'in-out-2': (x) => (x < 0.5 ? 2 * x ** 2 : 1 - (2 - 2 * x) ** 2 / 2),
  'in-out-3': (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2),
  back: (x) => 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2,
}

/**
 * The curve that lies closest to points [{ f, v, weight }]: where it starts, how long it is, and how far off it stays
 * (0 to 1). An ease-out has stopped to the eye well before its end, so the last Frame that changed is not its length.
 */
function fit(points, first, last) {
  const seen = last - first + 1
  const total = points.reduce((s, p) => s + p.weight, 0)
  let best = null
  const spread = Math.max(...points.map((p) => p.v)) - Math.min(...points.map((p) => p.v))
  for (const [curve, ease] of Object.entries(CURVES))
    // A curve that starts fast shows in the next Frame, so it began within one Frame of the first change. (An ease-out
    // begun earlier is the same curve from another place, so the points alone cannot tell.) A slow start shows later.
    for (let start = first - (curve.startsWith('in') ? 4 : 1); start < first; start += 0.25)
      for (let long = Math.max(1, seen * 0.8); long <= seen * 2.2 + 2; long += 0.25) {
        // Where it comes from and goes to follow from the points: least squares on v = a + b * ease.
        let [sx, sy, sxx, sxy] = [0, 0, 0, 0]
        const xs = points.map((p) => ease(Math.min(1, Math.max(0, (p.f - start) / long))))
        points.forEach((p, i) => ((sx += p.weight * xs[i]), (sy += p.weight * p.v), (sxx += p.weight * xs[i] ** 2), (sxy += p.weight * xs[i] * p.v)))
        const det = total * sxx - sx * sx
        if (det < 1e-9) continue
        const b = (total * sxy - sx * sy) / det
        const a = (sy - b * sx) / total
        const off = Math.sqrt(points.reduce((s, p, i) => s + p.weight * (a + b * xs[i] - p.v) ** 2, 0) / total) / (spread || 1)
        if (!best || off < best.off - 1e-6) best = { curve, start, long, off, a, b }
      }
  return best
}

/** Moments a sound starts, in seconds: it gets clearly louder within 20 ms. */
function soundStarts(file) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', String(HZ), '-f', 's16le', '-'], { maxBuffer: 1 << 30, timeout: 300_000 })
  const hop = HZ / 100
  const db = []
  for (let i = 0; i + hop <= raw.length / 2; i += hop) {
    let sum = 0
    for (let j = i; j < i + hop; j++) sum += (raw.readInt16LE(j * 2) / 32768) ** 2
    db.push(10 * Math.log10(sum / hop + 1e-10))
  }
  const out = []
  for (let i = 0; i < db.length; i++) {
    const before = Math.max(-60, ...db.slice(Math.max(0, i - 6), Math.max(0, i - 1)))
    if (db[i] > -40 && db[i] - before > 6 && !(i / 100 - out.at(-1)?.time < 0.12)) out.push({ time: i / 100, db: Math.round(db[i]) })
  }
  return out
}

/** How much each Frame differs from the one before, and in which cells. */
async function changes(file, info, view) {
  const { w, h } = view
  const [cols, rows] = [Math.ceil(w / CELL), Math.ceil(h / CELL)]
  const prev = Buffer.alloc(w * h * 3)
  const stats = []
  const frames = await eachFrame(file, info, view, (px, f) => {
    const s = { diff: 0, active: [], sharp: new Set(), replaced: false }
    if (f > 0) {
      const sums = new Float64Array(cols * rows * 3)
      const strong = new Uint16Array(cols * rows)
      const ground = mainColors(prev, 1)[0].rgb
      let [things, gone, changed] = [0, 0, 0]
      for (let y = 0, i = 0; y < h; y++)
        for (let x = 0; x < w; x++, i += 3) {
          const cell = Math.floor(y / CELL) * cols + Math.floor(x / CELL)
          const [dr, dg, db] = [px[i] - prev[i], px[i + 1] - prev[i + 1], px[i + 2] - prev[i + 2]]
          const d = Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db))
          sums[cell * 3] += dr
          sums[cell * 3 + 1] += dg
          sums[cell * 3 + 2] += db
          if (d > 16) strong[cell]++
          if (d > 24) changed++
          if (Math.max(Math.abs(prev[i] - ground[0]), Math.abs(prev[i + 1] - ground[1]), Math.abs(prev[i + 2] - ground[2])) > 24) {
            things++
            if (d > 24) gone++
          }
        }
      for (let c = 0; c < strong.length; c++) {
        // The sum over a cell, not pixel by pixel: film grain cancels out.
        const sum = Math.max(Math.abs(sums[c * 3]), Math.abs(sums[c * 3 + 1]), Math.abs(sums[c * 3 + 2]))
        s.diff += sum
        if (strong[c] >= 3 || sum > CELL * CELL * 1.2) s.active.push(c)
      }
      for (const c of s.active) if (strong[c] >= 3) s.sharp.add(c)
      s.diff /= w * h
      s.replaced = changed > w * h * 0.5 || (things > w * h * 0.003 && gone >= things / 2)
    }
    stats.push(s)
    px.copy(prev)
  })
  return { stats, frames }
}

/** A cut: most of what was on the picture is replaced in one Frame, and the Frames beside it change far less. */
function findCuts({ stats, frames }) {
  const cuts = []
  for (let f = 1; f < frames; f++) {
    const beside = Math.max(f > 1 && cuts.at(-1) !== f - 1 ? stats[f - 1].diff : 0, stats[f + 1]?.diff ?? 0)
    if (stats[f].replaced && stats[f].diff > 2 * beside) cuts.push(f)
  }
  return cuts
}

/** Everything measured. box: [x, y, w, h] in the video's pixels, to look at one thing only, closer. */
export async function measure(file, { box } = {}) {
  const info = probe(file)
  if (box && !(box.length === 4 && box.every(Number.isInteger) && box[0] >= 0 && box[1] >= 0 && box[2] >= 8 && box[3] >= 8 && box[0] + box[2] <= info.width && box[1] + box[3] <= info.height))
    throw new Error(`the box must be x,y,w,h in whole pixels inside the ${info.width}x${info.height} picture, at least 8 each way`)
  const view = (at) => {
    const [bw, bh] = at ? [at[2], at[3]] : [info.width, info.height]
    // The whole picture with a short side of SHORT; a box as sharp as it is, up to the same number of pixels.
    const scale = at ? Math.min(1, Math.sqrt((SHORT * SHORT * 2) / (bw * bh))) : SHORT / Math.min(bw, bh)
    return { box: at, scale, w: Math.round(bw * scale), h: Math.round(bh * scale) }
  }
  const whole = await changes(file, info, view())
  const cuts = findCuts(whole)
  const looked = view(box)
  const { stats, frames } = box ? await changes(file, info, looked) : whole
  const { w, h, scale } = looked
  const [cols, rows] = [Math.ceil(w / CELL), Math.ceil(h / CELL)]
  const isCut = new Set(cuts)

  // A move: changing cells that touch, in Frames that follow each other. A cut ends every move.
  const groups = []
  const lastIn = new Array(cols * rows).fill(null) // the group each cell was last in
  const root = (g) => {
    while (g.into) g = g.into
    return g
  }
  for (let f = 1; f < frames; f++) {
    if (isCut.has(f)) {
      lastIn.fill(null)
      continue
    }
    const now = new Set(stats[f].active)
    for (const c of now) {
      let mine = null
      const join = (g) => {
        if (!g) return
        g = root(g)
        if (!mine) mine = g
        else if (mine !== g) {
          for (const cell of g.cells) mine.cells.add(cell)
          for (const at of g.at) mine.at.add(at)
          mine.sharp ||= g.sharp
          g.into = mine
        }
      }
      const [x, y] = [c % cols, Math.floor(c / cols)]
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const [nx, ny] = [x + dx, y + dy]
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
          const g = lastIn[ny * cols + nx]
          if (g && f - g.f <= GAP + 1) join(g.group)
        }
      if (!mine) groups.push((mine = { cells: new Set(), at: new Set(), sharp: false }))
      mine.cells.add(c)
      mine.at.add(f)
      mine.sharp ||= stats[f].sharp.has(c)
      lastIn[c] = { f, group: mine }
    }
  }
  const moves = groups
    // Compression makes flat areas flicker by a few levels: that is short and faint, or a speck.
    .filter((g) => !g.into && (g.sharp ? g.at.size > 1 || g.cells.size > 3 : g.at.size > 5))
    .map((g) => {
      const at = [...g.at].sort((a, b) => a - b)
      return { first: at[0], last: at.at(-1), at: g.at, cells: [...g.cells] }
    })
    .sort((a, b) => a.first - b.first || a.cells[0] - b.cells[0])

  // Again through the video: each move's picture just before and after it, and each Scene's colours halfway and at its end.
  const scenes = [0, ...cuts].map((from, i) => ({ from, to: cuts[i] ?? frames }))
  const crop = (m, px) => {
    const out = []
    for (const c of m.cells)
      for (let y = Math.floor(c / cols) * CELL; y < Math.min(h, (Math.floor(c / cols) + 1) * CELL); y++)
        for (let x = (c % cols) * CELL; x < Math.min(w, ((c % cols) + 1) * CELL); x++) out.push(px[(y * w + x) * 3], px[(y * w + x) * 3 + 1], px[(y * w + x) * 3 + 2])
    return Buffer.from(out)
  }
  await eachFrame(file, info, looked, (px, f) => {
    for (const m of moves) {
      if (f === m.first - 1) m.before = crop(m, px)
      if (f === m.last) m.after = crop(m, px)
    }
    for (const s of scenes) if (f === s.to - 1) s.colors = mainColors(px).map((c) => ({ color: hex(c.rgb), share: Math.round(c.share * 1000) / 1000 }))
  })
  // What a move is seen against: the emptier of the two pictures, or for a thing in both, their main colour.
  const busy = (px) => 1 - mainColors(px, 1)[0].share
  for (const m of moves) {
    const [a, b] = [busy(m.before), busy(m.after)]
    m.way = a < b / 3 ? 'in' : b < a / 3 ? 'out' : 'moves'
    const flat = mainColors(m.before, 1)[0].rgb
    m.against = m.way === 'in' ? m.before : m.way === 'out' ? m.after : Buffer.from(Array.from(m.before, (_, i) => flat[i % 3]))
    m.points = []
    const cut = scenes.find((s) => m.first >= s.from && m.first < s.to)
    m.window = [Math.max(cut.from, m.first - 4), Math.min(cut.to - 1, m.last + 4)]
  }

  // And once more: where each moving thing is in every Frame, how big, and how much of it shows.
  await eachFrame(file, info, looked, (px, f) => {
    for (const m of moves) {
      if (f < m.window[0] || f > m.window[1]) continue
      let [mass, mx, my, peak, i] = [0, 0, 0, 0, 0]
      const seen = []
      for (const c of m.cells)
        for (let y = Math.floor(c / cols) * CELL; y < Math.min(h, (Math.floor(c / cols) + 1) * CELL); y++)
          for (let x = (c % cols) * CELL; x < Math.min(w, ((c % cols) + 1) * CELL); x++, i += 3) {
            const p = (y * w + x) * 3
            const v = Math.max(Math.abs(px[p] - m.against[i]), Math.abs(px[p + 1] - m.against[i + 1]), Math.abs(px[p + 2] - m.against[i + 2]))
            if (v <= 5) continue
            mass += v
            mx += v * x
            my += v * y
            if (v > peak) peak = v
            seen.push(x, y, v)
          }
      if (!mass) {
        m.points.push({ f, mass: 0, peak: 0 })
        continue
      }
      mx /= mass
      my /= mass
      let [vx, vy] = [0, 0]
      for (let k = 0; k < seen.length; k += 3) (vx += seen[k + 2] * (seen[k] - mx) ** 2), (vy += seen[k + 2] * (seen[k + 1] - my) ** 2)
      m.points.push({ f, mass, peak, x: mx, y: my, w: Math.sqrt((12 * vx) / mass), h: Math.sqrt((12 * vy) / mass) })
    }
  })

  const px = (n) => Math.round(n / scale)
  const round = (n, d = 100) => Math.round(n * d) / d
  const told = moves.map((m) => {
    const xs = m.cells.map((c) => c % cols)
    const ys = m.cells.map((c) => Math.floor(c / cols))
    const [x, y] = [Math.min(...xs) * CELL, Math.min(...ys) * CELL]
    const out = {
      first: m.first,
      last: m.last,
      drawn: m.at.size,
      way: m.way,
      box: { x: px(x) + (box?.[0] ?? 0), y: px(y) + (box?.[1] ?? 0), w: px(Math.min(w, (Math.max(...xs) + 1) * CELL) - x), h: px(Math.min(h, (Math.max(...ys) + 1) * CELL) - y) },
    }
    if (m.first === m.last) return { ...out, how: 'at once', start: m.first - 1, long: 1, curve: 'none', off: 0, by: {}, progress: [] }
    const most = Math.max(...m.points.map((p) => p.mass))
    const full = Math.max(...m.points.map((p) => p.peak))
    const shown = m.points.filter((p) => p.mass > most * 0.01)
    const range = (key) => Math.max(...shown.map((p) => p[key])) - Math.min(...shown.map((p) => p[key]))
    const key = ['w', 'h', 'x', 'y'].map((k) => [k, range(k)]).sort((a, b) => b[1] - a[1])[0]
    // Under 1.5 pixels of travel the thing stands still: what changes is how much of it shows.
    const still = key[1] < 1.5
    // A Frame that repeats the one before it (drawn in steps, or dropped by a phone) says nothing about the curve.
    const fresh = (p) => p.f < m.first || p.f > m.last || m.at.has(p.f)
    const points = still
      ? m.points.filter(fresh).map((p) => ({ f: p.f, v: p.mass / most, weight: 1 }))
      : shown.filter(fresh).map((p) => ({ f: p.f, v: p[key[0]], weight: p.mass / most }))
    const best = fit(points, m.first, m.last)
    const faint = Math.min(...m.points.filter((p) => p.f >= m.first && p.f <= m.last).map((p) => p.peak)) < full * 0.7
    const by = still || !best ? {} : { [key[0]]: px(best.b) }
    return {
      ...out,
      how: still ? 'fades' : [key[0] === 'w' || key[0] === 'h' ? 'grows or shrinks' : 'slides', m.way !== 'moves' && faint ? 'and fades' : ''].filter(Boolean).join(' '),
      start: round(best?.start ?? m.first - 1),
      long: round(best?.long ?? m.last - m.first + 1),
      curve: best?.curve ?? 'none',
      off: round(best?.off ?? 0, 1000),
      by,
      progress: best ? points.filter((p) => p.f >= m.first - 1 && p.f <= m.last).map((p) => ({ frame: p.f, at: round((p.v - best.a) / best.b) })) : [],
    }
  })
  return {
    ...info,
    frames,
    cuts: cuts.map((frame) => ({ frame, time: round(frame / info.fps, 1000) })),
    scenes,
    moves: told,
    sounds: info.sound ? soundStarts(file).map((s) => ({ ...s, frame: Math.round(s.time * info.fps) })) : [],
  }
}
