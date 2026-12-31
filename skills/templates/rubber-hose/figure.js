// The figure: a white ball of a head with two hairs, one line for the body, hoses for limbs, white gloves and black shoes.
const figure = (() => {
  const { INK, WHITE, path, oval, hose, put, ink, keyed } = motion
  const GREY = '#8f8d88'

  // ---- gloves, drawn for a palm about 40 wide. The arm comes in from the left; the fingers point right. ----
  const finger = (g, x, y, X, Y, w = 19) => {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(X, Y)
    ink(g, w + 5)
    ink(g, w, WHITE)
  }
  const palm = (g, x = 2, y = 0, rx = 23, ry = 20) => {
    oval(g, x, y, rx, ry, 0, WHITE, 2.6)
  }
  const cuff = (g) => {
    path(g, 'M-29 -12Q-37 0 -29 12Q-22 17 -19 10L-19 -10Q-22 -17 -29 -12Z', WHITE, 2.6)
  }
  const HANDS = {
    // three fingers spread and a thumb
    open(g) {
      finger(g, 6, 14, 22, 36, 15) // thumb
      finger(g, 14, 9, 50, 17)
      finger(g, 16, 0, 58, -3)
      finger(g, 12, -9, 48, -23)
      palm(g)
      path(g, 'M14 9L30 13M15 0L32 -1M12 -9L28 -16', null, 13, WHITE)
      path(g, 'M-6 -7L10 -9M-6 1L12 0M-5 9L9 9', null, 2.4)
      cuff(g)
    },
    // the same, seen from the palm: no lines on the back
    stop(g) {
      finger(g, 0, -14, 12, -34, 15)
      finger(g, 14, -8, 50, -20)
      finger(g, 16, 1, 60, -1)
      finger(g, 13, 10, 48, 18)
      palm(g)
      path(g, 'M14 -8L30 -13M15 1L34 0M12 10L30 14', null, 13, WHITE)
      path(g, 'M-6 9Q6 14 12 2', null, 2.2)
      cuff(g)
    },
    // laid flat on a cheek, the fingers close together
    cheek(g) {
      finger(g, 0, -14, 20, -34, 16)
      for (const [y, l] of [[-13, 48], [-1, 58], [11, 52]]) finger(g, 12, y, l, y * 1.25, 19)
      palm(g, 0, 0, 24, 22)
      path(g, 'M10 -12L30 -13M10 -1L34 -1M10 10L30 12', null, 15, WHITE)
      path(g, 'M20 -7L34 -7M20 5L36 6', null, 2.2)
      cuff(g)
    },
    fist(g) {
      palm(g, 8, 0, 26, 24)
      for (const [x, y] of [[26, 13], [31, 0], [26, -13]]) finger(g, x - 8, y, x, y, 14)
      path(g, 'M-8 -8L8 -9M-8 1L9 0M-7 9L6 10', null, 2.4)
      finger(g, 2, 17, 17, 21, 13)
      cuff(g)
    },
    point(g) {
      finger(g, 14, -9, 74, -14, 17)
      palm(g, 6, 0, 25, 21)
      for (const [x, y] of [[29, 5], [24, 17]]) finger(g, x - 11, y, x, y, 14)
      finger(g, 4, -8, 20, 4, 14)
      path(g, 'M13 -10L28 -11', null, 14, WHITE)
      cuff(g)
    },
  }
  const hand = (g, kind, x, y, turn, s, flip = 1) => put(g, x, y, turn, [s, s * flip], () => HANDS[kind](g))

  /** A shoe from the ankle to the toe. s: its size, 1 beside a head of 91. */
  const shoe = (g, a, toe, s, up = -1) => {
    const turn = Math.atan2(toe[1] - a[1], toe[0] - a[0])
    put(g, a[0], a[1], turn, [s, s * Math.sign(Math.cos(turn) || 1) * -up], () => path(g, 'M-10 8Q-11 -8 4 -7Q26 -9 42 -18Q66 -28 82 -16Q94 -4 84 9Q74 15 40 13L0 13Q-9 13 -10 8Z', INK, 2))
  }

  // ---- the face, in head radii, looking to the right ----
  const eye = (g, x, y, rx, ry, lean = 0, bite = 0.62) => {
    put(g, x, y, lean, 1, () => {
      oval(g, 0, 0, rx, ry, 0, INK)
      g.beginPath() // the pie cut
      g.moveTo(-rx * 0.1, ry * 0.18)
      g.lineTo(-rx * 1.3, ry * (0.18 + bite * 0.75))
      g.lineTo(-rx * 1.3, ry * (0.18 - bite * 0.2))
      g.closePath()
      g.fillStyle = WHITE
      g.fill()
    })
  }
  const nose = (g, x = 0.62, y = 0.06) => path(g, `M${x - 0.13} ${y - 0.03}Q${x + 0.02} ${y - 0.16} ${x + 0.14} ${y - 0.12}Q${x + 0.25} ${y - 0.04} ${x + 0.16} ${y + 0.08}Q${x + 0.03} ${y + 0.16} ${x - 0.09} ${y + 0.11}`, WHITE, 0.026)
  const line = (g, d, w = 0.026, c = INK) => path(g, d, null, w, c)
  const brows = (g, sad = 1, x = 0) => line(g, `M${x - 0.12} ${-0.3 - 0.06 * sad}Q${x - 0.02} -0.56 ${x + 0.14} -0.6M${x + 0.36} -0.66Q${x + 0.5} -0.66 ${x + 0.62} ${-0.58 + 0.06 * sad}`, 0.05)
  /** An open, shaking mouth. teeth: with the upper row. */
  const cry = (g, x, y, s, teeth) => put(g, x, y, 0, s, () => {
    const d = 'M-0.4 0.34Q-0.42 0.02 -0.2 -0.06Q0.1 -0.2 0.4 -0.14Q0.33 0.06 0.44 0.3Q0.16 0.24 0.02 0.36Q-0.2 0.5 -0.4 0.34Z'
    path(g, d, INK, 0.03 / s)
    g.save()
    g.clip(new Path2D(d))
    oval(g, -0.16, 0.38, 0.24, 0.17, -0.2, GREY)
    if (teeth) {
      path(g, 'M-0.5 -0.3L0.6 -0.3L0.5 0Q0.1 -0.04 -0.4 0.12Z', WHITE, 0.024 / s)
      line(g, 'M-0.18 -0.2L-0.16 0.04M0 -0.2L0.01 0M0.18 -0.2L0.18 -0.02', 0.022 / s)
    }
    g.restore()
    line(g, 'M-0.5 0.22Q-0.52 0.52 -0.2 0.56', 0.028 / s)
  })
  const shut = (g, x = 0, y = 0) => put(g, x, y, 0, 1, () => {
    line(g, 'M-0.06 -0.2Q0.12 -0.1 0.32 -0.08Q0.12 -0.06 0 0.04M0.76 -0.22Q0.62 -0.1 0.46 -0.08Q0.62 -0.04 0.74 0.02', 0.042)
    line(g, 'M0.42 -0.3L0.44 -0.16M0.33 -0.26L0.36 -0.16', 0.022)
  })
  const FACES = {
    happy(g, s) {
      line(g, 'M0.04 -0.5Q0.12 -0.64 0.27 -0.62M0.44 -0.66Q0.58 -0.7 0.66 -0.58', 0.036)
      if (s.blink) line(g, 'M0.1 -0.2Q0.22 -0.28 0.33 -0.2M0.5 -0.24Q0.6 -0.3 0.68 -0.22', 0.04)
      else eye(g, 0.2, -0.16, 0.115, 0.24, 0.04), eye(g, 0.62, -0.2, 0.1, 0.22, 0.04)
      nose(g, 0.6, 0.12)
      line(g, 'M-0.18 0.26Q0.06 0.56 0.5 0.46M-0.26 0.3Q-0.18 0.28 -0.14 0.2', 0.03)
    },
    wince(g) {
      line(g, 'M-0.16 -0.34Q-0.02 -0.44 0.05 -0.56M0.26 -0.6Q0.46 -0.52 0.58 -0.44', 0.055)
      shut(g)
      nose(g, 0.52, 0.02)
      const d = 'M-0.5 0.6Q-0.46 0.24 -0.12 0.24Q0.2 0.18 0.44 0.28Q0.5 0.4 0.34 0.5Q0.1 0.5 -0.1 0.58Q-0.3 0.72 -0.5 0.6Z'
      path(g, d, WHITE, 0.04)
      line(g, 'M-0.44 0.46Q0 0.3 0.42 0.4M-0.24 0.27L-0.22 0.62M-0.04 0.24L-0.02 0.54M0.14 0.23L0.16 0.5M0.3 0.25L0.3 0.49', 0.026)
      line(g, 'M-0.56 0.5Q-0.62 0.72 -0.36 0.8M0.2 0.66Q0.34 0.66 0.44 0.58', 0.026)
    },
    grim(g) {
      line(g, 'M-0.14 -0.36Q0.02 -0.46 0.1 -0.56M0.3 -0.6Q0.46 -0.54 0.6 -0.44', 0.05)
      shut(g)
      nose(g, 0.54, 0.04)
      line(g, 'M-0.28 0.6Q0 0.44 0.28 0.52M-0.2 0.68Q0 0.6 0.2 0.62', 0.034)
    },
    oh(g, s) {
      line(g, 'M-0.2 -0.44Q-0.08 -0.52 -0.02 -0.68M0.18 -0.86Q0.32 -0.9 0.5 -0.8M0 -0.74Q0.08 -0.84 0.06 -0.9', 0.046)
      if (s.up) oval(g, 0.13, -0.4, 0.26, 0.38, -0.25, WHITE, 0.026), oval(g, 0.52, -0.56, 0.2, 0.3, -0.3, WHITE, 0.024)
      eye(g, 0.12 + 0.02 * (s.up ?? 0), -0.3 - 0.12 * (s.up ?? 0), 0.12, 0.23, -0.25)
      eye(g, 0.52, -0.42 - 0.18 * (s.up ?? 0), 0.11, 0.2, -0.3)
      nose(g, 0.6, -0.06 - 0.04 * (s.up ?? 0))
      oval(g, 0.3, 0.52, 0.085, 0.14, 0.3, INK)
      oval(g, 0.28, 0.6, 0.05, 0.045, 0.3, GREY)
      line(g, 'M0.16 0.72Q0.28 0.82 0.38 0.7', 0.024)
    },
    shock(g, s) {
      const j = s.shake ?? 0
      line(g, 'M-0.42 -0.72Q-0.34 -0.84 -0.42 -0.98M0.24 -0.98Q0.42 -1.04 0.52 -0.9', 0.06)
      oval(g, -0.12 + j, -0.25, 0.34, 0.47, -0.08, WHITE, 0.028)
      oval(g, 0.52 + j, -0.38, 0.28, 0.42, -0.05, WHITE, 0.028)
      line(g, 'M-0.5 -0.45Q-0.6 -0.1 -0.36 0.2M0.84 -0.6Q0.94 -0.3 0.82 0', 0.022)
      eye(g, 0.05 - j, -0.17, 0.045, 0.07)
      eye(g, 0.5 - j, -0.3, 0.04, 0.06)
      nose(g, 0.5, 0)
      cry(g, 0.12, 0.46, 0.95, false)
    },
    worry(g, s) {
      brows(g, 1, 0.12)
      eye(g, 0.2, 0.06, 0.1, 0.23, 0.12)
      eye(g, 0.64, 0.06, 0.1, 0.21, 0.12)
      line(g, 'M-0.14 0.2Q-0.1 0.3 -0.02 0.32M0.76 0.18Q0.84 0.24 0.84 0.32', 0.02)
      nose(g, 0.56, 0.36)
      cry(g, 0, 0.6, 0.78, false)
    },
    squint(g) {
      brows(g, 1, 0.1)
      shut(g, -0.02, 0.1)
      nose(g, 0.56, 0.18)
      cry(g, 0.02, 0.52, 0.7, false)
    },
    fear(g) {
      line(g, 'M-0.32 -0.24Q-0.18 -0.3 -0.16 -0.4M0.24 -0.76Q0.42 -0.84 0.6 -0.7M-0.04 -0.72Q0.02 -0.78 0.02 -0.86', 0.05)
      eye(g, 0.12, -0.27, 0.13, 0.25, -0.2)
      eye(g, 0.5, -0.45, 0.12, 0.22, -0.3)
      nose(g, 0.62, -0.14)
      cry(g, 0.22, 0.36, 0.95, true)
    },
    spit(g) {
      line(g, 'M-0.24 -0.16Q0.04 -0.1 0.2 -0.24M0.48 -0.24Q0.6 -0.1 0.78 -0.08', 0.055)
      line(g, 'M-0.2 0.04Q0.04 0.06 0.28 0.18Q0.06 0.16 -0.14 0.26M0.84 0.06Q0.66 0.1 0.5 0.2Q0.66 0.18 0.8 0.22', 0.036)
      nose(g, 0.62, 0.42)
      oval(g, 0.42, 0.7, 0.13, 0.12, 0, WHITE, 0.028)
      oval(g, 0.42, 0.72, 0.045, 0.08, 0.4, INK)
      oval(g, 0.4, 0.86, 0.1, 0.07, 0, WHITE, 0.026)
    },
    // heavy lids. at: 0 looks right, 1 looks at us
    droop(g, s) {
      const a = s.at ?? 0
      const m = (p, q) => motion.mix(p, q, a)
      for (const [x, y, k] of [[m(0.2, -0.24), m(-0.24, -0.26), m(1, 0.92)], [m(0.7, 0.3), m(-0.3, -0.26), m(0.72, 0.92)]]) {
        const slit = s.lids ? 0.13 : 0.05 // where the lid ends
        oval(g, x, y, 0.25 * k, 0.29, 0, WHITE)
        g.save()
        g.beginPath()
        g.ellipse(x, y, 0.25 * k, 0.29, 0, 0, 7)
        g.clip()
        oval(g, x + m(0.09, 0.02) * k, y + slit + 0.05, 0.085, 0.12, 0, INK)
        g.fillStyle = '#bcbab3'
        g.fillRect(x - 0.4, y - 0.4, 0.8, 0.4 + slit)
        g.fillRect(x - 0.4, y + 0.22, 0.8, 0.2)
        g.restore()
        line(g, `M${x - 0.27 * k} ${y + slit + 0.02}Q${x} ${y + slit - 0.02} ${x + 0.27 * k} ${y + slit}`, 0.034)
        line(g, `M${x - 0.25 * k} ${y - 0.02}Q${x - 0.2 * k} ${y - 0.29} ${x} ${y - 0.29}Q${x + 0.2 * k} ${y - 0.29} ${x + 0.25 * k} ${y - 0.02}M${x - 0.2 * k} ${y + 0.22}Q${x} ${y + 0.31} ${x + 0.2 * k} ${y + 0.21}`, 0.018)
      }
      line(g, `M${m(-0.08, -0.5)} ${m(-0.36, -0.5)}Q${m(0.1, -0.28)} -0.52 ${m(0.24, -0.16)} -0.68M${m(0.5, 0.14)} -0.7Q${m(0.62, 0.28)} -0.56 ${m(0.84, 0.5)} ${m(-0.48, -0.5)}`, 0.055)
      nose(g, m(0.64, 0.04), m(0.02, 0.1))
      if (s.mouth === 'flat') line(g, 'M-0.56 0.52Q-0.2 0.38 0.3 0.52M-0.6 0.46Q-0.62 0.54 -0.54 0.58M-0.2 0.5Q-0.08 0.56 0.06 0.5', 0.03)
      else {
        oval(g, 0.48, 0.6, 0.085, s.mouth === 'puff' ? 0.06 : 0.16, 0.2, INK)
        line(g, 'M0.42 0.38Q0.56 0.32 0.66 0.44M0.36 0.78Q0.5 0.9 0.6 0.74', 0.026)
      }
    },
  }

  const hairs = (g, sway) => {
    const h = (x, bx, tx, ty) => {
      g.beginPath() // a stroke of the brush: thick at the root, a point at the tip
      g.moveTo(x - 0.035, -0.93)
      g.quadraticCurveTo(bx - 0.05 + sway * 0.4, -1.32, tx + sway, ty)
      g.quadraticCurveTo(bx + 0.06 + sway * 0.4, -1.28, x + 0.035, -0.94)
      g.fillStyle = INK
      g.fill()
      ink(g, 0.018)
    }
    h(-0.2, -0.34, -0.28, -1.6)
    h(-0.02, 0.02, 0.34, -1.62)
  }
  const wetHair = (g) => {
    path(g, 'M-0.98 -0.3Q-0.92 -0.42 -0.94 -0.5Q-0.98 -0.62 -0.86 -0.72Q-0.62 -0.98 -0.3 -1.04Q-0.18 -1.12 0 -1.02Q0.3 -1.1 0.56 -0.98Q0.5 -0.92 0.62 -0.84Q0.86 -0.7 0.84 -0.62Q0.92 -0.5 1 -0.36Q0.86 -0.44 0.8 -0.52Q0.84 -0.4 0.8 -0.32Q0.7 -0.44 0.66 -0.6Q0.5 -0.76 0.36 -0.74Q0.4 -0.6 0.34 -0.5Q0.26 -0.62 0.24 -0.76Q0.08 -0.82 -0.04 -0.72Q-0.16 -0.56 -0.14 -0.4Q-0.26 -0.52 -0.26 -0.72Q-0.44 -0.68 -0.48 -0.5Q-0.5 -0.36 -0.44 -0.24Q-0.6 -0.36 -0.62 -0.58Q-0.76 -0.5 -0.76 -0.24Q-0.86 -0.34 -0.84 -0.48Q-0.92 -0.42 -0.98 -0.3Z', INK, 0.02)
    path(g, 'M-0.6 -0.84Q-0.4 -0.96 -0.2 -0.94M0.36 -0.92Q0.52 -0.84 0.6 -0.72', null, 0.018, '#6f7a80')
  }
  /** The head: r is its radius. face: a name of FACES. wet: 0 to 1, beads of water run down. */
  const head = (g, x, y, r, turn, { face = 'happy', hair = 'two', sway = 0, squash = 1, wet = 0, f = 0, ...s }) =>
    put(g, x, y, turn, [r / Math.sqrt(squash), r * squash], () => {
      if (hair === 'two') hairs(g, sway)
      oval(g, 0, 0, 1, 1, 0, WHITE, 0.03)
      FACES[face](g, s)
      if (hair === 'wet') wetHair(g)
      if (wet) [[-0.82, -0.3], [-0.55, -0.6], [-0.62, 0.22], [0.8, -0.35], [-0.4, 0.5], [0.72, 0.5]].forEach(([a, b], i) => {
        const run = ((f / 34 + motion.hash(i)) % 1) * 0.3
        water.bead(g, a * (1 - run * 0.2), b + run, 0.075 * wet)
      })
    })

  /**
   * One pose from keys. Each row: [frame, head x y turn, neck x y, hip x y, back arm: bend x y, wrist x y, hand turn,
   * front arm the same, back leg: knee x y, ankle x y, toe x y, front leg the same]. r: the head's radius.
   */
  const draw = (g, rows, f, o) => {
    const k = keyed(rows, f)
    const at = (i) => [k[i], k[i + 1]]
    const [w, s, r] = [o.w ?? 9.5, o.s ?? 1, o.r ?? 91]
    const [neck, hip] = [at(3), at(5)]
    const legs = k.length > 17
    if (legs && o.shade !== 0) {
      const y = o.floor ?? 948
      const x = (k[19] + k[25]) / 2
      const c = g.createRadialGradient(0, 0, 5, 0, 0, 130)
      c.addColorStop(0, `rgba(30,32,28,${0.42 * (o.shade ?? 1)})`)
      c.addColorStop(1, 'rgba(30,32,28,0)')
      put(g, x + 30, y, 0, [1.25, 0.17], () => ((g.fillStyle = c), g.fillRect(-140, -140, 280, 280)))
    }
    const arm = (i, kind, flip) => {
      hose(g, neck, at(i), at(i + 2), w)
      if (kind) hand(g, kind, k[i + 2] + Math.cos(k[i + 4]) * 27 * s, k[i + 3] + Math.sin(k[i + 4]) * 27 * s, k[i + 4], s, flip)
    }
    const leg = (i) => {
      hose(g, hip, at(i), at(i + 2), w)
      shoe(g, at(i + 2), at(i + 4), s, o.soles)
    }
    const [back, front] = o.hands ?? ['open', 'open']
    if (!o.armsOver) arm(7, back, o.flip?.[0])
    if (legs) leg(17), leg(23)
    const mid = o.lean ?? 0
    hose(g, neck, [(neck[0] + hip[0]) / 2 - mid, (neck[1] + hip[1]) / 2], hip, w)
    if (!o.frontOver) arm(12, front, o.flip?.[1])
    if (o.armsOver) arm(7, back, o.flip?.[0])
    head(g, k[0], k[1], r, k[2], { f, ...o.head })
    if (o.frontOver) arm(12, front, o.flip?.[1])
    return { head: [k[0], k[1]], neck, hip, k }
  }
  return { draw, head, hand, shoe, HANDS, FACES }
})()
