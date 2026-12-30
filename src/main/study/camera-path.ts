import type { Doubt, Seen } from './camera.ts'
import { CURVES, fit, type Curve } from './curves.ts'

/**
 * One move of the camera. start and long in Frames; start can lie between two.
 * pan and tilt: the camera's way (the picture goes the other), size in widths and heights of the picture. zoom: size is how many
 * times larger things get (under 1: smaller). turn: the picture's way, in degrees. curve null: no plain one fits. off: how far it is from the curve, 0 to 1.
 * whip: so fast that the picture smears.
 */
export type CameraMove = { kind: 'pan' | 'tilt' | 'zoom' | 'turn'; way: 'left' | 'right' | 'up' | 'down' | 'in' | 'out' | 'clockwise' | 'counterclockwise'; start: number; long: number; size: number; curve: Curve | null; off: number; whip: boolean }
/** state 'unsure': too much of it cannot be told, so no moves are named; doubts say where, and why. shake: as a part of the picture's short side, and swings a second. */
export type CameraTold = { state: 'still' | 'moves' | 'unsure'; moves: CameraMove[]; shake: { size: number; perSecond: number } | null; doubts: { from: number; to: number; why: Doubt }[] }

const round = (n: number, d = 100) => Math.round(n * d) / d
/** Each number as the mean of those around it, those close by counting most. */
function smooth(p: number[], wide: number) {
  const reach = Math.ceil(2.5 * wide)
  const weights = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * wide * wide)))
  return p.map((_, i) => {
    let [sum, all] = [0, 0]
    // The same reach on both sides, so an end does not pull.
    const side = Math.min(reach, i, p.length - 1 - i)
    for (let k = -side; k <= side; k++) {
      sum += weights[k + reach] * p[i + k]
      all += weights[k + reach]
    }
    return sum / all
  })
}
const middle = (all: number[]) => [...all].sort((a, b) => a - b)[all.length >> 1] ?? 0

// Slower or smaller than this is not told: least speed a second, least size.
const KINDS = {
  pan: { least: 0.006, size: 0.012, ways: ['right', 'left'] },
  tilt: { least: 0.006, size: 0.012, ways: ['up', 'down'] },
  zoom: { least: 0.005, size: 0.014, ways: ['in', 'out'] },
  turn: { least: 0.15, size: 0.5, ways: ['clockwise', 'counterclockwise'] },
} as const

/** What the camera does from Frame from up to to, from what was seen of each Frame against the one before. */
export function cameraOf(seen: Seen[], from: number, to: number, { w, h, fps }: { w: number; h: number; fps: number }): CameraTold {
  const out: CameraTold = { state: 'still', moves: [], shake: null, doubts: [] }
  const short = Math.min(w, h)
  let unknown = 0
  const runs: { at: number; steps: Seen[] }[] = [{ at: from, steps: [] }]
  for (let f = from + 1; f < to; ) {
    let end = f
    while (end < to && !seen[end].step) end++
    if (end > f) {
      unknown += end - f
      const whys = seen.slice(f, end).map((s) => s.doubt ?? 'lost')
      const why = (['lost', 'flat', 'apart'] as const).reduce((a, b) => (whys.filter((x) => x === b).length > whys.filter((x) => x === a).length ? b : a))
      // For a moment only: it goes on as it was.
      const short = why !== 'lost' && end - f < 0.4 * fps && f > from + 3 && end < to - 3
      if (end - f > 2) {
        const last = out.doubts.at(-1)
        if (last && f - last.to < fps / 4) Object.assign(last, { to: end })
        else out.doubts.push({ from: f, to: end, why })
      }
      if (end - f > 2 && !short) runs.push({ at: end - 1, steps: [] })
      else runs.at(-1)!.steps.push(...seen.slice(f, end))
      f = end
    } else runs.at(-1)!.steps.push(seen[f++])
  }
  /** The moves along one path that are larger than `more`, and at most `loose` off a plain curve; those are taken out of the path. With a hand that shakes, an uneven one counts too when it is large. */
  const find = (kind: keyof typeof KINDS, p: number[], more: number, wide: number, loose: number, at: number) => {
    const { least, size, ways } = KINDS[kind]
    const calm = smooth(p, wide)
    const speed = calm.map((v, i) => (i ? (v - calm[i - 1]) * fps : 0))
    for (let i = 1; i < p.length; ) {
      const way = Math.sign(speed[i])
      if (!(Math.abs(speed[i]) > least)) {
        i++
        continue
      }
      let [end, peak] = [i, 0]
      for (let k = i; k < p.length && k - end <= 0.1 * fps + 1; k++)
        if (speed[k] * way > Math.max(least, 0.02 * peak)) {
          end = k
          peak = Math.max(peak, speed[k] * way)
        }
      let [first, last] = [i, end]
      i = end + 1
      while (first < last && speed[first] * way < 0.03 * peak) first++
      while (last > first && speed[last] * way < 0.03 * peak) last--
      const by = Math.abs(calm[last] - calm[first - 1])
      if (by < Math.max(size, more)) continue
      const pad = Math.max(2, Math.round((last - first) * 0.15))
      const points = p.flatMap((v, f) => (f >= first - 1 - pad && f <= last + pad ? [{ f: at + f, v, weight: 1 }] : []))
      const curve = fit(points, at + first, at + last)
      if (!curve || (curve.off > loose && !(loose === 0.06 && by > 2 * more))) continue
      const plain = curve.off <= Math.max(0.03, Math.min(loose, 0.06))
      const start = Math.max(from, at, plain ? curve.start : at + first - 1)
      const long = Math.min(to - 1, plain ? curve.start + curve.long : at + last) - start
      const real = p[last] - p[first - 1]
      out.moves.push({ kind, way: ways[way > 0 ? 0 : 1], start: round(start), long: round(long), size: kind === 'zoom' ? round(2 ** real, 1000) : round(Math.abs(real), 1000), curve: plain ? curve.curve : null, off: round(curve.off, 1000), whip: (kind === 'pan' || kind === 'tilt') && peak > 1.5 })
      const slow = smooth(p, wide)
      const done = plain ? p.map((_, f) => curve.a + curve.b * CURVES[curve.curve](Math.min(1, Math.max(0, (at + f - curve.start) / curve.long)))) : p.map((_, f) => slow[Math.min(last, Math.max(first - 1, f))])
      for (let f = 0; f < p.length; f++) p[f] -= done[f]
    }
  }
  const shakes: { size: number; swings: number; frames: number }[] = []
  for (const { at, steps } of runs) {
    if (steps.length < 4) continue
    const [x, y, z, r] = [[0], [0], [0], [0]]
    for (const [i, { step }] of steps.entries()) {
      // What is not known is as the Frames beside it.
      const s = step ?? (steps.slice(0, i).filter((v) => v.step).at(-1) ?? steps.slice(i).find((v) => v.step))?.step ?? { a: 1, b: 0, tx: 0, ty: 0 }
      x.push(x.at(-1)! - s.tx / w)
      y.push(y.at(-1)! + s.ty / h)
      z.push(z.at(-1)! + Math.log2(Math.hypot(s.a, s.b)))
      r.push(r.at(-1)! + (Math.atan2(s.b, s.a) * 180) / Math.PI)
    }
    // How unquiet the hand is: what is left when slow moves are taken out. The middle one, so a whip does not count.
    const rough = (p: number[], only: boolean[] | null = null) => {
      const calm = smooth(p, 0.2 * fps)
      return 1.5 * middle(p.map((v, i) => Math.abs(v - calm[i])).filter((_, i) => !only || only[i]))
    }
    const channels = [['pan', x], ['tilt', y], ['zoom', z], ['turn', r]] as const
    // Clean moves first, and taken out: what is left tells of the hand, and of moves made by hand.
    for (const [kind, p] of channels) find(kind, p, 5 * rough(p), Math.max(0.8, 0.03 * fps), 0.03, at)
    // While the camera moves, a curve that fits not quite looks like a small shake.
    const free = x.map((_, f) => !out.moves.some((m) => at + f > m.start - 2 && at + f < m.start + m.long + 2 && (m.kind === 'pan' || m.kind === 'tilt') && m.size > 0.05))
    const enough = free.filter(Boolean).length > 0.4 * fps
    const unquiet = Math.max((rough(x, enough ? free : null) * w) / short, (rough(y, enough ? free : null) * h) / short) > (enough ? 0.0008 : 0.0025)
    if (unquiet)
      for (const [kind, p] of channels) {
        const slow = smooth(p, 0.5 * fps)
        const wander = 1.5 * middle(p.map((v, i) => Math.abs(v - slow[i])))
        find(kind, p, Math.max(2 * KINDS[kind].size, 6 * wander), 0.22 * fps, 0.06, at)
      }
    else for (const [kind, p] of channels) find(kind, p, 0, Math.max(0.8, 0.03 * fps), 1, at)
    if (unquiet && x.length > 0.4 * fps) {
      const swing = (p: number[], scale: number) => {
        const calm = smooth(p, 0.35 * fps)
        const off = p.map((v, i) => (v - calm[i]) * scale)
        return { size: 1.5 * middle(off.map(Math.abs)), turns: off.filter((v, i) => i && Math.sign(v) !== Math.sign(off[i - 1])).length }
      }
      const [sx, sy] = [swing(x, w / short), swing(y, h / short)]
      shakes.push({ size: Math.hypot(sx.size, sy.size), swings: Math.max(sx.turns, sy.turns) / 2, frames: x.length })
    }
  }
  // What a large move leaves beside its curve is not a move of its own.
  const large = (m: CameraMove) => (m.kind === 'zoom' ? Math.abs(Math.log2(m.size)) : m.size)
  out.moves = out.moves.filter((m) => !out.moves.some((o) => (o.kind === m.kind ? large(m) < 0.15 * large(o) : o.whip && m.kind === 'turn' && m.size < 1.5) && m.start < o.start + o.long + 1 && o.start < m.start + m.long + 1)) // nor is a small turn seen in a smear
  out.moves.sort((a, b) => a.start - b.start)
  const frames = shakes.reduce((s, v) => s + v.frames, 0)
  if (frames > 0.4 * (to - from)) out.shake = { size: round(shakes.reduce((s, v) => s + v.size * v.frames, 0) / frames, 10_000), perSecond: round((shakes.reduce((s, v) => s + v.swings, 0) * fps) / frames, 10) }
  const weak = seen.slice(from + 1, to).filter((s) => s.weak).length
  if (weak > 0.2 * (to - from) && !out.doubts.length) out.doubts.push({ from, to, why: 'apart' })
  if (to - from < 5 || unknown + weak > 0.4 * (to - from - 1)) Object.assign(out, { state: 'unsure', moves: [], shake: null })
  else if (out.moves.length || out.shake) out.state = 'moves'
  return out
}
