// The stick figure of the stage, its things, and the one who explains. MIT, see LICENSE.txt.
// Loaded before motion.js. Units: 1280x720 when the picture lies, 720x1280 when it stands.
const figure = (() => {
  const { sin, cos, PI, min, max, abs } = Math
  const [INK, WHITE, RED, GREY] = ['#1e1c1a', '#fdfbfa', '#d7372c', '#878178']
  const clamp = (v, a = 0, b = 1) => min(b, max(a, v))
  const mix = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => mix(v, b[i], k)) : typeof a === 'object' ? Object.fromEntries(Object.keys(a).map((q) => [q, mix(a[q], b[q] ?? a[q], k)])) : a + k * (b - a))
  /** 0 before x, 1 after y. e soft at both ends, out fast first, pop a little too far and back. */
  const e = (t, x, y) => ((t = clamp((t - x) / (y - x))), t * t * (3 - 2 * t))
  const out = (t, x, y) => 1 - (1 - clamp((t - x) / (y - x))) ** 3
  const pop = (t, x, y) => ((t = clamp((t - x) / (y - x)) - 1), 1 + 2.9 * t ** 3 + 1.9 * t * t)
  /** A row of moments [[t, value], ...], soft at each of them. Values: numbers, lists, poses. */
  const keys = (t, ...rows) => {
    if (t <= rows[0][0]) return rows[0][1]
    for (let i = 1; i < rows.length; i++) if (t <= rows[i][0]) return mix(rows[i - 1][1], rows[i][1], e(t, rows[i - 1][0], rows[i][0]))
    return rows.at(-1)[1]
  }

  let g
  const path = (p, close) => {
    const s = new Path2D()
    s.moveTo(...p[0])
    for (const v of p.slice(1)) v.length === 2 ? s.lineTo(...v) : v.length === 4 ? s.quadraticCurveTo(...v) : s.bezierCurveTo(...v)
    if (close) s.closePath()
    return s
  }
  const a = {
    use(context) { g = context },
    draw(s, c, w = 0, k = INK) { if (c) { g.fillStyle = c; g.fill(s) } if (w) { g.strokeStyle = k; g.lineWidth = w; g.stroke(s) } },
    /** A closed shape, an open line: two numbers go straight there, four or six in a curve. */
    f: (p, c, w = 0, k = INK) => a.draw(path(p, true), c, w, k),
    l: (p, w = 5, k = INK) => a.draw(path(p), null, w, k),
    o(x, y, u, v, c, w = 0, k = INK, r = 0) { const s = new Path2D(); s.ellipse(x, y, max(0, u), max(0, v), r, 0, 2 * PI); a.draw(s, c, w, k) },
    at(x, y, [kx, ky], r, draw) { g.save(); g.translate(x, y); g.rotate(r); g.scale(kx, ky); draw(); g.restore() },
  }

  // ---- the small one on the stage ----
  // Joints, counted from the floor between the feet: neck, hip, elbows and hands (l, r), knees and feet, head, its two radii, its tilt.
  const P = (head, neck, hip, le, lh, re, rh, lk, lf, rk, rf, size = [45, 45], tilt = 0) => ({ head, neck, hip, le, lh, re, rh, lk, lf, rk, rf, size, tilt })
  const POSES = {
    stand: P([0, -262], [0, -208], [0, -114], [-62, -170], [-56, -106], [66, -174], [66, -112], [-30, -64], [-20, 0], [30, -64], [34, 0]),
    push: P([-54, -256], [-34, -200], [-20, -112], [-84, -148], [-76, -80], [30, -174], [48, -112], [-46, -73], [-20, -6], [18, -62], [34, -4], [45, 45], -0.18),
    up: P([0, -270], [0, -212], [0, -116], [-60, -250], [-114, -212], [60, -250], [114, -212], [-26, -62], [-22, 0], [28, -62], [32, 0]),
    drop: P([4, -220], [-6, -166], [-10, -62], [-64, -140], [-34, -88], [80, -164], [86, -94], [-70, -76], [-38, -2], [50, -84], [68, 0], [45, 45], 0.06),
    kneel: P([4, -186], [-10, -146], [-14, -52], [-68, -132], [-32, -86], [66, -148], [40, -92], [-72, -54], [-46, 0], [46, -52], [58, 0]),
    long: P([12, -336], [-4, -268], [-18, -150], [-58, -210], [-70, -126], [36, -198], [32, -110], [-54, -86], [-56, -6], [4, -80], [-16, 0], [40, 62], 0.12),
    flat: P([12, -212], [-8, -172], [-14, -92], [-80, -140], [-86, -86], [58, -124], [60, -66], [-62, -56], [-56, -4], [22, -48], [4, 0], [60, 40], 0.14),
    tied: P([-14, -222], [-8, -172], [-4, -98], [-84, -180], [-102, -130], [54, -190], [90, -148], [-28, -56], [-12, 0], [30, -66], [40, -4]),
    sure: P([0, -262], [0, -200], [0, -114], [-72, -190], [-44, -134], [76, -190], [46, -134], [-28, -64], [-22, 0], [28, -64], [34, 0]),
    wave: P([0, -262], [0, -206], [0, -112], [-74, -204], [-64, -136], [58, -238], [94, -176], [-28, -66], [-26, 0], [28, -66], [32, 0]),
    give: P([0, -262], [0, -206], [0, -112], [-74, -204], [-64, -136], [60, -244], [140, -208], [-28, -66], [-26, 0], [28, -66], [32, 0]),
    flee: P([-34, -252], [-14, -198], [4, -90], [-86, -158], [-36, -108], [46, -240], [86, -190], [-50, -52], [-10, 0], [72, -100], [104, -46], [45, 45], -0.16),
    hello: P([0, -262], [0, -210], [0, -116], [-90, -230], [-118, -164], [66, -174], [66, -112], [-30, -64], [-20, 0], [30, -64], [34, 0]),
  }
  const EYES = {
    dot: () => { for (const i of [-1, 1]) a.o(i * 16, -5, 4.6, 5.4, INK) },
    wide: () => { for (const i of [-1, 1]) a.o(i * 15, -10, 4.4, 8, INK) },
    shut: () => { for (const i of [-1, 1]) a.l([[i * 24, -13], [i * 9, -7], [i * 24, 1]], 5) },
  }
  const MOUTHS = {
    smile: () => a.l([[-18, 14], [0, 32, 18, 14]], 5),
    sad: () => a.l([[-16, 24], [0, 8, 16, 24]], 5),
    line: () => a.l([[-16, 15], [15, 18]], 5),
    oh: () => a.o(0, 18, 9, 13, INK),
    teeth: () => { a.f([[-19, 10], [19, 10], [19, 25], [-19, 25]], WHITE, 4.4); a.l([[-19, 17.5], [19, 17.5]], 3) },
  }
  const FACES = { smile: ['dot', 'smile'], sad: ['dot', 'sad'], line: ['dot', 'line'], oh: ['wide', 'oh'], strain: ['shut', 'teeth'] }
  const face = (m, k) => {
    const [y, z] = FACES[m]
    EYES[y]()
    if (m === 'sad') for (const i of [-1, 1]) a.l([[i * 24, -18], [i * 10, -23]], 3.6, k)
    MOUTHS[z]()
  }
  /** x, y the floor, k the size, a pose (a name or joints), a face. ghost: grey, as in a mirror. squeeze: [wide, high]. */
  const person = (x, y, k, pose, m = 'smile', { d = 1, r = 0, squeeze = [1, 1], ghost = false } = {}) => {
    const p = typeof pose === 'string' ? POSES[pose] : pose
    g.save()
    if (ghost) g.globalAlpha *= 0.3
    a.at(x, y, [d * k * squeeze[0], k * squeeze[1]], r, () => {
      const s = new Path2D()
      for (const q of [[p.neck, p.hip, p.lk, p.lf], [p.hip, p.rk, p.rf], [p.neck, p.le, p.lh], [p.neck, p.re, p.rh], [p.neck, mix(p.neck, p.head, 0.4)]]) s.addPath(path(q))
      a.draw(s, null, 10.5 / k ** 0.4)
      a.at(...p.head, [1, 1], p.tilt, () => {
        a.o(0, 0, ...p.size, ghost ? '#e9e5df' : WHITE, 7.5 / k ** 0.4)
        a.at(0, 0, [p.size[0] / 45, p.size[1] / 45], 0, () => face(m))
      })
    })
    g.restore()
  }
  /** Where a joint of a person is in the picture. */
  const joint = (x, y, k, p, name, d = 1) => [x + d * k * p[name][0], y + k * p[name][1]]

  // ---- things ----
  const things = {
    ground: (x = 84, y = 656, w = 660) => a.l([[x, y], [x + w * 0.45, y + 5, x + w, y - 3]], 2, GREY),
    /** A parcel, 128 wide; x, y its lower left corner. */
    parcel: (x, y, r = 0) => a.at(x, y, [1, 1], r, () => {
      a.f([[0, -106], [58, -80], [58, 0], [0, -22]], '#cfae90', 3.4)
      a.f([[58, -80], [128, -94], [128, -20], [58, 0]], '#dec3a2', 3.4)
      a.f([[0, -106], [66, -128], [128, -94], [58, -80]], '#d6b897', 3.4)
      a.f([[28, -115], [40, -119], [98, -88], [86, -85]], '#b48f70')
      a.f([[86, -85], [98, -88], [98, -11], [86, -8]], '#b48f70')
    }),
    /** A gift with a bow, 320 wide; x, y the middle of its floor. */
    gift: (x, y, r = 0) => a.at(x, y, [1, 1], r, () => {
      a.f([[-140, -196], [138, -200], [144, -6], [-132, 0]], '#dccbc1', 11)
      a.f([[-154, -252], [156, -256], [162, -196], [-156, -192]], '#efe5dc', 11)
      a.f([[-12, -254], [26, -254], [30, -6], [-8, -4]], RED)
      a.l([[6, -254], [-60, -316, -106, -302], [-112, -262, -56, -252], [-20, -248, 6, -254]], 17, RED)
      a.l([[6, -254], [54, -316, 100, -306], [112, -270, 58, -256], [30, -248, 6, -254]], 17, RED)
    }),
    /** The ribbon that comes from the bow and goes round somebody. to: 0 to 1; x, y the floor under them. */
    ribbon(from, x, y, to) {
      const turn = 2.6 * clamp((to - 0.4) / 0.5)
      const p = [from, [(from[0] + x) / 2 + 20, from[1] - 6, x + 60, y - 200]]
      for (let i = 0; i <= turn * 22; i++) { const q = (i / 22) * 2 * PI; p.push([x + 4 + 58 * cos(q), y - 176 + 24 * (i / 22) + 17 * sin(q)]) }
      if (to > 0.9) p.push([x + 88, y - 92, x + 66, y - 14 - 20 * (1 - to)])
      g.save()
      g.setLineDash([1400 * clamp(to / 0.4) + (to > 0.4 ? 3000 : 0), 5000])
      a.l(p, 10, RED)
      g.restore()
    },
    drop: (x, y, k = 1) => a.at(x, y, [k, k], 0.3, () => a.f([[0, -18], [16, 6, 0, 10], [-16, 6, 0, -18]], '#94a9b5')),
    /** One strip of paper work; x, y its middle. */
    sheet: (x, y, r = 0) => a.at(x, y, [1, 1], r, () => {
      a.f([[-70, -14], [56, -14], [70, -2], [70, 13], [-70, 13]], WHITE, 3.4)
      a.l([[-56, -5], [50, -5]], 1.6, GREY)
      a.l([[-56, 4], [30, 4]], 1.6, GREY)
    }),
    /** A door in its frame; x, y the middle of its floor. open: 0 to 1. behind: who stands in it. */
    door(x, y, open, behind) {
      a.f([[x - 138, y], [x - 138, y - 428], [x + 138, y - 428], [x + 138, y]], '#d5cbbe', 6)
      const s = path([[x - 122, y], [x - 122, y - 412], [x + 122, y - 412], [x + 122, y]], true)
      a.draw(s, '#35302d', 4)
      behind?.()
      const w = 244 * (1 - 0.87 * open)
      a.f([[x - 122, y], [x - 122, y - 412], [x - 122 + w, y - 412], [x - 122 + w, y - 90 * open]], '#d8c6b6', 5)
      const h = x - 122 + w - 30 * (1 - 0.8 * open)
      a.o(h, y - 192, 8, 8, INK)
      a.l([[h, y - 192], [h + (open > 0.04 ? 24 : 0), y - (open > 0.04 ? 192 : 172)]], 5)
      a.l([[h, y - 160], [h, y - 150]], 4)
    },
    /** An empty room, only lines. */
    room(x, y) {
      a.l([[x + 156, y - 484], [x, y - 412], [x, y], [x + 540, y]], 3, GREY)
      a.f([[x + 380, y], [x + 380, y - 388], [x + 510, y - 372], [x + 510, y]], '#ded4c8', 3, GREY)
      a.o(x + 404, y - 170, 4.4, 4.4, GREY)
    },
    /** A tall mirror; x, y the lower left corner. inside: what it shows. */
    mirror(x, y, inside) {
      const s = path([[x, y - 6], [x + 12, y - 392], [x + 13, y - 400, x + 24, y - 400], [x + 246, y - 386], [x + 236, y - 4]], true)
      a.draw(s, '#e4dcd6')
      g.save()
      g.clip(s)
      inside()
      g.restore()
      a.draw(s, null, 4, GREY)
      for (const i of [0, 12]) a.l([[x + 168 + i, y - 318 + i], [x + 192 + i, y - 344 + i]], 2, '#b8b0a8')
    },
    /** Someone's helping hand on a long arm. x, y the finger tips; d: 1 points right, -1 left. */
    hand: (x, y, d = 1, long = 170) => a.at(x, y, [d, 1], 0, () => {
      a.l([[-46 - long, 4], [-42, 2]], 8.5, GREY)
      a.f([[-48, -8], [-40, -20], [-14, -18, -4, -12], [2, -6, -6, -2], [-18, -2], [-2, 0, 0, 6], [-2, 14, -14, 11], [-22, 9], [-16, 14, -22, 19], [-36, 18, -44, 12]], WHITE, 4)
    }),
    /** Short strokes that fly away from a place. */
    burst(x, y, t, n = 7, size = 1) {
      if (t < 0 || t > 0.34) return
      const k = 1 - (1 - t / 0.34) ** 3
      for (let i = 0; i < n; i++) {
        const q = PI + (PI * (i + 0.4)) / n
        const [r, s] = [(50 + 70 * k) * size, 26 * (1 - k)]
        a.l([[x + r * cos(q), y + r * 0.8 * sin(q)], [x + (r + s) * cos(q), y + (r + s) * 0.8 * sin(q)]], 6, i % 2 ? RED : INK)
      }
    },
    speed: (x, y, k = 1) => { if (k > 0) for (const i of [0, 1]) a.l([[x + 14 * i, y + 17 * i], [x + 14 * i + 58 * k, y + 17 * i]], 3, GREY) },
  }

  // ---- the one who explains ----
  // A large white head with a red knitted hat, brows that do the acting, red gloves. Neck at 0, 0; the head is above it.
  const LIPS = [
    () => a.l([[-24, 0], [2, 9, 27, -4]], 5),
    () => { a.f([[-27, -8], [0, 0, 29, -11], [27, 21, 3, 23], [-22, 22, -27, -8]], '#4a1c1b', 5); a.f([[-20, -4], [0, 1, 22, -7], [19, 2, 0, 5], [-15, 4, -20, -4]], WHITE); a.f([[-10, 19], [4, 6, 18, 14], [6, 22, -10, 19]], '#c5564c') },
    () => { a.f([[-25, -5], [0, 1, 27, -8], [22, 9, 2, 10], [-20, 8, -25, -5]], WHITE, 5) },
    () => a.o(2, 5, 13, 16, '#4a1c1b', 5),
  ]
  const glove = (x, y, r, kind, d) => a.at(x, y, [d, 1], r, () => {
    const c = '#dc4437'
    const finger = (q, l) => { const u = [18 * sin(q), -18 * cos(q)]; const v = [l * sin(q), -l * cos(q)]; a.l([u, v], 15); a.l([u, v], 9.5, c) }
    if (kind === 'open') for (const [q, l] of [[-0.55, 34], [-0.18, 40], [0.18, 40], [0.55, 34]]) finger(q, l)
    if (kind === 'point') finger(0, 48)
    if (kind === 'open') { a.l([[8, 6], [30, -2]], 15); a.l([[8, 6], [30, -2]], 9.5, c) }
    a.o(0, 0, 20, 20, c, 4)
    if (kind !== 'open') for (const i of [-7, 1, 9]) a.l([[i, -9], [i + 1, 3]], 3)
    else for (const i of [-1, 0, 1]) a.o(i * 9, -13, 7, 9, c)
  })
  /**
   * x, y the neck, k the size, floor how far down the body goes. mouth: 0 shut, 1 wide, 2 teeth, 3 round.
   * brow: -1 worried to 1 cross; look [x, y]; blink; left, right: { to: [x, y], hand: 'open' | 'point' | 'fist', r } or nothing.
   */
  const guide = (x, y, k, { floor = 90, mouth = 0, brow = 0.5, look = [-0.4, 0], blink = false, tilt = 0, nod = 0, left, right } = {}) => a.at(x, y, [k, k], 0, () => {
    a.l([[0, -14], [0, 30], [-2, floor * 0.6, 4, floor]], 9)
    for (const [i, h] of [[-1, left], [1, right]]) h ? a.l([[0, 30], [i * 44, 40, ...h.to]], 8.5) : a.l([[0, 30], [i * 30, 48, i * 56, Math.min(floor, 96)]], 8.5)
    for (const [i, h] of [[-1, left], [1, right]]) if (h) glove(...h.to, h.r ?? 0, h.hand, i)
    a.at(-8, -122 + nod, [1, 1], tilt, () => {
      a.f([[-114, 6], [-116, -84, -52, -112], [0, -128, 56, -108], [116, -80, 114, 8], [108, 92, 40, 114], [0, 124, -44, 112], [-108, 84, -114, 6]], WHITE, 6)
      a.f([[70, 98], [116, 62, 111, -12], [96, 44, 56, 88]], '#e6e0da')
      // the hat
      a.f([[-108, -44], [-112, -128, -40, -150], [0, -162, 44, -148], [112, -124, 108, -40]], '#dc4437', 6)
      for (const i of [-2, -1, 0, 1, 2]) a.l([[i * 38, -58], [i * 34, -110, i * 17, -147]], 2.6, '#8e211a')
      a.f([[-118, -72], [0, -96, 118, -70], [126, -50, 116, -32], [0, -58, -117, -34], [-127, -52, -118, -72]], '#c93327', 6)
      for (let i = -5; i < 6; i++) a.l([[i * 20, -78 + abs(i) * 1.6], [i * 20, -53 + abs(i) * 2.6]], 2.6, '#8e211a')
      a.o(2, -160, 21, 19, '#f3ece4', 5)
      a.l([[-8, -166], [-2, -158]], 2.6, GREY)
      a.l([[8, -168], [10, -158]], 2.6, GREY)
      // eyes and brows
      for (const i of [-1, 1]) {
        const u = i * 42 + 5 * look[0]
        if (blink) a.l([[u - 21, 12], [u, 17, u + 21, 11]], 5)
        else { a.o(u, 10, 23, 25, '#fffefc', 5); a.o(u + 8 * look[0], 12 + 8 * look[1], 9.5, 11, INK) }
        a.l([[u - i * 27, -21 + 11 * brow], [u + i * 4, -31 - 2 * brow, u + i * 27, -21 - 9 * brow]], 10)
      }
      a.at(6, 66, [1, 1], 0, LIPS[mouth])
    })
  })
  return { a, INK, WHITE, RED, GREY, clamp, mix, e, out, pop, keys, POSES, person, joint, things, guide }
})()
