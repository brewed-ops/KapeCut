// How the cast is dressed: clean ink, a white head, black limbs, one bright shirt, a knitted hat. rig.js moves them.
//
//   wear: { top: 'tee' | 'hoodie' | 'jacket' | 'none', hat: 'beanie' | 'cap' | 'helmet', cap: a colour, hair: 'pony' | 'bob' | 'short' | 'curly', hairs: a colour, pack: a colour, boots: 0 to 1 how muddy, glasses }
;(() => {
  const { C, clamp, mix, smooth, out, noise, hash, blend, fade, stroke, shape, oval, put, curve, SHAPE } = motion
  const { sin, cos, PI, sign, hypot, max, min } = Math
  const { HEAD, FOOT } = SHAPE
  const THIN = 0.0135
  const LIMB = 0.034

  /** A strip along pts, its width from w(0) to w(1). */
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
  /** Hair or a strap: each bit is where the start was a little earlier, and hangs. wind: blown to this side, in U a second. */
  const trail = (world, p, t, from, bits, long, wind) => {
    const pts = [from]
    const head = (s) => motion.body(world, p, s, true).head
    let was = head(t)
    for (let i = 1; i <= bits; i++) {
      const then = head(t - i * 0.05)
      const [vx, vy] = [(was[0] - then[0]) / 0.05 / p.m, (was[1] - then[1]) / 0.05 / p.m]
      was = then
      const push = wind * (0.75 + 0.35 * noise(t * 5 - i * 0.6, 3))
      const dx = clamp(-vx * 0.55 + push, -2.4, 2.4) - motion.dirAt(p, t) * 0.4 * (1 - i / bits) + noise(t * (2 + Math.abs(wind) * 4) - i * 0.7, p.seed) * (0.08 + 0.25 * Math.abs(wind))
      const dy = -1 + clamp(-vy * 0.5, -0.2, 1.7) + Math.abs(wind) * 0.45
      const n = hypot(dx, dy) || 1
      const q = pts[i - 1]
      pts.push([q[0] + ((dx / n) * long) / bits, q[1] + ((dy / n) * long) / bits])
    }
    return pts
  }

  const face = (g, b, p, t) => {
    const f = b.face
    const [lx, ly] = b.eyes
    const d = b.dir
    const beat = t / 2.9 + p.seed * 7
    const at = (beat - Math.floor(beat)) * 2.9 - 0.4 - hash(Math.floor(beat)) * 1.6
    const shut = at > 0 && at < 0.1
    const [cx, cy] = [clamp(lx, -1.2, 1.2) * 0.058 * d, -0.012 + clamp(ly, -1, 1) * 0.034]
    const gap = 0.034 * (1 - 0.16 * min(1, Math.abs(lx)))
    for (const n of [-1, 1]) {
      const x = cx + n * gap
      const e = shut ? 0.05 : f.e
      if (e < 0.2) stroke(g, [[x - 0.017, cy], [x, cy + (f.c > 0.6 ? 0.012 : -0.007)], [x + 0.017, cy]], { w: THIN, curved: true })
      else oval(g, x, cy, 0.0125 + 0.002 * max(0, e - 1), 0.0125 + 0.0135 * min(1.5, e), { fill: C.INK, line: null })
      if (f.b > 0.05) {
        g.globalAlpha = clamp(f.b * 1.4)
        const y = cy + 0.043 + 0.012 * max(0, f.e - 1)
        stroke(g, [[x - 0.021, y + n * f.bt * 0.016], [x + 0.021, y - n * f.bt * 0.016]], { w: THIN })
        g.globalAlpha = 1
      }
    }
    const open = max(f.o, b.talk > 0.35 ? b.talk : 0)
    const [mx, my] = [cx * 1.1, -0.07 + clamp(ly, -1, 1) * 0.016]
    if (open > 0.3) shape(g, Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * 2 * PI
      return [mx + cos(a) * f.w * (0.55 + 0.25 * clamp(f.c)), my + sin(a) * 0.026 * open * (f.c > 0.5 && sin(a) > 0 ? 0.25 : 1)]
    }), { fill: '#8d1f33', w: THIN, curved: true })
    else stroke(g, [[mx - f.w * 0.55, my + f.c * 0.013], [mx, my - f.c * 0.014], [mx + f.w * 0.55, my + f.c * 0.013]], { w: THIN, curved: true })
  }

  const HAT = {
    beanie: (g, d, c, lag) => {
      const dark = blend(c, C.INK, 0.22)
      put(g, -lag * 0.03 - d * 0.012, 0.176 + 0.004, 0, 1, () => {
        const pom = Array.from({ length: 18 }, (_, i) => [cos((i / 18) * 2 * PI) * (i % 2 ? 0.043 : 0.036), 0.012 + sin((i / 18) * 2 * PI) * (i % 2 ? 0.043 : 0.036)])
        shape(g, pom, { fill: '#fff4e2', w: THIN, curved: true })
      })
      shape(g, [[-0.142, 0.05], [-0.136, 0.106], [-0.092, 0.156], [-0.02 - lag * 0.02, 0.18], [0.062 - lag * 0.02, 0.172], [0.118, 0.132], [0.142, 0.05]], {
        fill: c, w: THIN * 1.15, curved: true,
        inside: () => {
          shape(g, [[-d * 0.02, 0.2], [-d * 0.16, 0.2], [-d * 0.16, 0.03], [-d * 0.07, 0.03], [-d * 0.075, 0.12]], { fill: dark, line: null, curved: true })
          for (const k of [-0.075, -0.025, 0.028, 0.08]) stroke(g, [[k * 1.15 + d * 0.012, 0.06], [k * 1.05 + d * 0.01, 0.12], [k * 0.45, 0.18]], { w: 0.007, color: blend(c, C.INK, 0.42), curved: true })
        },
      })
      const band = [[-0.151, 0.028], [-0.075, 0.018], [0, 0.0155], [0.075, 0.018], [0.151, 0.028], [0.151, 0.072], [0.075, 0.064], [0, 0.062], [-0.075, 0.064], [-0.151, 0.072]]
      shape(g, band, {
        fill: blend(c, '#ffffff', 0.12), w: THIN * 1.15,
        inside: () => {
          g.fillStyle = dark
          g.fillRect(d > 0 ? -0.16 : 0.07, 0, 0.09, 0.09)
          for (let i = -5; i <= 5; i++) stroke(g, [[i * 0.027 + d * 0.008, 0.012], [i * 0.0275 + d * 0.008, 0.078]], { w: 0.0065, color: blend(c, C.INK, 0.5) })
        },
      })
    },
    cap: (g, d, c) => {
      shape(g, [[-0.142, 0.036], [-0.13, 0.112], [-0.066, 0.16], [0.03, 0.162], [0.114, 0.12], [0.142, 0.036]], { fill: c, w: THIN * 1.15, curved: true })
      shape(g, [[d * 0.03, 0.058], [d * 0.145, 0.066], [d * 0.232, 0.044], [d * 0.226, 0.026], [d * 0.13, 0.032], [d * 0.02, 0.026]], { fill: blend(c, C.INK, 0.2), w: THIN * 1.15, curved: true })
    },
    helmet: (g, d, c) => {
      shape(g, [[-0.15, 0.03], [-0.142, 0.112], [-0.08, 0.17], [0.02, 0.176], [0.11, 0.142], [0.15, 0.03]], { fill: c, w: THIN * 1.15, curved: true, inside: () => { for (const k of [-0.05, 0.03]) stroke(g, [[k, 0.06], [k * 0.9, 0.18]], { w: 0.016, color: blend(c, C.INK, 0.35) }) } })
      oval(g, d * 0.105, 0.07, 0.026, 0.03, { fill: '#fff6c9', w: THIN })
    },
  }
  const HAIR = {
    // behind: drawn before the head. pony is a trail, see person
    bob: { behind: (g, d, c) => shape(g, [[-0.148, 0.08], [-0.17, -0.06], [-0.15 - d * 0.02, -0.14], [0, -0.12], [0.15 - d * 0.02, -0.14], [0.17, -0.06], [0.148, 0.08], [0, 0.15]], { fill: c, w: THIN, curved: true }) },
    short: { front: (g, d, c) => shape(g, [...Array.from({ length: 9 }, (_, i) => [cos(PI * (i / 8)) * (HEAD + 0.008), sin(PI * (i / 8)) * (HEAD + 0.014) + 0.002]), [-0.12, 0.01 - 0.02 * d], [-0.06, 0.074], [d * 0.04, 0.086], [0.12, 0.03]], { fill: c, w: THIN, curved: true }) },
    curly: { front: (g, d, c) => shape(g, [...Array.from({ length: 17 }, (_, i) => [cos(PI * (-0.08 + (1.16 * i) / 16)) * (HEAD + (i % 2 ? 0.055 : 0.02)), sin(PI * (-0.08 + (1.16 * i) / 16)) * (HEAD + (i % 2 ? 0.055 : 0.02))]), [-0.1, 0.05], [0, 0.085], [0.1, 0.05]], { fill: c, w: THIN, curved: true }) },
  }

  const person = (g, world, p, t, things, { dark = 0, wind = 0, rim } = {}) => {
    const b = motion.solve(world, p, t)
    const { m } = p
    const { color = C.SHIRT, wear = {}, back } = p.part
    const s = sign(b.dir) || 1
    const lit = (c, k = dark) => (k ? blend(c, '#1a2030', k) : c)
    const ink = C.INK
    const far = back ? ink : lit('#33363f', dark * 0.5)
    const main = lit(color, dark * 0.55)
    const shade = blend(main, '#4a1430', 0.28)
    const line = dark > 0.3 ? '#0b0d13' : ink
    // shade on the ground, soft, only where feet stand
    if (p.part.shadow !== false && !b.l.rung) {
      const floor = p.part.floor ?? (b.l.feet.some((f) => f.down) ? b.l.y : p.start.y)
      const air = max(0, b.y - floor)
      motion.glow(g, (b.x + b.head[0]) / 2, floor - 0.006, (0.3 + (b.l.low ? 0.2 : 0)) * m, '#1b2233', (0.42 - dark * 0.1) * (1 - clamp(air * 1.4)), 0.16)
    }
    const arm = (n) => {
      const a = b.arms[n]
      const c = n ? ink : far
      if (rim) stroke(g, limb(a.shoulder, a.elbow, a.hand), { w: LIMB * m + 0.012, color: rim })
      stroke(g, limb(a.shoulder, a.elbow, a.hand), { w: LIMB * m, color: c })
      const turn = Math.atan2(a.hand[1] - a.elbow[1], a.hand[0] - a.elbow[0])
      put(g, a.hand[0], a.hand[1], turn, m, () => {
        shape(g, [[-0.012, 0.017], [0.02, 0.026], [0.042, 0.012], [0.042, -0.012], [0.02, -0.024], [-0.012, -0.017]], { fill: c, line: c, w: 0.006, curved: true })
        stroke(g, [[0.006, s * 0.016], [0.026, s * 0.038]], { w: 0.017, color: c })
      })
    }
    const sleeve = (n) => {
      if (wear.top === 'none') return
      const a = b.arms[n]
      const k = wear.top === 'tee' || !wear.top ? 0.56 : 1
      const e = [mix(a.shoulder[0], a.elbow[0], k), mix(a.shoulder[1], a.elbow[1], k)]
      const pts = k < 1 ? [a.shoulder, [mix(a.shoulder[0], e[0], 0.5), mix(a.shoulder[1], e[1], 0.5)], e] : limb(a.shoulder, a.elbow, [mix(a.elbow[0], a.hand[0], 0.8), mix(a.elbow[1], a.hand[1], 0.8)])
      shape(g, ribbon(pts, (q) => mix(0.058, k < 1 ? 0.088 : 0.062, q) * m), { fill: n ? main : shade, line, w: THIN * m })
    }
    const leg = (n) => {
      const l = b.legs[n]
      const c = n ? ink : far
      if (rim) stroke(g, limb(l.hip, l.knee, l.ankle), { w: LIMB * m + 0.012, color: rim })
      stroke(g, limb(l.hip, l.knee, l.ankle), { w: LIMB * 1.04 * m, color: c })
      // boots
      const turn = Math.atan2(l.toe[1] - l.ankle[1], (l.toe[0] - l.ankle[0]) * s)
      const mud = wear.boots ?? 0
      put(g, l.ankle[0], l.ankle[1], turn * s, [m * s, m], () => {
        const boot = [[-0.03, 0.05], [0.026, 0.05], [0.03, 0.012], [0.082, 0.004], [0.09, -0.032], [-0.034, -0.032]]
        shape(g, boot, { fill: mud ? blend(c, C.MUD, 0.75) : c, line: mud ? line : c, w: 0.011, inside: mud ? () => { for (let i = 0; i < 5; i++) oval(g, -0.02 + i * 0.024, 0.02 - 0.03 * hash(i), 0.012, 0.01, { fill: blend(C.MUD, '#000000', 0.35), line: null }) } : undefined })
      })
    }
    arm(0)
    sleeve(0)
    leg(0)
    if (wear.hair === 'pony') {
      const from = [b.head[0] - s * cos(b.turn) * 0.118 * m, b.head[1] + 0.012 * m - s * sin(b.turn) * 0.1 * m]
      const tail = trail(world, p, t, from, 7, 0.3 * m, wind)
      shape(g, ribbon(curve(tail, false, 4), (q) => (0.03 + 0.062 * sin(PI * min(1, q * 1.15 + 0.12)) * (1 - q * 0.5)) * m), { fill: lit(wear.hairs ?? C.HAIR), line, w: THIN * m, curved: false })
    }
    if (HAIR[wear.hair]?.behind) put(g, b.head[0], b.head[1], b.turn, m, () => HAIR[wear.hair].behind(g, b.dir, lit(wear.hairs ?? C.HAIR)))
    if (wear.pack) {
      const [q, r] = [b.spine[5], b.spine[1]]
      const a = Math.atan2(q[0] - r[0], q[1] - r[1])
      put(g, (q[0] + r[0]) / 2 - s * 0.082 * m, (q[1] + r[1]) / 2 + 0.01 * m, -a, [s * m, m], () => {
        const c = lit(wear.pack, dark * 0.6)
        shape(g, [[0.05, 0.1], [-0.02, 0.112], [-0.066, 0.075], [-0.072, -0.085], [-0.04, -0.102], [0.05, -0.095]], { fill: c, line, w: THIN, curved: true })
        shape(g, [[-0.076, -0.01], [-0.03, -0.004], [-0.03, -0.082], [-0.078, -0.082]], { fill: blend(c, '#000000', 0.16), line, w: THIN * 0.8 })
        stroke(g, [[-0.058, 0.055], [0.04, 0.06]], { w: 0.01, color: blend(c, '#000000', 0.45) })
      })
    }
    leg(1)
    // the shirt: a boxy cut, square at the shoulders, hangs past the hips
    const k = [(b.legs[0].knee[0] + b.legs[1].knee[0]) / 2 - b.hipAt[0], (b.legs[0].knee[1] + b.legs[1].knee[1]) / 2 - b.hipAt[1]]
    const kn = hypot(...k) || 1
    const hem = [b.hipAt[0] + (k[0] / kn) * 0.055 * m, b.hipAt[1] + (k[1] / kn) * 0.055 * m]
    const spine = [...b.spine.slice(0, 6).reverse(), hem]
    stroke(g, [b.spine[4], b.neck], { w: LIMB * m, color: ink })
    if (wear.top !== 'none') {
      const wide = max(0.62, Math.abs(b.dir))
      shape(g, ribbon(spine, (q) => mix(0.104, 0.128 + (wear.top === 'jacket' ? 0.018 : 0), q) * wide * m), {
        fill: main, line, w: THIN * 1.1 * m,
        inside: () => {
          const side = ribbon(spine, (q) => 0.05 * m).slice(0, spine.length)
          g.save()
          g.translate(-s * 0.052 * m, 0)
          stroke(g, spine, { w: 0.05 * m, color: shade })
          g.restore()
          stroke(g, [[hem[0] + s * 0.03 * m, hem[1] + 0.03 * m], [hem[0] - s * 0.005 * m, hem[1] + 0.055 * m]], { w: 0.008 * m, color: shade })
          if (wear.top === 'jacket') stroke(g, spine.map(([x, y]) => [x + s * 0.03 * m, y]), { w: 0.012 * m, color: '#fff4e2' })
        },
      })
      if (wear.top === 'hoodie') oval(g, b.spine[6][0] - s * 0.03 * m, b.spine[6][1] - 0.012 * m, 0.062 * m, 0.036 * m, { fill: shade, line, w: THIN * m })
    }
    if (wear.pack) stroke(g, curve([[b.spine[5][0] - s * 0.02 * m, b.spine[5][1] + 0.012 * m], [b.spine[4][0] + s * 0.04 * m, b.spine[4][1]], [b.spine[2][0] + s * 0.03 * m, b.spine[2][1]], [b.spine[1][0] - s * 0.05 * m, b.spine[1][1]]]), { w: 0.02 * m, color: lit(blend(wear.pack, '#000000', 0.35)) })
    const lag = clamp((b.neck[0] - motion.body(world, p, t - 0.06, true).neck[0]) / 0.06 / m, -1.4, 1.4)
    put(g, b.head[0], b.head[1], b.turn, [m * (1 - b.sq * 0.6), m * (1 + b.sq)], () => {
      if (rim) oval(g, 0, 0, HEAD + 0.012, HEAD + 0.012, { fill: rim, line: null })
      oval(g, 0, 0, HEAD, HEAD, {
        fill: lit('#ffffff', dark * 0.24), line, w: THIN * 1.3,
        inside: () => {
          // one soft-edged shade on the side the light is not
          g.fillStyle = blend('#dfe6ef', '#3a4568', dark * 0.8)
          g.beginPath()
          g.rect(-0.2, -0.2, 0.4, 0.4)
          g.moveTo(s * 0.036 + HEAD * 1.06, 0.03)
          g.ellipse(s * 0.036, 0.03, HEAD * 1.06, HEAD * 1.04, 0, 0, 7, true)
          g.fill('evenodd')
        },
      })
      face(g, b, p, t)
      if (wear.glasses) for (const n of [-1, 1]) oval(g, clamp(b.eyes[0], -1.2, 1.2) * 0.058 * b.dir + n * 0.037, -0.01, 0.031, 0.031, { fill: null, w: THIN * 0.8 })
      if (HAIR[wear.hair]?.front && !wear.hat) HAIR[wear.hair].front(g, b.dir, lit(wear.hairs ?? C.HAIR))
      if (wear.hair === 'pony' && !wear.hat) HAIR.short.front(g, b.dir, lit(wear.hairs ?? C.HAIR))
      if (wear.hat) HAT[wear.hat](g, b.dir, lit(wear.cap ?? C.HAT, dark * 0.5), lag)
    })
    things()
    arm(1)
    sleeve(1)
    return b
  }

  /** A mark beside the head: '!', '?', 'sweat'. */
  const mark = (g, t, parts, id, what, from, to, color = C.LIGHT) => {
    if (t < from || t > to) return
    const world = motion.world(parts)
    const p = world.people.get(id)
    const b = motion.body(world, p, t)
    const s = sign(b.dir) || 1
    put(g, b.head[0], b.head[1], 0, p.m * max(0.001, motion.spring(t - from, 420, 20) * smooth((to - t) / 0.12)), () => {
      if (what === 'sweat') {
        const fall = ((t - from) * 0.9) % 1
        put(g, -s * (0.17 + 0.03 * fall), 0.06 - 0.12 * fall, s * 0.35, 1 - 0.3 * fall, () => shape(g, [[0, 0.046], [0.024, -0.004], [0, -0.024], [-0.024, -0.004]], { fill: '#bfe6ff', w: 0.01, curved: true }))
      } else {
        g.save()
        g.scale(0.0025, -0.0025)
        Object.assign(g, { font: "700 100px 'Two Worlds'", textAlign: 'center', textBaseline: 'middle', fillStyle: color })
        g.fillText(what, s * 82, -84)
        g.restore()
      }
    })
  }
  /** Small white puffs where a foot or a thing came down `s` seconds ago. */
  const puff = (g, x, y, s, hard = 1, color = '#ffffff', line = '#b9c3cf') => {
    if (s <= 0 || s > 0.6) return
    const k = out(s / 0.6)
    for (const n of [-1, 1]) for (const i of [0, 1, 2]) {
      const r = (0.045 - 0.008 * i) * hard * (1 - (s / 0.6) ** 2)
      if (r > 0.004) oval(g, x + n * (0.07 + (0.1 + 0.085 * i) * k) * hard, y + 0.02 + (0.01 + 0.045 * i * k) * hard, r, r * 0.9, { fill: color, line, w: 0.009 })
    }
  }

  Object.assign(motion, {
    /** All people and things of the Scene. look: { dark: 0 to 1, wind: -2 to 2 (hair), rim: a colour round the limbs in a dark place }. only: ids. */
    people(g, t, parts, look = {}, only) {
      const world = motion.world(parts)
      const want = (id) => parts[id].on && (!only || only.includes(id))
      const drawThing = (thing, { at, turn }) => put(g, at[0], at[1], turn, 1, () => motion.thing(g, thing.part, thing.w, thing.h, t))
      const spots = new Map([...world.things.values()].filter((v) => parts[v.id].on).map((v) => [v.id, motion.locate(world, v.id, t)]))
      for (const [id, v] of spots) if (!v.who && want(id)) drawThing(world.things.get(id), v)
      for (const p of world.people.values()) if (want(p.id)) person(g, world, p, t, () => { for (const [id, v] of spots) if (v.who === p && want(id)) drawThing(world.things.get(id), v) }, look)
    },
    mark, puff, ribbon, HATS: Object.keys(HAT), HAIRS: ['pony', ...Object.keys(HAIR)], TOPS: ['tee', 'hoodie', 'jacket', 'none'],
  })
})()
