// Places and things, all in the one brush line of motion.js. Units are U, y up from the ground. Every fill goes through the light.
//
//   motion.place(g, t, cam, 'street', { shop: 'BREAD' }, () => motion.people(g, t, p))   a whole place with the cast in it
//   motion.PROPS   small things for a Part with `thing`; each draws itself round 0, 0 in a box w by h
//   motion.SET     what stands about; each stands on x, y
;(() => {
  const { mix, clamp, smooth, hash, noise, spring, lit, blend, stroke, shape, oval, box, dots, put, round, letters, INK, PAPER, L } = motion
  const { sin, cos, PI, abs, max, min, floor } = Math
  const RED = '#ff5436', SUN = '#ffc531', TEAL = '#1fa594', WOOD = '#d98b4a', PINK = '#f48fa6', SKY = '#8fd3e8'
  const FAR = 6 // U to each side: past the edge of the widest picture

  // ---- things for the hands ----
  const PROPS = {
    box: (g, w, h, c = WOOD) => {
      box(g, 0, -h / 2, w, h, { fill: c })
      stroke(g, [[-w / 2, h * 0.22], [w / 2, h * 0.22]], { w: 0.018 })
      stroke(g, [[-w * 0.08, h / 2], [-w * 0.08, h * 0.22], [w * 0.1, h * 0.22], [w * 0.1, h / 2]], { w: 0.014 })
    },
    crate: (g, w, h, c = WOOD) => {
      box(g, 0, -h / 2, w, h, { fill: c })
      for (const k of [-0.17, 0.17]) stroke(g, [[-w / 2, h * k], [w / 2, h * k]], { w: 0.016 })
      stroke(g, [[-w * 0.42, -h * 0.4], [w * 0.42, h * 0.4]], { w: 0.016 })
    },
    bulb: (g, w, h, c = SUN, t, on = 1) => {
      const r = w / 2
      shape(g, [[-r * 0.42, -h * 0.2], [-r * 0.86, h * 0.02], [-r, h * 0.18], [-r * 0.72, h * 0.41], [0, h * 0.5], [r * 0.72, h * 0.41], [r, h * 0.18], [r * 0.86, h * 0.02], [r * 0.42, -h * 0.2]], { fill: on ? c : '#e8ecf4', curved: true, seed: 101, own: on ? 1 : 0.4, w: 0.021 })
      stroke(g, [[-r * 0.3, -h * 0.16], [-r * 0.34, h * 0.16], [0, h * 0.04], [r * 0.34, h * 0.16], [r * 0.3, -h * 0.16]], { w: 0.013, seed: 102 })
      box(g, 0, -h * 0.5, r * 0.84, h * 0.3, { fill: '#aeb7c9', seed: 103, w: 0.019 })
      for (const k of [-0.4, -0.3]) stroke(g, [[-r * 0.42, h * k], [r * 0.42, h * (k + 0.03)]], { w: 0.013, seed: 104 })
    },
    ball: (g, w, h, c = RED) => {
      oval(g, 0, 0, w / 2, h / 2, { fill: c, w: 0.021 })
      stroke(g, [[-w * 0.45, h * 0.1], [0, -h * 0.06], [w * 0.45, h * 0.1]], { w: 0.015, curved: true })
    },
    cup: (g, w, h, c = RED, t = 0) => {
      shape(g, [[-w * 0.36, h * 0.3], [w * 0.36, h * 0.3], [w * 0.28, -h * 0.5], [-w * 0.28, -h * 0.5]], { fill: c, w: 0.019 })
      stroke(g, [[w * 0.34, h * 0.16], [w * 0.56, h * 0.04], [w * 0.3, -h * 0.22]], { w: 0.017, curved: true })
      for (const n of [-0.12, 0.12]) stroke(g, [0, 1, 2, 3].map((i) => [n * w + sin(t * 3 + i * 1.6 + n * 9) * w * 0.07, h * (0.42 + i * 0.16)]), { w: 0.011, color: PAPER, curved: true, seed: 105 })
    },
    phone: (g, w, h, c = '#2f3350') => {
      box(g, 0, -h / 2, w, h, { fill: c, w: 0.017 })
      box(g, 0, -h * 0.36, w * 0.7, h * 0.74, { fill: '#bff0ff', line: false, own: 1, off: 0 })
    },
    book: (g, w, h, c = TEAL) => {
      box(g, 0, -h / 2, w, h, { fill: c, w: 0.019 })
      stroke(g, [[-w * 0.34, -h / 2], [-w * 0.34, h / 2]], { w: 0.015 })
      box(g, w * 0.08, h * 0.08, w * 0.42, h * 0.2, { fill: PAPER, w: 0.012 })
    },
    letter: (g, w, h, c = PAPER) => {
      box(g, 0, -h / 2, w, h, { fill: c, w: 0.017 })
      stroke(g, [[-w / 2, h / 2], [0, -h * 0.06], [w / 2, h / 2]], { w: 0.015 })
      oval(g, 0, -h * 0.05, h * 0.12, h * 0.12, { fill: RED, w: 0.011 })
    },
    gift: (g, w, h, c = RED) => {
      box(g, 0, -h / 2, w, h * 0.86, { fill: c })
      box(g, 0, -h / 2, w * 0.18, h * 0.86, { fill: SUN, w: 0.014 })
      for (const n of [-1, 1]) shape(g, [[0, h * 0.37], [n * w * 0.26, h * 0.58], [n * w * 0.3, h * 0.38]], { fill: SUN, w: 0.016, seed: 107 + n })
    },
    flower: (g, w, h, c = PINK) => {
      stroke(g, [[0, h * 0.2], [w * 0.05, -h * 0.1], [0, -h / 2]], { w: 0.018, color: blend(TEAL, INK, 0.3), curved: true })
      for (let i = 0; i < 5; i++) oval(g, cos((i / 5) * 2 * PI + 0.3) * w * 0.27, h * 0.28 + sin((i / 5) * 2 * PI + 0.3) * w * 0.27, w * 0.2, w * 0.2, { fill: c, w: 0.013, seed: 110 + i })
      oval(g, 0, h * 0.28, w * 0.14, w * 0.14, { fill: SUN, w: 0.013 })
    },
    coin: (g, w, h, c = SUN) => {
      oval(g, 0, 0, w / 2, h / 2, { fill: c, w: 0.021, own: 0.8 })
      oval(g, 0, 0, w * 0.32, h * 0.32, { fill: null, w: 0.012 })
    },
    sign: (g, w, h, c = PAPER, t, text = '') => {
      box(g, 0, -h * 0.5, 0.04, h * 0.6, { fill: WOOD, w: 0.016 })
      box(g, 0, 0, w, h * 0.5, { fill: c })
      if (text) letters(g, text, 0, h * 0.25, min(h * 0.32, 0.2), INK, w * 0.86)
    },
    torch: (g, w, h, c = RED) => {
      box(g, 0, -h * 0.5, w * 0.5, h * 0.66, { fill: c, w: 0.017 })
      shape(g, [[-w * 0.26, h * 0.16], [w * 0.26, h * 0.16], [w * 0.5, h * 0.5], [-w * 0.5, h * 0.5]], { fill: SUN, own: 1, w: 0.017 })
    },
    bag: (g, w, h, c = TEAL) => {
      shape(g, [[-w * 0.44, h * 0.24], [w * 0.44, h * 0.24], [w * 0.5, -h * 0.5], [-w * 0.5, -h * 0.5]], { fill: c })
      stroke(g, [[-w * 0.2, h * 0.24], [-w * 0.14, h * 0.5], [w * 0.14, h * 0.5], [w * 0.2, h * 0.24]], { w: 0.018, curved: true })
    },
  }
  /** Draws the thing of a Part: a name in PROPS, or a function (g, w, h, color, t) of the Scene's own. */
  const thing = (g, part, w, h, t) => {
    const draw = typeof part.thing === 'function' ? part.thing : PROPS[part.thing]
    if (!draw) throw new Error(`${part.id}: there is no prop "${part.thing}". There are: ${Object.keys(PROPS).join(', ')}; or give a function (g, w, h, color, t)`)
    draw(g, w, h, part.color, t, part.text ?? part.lit ?? 1)
  }

  // ---- what stands about ----
  const SET = {
    /** The sky with its printed dots, from the horizon up. */
    sky: (g) => {
      const l = L()
      g.fillStyle = l.sky
      g.fillRect(-9, -9, 18, 22)
      dots(g, [[-FAR, -0.2], [FAR, -0.2], [FAR, 1.5], [-FAR, 1.5]], { color: l.low, size: 0.062, from: [0, 0], to: [0, 1.5], most: 0.72, alpha: 1 })
    },
    stars: (g, t, k = 1) => {
      g.fillStyle = PAPER
      for (let i = 0; i < 90; i++) {
        const [x, y] = [(hash(i * 3.1) - 0.5) * 9, 0.5 + hash(i * 5.7) * 5]
        const r = 0.006 + 0.011 * hash(i * 9.3) ** 3
        g.globalAlpha = k * (0.55 + 0.45 * sin(t * (1 + hash(i) * 2) + i))
        g.beginPath()
        g.arc(x, y, r, 0, 7)
        g.fill()
      }
      g.globalAlpha = 1
    },
    /** on: 1 shines, 0 is out. */
    moon: (g, x, y, r = 0.3, on = 1) => {
      if (on > 0) for (const [k, a] of [[1.75, 0.16], [1.36, 0.26]]) {
        g.globalAlpha = a * on
        g.fillStyle = SUN
        g.beginPath()
        g.arc(x, y, r * k, 0, 7)
        g.fill()
        g.globalAlpha = 1
      }
      const c = blend('#8a8bab', '#ffd95a', on)
      oval(g, x, y, r, r, { fill: c, own: 1, seed: 120 })
      dots(g, round(x, y, r * 0.98, r * 0.98, 18), { color: blend('#5d5e82', '#f08a3c', on), from: [x + r * 0.8, y - r * 0.8], to: [x - r * 0.25, y + r * 0.25], size: 0.03 + r * 0.02, most: 0.6, alpha: 0.75, curved: true })
      for (const [a, b, q] of [[-0.35, 0.3, 0.2], [0.3, 0.42, 0.11], [0.1, -0.3, 0.16], [-0.42, -0.28, 0.09]]) oval(g, x + a * r, y + b * r, q * r, q * r * 0.86, { fill: null, w: 0.014, seed: 121 + Math.round(a * 10) })
    },
    sun: (g, x, y, r = 0.26, t = 0, on = 1) => {
      oval(g, x, y, r, r, { fill: blend('#8a8bab', RED, on), own: 0.8, seed: 125 })
      if (on > 0.5) for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 2 * PI + t * 0.06
        stroke(g, [[x + cos(a) * r * 1.25, y + sin(a) * r * 1.25], [x + cos(a) * r * (1.5 + 0.1 * (i % 2)), y + sin(a) * r * (1.5 + 0.1 * (i % 2))]], { w: 0.028, color: lit(RED, 0.8), seed: 126 + i })
      }
    },
    cloud: (g, x, y, k = 1) => put(g, x, y, 0, k, () => shape(g, [[-0.34, 0], [-0.38, 0.09], [-0.24, 0.14], [-0.17, 0.25], [0, 0.27], [0.1, 0.18], [0.24, 0.2], [0.36, 0.08], [0.32, 0]], { fill: PAPER, curved: true, seed: 130, w: 0.02 })),
    /** Soft hills in one flat colour. */
    hills: (g, y = 0.35, color = L().far, seed = 1, high = 0.22, line = INK) => {
      const pts = Array.from({ length: 25 }, (_, i) => [-FAR + (i / 24) * 2 * FAR, y + noise(i * 0.62, seed) * high])
      g.fillStyle = color
      g.beginPath()
      const soft = motion.curve(pts)
      soft.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)))
      g.lineTo(FAR, -4)
      g.lineTo(-FAR, -4)
      g.fill()
      if (line) stroke(g, soft, { w: 0.02, color: line, seed: 131 })
    },
    /** A row of houses, windows that go on and off. */
    town: (g, t, { color = L().far, seed = 1, high = 0.9, wide = 0.46, line = blend(INK, color, 0.35), glow = 0.5 } = {}) => {
      if (motion.isTall()) high *= 1.2 // a tall picture has tall houses
      for (let i = -13; i <= 13; i++) {
        const h = high * (0.55 + 0.6 * hash(i * 1.7 + seed))
        const x = i * wide
        const roof = hash(i * 2.9 + seed)
        const c = blend(color, hash(i + seed) > 0.5 ? INK : PAPER, 0.07)
        const w = wide * 0.985
        shape(g, roof > 0.6 ? [[x - w / 2, -1], [x + w / 2, -1], [x + w / 2, h], [x, h + 0.16], [x - w / 2, h]] : [[x - w / 2, -1], [x + w / 2, -1], [x + w / 2, h], [x - w / 2, h]], { fill: c, own: 1, line, w: 0.017, off: 0.6, seed: 140 + i })
        const rows = floor((h - 0.12) / 0.22)
        for (let r = 0; r < rows; r++) for (const n of [-1, 1]) {
          const id = i * 7 + r * 3 + n + seed * 11
          const on = hash(id + floor(t / 2.7 + hash(id) * 5) * 0.37) < glow
          g.fillStyle = on ? SUN : blend(c, INK, 0.28)
          g.globalAlpha = on ? 0.95 : 0.8
          g.fillRect(x + n * w * 0.23 - 0.04, h - 0.2 - r * 0.22, 0.08, 0.11)
          g.globalAlpha = 1
        }
      }
    },
    /** The ground to stand on: its own colour, an ink edge, dots under the edge, small marks. */
    ground: (g, { color = L().ground, marks = 'grass' } = {}) => {
      g.fillStyle = color
      g.fillRect(-9, -6, 18, 6)
      stroke(g, [[-FAR, 0], [-2.2, 0.004], [0.4, -0.003], [FAR, 0]], { w: 0.03, seed: 150 })
      dots(g, [[-3.4, -0.02], [3.4, -0.02], [3.4, -0.3], [-3.4, -0.3]], { from: [0, 0], to: [0, -0.3], size: 0.04, most: 0.5, alpha: 0.42 })
      if (marks === 'grass') for (let i = 0; i < 26; i++) {
        const x = (i - 13) * 0.29 + hash(i) * 0.2
        if (hash(i * 3.3) > 0.5) stroke(g, [[x, 0], [x - 0.02, 0.05]], { w: 0.016, seed: 151 + i })
        if (hash(i * 3.3) > 0.4) stroke(g, [[x + 0.02, 0], [x + 0.035, 0.042]], { w: 0.016, seed: 171 + i })
      }
      if (marks === 'grass') for (let i = 0; i < 34; i++) {
        const y = -0.34 - 1.1 * hash(i * 7.7)
        const [x, k] = [(hash(i * 2.3) - 0.5) * 5, 1 - y * 0.6]
        stroke(g, [[x - 0.035 * k, y + 0.03 * k], [x, y], [x + 0.03 * k, y + 0.045 * k]], { w: 0.015 * k, color: L().front, seed: 500 + i })
      }
      if (marks === 'stones') {
        // the road: a kerb, a lane mark, a lid
        g.fillStyle = blend(color, L().front, 0.55)
        g.fillRect(-9, -6.3, 18, 6)
        stroke(g, [[-FAR, -0.3], [FAR, -0.295]], { w: 0.026, seed: 188 })
        for (let i = -7; i <= 7; i++) shape(g, [[i * 0.95 - 0.27, -0.92], [i * 0.95 + 0.22, -0.92], [i * 0.95 + 0.26, -0.84], [i * 0.95 - 0.22, -0.84]], { fill: PAPER, w: 0.018, seed: 520 + i })
        oval(g, 0.62, -0.58, 0.17, 0.06, { fill: L().ground, own: 1, w: 0.02, seed: 540 })
        for (const k of [-0.07, 0, 0.07]) stroke(g, [[0.62 + k, -0.61], [0.62 + k, -0.55]], { w: 0.013, seed: 541 })
      }
      if (marks === 'stones') for (let i = -9; i < 9; i++) {
        const x = i * 0.42
        stroke(g, [[x, -0.02], [x * 1.12, -0.12]], { w: 0.014, seed: 190 + i })
      }
      if (marks === 'stones') stroke(g, [[-FAR, -0.125], [FAR, -0.12]], { w: 0.018, seed: 189 })
    },
    /** What is nearest to the lens, along the lower edge: two rows of tall blades with flowers. They fill the lower part of 9:16. */
    leaves: (g, t, y = -0.95, color = L().front) => {
      for (const [row, dy, k] of [[0, 0.16, 0.8], [1, -0.3, 1.25]]) {
        const c = row ? color : blend(color, L().ground, 0.45)
        for (let i = -26 / k; i <= 26 / k; i++) {
          const n = i * 1.7 + row * 31
          const x = (i * 0.17 + 0.12 * hash(n)) * k
          const h = (0.2 + 0.34 * hash(n * 1.9)) * k
          const lean = (hash(n * 2.7) - 0.5) * 0.3 * k + 0.035 * sin(t * 1.4 + x * 1.5)
          const w = 0.055 * k
          const pts = [[x - w, y + dy - 0.1], [x - w * 0.9 + lean * 0.35, y + dy + h * 0.5], [x + lean, y + dy + h], [x + w * 0.9 + lean * 0.3, y + dy + h * 0.45], [x + w, y + dy - 0.1]]
          if (hash(n * 4.1) > 0.86) {
            stroke(g, [[x, y + dy], [x + lean * 0.5, y + dy + h * 0.6], [x + lean, y + dy + h * 1.15]], { w: 0.018, curved: true, seed: 700 + n })
            oval(g, x + lean, y + dy + h * 1.2, 0.06 * k, 0.055 * k, { fill: hash(n * 6) > 0.5 ? RED : SUN, w: 0.018, seed: 701 })
            oval(g, x + lean, y + dy + h * 1.2, 0.02 * k, 0.018 * k, { fill: INK, line: false, own: 1, seed: 702 })
          } else shape(g, pts, { fill: c, own: 1, w: 0.017, seed: 600 + i, off: 0.4 })
        }
        g.fillStyle = c
        g.fillRect(-9, y + dy - 6, 18, 6)
      }
    },
    tree: (g, x, y = 0, h = 1.5, t = 0, color = TEAL) => {
      const s = sin(t * 0.9 + x * 3) * 0.018
      shape(g, [[x - 0.05 * h, y], [x + 0.05 * h, y], [x + 0.028 * h + s, y + h * 0.5], [x - 0.028 * h + s, y + h * 0.5]], { fill: WOOD, seed: 230, w: 0.021 })
      const pts = Array.from({ length: 18 }, (_, i) => {
        const a = (i / 18) * 2 * PI
        const r = (i % 2 ? 1.1 : 0.94) * (1 + 0.08 * hash(i + floor(x * 7)))
        return [x + s * 2.4 + cos(a) * 0.26 * h * r, y + h * 0.72 + sin(a) * 0.28 * h * r]
      })
      shape(g, pts, { fill: color, curved: true, seed: 231 })
      dots(g, pts, { from: [x + 0.2 * h, y + h * 0.45], to: [x - 0.05, y + h * 0.8], size: 0.045, most: 0.55, alpha: 0.4, curved: true })
    },
    bush: (g, x, y = 0, w = 0.5, color = TEAL) => shape(g, [[x - w / 2, y], [x - w * 0.52, y + w * 0.2], [x - w * 0.3, y + w * 0.34], [x - w * 0.12, y + w * 0.46], [x + w * 0.12, y + w * 0.4], [x + w * 0.32, y + w * 0.36], [x + w * 0.52, y + w * 0.16], [x + w / 2, y]], { fill: color, curved: true, seed: 240, w: 0.021 }),
    lamppost: (g, x, y = 0, h = 1.75, on = 1) => {
      if (on) {
        g.globalAlpha = 0.2 * on
        g.fillStyle = SUN
        g.beginPath()
        g.moveTo(x + 0.2, y + h - 0.04)
        g.lineTo(x + 0.62, y)
        g.lineTo(x - 0.2, y)
        g.fill()
        g.globalAlpha = 1
      }
      stroke(g, [[x, y], [x, y + h * 0.9], [x + 0.05, y + h], [x + 0.2, y + h]], { w: 0.036, seed: 250 })
      box(g, x, y, 0.11, 0.08, { fill: '#7f86a8', seed: 251, w: 0.02 })
      shape(g, [[x + 0.12, y + h], [x + 0.28, y + h], [x + 0.25, y + h - 0.075], [x + 0.15, y + h - 0.075]], { fill: on ? SUN : '#8a8bab', own: on, seed: 252, w: 0.02 })
    },
    bench: (g, x, y = 0, w = 0.8, color = WOOD) => {
      for (const n of [-1, 1]) stroke(g, [[x + n * w * 0.4, y], [x + n * w * 0.4, y + 0.52]], { w: 0.03, seed: 260 + n })
      for (const k of [0.36, 0.46]) box(g, x, y + k, w, 0.07, { fill: color, seed: 262 + k * 10, w: 0.019 })
      box(g, x, y + 0.2, w * 1.04, 0.045, { fill: color, seed: 268, w: 0.019 })
    },
    fence: (g, x0, x1, y = 0, h = 0.34, color = PAPER) => {
      for (const k of [0.3, 0.68]) stroke(g, [[x0, y + h * k], [x1, y + h * k]], { w: 0.03, seed: 270 })
      for (let x = x0 + 0.06; x < x1; x += 0.17) shape(g, [[x - 0.045, y], [x + 0.045, y], [x + 0.045, y + h * 0.88], [x, y + h], [x - 0.045, y + h * 0.88]], { fill: color, w: 0.017, seed: 271 + Math.round(x * 6) })
    },
    /** A ladder that stands at x, from y0 to y1; rungs 0.14 apart, as the act `climb` needs them. */
    ladder: (g, x, y0, y1, w = 0.15) => {
      for (const n of [-1, 1]) stroke(g, [[x + (n * w) / 2, y0], [x + (n * w) / 2, y1]], { w: 0.03, color: blend(WOOD, INK, 0.35), seed: 280 + n })
      for (let y = y0 + 0.07; y < y1; y += 0.14) stroke(g, [[x - w / 2, y], [x + w / 2, y]], { w: 0.022, color: blend(WOOD, INK, 0.35), seed: 282 })
    },
    /** A shop front, w wide: a sign, a striped awning, a lit window, an open door at its right. */
    shop: (g, x, t, { text = 'SHOP', color = TEAL, awning = RED, w = motion.isNarrow() ? 1.3 : 1.7, h = 1.5, on = 1, inside } = {}) => {
      box(g, x, 0, w, h, { fill: color, seed: 290 })
      const glow = blend('#5a5b7a', '#ffe08a', on)
      box(g, x - w * 0.17, 0.3, w * 0.52, 0.56, { fill: glow, own: on, seed: 291, off: 0 })
      if (inside) {
        g.save()
        g.beginPath()
        g.rect(x - w * 0.43, 0.3, w * 0.52, 0.56)
        g.clip()
        inside(x - w * 0.17, 0.3, w * 0.52)
        g.restore()
      }
      box(g, x + w * 0.31, 0, w * 0.24, 0.88, { fill: glow, own: on, seed: 292, off: 0 })
      stroke(g, [[x + w * 0.225, 0.42], [x + w * 0.225, 0.48]], { w: 0.026, seed: 293 })
      const n = 8
      for (let i = 0; i < n; i++) {
        const [a, b] = [x - w * 0.52 + (i / n) * w * 1.04, x - w * 0.52 + ((i + 1) / n) * w * 1.04]
        const sway = 0.012 * sin(t * 1.7 + i * 0.7)
        shape(g, [[a, h * 0.74], [b, h * 0.74], [b, h * 0.6 + sway], [(a + b) / 2, h * 0.565 + sway], [a, h * 0.6 + sway]], { fill: i % 2 ? PAPER : awning, seed: 294 + i, w: 0.019, off: 0.5 })
      }
      // the sign. In 9:16 it is thin and high: under the told line in a wide shot, above it, still whole, when two people fill the picture
      const [low, tall] = motion.isTall() ? [1.24, 0.19] : [h * 0.78, 0.24]
      box(g, x, low, w * 0.74, tall, { fill: PAPER, seed: 305 })
      letters(g, text, x, low + tall / 2, tall * 0.71, INK, w * 0.66)
    },
    // indoors
    wall: (g, color = '#f3a9a0', floorColor = '#a85f49') => {
      g.fillStyle = lit(color)
      g.fillRect(-9, 0, 18, 9)
      for (let i = -14; i <= 14; i++) dots(g, [[i * 0.42 - 0.03, 0.16], [i * 0.42 + 0.03, 0.16], [i * 0.42 + 0.03, 4], [i * 0.42 - 0.03, 4]], { from: [0, -9], to: [0, 99], size: 0.06, most: 0.24, alpha: 0.3 })
      g.fillStyle = lit(floorColor)
      g.fillRect(-9, -6, 18, 6)
      box(g, 0, 0, 13, 0.09, { fill: PAPER, w: 0.02, seed: 310 })
      dots(g, [[-3.4, -0.02], [3.4, -0.02], [3.4, -0.34], [-3.4, -0.34]], { from: [0, 0], to: [0, -0.34], size: 0.04, most: 0.5, alpha: 0.4 })
      for (let i = 1; i < 6; i++) stroke(g, [[-FAR, -0.1 * i ** 1.45], [FAR, -0.1 * i ** 1.45]], { w: 0.012, color: blend(INK, floorColor, 0.35), seed: 311 + i })
    },
    /** A rug before the cast, on the floor of a room; it fills the lower part of 9:16. */
    rug: (g, x = 0, color = RED, y = motion.isTall() ? -0.7 : -0.92) => {
      oval(g, x, y, 1.0, 0.36, { fill: color, seed: 530 })
      oval(g, x, y, 0.84, 0.28, { fill: PAPER, seed: 531, w: 0.018 })
      oval(g, x, y, 0.72, 0.225, { fill: color, seed: 532, w: 0.018 })
      dots(g, round(x, y, 0.7, 0.21, 20), { color: PAPER, from: [x - 0.6, y - 0.18], to: [x + 0.5, y + 0.17], size: 0.07, most: 0.5, alpha: 0.7, curved: true })
    },
    /** A window whose view is drawn by `view`, in the picture's own place: give it cam.layer(...). */
    window: (g, x, y, w, h, view) => {
      g.save()
      g.beginPath()
      g.rect(x - w / 2, y, w, h)
      g.clip()
      view?.()
      g.restore()
      box(g, x, y, w, h, { fill: null, w: 0.045, seed: 320 })
      box(g, x, y, w, h, { fill: null, w: 0.02, line: PAPER, seed: 321 })
      stroke(g, [[x, y], [x, y + h]], { w: 0.03, seed: 322 })
      stroke(g, [[x - w / 2, y + h * 0.52], [x + w / 2, y + h * 0.52]], { w: 0.03, seed: 323 })
      box(g, x, y - 0.06, w * 1.12, 0.06, { fill: PAPER, w: 0.02, seed: 324 })
    },
    curtain: (g, x, y, w, h, t, color = RED) => {
      const s = 0.014 * sin(t * 1.1 + x)
      shape(g, [[x - w / 2, y + h], [x + w / 2, y + h], [x + w * 0.3 + s, y + h * 0.4], [x + w * 0.5 + s * 2, y], [x - w * 0.5 + s * 2, y], [x - w * 0.36 + s, y + h * 0.5]], { fill: color, seed: 330, w: 0.021 })
      for (const k of [-0.18, 0.12]) stroke(g, [[x + k * w, y + h], [x + k * w * 0.8 + s, y + 0.05]], { w: 0.013, seed: 331 })
    },
    /** A desk; its top is 0.42 high, so `type` at [x, 0.45]. */
    desk: (g, x, w = 0.8, color = WOOD) => {
      for (const n of [-1, 1]) stroke(g, [[x + n * w * 0.42, 0.4], [x + n * w * 0.44, 0]], { w: 0.034, seed: 340 + n })
      box(g, x + w * 0.22, 0.2, w * 0.34, 0.2, { fill: blend(color, INK, 0.12), seed: 342, w: 0.019 })
      oval(g, x + w * 0.22, 0.3, 0.014, 0.014, { fill: SUN, w: 0.012, seed: 343 })
      box(g, x, 0.38, w, 0.045, { fill: color, seed: 344, w: 0.021 })
    },
    /** An open laptop seen from the side, d: the way its user looks. */
    laptop: (g, x, y, d = 1, on = 1) => {
      if (on) {
        g.globalAlpha = 0.3
        g.fillStyle = '#c9f3ff'
        g.beginPath()
        g.moveTo(x + d * 0.14, y + 0.03)
        g.lineTo(x + d * 0.2, y + 0.24)
        g.lineTo(x - d * 0.34, y + 0.5)
        g.lineTo(x - d * 0.34, y + 0.06)
        g.fill()
        g.globalAlpha = 1
      }
      shape(g, [[x - 0.13, y], [x + 0.13, y], [x + 0.13, y + 0.022], [x - 0.13, y + 0.022]], { fill: '#c9cfe0', w: 0.017, seed: 350 })
      shape(g, [[x + d * 0.12, y + 0.02], [x + d * 0.15, y + 0.02], [x + d * 0.21, y + 0.24], [x + d * 0.18, y + 0.245]], { fill: '#c9cfe0', w: 0.017, seed: 351 })
    },
    /** A chair whose seat is 0.24 high, for `sit` at its x. d: the way who sits there looks. */
    chair: (g, x, d = 1, color = TEAL) => {
      for (const n of [-1, 1]) stroke(g, [[x + n * 0.1, 0.22], [x + n * 0.12, 0]], { w: 0.026, seed: 360 + n })
      box(g, x, 0.2, 0.27, 0.04, { fill: color, w: 0.019, seed: 362 })
      shape(g, [[x - d * 0.12, 0.23], [x - d * 0.155, 0.62], [x - d * 0.115, 0.62], [x - d * 0.08, 0.23]], { fill: color, w: 0.019, seed: 363 })
    },
    bed: (g, x, w = 1.2, color = RED) => {
      box(g, x - w / 2, 0, 0.07, 0.62, { fill: WOOD, seed: 370 })
      box(g, x, 0.12, w, 0.17, { fill: PAPER, seed: 371 })
      shape(g, [[x - w * 0.46, 0.29], [x - w * 0.2, 0.29], [x - w * 0.21, 0.4], [x - w * 0.44, 0.41]], { fill: PAPER, curved: true, seed: 372, w: 0.02 })
      shape(g, [[x - w * 0.2, 0.31], [x + w * 0.5, 0.31], [x + w * 0.51, 0.07], [x - w * 0.16, 0.09]], { fill: color, seed: 373 })
      stroke(g, [[x + w * 0.47, 0.08], [x + w * 0.47, 0]], { w: 0.035, seed: 374 })
    },
    shelf: (g, x, y, w = 0.6, seed = 1) => {
      let at = x - w / 2 + 0.03
      for (let i = 0; at < x + w / 2 - 0.09; i++) {
        const [bw, bh] = [0.045 + 0.04 * hash(i + seed), 0.15 + 0.1 * hash(i * 2.3 + seed)]
        box(g, at + bw / 2, y + 0.03, bw, bh, { fill: [RED, TEAL, SUN, PAPER, PINK][floor(hash(i * 5.1 + seed) * 5)], w: 0.015, seed: 380 + i })
        at += bw + (hash(i * 7.7 + seed) > 0.75 ? 0.09 : 0.004)
      }
      box(g, x, y, w, 0.035, { fill: WOOD, w: 0.019, seed: 395 })
    },
    /** A lamp that hangs from the ceiling; on: how bright. */
    lamp: (g, x, y, on = 1, t = 0, color = TEAL) => {
      const s = 0.02 * sin(t * 1.4)
      stroke(g, [[x, y + 4], [x + s, y]], { w: 0.016, seed: 400 })
      if (on) {
        g.globalAlpha = 0.18 * on
        g.fillStyle = SUN
        g.beginPath()
        g.moveTo(x - 0.1, y - 0.1)
        g.lineTo(x + 0.1, y - 0.1)
        g.lineTo(x + 0.8, -0.02)
        g.lineTo(x - 0.8, -0.02)
        g.fill()
        g.globalAlpha = 1
      }
      oval(g, x + s, y - 0.12, 0.045, 0.045, { fill: on > 0.5 ? SUN : '#8a8bab', own: on, w: 0.016, seed: 401 })
      shape(g, [[x + s - 0.06, y + 0.02], [x + s + 0.06, y + 0.02], [x + s + 0.17, y - 0.11], [x + s - 0.17, y - 0.11]], { fill: color, w: 0.021, seed: 402 })
    },
    picture: (g, x, y, w = 0.3, h = 0.24, color = SKY) => {
      box(g, x, y, w, h, { fill: PAPER, seed: 410 })
      box(g, x, y + h * 0.16, w * 0.74, h * 0.68, { fill: color, w: 0.014, seed: 411 })
      stroke(g, [[x - w * 0.36, y + h * 0.3], [x - w * 0.1, y + h * 0.56], [x + w * 0.06, y + h * 0.36], [x + w * 0.2, y + h * 0.5], [x + w * 0.36, y + h * 0.26]], { w: 0.014, seed: 412 })
    },
    plant: (g, x, y = 0, h = 0.6, t = 0) => {
      for (const n of [-2, -1, 0, 1, 2]) {
        const s = 0.012 * sin(t * 1.2 + n)
        const [ex, ey] = [x + n * 0.1 * h + s, y + h * (1 - 0.13 * abs(n))]
        shape(g, [[x, y + h * 0.3], [mix(x, ex, 0.5) - 0.045 * h, y + h * 0.62], [ex, ey], [mix(x, ex, 0.55) + 0.045 * h, y + h * 0.58]], { fill: TEAL, curved: true, w: 0.017, seed: 420 + n })
      }
      shape(g, [[x - 0.13 * h, y], [x + 0.13 * h, y], [x + 0.18 * h, y + h * 0.33], [x - 0.18 * h, y + h * 0.33]], { fill: RED, w: 0.021, seed: 426 })
    },
    counter: (g, x, w = 1.2, h = 0.46, color = TEAL) => {
      box(g, x, 0, w, h, { fill: color, seed: 430 })
      for (let i = 1; i < 5; i++) stroke(g, [[x - w / 2 + (i * w) / 5, 0.03], [x - w / 2 + (i * w) / 5, h - 0.04]], { w: 0.013, seed: 431 + i })
      box(g, x, h - 0.02, w * 1.06, 0.055, { fill: PAPER, seed: 436, w: 0.021 })
    },
  }

  // ---- people far away: the same rig in one flat colour, no faces, always on their way ----
  /** at: [x, ...] where each is at t 0, in place of n by chance; under 0 speed they go left. */
  const crowd = (g, t, { y = 0, at, n = at?.length ?? 3, size = 0.62, wide = 2.6, seed = 1, speed = 0.17 } = {}) => {
    for (let i = 0; i < n; i++) {
      const s = hash(i * 3.7 + seed)
      const d = at ? 1 : hash(i * 9.1 + seed) > 0.45 ? 1 : -1
      const long = 40
      const start = at ? at[i] : (s - 0.5) * 2 * wide
      const h = size * (0.86 + 0.24 * hash(i * 5.3 + seed))
      const part = { id: `far${i}`, lane: 'layout', from: -8, on: true, back: true, shadow: false, facing: d < 0 ? 'left' : 'right', ...motion.at(start - d * speed * 8, y, 0.4, h), color: RED, wear: [{ hat: 'brim', top: 'coat' }, { top: 'dress', hair: 'bun' }, { hat: 'cap', top: 'shirt' }, { top: 'coat' }][(i + seed) % 4], acts: [['walk', 0, long, { to: start - d * speed * 8 + d * speed * long }]] }
      motion.people(g, t, { [part.id]: part })
    }
  }

  // ---- whole places: what is behind the cast, the cast, what is before it ----
  const PLACES = {
    street: {
      back(g, t, cam, o) {
        cam.layer(g, 0.05, () => { SET.sky(g); if (o.stars) SET.stars(g, t, o.stars) })
        cam.layer(g, 0.12, () => o.sky?.())
        cam.layer(g, 0.35, () => SET.town(g, t, { color: L().far, seed: 2, high: 1.15, glow: o.glow ?? 0.4 }))
        cam.layer(g, 0.6, () => {
          SET.town(g, t, { color: L().mid, seed: 6, high: 0.72, wide: 0.6, glow: o.glow ?? 0.4 })
          crowd(g, t, { y: 0.02, at: o.crowdAt, n: o.crowdAt?.length ?? o.crowd ?? 3, size: 0.6 })
        })
        cam.layer(g, 1, () => {
          SET.ground(g, { marks: 'stones' })
          if (o.shop) SET.shop(g, o.shopAt ?? 0.75, t, { text: o.shop, on: o.lamps ?? 1, ...o.front })
          SET.lamppost(g, o.lampAt ?? -1.02, 0, motion.isTall() ? 1.2 : 1.75, o.lamps ?? 1) // in 9:16 its lamp is under the day leaf
        })
      },
      front(g, t, cam) { cam.layer(g, 1.45, () => { SET.lamppost(g, 2.5, -0.9, 2.6, 0); SET.leaves(g, t, -1.3) }) },
    },
    park: {
      back(g, t, cam, o) {
        cam.layer(g, 0.05, () => { SET.sky(g); if (o.stars) SET.stars(g, t, o.stars) })
        cam.layer(g, 0.12, () => (o.sky ? o.sky() : SET.sun(g, motion.isTall() ? 0.1 : 0.55, motion.isTall() ? 1.04 : motion.top() - 0.42, 0.2, t)))
        cam.layer(g, 0.2, () => { for (const [x, y, k] of [[-1.4, motion.top() - 0.3, 0.9], [0.9, 1.05, 0.6], [2.6, 1.3, 1]]) SET.cloud(g, x + ((t * 0.02 * k) % 4), y, k) })
        cam.layer(g, 0.35, () => { SET.town(g, t, { color: blend(L().far, L().low, 0.35), seed: 4, high: 0.78, wide: 0.3, glow: 0.15 }); SET.hills(g, 0.42, L().far, 3) })
        cam.layer(g, 0.6, () => {
          SET.hills(g, 0.14, L().mid, 8, 0.1)
          for (const [x, h] of [[-2.7, 1.1], [-1.35, 0.95], [-0.45, 0.8], [0.7, 1.05], [1.8, 0.9], [2.9, 1.15]]) SET.tree(g, x, 0.08, h, t, blend(TEAL, L().mid, 0.4))
          crowd(g, t, { y: 0.03, at: o.crowdAt, n: o.crowdAt?.length ?? o.crowd ?? 2, size: 0.56, seed: 3 })
        })
        cam.layer(g, 1, () => {
          SET.ground(g)
          SET.tree(g, o.treeAt ?? -1.35, 0, 1.75, t)
          if (o.bench !== false) SET.bench(g, o.benchAt ?? 1.0)
        })
      },
      front(g, t, cam) { cam.layer(g, 1.45, () => SET.leaves(g, t)) },
    },
    hill: {
      back(g, t, cam, o) {
        cam.layer(g, 0.05, () => { SET.sky(g); if (o.stars) SET.stars(g, t, o.stars) })
        cam.layer(g, 0.12, () => o.sky?.())
        cam.layer(g, 0.35, () => { SET.town(g, t, { color: blend(L().far, L().low, 0.2), seed: 9, high: 0.62, wide: 0.24, glow: o.glow ?? 0.5 }); SET.hills(g, 0.28, L().far, 5, 0.14) })
        cam.layer(g, 0.6, () => SET.hills(g, 0.1, L().mid, 12, 0.12))
        cam.layer(g, 1, () => { SET.ground(g); SET.bush(g, -1.25, 0, 0.5); SET.fence(g, 1.1, 2.6) })
      },
      front(g, t, cam) { cam.layer(g, 1.45, () => SET.leaves(g, t)) },
    },
    bedroom: {
      back(g, t, cam, o) {
        cam.layer(g, 1, () => {
          SET.wall(g, o.wall ?? '#e98f8a', o.floor ?? '#9a5548')
          const low = motion.isTall() ? 0.16 : 0 // all of the window is under the told line
          const [x, y] = [o.windowAt ?? 0.62, 0.72 - low]
          SET.window(g, x, y, 0.78, 0.78 - low / 4, () => {
            cam.layer(g, 0.05, () => { SET.sky(g); if (o.stars) SET.stars(g, t, o.stars) })
            cam.layer(g, 0.2, () => o.sky?.())
            cam.layer(g, 0.35, () => { SET.town(g, t, { color: L().far, seed: 4, high: 0.8, wide: 0.3, glow: o.glow ?? 0.3 }) })
          })
          SET.curtain(g, x - 0.47, y - 0.16, 0.2, 1.04, t)
          SET.curtain(g, x + 0.47, y - 0.16, 0.2, 1.04, t)
          SET.shelf(g, -0.72, 1.22 - low, 0.62, 3)
          SET.picture(g, -0.2, 1.28 - low * 1.6, 0.24, 0.2)
          SET.bed(g, o.bedAt ?? -1.5)
          SET.plant(g, 1.62, 0, 0.7, t)
          SET.picture(g, 1.75, 1.1)
          SET.shelf(g, -1.75, 1.0, 0.5, 8)
          SET.rug(g, 0.1)
          for (const n of [0, 1]) shape(g, [[-0.62 + n * 0.17, -0.44], [-0.5 + n * 0.17, -0.44], [-0.48 + n * 0.17, -0.38], [-0.54 + n * 0.17, -0.34], [-0.62 + n * 0.17, -0.36]], { fill: SUN, curved: true, w: 0.017, seed: 535 + n }) // slippers
        })
      },
      front(g, t, cam) { cam.layer(g, 1.4, () => { SET.plant(g, -1.0, -1.75, 1.15, t); SET.plant(g, 1.05, -1.9, 1.0, t + 2) }) },
    },
    office: {
      back(g, t, cam, o) {
        cam.layer(g, 1, () => {
          SET.wall(g, o.wall ?? '#9fd6cf', o.floor ?? '#4d6f8e')
          for (const x of [-1.5, 0, 1.5]) SET.window(g, x, 0.7, 1.1, 0.72, () => {
            cam.layer(g, 0.05, () => SET.sky(g))
            cam.layer(g, 0.3, () => SET.town(g, t, { color: L().far, seed: 7, high: 1.15, wide: 0.34 }))
          })
          SET.lamp(g, -0.75, 1.62, 1, t)
          SET.lamp(g, 0.75, 1.62, 1, t + 1)
          SET.plant(g, 1.75, 0, 0.75, t)
          SET.rug(g, 0, SUN)
        })
        cam.layer(g, 0.86, () => crowd(g, t, { y: 0.01, n: o.crowd ?? 0, size: 0.72, seed: 5, speed: 0.13 }))
      },
      front(g, t, cam) { cam.layer(g, 1.4, () => { SET.plant(g, -1.0, -1.8, 1.1, t); SET.plant(g, 1.05, -1.95, 1.0, t + 2) }) },
    },
    shop: {
      back(g, t, cam, o) {
        cam.layer(g, 1, () => {
          SET.wall(g, o.wall ?? '#ffd27a', o.floor ?? '#8c4a5a')
          for (const y of [0.72, 1.06, 1.4]) for (const x of [-1.9, -1.15, 1.15, 1.9]) SET.shelf(g, x, y, 0.68, x * 3 + y)
          SET.window(g, 0, 0.72, 0.9, 0.72, () => {
            cam.layer(g, 0.05, () => SET.sky(g))
            cam.layer(g, 0.5, () => { SET.town(g, t, { color: L().far, seed: 3, high: 0.85 }); crowd(g, t, { y: 0.55, n: 2, size: 0.62, seed: 2 }) })
          })
          SET.rug(g, 0, TEAL)
          SET.lamp(g, 0.55, 1.66, 1, t)
          SET.lamp(g, -0.55, 1.66, 1, t + 1)
        })
      },
      front(g, t, cam) { cam.layer(g, 1.4, () => { SET.plant(g, 1.0, -1.85, 1.1, t); SET.plant(g, -1.05, -1.95, 0.9, t + 2) }) },
    },
  }
  /** A whole place. o: what differs, see style.md. cast: draws the people and what stands among them, at depth 1. */
  const place = (g, t, cam, name, given, cast) => {
    const o = { ...given, ...(motion.isNarrow() ? given.narrow : null), ...(motion.isTall() ? given.tall : null) }
    const p = PLACES[name]
    if (!p) throw new Error(`There is no place "${name}". There are: ${Object.keys(PLACES).join(', ')}. Any other: cam.layer, see style.md`)
    p.back(g, t, cam, o)
    cam.layer(g, 1, cast)
    p.front(g, t, cam, o)
  }

  Object.assign(motion, { PROPS, SET, PLACES, place, thing, crowd, C: { RED, SUN, TEAL, WOOD, PINK, SKY, INK, PAPER } })
})()
