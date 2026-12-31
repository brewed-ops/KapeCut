// The two on stage: round white heads with one heavy side, soft shade, short bodies, thin arms with light gloves. MIT, see LICENSE.txt.
// Loaded before motion.js. Units: 1280x720 when the picture lies, 720x1280 when it stands.
const cast = (() => {
  const { sin, cos, PI, hypot, min, max, sqrt } = Math
  const K = '#241a22'
  const clamp = (v, a = 0, b = 1) => min(b, max(a, v))
  /** 0 before x, 1 after y, soft at both ends. */
  const e = (t, x, y) => ((t = clamp((t - x) / (y - x))), t * t * (3 - 2 * t))
  const mix = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => mix(v, b[i], k)) : a + k * (b - a))
  /** A row of moments [[t, value], ...], soft at each of them. */
  const keys = (t, ...rows) => {
    if (t <= rows[0][0]) return rows[0][1]
    for (let i = 1; i < rows.length; i++) if (t <= rows[i][0]) return mix(rows[i - 1][1], rows[i][1], e(t, rows[i - 1][0], rows[i][0]))
    return rows.at(-1)[1]
  }
  /** A row of moments that change at once: faces. */
  const held = (t, ...rows) => rows.findLast((r) => t >= r[0])?.[1] ?? rows[0][1]

  let g
  const poly = (p, close = true) => {
    const s = new Path2D()
    s.moveTo(...p[0])
    for (const v of p.slice(1)) v.length === 2 ? s.lineTo(...v) : v.length === 4 ? s.quadraticCurveTo(...v) : s.bezierCurveTo(...v)
    if (close) s.closePath()
    return s
  }
  const oval = (x, y, w, h, r = 0) => { const s = new Path2D(); s.ellipse(x, y, max(0, w), max(0, h), r, 0, 2 * PI); return s }
  const a = {
    get g() { return g },
    use(context) { g = context },
    draw(s, c, w = 0, k = K) { if (c) { g.fillStyle = c; g.fill(s) } if (w) { g.strokeStyle = k; g.lineWidth = w; g.stroke(s) } return s },
    /** A closed shape: two numbers go straight there, four or six in a curve. */
    f: (p, c, w = 5, k = K) => a.draw(poly(p), c, w, k),
    l: (p, w = 5, k = K) => a.draw(poly(p, false), null, w, k),
    o: (x, y, u, v, c, w = 0, k = K, r = 0) => a.draw(oval(x, y, u, v, r), c, w, k),
    b(x, y, u, v, c, w = 0, r = 0, k = K) { const s = new Path2D(); s.roundRect(x, y, u, v, r); return a.draw(s, c, w, k) },
    at(x, y, k, r, draw, d = 1) { g.save(); g.translate(x, y); g.scale(d * k, k); g.rotate(r); draw(); g.restore() },
    clip(s, draw) { g.save(); g.clip(s); draw(); g.restore() },
    grad(x, y, u, v, ...stops) { const q = g.createLinearGradient(x, y, u, v); stops.forEach((c, i) => q.addColorStop(i / (stops.length - 1), c)); return q },
    ball(x, y, r, ...stops) { const q = g.createRadialGradient(x, y, 0, x, y, r); stops.forEach((c, i) => q.addColorStop(i / (stops.length - 1), c)); return q },
  }

  // ---- faces ----
  const EYES = {
    dot: (x) => a.o(x, 0, 10, 14, K),
    lid: (x) => { a.f([[x - 18, -8], [x + 18, -8], [x + 12, -3], [x + 10, 18, x, 18], [x - 10, 18, x - 11, -3]], K, 0); a.l([[x - 24, -9], [x, -15, x + 24, -6]], 7) },
    round: (x, [u, v]) => { a.o(x, 0, 27, 28, '#fffdf8', 5); a.o(x + 11 * u, 11 * v, 9, 10, K) },
    laugh: (x) => a.l([[x - 21, 7], [x, -17, x + 21, 5]], 8),
    shut: (x) => a.l([[x - 20, 2], [x, 8, x + 20, 2]], 7),
    squeeze: (x, l, i) => a.l([[x - 14 * i, -13], [x + 13 * i, 0], [x - 14 * i, 13]], 7),
  }
  const MOUTHS = {
    grin: () => { const s = poly([[-37, -8], [0, 0, 41, -11], [33, 25, 4, 25], [-24, 24, -37, -8]]); a.draw(s, '#fffdf8', 5) },
    smirk: () => a.f([[-24, -4], [2, 2, 27, -12], [17, 17, -2, 14], [-15, 13, -24, -4]], K, 2),
    flat: () => a.o(0, 0, 11, 7, K),
    down: () => a.f([[-22, 8], [-4, -14, 19, -7], [4, 0, -4, 7], [-13, 13, -22, 8]], K, 2),
    oh: () => a.o(0, 5, 12, 15, K),
    teeth: () => { a.b(-31, -13, 62, 27, '#fffdf8', 5, 9); for (const x of [-15, 0, 15]) a.l([[x, -12], [x, 13]], 3.4); a.l([[-30, 0], [30, 0]], 3.4) },
  }
  /** eyes: dot, lid, round, laugh, shut, squeeze; mouth: grin, smirk, flat, down, oh, teeth; look: [x, y], -1 to 1; brow: -1 worried to 1 cross. */
  const face = ({ eyes = 'lid', mouth = 'flat', look = [0.4, 0], brow = 0, blink = false }) => {
    const x = 22 * look[0]
    const y = 12 * look[1]
    a.at(x, y, 1, 0, () => {
      for (const i of [-1, 1]) {
        const u = 43 * i
        ;(blink ? EYES.shut : EYES[eyes])(u, look, i)
        const h = eyes === 'round' ? -49 : -40
        a.f([[u - 26, h + 5 - 7 * brow * i], [u - 5, h - 13 - 3 * brow * i, u + 26, h + 5 + 9 * brow * i], [u + 2, h - 1, u - 26, h + 5 - 7 * brow * i]], K, 3)
      }
      a.at(8, 58, 1, 0, MOUTHS[mouth])
    })
  }

  // ---- hats and hair ----
  const fringe = () => {
    a.f([[-128, -58], [-140, -92, -98, -122], [0, -146, 98, -122], [146, -92, 140, -44], [70, -66, 0, -66], [-70, -66, -128, -58]], '#6b4027', 6)
    a.l([[-116, -80], [0, -104, 126, -74]], 3, '#a86a34')
  }
  const topHat = (low = 0) => {
    a.o(0, -118 + low, 178, 24, '#15152d', 5)
    a.f([[-108, -300 + low], [-98, -200 + low, -98, -130 + low], [0, -108 + low, 98, -130 + low], [98, -200 + low, 108, -300 + low]], a.grad(-108, 0, 108, 0, '#25284d', '#30345f', '#1a1b38'), 6)
    a.f([[-101, -190 + low], [0, -168 + low, 101, -190 + low], [98, -130 + low], [0, -108 + low, -98, -130 + low]], '#d9203b', 4)
    a.o(-20, -152 + low, 24, 24, '#7d3f22', 4)
    a.o(0, -300 + low, 108, 20, '#4a4a70', 5)
  }
  const bun = () => {
    a.o(-90, -146, 58, 56, '#5a3a29', 7)
    a.f([[-151, 6], [-164, -80, -90, -142], [0, -190, 92, -136], [168, -86, 150, 6], [112, -28, 42, -90], [-30, -10, -151, 6]], a.grad(0, -150, 0, 10, '#7a4f34', '#5d3a28'), 7)
    a.l([[-148, -64], [-70, -160, 88, -141]], 13, '#8b7412')
    a.l([[-148, -66], [-70, -162, 88, -143]], 9, '#e6cd35')
  }

  // ---- bodies: from the neck at 0, 0 down to 262 ----
  const BODY = [[-66, 6], [-50, -8, 50, -8, 66, 6], [92, 90, 90, 226], [88, 262, 50, 264], [0, 270, -52, 264], [-90, 260, -92, 226], [-92, 90, -66, 6]]
  const bodyShade = () => a.f(BODY, a.grad(-92, 0, 92, 0, '#1c0f2400', '#1c0f2400', '#1c0f2410', '#1c0f24c8'), 0)
  const suit = {
    /** Purple with a woven pattern and a belt. */
    showman() {
      const s = poly(BODY)
      a.draw(s, '#7b4a96')
      a.clip(s, () => {
        for (let i = -12; i < 14; i++) for (const d of [-1, 1]) a.l([[i * 21, -10], [i * 21 + d * 190, 270]], 2.4, '#9a6cb260')
        a.f([[-70, -10], [70, -10], [52, 22], [2, 46], [-52, 20]], '#efe6cf', 4)
        a.b(-100, 160, 200, 36, '#8a4d23', 5)
        a.l([[-96, 169], [96, 169]], 3, '#c98544')
        a.b(-39, 157, 60, 42, '#d8a83a', 5, 4)
        a.b(-27, 168, 36, 20, '#7a431f', 4, 2)
        bodyShade()
        a.l([[-62, 46], [-72, 80, -73, 128]], 9, '#ffffff8a')
      })
      a.draw(s, null, 7)
    },
    /** An orange waistcoat, a red scarf, six brass buttons. */
    helper() {
      const s = poly(BODY)
      a.draw(s, a.grad(-90, 0, 90, 0, '#d67d2b', '#e08a33', '#c06a22'))
      a.clip(s, () => {
        a.f([[-76, -12], [76, -12], [50, 30], [6, 74], [-44, 30]], '#efe6cf', 4)
        a.f([[-32, 28], [42, 28], [8, 88]], '#cf2030', 4)
        a.l([[6, 88], [2, 180, 8, 268]], 4)
        for (const y of [92, 140, 188]) for (const x of [-34, 40]) a.o(x, y, 9.4, 9.4, '#f0c844', 4)
        bodyShade()
        a.l([[-66, 58], [-76, 96, -76, 146]], 9, '#ffe7bda8')
      })
      a.draw(s, null, 7)
    },
  }
  const PEOPLE = { showman: { suit: 'showman', top: (low) => { fringe(); topHat(low) } }, helper: { suit: 'helper', top: bun } }

  /** A wand, held at 0, 0, pointing up. glow: 0 to 1. */
  const wand = (glow = 1) => {
    a.b(-13, -262, 26, 316, '#7a3d1f', 4)
    a.b(-13, -262, 8, 316, '#9a5630', 0)
    a.b(-13, -262, 26, 46, '#fffaf0', 4)
    a.b(-13, -84, 26, 48, '#d9203b', 4)
    if (glow > 0) a.o(0, -276, 52 * glow, 52 * glow, a.ball(0, -276, 52 * glow, '#fff27a88', '#fff27a00'))
    a.o(0, -276, 24, 24, '#fbf052', 3, '#b7a52a')
  }
  const GRIP = 0.62 // the wand is drawn at this part of the person's size
  const limb = (from, to, way, c = K) => {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
    const d = max(1, hypot(dx, dy))
    const h = way * sqrt(max(400, 128 ** 2 - (d * d) / 4)) * 0.92
    a.l([from, [from[0] + dx * 0.32 - (dy / d) * h, from[1] + dy * 0.32 + (dx / d) * h, from[0] + dx * 0.72 - (dy / d) * h, from[1] + dy * 0.72 + (dx / d) * h, ...to]], 18, c)
    a.o(...to, 23, 23, '#fbeed5', 4)
  }
  /**
   * Somebody. x, y: the floor under them; k: size, 700 high at 1 without the hat.
   * left, right: the gloves, counted from the neck, y down. Elbows go out when a hand hangs and down when it is lifted;
   * wand: { hand: 'right', r } what one hand holds, r in radians; lean, tilt in radians; sink: how far the knees give; pop: 1 as drawn, more is taller and thinner.
   */
  const person = (name, x, y, k, { left = [-112, 172], right = [112, 172], wand: rod, lean = 0, tilt = 0, sink = 0, pop = 1, hat = 0, m = {}, d = 1 } = {}) => {
    const who = PEOPLE[name]
    g.save()
    g.translate(x, y)
    g.scale((d * k) / sqrt(pop), k * pop)
    for (const i of [-1, 1]) {
      a.l([[i * 32, -150 + sink], [i * (34 + sink * 0.7), -80 + sink * 0.5, i * 33, -6]], 19)
      a.l([[i * 33, -7], [i * 33 + 22, -5]], 19)
    }
    g.translate(0, -404 + sink)
    g.translate(0, 250)
    g.rotate(lean)
    g.translate(0, -250)
    const arm = (to, i) => limb([i * 60, 40], to, i * clamp((110 - to[1]) / 45, -1, 1))
    suit[who.suit]()
    a.at(0, -138, 1, tilt, () => {
      // the heavy side of the line, then the head
      a.o(14, 11, 158, 154, K)
      a.o(0, 0, 151, 147, a.ball(-34, -46, 230, '#ffffff', '#ffffff', '#fdf8f2', '#d9d2ea'), 6)
      face(m)
      who.top(hat)
    })
    const hold = (to) => a.at(...to, 1 / GRIP / 1.45, rod.r, () => wand(rod.glow))
    if (rod?.hand === 'left') hold(left)
    arm(left, -1)
    if (rod?.hand === 'right') hold(right)
    arm(right, 1)
    g.restore()
  }
  /** A blink every few seconds. n: another number for each person. */
  const blink = (t, n = 1) => (t + n * 1.31) % (3.1 + (n % 3) * 0.6) < 0.13
  return { a, K, clamp, e, mix, keys, held, person, wand, topHat, blink, poly }
})()
