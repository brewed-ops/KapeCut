// A tired man of the stone age, his visitor, and what lies about in the cave. MIT, see LICENSE.txt.
// Loaded after motion.js. Uneven black lines, flat colours. Everything is placed in the picture of 1920x1080.
const cave = (() => {
  const { a, mix, hash, poly } = motion
  const { sin, cos, PI, hypot, sqrt, max, min, atan2 } = Math
  const INK = '#0d0a08'
  const bend = (p, q, l, d) => {
    let [dx, dy] = [q[0] - p[0], q[1] - p[1]]
    const f = max(1, hypot(dx, dy))
    const n = min(1, (2 * l - 1) / f)
    ;[dx, dy] = [dx * n, dy * n]
    const h = sqrt(max(0, l * l - (f * n) ** 2 / 4)) * d
    return [p, [p[0] + dx / 2 - (dy / (f * n)) * h, p[1] + dy / 2 + (dx / (f * n)) * h], [p[0] + dx, p[1] + dy]]
  }
  /** Short hairs: n of them in a field, each at a place given by at(i). */
  const bristles = (n, at, len, r, w = 2.6) => { const s = new Path2D(); for (let i = 0; i < n; i++) { const [x, y] = at(i); const q = r(i); s.moveTo(x, y); s.lineTo(x + len * cos(q), y + len * sin(q)) } a.draw(s, null, w, INK) }
  let mop
  const hair = () => {
    if (!mop) {
      mop = new Path2D()
      for (let i = 0; i < 62; i++) {
        const h = (n) => hash(i * 3.1 + n)
        const q = -PI * 1.1 + PI * 0.86 * h(1)
        const b = 96 + 26 * h(2)
        const out = q + (h(3) - 0.5) * 1.1 - 0.35
        const l = 22 + 30 * h(4) * (0.6 + sin(-q))
        const [x, y] = [b * cos(q), b * sin(q)]
        mop.moveTo(x, y)
        mop.quadraticCurveTo(x + l * 0.6 * cos(q), y + l * 0.6 * sin(q), x + l * cos(out), y + l * sin(out))
      }
    }
    const s = new Path2D()
    s.arc(0, 0, 121, -PI * 1.08, -PI * 0.2)
    a.draw(s, null, 17, INK)
    a.draw(mop, null, 5.5, INK)
  }
  /**
   * His head, 124 px from the middle to the edge. mood: tired, side, sleepy, shock; look: where the eyes go, -1 to 1.
   */
  const head = (x, y, r, { mood = 'tired', look = 0.7, blink = 0 } = {}) => a.at(x, y, 1, r, () => {
    a.o(0, 0, 122, 122, '#fff')
    a.clip(motion.oval(0, 0, 121, 121), () => a.f([[-125, 10], [-90, 100, 20, 96], [80, 90, 125, 30], [125, 130], [-125, 130]], '#dcdcdf'))
    a.clip(motion.oval(0, 0, 121, 121), () => a.o(12, -12, 114, 112, '#fff'))
    a.o(0, 0, 122, 122, null, 9, INK)
    hair()
    const wide = mood === 'shock'
    const lid = blink ? 1 : wide ? 0 : mood === 'sleepy' ? 0.86 : 0.46
    for (const [u, v, q] of [[-10, -12, 33], [66, -18, 32]]) {
      const eye = motion.oval(u, v, q, q * (wide ? 1.12 : 0.98))
      a.draw(eye, '#fff')
      a.clip(eye, () => {
        a.o(u + 17 * look, v + (wide ? 4 : 6), 8.5, 9.5, INK)
        if (lid) { a.b(u - 40, v - 42, 80, 42 + (lid - 0.5) * 2 * q, '#c6c3c1'); a.l([[u - 40, v + (lid - 0.5) * 2 * q], [u + 40, v + (lid - 0.5) * 2 * q - 2]], 4.5, INK) }
      })
      a.draw(eye, null, 4.5, INK)
      a.l([[u - 22, v + 41], [u, v + 47, u + 20, v + 40]], 3, '#8f8b88')
    }
    const up = wide ? -26 : 0
    a.f([[-56, -52 + up], [-10, -58 + up, 26, -44 + up * 0.8], [24, -34 + up * 0.8], [-14, -42 + up, -52, -38 + up]], INK, 4, INK)
    a.f([[36, -44 + up * 0.8], [66, -62 + up, 104, -62 + up], [100, -50 + up], [70, -48 + up, 40, -34 + up * 0.8]], INK, 4, INK)
    if (!wide) { a.l([[26, -62], [30, -48]], 3, INK); a.l([[36, -64], [35, -50]], 3, INK) }
    bristles(9, (i) => [-4 + i * 11, 40 + 3 * sin(i * 2)], 8, (i) => 1.2 + 0.7 * hash(i))
    bristles(6, (i) => [20 + i * 7, 88 + 4 * sin(i * 3)], 9, (i) => 1.1 + 0.8 * hash(i + 9))
    if (wide) {
      a.f([[-44, 40], [0, 58, 62, 36], [66, 62, 40, 88], [0, 104, -26, 90], [-44, 74, -44, 40]], '#150b0a', 5, INK)
      a.f([[-14, 90], [8, 68, 34, 84], [16, 98, -14, 90]], '#d3483c')
      for (const [u, v, w] of [[-34, 46, 15], [-13, 51, 17], [9, 51, 16], [38, 44, 16]]) a.b(u, v, w, 15, '#fff', 3, INK, 3)
    } else {
      const s = mood === 'sleepy' ? 4 : 0
      a.l([[-32, 74 + s], [10, 54, 84, 62 - s]], 6, INK)
      a.l([[-36, 80 + s], [-32, 74 + s, -28, 78 + s]], 5, INK)
      a.l([[80, 56 - s], [86, 62 - s, 82, 68 - s]], 5, INK)
    }
  })
  const LIMB = 13
  const claw = (x, y, r) => a.at(x, y, 1, r, () => { a.o(4, 0, 13, 10, INK); for (const q of [-0.7, -0.2, 0.25, 0.7]) a.l([[6, 0], [34 * cos(q), 30 * sin(q)]], 8, INK) })
  const fist = (x, y, r = 0) => a.at(x, y, 1, r, () => { a.b(-18, -20, 36, 40, INK, 0, INK, 10); for (const i of [0, 1, 2]) a.l([[10, -10 + i * 10], [20, -10 + i * 10]], 8, INK) })
  const sole = (x, y, r) => a.at(x, y, 1, r, () => { a.f([[-15, 34], [-22, 10, -13, -20], [-10, -40, 8, -40], [22, -36, 18, -10], [22, 20, 12, 36], [0, 46, -15, 34]], '#fff', 5.5, INK); for (const i of [0, 1, 2, 3]) a.o(-11 + i * 9, -44 + i * 3, 6.5 - i * 0.5, 8, '#fff', 4, INK) })
  /** Hide with dark spots; the lower edge is torn. */
  const hide = (p, spots) => { const s = poly(p); a.draw(s, '#9c541c'); a.clip(s, () => spots.forEach(([x, y, u, v, q = 0.3]) => a.o(x, y, u, v, '#4f2a12', 0, INK, q))); a.draw(s, null, 6.5, INK) }
  const fields = (x0, y0, x1, y1, n = 24) => Array.from({ length: n }, (_, i) => [x0 + (x1 - x0) * ((i * 0.618) % 1), y0 + (y1 - y0) * ((i + 0.5) / n), 8 + 9 * hash(i + 3), 7 + 8 * hash(i + 5), hash(i) * 2])
  /** He lies on the bed; x, y the middle of his head. */
  const lying = (x, y, face, t = 0) => a.at(x, y, 1, 0, () => {
    const b = 2 * sin(t * 2.4)
    for (const [p, f] of [[[[356, 80], [410, 82], [476, 118]], [500, 92, 0.5]], [[[340, 134], [400, 138], [458, 164]], [484, 146, 0.42]]]) { a.l(p, LIMB, INK); sole(...f) }
    a.f([[70, 96], [130, 60, 150, 40], [200, 100], [178, 170], [110, 150, 70, 96]], '#fff', 6.5, INK)
    bristles(9, (i) => [120 + (i % 3) * 16, 82 + 12 * i / 2], 11, () => 1, 3)
    hide([[128, 26 - b], [240, 28 - b, 372, 44], [338, 66], [366, 82], [330, 98], [356, 118], [326, 134], [350, 156], [322, 164], [344, 190], [250, 188, 176, 170], [170, 120, 128, 26 - b]], fields(150, 40, 340, 180, 26))
    a.l([[-62, 100], [-54, 152], [70, 104]], LIMB, INK)
    a.l([[118, 20], [252, 18 - b], [238, 112]], LIMB, INK)
    claw(236, 122, 1.45)
    head(0, 0, -0.44, face)
  })
  /** He sits up. x, y the middle of his head; near: the hand he leans on; far: the other one; both in the picture. kick: a foot on the ground. */
  const sitting = (x, y, face, { near = [x - 90, y + 340], far = [x + 270, y + 92], lean = 0, kick = 0, held, both = false, tilt = 0 } = {}) => {
    const L = ([u, v]) => [u - x, v - y]
    a.at(x, y, 1, 0, () => {
      a.l([[190, 262], [290, 280], [352, 268]], LIMB, INK); sole(366, 262, 0.32)
      if (kick) { a.l([[120, 330], [190, 390], [170, 456]], LIMB, INK); a.f([[156, 448], [150, 470, 170, 476], [230, 480], [262, 470, 240, 456], [200, 440, 156, 448]], '#fff', 5.5, INK) }
      else { a.l([[150, 312], [220, 330], [284, 344]], LIMB, INK); sole(302, 330, 0.36) }
      a.f([[-48, 112], [48, 112], [40, 220], [-22, 262], [-46, 200, -48, 112]], '#fff', 6.5, INK)
      bristles(10, (i) => [-2 + (i % 4) * 9, 140 + 7 * i], 11, () => 2.2, 3)
      hide([[46, 106], [82, 112], [94, 200, 226, 250], [196, 268], [204, 290], [150, 296], [136, 326], [112, 322], [100, 354], [30, 342, -26, 258], [24, 230, 22, 200], [38, 160, 46, 106]], fields(10, 130, 190, 340, 24))
      const arm = (to, from, d, l = 118) => { const p = bend(from, to, l, d); a.l(p, LIMB, INK); return p }
      if (!both) { arm(L(near), [-50, 122], 1, 122); claw(L(near)[0] + 6, L(near)[1] + 2, 0.4) }
      held?.()
      arm(L(far), [76, 116], -1, 118)
      if (both) { arm(L(near), [-44, 124], 1, 128); fist(...L(near)) }
      fist(...L(far))
      head(0, 0, tilt, face)
    })
  }
  /** He stands. x, y the middle of his head; near, far: his hands; step: how he shifts his weight. */
  const standing = (x, y, face, { near = [x - 80, y + 346], far = [x + 118, y + 330], step = 0, held, tilt = 0 } = {}) => {
    const L = ([u, v]) => [u - x, v - y]
    a.o(x + 10, y + 512, 130, 14, '#6b431c55')
    a.at(x, y, 1, 0, () => {
      a.l([[-32, 360], [-34, 505 - step], [-84, 508 - step]], LIMB, INK)
      a.l([[46, 360], [50, 512], [4, 516]], LIMB, INK)
      { const p = bend([66, 134], L(far), 112, -1); a.l(p, LIMB, INK); claw(p[2][0], p[2][1], 1.5) }
      a.f([[-56, 112], [54, 112], [56, 220], [-58, 260]], '#fff', 6.5, INK)
      bristles(10, (i) => [-26 + (i % 4) * 9, 140 + 7 * i], 11, () => 2.2, 3)
      hide([[32, 108], [62, 114], [72, 240, 92, 372], [62, 356], [48, 384], [22, 358], [4, 386], [-18, 358], [-42, 384], [-56, 356], [-78, 372], [-66, 300, -58, 250], [10, 200, 32, 108]], fields(-60, 150, 78, 370, 26))
      held?.()
      a.l(bend([-54, 130], L(near), 116, 1), LIMB, INK)
      fist(...L(near), 0.3)
      head(0, 0, tilt, face)
    })
  }

  // ---- the visitor ----
  const SKIN = '#edd0b4'
  const meat = (x, y, k, r) => a.at(x, y, k, r, () => {
    a.l([[96, 4], [138, 8]], 24, INK); a.l([[96, 4], [138, 8]], 14, '#efe3cb')
    for (const v of [-7, 11]) a.o(144, 8 + v, 11, 10, '#efe3cb', 4.5, INK)
    a.f([[-54, -52], [10, -58, 60, -26], [90, -10, 104, 2], [96, 20, 60, 34], [10, 66, -46, 56]], '#b0472a', 6, INK)
    a.f([[-20, 50], [40, 44, 92, 12], [60, 36, 10, 60]], '#8d3420')
    a.o(-52, 2, 30, 55, '#e07a6c', 6, INK, 0.05)
    a.o(-52, 2, 21, 42, '#d5584c', 0, INK, 0.05)
    a.o(-52, 2, 8, 13, '#f4e6d4', 3.5, '#a63d33', 0.05)
    for (const q of [0.5, 1.7, 2.7, 3.9, 5.2]) a.l([[-52 + 9 * cos(q), 2 + 17 * sin(q)], [-52 + 17 * cos(q), 2 + 34 * sin(q)]], 3, '#f1b3a6')
    a.l([[34, -26], [44, -16], [40, -6]], 3, INK); a.l([[24, 8], [34, 16], [48, 12]], 3, INK)
  })
  const bone = (x, y, r) => a.at(x, y, 1, r, () => {
    a.l([[-68, 0], [68, 0]], 32, INK)
    for (const u of [-1, 1]) for (const v of [-1, 1]) a.o(u * 76, v * 13, 21, 19, '#efe7cf', 6, INK)
    a.l([[-72, 0], [72, 0]], 21, '#efe7cf')
    for (let i = -2; i <= 2; i++) a.l([[i * 6 - 2, -13], [i * 6 + 2, 13]], 5, '#3f2c1f')
  })
  const thick = (p, w = 42) => { a.l(p, w + 12, INK); a.l(p, w, SKIN) }
  const mitt = (x, y, r, kind) => a.at(x, y, 1, r, () => {
    if (kind === 'point') { a.l([[14, -6], [58, -10]], 24, INK); a.l([[14, -6], [57, -10]], 13, SKIN) }
    a.b(-26, -27, 52, 54, SKIN, 6, INK, 18)
    for (const i of [0, 1, 2]) a.l([[4, -10 + i * 14], [24, -10 + i * 14]], 4, INK)
    if (kind === 'point') { a.l([[-4, -24], [8, -44]], 22, INK); a.l([[-4, -24], [8, -44]], 11, SKIN) }
  })
  /**
   * x, y the middle of his head. near: his left hand in the picture; kind: fist or point; look -1 to 1; grin 0 to 1.
   * held: what the near hand has, drawn before the fingers; belly: the meat under his arm.
   */
  const visitor = (x, y, { near = [x - 200, y + 150], kind = 'fist', look = -0.6, blink = 0, held, belly = false, bob = 0 } = {}) => {
    const L = ([u, v]) => [u - x, v - y]
    a.o(x, y + 438, 170, 16, '#3a200e55')
    a.at(x, y, 1, 0, () => {
      for (const [u, d] of [[-52, -1], [56, 1]]) { thick([[u, 330], [u, 404]], 50); a.f([[u - 34 - (d < 0 ? 22 : 0), 432], [u - 40, 400, u - 6, 396], [u + 34, 396, u + 38 + (d > 0 ? 20 : 0), 432]], SKIN, 6, INK); for (const i of [-1, 0, 1]) a.l([[u + i * 15 - 4 * d, 418], [u + i * 15 - 4 * d, 431]], 4, INK) }
      // the arm behind, a hand on the hip
      thick([[118, 160], [176, 232], [112, 296]], 44)
      bristles(6, (i) => [152 + i * 5, 190 + i * 9], 12, () => -0.3, 3)
      a.f([[-96, 120], [-134, 180, -132, 290], [-130, 330], [130, 330], [136, 200, 104, 116]], SKIN, 6.5, INK)
      bristles(12, (i) => [-70 + (i % 5) * 15, 142 + 8 * (i % 4)], 10, () => 0.7, 3)
      const s = poly([[56, 100], [108, 96], [84, 112], [118, 124], [130, 220, 148, 340], [118, 322], [100, 354], [74, 326], [52, 358], [24, 330], [0, 360], [-26, 330], [-52, 358], [-76, 328], [-102, 354], [-116, 322], [-142, 340], [-138, 260, -132, 216], [0, 200, 56, 100]])
      a.draw(s, '#7a431b')
      a.clip(s, () => { for (const [u, v, p, q, r] of [[60, 170, 26, 13, -0.8], [20, 236, 24, 11, 0.5], [92, 262, 20, 12, 1], [-60, 262, 28, 12, 0.3], [-6, 304, 20, 10, 0], [104, 312, 18, 9, 0.4], [-104, 300, 18, 10, 1]]) { a.o(u, v, p, q, '#4a2610', 0, INK, r); a.o(u + 9, v + 8, p * 0.7, q * 0.6, '#4a2610', 0, INK, r + 0.5) } })
      a.draw(s, null, 6.5, INK)
      if (belly) { meat(-72, 226, 1.05, 0.34); thick([[116, 170], [150, 262], [36, 280]], 44); mitt(34, 278, PI, 'fist') }
      const h = L(near)
      const p = bend([-104, 150], h, max(76, hypot(h[0] + 104, h[1] - 150) / 2 + 8), 1)
      thick(p, 40)
      held?.()
      mitt(h[0], h[1], kind === 'point' ? PI + 0.06 : PI, kind === 'point' ? 'point' : 'fist')
      // his head
      a.at(0, bob, 1, 0, () => {
        const ear = [[94, -44], [112, -72, 134, -52], [142, -28, 116, -10], [102, -6, 96, -14]]
        a.f(ear, SKIN, 6.5, INK); a.l([[108, -46], [124, -46, 118, -26]], 3.6, INK)
        const f = poly([[-92, -58], [-84, -118, -20, -122], [70, -124, 92, -56], [98, -20, 98, 10], [112, 60, 92, 88], [50, 122, -30, 118], [-112, 118, -126, 56], [-128, 14, -96, -14], [-96, -40, -92, -58]])
        a.draw(f, SKIN)
        a.clip(f, () => { a.f([[-140, 26], [-90, 0, -60, 16], [-20, 40, 30, 10], [70, -20, 120, -20], [130, 140], [-140, 140]], '#cdb096'); a.f([[60, 60], [100, 20, 110, -20], [130, 130], [-20, 130]], '#bf9f84') })
        a.draw(f, null, 7, INK)
        bristles(26, (i) => [-108 + (i * 37) % 196, 34 + (i * 23) % 74], 9, (i) => 1.1 + hash(i) * 0.8, 3)
        bristles(9, (i) => [-70 + i * 19, -112 - 8 * sin((i * PI) / 8)], 15, (i) => -PI * 0.85 + i * 0.24, 3)
        a.l([[-52, -98], [-22, -108, 6, -100]], 3.4, INK); a.l([[-44, -86], [-20, -93, 0, -88]], 3.4, INK)
        for (const [u, q] of [[-64, 27], [-8, 30]]) {
          const e = motion.oval(u, -36, q, q * 0.9)
          a.draw(e, '#fff')
          a.clip(e, () => { a.o(u + 14 * look, -34, 7.5, 9, INK); const v = blink ? 30 : 12; a.b(u - 34, -70, 68, 22 + v, '#cbb8a4'); a.l([[u - 34, -48 + v], [u + 34, -48 + v]], 4.5, INK); if (!blink) { a.b(u - 34, -27, 68, 30, '#cbb8a4'); a.l([[u - 34, -27], [u + 34, -27]], 3.4, INK) } })
          a.draw(e, null, 4.5, INK)
        }
        a.f([[-98, -80], [-40, -70, 26, -74], [28, -56], [-40, -56, -94, -62]], INK, 4, INK)
        a.f([[-46, -18], [-84, -26, -82, 6], [-74, 26, -44, 22], [-18, 20, -22, -2]], SKIN, 6, INK)
        a.l([[-92, 38], [-20, 62, 44, 24]], 6, INK); a.l([[36, 16], [46, 22, 46, 32]], 5, INK)
        a.l([[-66, 78], [-60, 96]], 3.4, INK); a.l([[-56, 80], [-54, 98]], 3.4, INK); a.l([[-68, 92], [-46, 86]], 3.4, INK)
        for (const i of [-2, -1, 0, 1, 2]) a.l([[i * 5, -150], [i * 14, -182, i * 22, -196 - 5 * (i % 2)]], 4, INK)
        a.l([[0, -120], [0, -150]], 9, INK)
        bone(0, -150, 0.02 + 0.02 * sin(bob))
      })
    })
  }

  // ---- things ----
  /** A spear by the place where the hand is; r turns it, 0 points up. low, high: how far it goes. */
  const spear = (x, y, r, low = 150, high = 190) => a.at(x, y, 1, r, () => {
    a.l([[0, low], [5, low * 0.4], [-3, -high * 0.4], [0, -high]], 20, INK)
    a.l([[0, low - 3], [5, low * 0.4], [-3, -high * 0.4], [0, -high]], 10, '#6d4122')
    a.l([[2, low - 20], [6, low * 0.3]], 3, '#8d5a30')
    a.f([[-20, -high - 8], [-26, -high - 34], [0, -high - 98], [24, -high - 34], [18, -high - 8]], '#a6a5a5', 6, INK)
    a.f([[0, -high - 94], [22, -high - 34], [16, -high - 12], [2, -high - 12]], '#7f7f82')
    a.l([[0, -high - 88], [-4, -high - 50], [2, -high - 14]], 3, INK)
    for (const i of [0, 1, 2, 3]) a.l([[-11, -high + i * 9], [11, -high + 4 + i * 9]], 5, '#3a2415')
  })
  /** The bed; x, y the middle of its straw. */
  const bed = (x, y) => {
    a.o(x, y + 150, 420, 20, '#5a321466')
    for (const u of [-330, 322]) { a.b(x + u - 26, y + 60, 52, 92, '#5d371c', 6, INK, 6); a.l([[x + u - 8, y + 104], [x + u - 6, y + 146]], 3, INK) }
    a.b(x - 366, y + 44, 732, 52, '#6d4222', 6, INK, 14)
    for (let i = 0; i < 9; i++) a.l([[x - 330 + i * 76, y + 62 + 10 * hash(i)], [x - 280 + i * 76, y + 62 + 10 * hash(i + 4)]], 3, '#3f2411')
    for (const u of [-316, 300]) { a.l([[x + u - 24, y + 46], [x + u + 24, y + 94]], 8, '#b98d52'); a.l([[x + u + 24, y + 46], [x + u - 24, y + 94]], 8, '#b98d52') }
    motion.once('straw', x - 470, y - 90, 940, 190, () => {
      a.f([[x - 400, y + 20], [x - 300, y - 56, x, y - 50], [x + 320, y - 56, x + 400, y + 20], [x + 200, y + 66, x, y + 62], [x - 260, y + 66, x - 400, y + 20]], '#c08e35')
      for (let i = 0; i < 230; i++) {
        const h = (n) => hash(i * 5.7 + n)
        const u = (h(1) * 2 - 1) * 380
        const v = 18 - 62 * sqrt(max(0, 1 - (u / 400) ** 2)) * h(2) + 34 * h(3)
        const side = (u / 380) * 1.25 + (h(4) - 0.5) * 0.9
        const l = 46 + 34 * h(5)
        const [p, q] = [x + u + l * sin(side), y + v + l * 0.62 * Math.abs(cos(side)) * (h(6) > 0.35 ? 1 : -0.4)]
        a.f([[x + u - 6, y + v], [(x + u + p) / 2, y + v - 4, p, q], [(x + u + p) / 2, y + v + 8, x + u + 6, y + v + 5]], ['#d9ab4a', '#c7963a', '#e4bb5e', '#ad7c2b'][i % 4], 1.8, '#6e4a17')
      }
    })
  }
  const pillow = (x, y) => { a.f([[x - 124, y - 14], [x - 70, y - 60, x + 60, y - 48], [x + 122, y - 40, x + 118, y + 14], [x + 110, y + 54, x + 10, y + 50], [x - 90, y + 44, x - 124, y - 14]], '#b9ab93', 6, INK); a.f([[x - 100, y - 2], [x - 60, y - 14, x - 6, y + 34], [x - 60, y + 36, x - 100, y - 2]], '#8d8069', 4, INK); for (const i of [0, 1, 2]) a.l([[x - 80 + i * 22, y - 4 + i * 6], [x - 74 + i * 22, y + 16 + i * 6]], 3, INK); for (const [u, v] of [[-122, -20], [22, 56]]) a.o(x + u, y + v, 13, 11, '#b9ab93', 5, INK) }
  /** The fire, by the middle of its logs. */
  const fire = (x, y, t) => {
    a.g.save(); a.g.globalCompositeOperation = 'lighter'; a.o(x, y - 60, 330, 300, a.ball(x, y - 60, 330, '#ff9a2e44', '#ff8a1e18', '#ff8a1e00')); a.g.restore()
    const n = Math.floor(t * 10)
    const w = (i) => 14 * (hash(n + i * 7) - 0.5)
    const flame = (k, c, e) => a.at(x, y, k, 0, () => a.f([[-86, 0], [-124 + w(1), -80, -92 + w(2), -150], [-70, -110, -58, -110], [-60 + w(3), -210, -6 + w(4), -300 + w(5)], [0, -210, 32, -180], [50, -200, 56 + w(6), -232 + w(7)], [84, -150, 78, -110], [104, -130, 104 + w(8), -150], [124, -60, 86, 0], [0, 26, -86, 0]], c, e ? 6 / k : 0, '#8f2f0c'))
    flame(1, '#ef5a1c', true); flame(0.72, '#f98a22'); flame(0.42, '#ffd24a')
    for (const [p, q] of [[[-120, 26], [70, -14]], [[120, 26], [-70, -14]], [[-60, 34], [90, 26]]]) { a.l([[x + p[0], y + p[1]], [x + q[0], y + q[1]]], 38, INK); a.l([[x + p[0], y + p[1]], [x + q[0], y + q[1]]], 27, '#6d3f1f'); a.o(x + p[0], y + p[1], 13, 14, '#b9824a', 4, INK) }
    for (let i = 0; i < 6; i++) { const v = (t * 0.7 + hash(i)) % 1; a.see(1 - v, () => a.o(x - 90 + 200 * hash(i + 2) + 12 * sin(t * 4 + i), y - 190 - 230 * v, 6, 9, '#ff6a1e', 2, '#a8380c')) }
  }
  /** The stone before the door; r: how far it has rolled; k: narrower when it stands away. */
  const stone = (x, y, r = 0, k = 1) => a.at(x, y, k, 0, () => {
    a.o(20, 356, 260, 24, '#3a200e55')
    a.f([[-60, -346], [60, -384, 150, -330], [266, -220, 270, 20], [270, 250, 190, 330], [120, 372, 30, 352]], '#8a7350', 7, INK)
    const s = poly([[-40, -352], [130, -350, 206, -160], [262, 60, 180, 240], [120, 356, 0, 350], [-170, 340, -226, 150], [-280, -80, -200, -230], [-150, -340, -40, -352]])
    a.draw(s, '#bca475')
    a.clip(s, () => a.at(0, 0, 1, r, () => { a.o(-60, -80, 190, 230, '#c8b285'); for (const [u, v, p] of [[-120, -190, 1], [90, -140, -1], [-20, 30, 1], [110, 120, -1], [-130, 160, 1], [30, -260, 1], [60, 240, -1]]) { a.f([[u, v], [u + 16 * p, v + 20, u + 6, v + 48], [u + 28 * p, v + 24, u, v]], '#8a7350', 4, INK) } for (let i = 0; i < 14; i++) a.o(-170 + 340 * hash(i), -260 + 520 * hash(i + 20), 12, 9, '#a88f62') }))
    a.draw(s, null, 7, INK)
    for (const v of [-220, -60, 90, 200]) a.l([[226, v], [256, v + 4]], 4, INK)
  })
  /** Somebody knocks: three black bolts, x, y the place they point to. */
  const knock = (x, y, k) => { if (k > 0) for (const [u, v, r] of [[0, -110, 0.62], [-26, 0, 0.2], [0, 104, -0.24]]) a.at(x + u, y + v, k, r, () => a.f([[-196, -40], [-88, -24], [-96, -4], [2, 10], [-122, 24], [-112, 2], [-190, -8]], INK)) }
  /** Light round something great. k from 0 to 1. */
  const shine = (x, y, k, t) => {
    if (k <= 0) return
    a.see(k, () => { a.o(x, y, 330, 330, a.ball(x, y, 330, '#f0c63cdd', '#d9a92aaa', '#d9a92a00')); for (let i = 0; i < 12; i++) { const q = (i * PI) / 6 + 0.12 * sin(t * 3); const p = 306 + 24 * (i % 2); const e = p + 96 * k; a.l([[x + p * cos(q), y + p * sin(q)], [x + e * cos(q), y + e * sin(q)]], 14, '#ffe27a') } })
    for (let i = 0; i < 10; i++) { const s = new Path2D(); s.arc(x, y, 288, i * 0.628 + t * 0.4, i * 0.628 + 0.3 + t * 0.4); a.see(k, () => a.draw(s, null, 6, '#ffeaa0')) }
  }
  /** White lines beside a head: he hears it, he sweats. */
  const waves = (x, y, k) => a.see(k, () => { for (const i of [0, 1, 2]) { const s = new Path2D(); s.arc(x, y, 26 + i * 24, -0.7, 0.7); a.draw(s, null, 6, '#fff8e6') } })
  const drops = (x, y, k) => a.see(k, () => { for (const [u, v, r] of [[0, 0, 0.7], [-40, 54, 0.4], [-60, 112, 0.1], [-52, 168, -0.2]]) a.at(x + u, y + v, 1, r, () => a.l([[-8, -16], [-14, 14, 0, 16], [14, 14, 8, -14]], 6, '#fff8e6')) })
  return { lying, sitting, standing, visitor, spear, bed, pillow, fire, stone, knock, shine, waves, drops, meat }
})()
