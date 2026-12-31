// The one in the red hoodie: black round head, cream eyes, cream light along one side. MIT, see LICENSE.txt.
// Loaded after motion.js. Placed by the neck; 572 px stand below it at k = 1.
const hood = (() => {
  const { a, poly, mix } = motion
  const INK = '#08070a'
  const RIM = '#fbc98a'
  const RED = '#dd4532'
  const DARK = '#b0352a'
  const HIP = 282
  const { sin, cos, PI, hypot, sqrt, max } = Math
  /** Two bones of length l; the joint on side d. A hand too far away is brought within reach. */
  const bend = (p, q, l, d) => {
    let [dx, dy] = [q[0] - p[0], q[1] - p[1]]
    const f = max(1, hypot(dx, dy))
    const n = Math.min(1, (2 * l - 1) / f)
    ;[dx, dy] = [dx * n, dy * n]
    const h = sqrt(max(0, l * l - (f * n) ** 2 / 4)) * d
    return [p, [p[0] + dx / 2 - (dy / (f * n)) * h, p[1] + dy / 2 + (dx / (f * n)) * h], [p[0] + dx, p[1] + dy]]
  }
  const leg = (from, foot, toe) => {
    const p = bend(from, foot, 147, -1)
    // light on the side that looks back
    a.at(-5, 1, 1, 0, () => { a.l(p, 40, RIM) })
    a.l(p, 35, INK)
    a.at(p[2][0], p[2][1], 1, toe, () => { a.f([[-20, -14], [-22, 14, -8, 16], [30, 17], [44, 14, 34, -2], [16, -14, 12, -16]], INK) })
  }
  /** An arm. near: with a black line round it; the far one has the light. */
  const arm = (from, to, side, near) => {
    const p = bend(from, to, 122, side)
    const [, m, q] = p
    if (near) { a.l(p, 62, INK); a.l([p[0], m], 46, DARK); a.l([m, q], 46, RED); const s = mix(m, q, 0.74); a.l([s, mix(m, q, 0.8)], 46, DARK) }
    else { a.l(p, 58, RIM); a.l(p, 46, RED); a.l([mix(m, q, 0.74), mix(m, q, 0.8)], 46, DARK) }
    const r = Math.atan2(q[1] - m[1], q[0] - m[0])
    a.at(q[0], q[1], 1, r, () => { if (!near) a.o(9, -2, 32, 28, RIM); a.b(-8, -19, 26, 38, INK, 0, INK, 10); a.o(20, 0, 28, 25, INK) })
    return [q[0] + 20 * cos(r), q[1] + 20 * sin(r)]
  }
  /** Eyes that look to a side ([-1..1, -1..1]); mouth: smile, sad, oh, small, flat; lid: 0 open, 1 shut. */
  const face = ({ look = [0.7, 0], mouth = 'smile', lid = 0, turn = 0 }) => {
    const x = 18 + turn
    for (const u of [-23, 28]) {
      const eye = motion.oval(x + u, -7, 17.5, 18 * (1 - 0.85 * lid))
      a.draw(eye, '#fbd6a0')
      a.clip(eye, () => a.o(x + u + 8 * look[0], -6 + 8 * look[1], 8.8, 9.2, INK))
    }
    const y = 32
    const m = { smile: [[x - 19, y - 3], [x + 1, y + 13, x + 23, y - 1]], sad: [[x - 14, y + 8], [x + 2, y - 11, x + 20, y + 5]], small: [[x - 9, y], [x + 2, y + 5, x + 13, y]], flat: [[x - 14, y + 2], [x + 16, y + 1]], oh: [[x + 8, y - 9], [x - 12, y - 12, x - 6, y + 4], [x + 2, y + 12, x + 11, y + 6]] }[mouth]
    a.l(m, 7, '#fbd6a0')
  }
  const hoodBack = [[-22, -30], [-58, -62, -76, -50], [-102, -20, -100, -2], [-92, 40, -66, 56], [48, 40], [50, -4, 42, -22], [30, -30, -22, -30]]
  const body = [[-62, 6], [-40, -12, -20, 0], [24, 6], [44, 0], [62, 40, 60, 90], [62, 200, 66, 292], [0, 300, -64, 292], [-66, 200, -66, 90], [-70, 40, -62, 6]]
  /**
   * x, y the neck; k the size; lean in radians from the hips; feet: two places counted from the hips;
   * near, far: the hands, counted from the neck; sides: which way the elbows point; hold(place): what the far hand holds.
   */
  const stand = (x, y, k, o = {}) => {
    const { lean = 0, tilt = 0, feet = [[-24, 280], [28, 280]], toes = [0, 0], near = [-20, 176], far = [80, 170], sides = [1, -0.5], hold, over, first = 'far', legs = true, m = {} } = o
    a.at(x, y, k, 0, () => {

      if (legs) { leg([24, HIP - 12], [feet[1][0], HIP + feet[1][1]], toes[1]); leg([-22, HIP - 12], [feet[0][0], HIP + feet[0][1]], toes[0]) }
      a.at(0, HIP, 1, lean, () => a.at(0, -HIP, 1, 0, () => {
        if (first === 'far') { const q = arm([46, 44], far, sides[1], false); hold?.(q) }
        a.at(-2, 0, 1, 0, () => { a.f(hoodBack, RIM, 13, RIM); a.f(body, RIM, 12, RIM) })
        a.f(hoodBack, RED)
        a.f([[-72, -34], [-60, 2, -14, 12], [30, 10], [46, -4, 40, -20], [0, -40, -72, -34]], '#8e2a24')
        a.f(body, RED)
        a.f([[-64, 272], [0, 280, 65, 272], [66, 292], [0, 300, -64, 292]], DARK)
        a.f([[-22, 192], [40, 192], [54, 254], [-32, 256]], DARK, 4, '#96291f')
        for (const u of [0, 24]) a.l([[u, 14], [u - 1, 50, u + 1, 74]], 7, '#f6d3c4')
        a.at(4, -8, 1, tilt - lean * 0.45, () => {
          a.l([[0, 6], [0, -40]], 40, INK)
          a.at(2, -84, 1, 0, () => { a.o(-6, -5, 82, 82, RIM); a.o(0, 0, 79, 79, INK); face(m) })
        })
        arm([-42, 48], near, sides[0], true)
        if (first !== 'far') { const q = arm([46, 44], far, sides[1], false); hold?.(q) }
        over?.()
      }))

    })
  }
  /** Running, t in seconds, on the spot: the place goes by behind. y is the ground. */
  const run = (x, y, k, t, m = {}) => {
    const f = t * 2 * PI * 1.35
    const step = (p) => { const c = cos(p); const s = sin(p); return [[c * 150 - 6, 268 - max(0, s) * 128 - (c < 0 ? -c * 26 : 0)], s > 0 ? 0.5 * s + (c < 0 ? 0.6 : -0.1) : c < -0.4 ? 0.5 : 0] }
    const [one, two] = [step(f), step(f + PI)]
    const hop = 14 * Math.abs(sin(f))
    a.o(x - 20 * k, y + 8, (130 - hop) * k, 13 * k, '#24121c88')
    const swing = cos(f)
    stand(x, y - (572 + hop - 14) * k, k, { lean: 0.27, tilt: 0.02 * sin(f * 2), feet: [one[0], two[0]], toes: [one[1], two[1]], near: [-62 + 118 * -swing, 176 - 34 * max(0, -swing)], far: [70 + 92 * swing, 150 - 24 * max(0, swing)], sides: [1, 0.95], m })
  }
  /** A phone. words: what is on it (drawn by you), lit from 0 to 1; back: we see its back. */
  const phone = (x, y, k, r, { lit = 1, back = false, draw } = {}) => a.at(x, y, k, r, () => {
    a.b(-41, -82, 94, 172, '#737a83', 0, INK, 14)
    a.b(-47, -86, 92, 172, back ? '#a4a9af' : '#24262c', 0, INK, 14)
    if (back) { a.b(-40, -78, 34, 20, '#80868e', 0, INK, 8); a.o(-31, -68, 6, 6, INK); a.o(-16, -68, 6, 6, INK); a.o(8, -52, 9, 9, '#c4c8cc'); return }
    a.b(-40, -78, 78, 144, '#7c828a', 0, INK, 8)
    a.see(lit, () => a.b(-40, -78, 78, 144, '#fffdf8', 0, INK, 8))
    a.b(-20, -80, 38, 11, '#24262c', 0, INK, 5)
    a.o(-1, 76, 6, 5, '#8a9098')
    draw?.()
  })
  /** Fingers over the edge of what is held. */
  const fingers = (x, y, k, r = 0) => a.at(x, y, k, r, () => { for (const [u, v] of [[4, -30], [8, -9], [6, 12], [-1, 31]]) a.o(u, v, 17, 12.5, INK) })
  /** A card with a price in the shop window. */
  const card = (x, y, k, text) => a.at(x, y, k, 0.09, () => { a.b(-54, -36, 108, 72, '#9a8a80', 0, INK, 3); a.b(-48, -31, 96, 60, '#f6ead8', 0, INK, 2); const g = a.g; g.fillStyle = '#4a2a2a'; g.font = '700 38px Poppins'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 0, 1) })
  return { stand, run, phone, fingers, card }
})()
