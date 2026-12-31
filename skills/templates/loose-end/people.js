// How a figure is drawn in this Style: white rubbery lines, black inside, two tall white eyes. The moves are in rig.js.
//
// wear.top: stripes, dots, solid, tall (long upright lines), none. wear.hat: nightcap, cap, brim, bobble. wear.hair: curls, bun, spikes,
// long. All of it is white: people are told apart by outline and pattern, never by colour.
;(() => {
  const { clamp, mix, smooth, noise, spring, hash, stroke, shape, oval, put, BODY, body, solve, legsAt, dirAt, locate, BLACK, WHITE, GREY, YELLOW } = motion
  const { sin, cos, PI, abs, sign, hypot, max, min } = Math
  const { HEAD } = BODY
  const LIMB = 0.027

  /** The hanging end of a cap or a scarf: each bit points where it came from, a little later than the one before. */
  const trail = (world, p, t, start, bits, long, { stiff = 0.35, floor = 0.02, axis } = {}) => {
    const pts = [start]
    const head = (s) => body(world, p, s, true).head
    let was = head(t)
    const d = dirAt(p, t)
    for (let i = 1; i <= bits; i++) {
      const then = head(t - i * 0.05)
      const [vx, vy] = [((was[0] - then[0]) / 0.05 / p.m) * 0.55, ((was[1] - then[1]) / 0.05 / p.m) * 0.55]
      was = then
      const a = clamp(-vx, -1.7, 1.7) - d * stiff * (1 - (i / bits) * 0.8) + noise(t * 2.4 - i * 0.5, p.seed) * (0.14 + 0.35 * min(1, hypot(vx, vy)))
      const lift = clamp(-vy * 0.8 - abs(vx) * 0.32 + (i === 1 ? 0.5 : 0), -1, 0.95)
      const q = pts[i - 1]
      const len = hypot(a, 1 - max(0, lift) * 1.6)
      // it leaves the head the way the head points, and hangs down from there
      const k = axis ? 0.85 * (1 - i / bits) ** 1.2 : 0
      const [dx, dy] = [mix(a / len, axis?.[0] ?? 0, k), mix(-(1 - max(0, lift) * 1.6) / len, axis?.[1] ?? 0, k)]
      const n = hypot(dx, dy) || 1
      pts.push([q[0] + (dx / n) * (long / bits), max(floor, q[1] + (dy / n) * (long / bits))])
    }
    return pts
  }
  const ribbon = (pts, w0, w1) => {
    const [a, b] = [[], []]
    pts.forEach((p, i) => {
      const [q, r] = [pts[max(0, i - 1)], pts[min(pts.length - 1, i + 1)]]
      const [dx, dy] = [r[0] - q[0], r[1] - q[1]]
      const n = hypot(dx, dy) || 1
      const w = mix(w0, w1, i / (pts.length - 1)) / 2
      a.push([p[0] - (dy / n) * w, p[1] + (dx / n) * w])
      b.unshift([p[0] + (dy / n) * w, p[1] - (dx / n) * w])
    })
    return [...a, ...b]
  }
  /** Rubber: the joint is a bow, not a corner. */
  const limb = (a, j, b) => {
    const q = (p, r, k) => [mix(p[0], r[0], k), mix(p[1], r[1], k)]
    const soft = q(j, q(a, b, 0.5), 0.2)
    return [a, q(a, j, 0.62), soft, q(b, j, 0.62), b]
  }
  const cloth = (b, w0, w1, down) => {
    const m = b.m
    const pts = b.spine.slice().reverse()
    const [k0, k1] = [b.legs[0].knee, b.legs[1].knee]
    const mid = [(k0[0] + k1[0]) / 2, (k0[1] + k1[1]) / 2]
    const n = hypot(mid[0] - b.hipAt[0], mid[1] - b.hipAt[1]) || 1
    if (down) pts.push([b.hipAt[0] + ((mid[0] - b.hipAt[0]) / n) * down * m, b.hipAt[1] + ((mid[1] - b.hipAt[1]) / n) * down * m])
    return ribbon(pts, w0 * m, (w1 + (down ? min(0.1, abs(k0[0] - k1[0]) / m / 3) : 0)) * m)
  }
  /** A point of a piece of cloth: v 0 at the neck to 1 at the hem, u 0 to 1 from side to side. */
  const inCloth = (pts, u, v) => {
    const n = pts.length / 2
    const f = clamp(v) * (n - 1)
    const i = min(n - 2, Math.floor(f))
    const side = (at) => [0, 1].map((c) => mix(pts[at(i)][c], pts[at(i + 1)][c], f - i))
    const [l, r] = [side((k) => k), side((k) => 2 * n - 1 - k)]
    return [mix(l[0], r[0], u), mix(l[1], r[1], u)]
  }

  const face = (g, b, p, t, ink) => {
    const f = b.face
    const [lx, ly] = b.eyes
    const d = b.dir
    const seed = p.seed * 7
    const beat = t / 2.6 + seed
    const at = (beat - Math.floor(beat)) * 2.6 - 0.4 - hash(Math.floor(beat)) * 1.5
    const shut = at > 0 && at < 0.1
    const [cx, cy] = [clamp(lx, -1.2, 1.2) * 0.066 * d, -0.004 + clamp(ly, -1, 1) * 0.046]
    const gap = 0.05 * (1 - 0.2 * min(1, abs(lx)))
    for (const n of [-1, 1]) {
      const x = cx + n * gap
      const e = shut ? 0.05 : f.e
      if (e < 0.2) stroke(g, [[x - 0.026, cy + (f.c > 0.6 ? -0.006 : 0.004)], [x, cy + (f.c > 0.6 ? 0.016 : -0.012)], [x + 0.026, cy + (f.c > 0.6 ? -0.006 : 0.004)]], { w: 0.017, color: ink, curved: true, seed: seed + n, rough: 0.4, loose: 0 })
      else {
        // the eye is all white; the lid that cuts it says how it feels
        const [rx, ry] = [0.027 * (e > 1.2 ? 1.18 : 1), 0.052 * min(1.35, 0.35 + 0.65 * e)]
        g.fillStyle = ink
        g.beginPath()
        g.ellipse(x, cy, rx, ry, 0, 0, 7)
        g.fill()
        if (f.b > 0.05 && abs(f.bt) > 0.2) {
          g.fillStyle = BLACK
          g.beginPath()
          const y = cy + ry * (f.bt < 0 ? 0.62 : 0.86)
          const tilt = n * f.bt * 0.03 * f.b
          g.moveTo(x - 0.05, y + tilt)
          g.lineTo(x + 0.05, y - tilt)
          g.lineTo(x + 0.05, y + 0.08)
          g.lineTo(x - 0.05, y + 0.08)
          g.fill()
        }
      }
      if (f.b > 0.05) {
        g.globalAlpha = clamp(f.b * 1.4)
        const y = cy + 0.078 + 0.016 * max(0, f.e - 1)
        stroke(g, [[x - 0.028, y + n * f.bt * 0.022], [x + 0.028, y - n * f.bt * 0.022]], { w: 0.016, color: ink, seed: seed + n + 4, rough: 0.4, loose: 0 })
        g.globalAlpha = 1
      }
    }
    const open = max(f.o, b.talk > 0.35 ? b.talk : 0)
    const [mx, my] = [cx * 1.05, -0.092 + clamp(ly, -1, 1) * 0.02]
    if (open > 0.3) shape(g, motion.round(mx, my, f.w * (0.5 + 0.3 * clamp(f.c)), 0.034 * open), { line: ink, w: 0.015, curved: true, seed: seed + 9, loose: 0 })
    else stroke(g, [[mx - f.w / 1.5, my + f.c * 0.016], [mx, my - f.c * 0.018], [mx + f.w / 1.5, my + f.c * 0.016]], { w: 0.017, color: ink, curved: true, seed: seed + 9, rough: 0.4, loose: 0 })
  }
  // each draws in the frame of the head: middle 0, 0, HEAD to its edge; d: which way it faces, 1 to -1
  const HAIR = {
    curls: (g, d, c) => {
      for (let i = 0; i < 9; i++) {
        const a = PI * (-0.06 + (1.16 * i) / 8)
        oval(g, cos(a) * (HEAD + 0.02) - d * 0.02, sin(a) * (HEAD + 0.025), 0.052, 0.05, { line: c, w: 0.017, seed: 20 + i })
      }
    },
    bun: (g, d, c) => {
      oval(g, -d * 0.09, HEAD + 0.05, 0.066, 0.06, { line: c, w: 0.019, seed: 31 })
      stroke(g, motion.round(-d * 0.09, HEAD + 0.05, 0.03), { color: c, w: 0.012, curved: true, seed: 32 })
      for (const n of [-0.06, 0, 0.06]) stroke(g, [[n + d * 0.05, 0.12], [n - d * 0.02, HEAD - 0.01]], { color: c, w: 0.013, seed: 33 + n * 50 })
    },
    spikes: (g, d, c) => stroke(g, Array.from({ length: 13 }, (_, i) => {
      const a = PI * (0.08 + (0.84 * i) / 12)
      const r = HEAD + (i % 2 ? 0.075 : -0.004)
      return [cos(a) * r - d * 0.01 * (i % 2), sin(a) * r]
    }), { color: c, w: 0.019, seed: 40 }),
    long: (g, d, c) => {
      for (let i = 0; i < 5; i++) stroke(g, [[d * 0.03, HEAD - 0.005], [-d * (0.1 + 0.012 * i), 0.13], [-d * (0.17 + 0.012 * i), -0.02 * i], [-d * (0.16 + 0.02 * i), -0.2]], { color: c, w: 0.015, curved: true, seed: 50 + i })
    },
  }
  const HAT = {
    cap: (g, d, c) => {
      shape(g, [[-0.172, 0.062], [-0.15, 0.15], [-0.06, 0.212], [0.05, 0.212], [0.145, 0.15], [0.172, 0.062]], { fill: c, line: c, curved: true, seed: 61 })
      shape(g, [[d * 0.05, 0.085], [d * 0.2, 0.085], [d * 0.29, 0.06], [d * 0.18, 0.045], [d * 0.04, 0.045]], { fill: c, line: c, curved: true, seed: 62 })
    },
    brim: (g, d, c) => {
      shape(g, [[-0.115, 0.1], [-0.1, 0.27], [0, 0.24], [0.1, 0.27], [0.115, 0.1]], { line: c, seed: 63 })
      stroke(g, [[-0.112, 0.13], [0.112, 0.13]], { color: c, w: 0.035, seed: 64 })
      stroke(g, [[-0.27, 0.112], [-0.12, 0.09], [0.12, 0.09], [0.27, 0.112]], { color: c, w: 0.03, curved: true, seed: 65 })
    },
    bobble: (g, d, c) => {
      shape(g, [[-0.172, 0.07], [-0.14, 0.17], [0, 0.23], [0.14, 0.17], [0.172, 0.07]], { line: c, curved: true, seed: 66 })
      for (const n of [-0.09, -0.03, 0.03, 0.09]) stroke(g, [[n * 1.2, 0.09], [n, 0.2 - abs(n) * 0.4]], { color: c, w: 0.013, seed: 67 + n * 90 })
      oval(g, 0, 0.255, 0.042, 0.04, { fill: c, line: c, seed: 69 })
    },
  }

  const person = (g, world, p, t, things) => {
    const b = solve(world, p, t)
    const { m } = p
    const { wear = {} } = p.part
    const back = p.part.back // somebody far away: one grey, no face
    const ink = back ? motion.tone() : p.part.color ?? WHITE
    const far = back ? ink : GREY
    const w = LIMB * m
    const thin = 0.021 * m
    const seed = p.seed * 30
    const s = sign(b.dir) || 1
    const arm = (n) => {
      const a = b.arms[n]
      const c = n ? ink : far
      stroke(g, limb(a.shoulder, a.elbow, a.hand), { w, color: c, curved: true, seed: seed + n, loose: 0.35 })
      const [dx, dy] = [a.hand[0] - a.elbow[0], a.hand[1] - a.elbow[1]]
      const l = hypot(dx, dy) || 1
      const at = [a.hand[0] + (dx / l) * 0.012 * m, a.hand[1] + (dy / l) * 0.012 * m]
      g.fillStyle = c
      g.beginPath()
      g.arc(at[0], at[1], 0.025 * m, 0, 7)
      g.fill()
      stroke(g, [at, [at[0] + (dx / l) * 0.022 * m - (dy / l) * 0.034 * m * s, at[1] + (dy / l) * 0.022 * m + (dx / l) * 0.034 * m * s]], { w: 0.017 * m, color: c, seed: seed + 30 + n, loose: 0 })
    }
    const leg = (n) => {
      const l = b.legs[n]
      const c = n ? ink : far
      stroke(g, limb(l.hip, l.knee, l.ankle), { w, color: c, curved: true, seed: seed + 4 + n, loose: 0.35 })
      const a = Math.atan2(l.toe[1] - l.ankle[1], l.toe[0] - l.ankle[0])
      put(g, l.ankle[0], l.ankle[1], a, [m, m * (cos(a) < 0 ? -1 : 1)], () => shape(g, [[-0.034, -0.026], [-0.026, 0.022], [0.03, 0.03], [0.096, 0.004], [0.1, -0.024], [0.03, -0.028]], { line: c, w: 0.019, curved: true, seed: 71, loose: 0 }))
    }
    arm(0)
    leg(0)
    leg(1)
    if (wear.top) {
      const long = wear.top === 'solid' || wear.top === 'dots'
      const pts = cloth(b, 0.12, long ? 0.24 : 0.15, long ? 0.13 : 0.03)
      shape(g, pts, { fill: wear.top === 'solid' ? ink : BLACK, line: ink, w: thin, seed: seed + 10 })
      if (wear.top === 'stripes') for (const v of [0.24, 0.44, 0.64, 0.84]) stroke(g, [inCloth(pts, 0.04, v), inCloth(pts, 0.5, v + 0.05), inCloth(pts, 0.96, v)], { w: 0.026 * m, color: ink, curved: true, seed: seed + 11 + v * 10, loose: 0 })
      if (wear.top === 'tall') for (const u of [0.25, 0.5, 0.75]) stroke(g, [inCloth(pts, u, 0.08), inCloth(pts, u, 0.95)], { w: 0.013 * m, color: ink, seed: seed + 16 + u * 10, loose: 0 })
      if (wear.top === 'dots') {
        g.fillStyle = ink
        for (let i = 0; i < 9; i++) {
          const [x, y] = inCloth(pts, [0.28, 0.72, 0.5][i % 3], 0.18 + 0.09 * i)
          g.beginPath()
          g.arc(x, y, 0.013 * m, 0, 7)
          g.fill()
        }
      }
    } else stroke(g, b.spine, { w: w * 1.05, color: ink, seed: seed + 9, loose: 0.35 })
    put(g, b.head[0], b.head[1], b.turn, m, () => { if (wear.hair === 'long') HAIR.long(g, b.dir, ink) })
    put(g, b.head[0], b.head[1], b.turn, [m * (1 - b.sq * 0.6), m * (1 + b.sq)], () => {
      oval(g, 0, 0, HEAD, HEAD, { line: ink, w: 0.024, seed: seed + 16, loose: 0.8 })
      if (!back) face(g, b, p, t, ink)
    })
    put(g, b.head[0], b.head[1], b.turn, m, () => {
      if (wear.hair && wear.hair !== 'long') HAIR[wear.hair](g, b.dir, ink)
      if (wear.hat && HAT[wear.hat]) HAT[wear.hat](g, b.dir, ink)
    })
    if (wear.hat === 'nightcap') {
      const inHead = (x, y) => [b.head[0] + (x * cos(b.turn) - y * sin(b.turn)) * m, b.head[1] + (x * sin(b.turn) + y * cos(b.turn)) * m]
      const tip = trail(world, p, t, inHead(-s * 0.03, HEAD + 0.02), 7, 0.4 * m, { stiff: 0.55, floor: b.l.lying ? b.l.bed + 0.05 : 0.03, axis: [-sin(b.turn) - s * 0.35 * cos(b.turn), cos(b.turn) - s * 0.35 * sin(b.turn)] })
      const pts = [inHead(0, 0.075), ...tip]
      const cone = motion.curve(pts, false, 3)
      const edge = ribbon(cone, 0.31 * m, 0.045 * m)
      shape(g, edge, { line: ink, w: thin, seed: seed + 60, loose: 0.4 })
      for (const v of [0.34, 0.47, 0.6, 0.73, 0.86]) stroke(g, [inCloth(edge, 0.05, v), inCloth(edge, 0.95, v)], { w: 0.024 * m, color: ink, seed: seed + 61 + v * 10, loose: 0 })
      const end = pts.at(-1)
      oval(g, end[0], end[1], 0.044 * m, 0.044 * m, { fill: ink, line: ink, w: thin, seed: seed + 70 })
      put(g, b.head[0], b.head[1], b.turn, m, () => shape(g, [[-0.176, 0.058], [0, 0.072], [0.176, 0.058], [0.172, 0.108], [0, 0.124], [-0.172, 0.108]], { line: ink, w: 0.021, curved: true, seed: 72 }))
    }
    things()
    arm(1)
    return b
  }

  /** A mark beside the head: '!', '?', 'lines' (a jolt), 'zzz', 'sweat'. */
  const mark = (g, t, parts, id, what, from, to, color = WHITE) => {
    if (t < from || t > to) return
    const world = motion.world(parts)
    const p = world.people.get(id)
    const b = body(world, p, t)
    const s = sign(b.dir) || 1
    const k = spring(t - from, 420, 20) * smooth((to - t) / 0.12)
    put(g, b.head[0], b.head[1], 0, p.m * max(0.001, k), () => {
      const w = 0.03
      if (what === '!') for (const n of [0, 1]) {
        stroke(g, [[s * (0.27 + 0.08 * n), 0.2 - 0.03 * n], [s * (0.31 + 0.11 * n), 0.35 - 0.05 * n]], { w, color, seed: 71 + n })
        stroke(g, [[s * (0.25 + 0.07 * n), 0.135 - 0.02 * n], [s * (0.251 + 0.07 * n), 0.137 - 0.02 * n]], { w: w * 1.2, color, seed: 73 + n })
      }
      else if (what === '?') {
        stroke(g, [[s * 0.27 - 0.045, 0.28], [s * 0.27, 0.33], [s * 0.27 + 0.05, 0.28], [s * 0.27 + 0.01, 0.22], [s * 0.27 + 0.004, 0.17]], { w, color, curved: true, seed: 73 })
        stroke(g, [[s * 0.27 + 0.002, 0.11], [s * 0.27 + 0.003, 0.111]], { w: w * 1.2, color, seed: 74 })
      } else if (what === 'sweat') for (const n of [0, 0.5]) {
        const fall = ((t - from) * 1.4 + n) % 1
        stroke(g, [[-s * (0.2 + 0.16 * fall), 0.12 + 0.1 * fall - 0.2 * fall * fall], [-s * (0.23 + 0.17 * fall), 0.135 + 0.1 * fall - 0.24 * fall * fall]], { w: 0.022, color, seed: 75 + n })
      }
      else if (what === 'lines') [0.4, 0.95, 1.57, 2.2, 2.75].forEach((a, i) => stroke(g, [[cos(a) * 0.29, sin(a) * 0.29], [cos(a) * (0.39 + 0.03 * (i % 2)), sin(a) * (0.39 + 0.03 * (i % 2))]], { w: w * 0.8, color, seed: 76 + i }))
      else if (what === 'zzz') [0, 1, 2].forEach((i) => {
        const q = ((t - from) * 0.4 + i / 3) % 1
        g.globalAlpha = smooth(q * 5) * smooth((1 - q) * 4)
        put(g, s * (0.14 + 0.24 * q + 0.03 * sin(q * 9)), 0.2 + 0.42 * q, 0.2, 0.7 + q * 1.1, () => stroke(g, [[-0.035, 0.035], [0.035, 0.035], [-0.035, -0.035], [0.035, -0.035]], { w: w * 0.7, color, seed: 82 + i }))
        g.globalAlpha = 1
      })
    })
  }
  /** Short strokes that fly from where something came down s seconds ago. */
  const puff = (g, x, y, s, hard = 1, color = WHITE) => {
    if (s <= 0 || s > 0.4) return
    const [a, b] = [motion.out(s / 0.4), motion.out((s - 0.08) / 0.32)]
    for (const n of [-1, 1]) for (const i of [0, 1, 2]) {
      const [cx, cy] = [n * cos(0.25 + i * 0.42), sin(0.25 + i * 0.42)]
      const r = (0.13 + 0.16 * hash(i + n + 4)) * hard
      if (a - b > 0.02) stroke(g, [[x + cx * (0.06 + r * b), y + cy * (0.06 + r * b)], [x + cx * (0.06 + r * a), y + cy * (0.06 + r * a)]], { w: 0.018, color, seed: 90 + i + n, loose: 0 })
    }
  }

  Object.assign(motion, {
    /** All people and things of the Scene. only: ids to draw now, for a thing or person that belongs on another layer. */
    people(g, t, parts, only) {
      const world = motion.world(parts)
      const want = (id) => parts[id].on && (!only || only.includes(id))
      const drawThing = (thing, { at, turn }) => put(g, at[0], at[1], turn, 1, () => motion.thing(g, thing.part, thing.w, thing.h, t))
      const spots = new Map([...world.things.values()].filter((v) => parts[v.id].on).map((v) => [v.id, locate(world, v.id, t)]))
      for (const [id, v] of spots) if (!v.who && !world.things.get(id).part.front && want(id)) drawThing(world.things.get(id), v)
      for (const p of world.people.values()) if (want(p.id)) person(g, world, p, t, () => { for (const [id, v] of spots) if (v.who === p) drawThing(world.things.get(id), v) })
      for (const [id, v] of spots) if (!v.who && world.things.get(id).part.front && want(id)) drawThing(world.things.get(id), v)
    },
    mark, puff, trail, ribbon, HATS: ['nightcap', ...Object.keys(HAT)], HAIRS: Object.keys(HAIR), TOPS: ['stripes', 'dots', 'solid', 'tall'],
  })
})()
