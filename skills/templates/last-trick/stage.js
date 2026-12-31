// The place of this story: a small theatre, its house, confetti and a puff. Loaded after motion.js.
const stage = () => {
  const { a, e, K, clamp, topHat } = cast
  const { sin, cos, PI, abs } = Math
  const tall = motion.tall()
  const TOP = tall ? -300 : -40 // where the garland hangs
  const IN = tall ? 330 : 236 // how far in the curtains come

  const curtain = () => {
    const tie = 296
    const cloth = [[-420, TOP - 200], [IN + 66, TOP - 200], [IN + 40, 90, IN - 8, tie], [IN + 24, 520, IN + 92, 640], [IN + 30, 672, IN - 60, 652], [IN - 150, 676, IN - 250, 654], [-60, 680, -420, 660]]
    a.f(cloth, a.grad(IN - 520, 0, IN + 60, 0, '#6c0f1f', '#8e1626', '#7a1020', '#981b2a', '#7d1222'), 5)
    a.clip(cast.poly(cloth), () => {
      for (let i = 0; i < 8; i++) {
        const x = IN - 40 - i * 78
        a.f([[x, TOP - 200], [x + 22, TOP - 200], [x + 20, 60, x + 6, tie], [x + 34, 500, x + 62, 690], [x + 18, 690], [x - 6, 500, x - 14, tie], [x + 2, 60, x, TOP - 200]], '#4f0c3199', 0)
        a.f([[x + 34, TOP - 200], [x + 44, TOP - 200], [x + 46, 60, x + 28, tie], [x + 62, 500, x + 96, 690], [x + 78, 690], [x + 46, 500, x + 18, tie], [x + 34, 60, x + 34, TOP - 200]], '#b0243440', 0)
      }
    })
    a.b(-420, tie - 14, IN + 420, 38, a.grad(IN - 300, 0, IN, 0, '#7e3d2c', '#6b2f27', '#93553a'), 4)
    // the tassel
    a.l([[IN - 72, tie + 20], [IN - 78, tie + 92]], 10, '#8f4b28')
    a.o(IN - 80, tie + 106, 25, 22, '#8a4a2b', 4)
    a.f([[IN - 98, tie + 122], [IN - 62, tie + 122], [IN - 52, tie + 188], [IN - 110, tie + 188]], '#a4560f', 4)
  }
  const hall = () =>
    motion.once('hall', -420, tall ? -520 : -260, 2120, tall ? 1660 : 1240, () => {
      // the night behind them
      a.b(-420, -520, 2120, 1080, a.grad(0, TOP, 0, 540, '#3d4386', '#454c92', '#3f4688'), 0)
      for (let i = 0; i < 9; i++) a.f([[250 + i * 190, -520], [290 + i * 190 + (i % 3) * 26, -520], [-330 + i * 190 + (i % 3) * 26, 560], [-390 + i * 190, 560]], '#8d95d612', 0)
      for (let i = 0; i < 46; i++) {
        const at = (n) => { const v = sin(i * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v) }
        const [x, y] = [240 + 800 * at(1), TOP + 60 + (440 - TOP) * at(2)]
        if (i % 3 === 0) { const s = 4 + (i % 4) * 1.6; a.f([[x, y - s * 2], [x + s, y], [x, y + s * 2], [x - s, y]], '#f0c97cc8', 0) } else a.o(x, y, 2.6 + (i % 3), 2.6 + (i % 3), '#fff8e6d8')
      }
      // the floor
      a.b(-420, 536, 2120, 700, a.grad(0, 536, 0, 760, '#75654d', '#8d7b5c', '#9c8662'), 0)
      for (let i = 0; i < 8; i++) a.l([[-420, 566 + i * 27 + i * i], [1700, 562 + i * 27 + i * i]], 2, '#5e4f3d70')
      for (let i = 0; i < 26; i++) { const x = -400 + ((i * 331) % 2080); const y = 556 + ((i * 47) % 200); a.l([[x, y], [x + 70 + (i % 4) * 30, y - 2]], 2, '#5e4f3d80') }
      for (const [x, w] of [[-420, 330], [220, 226], [505, 270], [800, 250], [1080, 600]]) a.b(x, 507, w, 32, a.grad(0, 507, 0, 540, '#9b6a35', '#7a4f29'), 4, 3)
      // light that falls in from the front
      for (const [x, w] of [[420, 230], [760, 320], [1100, 180]]) a.f([[x, 692], [x + w, 668], [x + w + 30, 676], [x + 20, 704]], '#ffb86466', 0)
      for (const x of [485, 874]) { a.o(x, 610, 172, 46, '#6f1a33', 4, '#3a1020'); a.o(x, 610, 160, 41, null, 3, '#c99642'); a.o(x, 610, 150, 37, '#7f2440', 0) }
      curtain()
      a.at(1280, 0, 1, 0, curtain, -1)
      // the garland
      a.f([[-420, TOP - 300], [1700, TOP - 300], [1700, TOP + 20], [1240, TOP + 84, 960, TOP + 26], [640, TOP + 82, 320, TOP + 26], [40, TOP + 84, -420, TOP + 20]], a.grad(0, TOP - 120, 0, TOP + 80, '#6c0f1f', '#9b1c2b'), 5)
      for (let i = 0; i < 46; i++) { const x = -400 + i * 46; const y = TOP + 62 + 13 * abs(sin((x - 320) / 204)); a.o(x, y, 12, 12, '#ffe9a044'); a.o(x, y, 7, 7, '#fff3c0', 2, '#6a4a2a') }
    })
  /** The lamps at the edge and the dark of the house. */
  const front = () =>
    motion.once('front', -420, 690, 2120, 560, () => {
      a.b(-420, 744, 2120, 40, '#6a4a36', 4)
      a.b(-420, 780, 2120, 480, a.grad(0, 780, 0, 1100, '#5a0f22', '#2a0b1e'), 0)
      for (let i = 0; i < 17; i++) { const x = -380 + i * 128; a.o(x, 722, 60, 44, '#ffe58a33'); a.f([[x - 30, 726], [x - 26, 700, x + 26, 700, x + 30, 726]], '#fdf19a', 5); a.f([[x - 44, 724], [x + 44, 724], [x + 34, 752], [x - 34, 752]], '#17141c', 3) }
    })
  /** The people in front, from behind. up: 0 to 1, how far they have stood up. */
  const house = (t, up) => {
    if (up <= 0) return
    for (const [n, y, s, c] of [[13, 706, 1.36, '#33224f'], [13, 812, 1.6, '#291a42'], [13, 946, 1.8, '#1f1334']].slice(0, tall ? 3 : 2))
      for (let i = 0; i < n; i++) {
        const x = -300 + i * 156 + (y % 5) * 40
        const h = y + 260 * (1 - up) - 20 * abs(sin(t * 7 + i * 1.7 + y)) * up + ((i * 37) % 26)
        a.f([[x - 62 * s, h + 330], [x - 66 * s, h + 70, x - 30 * s, h + 52], [x + 30 * s, h + 52], [x + 66 * s, h + 70, x + 62 * s, h + 330]], c, 0)
        a.o(x, h, 46 * s, 46 * s, c, 3, '#171029')
        if (i % 3 === 1) a.o(x + 24 * s, h - 46 * s, 19 * s, 19 * s, c)
        // clapping
        const w = (14 + 12 * sin(t * 24 + i)) * s
        if (i % 2) for (const d of [-1, 1]) a.o(x + 70 * s + d * w, h + 4, 14 * s, 17 * s, c)
      }
  }
  const PAPER = ['#f2436a', '#5fe0d0', '#ffd84f', '#ffa22e', '#fff3a8']
  /** Bits of paper from x, y; s: seconds since they flew. floor: where they stay. */
  const confetti = (x, y, s, floor) => {
    if (s <= 0) return
    for (let i = 0; i < 46; i++) {
      const [q, v] = [i * 2.4, 180 + ((i * 97) % 330)]
      const k = 1 - Math.exp(-s * 2.4)
      const px = x + (cos(q) * v * k) * 0.9
      const py = Math.min(floor + ((i * 31) % 70) - 20, y + sin(q) * v * k * 0.8 + 230 * s * s)
      const flat = py >= floor - 21 + ((i * 31) % 70) ? 1 : cos(s * 9 + i)
      a.at(px, py, 1, i + (flat === 1 ? 0 : s * 5), () => a.b(-11, -7 * abs(flat), 22, 14 * abs(flat), PAPER[i % 5], 0))
    }
  }
  /** A puff with a hole in the middle, like a ring of cotton. s: seconds since. */
  const puff = (x, y, s) => {
    if (s <= 0 || s > 0.75) return
    const out = e(s, 0, 0.3)
    for (let i = 0; i < 13; i++) {
      const q = (i / 13) * 2 * PI
      const r = (34 + ((i * 17) % 26)) * (0.5 + out) * (1 - e(s, 0.42, 0.75))
      a.o(x + cos(q) * 145 * out, y + sin(q) * 235 * out, r, r, a.ball(x + cos(q) * 145 * out, y + sin(q) * 235 * out, r + 1, '#fffef6', i % 3 ? '#fbeef8' : '#fff29a'))
    }
  }
  /** What a wand throws: a few stars. s: seconds since, way: radians. */
  const stars = (x, y, s, way) => {
    if (s <= 0 || s > 0.6) return
    for (let i = 0; i < 7; i++) { const q = way + (i - 3) * 0.28; const d = 30 + (90 + (i % 3) * 46) * e(s, 0, 0.6); const z = 11 * (1 - s / 0.6); a.f([[x + cos(q) * d, y + sin(q) * d - z * 2], [x + cos(q) * d + z, y + sin(q) * d], [x + cos(q) * d, y + sin(q) * d + z * 2], [x + cos(q) * d - z, y + sin(q) * d]], '#ffe98a', 0) }
  }
  /** Only the hat, on the floor at x, y. */
  const hat = (x, y, k, r = 0) => { a.o(x + 6, y + 6, 186 * k, 26 * k, '#1a0d1c66'); a.at(x, y, k, r, () => a.at(0, 118, 1, 0, () => topHat())) }
  return { hall, front, house, confetti, puff, stars, hat, clamp, K }
}
