// The white room: blocks on the walls, a floor with a grid and a gap in it, a bridge of glass, light. MIT, see LICENSE.txt.
// Loaded after figure.js.
const place = (() => {
  const { a, clamp, pop, out, e, hash } = motion
  // the floor runs to one point; y 664 is its far edge
  const [VX, VY, FAR] = [915, 576, 664]
  const on = (X, y) => [VX + (X * (y - VY)) / (FAR - VY), y]
  const PANELS = [
    [[0, -200], [85, -170], [85, 258], [0, 235]], [[90, 60], [256, 130], [256, 292], [90, 246]], [[180, -60], [256, -30], [256, 115], [185, 82]], [[78, 292], [258, 320], [245, 480], [80, 470]],
    [[333, 352], [420, 365], [420, 522], [335, 520]], [[1603, 95], [1848, -30], [1848, 212], [1603, 280]], [[1740, 250], [1960, 190], [1960, 370], [1745, 398]], [[1603, 430], [1850, 398], [1850, 655], [1603, 650]],
    // higher up, for 9:16
    [[470, -470], [640, -420], [640, -250], [476, -290]], [[420, -240], [520, -214], [520, -40], [420, -60]], [[1190, -520], [1400, -590], [1400, -360], [1190, -310]], [[1330, -270], [1500, -320], [1500, -90], [1336, -60]], [[1240, 60], [1380, 30], [1380, 190], [1244, 200]],
  ]
  /** The walls. drift: how far they have moved. */
  const walls = (drift = 0) => {
    a.b(-700, -1200, 3400, 3200, '#f3f5f7')
    a.b(-700, -1200, 3400, 3200, a.ball(940, 60, 1250, '#ffffff', '#fbfcfd', '#f0f2f5', '#dfe4e8'))
    for (const i of [0, 1, 2]) a.o(940, 20, 280 + i * 190, 200 + i * 150, ['#ffffff', '#ffffff88', '#ffffff55'][i])
    a.at(drift, 0, 1, 0, () => PANELS.forEach((p, i) => {
      const side = p[0][0] < 900 ? 0 : 1
      const [u, v] = side ? [p[1], p[2]] : [p[0], p[3]]
      a.f(p, a.grad(p[0][0], p[0][1], p[2][0], p[2][1], '#eaeef1', '#f2f5f6'))
      a.f([p[3], p[2], [p[2][0] + 4, p[2][1] + 13], [p[3][0], p[3][1] + 13]], '#dde2e6')
      a.f([u, [u[0] + (side ? 14 : 13), u[1] + 6], [v[0] + (side ? 14 : 13), v[1]], v], hash(i) > 0.4 ? '#d6dbe1' : '#e0e4e9')
    }))
  }
  const grid = (from, to, near, shift) => {
    a.clip(motion.poly([on(from, FAR), on(to, FAR), on(to, near), on(from, near)]), () => {
      a.b(-900, FAR, 3800, near - FAR, a.grad(0, FAR, 0, 1000, '#fcfdfd', '#f1f3f6', '#e6e9ee'))
      for (let X = -1400; X < 1500; X += 76) { const Z = X - (shift % 76); a.l([on(Z, FAR), on(Z, near)], 4, '#d9dde4') }
      for (let i = 0; i < 26; i++) { const y = VY + 88 / (1 - i * 0.052); if (y > FAR && y < near) a.l([[-900, y], [2900, y]], 1.6 + (y - FAR) / 110, '#d8dce3') }
    })
  }
  /** The floor with its gap. shift: how far away the gap still is, in steps at the far edge. */
  const floor = (shift = 0) => {
    const [l, r, low] = [-81 + shift, 247 + shift, 1700]
    const [p, q] = [on(l, FAR), on(r, FAR)]
    // the block on the left, seen past its edge
    a.f([p, [p[0], low], on(l, low)], a.grad(on(l, 1000)[0], 0, p[0], 0, '#b9bfca', '#d9dde4', '#e6e9ee'))
    grid(-1500, l, low, -shift)
    for (const k of [0.32, 0.5]) { const x = p[0] - (p[0] - on(l, 1080)[0]) * k; a.l([[x, 0 + VY + ((x - VX) * (FAR - VY)) / l], [x, low]], 2, '#c3c9d3') }
    // the one on the right: its side, its front, its top
    const c = on(r, 862)
    a.f([q, c, [c[0], low], [q[0], low]], a.grad(q[0], 0, c[0], 0, '#d9dbe4', '#cdd2da', '#bfc5cf'))
    a.b(c[0], 862, 3000, low, a.grad(0, 862, 0, 1300, '#b2bac4', '#a9b1bc'))
    grid(r, 2600, 862, -shift)
  }
  /** A line of light that has been drawn as far as k. */
  const light = (k) => {
    const p = motion.poly([[858, 474], [1150, 474, 1530, 494, 1540, 552], [1536, 610, 1440, 662, 1352, 690], [900, 742, 420, 742, 420, 788]], false)
    const { g } = a
    g.save()
    g.setLineDash([2250 * k, 4000])
    for (const [w, c] of [[44, '#7fd6ee18'], [30, '#7fd6ee30'], [18, '#7fd6ee66'], [9, '#ffffff']]) a.draw(p, null, w, c)
    g.restore()
  }
  const X = [250, 610, 960, 1327, 1717]
  const UP = [425, 690, 960, 1244, 1537]
  /** The bridge: four panes, k 0 to 4 how many are there. */
  const bridge = (k) => {
    if (k <= 0) return
    const n = clamp(k / 4)
    a.see(n, () => { for (const [x, w, c] of [[250, 170, '#bfe6ef66'], [420, 414, '#e3ecf288'], [1162, 380, '#d6e6ee88'], [1542, 176, '#a9cfdc77']]) a.b(x, 876, w, 260, a.grad(0, 876, 0, 1136, c, '#ffffff00')) })
    for (let i = 0; i < 4; i++) {
      const q = clamp(k - i)
      if (q <= 0) continue
      a.see(q * 2, () => a.at(0, 26 * (1 - pop(q, 0, 1)), 1, 0, () => {
        const s = motion.poly([[UP[i], 788], [UP[i + 1], 788], [X[i + 1], 858], [X[i], 858]])
        a.draw(s, a.grad(X[i], 788, X[i + 1], 858, '#a6dfeeee', '#c4eef7ee', '#9bd8eaee'), 2.6, '#5f9fb8')
        a.clip(s, () => { for (const o of [40, 150]) a.f([[UP[i] + o + 90, 788], [UP[i] + o + 150, 788], [X[i] + o + 60, 858], [X[i] + o, 858]], '#ffffff66') })
        a.f([[X[i], 858], [X[i + 1], 858], [X[i + 1], 876], [X[i], 876]], '#79bcd2', 2.4, '#4f8ea8')
      }))
    }
  }
  const TICKS = [500, 800, 1120, 1450]
  /** A green tick over pane i, t seconds after the step on it. */
  const tick = (i, t) => {
    if (t <= 0) return
    const [x, y] = [TICKS[i], 824]
    const p = (k, w, c) => a.at(x, k ? y : y - 78 - 14 * out(t, 0, 0.5), k ? [0.62, 0.3] : pop(t, 0, 0.25), 0, () => a.l([[-42, 0], [-14, 28], [44, -34]], w, c))
    a.see(1 - e(t, 1.3, 1.9), () => { a.o(x, y, 74 * out(t, 0, 0.3), 14 * out(t, 0, 0.3), null, 4, '#4cb84f'); p(1, 15, '#4cb84f') })
    a.see(1 - e(t, 0.55, 0.95), () => p(0, 17, '#45b649'))
  }
  /** Dust: white balls with a soft lower edge, t seconds old. */
  const dust = (x, y, t, k = 1, n = 5) => {
    if (t < 0 || t > 0.9) return
    a.see(1 - e(t, 0.5, 0.9), () => { for (let i = 0; i < n; i++) { const r = k * (13 + 15 * hash(i + x)) * out(t, 0, 0.25); const [u, v] = [x + k * (i - n / 2) * 15 * (1 + t), y - k * 26 * hash(i * 3 + x) - 26 * t]; a.o(u + 2, v + 5, r, r, '#ccd2dc'); a.o(u, v, r, r, '#ffffff') } })
  }
  const chips = (t) => { if (t > 0 && t < 1.2) for (let i = 0; i < 12; i++) a.at(1000 + (hash(i) - 0.5) * 340 * (0.6 + t), 900 + (hash(i + 7) - 0.6) * 190 + 160 * t * t, 1, i + t * 4, () => a.f([[-8, -6], [8, -8], [6, 8], [-7, 7]], '#ffffff', 2, '#ccd2dc')) }
  return { walls, floor, light, bridge, tick, dust, chips }
})()
