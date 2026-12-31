// A figure, a beetle and a light, all built of blocks. MIT, see LICENSE.txt.
// Loaded after motion.js. A block is seen on its edge: a side to the left, its front to the right.
const blocks = (() => {
  const { a, mix, poly } = motion
  const { sin, cos, PI, hypot, sqrt, max, min, atan2, floor } = Math
  const DARK = '#100b09'
  const RIM = '#3a281c'
  /** A place on a face: u, v from 0 to 1. */
  const on = (f, u, v) => mix(mix(f[0], f[1], u), mix(f[3], f[2], u), v)
  const quad = (f, u, v, p, q, c) => a.f([on(f, u, v), on(f, p, v), on(f, p, q), on(f, u, q)], c)
  /**
   * A block by its middle: l wide on its side, r wide on its front, h high; top: how much of its upper face shows.
   * c: the colours of side, front, top. paint(side, front) draws on the faces with quad.
   */
  const block = (x, y, l, r, h, c, { roll = 0, top = 0, paint, k = 1 } = {}) => a.at(x, y, k, roll, () => {
    const m = (l - r) / 2
    const [p, q] = [h / 2, h / 2 * 0.93]
    const side = [[-(l + r) / 2, -q], [m, -p], [m, p], [-(l + r) / 2, q]]
    const front = [[m, -p], [(l + r) / 2, -q], [(l + r) / 2, q], [m, p]]
    a.f(side, c[0], 1.5, c[0])
    a.f(front, c[1], 1.5, c[1])
    if (top) a.f([side[0], [m - (l - r) * 0.3 - (r - l) * 0.2, -q - top], front[1], front[0]], c[2], 1.5, c[2])
    paint?.(side, front)
  })
  const bend = (p, q, l, d) => {
    let [dx, dy] = [q[0] - p[0], q[1] - p[1]]
    const f = max(1, hypot(dx, dy))
    const n = min(1, (2 * l - 1) / f)
    ;[dx, dy] = [dx * n, dy * n]
    const h = sqrt(max(0, l * l - (f * n) ** 2 / 4)) * d
    return [p, [p[0] + dx / 2 - (dy / (f * n)) * h, p[1] + dy / 2 + (dx / (f * n)) * h], [p[0] + dx, p[1] + dy]]
  }
  /** Limbs are square bars: dark, one edge a little lighter. */
  const bar = (p, w, light = RIM) => {
    const g = a.g
    g.lineCap = 'butt'
    g.lineJoin = 'miter'
    a.l(p, w, DARK)
    a.at(-w * 0.36, 0, 1, 0, () => a.l(p, w * 0.2, light))
    g.lineCap = g.lineJoin = 'round'
  }
  const foot = (p, r = 0) => a.at(p[0], p[1], 1, r, () => { a.f([[-16, -14], [44, -14], [48, 12], [-16, 14]], DARK); a.f([[-16, -14], [44, -14], [38, -20], [-12, -20]], RIM) })
  /** A white glove of blocks. shut: fingers closed. */
  const glove = (x, y, r, shut = 0, warm = 0) => a.at(x, y, 1, r, () => {
    const c = warm ? ['#fff6e6', '#e2d3bd', '#c4b199'] : ['#f1f0f4', '#cfcdd8', '#aaa8ba']
    a.f([[-20, -20], [24, -24], [30, 18], [-16, 24]], c[0])
    a.f([[-20, -20], [-8, -22], [-4, 23], [-16, 24]], c[1])
    if (shut) { a.f([[24, -24], [40, -14], [40, 14], [30, 18]], c[1]); a.f([[-2, 14], [28, 10], [30, 22], [2, 28]], c[2]) }
    else for (const i of [0, 1, 2]) a.f([[22 - i * 2, -22 + i * 14], [48 - i * 3, -20 + i * 16], [48 - i * 3, -9 + i * 16], [24 - i * 2, -10 + i * 14]], i % 2 ? c[1] : c[0])
    a.f([[2, -22], [14, -36], [26, -34], [18, -20]], c[1])
  })
  /**
   * The head. turn: 0 from the side, 1 straight to us; lid 0 to 1 shuts the eyes; warm: light of the lamp on it, from below.
   */
  const head = (x, y, r, { turn = 0.42, lid = 0, warm = 0, look = 0 } = {}) => {
    const w = 208
    const front = w * (0.28 + 0.36 * turn)
    const side = w * (0.72 - 0.3 * turn)
    block(x, y, side, front, 200, ['#c9c8d6', '#e9e6e6', '#fff'], { roll: r, paint: (s, f) => {
      a.f(s, a.grad(s[0][0], -100, s[1][0], 100, '#c2c1cd', '#a6a5b4'))
      a.f(f, a.grad(0, -100, 0, 100, '#dad7dc', '#d6cbc4'))
      a.see(warm, () => { a.f(s, a.grad(0, -100, 0, 100, '#ffffff00', '#ffcf8f44')); a.f(f, a.grad(0, -100, 0, 100, '#fff4dd11', '#ffc77a99')) })
      for (const u of [0.13, 0.62]) quad(f, u + 0.03 * look, 0.35 + 0.1 * lid, u + 0.25 + 0.03 * look, 0.62 - 0.13 * lid, '#17110f')
      a.l([s[1], s[2]], 1.6, '#ffffff66')
      // two tufts on top
      for (const [u, v, b] of [[-0.02, 30, 16], [0.16, 22, 14]]) { const p = [(side - front) / 2 + u * 200 - 24, -100]; a.f([[p[0], p[1] + 2], [p[0] - 8, p[1] - v], [p[0] - 8 + b, p[1] - v - 6], [p[0] + b, p[1] - 2]], DARK); a.f([[p[0] - 8, p[1] - v], [p[0] - 24, p[1] - v - 8], [p[0] - 18, p[1] - v - 22], [p[0] - 2, p[1] - v - 12]], DARK) }
    } })
  }
  /** The block of light. on: how bright. */
  const lamp = (x, y, k = 1, r = 0, { turn = 0.5, glow = 1 } = {}) => {
    a.g.save()
    a.g.globalCompositeOperation = 'lighter'
    a.see(glow, () => a.o(x, y, 420 * k, 420 * k, a.ball(x, y, 420 * k, '#ffb45566', '#ff9a3c22', '#ff8a2000')))
    a.g.restore()
    block(x, y, 132 - 60 * turn, 48 + 90 * turn, 134, ['#f0a347', '#f7b45a', '#ffd38a'], { k, roll: r, paint: (s, f) => {
      for (const [q, n] of [[s, 0], [f, 1]]) {
        for (const [u, v, p, w, c] of [[0.1, 0.1, 0.9, 0.9, '#f4ab4e'], [0.2, 0.26, 0.82, 0.78, '#ffd071'], [0.3, 0.16, 0.72, 0.86, '#ffd071'], [0.27, 0.32, 0.75, 0.72, '#ffeaa0'], [0.36, 0.26, 0.66, 0.78, '#ffeaa0'], [0.36, 0.38, 0.66, 0.66, '#fffbe0']]) quad(q, u, v, p, w, c)
        quad(q, 0, 0, 1, 0.05, n ? '#ffc777' : '#e8963a')
        quad(q, 0, 0.95, 1, 1, '#dd8a30')
      }
    } })
  }
  /**
   * x, y the neck. hands: near and far, in the picture. hip, feet counted from the neck. gloves: they show.
   * h: the head. over: what is drawn between the arms.
   */
  const figure = (x, y, { hip = [0, 205], feet = [[-30, 420], [44, 412]], toes = [0, 0], near, far, sides = [1, 1], roll = 0, h = {}, gloves = false, shut = 0, over, arm = 100, sway = 0, k = 1 } = {}) => a.at(x, y, k, 0, () => {
    const L = (p) => [(p[0] - x) / k, (p[1] - y) / k]
    const draw = (to, d, x0) => { const p = bend([x0, 22], L(to), arm, d); bar(p, 30); if (gloves) glove(p[2][0], p[2][1], atan2(p[2][1] - p[1][1], p[2][0] - p[1][0]) + (shut ? 0 : 0.2), shut, h.warm) }
    const legs = feet.map((f, i) => bend([hip[0] + (i ? 14 : -14), hip[1]], f, 112, -1))
    bar(legs[1], 33); foot(legs[1][2], toes[1])
    if (far) draw(far, sides[1], 16)
    bar([[sway, 0], hip], 32)
    bar([[hip[0] - 32, hip[1]], [hip[0] + 32, hip[1] - 2]], 28)
    bar(legs[0], 33); foot(legs[0][2], toes[0])
    bar([[-22, 20], [28, 18]], 26)
    bar([[0, 26], [0, -14]], 24)
    head(118 * sin(roll) + 4, -14 - 100 * cos(roll), roll, h)
    if (over) a.at(-x / k, -y / k, 1 / k, 0, over)
    if (near) draw(near, sides[0], -14)
  })
  /** One step of a run: both feet from the hip, and how they are turned. */
  const step = (f) => { const one = (p) => { const [c, s] = [cos(p), sin(p)]; return [[c * 118 - 4, 205 + 212 - max(0, s) * 104 - (c < 0 ? -c * 20 : 0)], s > 0 ? 0.55 * s + (c < 0 ? 0.6 : -0.1) : 0] }; const [p, q] = [one(f), one(f + PI)]; return { feet: [p[0], q[0]], toes: [p[1], q[1]] } }
  /** The beetle, by the middle of its body. right: it looks to the right; walk: its steps in radians. */
  const beetle = (x, y, k, { right = false, walk = 0, warm = 0, up = 0 } = {}) => a.at(x, y, [right ? -k : k, k], 0, () => {
    const c = warm ? ['#1f5d66', '#174650', '#2f7a80'] : ['#14424d', '#0f323c', '#1f5c66']
    a.o(10, 62, 130, 14, '#0a0c1066')
    const leg = (u, n) => { const s = sin(walk + n); a.f([[u, 14], [u + 16, 14], [u + 14 + 14 * s, 40 - 6 * max(0, cos(walk + n))], [u + 18 + 22 * s, 62 - 10 * max(0, cos(walk + n))], [u - 2 + 22 * s, 62 - 10 * max(0, cos(walk + n))], [u - 2 + 14 * s, 40 - 6 * max(0, cos(walk + n))]], c[1]) }
    for (const [u, n] of [[-34, 1], [22, 3], [72, 5]]) leg(u, n)
    block(28, -8, 128, 44, 50, [c[0], c[1], c[2]], { top: 22, paint: (s) => { quad(s, 0.02, 0.62, 1, 1, c[1]); quad(s, 0.48, 0, 0.52, 0.62, c[1]) } })
    a.f([[-60, -36], [16, -58], [112, -52], [50, -31]], c[2])
    a.l([[-20, -47], [78, -41]], 3, c[1])
    for (const [u, n] of [[-52, 4], [4, 0], [54, 2]]) leg(u, n)
    a.at(0, -up, 1, 0, () => {
      block(-86, -4, 40, 34, 42, [c[0], c[2], c[2]], { top: 12, paint: (s, f) => { quad(s, 0.2, 0.42, 0.62, 0.62, '#10181a'); quad(s, 0.24, 0.62, 0.6, 0.86, '#f6f1df'); quad(f, 0.42, 0.42, 0.86, 0.62, '#10181a'); quad(f, 0.45, 0.62, 0.82, 0.86, '#f6f1df') } })
      for (const u of [-98, -72]) { bar([[u, -24], [u + 2, -50]], 8); bar([[u + 5, -48], [u - 12, -56]], 8) }
    })
  })
  /** Small lights in the air. */
  const flies = (t, n = 14, c = '#ffd95e') => { for (let i = 0; i < n; i++) { const h = (q) => motion.hash(i * 9.1 + q); const x = 1920 * h(1) + 40 * sin(t * 0.7 + i * 2); const y = 60 + 640 * h(2) + 26 * sin(t * 1.1 + i); a.see(0.55 + 0.45 * sin(t * 3 + i * 4), () => { a.o(x, y, 16, 16, a.ball(x, y, 16, '#ffd95e88', '#ffd95e00')); a.b(x - 4, y - 4, 8, 8, c) }) } }
  /** Light that runs along a line of places, w wide; k from 0 to 1: how far it has come. */
  const stream = (p, w, t, k) => {
    if (k <= 0) return
    const n = 26
    const q = []
    for (let i = 0; i <= floor(n * k); i++) { const v = (i / n) * (p.length - 1); const j = min(p.length - 2, floor(v)); const m = mix(p[j], p[j + 1], v - j); q.push([m[0] + 5 * sin(i * 0.9 - t * 12), m[1]]) }
    if (q.length < 2) return
    for (const [s, c] of [[2.6, '#ff9a3c33'], [1.5, '#ffb04c99'], [1, '#ffc865'], [0.4, '#fff3c4']]) a.l(q, w * s, c)
  }
  return { block, quad, bar, glove, head, lamp, figure, step, beetle, flies, stream }
})()
