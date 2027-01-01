import { spawn } from 'node:child_process'
import { once } from 'node:events'

// Films for the tests, painted Frame by Frame from numbers, so every cut, camera move and sound in them is known.

export const [W, H, FPS] = [270, 480, 30]
export type Picture = { w: number; h: number; px: Float32Array }

/** The same numbers each time for one seed. */
function randomly(seed: number) {
  let s = (seed * 7919 + 1) % 2147483647
  return () => (s = (s * 48271) % 2147483647) / 2147483647
}

/** A picture like a photo: soft light and dark, things with edges, fine detail. Larger than the Frame, so a camera can move over it. */
export function photo(seed: number, w = 640, h = 900): Picture {
  const random = randomly(seed)
  const px = new Float32Array(w * h * 3)
  const tint = [90 + 80 * random(), 90 + 80 * random(), 90 + 80 * random()]
  for (const [size, power] of [[160, 50], [60, 30], [18, 18], [6, 10]]) {
    const [cols, rows] = [Math.ceil(w / size) + 2, Math.ceil(h / size) + 2]
    const grid = Float32Array.from({ length: cols * rows }, () => (random() - 0.5) * 2 * power)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const [gx, gy] = [x / size, y / size]
        const [xi, yi] = [Math.floor(gx), Math.floor(gy)]
        const ease = (v: number) => v * v * (3 - 2 * v)
        const [fx, fy, i] = [ease(gx - xi), ease(gy - yi), yi * cols + xi]
        const v = (grid[i] * (1 - fx) + grid[i + 1] * fx) * (1 - fy) + (grid[i + cols] * (1 - fx) + grid[i + cols + 1] * fx) * fy
        for (let c = 0; c < 3; c++) px[(y * w + x) * 3 + c] += v
      }
  }
  for (let i = 0; i < px.length; i++) px[i] += tint[i % 3]
  for (let n = 0; n < 60; n++) {
    const [x0, y0, bw, bh] = [random() * w, random() * h, 15 + random() * 90, 15 + random() * 90]
    const color = [random() * 255, random() * 255, random() * 255]
    for (let y = Math.floor(y0); y < Math.min(h, y0 + bh); y++)
      for (let x = Math.floor(x0); x < Math.min(w, x0 + bw); x++) for (let c = 0; c < 3; c++) px[(y * w + x) * 3 + c] = px[(y * w + x) * 3 + c] * 0.3 + color[c] * 0.7
  }
  return { w, h, px }
}

/** Where the camera is: the middle of what it sees from the middle of the photo, in Frame widths and heights, how close, and its turn in degrees. */
export type At = { x?: number; y?: number; zoom?: number; turn?: number }

/** What a camera at that place sees of a photo. blur: how far the place moves while the Frame is taken. */
export function shoot(photo: Picture, { x = 0, y = 0, zoom = 1, turn = 0 }: At, blur: { x: number; y: number } = { x: 0, y: 0 }): Float32Array {
  const out = new Float32Array(W * H * 3)
  const [cos, sin] = [Math.cos((turn * Math.PI) / 180) / zoom, Math.sin((turn * Math.PI) / 180) / zoom]
  const steps = Math.min(12, Math.max(1, Math.ceil(Math.hypot(blur.x * W, blur.y * H) / 2)))
  for (let s = 0; s < steps; s++) {
    const part = steps === 1 ? 0 : s / (steps - 1) - 0.5
    const [cx, cy] = [photo.w / 2 + (x + blur.x * part) * W, photo.h / 2 + (y + blur.y * part) * H]
    for (let py = 0, i = 0; py < H; py++)
      for (let p = 0; p < W; p++, i += 3) {
        const [dx, dy] = [p + 0.5 - W / 2, py + 0.5 - H / 2]
        const sx = Math.min(photo.w - 1.01, Math.max(0, cx + cos * dx + sin * dy - 0.5))
        const sy = Math.min(photo.h - 1.01, Math.max(0, cy - sin * dx + cos * dy - 0.5))
        const [xi, yi] = [Math.floor(sx), Math.floor(sy)]
        const [fx, fy, at] = [sx - xi, sy - yi, (yi * photo.w + xi) * 3]
        const row = photo.w * 3
        for (let c = 0; c < 3; c++)
          out[i + c] += ((photo.px[at + c] * (1 - fx) + photo.px[at + 3 + c] * fx) * (1 - fy) + (photo.px[at + row + c] * (1 - fx) + photo.px[at + row + 3 + c] * fx) * fy) / steps
      }
  }
  return out
}

/** A plain Frame. */
export const plain = (color: number[]) => Float32Array.from({ length: W * H * 3 }, (_, i) => color[i % 3])

/** Lays a box of color, or of a photo (with its own detail), over a Frame. Edges between pixels are blended. */
export function box(frame: Float32Array, [x, y, w, h]: number[], fill: number[] | Picture, alpha = 1) {
  for (let py = Math.max(0, Math.floor(y)); py < Math.min(H, y + h); py++)
    for (let px = Math.max(0, Math.floor(x)); px < Math.min(W, x + w); px++) {
      const k = alpha * Math.min(1, px + 1 - x, x + w - px) * Math.min(1, py + 1 - y, y + h - py)
      const i = (py * W + px) * 3
      for (let c = 0; c < 3; c++) {
        const v = Array.isArray(fill) ? fill[c] : fill.px[(Math.min(fill.h - 1, Math.max(0, Math.round(py - y))) * fill.w + Math.min(fill.w - 1, Math.max(0, Math.round(px - x)))) * 3 + c]
        frame[i + c] = frame[i + c] * (1 - k) + v * k
      }
    }
  return frame
}

/** Someone in front of the camera: head, body and an arm, each moving its own way, over some 40% of the picture. */
export function person(frame: Float32Array, f: number, skin: Picture, by = 1) {
  const at = (x: number, y: number) => ({ ...skin, px: skin.px.subarray((y * skin.w + x) * 3), h: skin.h - y - 1 })
  const [sway, nod, wave] = [by * 9 * Math.sin(f / 11), by * 6 * Math.sin(f / 6), by * 30 * Math.sin(f / 8)]
  box(frame, [62 + sway * 0.6, 235 + nod * 0.2, 150, 245], at(0, 160))
  box(frame, [98 + sway, 110 + nod, 82, 120], at(20, 10))
  return box(frame, [30 + wave, 290 - wave * 0.8, 50, 130], at(90, 100))
}

/** A Frame cut in to, as an edit does it. */
export const closer = (frame: Float32Array, zoom: number) => (zoom === 1 ? frame : shoot({ w: W, h: H, px: frame }, { zoom }))

export const mix = (a: Float32Array, b: Float32Array, part: number) => a.map((v, i) => v * (1 - part) + b[i] * part)

/** Writes a film as a real one is: H.264, with grain. On one thread, as the pictures differ with their number, and so from computer to computer. sound: an ffmpeg expression over t. */
export async function film(file: string, frames: number, paint: (f: number) => Float32Array, o: { grain?: number; sound?: string; fps?: number; crf?: number; args?: string[] } = {}) {
  const { grain = 3, fps = FPS, crf = 23 } = o
  const random = randomly(5)
  const noise = Float32Array.from({ length: 100_003 }, () => (random() + random() - 1) * grain)
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-', ...(o.sound ? ['-f', 'lavfi', '-t', String(frames / fps), '-i', `aevalsrc='${o.sound}':s=48000`] : []), '-c:v', 'libx264', '-threads', '1', '-preset', 'veryfast', '-crf', String(crf), '-pix_fmt', 'yuv420p', ...(o.args ?? []), file], { stdio: ['pipe', 'inherit', 'inherit'] })
  const ended = once(ff, 'close')
  for (let f = 0; f < frames; f++) {
    const px = paint(f)
    const out = Buffer.alloc(px.length)
    for (let i = 0, n = Math.floor(random() * noise.length); i < px.length; i += 3, n++) {
      const add = noise[n % noise.length]
      for (let c = 0; c < 3; c++) out[i + c] = Math.min(255, Math.max(0, px[i + c] + add + 0.5))
    }
    if (!ff.stdin.write(out)) await once(ff.stdin, 'drain')
  }
  ff.stdin.end()
  const [code] = await ended
  if (code !== 0) throw new Error(`ffmpeg could not write ${file}`)
  return file
}

const still = { x: 0, y: 0, zoom: 1, turn: 0 }
export type Known = { frames: number; cuts: { frame: number; how: string }[]; shots: { from: number; to: number; move: string; size: number; hand: boolean; person: boolean }[] }

/**
 * An edit nobody picked: shots of 0.8 to 2.5 s, each with a still camera or one move, some by hand, some with a person in front, some with
 * words over them, joined by hard cuts, cuts in to the same take, dissolves, dips to black and flashes. The same for one seed.
 */
export function anyEdit(seed: number, shots: number): { known: Known; paint: (f: number) => Float32Array } {
  const random = randomly(seed)
  const pick = <T>(of: T[]) => of[Math.floor(random() * of.length)]
  const known: Known = { frames: 0, cuts: [], shots: [] }
  const plan: { view: (f: number) => Float32Array; join: string; half: number; flash: number }[] = []
  type Before = { photo: Picture; person: boolean; skin: Picture; closer: number }
  let before = null as Before | null
  for (let i = 0; i < shots; i++) {
    const join = i ? pick(['hard', 'hard', 'hard', 'jump', 'dissolve', 'fade', 'flash']) : 'none'
    const long = 34 + Math.floor(random() * 42)
    const same: Before | null = join === 'jump' ? before : null
    const base: Picture = same?.photo ?? photo(seed * 100 + i)
    const has: boolean = same?.person ?? random() < 0.5
    const skin: Picture = same?.skin ?? photo(seed * 100 + 50 + i, 170, 420)
    const close: number = same ? (same.closer > 1 ? 1 : 1.2 + random() * 0.25) : 1
    before = { photo: base, person: has, skin, closer: close }
    const move = pick(['still', 'still', 'pan', 'tilt', 'zoom', 'turn'])
    const way = random() < 0.5 ? -1 : 1
    const size = way * ({ still: 0, pan: 0.08 + 0.35 * random(), tilt: 0.05 + 0.2 * random(), zoom: 0.04 + 0.2 * random(), turn: 2 + 6 * random() }[move] ?? 0)
    const hand = random() < 0.35
    const words = random() < 0.3
    const phase = random() * 6
    const from = known.frames
    const eased = random() < 0.5
    const flash = random() < 0.15 ? 12 + Math.floor(random() * 8) : -1
    const view = (f: number) => {
      const t = Math.min(1, Math.max(0, f / long))
      const e = eased ? t * t * (3 - 2 * t) : t
      const at = { ...still, turn: 0 }
      if (move === 'pan') at.x = size * (e - 0.5)
      if (move === 'tilt') at.y = -size * (e - 0.5)
      if (move === 'turn') at.turn = size * (e - 0.5)
      if (hand) {
        at.x += 0.006 * Math.sin(f / 2.8 + phase) + 0.003 * Math.sin(f / 1.2)
        at.y += 0.004 * Math.sin(f / 2.1 + phase) + 0.002 * Math.sin(f / 0.9)
      }
      let frame = shoot(base, at)
      if (has) person(frame, f + phase * 9, skin)
      // Coming closer makes who stands there larger too.
      if (move === 'zoom') frame = closer(frame, 1.12 * (1 + size) ** (e - 0.5))
      if (words) box(box(frame, [40, 340, 190, 44], [250, 250, 250]), [55, 355, 90 + 30 * (Math.floor(f / 14) % 3), 14], [15, 15, 15])
      return closer(frame, close)
    }
    plan.push({ view, join, half: join === 'dissolve' ? 4 + Math.floor(random() * 7) : join === 'fade' ? 8 : 0, flash })
    if (i) known.cuts.push({ frame: from, how: join })
    known.shots.push({ from, to: from + long, move, size: move === 'pan' || move === 'tilt' ? size * close : size, hand, person: has })
    known.frames += long
  }
  const white = plain([250, 250, 250])
  const black = plain([3, 3, 3])
  const paint = (f: number) => {
    const i = known.shots.findIndex((s) => f < s.to)
    const [shot, now, next] = [known.shots[i], plan[i], plan[i + 1]]
    const [since, left] = [f - shot.from, shot.to - f]
    let frame = now.view(since)
    if (now.join === 'dissolve' && since < now.half) frame = mix(plan[i - 1].view(f - known.shots[i - 1].from), frame, 0.5 + since / now.half / 2)
    if (next?.join === 'dissolve' && left <= next.half) frame = mix(frame, next.view(f - shot.to), 0.5 - left / next.half / 2)
    if (now.join === 'fade' && since < now.half) frame = mix(black, frame, since / now.half)
    if (next?.join === 'fade' && left < next.half) frame = mix(frame, black, 1 - left / next.half)
    if (now.join === 'flash' && since < 5) frame = mix(frame, white, 1 - since / 5)
    if (now.flash >= 0 && since >= now.flash && since < now.flash + 3) frame = mix(frame, white, 0.9 - 0.3 * (since - now.flash))
    return frame
  }
  return { known, paint }
}
