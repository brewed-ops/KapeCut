// Wispy, the small ghost of BrewedOps, drawn on a plain 2D canvas. The art is not under KapeCut's MIT License: see LICENSE.
// This is the one source. Every Template that uses Wispy ships a copy of it as wispy.js, and a unit test keeps the copies
// equal (src/main/package-files.test.ts), so change it here and copy it again: npm run wispy:copy
//
//   wispy.draw(g, t, part, act)   draws and returns where things are: { feet, head, paws: { L, R }, s }, in the picture's pixels
//   wispy.where(t, part, act)     the same places, nothing drawn
//
// All of it follows from t: the same t is the same picture in any order. `part` is a Part as kcParts gives it (ADR 0015): the
// box x, y, w, h is the body at rest (feet in the middle of its lower edge); turn, opacity and color (of the headband) count when given.
// A list of moments is [[t, value...], ...] in Scene time; what is between two moments is a spring, so nothing jumps.
// `act`, all of it optional:
//   pose    'idle' or [[t, 'idle'], [1.2, 'cheer']]: a name of POSES below
//   look    [[t, x, y], ...]: where the face turns, -1 to 1 (left, up) to (right, down)
//   reach   { L: [[t, x, y], [t2, null]], R: ... }: a paw goes there and the arm stretches after it. In the picture's pixels
//           when `px` is true, else in art units (the body is 38 to 162 wide and 22 to 186 high). null: back to its side
//   say     [[from, to, 'word'], ...]: the mouth forms the letters of each word and the body nods with them
//   move    (t) => ({ x, y, r, sx, sy }): how far the feet are from the box in pixels, the turn in degrees, squash about the
//           feet. The sheet, the paws and the headband lag behind it by themselves
//   wear    any of WEAR below; float: 0 stands on the lower edge of its box, 1 hovers as in the app (default); tall: how many
//           art units longer the sheet hangs, for a speaker cut off by the edge of the picture; laptop: 0 to 1, how open it is
//   hold    { L: (g) => ..., R: ... }: draws what a paw holds, in art units about the paw, under it
//   light   { color, x, y, k }: a light of the scene on the sheet, from that side (-1 to 1), k strong; shade: k of the soft shade opposite
//   blink   [t, ...]: more blinks, on top of its own; seed: another life of its own
const wispy = (() => {
  const INK = { sheet: '#fbfbff', line: '#5c4033', eye: '#3d2a20', glint: '#ffffff', mouth: '#6b3226', tongue: '#f08a8a', blush: '242,154,134', heart: '#f2788a', spark: '#fff8ee', zed: '#e6e9ff', bubble: 'rgba(207,234,255,.72)', pink: '#ffd9e4', band: '#ff6b2c' }
  const RAD = Math.PI / 180
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))

  // ---- springs, worked out for any t: a step of 1, s seconds ago ----
  const SPRING = { snappy: [900, 28], bouncy: [420, 14], soft: [120, 16], float: [60, 9], stiff: [2400, 70], arm: [260, 21] }
  const step = (s, [k, d]) => {
    if (s <= 0) return 0
    const w = Math.sqrt(k)
    const z = d / (2 * w)
    if (z >= 0.999) return 1 - Math.exp(-w * s) * (1 + w * s)
    const wd = w * Math.sqrt(1 - z * z)
    return 1 - Math.exp(-z * w * s) * (Math.cos(wd * s) + ((z * w) / wd) * Math.sin(wd * s))
  }
  /** A value that springs from each moment's to the next one's. */
  const along = (list, t, value, spring) => {
    let v = value(list[0])
    for (let i = 1; i < list.length && list[i][0] < t; i++) v += (value(list[i]) - value(list[i - 1])) * step(t - list[i][0], spring)
    return v
  }

  // ---- poses: how it holds itself. lift and the paws in art units, arms in degrees ----
  const POSES = {
    idle: { lift: 8, sx: 1, sy: 1, head: 0, paws: [0, 0], arms: [20, -20], hem: 1, eye: 'open', mouth: 'o', bob: 11, breath: 0.012, slow: 1 },
    sleep: { lift: 0, sx: 1.12, sy: 0.86, head: 5, paws: [0, 0], arms: [40, -40], hem: 0.3, eye: 'shut', mouth: 'sip', bob: 4, breath: 0.035, slow: 0.4, tip: -9, extra: 'zzz' },
    drowsy: { lift: 5, sx: 1.05, sy: 0.94, head: 4, paws: [0, 0], arms: [30, -30], hem: 0.6, eye: 'tired', mouth: 'o', bob: 7, breath: 0.012, slow: 1 },
    yawn: { lift: 13, sx: 0.9, sy: 1.18, head: 0, paws: [-9, -44], arms: [165, -165], hem: 0.8, eye: 'shut', mouth: 'yawn', bob: 11, breath: 0, slow: 1 },
    droopy: { lift: 0, sx: 1.04, sy: 0.88, head: 7, paws: [0, 0], arms: [0, 0], hem: 0.3, eye: 'tired', mouth: 'frown', bob: 4, breath: 0.012, slow: 1 },
    cheer: { lift: 14, sx: 1, sy: 1, head: 0, paws: [0, -10], arms: [150, -150], hem: 1.3, eye: 'happy', mouth: 'grin', bob: 11, breath: 0, slow: 1, extra: 'sparks' },
    proud: { lift: 12, sx: 1, sy: 1.05, head: 0, paws: [0, -12], arms: [55, -55], hem: 1.1, eye: 'happy', mouth: 'smile', bob: 11, breath: 0.012, slow: 1 },
    purr: { lift: 6, sx: 1.1, sy: 0.9, head: 0, paws: [16, -25], arms: [10, -10], hem: 0.7, eye: 'happy', mouth: 'smile', bob: 5, breath: 0, slow: 1, extra: 'hearts', pink: 1 },
    ready: { lift: 8, sx: 1, sy: 1, head: 0, paws: [21, -16], arms: [20, -20], hem: 1, eye: 'open', mouth: 'o', bob: 11, breath: 0.012, slow: 1 },
    // for films, in the same art: a speaker at rest, a strain, a fright, a stern look
    talk: { lift: 4, sx: 1, sy: 1, head: 0, paws: [4, -4], arms: [20, -20], hem: 0.8, eye: 'open', mouth: 'smile', bob: 4, breath: 0.012, slow: 1 },
    strain: { lift: 0, sx: 1.04, sy: 0.95, head: 3, paws: [8, -10], arms: [20, -20], hem: 0.7, eye: 'squeeze', mouth: 'grit', bob: 0, breath: 0.01, slow: 2.4 },
    fright: { lift: 10, sx: 0.95, sy: 1.08, head: -3, paws: [6, -26], arms: [40, -40], hem: 1.3, eye: 'wide', mouth: 'o', bob: 3, breath: 0, slow: 2 },
    squeeze: { lift: 0, sx: 1.04, sy: 0.94, head: 3, paws: [4, -14], arms: [30, -30], hem: 0.7, eye: 'squeeze', mouth: 'grit', bob: 0, breath: 0, slow: 1 },
    stern: { lift: 0, sx: 1.03, sy: 0.97, head: 2, paws: [10, -6], arms: [10, -10], hem: 0.8, eye: 'stern', mouth: 'frown', bob: 2, breath: 0.012, slow: 1 },
  }
  const track = (pose) => (Array.isArray(pose) ? pose : [[-9, pose ?? 'idle']]).map(([t, name]) => [t, POSES[name] ?? POSES.idle])
  /** How much of each eye or mouth of the poses shows at t. */
  const shown = (poses, t, key) => {
    const out = {}
    const list = poses.length ? poses : track()
    out[list[0][1][key]] = 1
    for (let i = 1; i < list.length && list[i][0] < t; i++) {
      const [a, b] = [list[i - 1][1][key], list[i][1][key]]
      if (a === b) continue
      out[a] = (out[a] ?? 0) - step(t - list[i][0], SPRING.stiff)
      out[b] = (out[b] ?? 0) + step(t - list[i][0], SPRING.snappy)
    }
    return out
  }

  // ---- its own small life ----
  /** 1: the eyes are open, 0.08: shut. A blink every 2.5 to 6 s, one in five a double. */
  const lids = (t, seed, more = []) => {
    const closed = (at) => (t < at || t > at + 0.3 ? 0 : step(t - at, SPRING.stiff) - step(t - at - 0.08, SPRING.snappy))
    let k = 0
    for (const at of more) k = Math.max(k, closed(at))
    for (let i = 0, at = 0.7 + hash(seed) * 1.6; at < t + 0.1 && i < 400; i++) {
      k = Math.max(k, closed(at), hash(seed + i * 3.7) < 0.2 ? closed(at + 0.22) : 0)
      at += 2.5 + hash(seed + i * 9.1) * 3.5
    }
    return 1 - 0.92 * clamp(k, 0, 1.05)
  }

  // ---- the mouth while it talks ----
  // [half width, how far open, round 0..1, teeth]
  const SOUNDS = { a: [11, 13, 0.2, 1], e: [12, 7.5, 0.1, 1], i: [11.5, 6, 0.1, 1], y: [10.5, 6, 0.1, 1], o: [7.5, 12, 0.9, 0], u: [6, 8, 1, 0], w: [5, 5.5, 1, 0], q: [5, 5.5, 1, 0], m: [9, 0.8, 0, 0], b: [9, 0.8, 0, 0], p: [9, 0.8, 0, 0], f: [9.5, 2.6, 0, 1], v: [9.5, 2.6, 0, 1], r: [8, 5, 0.5, 0], l: [10, 6, 0.2, 0] }
  const REST = [10, 0.8, 0, 0]
  const letters = new Map()
  const soundsOf = (word) => {
    if (!letters.has(word)) {
      const all = [...String(word).toLowerCase().replace(/[^a-z]/g, '')].map((c) => (SOUNDS[c] ? c : 'x'))
      const kept = all.filter((c, i) => c !== all[i - 1] && !(c === 'x' && all.length > 3 && i % 2))
      letters.set(word, (kept.length ? kept : ['a']).map((c) => SOUNDS[c] ?? [10, 4, 0.1, 1]))
    }
    return letters.get(word)
  }
  /** The shape of the mouth at t and how much it is talking, from [[from, to, word], ...]. */
  const speech = (say, t) => {
    let on = 0
    const shape = [0, 0, 0, 0]
    let sum = 0
    for (const [a, b, word] of say) {
      if (t < a - 0.12 || t > b + 0.16) continue
      on = Math.max(on, clamp((t - a + 0.07) / 0.07) * clamp((b + 0.13 - t) / 0.1))
      const sounds = soundsOf(word)
      const one = (b - a) / sounds.length
      const add = (at, s, wide) => {
        const k = Math.exp(-(((t - at) / wide) ** 2))
        sum += k
        s.forEach((v, i) => (shape[i] += v * k))
      }
      sounds.forEach((s, i) => add(a + one * (i + 0.45), s, Math.max(0.035, one * 0.55)))
      add(b + 0.09, REST, 0.05)
    }
    return { on, shape: sum > 1e-6 ? shape.map((v) => v / sum) : REST }
  }
  /** The little nod with each word: down and back, 0 to 1. */
  const nod = (say, t) => say.reduce((sum, [a, b, word]) => (t < a || t > a + 0.5 ? sum : sum + Math.min(1, 0.5 + String(word).length / 10) * Math.sin(Math.min(1, (t - a) / 0.09) * Math.PI * 0.5) * Math.exp(-(t - a) * 9)), 0)

  // ---- the sheet: 8 strands of 4 points, swinging after the body ----
  const XS = [38, 55.71, 73.43, 91.14, 108.86, 126.57, 144.29, 162]
  const mix = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]
  const curve = (path, pts, a, z) => {
    const all = [a, ...pts, z]
    for (let i = 1; i < all.length - 2; i++) {
      const [p0, p1, p2, p3] = [all[i - 1], all[i], all[i + 1], all[i + 2]]
      path.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1])
    }
  }
  const past = (p, q) => [2 * p[0] - q[0], 2 * p[1] - q[1]]
  /** lag(row, column): how far a point hangs behind. amp: how deep the scallops are. */
  const sheet = (lag, amp, phase, tall) => {
    const seg = (170 + tall - 84) / 3
    const at = (c, r) => {
      const [x, y] = lag(r, c)
      return [XS[c] + x, 84 + r * seg + y]
    }
    const col = (c) => [0, 1, 2, 3].map((r) => at(c, r))
    const [left, up] = [col(0), col(7).reverse()]
    const [L, R] = [left[3], up[0]]
    left[3] = mix(L, left[2], 0.45)
    up[0] = mix(R, up[1], 0.45)
    const p = new Path2D()
    p.moveTo(...left[0])
    curve(p, left, [left[0][0], left[0][1] - seg], past(left[3], left[2]))
    const w = (XS[7] - XS[0]) / 7
    for (let i = 0; i < 7; i++) {
      const [a, b] = [at(i, 3), at(i + 1, 3)]
      const k = ((i % 2 ? -14 : 16) * amp + 5 * Math.sin(phase + i * 1.3) * Math.min(1, amp)) / w
      const c = [(a[0] + b[0]) / 2 - (b[1] - a[1]) * k, (a[1] + b[1]) / 2 + (b[0] - a[0]) * k]
      const mid = mix(mix(a, c, 0.5), mix(c, b, 0.5), 0.5)
      if (i === 0) p.quadraticCurveTo(...L, ...mid)
      else p.quadraticCurveTo((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, ...mid)
      if (i === 6) p.quadraticCurveTo(...R, ...up[0])
      else p.quadraticCurveTo((c[0] + b[0]) / 2, (c[1] + b[1]) / 2, ...b)
    }
    curve(p, up, past(up[0], up[1]), [up[3][0], up[3][1] - seg])
    p.bezierCurveTo(up[3][0], 44, 136, 22, 100, 22)
    p.bezierCurveTo(64, 22, left[0][0], 44, ...left[0])
    p.closePath()
    return p
  }

  // ---- drawing ----
  const pen = (g, color, w) => ((g.strokeStyle = color), (g.lineWidth = w))
  const line = (g, d, w, color = INK.line) => (pen(g, color, w), g.stroke(typeof d === 'string' ? new Path2D(d) : d))
  const oval = (g, x, y, rx, ry, fill, w = 0, stroke = INK.line) => {
    g.beginPath()
    g.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, 7)
    if (fill) (g.fillStyle = fill), g.fill()
    if (w) pen(g, stroke, w), g.stroke()
  }
  /** Draws inside its own transform: moved to x, y, turned, scaled there. */
  const set = (g, x, y, r, sx, sy, draw) => {
    if (!sx || !sy) return
    g.save()
    g.translate(x, y)
    if (r) g.rotate(r * RAD)
    g.scale(sx, sy)
    draw()
    g.restore()
  }
  const shape = (g, d, fill, w = 6, stroke = INK.line) => {
    const p = new Path2D(d)
    if (fill) (g.fillStyle = fill), g.fill(p)
    if (w) line(g, p, w, stroke)
  }

  /** A place on the face when it is turned: like a point on a ball. Gives x, y and how narrow it gets. */
  const turned = (x, y, [gx, gy]) => {
    const a = Math.asin(clamp((x - 100) / 72, -1, 1))
    const b = clamp(a + gx * 0.27, -1.2, 1.2)
    return [100 + 72 * Math.sin(b), y + gy * 11 + Math.abs(gx) * 1.2, Math.max(0.35, Math.cos(b) / Math.cos(a))]
  }
  const EYES = {
    open: (g, side, lid) => {
      oval(g, 0, 0, 8.5, 11 * lid, INK.eye)
      if (lid > 0.35) oval(g, 2.8, -4.6 * lid, 3.1, 3.1 * lid, INK.glint), oval(g, -3, 4.4 * lid, 1.5, 1.5 * lid, INK.glint)
    },
    wide: (g, side, lid) => {
      oval(g, 0, -1, 9.6, 13 * lid, INK.eye)
      if (lid > 0.35) oval(g, 2.6, -6.4 * lid, 3.6, 3.6 * lid, INK.glint), oval(g, -3.2, 5 * lid, 1.7, 1.7 * lid, INK.glint)
    },
    stern: (g, side, lid) => {
      g.save()
      g.beginPath()
      g.moveTo(-14, -7 + side * 4)
      g.lineTo(14, -7 - side * 4)
      g.lineTo(14, 16)
      g.lineTo(-14, 16)
      g.clip()
      EYES.open(g, side, lid)
      g.restore()
      line(g, `M-11 ${-7 + side * 3.2} L11 ${-7 - side * 3.2}`, 4.6)
    },
    shut: (g) => line(g, 'M-9 -1 Q0 7 9 -1', 5),
    tired: (g) => (shape(g, 'M-7 2 A7 7 0 0 0 7 2 Z', INK.eye, 0), line(g, 'M-9 1 H9', 4)),
    happy: (g) => line(g, 'M-9 4 Q0 -9 9 4', 5.5),
    squeeze: (g, side) => line(g, side < 0 ? 'M-8 -7 L7 0 L-8 7' : 'M8 -7 L-7 0 L8 7', 5),
  }
  const MOUTHS = {
    o: (g) => oval(g, 0, 0, 5, 6, INK.mouth, 3.5),
    sip: (g) => oval(g, 0, 4, 4, 4, INK.mouth, 3),
    grin: (g) => shape(g, 'M-14 -4 Q0 -4 14 -4 Q12 14 0 14 Q-12 14 -14 -4 Z', INK.mouth, 4),
    frown: (g) => line(g, 'M-9 8 Q0 1 9 8', 4),
    yawn: (g) => (oval(g, 0, 5, 10, 13, INK.mouth, 4), oval(g, 0, 12, 5.5, 4, INK.tongue)),
    smile: (g) => line(g, 'M-12 -2 Q0 12 12 -2', 4.5),
    grit: (g) => line(g, 'M-10 4 Q-6 -1 -3 3 Q0 7 3 3 Q6 -1 10 4', 4),
  }
  const talkMouth = (g, [w, open, round, teeth]) => {
    const [top, low] = [-2 - open * 0.3 * round, open * (1 - 0.3 * round)]
    const p = new Path2D()
    p.moveTo(-w, 0)
    p.bezierCurveTo(-w * (0.75 + 0.3 * round), top - open * 0.25 * round, w * (0.75 + 0.3 * round), top - open * 0.25 * round, w, 0)
    p.bezierCurveTo(w * 0.95, low * 1.32 + 1, -w * 0.95, low * 1.32 + 1, -w, 0)
    p.closePath()
    g.fillStyle = INK.mouth
    g.fill(p)
    g.save()
    g.clip(p)
    if (open > 5) oval(g, 0, low * 1.02 + 2, w * 0.62, open * 0.36, INK.tongue)
    if (teeth && open > 3.4) (g.fillStyle = '#fffaf4'), (g.globalAlpha *= clamp((open - 3.4) / 2)), g.fillRect(-w * 0.72, top - 3, w * 1.44, 4.4)
    g.restore()
    line(g, p, 3.8)
  }

  /** Behind or over the face; how far a loose end swings comes in as swing (degrees). */
  const WEAR = {
    band: (g, swing, color) => {
      line(g, 'M41 50 Q100 30 159 50', 9, color)
      set(g, 159, 50, swing, 1, 1, () => (line(g, 'M0 0 l14 -6', 6, color), set(g, 0, 0, swing * 0.6, 1, 1, () => line(g, 'M0 0 l14 8', 6, color))))
    },
    beanie: (g, swing) => {
      shape(g, 'M44 48 C42 14 72 2 100 2 C128 2 158 14 156 48 Q100 22 44 48 Z', '#ff8a7a', 5)
      line(g, 'M62 22 q6 -11 18 -14', 3.5, '#ffb3a8')
      line(g, 'M52 42 Q100 16 148 42', 20)
      line(g, 'M52 42 Q100 16 148 42', 13, '#fff8ee')
      line(g, 'M66.5 31 V40.5 M83 25.5 V35 M100 24 V33.5 M117 25.5 V35 M133.5 31 V40.5', 3, '#e8d8c0')
      set(g, 100, 6, swing, 1, 1, () => oval(g, 0, -10, 11, 11, '#fff8ee', 4.5))
    },
    party: (g, swing) =>
      set(g, 100, 32, -12 + swing * 0.3, 1, 1, () => {
        shape(g, 'M-24 0 L3 -52 L26 -2 Q1 7 -24 0 Z', '#8fd3ff', 5)
        line(g, 'M-12 -19 L16 -23 M-5 -34 L9 -37', 5, '#f78fb8')
        line(g, 'M-21 -2 Q1 5 23 -4', 5, '#ffd24a')
        oval(g, 3, -53, 8, 8, '#ffd24a', 4)
      }),
    bow: (g, swing) =>
      set(g, 134, 32, 20 + swing * 0.3, 1, 1, () => {
        for (const s of [1, -1]) set(g, 0, 0, 0, s, 1, () => (shape(g, 'M0 0 C10 -18 30 -16 28 0 C30 16 10 18 0 0 Z', '#f78fb8', 5), line(g, 'M9 -3 Q16 -8 22 -4', 3, '#ffd0e2')))
        oval(g, 0, 0, 7, 7, '#ff6aa5', 4.5)
      }),
  }
  const FACE_WEAR = {
    glasses: (g, look) => {
      const [l, r] = [turned(70, 64, look), turned(130, 64, look)]
      for (const [x, y, k] of [l, r]) oval(g, x, y, 17 * k, 17, 'rgba(191,230,255,.35)', 5), line(g, `M${x - 11 * k} ${y - 8} Q${x - 8 * k} ${y - 13} ${x - 3 * k} ${y - 14}`, 3, INK.glint)
      line(g, `M${l[0] + 17 * l[2]} ${l[1] - 3} Q${(l[0] + r[0]) / 2} ${l[1] - 10} ${r[0] - 17 * r[2]} ${r[1] - 3} M${l[0] - 17 * l[2]} ${l[1] - 2} L${Math.min(43, l[0] - 18 * l[2])} ${l[1] - 6} M${r[0] + 17 * r[2]} ${r[1] - 2} L${Math.max(157, r[0] + 18 * r[2])} ${r[1] - 6}`, 5)
    },
  }

  // ---- the laptop of its focus time ----
  const L = { frame: '#4f4164', base: '#ada0e5', deck: '#e8e4ff', rim: '#cebefc', lid: '#aa9af1', shine: '#e1d9ff', keyFrame: '#77669b', keyEdge: '#8577b4', key: '#fffbff', cream: '#fff4ce', crease: '#dfdcf1' }
  const TAPS = [9, 25, 41, 67]
  const PAW = [[0, -2], [4, -5], [9, 1.8], [15, -2], [20, -5], [25, 1.8], [32, -2], [36, -5], [41, 1.8], [58, -2], [62, -5], [67, 1.8], [74, -2], [100, -2]]
  const sample = (list, p) => {
    const i = Math.max(1, list.findIndex((k) => k[0] >= p))
    const [[a, x], [b, y]] = [list[i - 1], list[i]]
    const k = clamp((p - a) / (b - a))
    return x + (y - x) * k * k * (3 - 2 * k)
  }
  const laptop = (g, t, open) => {
    const phase = (late) => ((((t - late) % 3.5) + 3.5) % 3.5) / 0.035
    const cap = (i, j, hot, down) =>
      set(g, 125 + 11 * i + 8 * j, 122 - 2.75 * i + 4 * j + down, 0, 1, 1, () => (shape(g, 'M-5 0L1 -1.5L6 1L6 3L0 4.5L-5 2Z', L.keyEdge, 1, L.keyFrame), shape(g, 'M-5 0L1 -1.5L6 1L0 2.5Z', hot ? L.cream : L.key, 1, L.keyFrame)))
    const paw = (x, y, r) => set(g, x, y, 0, 1, 1, () => (g.translate(0, -8), g.rotate(r * RAD), g.translate(0, 8), shape(g, 'M-8 -11C-8 -23 9 -23 9 -10V-6C9 4 -8 4 -8 -6Z', INK.sheet, 3.5), line(g, 'M-5 -6Q-2 -1 5 -5', 2.5, L.crease)))
    set(g, 161.2, 180.6, 0, 1.4925 * open, 1.4925 * open, () => {
      g.translate(-170, -140)
      shape(g, 'M112 122L178 106L225 127V132Q225 135 222 136L162 150Q158 151 154 149L114 130Q112 129 112 126Z', L.base, 3, L.frame)
      shape(g, 'M114 121L175 106Q178 105 182 107L224 127L161 143Q158 144 155 142L114 125Q110 123 114 121Z', L.deck, 2.4, L.frame)
      line(g, 'M145 142L150 144.3', 2, L.frame)
      const [l, r] = [phase(0), phase(0.24)]
      const press = (p) => Math.max(0, ...TAPS.map((k) => 1.8 * (1 - Math.abs(p - k) / 3)))
      for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) cap(i, j, j === 1 && (i === 0 || i === 3), j === 1 && i === 0 ? press(l) : j === 1 && i === 3 ? press(r) : 0)
      paw(132, 124 + sample(PAW, l), -12)
      shape(g, 'M158 143L178 101Q180 97 185 96L240 86Q247 85 245 91L225 132L163 147Z', L.rim, 3, L.frame)
      shape(g, 'M162 146L181 104Q183 100 187 99L241 88Q247 87 245 92L226 132Z', L.lid, 2.5, L.frame)
      line(g, 'M185 106L188 103L205 100', 2.5, L.shine)
      set(g, 204, 116, -12, 1, 1, () => {
        g.transform(1, 0, Math.tan(-20 * RAD), 1, 0, 0)
        shape(g, 'M-2 -8Q0 -12 2 -8L4 -4L9 -3Q12 -3 10 0L6 4L7 9Q7 12 4 10L0 8L-5 10Q-8 11 -7 8L-6 4L-10 0Q-12 -3 -9 -3L-4 -4Z', '#ffdb76', 2, '#83512d')
        line(g, 'M-2 -4L0 -7', 2, '#fffbe4')
      })
      paw(163, 116 + sample(PAW, r), 15)
    })
  }

  // ---- small things around it ----
  const EXTRAS = {
    sparks: (g, t, k) => {
      for (const [x, y, s, late] of [[18, 70, 1, 0], [184, 60, 0.8, 0.9]]) {
        const n = s * k * (0.86 + 0.14 * Math.sin(t * 5 + late * 4))
        set(g, x, y, 8 * Math.sin(t * 2.2 + late), n, n, () => shape(g, 'M0 -9 Q1 -1 9 0 Q1 1 0 9 Q-1 1 -9 0 Q-1 -1 0 -9 Z', INK.spark, 3))
      }
    },
    hearts: (g, t, k) => {
      for (const [x, y, s, late] of [[52, 24, 1, 0], [150, 16, 0.7, 0.4], [110, -4, 0.55, 0.75]]) {
        const p = (t * 0.8 + late) % 1
        const o = Math.min(1, p / 0.12, p > 0.55 ? (1 - p) / 0.45 : 1) * k
        set(g, x + 3 * Math.sin(p * 6), y - 24 * p, 0, s * (0.6 + 0.4 * o), s * (0.6 + 0.4 * o), () => ((g.globalAlpha *= clamp(o)), shape(g, 'M0 7 C-13 -2 -10 -14 0 -8 C10 -14 13 -2 0 7 Z', INK.heart, 3.5)))
      }
    },
    zzz: (g, t, k) => {
      for (let i = 0; i < 3; i++) {
        const p = (t / 3 + i / 3) % 1
        const n = Math.sin(Math.PI * p) * (0.7 + 0.6 * p) * k
        set(g, 150 + 30 * p + 4 * Math.sin(p * 6.3), 33 - 50 * p, 0, n, n, () => {
          const z = new Path2D('M-6.2 -6.5 L8.8 -6.5 L8.1 -3.2 L-3.4 3.2 L6.9 3.2 L6.2 6.5 L-8.8 6.5 L-8.1 3.2 L3.4 -3.2 L-6.9 -3.2 Z')
          line(g, z, 4)
          g.fillStyle = INK.zed
          g.fill(z)
        })
      }
    },
  }

  /** Everything about it at t that the drawing needs. */
  const state = (t, part, act = {}) => {
    const poses = track(act.pose)
    const of = (key, spring, i) => along(poses, t, ([, p]) => (i === undefined ? (p[key] ?? 0) : p[key][i]), SPRING[spring])
    const seed = act.seed ?? 1
    const float = act.float ?? 1
    const s = Math.min(part.w / 130, part.h / 167)
    const life = t + seed * 7.3
    /** Where the feet are at any time: what the Scene moves plus the hover, in art units. */
    const base = (u) => {
      const m = act.move?.(u) ?? {}
      const h = of.bob * float
      return [(m.x ?? 0) / s + (h / 11) * 3 * Math.sin((life + u - t) * 1.3), (m.y ?? 0) / s - h * (0.5 - 0.5 * Math.cos((life + u - t) * 2.2)), m]
    }
    of.bob = of('bob', 'soft')
    const [px, py, m] = base(t)
    // What hangs swings after what carries it: the speed of the last third of a second, each moment of it dying out as it swings.
    const [N, D] = [9, 0.034]
    const speeds = []
    for (let i = 0, last = [px, py]; i < N; i++) {
      const at = base(t - (i + 1) * D)
      speeds.push([last[0] - at[0], last[1] - at[1]])
      last = at
    }
    const lagOf = (late, swing) => {
      let [x, y] = [0, 0]
      speeds.forEach(([dx, dy], i) => {
        const k = Math.exp((-(i + 0.5) * D) / late) * Math.cos((i + 0.5) * D * swing)
        x -= dx * k
        y -= dy * k
      })
      const soft = (v, max) => max * Math.tanh(v / max)
      return [soft(x, 34), soft(y * 0.55, 26)]
    }
    const lags = [[0.05, 7, 0.4], [0.09, 7.5, 0.75], [0.14, 8, 1]].map(([late, swing, k]) => lagOf(late, swing).map((v) => v * k))
    lags.unshift([0, 0])
    const say = act.say ?? []
    const nods = nod(say, t)
    const breath = of('breath', 'soft') * Math.sin((life / 3.2) * 6.283 * of('slow', 'soft'))
    const rock = float * (of.bob / 11) * 2.5 * Math.sin(life * 1.1 + 1)
    const look = act.look ? [along(act.look, t, (k) => k[1], SPRING.soft), along(act.look, t, (k) => k[2], SPRING.soft)] : [0, 0]
    const r = (m.r ?? 0) + rock + of('tip', 'float') + (part.turn ?? 0)
    const [sx, sy] = [of('sx', 'float') * (1 + 0.5 * breath + 0.02 * nods) * (m.sx ?? 1), of('sy', 'float') * (1 + breath - 0.035 * nods) * (m.sy ?? 1)]
    const feet = [part.x + part.w / 2 + px * s, part.y + part.h + (py - of('lift', 'float') * float) * s]
    // art units to the picture: about the feet, 186 down the art
    const [cos, sin] = [Math.cos(r * RAD), Math.sin(r * RAD)]
    const out = ([x, y]) => {
      const [a, b] = [(x - 100) * sx * s, (y - 186) * sy * s]
      return [feet[0] + a * cos - b * sin, feet[1] + a * sin + b * cos]
    }
    const back = ([X, Y]) => {
      const [a, b] = [X - feet[0], Y - feet[1]]
      return [(a * cos + b * sin) / (sx * s) + 100, (-a * sin + b * cos) / (sy * s) + 186]
    }
    const paw = (side) => {
      const i = side === 'L' ? 0 : 1
      const sign = i ? -1 : 1
      const angle = of('arms', 'bouncy', i)
      const [ax, ay] = [i ? 156 : 44, 124]
      const lag = mix(lags[1], lags[2], 0.4)
      const home = [ax + sign * of('paws', 'soft', 0) - Math.sin(angle * RAD) * 13 + lag[0], ay + of('paws', 'soft', 1) + Math.cos(angle * RAD) * 13 + lag[1]]
      const list = act.reach?.[side]
      if (!list) return { at: home, angle, home }
      const to = (k) => (k[1] === null ? home : act.px ? back([k[1], k[2]]) : [k[1], k[2]])
      const at = [0, 1].map((n) => along([[-99, null], ...list], t, (k) => to(k)[n], SPRING[k0(list)]))
      return { at, angle, home }
    }
    const k0 = (list) => list.spring ?? 'arm'
    return { poses, of, s, seed, life, float, m, lags, say, nods, look, r, sx, sy, feet, out, back, paws: { L: paw('L'), R: paw('R') } }
  }
  const places = (st) => ({ feet: st.feet, s: st.s, head: st.out([100, 19]), face: st.out([100, 80]), paws: { L: st.out(st.paws.L.at), R: st.out(st.paws.R.at) }, out: st.out })

  /** The colour of the sheet at a place, with the light and the shade that draw() lays over the body. */
  const tone = ([x, y], act) => {
    const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
    let c = rgb(INK.sheet)
    const over = (lx, ly, color, k) => {
      const a = clamp(k) * clamp(1 - (Math.hypot(x - 100 - lx * 75, y - 104 - ly * 85) - 6) / 114)
      c = c.map((v, i) => v + (rgb(color)[i] - v) * a)
    }
    if (act.light) over(act.light.x ?? 0, act.light.y ?? 1, act.light.color, act.light.k ?? 0.3), over(-(act.light.x ?? 0), -(act.light.y ?? 1) * 0.2, '#8d86b8', act.shade ?? 0)
    return `rgb(${c.map(Math.round).join(',')})`
  }

  const arm = (g, st, side, act) => {
    const { at, angle, home } = st.paws[side]
    const i = side === 'L' ? -1 : 1
    const far = Math.hypot(at[0] - home[0], at[1] - home[1])
    const k = clamp((far - 12) / 10)
    const inner = [100 + i * 45, 122]
    let lean = angle
    let wide = 14.5
    if (k > 0) {
      // the sheet stretches after the paw: a soft tube, bowed a little by its own weight, thinner the further it goes
      const [dx, dy] = [at[0] - inner[0], at[1] - inner[1]]
      const long = Math.hypot(dx, dy)
      const thin = clamp(1.12 - long / 420, 0.7, 1)
      wide *= thin
      const bow = [inner[0] + dx * 0.5 + i * Math.min(16, long * 0.12), inner[1] + dy * 0.5 + Math.min(14, long * 0.1)]
      const tube = new Path2D()
      tube.moveTo(...inner)
      tube.quadraticCurveTo(...bow, ...at)
      g.save()
      g.globalAlpha *= k
      g.lineCap = 'butt'
      // the ink comes up out of the sheet, so the arm grows from it
      const ink = g.createLinearGradient(...inner, ...mix(inner, at, Math.min(1, 26 / Math.max(26, long))))
      ink.addColorStop(0, INK.line + '00')
      ink.addColorStop(1, INK.line)
      line(g, tube, 26 * thin, ink)
      g.lineCap = 'round'
      const skin = g.createLinearGradient(...inner, ...at)
      skin.addColorStop(0, tone(inner, act))
      skin.addColorStop(Math.min(1, 60 / Math.max(60, long)), tone(mix(inner, at, Math.min(1, 60 / long)), act))
      skin.addColorStop(1, tone(at, act))
      line(g, tube, 14.5 * thin, skin)
      const inside = new Path2D()
      inside.moveTo(100 + i * 30, 122)
      inside.lineTo(...inner)
      const fade = g.createLinearGradient(100 + i * 30, 0, inner[0], 0)
      fade.addColorStop(0, tone([100 + i * 30, 122], act))
      fade.addColorStop(1, tone(inner, act))
      line(g, inside, 15 * thin, fade)
      g.restore()
      lean = angle * (1 - k) + (Math.atan2(at[1] - bow[1], at[0] - bow[0]) / RAD - 90) * k
    }
    set(g, at[0], at[1], 0, 1, 1, () => act.hold?.[side]?.(g))
    set(g, at[0], at[1], lean, 1, 1, () => {
      oval(g, 0, 0, 9.5 + k, 10.5 + 1.5 * k, tone(at, act), 6)
      if (k > 0) {
        // the paw is the end of the arm: no line between them
        g.beginPath()
        g.rect(-wide / 2, -16, wide, 13)
        g.save()
        g.globalAlpha *= k
        g.fillStyle = tone(at, act)
        g.fill()
        g.restore()
      }
    })
  }

  const draw = (g, t, part, act = {}) => {
    const st = state(t, part, act)
    const { poses, of, s, life, lags, look, r, sx, sy, feet, say } = st
    g.save()
    g.lineCap = g.lineJoin = 'round'
    g.globalAlpha *= part.opacity ?? 1
    g.translate(...feet)
    g.rotate(r * RAD)
    g.scale(s, s)
    g.save()
    g.scale(sx, sy)
    g.translate(-100, -186)
    // the lag is in the picture's directions; the sheet is turned
    const [cos, sin] = [Math.cos(-r * RAD), Math.sin(-r * RAD)]
    const local = lags.map(([x, y]) => [x * cos - y * sin, x * sin + y * cos])
    const body = sheet((row) => local[row], of('hem', 'soft'), life * 2.4 * of('slow', 'soft'), act.tall ?? 0)
    if (act.behind) for (const side of act.behind) arm(g, st, side, act)
    g.fillStyle = INK.sheet
    g.fill(body)
    const pink = of('pink', 'snappy')
    if (pink > 0.01) g.save(), (g.globalAlpha *= 0.85 * clamp(pink)), (g.fillStyle = INK.pink), g.fill(body), g.restore()
    const lit = (x, y, color, k) => {
      if (!(k > 0)) return
      g.save()
      g.clip(body)
      const far = g.createRadialGradient(100 + x * 75, 104 + y * 85, 6, 100 + x * 75, 104 + y * 85, 120)
      far.addColorStop(0, color)
      far.addColorStop(1, color + '00')
      g.globalAlpha *= clamp(k)
      g.fillStyle = far
      g.fillRect(-60, -20, 320, 420)
      g.restore()
    }
    if (act.light) lit(act.light.x ?? 0, act.light.y ?? 1, act.light.color, act.light.k ?? 0.3), lit(-(act.light.x ?? 0), -(act.light.y ?? 1) * 0.2, '#8d86b8', act.shade ?? 0)
    line(g, body, 6)
    const swing = clamp(-lags[2][0] * 1.6 + lags[2][1] * 0.8, -50, 50) + 3 * Math.sin(life * 2)
    const wear = act.wear ?? []
    for (const name of wear) if (name === 'band') WEAR.band(g, swing, part.color ?? INK.band)
    // the face, a little behind the body
    g.save()
    g.translate(0.35 * local[1][0], of('head', 'soft') + 0.2 * local[1][1] + 2.4 * st.nods)
    for (const x of [56, 144]) {
      const [X, Y, k] = turned(x, 90, look.map((v) => v * 0.8))
      set(g, X, Y, 0, k, 1, () => {
        const glow = g.createRadialGradient(0, 0, 0, 0, 0, 13)
        glow.addColorStop(0, `rgba(${INK.blush},.8)`)
        glow.addColorStop(1, `rgba(${INK.blush},0)`)
        g.scale(1, 8 / 13)
        oval(g, 0, 0, 13, 13, glow)
      })
    }
    const lid = lids(life, st.seed, (act.blink ?? []).map((b) => b + life - t))
    const eyes = shown(poses, t, 'eye')
    for (const [x, side] of [[70, -1], [130, 1]]) {
      const [X, Y, k] = turned(x, 64, look)
      // one look at a time: it narrows, and the next one opens, as in a blink
      const [name, o] = Object.entries(eyes).reduce((a, b) => (b[1] > a[1] ? b : a))
      set(g, X, Y, 0, k, clamp(o * 2 - 1, 0.12, 1), () => EYES[name](g, side, lid))
    }
    for (const name of wear) FACE_WEAR[name]?.(g, look)
    const [X, Y, k] = turned(100, 96, look)
    const talk = speech(say, t)
    const mouths = shown(poses, t, 'mouth')
    if (talk.on > 0.4) set(g, X, Y + 1, 0, k, 1, () => talkMouth(g, talk.shape))
    else for (const [name, o] of Object.entries(mouths)) if (o * (1 - talk.on * 2) > 0.05) set(g, X, Y, 0, k * clamp(o, 0, 1.2), clamp(o, 0, 1.2) * (1 - talk.on), () => MOUTHS[name](g))
    g.restore()
    for (const name of wear) if (name !== 'band') WEAR[name]?.(g, swing)
    const pack = clamp(act.laptop ?? 0, 0, 1.2)
    if (pack < 0.5) for (const side of ['L', 'R']) if (!act.behind?.includes(side)) arm(g, st, side, act)
    g.restore()
    // around it: squash does not reach these
    g.translate(-100, -186)
    if (pack > 0.01) laptop(g, t, pack)
    const extras = shown(poses, t, 'extra')
    for (const [name, o] of Object.entries(extras)) if (EXTRAS[name] && o > 0.02) EXTRAS[name](g, life, clamp(o))
    g.restore()
    return places(st)
  }

  return { draw, where: (t, part, act) => places(state(t, part, act)), POSES: Object.keys(POSES), WEAR: [...Object.keys(WEAR), ...Object.keys(FACE_WEAR)], INK, step, SPRING }
})()
