// How the camera moves, from the picture alone (#116): small spots with detail in them are followed from a key Frame, and the
// one shift, zoom and turn that most of the picture agrees on is the camera's. What moves on its own does not agree with it.

/** x' = a x - b y + tx, y' = b x + a y + ty, from the middle of the picture, in its pixels: a shift, a zoom and a turn. */
export type Shift = { a: number; b: number; tx: number; ty: number }
const NONE: Shift = { a: 1, b: 0, tx: 0, ty: 0 }
const after = (p: Shift, q: Shift): Shift => ({ a: p.a * q.a - p.b * q.b, b: p.b * q.a + p.a * q.b, tx: p.a * q.tx - p.b * q.ty + p.tx, ty: p.b * q.tx + p.a * q.ty + p.ty })
const inverse = (p: Shift): Shift => {
  const n = p.a * p.a + p.b * p.b
  const [a, b] = [p.a / n, -p.b / n]
  return { a, b, tx: -(a * p.tx - b * p.ty), ty: -(b * p.tx + a * p.ty) }
}

/** Why a Frame says nothing about the camera. lost: the picture is another one, or too blurred. flat: too little detail over the picture. apart: its parts move in different ways. */
export type Doubt = 'lost' | 'flat' | 'apart'
/** One Frame against the one before it. step: null where it is not known. match: how much of the picture before is still there, 0 to 1; null with nothing to follow. far: the most any corner moved, as a part of the short side; with a doubt, what the largest group of spots says. weak: only so from one Frame to the next: over a few of them the parts of the picture go their own ways. */
export type Seen = { step: Shift | null; doubt: Doubt | null; match: number | null; far: number; detail: number; weak: boolean }

const LEVELS = 4 // each half the size of the one before
const HALF = 5 // a spot is 11 pixels wide on every level
const SIDE = 2 * HALF + 1
const SPOT = SIDE * SIDE
const ALIKE = 0.8 // how well a spot must match to count as found (1: the same)

type Level = { w: number; h: number; px: Float32Array }
type Spot = { x: number; y: number; weight: number; levels: ({ t: Float32Array; gx: Float32Array; gy: Float32Array; power: number; ixx: number; ixy: number; iyy: number } | null)[] }
type Key = { spots: Spot[]; detail: number }
type Pan = { shift: Shift; alike: number }
/** Jumps in size to try, as an edit makes them. */
const ZOOMS: Shift[] = [1.15, 1 / 1.15, 1.35, 1 / 1.35, 1.6, 1 / 1.6].map((a) => ({ ...NONE, a }))
type Found = { spot: Spot; u: number; v: number }

/** Follows the camera through Frames given one after the other, as rgb24 of w x h. */
export class Camera {
  private readonly w: number
  private readonly h: number
  private now: Level[]
  private before: Level[]
  private key: Key | null = null
  private fromKey: Shift = NONE // the Frame before, seen from the key
  private last: Shift = NONE // the step before this one: the next is most likely alike
  private seen = 0
  private rich = 0 // the last Frame with detail all over
  private seed = 1

  constructor(w: number, h: number) {
    this.w = w
    this.h = h
    const make = () => Array.from({ length: LEVELS }, (_, l) => ({ w: w >> l, h: h >> l, px: new Float32Array((w >> l) * (h >> l)) }))
    this.now = make()
    this.before = make()
  }

  next(rgb: Uint8Array): Seen {
    const worth = (l: { doubt: Doubt | null; match: number | null }) => (l.match ?? 0) - (l.doubt ? 0.5 : 0)
    ;[this.now, this.before] = [this.before, this.now]
    this.read(rgb)
    if (!this.seen++) {
      this.start(this.now, NONE)
      return { step: null, doubt: null, match: null, far: 0, detail: this.key!.detail, weak: false }
    }
    const detail = this.key!.detail
    if (detail > 0.3) this.rich = this.seen
    let got = this.look(this.key!, after(this.last, this.fromKey), this.fromKey)
    let base = this.fromKey
    const unlike = got.doubt === 'apart' || got.doubt === 'flat'
    // The key Frame is too far back, or sharper than this one: from the Frame before.
    if ((got.match ?? 0) < 0.5 || got.doubt) {
      const fresh = this.keyOf(this.before)
      let near = this.look(fresh, this.last, NONE)
      let pan: Pan | null = null
      // Flat by the blur of a whip pan, or as it always was: then what moves may be one thing on a plain ground.
      const rich = this.rich > this.seen - 12
      if (near.doubt === 'flat' ? rich : (near.match ?? 0) < 0.5 || near.doubt) {
        pan = this.pan()
        for (const guess of [...(pan ? [pan.shift] : []), ...ZOOMS]) {
          const other = this.look(fresh, guess, guess)
          if (worth(other) > worth(near) + 0.05) near = other
          if ((near.match ?? 0) > 0.6 && !near.doubt) break
        }
      }
      // Too blurred for its small spots, as in a whip pan, but as a whole it is clearly the same picture, further along.
      if (near.doubt && pan && pan.alike > 0.85 && rich) near = { shift: pan.shift, doubt: null, match: pan.alike }
      else if (near.doubt === 'lost') this.rich = 0 // another picture: that the one before had detail says nothing about it
      if (!near.doubt || got.doubt) {
        got = near.doubt && (got.match ?? 0) > (near.match ?? 0) ? got : near
        if (got === near) {
          this.key = fresh
          base = NONE
        }
      }
    }
    const { match, doubt } = got
    const step = got.shift && after(got.shift, inverse(base))
    const far = step ? this.reach(step) / Math.min(this.w, this.h) : (got.far ?? 0)
    if (step && got.shift) {
      this.last = step
      this.fromKey = got.shift
      const zoom = Math.log2(Math.hypot(got.shift.a, got.shift.b))
      const turn = Math.atan2(got.shift.b, got.shift.a)
      if (match! < 0.6 || Math.abs(got.shift.tx) > this.w / 4 || Math.abs(got.shift.ty) > this.h / 4 || Math.abs(zoom) > 0.25 || Math.abs(turn) > 0.15) this.start(this.now, NONE)
    } else this.start(this.now, NONE)
    return { step, doubt, match, far, detail, weak: !!step && unlike && base === NONE && far < 0.02 }
  }

  private start(levels: Level[], at: Shift) {
    this.key = this.keyOf(levels)
    this.fromKey = at
    if (!this.seen) this.last = NONE
  }

  private read(rgb: Uint8Array) {
    const { px } = this.now[0]
    for (let i = 0, p = 0; i < px.length; i++, p += 3) px[i] = 0.3 * rgb[p] + 0.59 * rgb[p + 1] + 0.11 * rgb[p + 2]
    for (let l = 1; l < LEVELS; l++) {
      const [big, small] = [this.now[l - 1], this.now[l]]
      for (let y = 0, i = 0; y < small.h; y++)
        for (let x = 0, p = 2 * y * big.w; x < small.w; x++, i++, p += 2) small.px[i] = (big.px[p] + big.px[p + 1] + big.px[p + big.w] + big.px[p + big.w + 1]) / 4
    }
  }

  /** Two steps as one. */
  static both = after

  /** The most a corner of the picture moves, in pixels. */
  private reach(s: Shift) {
    const [x, y] = [this.w / 2, this.h / 2]
    return Math.max(...[[x, y], [-x, y], [x, -y], [-x, -y]].map(([cx, cy]) => Math.hypot(s.a * cx - s.b * cy + s.tx - cx, s.b * cx + s.a * cy + s.ty - cy)))
  }

  /** The spots worth following: the one with the most detail in each square of the picture, if it has enough. */
  private keyOf(levels: Level[]): Key {
    const { w, h, px } = levels[1]
    const [xx, xy, yy] = [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)]
    for (let y = 1; y < h - 1; y++)
      for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
        const [gx, gy] = [(px[i + 1] - px[i - 1]) / 2, (px[i + w] - px[i - w]) / 2]
        xx[i] = gx * gx
        xy[i] = gx * gy
        yy[i] = gy * gy
      }
    const cell = Math.max(9, Math.round(Math.sqrt((w * h) / 220)))
    const [cols, rows] = [Math.floor((w - 8) / cell), Math.floor((h - 8) / cell)]
    const spots: Spot[] = []
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        let [best, bx, by] = [0, 0, 0]
        for (let y = 4 + r * cell; y < 4 + (r + 1) * cell; y += 2)
          for (let x = 4 + c * cell; x < 4 + (c + 1) * cell; x += 2) {
            let [sxx, sxy, syy] = [0, 0, 0]
            for (let dy = -2; dy <= 2; dy++)
              for (let dx = -2, i = (y + dy) * w + x - 2; dx <= 2; dx++, i++) {
                sxx += xx[i]
                sxy += xy[i]
                syy += yy[i]
              }
            // The weaker of the two ways it has detail in: a plain line can be followed across only.
            const least = (sxx + syy) / 2 - Math.sqrt(((sxx - syy) / 2) ** 2 + sxy * sxy)
            if (least > best) [best, bx, by] = [least, x, y]
          }
        if (best < 60) continue
        const [x, y] = [2 * bx + 0.5, 2 * by + 0.5]
        // The edge says more about the camera: people and things are mostly in the middle.
        const edge = Math.max(Math.abs(bx / w - 0.5), Math.abs(by / h - 0.5)) > 0.3
        spots.push({ x: Math.round(x) - this.w / 2, y: Math.round(y) - this.h / 2, weight: edge ? 2 : 1, levels: levels.map((level, l) => this.cut(level, Math.round(x), Math.round(y), l)) })
      }
    return { spots, detail: spots.length / (cols * rows) }
  }

  /** One level of a spot: its picture and slopes, ready to be looked for. null: too near the edge, or plain there. */
  private cut({ w, h, px }: Level, x0: number, y0: number, l: number) {
    const [cx, cy] = [(x0 + 0.5) / 2 ** l - 0.5, (y0 + 0.5) / 2 ** l - 0.5]
    if (cx < 1.5 || cy < 1.5 || cx > w - 2.5 || cy > h - 2.5) return null
    const [t, gx, gy] = [new Float32Array(SPOT), new Float32Array(SPOT), new Float32Array(SPOT)]
    let [mean, mx, my] = [0, 0, 0]
    const at = (x: number, y: number) => {
      x = x < 0 ? 0 : x > w - 1.001 ? w - 1.001 : x
      y = y < 0 ? 0 : y > h - 1.001 ? h - 1.001 : y
      const [xi, yi] = [Math.floor(x), Math.floor(y)]
      const [fx, fy, i] = [x - xi, y - yi, yi * w + xi]
      return (px[i] * (1 - fx) + px[i + 1] * fx) * (1 - fy) + (px[i + w] * (1 - fx) + px[i + w + 1] * fx) * fy
    }
    for (let y = -HALF, i = 0; y <= HALF; y++)
      for (let x = -HALF; x <= HALF; x++, i++) {
        t[i] = at(cx + x, cy + y)
        gx[i] = (at(cx + x + 1, cy + y) - at(cx + x - 1, cy + y)) / 2
        gy[i] = (at(cx + x, cy + y + 1) - at(cx + x, cy + y - 1)) / 2
        mean += t[i]
        mx += gx[i]
        my += gy[i]
      }
    let [power, sxx, sxy, syy] = [0, 0, 0, 0]
    for (let i = 0; i < SPOT; i++) {
      t[i] -= mean / SPOT
      gx[i] -= mx / SPOT
      gy[i] -= my / SPOT
      power += t[i] * t[i]
      sxx += gx[i] * gx[i]
      sxy += gx[i] * gy[i]
      syy += gy[i] * gy[i]
    }
    const det = sxx * syy - sxy * sxy
    if (power < SPOT * 2 || det < 1e-3 * (sxx + syy) ** 2) return null
    return { t, gx, gy, power, ixx: syy / det, ixy: -sxy / det, iyy: sxx / det }
  }

  /** Looks for spots in the Frame, near where guess puts them. Those that are not there are left out. */
  private follow(spots: Spot[], guess: Shift, from: number): Found[] {
    const out: Found[] = []
    const got = new Float32Array(SPOT)
    for (const spot of spots) {
      let u = guess.a * spot.x - guess.b * spot.y + guess.tx + this.w / 2
      let v = guess.b * spot.x + guess.a * spot.y + guess.ty + this.h / 2
      let alike = 0
      for (let l = from; l >= 0; l--) {
        const cut = spot.levels[l]
        const { w, h, px } = this.now[l]
        if (!cut) {
          if (l === 0) alike = 0
          continue
        }
        const scale = 2 ** l
        const [u0, v0] = [u, v]
        for (let turn = 0; turn < 6; turn++) {
          const [cx, cy] = [(u + 0.5) / scale - 0.5, (v + 0.5) / scale - 0.5]
          if (!(cx > 0 && cy > 0 && cx < w - 1 && cy < h - 1)) {
            alike = 0
            break
          }
          let [mean, i] = [0, 0]
          for (let y = -HALF; y <= HALF; y++)
            for (let x = -HALF; x <= HALF; x++, i++) {
              let sx = cx + guess.a * x - guess.b * y
              let sy = cy + guess.b * x + guess.a * y
              sx = sx < 0 ? 0 : sx > w - 1.001 ? w - 1.001 : sx
              sy = sy < 0 ? 0 : sy > h - 1.001 ? h - 1.001 : sy
              const xi = sx | 0
              const yi = sy | 0
              const fx = sx - xi
              const fy = sy - yi
              const p = yi * w + xi
              mean += got[i] = (px[p] * (1 - fx) + px[p + 1] * fx) * (1 - fy) + (px[p + w] * (1 - fx) + px[p + w + 1] * fx) * fy
            }
          mean /= SPOT
          let [power, cross] = [0, 0]
          for (i = 0; i < SPOT; i++) {
            got[i] -= mean
            power += got[i] * got[i]
            cross += got[i] * cut.t[i]
          }
          alike = power > SPOT ? cross / Math.sqrt(power * cut.power) : 0
          if (alike < 0.2 && turn) break
          const gain = power > SPOT ? Math.min(3, Math.sqrt(cut.power / power)) : 1 // a fade changes the contrast, not the place
          let [ex, ey] = [0, 0]
          for (i = 0; i < SPOT; i++) {
            const e = gain * got[i] - cut.t[i]
            ex += cut.gx[i] * e
            ey += cut.gy[i] * e
          }
          const [dx, dy] = [cut.ixx * ex + cut.ixy * ey, cut.ixy * ex + cut.iyy * ey]
          u -= (guess.a * dx - guess.b * dy) * scale
          v -= (guess.b * dx + guess.a * dy) * scale
          if (Math.abs(dx) + Math.abs(dy) < 0.01) break
        }
        if (l && (alike < 0.5 || Math.hypot(u - u0, v - v0) > 8 * scale)) [u, v] = [u0, v0] // a coarse level that went astray
      }
      if (alike >= ALIKE) out.push({ spot, u: u - this.w / 2, v: v - this.h / 2 })
    }
    return out
  }

  /** The same, and what is not where it should be is looked for where it was: it may stand still behind what moves. */
  private search(key: Key, guess: Shift, from: number): Found[] {
    const found = this.follow(key.spots, guess, from)
    if (this.reach(guess) < 1 || found.length > 0.95 * key.spots.length) return found
    const there = new Set(found.map((f) => f.spot))
    return [...found, ...this.follow(key.spots.filter((s) => !there.has(s)), NONE, 1)]
  }

  /** What most of the spots did, and whether that is the camera. */
  private look(key: Key, guess: Shift, still: Shift): { shift: Shift | null; doubt: Doubt | null; match: number | null; far?: number } {
    if (key.spots.length < 10 || key.detail < 0.12) return { shift: null, doubt: 'flat', match: null }
    const inView = (s: Shift) => key.spots.filter(({ x, y }) => Math.abs(s.a * x - s.b * y + s.tx) < this.w / 2 - 4 && Math.abs(s.b * x + s.a * y + s.ty) < this.h / 2 - 4).length
    let found = this.search(key, guess, 2)
    let best = this.agree(found, [NONE, guess, still])
    if (best && found.length < 0.75 * inView(best.shift) && best.of.length >= 6) {
      // A jump in size loses the spots at the edge: again from what the middle says.
      const again = this.search(key, best.shift, 1)
      if (again.length > found.length) {
        found = again
        best = this.agree(found, [NONE, best.shift])
      }
    }
    if (!best) return { shift: null, doubt: 'lost', match: found.length / key.spots.length }
    const match = Math.min(1, found.length / Math.max(8, 0.4 * key.spots.length, inView(best.shift)))
    if (match < 0.3 || found.length < 8) return { shift: null, doubt: 'lost', match }
    const all = found.reduce((s, f) => s + f.spot.weight, 0)
    const share = (of: Found[]) => of.reduce((s, f) => s + f.spot.weight, 0) / all
    // A large step takes along what also moves a little on its own.
    const { shift, of } = best
    const loose = 0.05 * this.reach(shift)
    const moved = share(loose < 0.6 ? of : found.filter((f) => miss(shift, f) < loose))
    const unsure = (doubt: Doubt) => ({ shift: null, doubt, match, far: moved > 0.17 ? this.reach(shift) / Math.min(this.w, this.h) : 0 })
    // What does not go along with the most: on its own, or still. It may be the ground, however large what moves in front of it.
    const agreed = new Set(best.of)
    const others = this.agree(found.filter((f) => !agreed.has(f)), [NONE, guess, still])
    const rim = others ? this.rim(others.of) / Math.max(1, this.rim(others.of) + this.rim(best.of)) : 0
    if (others && (this.around(others.of) || (rim > 0.55 && this.sides(others.of) >= 3))) {
      const [part, calm] = [share(others.of), this.reach(others.shift) < Math.max(0.2, Math.min(0.6, 0.3 * this.reach(best.shift)))]
      if (calm && (rim > 0.55 || (part > 0.2 && rim > 0.35))) return { shift: NONE, doubt: null, match }
      if (part > 0.25 && rim > 0.6) return { shift: others.shift, doubt: null, match }
      if (rim > 0.6 || (calm && part > 0.2)) return unsure('apart')
    }
    if (moved < (rim < 0.4 && this.sides(of) >= 3 ? 0.3 : 0.45)) return unsure('apart')
    // One thing on a plain ground may move as a whole: only what reaches the sides of the picture tells of the camera.
    if (this.sides(best.of) < 3 || Math.max(this.rim(of), this.rim(of, true)) < 3 || key.detail < 0.3) return unsure('flat')
    return { shift: best.shift, doubt: null, match }
  }

  /** How many of the picture's four sides have some of these spots by them, in the key or in this Frame: coming closer leaves the edge out. */
  private sides(found: Found[]) {
    const by = (of: (f: Found) => [number, number]) => {
      const n = [0, 0, 0, 0]
      for (const f of found) {
        const [x, y] = of(f)
        if (x < -0.27 * this.w) n[0]++
        if (x > 0.27 * this.w) n[1]++
        if (y < -0.34 * this.h) n[2]++
        if (y > 0.34 * this.h) n[3]++
      }
      return n.filter((v) => v >= 3).length
    }
    return Math.max(by((f) => [f.spot.x, f.spot.y]), by((f) => [f.u, f.v]))
  }

  /** How many of them lay, or now lie, at the very edge of the picture, where people and things seldom are. */
  private rim = (found: Found[], now = false) => found.filter(({ spot, u, v }) => Math.abs(now ? u : spot.x) > 0.4 * this.w || Math.abs(now ? v : spot.y) > 0.42 * this.h).length

  /** Whether these spots lie spread over the picture, in both directions. */
  private around(found: Found[]) {
    const wide = (of: (s: Spot) => number) => {
      const mean = found.reduce((s, f) => s + of(f.spot), 0) / found.length
      return Math.sqrt(found.reduce((s, f) => s + (of(f.spot) - mean) ** 2, 0) / found.length)
    }
    return found.length >= 8 && wide((s) => s.x / this.w) > 0.2 && wide((s) => s.y / this.h) > 0.2
  }

  /** The shift that the largest part of the spots agrees on, and which ones do. */
  private agree(found: Found[], also: Shift[]): { shift: Shift; of: Found[] } | null {
    if (found.length < 4) return null
    const random = () => (this.seed = (this.seed * 48271) % 2147483647) / 2147483647
    const near = (s: Shift, within: number) => found.filter((f) => miss(s, f) < within)
    let [best, most] = [NONE, -1]
    const attempt = (s: Shift | null) => {
      if (!s) return
      let sum = 0
      for (const f of found) {
        const [dx, dy] = [s.a * f.spot.x - s.b * f.spot.y + s.tx - f.u, s.b * f.spot.x + s.a * f.spot.y + s.ty - f.v]
        const off = dx * dx + dy * dy
        if (off < 1) sum += f.spot.weight * (1 - off)
      }
      if (sum > most) [best, most] = [s, sum]
    }
    also.forEach(attempt)
    for (let i = 0; i < 80; i++) {
      const [p, q] = [found[Math.floor(random() * found.length)], found[Math.floor(random() * found.length)]]
      if (Math.hypot(p.spot.x - q.spot.x, p.spot.y - q.spot.y) > this.w / 5) attempt(fitShift([p, q]))
    }
    let of = near(best, 1.2)
    for (let i = 0; i < 3 && of.length >= 4; i++) {
      best = fitShift(of) ?? best
      of = near(best, i ? 0.6 : 0.9)
    }
    return of.length >= 4 ? { shift: best, of } : null
  }

  /**
   * Where the picture may have gone when it is not near: the best shift on the smallest copy, then made exact on the finer ones. A pixel
   * of the smallest is 8 of the picture: a whip pan is a few such steps added up, and its size would be off by a tenth.
   */
  private pan(): Pan | null {
    const l = LEVELS - 1
    const { w, h } = this.before[l]
    let [best, bx, by] = [0.3, 0, 0]
    const [mx, my] = [Math.floor(w * 0.6), Math.floor(h * 0.5)]
    for (let dy = -my; dy <= my; dy++)
      for (let dx = -mx; dx <= mx; dx++) {
        const alike = this.alike(l, dx, dy)
        if (alike > best) [best, bx, by] = [alike, dx, dy]
      }
    if (!bx && !by) return null
    let [x, y] = [bx, by]
    for (let fine = l - 1; fine > 0; fine--) {
      const [cx, cy] = [2 * x, 2 * y]
      let most = -1
      for (let dy = cy - 2; dy <= cy + 2; dy++)
        for (let dx = cx - 2; dx <= cx + 2; dx++) {
          const alike = this.alike(fine, dx, dy)
          if (alike > most) [most, x, y] = [alike, dx, dy]
        }
    }
    // Between two pixels: the top of the curve through the best and those beside it.
    const top = (a: number, b: number, c: number) => (a + c < 2 * b ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * (a - 2 * b + c)))) : 0)
    const at = (dx: number, dy: number) => this.alike(1, x + dx, y + dy)
    const mid = at(0, 0)
    return { shift: { a: 1, b: 0, tx: 2 * (x + top(at(-1, 0), mid, at(1, 0))), ty: 2 * (y + top(at(0, -1), mid, at(0, 1))) }, alike: best }
  }

  /** How alike the Frame before and this one are on one level, -1 to 1, with this one moved back by dx, dy. 0 where there is nothing to compare. */
  private alike(l: number, dx: number, dy: number) {
    const [{ w, h, px: a }, b] = [this.before[l], this.now[l].px]
    let [n, sa, sb, saa, sbb, sab] = [0, 0, 0, 0, 0, 0]
    for (let y = Math.max(0, -dy); y < Math.min(h, h - dy); y += 2)
      for (let x = Math.max(0, -dx), i = y * w + x, j = (y + dy) * w + x + dx; x < Math.min(w, w - dx); x++, i++, j++) {
        const [p, q] = [a[i], b[j]]
        n++
        sa += p
        sb += q
        saa += p * p
        sbb += q * q
        sab += p * q
      }
    const [va, vb] = [saa - (sa * sa) / n, sbb - (sb * sb) / n]
    return va > n * 9 && vb > n * 9 ? (sab - (sa * sb) / n) / Math.sqrt(va * vb) : 0
  }
}

/** How far a spot is from where a shift puts it. */
const miss = (s: Shift, f: Found) => Math.hypot(s.a * f.spot.x - s.b * f.spot.y + s.tx - f.u, s.b * f.spot.x + s.a * f.spot.y + s.ty - f.v)

/** The shift that lies closest to all of these. */
function fitShift(found: Found[]): Shift | null {
  const n = found.length
  let [mx, my, mu, mv] = [0, 0, 0, 0]
  for (const f of found) {
    mx += f.spot.x / n
    my += f.spot.y / n
    mu += f.u / n
    mv += f.v / n
  }
  let [dot, cross, size] = [0, 0, 0]
  for (const f of found) {
    const [x, y, u, v] = [f.spot.x - mx, f.spot.y - my, f.u - mu, f.v - mv]
    dot += x * u + y * v
    cross += x * v - y * u
    size += x * x + y * y
  }
  if (size < 1) return null
  const [a, b] = [dot / size, cross / size]
  const zoom = Math.hypot(a, b)
  if (!(zoom > 0.4 && zoom < 2.5)) return null
  return { a, b, tx: mu - a * mx + b * my, ty: mv - b * mx - a * my }
}
