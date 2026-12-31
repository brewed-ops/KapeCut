// The one who looks at a phone: a round white head with hatching, a white body like a bell, dark thin limbs. MIT, see LICENSE.txt.
// Loaded after motion.js. x, y is the floor under them.
const figure = (() => {
  const { a, hash, poly } = motion
  const [INK, WHITE, RED] = ['#1f2142', '#fdfefd', '#e24a43']
  const { sin, cos, PI, max, hypot, sqrt } = Math
  const hatch = (x, y, w, h, step, c = '#8fa3b8', lw = 2.4) => { for (let i = -h; i < w + h; i += step) a.l([[x + i, y + h], [x + i + h * 0.62, y]], lw, c) }
  /** Eyes, freckles, brows and mouth on a head of size 1 (102 px). mood: 0 light, 1 heavy. */
  const face = (mood, { look = 0.85, blink = false, down = 0 } = {}) => {
    const x = 42 * look
    a.at(x, 6 * down, 1, 0, () => {
      for (const i of [-1, 1]) {
        const u = i * (i > 0 ? 28 : 26)
        if (blink) a.l([[u - 11, 8], [u, 13, u + 11, 7]], 5, INK)
        else a.o(u, 6, 9.5, 16, INK, 0, INK, 0.08)
        a.l([[u - 14, 24], [u - 4, 29, u + 7, 25]], 2.2, '#6f7391')
        // brows: up in the middle when it is heavy
        const [o, n] = [-34 + 3 * mood, -36 - 9 * mood]
        i < 0 ? a.l([[u - 17, o + 3], [u - 2, o - 9 + 14 * mood, u + 16, n + 8]], 5, INK) : a.l([[u - 13, n + 6], [u + 2, o - 8 + 14 * mood, u + 14, o + 7]], 5, INK)
      }
      for (const [u, v] of [[-58, 24], [-50, 33], [-60, 35], [52, 34], [44, 29], [54, 42]]) a.o(u, v, 2.6, 2.6, INK)
      for (let i = 0; i < 7; i++) a.l([[-12 + i * 6, 28 + 3 * sin(i)], [-16 + i * 6, 39]], 1.6, '#8d90a8')
      a.l([[-13, 60 + 6 * mood], [4, 70 - 18 * mood, 21, 62 + 4 * mood]], 5, INK)
    })
  }
  const head = (x, y, k, draw, r = 0) => a.at(x, y, k, r, () => {
    const s = new Path2D()
    s.arc(0, 0, 102, 0, 7)
    a.draw(s, WHITE)
    a.clip(s, () => {
      const m = new Path2D()
      m.arc(0, 0, 104, 0, 7)
      m.arc(26, -10, 104, 0, 7, true)
      a.see(0.55, () => a.draw(m, '#dce5ea'))
      a.clip(m, () => hatch(-120, -110, 130, 220, 11))
      draw()
    })
    a.draw(s, null, 6.5, INK)
  })
  const phone = (x, y, k, r) => a.at(x, y, k, r, () => {
    a.b(-31, -61, 60, 124, '#3b3a40', 4.5, INK, 11)
    a.b(-24, -61, 53, 124, '#5a595e', 4, INK, 11)
    a.o(-10, -47, 5.5, 5.5, '#4a494e', 2.6, INK)
  })
  const shoe = (x, y, r, d = 1) => a.at(x, y, [d, 1], r, () => a.f([[-13, -10], [-4, -20, 12, -16], [36, -16, 48, -4], [52, 6, 40, 6], [-12, 8], [-22, 4, -13, -10]], INK, 3, INK))
  /**
   * Walking. q: steps (1 is one step); mood 0 to 1; look down, blink; stop: 0 to 1, how far they stand still. The phone is in the right hand.
   */
  const walker = (x, y, k, q, mood, { stop = 0, blink = false, nod = 0, lift = 0 } = {}) => a.at(x, y, k, 0, () => {
    a.o(20, 8, 138, 18, '#4f7277aa')
    const bob = 7 * Math.abs(sin(q * PI)) * (1 - stop)
    const hip = [2, -262 - bob]
    const legs = [0, 1].map((o) => {
      const p = (((q + o) % 2) + 2) % 2
      const swing = p < 1 ? 1 - 2 * p : 2 * (p - 1) - 1
      const high = p < 1 ? 0 : sin((p - 1) * PI)
      const f = [swing * 108 * (1 - stop) + (o ? 24 : -14) * stop, -12 - 46 * high * (1 - stop)]
      const [dx, dy] = [f[0] - hip[0], f[1] - hip[1]]
      const l = max(1, hypot(dx, dy))
      const h = sqrt(max(0, 127 * 127 - (l * l) / 4))
      return { f, knee: [hip[0] + dx / 2 - (dy / l) * -h, hip[1] + dy / 2 + (dx / l) * -h], r: p < 1 ? -0.34 * max(0, swing - 0.5) : 0.9 * high * (swing < 0 ? 1 : 0) - 0.4 * max(0, swing) }
    })
    const leg = ({ f, knee, r }) => { a.l([hip, [knee[0], knee[1]], f], 11, INK); shoe(f[0], f[1], r * (1 - stop)) }
    leg(legs[1])
    const s = cos(q * PI) * (1 - stop)
    // the hand with the phone
    const h = [186, -512 - lift + 3 * sin(q * PI * 2)]
    a.at(0, -bob, 1, 0, () => {
      a.l([[26, -494], [74, -410, 104, -412], [140, -418, h[0] - 14, h[1] + 48]], 10.5, INK)
      phone(h[0], h[1], 1, 0.34)
      a.o(h[0] + 10, h[1] + 38, 17, 22, INK, 0, INK, 0.5)
    })
    leg(legs[0])
    a.at(0, -bob, 1, 0, () => {
      const b = poly([[-36, -478], [-30, -520, -4, -522], [26, -522, 34, -480], [78, -272], [0, -262, -78, -276]])
      a.draw(b, WHITE)
      a.clip(b, () => { a.see(0.5, () => a.f([[-90, -260], [-40, -520], [0, -530], [-22, -400, -36, -262]], '#dce5ea')); a.clip(poly([[-90, -260], [-40, -530], [6, -530], [-22, -400, -34, -262]]), () => hatch(-90, -530, 120, 280, 10)) })
      a.draw(b, null, 6.5, INK)
      a.l([[-16, -486], [-44 + 10 * s, -380, 4 + 56 * s, -286 + 6 * Math.abs(s)]], 11, INK)
      a.o(6 + 58 * s, -276 + 6 * Math.abs(s), 16, 21, INK, 0, INK, -0.3 * s)
    })
    head(20, -626 - bob * 0.8 + nod, 1, () => face(mood, { blink, down: 1 }), 0.02)
  })
  /** Near: the phone from the front, the face beside it. lid 0 to 1; up: how far the thumb is off the glass. */
  const near = (t, mood, { lid = 0, up = 0 } = {}) => {
    // the arm, the body
    a.l([[960, 880], [1050, 1130, 1210, 1090], [1330, 1030, 1420, 780]], 46, INK)
    const b = poly([[1340, 1700], [1420, 900], [1470, 716, 1640, 716], [1800, 716, 1850, 900], [1990, 1700]])
    a.draw(b, WHITE)
    a.clip(b, () => { a.see(0.75, () => a.f([[1420, 1500], [1430, 700], [1900, 690], [2000, 1700], [1780, 1700], [1760, 780, 1590, 790], [1440, 800, 1420, 1500]], '#c9d6dc')); a.clip(poly([[1430, 700], [1900, 690], [2000, 1700], [1780, 1700], [1760, 780, 1590, 790], [1470, 800, 1420, 1100]]), () => hatch(1400, 690, 600, 1000, 22, '#8fa3b8', 3)) })
    a.draw(b, null, 21, INK)
    a.l([[1740, 830], [1800, 1010, 1900, 1160]], 46, INK)
    // the face
    a.at(1584, 306 + 6 * sin(t * 2), 3.66, 0, () => {
      const s = new Path2D()
      s.arc(0, 0, 102, 0, 7)
      a.draw(s, WHITE)
      a.clip(s, () => {
        const m = new Path2D()
        m.arc(0, 0, 104, 0, 7)
        m.arc(-24, -8, 104, 0, 7, true)
        a.see(0.7, () => a.draw(m, '#cfdce2'))
        a.clip(m, () => hatch(-20, -110, 150, 220, 5.4, '#8fa3b8', 0.8))
        for (const i of [-1, 1]) {
          const [u, v] = [i < 0 ? -76 : -24, i < 0 ? -2 : -8]
          a.o(u, v, 8.6, 14 * (1 - 0.35 * lid), INK)
          a.b(u - 14, v - 26, 28, 17 + 9 * lid, WHITE)
          if (lid > 0.3) a.l([[u - 10, v - 7], [u, v - 9, u + 10, v - 6]], 2.4, INK)
          a.l([[u - 2, v + 19], [u + 6, v + 22, u + 9, v + 12]], 1.8, INK)
        }
        a.l([[-90, -27], [-76, -28, -70, -42 - 3 * mood]], 4.4, INK)
        a.l([[-32, -45 - 3 * mood], [-22, -33, 2, -33]], 4.4, INK)
        a.l([[-37, -48], [-42, -42, -38, -33]], 1.6, INK)
        for (const [u, v] of [[-86, 24], [-79, 32], [-84, 33], [-3, 22], [6, 16], [6, 27]]) a.o(u, v, 1.8, 2, null, 1.5, INK)
        a.l([[-52, 52], [-34, 42, -20, 50]], 4.4, INK)
      })
      a.draw(s, null, 6.4, INK)
    })
    // the phone
    a.at(742, 592, 1, -0.228, () => {
      a.b(-222, -352, 422, 716, '#403f45', 9, INK, 56)
      a.b(-184, -356, 386, 716, '#58575c', 8, INK, 52)
      for (const y of [-236, -160]) a.b(-214, y, 17, 62, '#4a494f', 5, INK, 8)
      a.b(-158, -286, 330, 536, '#5da39e', 6, INK, 4)
      a.f([[-156, -284], [30, -284], [-156, 40]], '#6cb0aa')
      a.b(-40, -326, 80, 12, INK, 0, INK, 6)
      a.o(-66, -320, 8, 8, INK)
      a.o(8, 303, 29, 29, '#58575c', 6, INK)
      // the hand round it
      a.f([[222, 300], [160, 210, 176, 90], [100 + 60 * up, 40 - 60 * up, 96 + 60 * up, 12 - 70 * up], [110 + 60 * up, -24 - 70 * up, 160 + 40 * up, -10 - 50 * up], [262, 40, 262, 150], [262, 250, 250, 330]], INK, 12, INK)
    })
  }
  /** Alerts: [x, y, size, 'dot' | 'up' | 'down' | 'play', from]. rings: they send circles out. */
  const alerts = (t, list, rings = false) => list.forEach(([x, y, r, kind, from], i) => {
    const k = motion.pop(t, from, from + 0.22)
    if (t < from) return
    const beat = 1 + 0.09 * sin(t * 13 + i * 2)
    a.at(x, y, k * beat, 0, () => {
      a.see(0.16, () => a.o(0, 0, r * 1.25, r * 1.25, RED))
      if (kind === 'dot') a.o(0, 0, r, r, RED)
      else {
        const p = { up: [[-r, r * 0.8], [r, r * 0.8], [0, -r]], down: [[-r, -r * 0.8], [r, -r * 0.8], [0, r]], play: [[-r * 0.7, -r], [r, 0], [-r * 0.7, r]] }[kind]
        const full = !rings || hash(i + Math.floor(t * 3)) > 0.45
        a.f(p, full ? RED : '#e24a4344', full ? 4 : r * 0.13, RED)
      }
      if (rings && kind === 'dot') { const q = (t * 1.3 + i * 0.37) % 1; a.see(1 - q, () => a.o(0, 0, r * (1.1 + 0.8 * q), r * (1.1 + 0.8 * q), null, 5, RED)) }
    })
  })
  return { walker, near, alerts, INK, RED }
})()
