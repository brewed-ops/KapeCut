// The one with the red hat, and the small one who runs too far. MIT, see LICENSE.txt.
// Loaded after motion.js. x, y is the floor under them.
const figure = (() => {
  const { a, clamp } = motion
  const [INK, SHIRT, HAT] = ['#0c0c0e', '#f6d03c', '#d92f2c']
  const { hypot, sqrt, sin, cos, PI, max } = Math
  /** Two bones from p to q, the bend on side d. */
  const bend = (p, q, l1, l2, d) => {
    let [dx, dy] = [q[0] - p[0], q[1] - p[1]]
    const far = max(1, hypot(dx, dy))
    if (far > (l1 + l2) * 0.998) { const k = ((l1 + l2) * 0.998) / far; dx *= k; dy *= k }
    const l = hypot(dx, dy)
    const m = (l1 * l1 - l2 * l2 + l * l) / (2 * l)
    const h = sqrt(max(0, l1 * l1 - m * m)) * d
    return [p, [p[0] + (dx * m) / l - (dy * h) / l, p[1] + (dy * m) / l + (dx * h) / l], [p[0] + dx, p[1] + dy]]
  }
  const hand = ([x, y], kind, r) => a.at(x, y, 1, r, () => {
    if (kind === 'fist') {
      a.f([[-19, -8], [-16, -22, 4, -21], [22, -18, 21, 0], [20, 20, 0, 20], [-20, 18, -19, -8]], '#fdfdfd', 4.6, INK)
      a.l([[-2, -20], [0, -6, 14, -8]], 3, INK)
      a.l([[4, 6], [12, 8, 18, 4]], 3, INK)
    } else {
      a.o(0, 6, 11, 14, INK)
      if (kind === 'loose') for (const [u, v] of [[-7, 26], [0, 30], [7, 27]]) a.l([[u * 0.5, 10], [u, v]], 6.4, INK)
      else for (const i of [0, 1, 2]) a.l([[-6 + i * 6, 14], [6 + i * 5, 6]], 7, INK)
    }
  })
  /** The pen, held in the middle, its tip at 0, 40 before it is turned. */
  const pen = (x, y, r) => a.at(x, y, 1, r, () => { a.b(-7, -32, 14, 56, '#35b9d8', 3.4, INK, 5); a.b(-7, -32, 14, 14, '#bff0fa', 3, INK, 5); a.f([[-7, 24], [7, 24], [0, 41]], '#8fe3f4', 3, INK) })
  /**
   * left, right: the hands, counted from the floor point; feet: the two ankles; lean: of the upper body in radians; up: how far it rises;
   * look: -1 to 1 where the face is; blink; kind: fist, loose or grip; hold(hand): what the right hand has; arms: which way the elbows go.
   */
  const boy = (x, y, k, { left = [-70, -196], right = [78, -196], feet = [[-30, 0], [26, 0]], lean = 0, up = 0, look = 0.6, tilt = 0.03, blink = false, kind = 'loose', hold, arms = [1, -1], knees = [-1, -1], d = 1 } = {}) => a.at(x, y, [d * k, k], 0, () => {
    const turn = ([u, v]) => { const [p, q] = [u, v + 216]; return [p * cos(lean) - q * sin(lean), q * cos(lean) + p * sin(lean) - 216 - up] }
    a.o(4, 2, 78, 9, a.ball(4, 2, 78, '#6b728040', '#6b728000'))
    const leg = (i) => {
      const p = bend(turn([i ? 19 : -17, -224]), feet[i], 112, 112, knees[i])
      a.l(p, 10.5, INK)
      a.l([p[2], [p[2][0] + 44, p[2][1] + (feet[i][2] ?? 4)]], 9.5, INK)
    }
    leg(0)
    leg(1)
    const L = bend(turn([-48, -352]), left, 82, 86, arms[0])
    const R = bend(turn([48, -352]), right, 82, 86, arms[1])
    const front = left[0] > -30
    const armL = () => { a.l(L, 9.5, INK); hand(L[2], kind, 0) }
    if (!front) armL()
    a.at(0, -216 - up, 1, lean, () => {
      a.f([[-36, -186], [-50, -180, -78, -124], [-40, -110], [-34, -126], [-43, 0], [0, 9, 45, 0], [38, -126], [44, -108], [78, -122], [52, -180, 34, -188], [0, -198, -36, -186]], SHIRT, 5, INK)
      a.l([[-34, -126], [-29, -142]], 4, INK)
      a.l([[38, -126], [34, -144]], 4, INK)
      a.f([[-17, -192], [-12, -174, 4, -174], [18, -176, 18, -192], [0, -196, -17, -192]], '#fdfdfd', 4.4, INK)
    })
    if (front) armL()
    a.l(R, 9.5, INK)
    if (hold) hold(R[2])
    hand(R[2], kind === 'loose' && hold ? 'grip' : kind, 0)
    a.at(...turn([8, -486]), 1, tilt + lean * 0.4, () => {
      a.o(0, 0, 72, 72, '#fdfdfd', 5.6, INK)
      const s = 26 * look
      for (const i of [-1, 1]) {
        if (blink) a.l([[s + i * 16 - 9, 10], [s + i * 16, 15, s + i * 16 + 9, 9]], 4, INK)
        else a.o(s + i * 16, 8, 6, 11.5, INK)
        a.l([[s + i * 18 - 10, -13], [s + i * 18, -21, s + i * 18 + 9, -13]], 3.6, INK)
      }
      a.l([[s - 19, 32], [s - 2, 48, s + 21, 40]], 4.6, INK)
      a.l([[s - 23, 36], [s - 17, 29]], 3.6, INK)
      // the hat
      a.f([[-78, -26], [-84, -58, -62, -66], [-88, -88, -52, -96], [-6, -112, 40, -82], [66, -62, 66, -50], [82, -40, 76, -18], [0, -48, -78, -26]], HAT, 5, INK)
      a.f([[-82, 6], [-90, -26, -72, -34], [0, -66, 70, -50], [84, -34, 76, -10], [0, -40, -72, 12], [-80, 16, -82, 6]], HAT, 5, INK)
      for (const [u, v, w] of [[-54, -42, -4], [-30, -50, -16], [-4, -55, -24], [22, -56, -26], [46, -54, -22]]) a.l([[u, v], [u + 4, w]], 2.6, '#7d1514')
    })
  })
  /** One step of a walk or a run: q counts steps. Gives feet, hands, up. */
  const stride = (q, far = 74, high = 60) => {
    const foot = (o) => { const p = (((q + o) % 2) + 2) % 2; return p < 1 ? [far * (0.5 - p) * 1.6, 0, 4] : [far * (p - 1.5) * 1.6, -high * sin((p - 1) * PI), 4 + 18 * sin((p - 1) * PI)] }
    const s = cos(q * PI)
    return { feet: [foot(0), foot(1)], up: 8 * Math.abs(sin(q * PI)), left: [-46 - 74 * s, -236 - 34 * Math.abs(s)], right: [56 + 88 * s, -258 - 62 * clamp(s)] }
  }
  /** The small one: only a line. q: steps. */
  const runner = (x, y, k, q, fall = 0) => a.at(x, y, k, fall, () => {
    const s = sin(q * PI)
    const l = (p) => a.l(p, 5.4, INK)
    l([[6, -112], [-22, -92, -26, -56]])
    l([[14, -110], [0, -80, 0, -52]])
    l([[-26, -56], [0, -52]])
    l([[-20, -56], [-46 - 14 * s, -24], [-74 - 6 * s, -34 + 26 * s], [-84, -22 + 26 * s]])
    l([[-2, -52], [26 + 10 * s, -28], [22 - 8 * s, 6 + 6 * s], [38 - 8 * s, 6 + 6 * s]])
    l([[14, -106], [30, -86], [62, -100]])
    l([[2, -106], [-28, -98], [-30, -66]])
    a.o(64, -102, 5, 6, INK)
    a.o(16, -140, 28, 28, '#fdfdfd', 5, INK)
    a.o(27, -140, 3, 5, INK)
    a.o(36, -140, 2.6, 5, INK)
    a.l([[24, -126], [32, -122, 38, -127]], 3, INK)
  })
  return { boy, stride, runner, pen, INK }
})()
