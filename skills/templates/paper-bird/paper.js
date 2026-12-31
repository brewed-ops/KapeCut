// Things cut out of card: a figure with a round disc for a head, an envelope, a bird, snow. MIT, see LICENSE.txt.
// Loaded after motion.js. Everything has a cut edge and lies a little above what is behind it.
const paper = (() => {
  const { a, poly, mix } = motion
  const { sin, cos, PI, hypot, sqrt, max, floor, atan2 } = Math
  const LIMB = '#4b4441'
  const EDGE = '#85776c'
  const INK = '#3a302b'
  /** Time as a hand moves things: twelve times a second, never between. */
  const steps = (t, n = 12) => floor(t * n + 1e-6) / n
  /** The same shape a little lower in the dark: the shadow on what is behind. */
  const under = (s, x = 9, y = 12, c = '#1c203c38') => a.at(x, y, 1, 0, () => a.draw(s, c))
  const bend = (p, q, l, d) => {
    let [dx, dy] = [q[0] - p[0], q[1] - p[1]]
    const f = max(1, hypot(dx, dy))
    const n = Math.min(1, (2 * l - 1) / f)
    ;[dx, dy] = [dx * n, dy * n]
    const h = sqrt(max(0, l * l - (f * n) ** 2 / 4)) * d
    return [p, [p[0] + dx / 2 - (dy / (f * n)) * h, p[1] + dy / 2 + (dx / (f * n)) * h], [p[0] + dx, p[1] + dy]]
  }
  /** A strip of card between places: each piece has a light edge and a pin where it turns. */
  const strip = (p, w = 14) => {
    const g = a.g
    g.lineCap = 'butt'
    for (let i = 1; i < p.length; i++) {
      const [u, v] = [p[i - 1], p[i]]
      const r = atan2(v[1] - u[1], v[0] - u[0])
      const [c, s] = [cos(r) * w * 0.35, sin(r) * w * 0.35]
      const q = [[u[0] - c, u[1] - s], [v[0] + c, v[1] + s]]
      a.at(-2, 2, 1, 0, () => a.l(q, w, EDGE))
      a.l(q, w - 1.5, i % 2 ? LIMB : '#534b47')
    }
    g.lineCap = 'round'
  }
  const hand = (x, y, r, k = 1, wide = 1) => a.at(x, y, k, r, () => {
    const s = poly([[-8, -8], [8, -11], [14, -26, 20, -26], [25, -22, 20, -8], [36, -16, 42, -12], [44, -6, 26, -1], [42, 0, 44, 6], [40, 11, 25, 6], [36, 14, 34, 19], [27, 21, 16, 9], [4, 12, -8, 8]])
    a.at(-2, 2, 1, 0, () => a.draw(s, EDGE))
    a.at(0, 0, [1, wide], 0, () => a.draw(s, LIMB))
  })
  /** The disc. turn: 1 it looks at us, 0.3 from the side, under 0 we see its back. mood: happy, think, idea, laugh. */
  const disc = (x, y, k, r, turn, { mood = 'happy', look = [0, 0], blink = false, shade = 0 } = {}) => a.at(x, y, k, r, () => {
    const w = max(0.12, Math.abs(turn))
    const R = 137
    const back = turn < 0
    const thick = 8 + 14 * (1 - w)
    under(motion.oval(4, 2, R * w + 4, R))
    a.o(back ? thick * 0.7 : -thick * 0.7, 3, R * w, R, '#b98550')
    a.o(back ? thick * 0.35 : -thick * 0.35, 1.5, R * w, R, '#e3b878')
    if (back) { a.o(0, 0, R * w, R, a.grad(-R, -R, R, R, '#b7ada0', '#9d948a')); return }
    const s = motion.oval(0, 0, R * w, R)
    a.draw(s, a.grad(-R * w, -R, R * w, R, '#fbeecb', '#f3dfb1', '#e6cb98'))
    if (shade) a.clip(s, () => a.f([[-R, 70], [20, 10, R, -90], [R, 40], [10, 90, -R, 160]], `rgba(120,70,60,${0.32 * shade})`))
    a.at(18 * w + look[0], -8 + look[1], [w, 1], 0, () => {
      const laugh = mood === 'laugh'
      for (const u of [-44, 44]) {
        if (laugh || blink) a.l([[u - 15, 4], [u, laugh ? -13 : 12, u + 15, 4]], 5.5, INK)
        else a.o(u, 0, 11, 15, INK)
        const up = mood === 'idea' ? 10 : 0
        const tip = mood === 'think' ? -7 * Math.sign(u) : 0
        a.l([[u - 15, -33 - up + tip], [u, -45 - up, u + 13, -36 - up - tip]], 4.4, INK)
      }
      if (laugh) { a.f([[-14, 32], [2, 38, 22, 30], [20, 58, 4, 58], [-10, 56, -14, 32]], INK); a.f([[-5, 51], [6, 44, 15, 50], [6, 60, -5, 51]], '#d9705c') }
      else if (mood === 'think') a.l([[-8, 40], [4, 35, 16, 41]], 5, INK)
      else a.l([[-17, 36], [2, 58, 21, 34]], 5, INK)
    })
  })
  /**
   * x, y the neck. hip and feet are counted from there; near and far: the hands in the picture.
   * tilt, turn, face: the disc. over(place): what is drawn between the far and the near arm.
   */
  const figure = (x, y, k, { hip = [2, 175], feet = [[-88, 395], [96, 386]], knees = [1, -1], near, far, sides = [1, -1], tilt = 0, turn = 1, face = {}, over, arm = 98, open = [1, 1], behind = false } = {}) => {
    const P = ([u, v]) => [x + u * k, y + v * k]
    const w = 15 * k
    const h = P(hip)
    const draw = (to, d, wide) => { const p = bend([x, y + 12 * k], to, arm * k, d); strip(p, w); hand(p[2][0], p[2][1], atan2(p[2][1] - p[1][1], p[2][0] - p[1][0]), k, wide) }
    const head = () => disc(x + 137 * k * sin(tilt), y - 134 * k * cos(tilt), k, tilt, turn, face)
    if (behind) head()
    feet.forEach((f, i) => { const p = bend(h, P(f), 112 * k, knees[i]); strip(p, w); strip([p[2], [p[2][0] + 30 * k, p[2][1] + (i ? -5 : 3) * k]], w) })
    if (far) draw(far, sides[1], open[1])
    strip([[x, y - 14 * k], h], w * 1.2)
    if (!behind) head()
    over?.()
    if (near) draw(near, sides[0], open[0])
  }
  /** x, y the middle. r turns it; flap: 0 shut, 1 open; dim: 1 in the shade. */
  const envelope = (x, y, k, r, { flap = 0, flat = 1, dim = 0 } = {}) => a.at(x, y, [k * flat, k], r, () => {
    const c = dim ? ['#d4685e', '#c4584f', '#b84d46', '#dc756a'] : ['#f07a64', '#e8664f', '#d9543f', '#f58d74']
    const s = poly([[-127, -84], [127, -84], [127, 84], [-127, 84]])
    under(s, 12, 14)
    a.f([[-127, -84], [127, -84], [131, 88], [-123, 88]], '#a83c30')
    a.draw(s, a.grad(-127, -84, 127, 84, c[0], c[1]))
    if (flap > 0.5) a.f([[-127, -84], [127, -84], [60, -40, 0, -10], [-60, -40, -127, -84]], '#a43a30')
    a.f([[-127, 84], [-8, -4], [8, -4], [127, 84]], c[1], 2, c[2])
    a.l([[-127, -84], [-20, 2]], 2, c[2])
    a.l([[127, -84], [20, 2]], 2, c[2])
    const v = -84 + 96 * (1 - 1.7 * flap)
    a.f([[-127, -84], [127, -84], [14, v], [0, v + 6, -14, v]], c[3], 2, c[2])
    a.at(0, flap > 0.5 ? v + 8 : v - 2, [1, flap > 0.2 ? 0.45 : 1], 0, () => {
      a.o(3, 4, 30, 30, '#5d2a2055')
      a.o(0, 0, 29, 29, a.grad(-20, -28, 20, 28, '#f1dc9a', '#b08a3e', '#7c5f28'))
      a.o(0, 0, 20, 20, a.grad(-14, 18, 14, -18, '#e8cf88', '#9c7a36'), 2, '#6f5524')
      for (const u of [-8, 0, 8]) a.l([[u, -9], [u, 9]], 2.6, '#f3e2a8aa')
    })
  })
  /** The bird of folded paper, by its middle. flap: -1 wings down, 0 half, 1 high. */
  const bird = (x, y, k, r, flap = 0) => a.at(x, y, k, r, () => {
    const three = (p, q, s) => (flap < 0 ? mix(q, p, -flap) : mix(q, s, flap))
    const near = three([24, 176], [-200, -160], [-34, -330])
    const far = three([128, 116], [98, -205], [-128, -276])
    a.f([[-4, -26], [92, -44], far], '#ef8069', 1.6, '#c94c3a')
    a.f([[-70, 14], [-196, -98], [-182, -30], [-89, 84]], '#ec6f57', 1.6, '#c94c3a')
    a.f([[-70, 14], [-196, -98], [-120, 10]], '#f58d74')
    a.f([[-89, 84], [-70, 14], [78, -22], [96, 64], [84, 88]], a.grad(0, -20, 0, 90, '#ee745c', '#d9553f'), 1.6, '#c0412f')
    a.f([[60, -4], [122, -114], [168, -112], [156, -78], [98, 74], [84, 88]], a.grad(60, 0, 150, 0, '#f58d74', '#e4604a'), 1.6, '#c94c3a')
    a.f([[122, -114], [168, -112], [212, -52], [160, -86]], '#d9553f', 1.6, '#c0412f')
    a.f([[156, -78], [98, 74], [92, 20], [140, -84]], '#c94c3a55')
    a.f([[-78, 30], [82, -22], near], a.grad(-60, 20, near[0], near[1], '#dc5b45', '#f3866d'), 1.6, '#c0412f')
    a.f([[-78, 30], mix([-78, 30], [82, -22], 0.3), near], '#fbab9055')
  })
  let star
  /** Snow of paper that hangs on threads: n pieces, t in seconds. */
  const snow = (t, n = 22) => {
    if (!star) {
      star = new Path2D()
      for (let i = 0; i < 6; i++) {
        const r = (i * PI) / 3
        const p = (u, v) => [u * cos(r) - v * sin(r), u * sin(r) + v * cos(r)]
        for (const l of [[[0, 0], [30, 0]], [[14, 0], [22, 9]], [[14, 0], [22, -9]]]) { star.moveTo(...p(...l[0])); star.lineTo(...p(...l[1])) }
      }
    }
    for (let i = 0; i < n; i++) {
      const h = (q) => motion.hash(i * 7.7 + q)
      const size = 0.45 + 0.75 * h(1)
      const y = ((h(2) * 1300 + t * (70 + 60 * size)) % 1300) - 110
      const x = 1980 * h(3) + 26 * sin(t * 0.9 + i)
      a.at(x, y, [size * (0.25 + 0.75 * Math.abs(sin(t * (0.6 + h(4)) + i))), size], h(5) * 3 + t * 0.5 * (h(6) - 0.5), () => { a.at(3, 4, 1, 0, () => a.draw(star, null, 7, '#2b2f5a33')); a.draw(star, null, 6.5, '#e9e5e8') })
    }
  }
  return { steps, figure, disc, envelope, bird, snow, hand, strip }
})()
