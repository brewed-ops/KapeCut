// How the cast is dressed: a large white head with heavy lids, wild hair in loose pen strokes, a pelt, thin black limbs, bare feet.
// rig.js moves them.
//
//   wear: { pelt: 'spots' | 'stripes' | 'shaggy' | 'plain', hair: 'wild' | 'long' | 'knot' | 'bald' | 'mop', hairs: a colour, beard: true, wide: true,
//           skin: a colour, twig: true, tusks: true, bone: true, lashes: true }
;(() => {
  const { C, clamp, mix, smooth, out, noise, hash, blend, fade, stroke, shape, oval, put, curve, hatch, SHAPE } = motion
  const { sin, cos, PI, sign, hypot, max, min, abs, floor } = Math
  const { HEAD } = SHAPE
  const THIN = 0.0125
  const LIMB = 0.036

  const ribbon = (pts, w) => {
    const [a, b] = [[], []]
    pts.forEach((p, i) => {
      const [q, r] = [pts[max(0, i - 1)], pts[min(pts.length - 1, i + 1)]]
      const [dx, dy] = [r[0] - q[0], r[1] - q[1]]
      const n = hypot(dx, dy) || 1
      const v = w(i / (pts.length - 1)) / 2
      a.push([p[0] - (dy / n) * v, p[1] + (dx / n) * v])
      b.unshift([p[0] + (dy / n) * v, p[1] - (dx / n) * v])
    })
    return [...a, ...b]
  }
  const limb = (a, j, b) => {
    const q = (p, r, k) => [mix(p[0], r[0], k), mix(p[1], r[1], k)]
    const [p, r] = [q(j, a, 0.2), q(j, b, 0.2)]
    return [a, p, [0, 1].map((i) => 0.25 * p[i] + 0.5 * j[i] + 0.25 * r[i]), r, b]
  }

  // ---- the face: two large eyes with lids, a nose, a mouth that hardly moves ----
  const face = (g, b, p, t, wear) => {
    const f = b.face
    const [lx, ly] = b.eyes
    const d = b.dir
    const s = sign(d) || 1
    const seed = 40 + p.seed * 9
    // one slow blink every 3.4 s, each at another moment
    const beat = t / 3.4 + p.seed * 0.37
    const at = (beat - floor(beat)) * 3.4 - 1
    const blink = at > 0 && at < 0.32 ? sin((PI * at) / 0.32) ** 0.6 : 0
    const cx = clamp(lx, -1, 1) * 0.034 * d
    const cy = 0.022
    const gap = 0.066
    // how far the lid hangs: half shut is what they look like when nothing is the matter
    const open = clamp((f.e - 0.18) * 0.62, 0, 1)
    for (const n of [-1, 1]) {
      const [x, r] = [cx + n * gap * (1 - 0.12 * n * d * abs(clamp(lx, -1, 1))), 0.056 - 0.006 * n * d]
      oval(g, x, cy, r, r * 1.02, {
        fill: '#fffdf6', w: THIN, seed: seed + n,
        inside: () => {
          g.fillStyle = C.INK
          g.beginPath()
          g.arc(x + clamp(lx, -1, 1) * r * 0.5 * d, cy + clamp(ly, -1, 1) * r * 0.42 - r * 0.1, r * 0.27, 0, 7)
          g.fill()
          const lid = mix(cy + r * (-0.1 + open * 1.25), cy - r * 0.75, blink)
          g.fillStyle = blend(wear.skin ?? C.PAPER, '#6d5f63', 0.3)
          g.fillRect(x - r * 1.2, lid, r * 2.4, r * 3)
          stroke(g, [[x - r * 1.1, lid + f.bt * n * 0.012], [x + r * 1.1, lid - f.bt * n * 0.012]], { w: THIN * 1.15, seed: seed + 5 + n, rough: 0.4 })
          // tired: a bag under the eye
          stroke(g, [[x - r, cy - r * 0.72], [x, cy - r * 0.86], [x + r, cy - r * 0.72]], { w: 0.006, curved: true, seed: seed + 9 })
        },
      })
      stroke(g, [[x - r * 0.7, cy - r * 1.24], [x + r * 0.05, cy - r * 1.38], [x + r * 0.7, cy - r * 1.2]], { w: 0.0065, curved: true, seed: seed + 12 + n })
      if (wear.lashes) for (const k of [-0.3, 0.2, 0.7]) stroke(g, [[x + k * r * n, cy + r * 0.95], [x + k * r * 1.5 * n, cy + r * 1.42]], { w: 0.008, seed: seed + 15 })
      // brows: thick, made of short strokes
      const y = cy + r * 1.36 + 0.024 * clamp(f.e - 1, -0.5, 0.6) + (wear.lashes ? 0.014 : 0)
      const tilt = f.b * f.bt * 0.03 * n + 0.004 * n * s
      const bold = wear.lashes ? 0.7 : 1.15
      for (let i = 0; i < 6; i++) {
        const k = (i / 5 - 0.5) * 2
        stroke(g, [[x + k * r * 0.92, y - k * tilt - 0.007], [x + k * r * 0.92 + 0.016 * n, y - k * tilt + 0.012]], { w: 0.0135 * bold, seed: seed + 20 + i, color: wear.brow ?? C.INK })
      }
    }
    // the nose points where they look
    const nx = cx * 1.6 + s * 0.012
    stroke(g, [[nx - s * 0.008, -0.022], [nx + s * 0.024, -0.034], [nx + s * 0.026, -0.053], [nx, -0.056]], { w: THIN, curved: true, seed: seed + 30, rough: 0.5 })
    const talk = b.talk > 0.25 ? b.talk : 0
    const o = max(f.o, talk)
    const [mx, my] = [cx * 1.3, -0.1]
    const w = f.w * 1.25
    if (o > 0.25) shape(g, Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * 2 * PI
      return [mx + cos(a) * w * 0.78, my + sin(a) * 0.034 * o]
    }), { fill: '#4a1712', w: THIN, curved: true, seed: seed + 31, inside: () => { g.fillStyle = '#fffaf0'; g.fillRect(mx - w, my + 0.014 * o, w * 2, 0.05) } })
    else {
      stroke(g, [[mx - w * 0.8, my + f.c * 0.016], [mx, my - f.c * 0.013], [mx + w * 0.8, my + f.c * 0.016 + 0.004]], { w: THIN * 1.15, curved: true, seed: seed + 32, rough: 0.6 })
      stroke(g, [[mx - w * 0.86, my + f.c * 0.016 + 0.008], [mx - w * 0.92, my + f.c * 0.016 - 0.008]], { w: 0.007, seed: seed + 33 })
    }
    if (!wear.lashes && !wear.beard && !wear.young) {
      // two days without a shave
      for (let i = 0; i < 26; i++) {
        const a = -PI / 2 + (hash(i * 1.9 + seed) - 0.5) * 2.2
        const r = HEAD * (0.62 + 0.33 * hash(i * 4.7 + seed))
        const [x, y] = [cos(a) * r, sin(a) * r]
        if (abs(x - mx) < w && abs(y - my) < 0.016) continue
        stroke(g, [[x, y], [x + 0.003, y - 0.011]], { w: 0.0055, seed: 5 })
      }
    }
    // lines on the forehead when the brows are up
    if (f.e > 1.1 || f.bt > 0.2) for (const k of [0, 1]) stroke(g, [[cx - 0.05, 0.122 + k * 0.017], [cx, 0.127 + k * 0.017], [cx + 0.05, 0.121 + k * 0.017]], { w: 0.0065, curved: true, seed: seed + 35 + k })
  }

  /** Loose strokes out of the head. from, to: angles; long; how many. lag: they come after the head. */
  const strands = (g, n, from, to, long, color, { lag = 0, droop = 0.2, w = 0.013, seed = 1, root = 0.94 } = {}) => {
    for (let i = 0; i < n; i++) {
      const a = mix(from, to, (i + 0.8 * (hash(i * 3.7 + seed) - 0.5)) / (n - 1))
      const r = HEAD * root
      const q = long * (0.6 + 0.7 * hash(i * 2.3 + seed))
      const bow = (hash(i * 5.1 + seed) - 0.5) * 0.9
      const [x, y] = [cos(a) * r, sin(a) * r]
      const tip = [x + cos(a + bow) * q - lag * q * 0.8, y + sin(a + bow) * q - droop * q]
      stroke(g, [[x - cos(a) * 0.03, y - sin(a) * 0.03], [x + cos(a + bow * 0.2) * q * 0.5 - lag * q * 0.25, y + sin(a + bow * 0.2) * q * 0.55], tip], { w: w * (0.8 + 0.5 * hash(i + seed)), color, curved: true, seed: seed + i })
    }
  }
  const HAIR = {
    wild: {
      behind: (g, d, c, lag) => strands(g, 34, PI * -0.12, PI * 1.12, 0.15, c, { lag, seed: 3, w: 0.017 }),
      front: (g, d, c, lag) => { strands(g, 26, PI * 0.1, PI * 0.9, 0.09, c, { lag, seed: 9, droop: -0.1, root: 0.9 }); strands(g, 9, PI * 0.32, PI * 0.68, -0.075, c, { lag, seed: 15, root: 0.98 }) },
    },
    mop: {
      behind: (g, d, c, lag) => strands(g, 30, PI * -0.2, PI * 1.2, 0.09, c, { lag, seed: 21, droop: 0.7, w: 0.02 }),
      front: (g, d, c) => { for (let i = 0; i < 17; i++) { const x = (i / 16 - 0.5) * 0.3; stroke(g, [[x * 0.4, HEAD * 1.04], [x * 0.95, HEAD * 0.86], [x * 1.12 + 0.012 * (hash(i) - 0.5), 0.088 + 0.025 * hash(i * 3)]], { w: 0.018, color: c, curved: true, seed: 60 + i }) } },
    },
    long: {
      behind: (g, d, c, lag) => { for (let i = 0; i < 22; i++) { const x = (i / 21 - 0.5) * 2; stroke(g, [[x * HEAD * 0.7, HEAD * 0.75], [x * HEAD * 1.12 - lag * 0.03, 0], [x * HEAD * 1.1 - lag * 0.1 + 0.02 * (hash(i) - 0.5), -0.2 - 0.09 * hash(i * 3)]], { w: 0.017, color: blend(c, C.INK, 0.25 * hash(i * 7)), curved: true, seed: 90 + i }) } },
      front: (g, d, c, lag) => { for (const n of [-1, 1]) for (let i = 0; i < 6; i++) stroke(g, [[n * 0.012 * i, HEAD * 1.03], [n * (0.07 + 0.016 * i), HEAD * (0.82 - 0.03 * i)], [n * (0.15 + 0.008 * i) - lag * 0.02, 0.02 - 0.02 * i]], { w: 0.016, color: blend(c, C.INK, 0.2 * hash(i * 7)), curved: true, seed: 120 + i * n }) },
    },
    knot: {
      behind: () => {},
      front: (g, d, c, lag) => { strands(g, 12, PI * 0.36, PI * 0.64, 0.16, c, { lag: lag * 1.4, seed: 33, droop: -0.35, w: 0.016 }); stroke(g, [[-0.034, HEAD + 0.036], [0.034, HEAD + 0.03]], { w: 0.02, color: '#d9c9a4', seed: 7 }) },
    },
    bald: { behind: (g, d, c) => { for (const n of [-1, 1]) strands(g, 7, n > 0 ? -0.35 : PI + 0.35, n > 0 ? 0.3 : PI - 0.3, 0.06, c, { seed: 40 + n }) }, front: () => {} },
  }

  const PELT = {
    spots: (g, m, seed) => { for (let i = 0; i < 26; i++) oval(g, (hash(i * 1.7 + seed) - 0.5) * 0.4, -hash(i * 3.1 + seed) * 0.4 + 0.06, 0.013 + 0.012 * hash(i), 0.011 + 0.01 * hash(i * 2), { fill: '#4a2a18', line: null, seed: i }) },
    stripes: (g, m, seed) => { for (let i = 0; i < 9; i++) for (const n of [-1, 1]) stroke(g, [[n * 0.2, 0.03 - i * 0.045], [n * 0.07, 0.012 - i * 0.045], [n * (0.02 + 0.03 * hash(i * n + 5)), 0.016 - i * 0.045]], { w: 0.016, color: '#2d211c', curved: true, seed: i + seed }) },
    shaggy: (g, m, seed) => { for (let i = 0; i < 60; i++) { const [x, y] = [(hash(i * 1.7 + seed) - 0.5) * 0.4, -hash(i * 3.1 + seed) * 0.4 + 0.08]; stroke(g, [[x, y], [x + 0.008, y - 0.035]], { w: 0.008, color: fade(C.INK, 0.6), seed: i }) } },
    plain: (g) => hatch(g, [-0.02, -0.4, 0.3, 0.1], { gap: 0.026, alpha: 0.45 }),
  }

  const person = (g, world, p, t, things, { light, dark = 0 } = {}) => {
    const b = motion.solve(world, p, t)
    const { m } = p
    const { color = '#cf8a3d', wear = {} } = p.part
    const s = sign(b.dir) || 1
    const wide = wear.wide ? 1.55 : 1
    const skin = wear.skin ?? C.PAPER
    const seed = 300 + p.seed * 30
    const ink = C.INK
    const far = '#3a2f2b'
    // the ground is dark where they stand
    if (p.part.shadow !== false) {
      const floor = p.part.floor ?? b.l.y
      motion.glow(g, b.x, floor - 0.012, 0.32 * m * (wear.wide ? 1.3 : 1), '#2a1408', 0.55 * (1 - clamp((b.y - floor) * 1.4)), 0.17)
    }
    const thick = LIMB * (wear.wide ? 1.7 : 1) * m
    const fat = wear.wide || wear.skin
    // a limb is a black line, or, on a wide one, skin with a pen line round it
    const rod = (pts, n, k) => {
      const c = curve(pts, false, 4)
      if (!fat) return stroke(g, pts, { w: thick, color: n ? ink : far, seed: seed + k, rough: 0.7 })
      stroke(g, c, { w: thick * 1.25 + THIN * 2, color: ink, seed: seed + k, rough: 0.5 })
      stroke(g, c, { w: thick * 1.25, color: n ? skin : blend(skin, ink, 0.2), seed: seed + k, rough: 0.5 })
    }
    const hand = (n) => {
      const a = b.arms[n]
      const turn = Math.atan2(a.hand[1] - a.elbow[1], a.hand[0] - a.elbow[0])
      const c = fat ? (n ? skin : blend(skin, ink, 0.2)) : n ? C.PAPER : '#d8cdbd'
      put(g, a.hand[0], a.hand[1], turn, m, () => {
        shape(g, [[-0.022, 0.018], [0.012, 0.026], [0.04, 0.018], [0.05, 0.004], [0.04, -0.016], [0.01, -0.024], [-0.022, -0.017]], { fill: c, w: THIN * 0.9, curved: true, seed: 3, rough: 0.5 })
        for (const k of [0.006, -0.007]) stroke(g, [[0.024, k], [0.044, k]], { w: 0.006, seed: 4 })
        stroke(g, [[0, s * 0.02], [0.018, s * 0.036]], { w: 0.014, seed: 5, color: ink })
      })
    }
    const arm = (n) => { const a = b.arms[n]; const o = (n ? 1 : -1) * 0.03 * (wide - 1) * 2 * m * s; rod(limb([a.shoulder[0] + o, a.shoulder[1] - 0.01 * m], a.elbow, a.hand), n, n); hand(n) }
    const leg = (n) => {
      const l = b.legs[n]
      const o = (n ? 1 : -1) * 0.025 * (wide - 1) * 2 * m * s
      rod(limb([l.hip[0] + o, l.hip[1]], l.knee, l.ankle), n, 4 + n)
      const c = fat ? (n ? skin : blend(skin, ink, 0.2)) : n ? C.PAPER : '#d8cdbd'
      const turn = Math.atan2(l.toe[1] - l.ankle[1], (l.toe[0] - l.ankle[0]) * s)
      put(g, l.ankle[0], l.ankle[1], turn * s, [m * s, m], () => {
        shape(g, [[-0.03, 0.022], [0.012, 0.028], [0.05, 0.004], [0.094, -0.004], [0.1, -0.024], [0.04, -0.03], [-0.032, -0.029]], { fill: c, w: THIN * 0.9, curved: true, seed: 6, rough: 0.5 })
        for (const k of [0.07, 0.083]) stroke(g, [[k, -0.006], [k + 0.003, -0.018]], { w: 0.006, seed: 7 })
      })
    }
    const lag = clamp((b.neck[0] - motion.body(world, p, t - 0.07, true).neck[0]) / 0.07 / m, -1.4, 1.4)
    arm(0)
    leg(0)
    leg(1)
    stroke(g, [b.spine[4], b.neck], { w: fat ? 0.08 * m : LIMB * m, color: fat ? skin : ink, seed: seed + 9 })
    put(g, b.head[0], b.head[1], b.turn, m, () => HAIR[wear.hair ?? 'wild'].behind(g, b.dir, wear.hairs ?? '#2a1d18', lag))
    // the pelt: over one shoulder, torn at the hem
    const top = b.spine[5]
    const lean = Math.atan2(top[0] - b.hipAt[0], top[1] - b.hipAt[1])
    const knees = [(b.legs[0].knee[0] + b.legs[1].knee[0]) / 2 - b.hipAt[0], (b.legs[0].knee[1] + b.legs[1].knee[1]) / 2 - b.hipAt[1]]
    const spread = min(0.09, abs(b.legs[0].knee[0] - b.legs[1].knee[0]) / m / 2.6)
    put(g, top[0], top[1], -lean, m, () => {
      const tall = hypot(top[0] - b.hipAt[0], top[1] - b.hipAt[1]) / m
      const kn = hypot(...knees) || 1
      // the hem goes with the legs
      const hx = (knees[0] / kn) * cos(lean) - (knees[1] / kn) * sin(lean)
      const hy = (knees[0] / kn) * sin(lean) + (knees[1] / kn) * cos(lean)
      const w0 = 0.062 * wide
      const w1 = (0.088 + spread) * wide
      const hem = Array.from({ length: 9 }, (_, i) => {
        const k = i / 8
        return [mix(w1, -w1, k) + hx * 0.1 - lag * 0.02 * (i % 2), -tall + hy * (0.1 + (i % 2 ? 0.038 : 0) * (0.6 + 0.8 * hash(i + p.seed)))]
      })
      const belly = wear.wide ? 0.05 : 0
      shape(g, [[-s * w0 * 0.2, 0.012], [-s * w0, 0.034], [-s * (w0 + 0.012 + belly * 0.4), -0.07], [-s * (w1 + belly * 0.6), -tall], ...(s > 0 ? [...hem].reverse() : hem), [s * (w1 + belly), -tall], [s * (w0 + 0.01 + belly), -0.09], [s * w0 * 0.86, -0.03]], {
        fill: color, seed: seed + 10, w: 0.018,
        inside: () => {
          PELT[wear.pelt ?? 'spots'](g, m, floor(p.seed * 10))
          g.fillStyle = fade('#2a1408', 0.26)
          g.fillRect(s > 0 ? -0.4 : (w0 * 0.15), -0.7, 0.4 - w0 * 0.15, 1)
        },
      })
      if (wear.tusks) for (let i = -2; i <= 2; i++) shape(g, [[i * 0.03 - 0.009, 0.002 - 0.012 * (2 - abs(i))], [i * 0.03 + 0.009, 0.002 - 0.012 * (2 - abs(i))], [i * 0.034, -0.04 - 0.014 * (2 - abs(i))]], { fill: '#fffaf0', w: 0.009, seed: 11 + i })
    })
    put(g, b.head[0], b.head[1], b.turn, [m * (1 - b.sq * 0.6), m * (1 + b.sq)], () => {
      const big = wear.wide ? 1.08 : 1
      // ears
      for (const n of [-1, 1]) if (n * s < 0 || abs(b.dir) < 0.8) oval(g, n * HEAD * 0.98 * big, 0, 0.032, 0.04, { fill: skin, w: THIN, seed: seed + 15 })
      oval(g, 0, 0, HEAD * big, HEAD, {
        fill: skin, w: 0.023, seed: seed + 16,
        inside: () => {
          g.fillStyle = fade('#5a3a2c', 0.2)
          g.beginPath()
          g.rect(-0.3, -0.3, 0.6, 0.6)
          g.moveTo(s * 0.04 + HEAD * 1.04 * big, 0.035)
          g.ellipse(s * 0.04, 0.035, HEAD * 1.04 * big, HEAD * 1.02, 0, 0, 7, true)
          g.fill('evenodd')
        },
      })
      if (wear.beard) {
        const c = wear.hairs ?? '#2a1d18'
        shape(g, [[-HEAD * big, 0.0], [-0.15, -0.1], [-0.12, -0.23], [-0.05, -0.2], [0, -0.27], [0.06, -0.2], [0.12, -0.225], [0.15, -0.1], [HEAD * big, 0], [0.12, -0.045], [0.05, -0.068], [-0.05, -0.068], [-0.12, -0.045]], { fill: c, w: 0.016, seed: seed + 17, inside: () => { for (let i = 0; i < 26; i++) { const x = (hash(i) - 0.5) * 0.32; const y = -0.05 - 0.17 * hash(i * 3); stroke(g, [[x, y], [x * 0.95, y - 0.04]], { w: 0.007, color: blend(c, i % 2 ? '#ffffff' : C.INK, 0.3), seed: i }) } } })
      }
      face(g, b, p, t, wear)
      HAIR[wear.hair ?? 'wild'].front(g, b.dir, wear.hairs ?? '#2a1d18', lag)
      if (wear.twig) {
        stroke(g, [[-s * 0.06, 0.13], [-s * 0.13, 0.22], [-s * 0.16, 0.31]], { w: 0.014, color: '#6b4a2c', curved: true, seed: 70 })
        for (const [x, y, a] of [[-0.165, 0.32, 0.5], [-0.115, 0.27, -0.7]]) put(g, s * x, y, s * a, 1, () => shape(g, [[0, -0.02], [0.02, 0.012], [0, 0.05], [-0.02, 0.012]], { fill: '#7f9a4a', w: 0.009, curved: true, seed: 71 }))
      }
      if (wear.bone) {
        const y = HEAD + 0.035
        stroke(g, [[-0.075, y], [0.075, y + 0.006]], { w: 0.052, seed: 72 })
        for (const n of [-1, 1]) for (const k of [-1, 1]) oval(g, n * 0.09, y + k * 0.02, 0.026, 0.024, { fill: '#fffaf0', w: 0.012, seed: 73 + n + k })
        stroke(g, [[-0.08, y], [0.08, y + 0.006]], { w: 0.03, color: '#fffaf0', seed: 72 })
      }
    })
    things()
    arm(1)
    return b
  }

  /** Dust, chips and sparks where stone was hit `s` seconds ago. */
  const chips = (g, x, y, s, { hard = 1, color = C.STONE, sparks = true, seed = 1, way = -1 } = {}) => {
    if (s <= 0 || s > 0.9) return
    for (let i = 0; i < 7; i++) {
      const a = PI * (0.5 - way * (0.05 + 0.42 * hash(i * 2.1 + seed)))
      const v = (0.7 + 1.5 * hash(i * 3.3 + seed)) * hard
      const [px, py] = [x + cos(a) * v * s, y + sin(a) * v * s - 2.6 * s * s]
      const r = (0.012 + 0.018 * hash(i * 5 + seed)) * hard
      if (py > -0.05) put(g, px, py, s * 9 * (hash(i) - 0.5), 1, () => shape(g, [[-r, -r * 0.6], [r, -r * 0.8], [r * 0.7, r], [-r * 0.6, r * 0.7]], { fill: color, w: 0.008, seed: i }))
    }
    if (sparks && s < 0.13) for (let i = 0; i < 6; i++) {
      const a = PI * (0.5 - way * (-0.1 + 0.6 * (i / 5)))
      stroke(g, [[x + cos(a) * 0.04, y + sin(a) * 0.04], [x + cos(a) * (0.1 + 0.5 * s + 0.05 * (i % 2)), y + sin(a) * (0.1 + 0.5 * s + 0.05 * (i % 2))]], { w: 0.013, color: '#ffd36a', seed: i })
    }
  }
  const puff = (g, x, y, s, hard = 1, color = '#e0c79a') => {
    if (s <= 0 || s > 0.7) return
    const k = out(s / 0.7)
    for (const n of [-1, 1]) for (const i of [0, 1, 2]) {
      const r = (0.07 - 0.012 * i) * hard * (1 - (s / 0.7) ** 2)
      const [px, py] = [x + n * (0.08 + (0.12 + 0.11 * i) * k) * hard, y + 0.03 + (0.01 + 0.06 * i * k) * hard]
      if (r > 0.008) {
        oval(g, px, py, r, r * 0.86, { fill: color, w: 0.01, seed: 90 + i + n })
        stroke(g, [[px - r * 0.3, py], [px, py + r * 0.4], [px + r * 0.35, py], [px, py - r * 0.2]], { w: 0.006, curved: true, seed: 95 + i })
      }
    }
  }
  /** Black jags out of something that knocks or makes a noise. */
  const jags = (g, x, y, s, { way = 0, r = 0.3, long = 0.35 } = {}) => {
    if (s <= 0 || s > long) return
    for (let i = -1; i <= 1; i++) {
      const a = way + i * 0.42
      put(g, x + cos(a) * r, y + sin(a) * r, a, motion.spring(s, 500, 24), () => shape(g, [[0, -0.018], [0.09, -0.004], [0.08, 0.016], [0.19, 0.03], [0.07, 0.034], [0.085, 0.012], [0, 0.012]], { fill: C.INK, line: null, seed: i + 5 }))
    }
  }

  Object.assign(motion, {
    /** All people and things of the Scene. only: ids to draw now, for what belongs on another layer. */
    people(g, t, parts, only) {
      const world = motion.world(parts)
      const want = (id) => parts[id].on && (!only || only.includes(id))
      const drawThing = (thing, { at, turn }) => put(g, at[0], at[1], turn, 1, () => motion.thing(g, thing.part, thing.w, thing.h, t))
      const spots = new Map([...world.things.values()].filter((v) => parts[v.id].on).map((v) => [v.id, motion.locate(world, v.id, t)]))
      for (const [id, v] of spots) if (!v.who && !world.things.get(id).part.front && want(id)) drawThing(world.things.get(id), v)
      for (const p of world.people.values()) if (want(p.id)) person(g, world, p, t, () => { for (const [id, v] of spots) if (v.who === p && want(id)) drawThing(world.things.get(id), v) })
      for (const [id, v] of spots) if (!v.who && world.things.get(id).part.front && want(id)) drawThing(world.things.get(id), v)
    },
    chips, puff, jags, ribbon, HAIRS: Object.keys(HAIR), PELTS: Object.keys(PELT),
  })
})()
