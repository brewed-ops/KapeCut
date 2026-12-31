// The postman, the bicycle, the bag, the letter: thin dark lines, clear light, soft shade. MIT, see LICENSE.txt.
// Loaded after motion.js. A bicycle is placed by its crank; the ground is 205 px below it at k = 1, and it looks to the right.
const post = (() => {
  const { a, poly, mix } = motion
  const INK = '#1a1512'
  const LINE = '#2c241d'
  const GREEN = '#34605c'
  const SHADE = '#244643'
  const STEEL = '#aeb3b3'
  const { sin, cos, PI, hypot, sqrt, max, min, atan2 } = Math
  const bend = (p, q, l, d) => {
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]]
    const f = max(1, hypot(dx, dy))
    const h = sqrt(max(0, l * l - (f * f) / 4)) * d
    return [p, [p[0] + dx / 2 - (dy / f) * h, p[1] + dy / 2 + (dx / f) * h], q]
  }
  const R = 205
  /** A tube: a dark line with the colour on it and light along its upper side. */
  const tube = (p, w, c = GREEN, light = '#5d8b83') => { a.l(p, w + 5, LINE); a.l(p, w, c); a.at(0, -w * 0.22, 1, 0, () => a.l(p, w * 0.22, light)) }
  const wheel = (x, spin) => a.at(x, 0, 1, 0, () => {
    const s = new Path2D()
    for (let i = 0; i < 30; i++) { const q = spin + (i * PI) / 15; const b = q + (i % 2 ? 0.5 : -0.5); s.moveTo(16 * cos(b), 16 * sin(b)); s.lineTo((R - 22) * cos(q), (R - 22) * sin(q)) }
    a.draw(s, null, 1.7, '#4a4a48')
    a.o(0, 0, R - 12, R - 12, null, 24, '#2b2725')
    a.o(0, 0, R - 26, R - 26, null, 6, '#918d83')
    a.o(0, 0, R - 30, R - 30, null, 1.6, LINE)
    a.o(0, 0, R - 5, R - 5, null, 2.4, '#5b5550')
    a.o(0, 0, 17, 17, '#8b8f8e', 3, LINE)
    a.o(0, 0, 8, 8, '#d7d9d6', 2, LINE)
  })
  /** The guard over a wheel, from angle p to q. */
  const guard = (x, p, q) => { const s = new Path2D(); s.arc(x, 0, R + 9, p, q); a.draw(s, null, 21, LINE); a.draw(s, null, 16, GREEN); const u = new Path2D(); u.arc(x, 0, R + 13, p, q); a.draw(u, null, 4, '#5d8b83') }
  /** The whole bicycle. spin: how far the wheels have turned; turn: the pedals. The far pedal is behind. */
  const bike = (x, y, k, { spin = 0, turn = 0, r = 0 } = {}) => a.at(x, y, k, r, () => {
    wheel(-205, spin)
    wheel(380, spin)
    guard(-205, PI * 0.93, PI * 1.78)
    guard(380, PI * 1.14, PI * 1.86)
    const foot = (q) => { a.l([[0, 0], [62 * cos(q), 62 * sin(q)]], 13, LINE); a.l([[0, 0], [62 * cos(q), 62 * sin(q)]], 8, STEEL); a.b(62 * cos(q) - 26, 62 * sin(q) - 7, 52, 14, '#3a3532', 3, LINE, 5) }
    foot(turn + PI)
    a.l([[-205, -24], [-150, -30, -60, -30, 0, -34]], 4, LINE)
    a.l([[-205, 24], [-100, 30, 0, 36]], 4, LINE)
    tube([[-205, 0], [0, 0]], 11)
    tube([[-205, 0], [-36, -226]], 9)
    tube([[0, 0], [-46, -262]], 14)
    tube([[0, 0], [288, -176]], 14)
    tube([[-36, -230], [282, -234]], 14)
    a.f([[-216, -30], [-120, -46, -4, -44], [36, -40, 40, 0], [36, 40, 0, 44], [-110, 40, -214, 30], [-240, 0, -216, -30]], GREEN + 'ee', 3.4, LINE)
    a.f([[-200, 10], [-100, 24, 30, 18], [20, 38, 0, 40], [-110, 36, -208, 26]], SHADE)
    // the rack and its stays
    a.l([[-205, 0], [-238, -238]], 7, LINE); a.l([[-205, 0], [-238, -238]], 3.6, STEEL)
    a.l([[-205, 0], [-140, -232]], 7, LINE); a.l([[-205, 0], [-140, -232]], 3.6, STEEL)
    a.l([[-304, -246], [-90, -232], [-46, -196]], 13, LINE); a.l([[-304, -246], [-90, -232], [-46, -196]], 7, '#54706b')
    // the light at the back
    a.f([[-396, -120], [-412, -110, -410, -84], [-400, -76, -390, -78]], '#d8483a', 3, LINE)
    // the seat
    a.l([[-46, -262], [-54, -300]], 13, LINE); a.l([[-46, -262], [-54, -300]], 8, STEEL)
    a.f([[-112, -318], [-120, -300, -96, -290], [-40, -284, 10, -300], [30, -308, 16, -314], [-50, -326, -112, -318]], '#6d4226', 3.4, LINE)
    // fork, head, bars, lamp
    a.l([[380, 0], [340, -40, 318, -120], [288, -240]], 17, LINE); a.l([[380, 0], [340, -40, 318, -120], [288, -240]], 12, GREEN)
    tube([[276, -262], [304, -154]], 19)
    a.l([[276, -262], [266, -306]], 14, LINE); a.l([[276, -262], [266, -306]], 9, STEEL)
    a.l([[270, -304], [300, -346, 256, -338], [230, -330, 196, -322]], 15, LINE); a.l([[270, -304], [300, -346, 256, -338], [230, -330, 196, -322]], 10, STEEL)
    a.l([[222, -328], [178, -318]], 21, LINE); a.l([[222, -328], [178, -318]], 16, '#6d4226')
    a.f([[298, -300], [326, -326, 350, -324], [362, -300, 350, -266], [316, -266, 298, -286]], STEEL, 3.4, LINE)
    a.o(350, -295, 8, 29, '#f4efd9', 3, LINE, -0.05)
    a.l([[290, -270], [310, -284]], 8, LINE)
    a.o(0, 0, 25, 25, '#8b8f8e', 3.4, LINE)
    foot(turn)
  })
  /** Where a place of the bicycle is in the picture. */
  const on = (x, y, k, r = 0) => ([u, v]) => { const [p, q] = Array.isArray(k) ? [u * k[0], v * k[1]] : [u * k, v * k]; return [x + p * cos(r) - q * sin(r), y + p * sin(r) + q * cos(r)] }

  const bag = (x, y, k, r, open = 0) => a.at(x, y, k, r, () => {
    a.f([[-92, -44], [-104, 20, -88, 66], [0, 84, 84, 62], [98, 10, 86, -46]], '#8a4b27', 3.6, LINE)
    a.f([[56, -46], [70, 10, 58, 68], [84, 62], [98, 10, 86, -46]], '#6f3a1c')
    if (open > 0.05) a.f([[-88, -44], [-60, -44 - 90 * open, 30, -60 - 96 * open], [84, -90 * open - 40, 88, -46]], '#9a5830', 3.6, LINE)
    a.f([[-96, -50], [0, -62, 92, -50], [100, -20 - 14 * open, 88, 14 - 60 * open], [40, 28 - 70 * open, -10, 30 - 70 * open], [-60, 26 - 66 * open, -90, 8 - 54 * open], [-102, -20, -96, -50]], '#a35c32', 3.6, LINE)
    a.b(-16, 12 - 60 * open, 28, 24, '#cfcab8', 3, LINE, 3)
    a.b(-9, 20 - 60 * open, 14, 9, '#8a4b27', 2, LINE, 1)
  })
  /** The letter, by its middle. flat: 1 as it is, less when it turns in the air; front: no flap. */
  const letter = (x, y, k, r, flat = 1, front = false) => a.at(x, y, [k, k * flat], r, () => {
    const p = [[-100, -62], [100, -62], [100, 62], [-100, 62]]
    a.f(p, '#f7efd2', 3.2 / Math.sqrt(k), LINE)
    a.f([[-100, 62], [-6, -6], [6, -6], [100, 62]], '#efe4c0', 2.4 / Math.sqrt(k), LINE)
    if (!front) a.f([[-100, -62], [-8, 8], [0, 14, 8, 8], [100, -62]], '#fbf5de', 2.6 / Math.sqrt(k), LINE)
  })
  /** An open hand, fingers along r. */
  const hand = (x, y, k, r, shut = 0) => a.at(x, y, k, r, () => {
    a.o(6, 0, 17, 14, INK)
    for (const [q, l] of [[-0.75, 30], [-0.28, 40], [0.02, 43], [0.3, 40], [0.75, 28]]) a.l([[6, 0], [6 + l * (1 - 0.45 * shut) * cos(q * (1 - 0.5 * shut)), l * (1 - 0.45 * shut) * sin(q * (1 - 0.5 * shut))]], 8, INK)
  })
  const head = (x, y, k, r, { mouth = 'smile', blink = false, look = 0, up = 0 } = {}) => a.at(x, y, k, r, () => {
    a.o(0, 0, 90, 88, '#f3e8cc', 4, LINE)
    a.clip(motion.oval(0, 0, 88, 86), () => a.f([[-90, -60], [-70, 40, 0, 62], [50, 76, 80, 50], [40, 110], [-100, 100]], '#d9caa8'))
    for (const u of [16, 55]) blink ? a.l([[u + look - 8, -8 - up], [u + look, -3 - up, u + look + 8, -8 - up]], 4, INK) : a.o(u + look, -10 - up, 5.4, 10, INK)
    if (mouth === 'smile') a.l([[28 + look, 30], [46 + look, 36, 60 + look, 24]], 3.6, INK)
    else if (mouth === 'oh') a.o(44 + look, 32, 7, 9, INK)
    else a.l([[30 + look, 32], [58 + look, 30]], 3.6, INK)
    // the cap
    a.f([[-92, -14], [-122, -60, -88, -92], [-40, -128, 40, -122], [92, -112, 98, -78], [40, -64, -20, -40], [-60, -20, -92, -14]], '#76723c', 3.6, LINE)
    a.f([[-92, -14], [-108, -44, -96, -70], [-50, -50, 40, -78], [70, -88, 98, -80], [40, -64, -20, -40], [-60, -20, -92, -14]], '#5f5c2e')
    a.f([[28, -74], [80, -98, 112, -86], [122, -70, 104, -66], [70, -72, 36, -56]], '#76723c', 3.6, LINE)
  })
  const scarf = (x, y, k, t) => {
    const w = (n) => 9 * sin(t * 13 + n)
    a.at(x, y, k, 0, () => {
      a.f([[-20, -6], [-80, -30 + w(0), -112, -70 + w(1)], [-140, -100 + w(2), -150, -92 + w(2)], [-146, -40 + w(1), -100, -8 + w(0)], [-60, 14, -16, 14]], '#c93a26', 3.6, LINE)
      a.f([[-20, 0], [-90, -10 + w(3), -134, -22 + w(4)], [-168, -30 + w(5), -172, -20 + w(5)], [-140, 26 + w(4), -90, 28 + w(3)], [-40, 28, -16, 14]], '#e04a30', 3.6, LINE)
      a.f([[-26, -16], [10, 6, 46, -8], [56, 10, 40, 24], [44, 44, 28, 66], [4, 50, -4, 26], [-24, 16, -26, -16]], '#e04a30', 3.6, LINE)
      a.l([[2, 24], [16, 20, 26, 22]], 3, '#a82c1b')
      a.o(-6, 8, 15, 13, '#d1402a', 3.2, LINE)
    })
  }
  /**
   * The postman on the bicycle: both at once. far: where the far hand is in the picture, or nothing (on the bars).
   * m: the face; swing: the bag in radians; grip: 0 open hand, 1 it holds something.
   */
  const ride = (x, y, k, t, { spin = t * 9, turn = t * 5, far, m = {}, r = 0, swing = 0, open = 0, grip = 0, nod = 0, over } = {}) => {
    const q = Array.isArray(k) ? k[1] : k
    const at = on(x, y, k, r)
    const bob = 4 * sin(t * 10)
    const hip = at([-50, -330])
    const neck = at([96, -588 + bob])
    const L = 172 * q
    const w = 19 * q
    const pedal = (n) => at([62 * cos(turn + n) - 6, 62 * sin(turn + n) - 14])
    const leg = (n) => { const f = pedal(n); a.l(bend(hip, f, L * (Array.isArray(k) ? 1.02 : 1.09), -1), w, INK); a.at(f[0], f[1], Array.isArray(k) ? [k[0] * 1.2, k[1]] : k, r, () => a.f([[-18, -8], [-22, 12, 0, 13], [44, 13], [50, 2, 24, -4], [6, -14, -18, -8]], INK)) }
    leg(PI)
    if (!far) { a.l(bend(neck, at([238, -334]), 160 * q, 1), w, INK) }
    bike(x, y, k, { spin, turn, r })
    // the strap goes behind and before the body
    a.l([hip, neck], w * 1.05, INK)
    const b = at([-150, -372 + bob])
    a.l([[b[0] - 60 * q, b[1] - 40 * q], neck], 17 * q, LINE); a.l([[b[0] - 60 * q, b[1] - 40 * q], neck], 12 * q, '#8a4b27')
    bag(b[0], b[1], (Array.isArray(k) ? 0.86 : 1) * q, 0.38 + swing + r, open)
    a.l([[b[0] + 78 * q, b[1] + 8 * q], [neck[0] + 28 * q, neck[1] + 30 * q]], 17 * q, LINE); a.l([[b[0] + 78 * q, b[1] + 8 * q], [neck[0] + 28 * q, neck[1] + 30 * q]], 12 * q, '#a35c32')
    leg(0)
    const h = at([200, -330])
    a.l(bend([neck[0] + 2 * q, neck[1] + 18 * q], h, 172 * q, 1), w, INK)
    a.at(h[0], h[1], q, r, () => { a.o(0, 0, 25, 18, INK); for (let i = 0; i < 4; i++) a.o(-14 + i * 10, 10, 6, 11, INK) })
    if (far) { const p = bend([neck[0] + 20 * q, neck[1] + 16 * q], far, 172 * q, 1); a.l(p, w, INK); over?.(); hand(far[0], far[1], q * 1.3, atan2(far[1] - p[1][1], far[0] - p[1][0]), grip) }
    scarf(neck[0], neck[1], q, t)
    head(neck[0] + 32 * q, neck[1] - 88 * q, q, 0.03 * sin(t * 5) + nod, m)
  }
  /** A house close to us that slides by: a wall with green shutters. x: its right edge. */
  const wall = (x) => {
    a.f([[x, -40], [x - 60, 1120], [x - 1500, 1120], [x - 1500, -40]], a.grad(x - 1200, 0, x, 0, '#8c7f64', '#a5967a', '#82755d'))
    const shut = (p, q, u, v) => {
      // p, q: the left and right edge; u, v: how far the lines run up and down
      a.f([[p, u[0]], [q, u[1]], [q - 22, v[1]], [p - 22, v[0]]], '#24503a', 5, '#16291f')
      for (let i = 1; i < 14; i++) { const f = i / 14; a.l([[p + 20 - 22 * f, u[0] + (v[0] - u[0]) * f], [q - 16 - 22 * f, u[1] + (v[1] - u[1]) * f]], 13, i % 2 ? '#2f6749' : '#1a3c2b') }
    }
    a.f([[x - 370, -20], [x - 90, 100], [x - 130, 900], [x - 440, 980]], '#b3a88d')
    shut(x - 320, x - 118, [80, 160], [860, 820])
    a.f([[x - 1250, -40], [x - 580, -40], [x - 640, 1010], [x - 1250, 1060]], '#b3a88d')
    shut(x - 1200, x - 640, [-60, -40], [960, 900])
  }
  /** The pavement close to us: stones in rows. top: its upper edge at the left; it falls 190 px to the right; go: how far it has slid. */
  const stones = (top, go) => {
    const fall = (x) => top + (190 * x) / 1920
    a.f([[-20, fall(0) - 46], [1940, fall(1940) - 40], [1940, 1120], [-20, 1120]], '#8f8877')
    const rows = [[-44, -4], [0, 34], [38, 92], [97, 182], [188, 318], [326, 520], [530, 800]]
    rows.forEach(([p, q], i) => {
      const w = [330, 190, 230, 290, 370, 470, 600][i]
      const speed = go * (1 + i * 0.12)
      for (let n = Math.floor((-speed - 900) / w); n * w + speed < 2500; n++) {
        const h = (z) => motion.hash(n * 3.7 + i * 17.3 + z)
        const x = n * w + speed + i * 57
        const lean = -(q - p) * 0.55
        const c = ['#d8cfba', '#cdc4ae', '#c4bba6', '#dcd4c1', '#bfb7a5'][Math.floor(h(1) * 5)]
        const g = 5 + i
        const y = (u, v) => fall(u) + v
        a.f([[x + g, y(x, p) + 5 * h(2)], [x + w * 0.5, y(x + w / 2, p) - 4 * h(3), x + w - g, y(x + w, p) + 6 * h(4)], [x + w - g + lean + 14 * h(5), y(x + w, q) - g], [x + w * 0.5 + lean, y(x + w / 2, q) + 3 - g, x + g + lean, y(x, q) - g + 5 * h(6)]], c, 3, '#6d6657')
      }
    })
    a.f([[-20, fall(0) - 4], [1940, fall(1940) - 2], [1940, fall(1940) + 12], [-20, fall(0) + 10]], '#6d665788')
  }
  /** The shade of a tree on the ground. */
  const shade = (x, y, k) => a.at(x, y, [k, k * 0.32], -0.03, () => { const s = new Path2D(); for (let i = 0; i < 26; i++) { const h = (n) => motion.hash(i * 2.9 + n); s.addPath(motion.oval(-700 + 1400 * h(1), -170 + 340 * h(2), 70 + 90 * h(3), 34 + 46 * h(4), h(5))) } a.draw(s, '#4a566e8c') })
  return { stones, shade, bike, ride, bag, letter, hand, head, wall, on }
})()
