import type { Seen, Shift } from './camera.ts'

/**
 * Where one stretch of film goes over into the next. frame: the first Frame of the new one, or the middle of a change that takes a while.
 * hard: from one Frame to the next. jump: the same place, but closer, further or beside it at once. dissolve: the new picture comes
 * through the old. fade: through a plain colour. flash: a hard one with a flash or a few Frames of another effect over it. from and to: the Frames it takes.
 */
export type Cut = { frame: number; how: 'hard' | 'jump' | 'dissolve' | 'fade' | 'flash'; from: number; to: number }

/** What is kept of a Frame while the video is read. small: its picture, a few colours wide. */
export type Look = { diff: number; replaced: boolean; mostly: boolean; share: number; small: Uint8Array; contrast: number; bright: number } & Omit<Seen, 'step'>

/** The most Frames after one that findHard looks at. */
export const AHEAD = 10
const PLAIN = 7 // contrast of a picture with nothing on it, in levels

export function lookOf(small: Uint8Array) {
  let [sum, squares] = [0, 0]
  const means = [0, 0, 0]
  for (let i = 0; i < small.length; i++) means[i % 3] += (3 * small[i]) / small.length
  for (let i = 0; i < small.length; i++) {
    sum += small[i]
    squares += (small[i] - means[i % 3]) ** 2
  }
  return { contrast: Math.sqrt(squares / small.length), bright: sum / small.length }
}

const apart = (a: Uint8Array, b: Uint8Array) => {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i])
  return sum / a.length
}
/** Whether two small pictures show the same, whatever the light: 1 is the same, 0 has nothing in common. */
function alike(a: Look, b: Look) {
  if (a.contrast < PLAIN || b.contrast < PLAIN) return a.contrast < PLAIN && b.contrast < PLAIN ? 1 : 0
  const n = a.small.length
  const means = [0, 0, 0, 0, 0, 0]
  for (let i = 0; i < n; i++) {
    means[i % 3] += (3 * a.small[i]) / n
    means[3 + (i % 3)] += (3 * b.small[i]) / n
  }
  let sum = 0
  for (let i = 0; i < n; i++) sum += (a.small[i] - means[i % 3]) * (b.small[i] - means[3 + (i % 3)])
  return sum / n / (a.contrast * b.contrast)
}

/** The same for a camera that moved from a to b: only what both show, each in its own place. wide: how many colours one is wide, each `cell` pixels. */
function alikeMoved(a: Look, b: Look, { a: c, b: d, tx, ty }: Shift, wide: number, cell: number) {
  const high = a.small.length / 3 / wide
  const [mx, my] = [(wide - 1) / 2, (high - 1) / 2]
  let [n, sp, sq, spp, sqq, spq] = [0, 0, 0, 0, 0, 0]
  for (let y = 0; y < high; y++)
    for (let x = 0; x < wide; x++) {
      const u = c * (x - mx) - d * (y - my) + tx / cell + mx
      const v = d * (x - mx) + c * (y - my) + ty / cell + my
      if (u < 0 || v < 0 || u > wide - 1 || v > high - 1) continue
      const [ui, vi] = [Math.min(wide - 2, Math.floor(u)), Math.min(high - 2, Math.floor(v))]
      const [fu, fv, i] = [u - ui, v - vi, (vi * wide + ui) * 3]
      for (let k = 0; k < 3; k++) {
        const p = a.small[(y * wide + x) * 3 + k]
        const q = (b.small[i + k] * (1 - fu) + b.small[i + 3 + k] * fu) * (1 - fv) + (b.small[i + 3 * wide + k] * (1 - fu) + b.small[i + 3 * wide + 3 + k] * fu) * fv
        n++
        sp += p
        sq += q
        spp += p * p
        sqq += q * q
        spq += p * q
      }
    }
  if (n < 0.75 * wide * high) return 0
  const power = (spp - (sp * sp) / n) * (sqq - (sq * sq) / n)
  return power > 0 ? (spq - (sp * sq) / n) / Math.sqrt(power) : 0
}

/** The Frame after a flash that starts at f, when the picture from before it comes back; else null. */
function flashEnds(looks: Look[], f: number): number | null {
  const [before, now] = [looks[f - 1], looks[f]]
  const jump = apart(before.small, now.small)
  // Another picture for a few Frames is two cuts. A flash is a wash of light, or of dark, over the same one.
  if (!(now.contrast < PLAIN || alike(before, now) > 0.5) || Math.abs(now.bright - before.bright) < 8) return null
  for (let g = f + 1; g <= f + AHEAD - 2 && g < looks.length; g++) if (alike(before, looks[g]) > 0.85 && apart(before.small, looks[g].small) < 0.4 * jump) return g
  return null
}

/** Whether Frame f cuts, given the Frames up to AHEAD after it (or to the end) and the last cut before. */
export function hardCut(looks: Look[], f: number, last: number): Cut['how'] | null {
  const [now, next] = [looks[f], looks[f + 1]]
  const none = { diff: 0, match: null, far: 0 }
  const beside = Math.max(f > 1 && last !== f - 1 ? looks[f - 1].diff : 0, next?.diff ?? 0)
  const known = now.match !== null
  const [m0, m1] = [(last === f - 1 ? null : looks[f - 1].match) ?? 1, next?.match ?? 1]
  // Most of what was on the picture is replaced in one Frame, and the Frames beside it change far less.
  let cut = now.replaced && now.diff > 2 * beside && !(known && now.match! > 0.6)
  // Drawn in steps, a move holds still for a Frame or two and then looks as sudden as a cut: there it takes another picture.
  if (cut && !now.mostly && !(known && now.match! < 0.3)) cut = now.diff > 2 * Math.max(...[-3, -2, 2, 3].map((k) => (f + k > last && looks[f + k]?.diff) || 0))
  // Nothing of the picture before is left, though there was much to follow in it: also between two that move a lot.
  cut ||= known && now.match! < 0.3 && now.diff > 5 && now.diff > 1.25 * beside && Math.min(m0, m1) > now.match! + 0.3
  if (cut) {
    if (now.contrast < PLAIN && now.bright > 180) {
      for (let g = f + 1; g < Math.min(looks.length, f + AHEAD); g++) if (looks[g].contrast > PLAIN) return 'flash'
    }
    return 'hard'
  }
  // The camera is somewhere else at once, and was calm before and after: a cut in to the same take.
  const calm = Math.max(0.004, ...[-4, -3, -2, -1, 1, 2, 3, 4].map((k) => f + k).map((g) => (g > last && looks[g] ? looks[g] : none).far))
  const sudden = now.far > 0.03 && now.far > 6 * calm
  // When not all of the picture goes along (who is in it stands another way now), it must also look like a cut.
  return known && sudden && now.diff > (now.doubt ? 2.5 : 1.5) * beside ? 'jump' : null
}

/** The picture is back at Frame `to`. */
export type Flash = { frame: number; to: number }

/** The hard cuts from the Frames one by one: call for each f in order once AHEAD more are there. */
export class HardCuts {
  readonly cuts: Cut[] = []
  readonly flashes: Flash[] = []
  private free = 1 // the first Frame that may cut: a flash is one event
  at(looks: Look[], f: number): boolean {
    if (f < this.free) return false
    const last = this.cuts.at(-1)?.frame ?? 0
    const back = looks[f].diff > 6 && looks[f].diff > 1.5 * looks[f - 1].diff ? flashEnds(looks, f) : null
    if (back !== null) {
      this.flashes.push({ frame: f, to: back })
      this.free = back + 1
      return false
    }
    const how = hardCut(looks, f, last)
    if (!how) return false
    let to = f
    if (how === 'flash') {
      while (to + 1 < looks.length && to < f + AHEAD && looks[to].contrast < PLAIN) to++
      this.free = to + 3
    }
    this.cuts.push({ frame: f, how, from: f, to })
    return true
  }
}

/** The changes that take a while: over looks, between the hard cuts. moved: what the camera did between two Frames. opens and closes: the video itself fades in, or out. */
export function slowCuts(looks: Look[], hard: Cut[], flashes: Flash[], fps: number, camera: { wide: number; cell: number; moved: (from: number, to: number) => Shift }): { cuts: Cut[]; opens: Cut | null; closes: Cut | null } {
  const found: (Cut & { size: number; a: Look; b: Look })[] = []
  const bounds = [0, ...hard.map((c) => c.frame), looks.length]
  const longs = [4, 6, 8, 11, 15, 20, 27, 36, 48, 64, 85, 113].filter((n) => n <= 2.6 * fps)
  for (let i = 0; i + 1 < bounds.length; i++) {
    // What a flash leaves behind as it fades is still the flash.
    const [lo, hi] = [i ? hard[i - 1].to + (hard[i - 1].how === 'flash' ? Math.round(fps / 3) : 0) : 0, bounds[i + 1] - 1]
    const some: typeof found = []
    for (const long of longs) for (let s = lo; s + long <= hi; s += Math.max(1, Math.floor(long / 8))) {
      if (flashes.some((d) => s < d.to && s + long >= d.frame)) continue
      const got = blend(looks, s, s + long)
      if (got && !(got.how === 'dissolve' && alikeMoved(got.a, got.b, camera.moved(s, s + long), camera.wide, camera.cell) > 0.6)) some.push(got)
    }
    // The one that covers most of the change, each once.
    for (const c of some.sort((a, b) => b.size - a.size)) if (!found.some((d) => c.from < d.to - 1 && d.from < c.to - 1)) found.push(c)
  }
  found.sort((a, b) => a.frame - b.frame)
  const strip = ({ frame, how, from, to }: Cut): Cut => ({ frame, how, from, to })
  let [opens, closes]: (Cut | null)[] = [null, null]
  const plain = (from: number, to: number) => looks.slice(from, to + 1).every((l) => l.contrast < PLAIN + 2)
  if (found.length && found[0].a.contrast < PLAIN && plain(0, found[0].from) && !hard.some((c) => c.frame < found[0].from)) opens = strip(found.shift()!)
  if (found.length && found.at(-1)!.b.contrast < PLAIN && plain(found.at(-1)!.to, looks.length - 1) && !hard.some((c) => c.frame > found.at(-1)!.to)) closes = strip(found.pop()!)
  const cuts = [...hard, ...found.map(strip)].sort((a, b) => a.frame - b.frame)
  // A few Frames of an effect between two pictures: one cut, not one on each side. In a row of quick cuts each one counts.
  for (let i = 0; i < cuts.length; i++) {
    let end = i
    while (end + 1 < cuts.length && cuts[end + 1].frame - cuts[end].frame <= 3) end++
    const [a, b] = [cuts[i], cuts[end]]
    const near = (c?: Cut) => !!c && Math.min(Math.abs(c.frame - a.frame), Math.abs(c.frame - b.frame)) < fps / 3
    if (end === i || b.frame - a.frame > 6 || near(cuts[i - 1]) || near(cuts[end + 1])) {
      i = end
      continue
    }
    const back = alike(looks[a.from - 1], looks[Math.min(looks.length - 1, b.to + 1)]) > 0.85
    if (back) flashes.push({ frame: a.frame, to: b.to + 1 })
    cuts.splice(i, end - i + 1, ...(back ? [] : [{ frame: a.frame, how: 'flash' as const, from: a.from, to: Math.max(a.to, b.how === 'hard' || b.how === 'jump' ? b.frame - 1 : b.to) }]))
    if (back) i--
  }
  // Out to black and in again is one change.
  for (let i = 0; i + 1 < cuts.length; ) {
    const [a, b] = [cuts[i], cuts[i + 1]]
    const [out, back] = [Math.min(a.to, b.from - 1), Math.max(a.to, b.from - 1)]
    if ((a.how === 'fade' || b.how === 'fade') && a.how !== 'flash' && b.from - a.to <= fps && back - out <= fps && plain(out, back))
      cuts.splice(i, 2, { frame: b.how === 'fade' && a.how === 'fade' ? Math.round((a.to + b.from) / 2) : b.how === 'fade' ? a.frame : b.frame, how: 'fade', from: a.from, to: b.to })
    else i++
  }
  return { cuts, opens, closes }
}

/** Whether the Frames from s to e go evenly from one picture to another one, each a mix of the two. */
function blend(looks: Look[], s: number, e: number) {
  const [a, b] = [looks[s], looks[e]]
  const [p, q] = [a.small, b.small]
  let [size, wide] = [0, 0]
  for (let i = 0; i < p.length; i += 3) {
    const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2]))
    if (d > 10) wide++
    size += (p[i] - q[i]) ** 2 + (p[i + 1] - q[i + 1]) ** 2 + (p[i + 2] - q[i + 2]) ** 2
  }
  if (wide * 3 < 0.5 * p.length || size < p.length * 64) return null
  if (a.contrast < PLAIN && b.contrast < PLAIN) return null
  if (alike(a, b) > 0.6) return null
  const parts: number[] = []
  let off = 0
  for (let f = s; f <= e; f++) {
    const t = looks[f].small
    let dot = 0
    for (let i = 0; i < p.length; i++) dot += (t[i] - p[i]) * (q[i] - p[i])
    const part = dot / size
    let rest = 0
    for (let i = 0; i < p.length; i++) rest += (t[i] - p[i] - part * (q[i] - p[i])) ** 2
    if (rest > 0.12 * size || part < (parts.at(-1) ?? 0) - 0.06 || part - (parts.at(-1) ?? 0) > 0.45) return null
    off += rest
    parts.push(part)
  }
  if (off / (e - s) > 0.05 * size) return null
  const crosses = (v: number) => {
    const i = parts.findIndex((x) => x >= v)
    return i < 1 ? 0 : i - (parts[i] - v) / (parts[i] - parts[i - 1])
  }
  const [t1, t5, t9] = [crosses(0.1), crosses(0.5), crosses(0.9)]
  if (t9 - t1 < 1.6) return null // that is a hard one, or nearly
  const edge = (t9 - t1) / 8
  // The middle from all of it, as things that move in either picture pull at single Frames.
  let [n, sf, sp, sff, sfp] = [0, 0, 0, 0, 0]
  parts.forEach((v, f) => {
    if (v < 0.12 || v > 0.88) return
    n++
    sf += f
    sp += v
    sff += f * f
    sfp += f * v
  })
  const slope = (n * sfp - sf * sp) / (n * sff - sf * sf)
  const half = n > 2 && slope > 0 ? (0.5 - (sp - slope * sf) / n) / slope : t5
  const from = Math.max(s, Math.round(s + t1 - edge))
  const to = Math.min(e, Math.round(s + t9 + edge))
  return { frame: Math.round(s + (Math.abs(half - t5) < 4 ? half : t5)), how: a.contrast < PLAIN || b.contrast < PLAIN ? ('fade' as const) : ('dissolve' as const), from, to, size: size * (1 - (2 * off) / (e - s) / size) - (e - s) * 0.002 * size, a, b }
}
