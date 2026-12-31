// Places, things and the thought. Everything is a white line on black; what is far away is a darker line. Yellow is the thought, and
// nothing else is.
;(() => {
  const { clamp, mix, smooth, out, noise, spring, ring, hash, stroke, shape, oval, box, hatch, put, letters, BLACK, WHITE, YELLOW } = motion
  const { sin, cos, PI, abs, min, max, floor } = Math

  // ---- the thought: one endless line in a tangle, with eyes ----
  /**
   * A thought at x, y (its middle), r large. turns: how many times the line goes round (6 small, 40 huge). sq: over 0 tall, under 0 flat.
   * roll: how far it has turned. look: [x, y] each -1 to 1. open: its eyes, 0 to 1. cross: 0 to 1, how angry. end: [[x, y], ...] the
   * loose end leaves the tangle there and goes on through these points. eyes: false for none.
   */
  const thought = (g, t, { x, y, r, turns = 8, sq = 0, roll = 0, look = [0.4, 0], open = 1, cross = 0, end, seed = 3, w = 0.02, eyes = true, color = YELLOW }) => {
    const step = 0.42
    const n = Math.round((turns * 2 * PI) / step)
    const [kx, ky] = [1 - sq * 0.55, 1 + sq]
    const live = floor(motion.boil() * 12 + 1e-6)
    const pts = []
    for (let i = 0; i <= n; i++) {
      const a = i * step
      const lap = a / (2 * PI)
      // each lap is an oval of its own, tilted its own way: that makes it a tangle and not a ball
      const [tilt, thin] = [noise(lap * 0.9, seed) * 3, 0.62 + 0.3 * noise(lap * 0.8, seed + 4)]
      const far = 0.86 + 0.13 * noise(a * 0.9, seed + 8) + 0.05 * (hash(i * 1.7 + live * 3.1) - 0.5)
      const [px, py] = [cos(a) * far, sin(a) * far * thin]
      const c = tilt + roll
      pts.push([x + r * kx * (px * cos(c) - py * sin(c)), y + r * ky * (px * sin(c) + py * cos(c))])
    }
    if (r > 0.02) {
      g.fillStyle = BLACK
      g.beginPath()
      g.ellipse(x, y, r * kx * 0.8, r * ky * 0.8, 0, 0, 7)
      g.fill()
    }
    // large ones are deep: the laps at the back are darker
    const cutAt = turns > 14 ? Math.round(n * 0.55) : 0
    if (cutAt) stroke(g, pts.slice(0, cutAt + 1), { w, color: '#8b7718', curved: true, seed, rough: 0.6, loose: 0, k: 1 })
    const top = pts.slice(cutAt)
    if (end) top.push(...end)
    stroke(g, top, { w, color, curved: true, seed: seed + 1, rough: 0.6, loose: 0, k: 1 })
    if (!eyes) return
    const beat = t / 2.1 + seed * 0.37
    const at = (beat - floor(beat)) * 2.1
    const lid = open * (at > 0.6 && at < 0.7 && open <= 1 ? 0.1 : 1) // wide open eyes do not blink
    const e = r * mix(0.36, 0.2, clamp((r - 0.2) / 0.9))
    for (const s of [-1, 1]) {
      const [ex, ey] = [x + (look[0] * 0.3 + s * 0.34) * r * kx, y + (0.12 + look[1] * 0.26) * r * ky]
      const h = e * 1.25 * max(0.06, lid)
      g.fillStyle = BLACK
      g.beginPath()
      g.ellipse(ex, ey, e + 0.014, h + 0.014, 0, 0, 7)
      g.fill()
      if (lid < 0.2) {
        stroke(g, [[ex - e, ey + e * 0.2], [ex, ey - e * 0.3], [ex + e, ey + e * 0.2]], { w: max(0.012, e * 0.22), color, curved: true, seed: 5 + s, rough: 0.3, loose: 0, k: 1 })
        continue
      }
      g.fillStyle = WHITE
      g.beginPath()
      g.ellipse(ex, ey, e, h, 0, 0, 7)
      g.fill()
      g.fillStyle = BLACK
      g.beginPath()
      g.arc(ex + look[0] * e * 0.42, ey + look[1] * h * 0.45, e * 0.42, 0, 7)
      g.fill()
      if (cross) {
        // the lid: black inside the eye, its edge a thick line that sinks towards the middle
        const [a, c] = [s < 0 ? 1.15 : 1.15 - 0.85 * cross, s < 0 ? 1.15 - 0.85 * cross : 1.15]
        g.save()
        g.beginPath()
        g.ellipse(ex, ey, e + 0.014, h + 0.014, 0, 0, 7)
        g.clip()
        g.beginPath()
        g.moveTo(ex - e * 1.3, ey + h * a)
        g.lineTo(ex + e * 1.3, ey + h * c)
        g.lineTo(ex + e * 1.3, ey + h * 1.5)
        g.lineTo(ex - e * 1.3, ey + h * 1.5)
        g.fill()
        g.restore()
        stroke(g, [[ex - e * 1.2, ey + h * a], [ex + e * 1.2, ey + h * c]], { w: max(0.016, e * 0.24), color, seed: 7 + s, rough: 0.4, loose: 0, k: 1 })
      }
    }
  }
  /** How something hops: every `beat` seconds, `high`. Gives { y, sq }: how high it is, and how flat or tall. */
  const hop = (s, beat = 0.5, high = 0.2) => {
    if (s <= 0) return { y: 0, sq: 0 }
    const q = (s / beat) % 1
    const air = 0.72
    if (q < air) return { y: 4 * high * (q / air) * (1 - q / air), sq: 0.2 * abs(1 - (2 * q) / air) }
    return { y: 0, sq: -0.34 * sin((PI * (q - air)) / (1 - air)) }
  }
  /** A thread pulled tight at `s` 0: it swings and comes to rest. Points from x0 to x1 at height y. */
  const twang = (x0, x1, y, s, high = 0.16) => Array.from({ length: 41 }, (_, i) => {
    const k = i / 40
    return [mix(x0, x1, k), y + (s <= 0 ? 0 : high * Math.exp(-3.4 * s) * (sin(PI * k * 3) * cos(s * 34) + 0.5 * sin(PI * k * 7) * cos(s * 61)))]
  })

  // ---- things for the hands ----
  const PROPS = {
    ball: (g, w) => { oval(g, 0, 0, w / 2, w / 2); stroke(g, [[-w * 0.44, 0.02], [0, -w * 0.12], [w * 0.44, 0.02]], { curved: true, w: 0.013, seed: 3 }) },
    box: (g, w, h) => { box(g, 0, -h / 2, w, h, { seed: 4 }); stroke(g, [[-w / 2, h * 0.2], [w / 2, h * 0.2]], { w: 0.013, seed: 5 }) },
    cup: (g, w, h) => { shape(g, [[-w * 0.4, h / 2], [-w * 0.3, -h / 2], [w * 0.3, -h / 2], [w * 0.4, h / 2]], { seed: 6 }); stroke(g, [[w * 0.38, h * 0.3], [w * 0.62, h * 0.12], [w * 0.34, -h * 0.2]], { curved: true, w: 0.017, seed: 7 }) },
    book: (g, w, h) => { box(g, 0, -h / 2, w, h, { seed: 8 }); for (const n of [0.2, 0.02, -0.16]) stroke(g, [[-w * 0.3, h * n], [w * 0.3, h * n]], { w: 0.012, seed: 9 + n * 9, loose: 0 }) },
    phone: (g, w, h) => { box(g, 0, -h / 2, w, h, { seed: 10 }); oval(g, 0, -h * 0.36, w * 0.08, w * 0.08, { fill: WHITE, w: 0.006, seed: 11 }) },
    letter: (g, w, h) => { box(g, 0, -h / 2, w, h, { seed: 12 }); stroke(g, [[-w / 2, h / 2], [0, -h * 0.05], [w / 2, h / 2]], { w: 0.014, seed: 13 }) },
    bag: (g, w, h) => { stroke(g, [[-w * 0.2, h * 0.3], [-w * 0.14, h * 0.56], [w * 0.14, h * 0.56], [w * 0.2, h * 0.3]], { curved: true, w: 0.017, seed: 14 }); shape(g, [[-w * 0.44, h * 0.32], [-w / 2, -h / 2], [w / 2, -h / 2], [w * 0.44, h * 0.32]], { seed: 15 }) },
    umbrella: (g, w, h) => {
      stroke(g, [[0, h * 0.42], [0, -h * 0.4], [-w * 0.06, -h * 0.5], [-w * 0.12, -h * 0.42]], { w: 0.02, seed: 16 })
      shape(g, [[-w / 2, h * 0.12], [-w * 0.36, h * 0.38], [0, h / 2], [w * 0.36, h * 0.38], [w / 2, h * 0.12], [w * 0.25, h * 0.19], [0, h * 0.12], [-w * 0.25, h * 0.19]], { seed: 17 })
    },
  }
  const thing = (g, part, w, h, t) => (typeof part.thing === 'function' ? part.thing(g, w, h, part.color, t) : PROPS[part.thing] ? PROPS[part.thing](g, w, h, t) : (() => { throw new Error(`${part.id}: there is no thing "${part.thing}". There are: ${Object.keys(PROPS).join(', ')}, or a function (g, w, h, color, t)`) })())

  // ---- what stands about ----
  const SET = {
    /** The ground is one line from edge to edge. Under it all stays black, the told line lies there; in 9:16 there is earth, with what lies in it. */
    ground: (g, y = 0, { x0 = -9, x1 = 9, color } = {}) => {
      if (motion.isTall()) for (let i = 0; i < 46; i++) {
        const [x, d, far] = [(hash(i + 0.2) - 0.5) * 7, 0.16 + 1.5 * hash(i * 2.7), '#4a4a55']
        if (hash(i * 5.1) > 0.3) stroke(g, [[x, y - d], [x + 0.05 + 0.12 * hash(i * 3.3), y - d + 0.01]], { w: 0.016, color: far, seed: i, loose: 0 })
        else shape(g, motion.round(x, y - d, 0.05 + 0.04 * hash(i), 0.035, 6), { line: far, w: 0.015, curved: true, seed: i, loose: 0 })
      }
      stroke(g, Array.from({ length: 10 }, (_, i) => [mix(x0, x1, i / 9), y]), { w: 0.028, color, seed: 100 })
    },
    stars: (g, t, n = 26, seed = 1) => {
      for (let i = 0; i < n; i++) {
        const [x, y] = [(hash(i + seed) - 0.5) * 5.4, 0.95 + hash(i * 3.3 + seed) * 2.1]
        const r = 0.012 + 0.02 * hash(i * 7.7) * (0.7 + 0.3 * sin(t * 3 + i * 2))
        stroke(g, [[x - r, y], [x + r, y]], { w: 0.009, seed: i, loose: 0 })
        stroke(g, [[x, y - r], [x, y + r]], { w: 0.009, seed: i + 50, loose: 0 })
      }
    },
    moon: (g, x, y, r) => {
      const pts = [...Array.from({ length: 11 }, (_, i) => [x + r * cos(PI * (0.5 + i / 10)), y + r * sin(PI * (0.5 + i / 10))]), ...Array.from({ length: 9 }, (_, i) => [x - r * 0.42 * cos(PI * (1.5 - (i + 1) / 10)) * -1, y + r * sin(PI * (1.5 - (i + 1) / 10))])]
      shape(g, pts, { seed: 111 })
      hatch(g, pts, { gap: 0.03, w: 0.009, seed: 112 })
    },
    sun: (g, x, y, r, t) => {
      stroke(g, Array.from({ length: 34 }, (_, i) => { const a = i * 0.62; const k = r * (0.25 + (0.75 * i) / 33); return [x + k * cos(a), y + k * sin(a)] }), { curved: true, seed: 113 })
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * 2 * PI + t * 0.12
        stroke(g, [[x + cos(a) * r * 1.3, y + sin(a) * r * 1.3], [x + cos(a) * r * (1.62 + 0.12 * (i % 2)), y + sin(a) * r * (1.62 + 0.12 * (i % 2))]], { seed: 114 + i })
      }
    },
    cloud: (g, x, y, k = 1) => shape(g, [[-0.34, 0], [-0.4, 0.09], [-0.27, 0.15], [-0.2, 0.25], [-0.03, 0.26], [0.06, 0.2], [0.2, 0.22], [0.27, 0.11], [0.38, 0.08], [0.33, 0]].map(([a, b]) => [x + a * k, y + b * k]), { curved: true, seed: 130 }),
    bird: (g, x, y, t, k = 1) => { const f = 0.05 * sin(t * 13 + x * 3); stroke(g, [[x - 0.1 * k, y + f], [x - 0.04 * k, y + 0.03 * k], [x, y], [x + 0.04 * k, y + 0.03 * k], [x + 0.1 * k, y + f]], { curved: true, w: 0.016, seed: 133 }) },
    /** A house that leans: its middle x, wide, high. door, sign: what it has. The windows are its face. */
    house: (g, x, w, h, seed = 1, { door = false, sign, roof = hash(seed) > 0.4 ? 'gable' : 'flat', y = 0, rows } = {}) => {
      const lean = (hash(seed + 2) - 0.5) * 0.1
      const top = [x + lean, y + h]
      const pts = roof === 'gable' ? [[x - w / 2, y], [x + w / 2, y], [top[0] + w * 0.5, top[1]], [top[0], top[1] + w * 0.42], [top[0] - w * 0.5, top[1]]] : [[x - w / 2, y], [x + w / 2, y], [top[0] + w * 0.48, top[1]], [top[0] - w * 0.48, top[1]]]
      if (hash(seed + 5) > 0.35) {
        const cx = x + lean + w * 0.26
        const cy = y + h + (roof === 'gable' ? w * 0.1 : 0)
        box(g, cx, cy, 0.09, 0.24, { seed: seed + 6 })
      }
      shape(g, pts, { seed: seed + 7 })
      if (roof === 'gable') stroke(g, [[top[0] - w * 0.56, top[1] - 0.03], [top[0], top[1] + w * 0.45], [top[0] + w * 0.56, top[1] - 0.03]], { seed: seed + 8, w: 0.026 })
      const [cols, lines] = [max(1, Math.round(w / 0.27)), rows ?? max(1, floor((h - (door || sign ? 0.55 : 0.1)) / 0.36))]
      for (let j = 0; j < lines; j++) for (let i = 0; i < cols; i++) {
        const s = hash(seed * 3.1 + i * 1.7 + j * 5.3)
        const [cx, cy] = [x + lean * 0.7 + ((i + 0.5) / cols - 0.5) * w * 0.86, y + h - 0.3 - j * 0.36]
        const pane = [[cx - 0.065, cy], [cx + 0.065, cy], [cx + 0.065, cy + 0.17], [cx - 0.065, cy + 0.17]]
        shape(g, pane, { w: 0.014, seed: seed + 20 + i + j * 4, loose: 0.4 })
        if (s < 0.34) hatch(g, pane, { gap: 0.026, w: 0.008, seed: i + j })
        else if (s < 0.62) stroke(g, [[cx, cy], [cx, cy + 0.17]], { w: 0.01, seed: i, loose: 0 })
        else if (s < 0.74) { for (const n of [-1, 0, 1]) stroke(g, [[cx + n * 0.02, cy + 0.01], [cx + n * 0.045, cy + 0.075]], { w: 0.011, seed: i + n, loose: 0 }) }
      }
      if (door) {
        const d = [[x - w * 0.12, y], [x + w * 0.12, y], [x + w * 0.12, y + 0.42], [x, y + 0.47], [x - w * 0.12, y + 0.42]]
        shape(g, d, { seed: seed + 40 })
        oval(g, x + w * 0.07, y + 0.2, 0.012, 0.012, { seed: 41 })
      }
      if (sign) { box(g, x + lean * 0.4, y + 0.52, w * 0.86, 0.2, { seed: seed + 42 }); letters(g, sign, x + lean * 0.4, y + 0.62, 0.12, undefined, w * 0.76) }
    },
    /** A row of houses from edge to edge. */
    town: (g, { seed = 1, low = 0.6, high = 1.3, wide = 0.62, gap = 0.12, y = 0, from = -4.5, to = 4.5, skip } = {}) => {
      for (let x = from, i = 0; x < to; i++) {
        const w = wide * (0.75 + 0.5 * hash(seed + i * 2.3))
        if (!skip || x + w < skip[0] || x > skip[1]) SET.house(g, x + w / 2, w, mix(low, high, hash(seed + i * 4.1)), seed + i * 11, { y })
        x += w + gap * hash(seed + i)
      }
    },
    tree: (g, x, y, h, t, seed = 1) => {
      const s = 0.03 * sin(t * 1.3 + x)
      stroke(g, [[x - 0.03, y], [x - 0.015, y + h * 0.5]], { seed: seed + 1 })
      stroke(g, [[x + 0.04, y], [x + 0.02, y + h * 0.5]], { seed: seed + 2 })
      shape(g, motion.round(x + s * 0.6, y + h * 0.72, h * 0.25, h * 0.27, 9), { curved: true, seed: seed + 3 })
      stroke(g, Array.from({ length: 30 }, (_, i) => { const a = i * 0.9 + seed; const r = h * 0.21 * (0.4 + 0.6 * abs(noise(i * 0.7, seed))); return [x + s + r * cos(a), y + h * 0.72 + r * sin(a) * 1.05] }), { curved: true, w: 0.013, seed: seed + 4, loose: 0 })
    },
    lamppost: (g, x, h = 1.5) => {
      stroke(g, [[x, 0], [x, h - 0.1], [x + 0.06, h], [x + 0.2, h]], { curved: false, seed: 150, w: 0.026 })
      shape(g, [[x + 0.12, h - 0.02], [x + 0.28, h - 0.02], [x + 0.24, h + 0.05], [x + 0.16, h + 0.05]], { seed: 151 })
      box(g, x, 0, 0.1, 0.06, { seed: 152 })
    },
    /** A cat that sits, its tail goes. */
    cat: (g, x, y, t, d = 1) => {
      const w = 0.09 * sin(t * 2.4)
      stroke(g, [[x - d * 0.08, y + 0.02], [x - d * 0.17, y + 0.02], [x - d * 0.2, y + 0.1 + w * 0.4], [x - d * (0.15 + w), y + 0.18]], { curved: true, w: 0.022, seed: 160 })
      shape(g, [[x - d * 0.1, y], [x - d * 0.09, y + 0.12], [x + d * 0.02, y + 0.2], [x + d * 0.09, y]], { curved: true, seed: 161 })
      shape(g, [[-0.075, 0], [-0.07, 0.09], [-0.035, 0.06], [0.035, 0.06], [0.07, 0.09], [0.075, 0], [0, -0.06]].map(([a, b]) => [x + d * 0.04 + a, y + 0.24 + b]), { seed: 162 })
      for (const n of [-1, 1]) oval(g, x + d * 0.05 + n * 0.028, y + 0.24, 0.007, 0.012, { fill: motion.tone(), w: 0.006, seed: 163 })
    },
    /** A bed: its head end at x, `w` long to the right, `h` the height one lies on. */
    bed: (g, x, w = 1.35, h = 0.3) => {
      box(g, x - 0.04, 0, 0.07, h + 0.5, { seed: 170 })
      box(g, x + w + 0.03, 0, 0.07, h + 0.16, { seed: 171 })
      shape(g, [[x, h - 0.15], [x + w, h - 0.15], [x + w, h], [x, h]], { seed: 172 })
      shape(g, [[x + 0.02, h], [x, h + 0.13], [x + 0.14, h + 0.2], [x + 0.32, h + 0.12], [x + 0.34, h]], { curved: true, seed: 173 })
      for (const n of [0.1, w - 0.1]) stroke(g, [[x + n, 0], [x + n, h - 0.15]], { seed: 174 + n })
    },
    /** The blanket over somebody who lies or sits in it: from their hip to the foot end. bump: how high the feet push it. */
    blanket: (g, x0, x1, h, t, bump = 0.12) => {
      const b = 0.012 * sin((t * 2 * PI) / 3.6)
      const pts = [[x0, h - 0.13], [x0 - 0.02, h + 0.1 + b], [x0 + 0.16, h + 0.16 + b], [mix(x0, x1, 0.45), h + 0.12 + b], [x1 - 0.32, h + 0.1 + bump], [x1 - 0.2, h + 0.09 + bump], [x1 - 0.1, h + 0.04], [x1, h - 0.13]]
      const edge = motion.curve(pts)
      shape(g, edge, { seed: 180 })
      for (const k of [0.24, 0.42, 0.6, 0.78]) {
        const top = edge.reduce((a, q) => (abs(q[0] - mix(x0, x1, k)) < abs(a[0] - mix(x0, x1, k)) ? q : a), edge[8])
        stroke(g, [[top[0], top[1]], [top[0] + 0.02, mix(top[1], h - 0.13, 0.5)], [top[0] - 0.01, h - 0.13]], { curved: true, w: 0.013, seed: 181 + k * 9 })
      }
    },
    /** A table with a clock whose digits can be read. jump: how hard it rattles. */
    table: (g, x, h = 0.36, w = 0.46) => {
      box(g, x, h - 0.05, w, 0.05, { seed: 190 })
      box(g, x, h - 0.2, w * 0.84, 0.15, { seed: 191 })
      oval(g, x, h - 0.12, 0.016, 0.016, { seed: 192 })
      for (const n of [-1, 1]) stroke(g, [[x + n * w * 0.38, h - 0.2], [x + n * w * 0.42, 0]], { seed: 193 + n })
    },
    clock: (g, x, y, text, { w = 0.46, h = 0.25, jump = 0 } = {}) => put(g, x, y + abs(jump) * 0.06, jump * 0.16, 1, () => {
      for (const n of [-1, 1]) stroke(g, [[n * w * 0.36, 0.02], [n * w * 0.42, -0.02]], { seed: 200 + n })
      box(g, 0, 0.02, w, h, { seed: 202, w: 0.024 })
      box(g, 0, 0.055, w * 0.86, h - 0.07, { seed: 203, w: 0.011 })
      letters(g, text, 0, 0.02 + h / 2, h * 0.66)
    }),
    window: (g, x, y, w, h, outside) => {
      const pane = [[x - w / 2, y], [x + w / 2, y], [x + w / 2, y + h], [x - w / 2, y + h]]
      shape(g, pane, { seed: 210 })
      if (outside) {
        g.save()
        g.beginPath()
        pane.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)))
        g.clip()
        outside()
        g.restore()
      }
      stroke(g, [[x, y], [x, y + h]], { seed: 211, w: 0.018 })
      stroke(g, [[x - w / 2, y + h * 0.55], [x + w / 2, y + h * 0.55]], { seed: 212, w: 0.018 })
      stroke(g, pane, { closed: true, seed: 213, w: 0.028 })
      box(g, x, y - 0.06, w * 1.12, 0.06, { seed: 214 })
    },
    curtain: (g, x, y, w, h, t, side = 1) => {
      const s = 0.015 * sin(t * 1.1 + x)
      shape(g, [[x - w / 2, y + h], [x + w / 2, y + h], [x + w * 0.3 + s, y + h * 0.5], [x + w * 0.5 + s * 2, y], [x - w * 0.5 + s * 2, y]], { seed: 220 + side, curved: false })
      for (const n of [-0.2, 0.1]) stroke(g, [[x + n * w, y + h], [x + n * w * 0.8 + s, y + h * 0.5], [x + n * w + s * 2, y + 0.02]], { curved: true, w: 0.012, seed: 222 + n * 9 })
    },
    picture: (g, x, y, w = 0.3, h = 0.26, seed = 1) => {
      box(g, x, y, w, h, { seed: 230 + seed })
      if (seed % 2) { oval(g, x, y + h * 0.6, h * 0.17, h * 0.18, { w: 0.013, seed: 231 }); stroke(g, [[x - h * 0.3, y + 0.03], [x, y + h * 0.42], [x + h * 0.3, y + 0.03]], { curved: true, w: 0.013, seed: 232 }) } else stroke(g, [[x - w * 0.4, y + h * 0.25], [x - w * 0.1, y + h * 0.7], [x + w * 0.08, y + h * 0.4], [x + w * 0.2, y + h * 0.58], [x + w * 0.4, y + h * 0.2]], { w: 0.013, seed: 233 })
    },
    shelf: (g, x, y, w = 0.7, seed = 1) => {
      stroke(g, [[x - w / 2, y], [x + w / 2, y]], { w: 0.026, seed: 240 })
      for (let i = 0, q = x - w / 2 + 0.05; q < x + w / 2 - 0.08; i++) {
        const [bw, bh] = [0.05 + 0.03 * hash(seed + i), 0.15 + 0.09 * hash(seed + i * 3)]
        if (hash(seed + i * 7) > 0.22) box(g, q + bw / 2, y + 0.012, bw, bh, { w: 0.014, seed: 241 + i, loose: 0.3 })
        q += bw + 0.008
      }
    },
    /** A lamp on a cord from above. */
    lamp: (g, x, y, t) => {
      const s = 0.02 * sin(t * 1.4 + x)
      stroke(g, [[x, y + 2.4], [x + s, y]], { w: 0.014, seed: 250 })
      shape(g, [[x + s - 0.05, y], [x + s + 0.05, y], [x + s + 0.17, y - 0.15], [x + s - 0.17, y - 0.15]], { seed: 251 })
    },
    plant: (g, x, y, h, t) => {
      for (const n of [-2, -1, 0, 1, 2]) {
        const s = 0.015 * sin(t * 1.2 + n)
        stroke(g, [[x, y + h * 0.3], [x + n * 0.07 * h, y + h * 0.7], [x + n * 0.2 * h + s, y + h * (1 - 0.14 * abs(n))]], { curved: true, seed: 260 + n })
      }
      shape(g, [[x - 0.11 * h, y], [x + 0.11 * h, y], [x + 0.17 * h, y + h * 0.32], [x - 0.17 * h, y + h * 0.32]], { seed: 266 })
    },
    /** Roofs to run over, each { x0, x1, y }: the edge one runs on. What is under it is a house that goes down out of the picture. */
    roofs: (g, list) => list.forEach(({ x0, x1, y = 0, chimney = [], mast }, i) => {
      shape(g, [[x0 + 0.05, y - 3], [x1 - 0.05, y - 3], [x1 - 0.05, y - 0.07], [x0 + 0.05, y - 0.07]], { seed: 270 + i })
      for (let x = x0 + 0.3, j = 0; x < x1 - 0.2; x += 0.42, j++) for (const d of [0.42, 0.86]) {
        const pane = [[x - 0.08, y - d], [x + 0.08, y - d], [x + 0.08, y - d + 0.2], [x - 0.08, y - d + 0.2]]
        shape(g, pane, { w: 0.013, color: '#868692', line: '#868692', seed: 280 + j, loose: 0.3 })
        if (hash(i * 3 + j + d) > 0.6) hatch(g, pane, { gap: 0.03, w: 0.009, color: '#868692', seed: j })
      }
      for (const [x, h = 0.26] of chimney) { box(g, x, y, 0.15, h, { seed: 290 + i }); box(g, x, y + h, 0.2, 0.05, { seed: 291 + i }) }
      if (mast) { stroke(g, [[mast, y], [mast, y + 0.62]], { seed: 295 }); for (const [n, w] of [[0.42, 0.18], [0.52, 0.12]]) stroke(g, [[mast - w, y + n], [mast + w, y + n]], { w: 0.016, seed: 296 + n * 10 }) }
      box(g, (x0 + x1) / 2, y - 0.07, x1 - x0, 0.07, { seed: 298 + i, w: 0.026 })
    }),
  }

  /** People far away, on their way: grey lines, no faces. at: [x, ...] where each is at t 0; speed under 0: to the left. */
  const crowd = (g, t, { y = 0, at = [-1.4, 0.4, 1.7], size = 0.62, speed = 0.18, seed = 1 } = {}) => at.forEach((x, i) => {
    const v = speed * (hash(i * 5 + seed) > 0.5 ? 1 : -1)
    const part = { id: `far${i}`, from: -8, on: true, back: true, facing: v < 0 ? 'left' : 'right', ...motion.at(x - v * 8, y, 0.4, size * (0.88 + 0.24 * hash(i * 3 + seed))), wear: [{ hat: 'brim', top: 'tall' }, { top: 'dots', hair: 'bun' }, { hat: 'bobble', top: 'stripes' }, { top: 'solid', hair: 'long' }][(i + seed) % 4], acts: [['walk', 0, 40, { to: x + v * 32 }]] }
    motion.people(g, t, { [part.id]: part })
  })

  Object.assign(motion, { PROPS, SET, thing, thought, hop, twang, crowd })
})()
