// The painter and the people of this Style: flat warm colours, a fine black line, a round head, one shadow. MIT, see LICENSE.txt.
// Loaded before motion.js. Units: 960x540 when the picture lies, 540x960 when it stands. Colours are hex without the #.
const book = (() => {
  const { sin, cos, PI, max, min } = Math
  const K = '151315'
  const ink = '231e23'
  const clamp = (v, a = 0, b = 1) => min(b, max(a, v))
  /** 0 before x, 1 after y, soft at both ends. */
  const e = (t, x, y) => ((t = clamp((t - x) / (y - x))), t * t * (3 - 2 * t))
  const mix = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => mix(v, b[i], k)) : a + k * (b - a))
  /** A row of moments [[t, value], ...], values numbers or lists: soft at each of them. */
  const keys = (t, ...rows) => {
    if (t <= rows[0][0]) return rows[0][1]
    for (let i = 1; i < rows.length; i++) if (t <= rows[i][0]) return mix(rows[i - 1][1], rows[i][1], e(t, rows[i - 1][0], rows[i][0]))
    return rows.at(-1)[1]
  }
  /** 0 to 1 with a little too much on the way: for what lands on the picture. */
  const pop = (t, from, to) => { const k = clamp((t - from) / (to - from)); return k <= 0 ? 0.001 : k < 0.74 ? 1.135 * e(k, 0, 0.74) : mix(1.135, 1, e(k, 0.74, 1)) }

  let g
  const hex = (c) => '#' + c
  const poly = (...p) => {
    const s = new Path2D()
    s.moveTo(...p[0])
    for (const v of p.slice(1)) v.length === 2 ? s.lineTo(...v) : v.length === 4 ? s.quadraticCurveTo(...v) : s.bezierCurveTo(...v)
    return s
  }
  const oval = (x, y, w, h) => { const s = new Path2D(); s.ellipse(x, y, w, h, 0, 0, 2 * PI); return s }
  const a = {
    get g() { return g },
    use(context) { g = context },
    at(x, y, k, r, draw, sy = k) { g.save(); g.translate(x, y); g.rotate((r * PI) / 180); g.scale(k, sy); draw(); g.restore() },
    clip(p, draw) { g.save(); g.clip(p); draw(); g.restore() },
    draw(p, c, w = 1, line = K) {
      if (c) { p.closePath(); g.fillStyle = hex(c); g.fill(p) }
      if (w) { g.strokeStyle = hex(line); g.lineWidth = w; g.stroke(p) }
      return p
    },
    /** A closed shape: colour, points, line. Two numbers go straight there, four or six in a curve. */
    f: (c, p, w = 1, line = K) => a.draw(poly(...p), c, w, line),
    l: (p, w = 1, c = K) => a.draw(poly(...p), null, w, c),
    o: (x, y, u, v, c, w = 1, line = K) => a.draw(oval(x, y, u, v), c, w, line),
    b(x, y, u, v, c, w = 1, r = 0, line = K) { const p = new Path2D(); p.roundRect(x, y, u, v, r); return a.draw(p, c, w, line) },
    /** Words. n: 1 the written hand, 2 the loud one for prices and signs. al: 0 left, 0.5 middle, 1 right. */
    txt(x, y, s, h, c = K, { n = 1, al = 0.5, slant = 0.12, most, stroke = 0, line = K } = {}) {
      g.save()
      g.font = n === 2 ? `700 ${h}px "Small Change Loud"` : `700 ${h}px "Small Change"`
      let w = g.measureText(s).width
      const k = most && w > most ? most / w : 1
      g.translate(x, y)
      g.transform(k, 0, -slant * k, k, 0, 0)
      g.textAlign = 'left'
      g.textBaseline = 'alphabetic'
      if (stroke) { g.strokeStyle = hex(line); g.lineWidth = stroke; g.strokeText(s, -w * al, 0) }
      g.fillStyle = hex(c)
      g.fillText(s, -w * al, 0)
      g.restore()
      return w * k
    },
    glow(x, y, u, v, c) {
      a.at(x, y, u, 0, () => {
        const q = g.createRadialGradient(0, 0, 0, 0, 0, 1)
        q.addColorStop(0, hex(c))
        q.addColorStop(1, hex(c.slice(0, 6) + '00'))
        g.fillStyle = q
        g.fillRect(-1, -1, 2, 2)
      }, v)
    },
  }

  // ---- heads ----
  /** What is on a head. h: colour of the hair, or of the hat. */
  const HAIR = {
    bob(h, skin) {
      a.f(h, [[-77, 20], [-90, -24, -61, -86, -4, -85], [57, -86, 77, -54, 80, -7], [66, -12, 54, -23, 48, -43], [31, -32, 24, -33, 8, -31], [16, -35, 17, -39], [1, -34, -40, -32, -59, -19], [-67, 5, -63, 40, -49, 52], [-64, 48, -72, 35, -77, 20]], 1.25)
      a.f('c0a090', [[-55, 24], [-68, 21, -67, 4, -58, 5], [-54, 6, -52, 9, -53, 11]], 0.91)
    },
    tail(h) {
      a.f(h, [[-72, 9], [-84, -50, -104, -42, -92, -62], [-66, -93, 5, -102, 44, -69], [68, -53, 77, -34, 78, -9], [65, -12, 46, -27, 39, -48], [24, -23, -16, -27, -32, -33], [-29, -26, -23, -22, -22, -21], [-42, -19, -48, -24, -53, 10]], 1.5)
      a.l([[-49, -56], [-19, -79, 18, -75, 28, -64]], 1.05, '824336')
      a.f('dfac90', [[-55, 6], [-74, -9, -77, 23, -53, 21]], 1.26)
      a.o(-62, 22, 4, 4, 'edc779', 1.11)
    },
    wave(h, skin) {
      a.f(h, [[-75, 17], [-86, 6, -84, -14, -80, -27], [-94, -41, -78, -62, -62, -59], [-59, -81, -37, -87, -22, -79], [-9, -98, 18, -91, 21, -82], [45, -95, 63, -78, 61, -61], [82, -69, 88, -43, 79, -32], [91, -15, 78, -9, 74, -6], [68, -20, 61, -32, 54, -38], [43, -20, 18, -30, 14, -39], [-7, -22, -30, -29, -30, -39], [-41, -32, -49, -37, -47, -39], [-58, -26, -57, -17, -59, 12]], 1.6)
      a.f(skin, [[-59, 11], [-77, -3, -77, 28, -57, 23]], 1.05)
    },
    beanie(h, skin) {
      a.f('56301f', [[-74, 30], [-84, 2, -78, -24, -70, -34], [66, -34], [80, -22, 80, 2, 78, 18], [68, 8, 56, -10, 46, -24], [10, -14, -30, -22, -50, -18], [-58, -8, -54, 8, -58, 16]], 1.3)
      a.f(skin, [[-52, 4], [-74, -12, -80, 24, -55, 22]], 1.1)
      a.l([[-66, 6], [-61, 3, -58, 10]], 0.9, '7c5340')
      a.f(h, [[-76, -34], [-82, -118, 78, -128, 76, -28]], 1.5)
      a.f('e5a94e', [[-82, -44], [-30, -66, 34, -62, 84, -34], [80, -4], [30, -32, -34, -38, -80, -12]], 1.5)
      for (let i = -5; i < 7; i++) { const [x, y] = [i * 13 - 4, -55 + 0.0026 * (i * 13) ** 2 + i * 1.1]; a.l([[x, y], [x + 0.6, y + 19]], 1, 'a56f28') }
    },
    bun(h, skin) {
      a.g.scale(-1, 1) // drawn from the other side: the bun is at the back
      a.o(56, -84, 32, 34, h, 1.4)
      a.l([[42, -100], [62, -106, 74, -92]], 1.2, '6b5a66')
      a.f(h, [[-76, 6], [-90, -60, -48, -92, 0, -90], [54, -90, 88, -56, 82, 10], [82, 34, 72, 46, 66, 50], [70, 20, 62, -4, 44, -28], [8, -22, -34, -26, -48, -20], [-62, -14, -66, 0, -76, 6]], 1.4)
      a.l([[-50, -52], [-20, -70, 20, -66, 40, -48]], 1.1, '6b5a66')
      a.f(skin, [[62, 6], [80, -4, 82, 24, 64, 26]], 1)
      a.o(72, 30, 4.6, 4.6, 'f3e3b8', 1)
      a.g.scale(-1, 1)
    },
  }
  /** The face. look, pitch: where the eyes are; brow -1 worried to 1 cross; smile -1 to 1; talk 0 to 1; blink 0 to 1. */
  const face = (who, { look = 6, pitch = 7, brow = 0, smile = 0.4, talk = 0, blink = 0, lift = 0 } = {}) => {
    a.at(16 + look, 2 + pitch, 1, 0, () => {
      for (const i of [-1, 1]) {
        const x = i * 20.4
        const y = -16.6 - lift
        const d = 5.25 * brow * i
        a.l([[x - 10, y - d], [x - 0.9, y - 6 + 4 * Math.abs(brow), x + 10, y + d]], 1.5, '130f0e')
        if (blink > 0.7) a.l([[x - 5, 1], [x, 2.8, x + 5, 1]], 1.8, '080809')
        else a.o(x, 0, 4.34, 7.05 * (1 - blink * 0.76), '080809', 0)
        if (who.glasses) a.b(x - 16.9, -10.6, 33.8, 23.8, null, 1.42, 6.4, '171418')
      }
      if (who.glasses) { a.l([[-3.7, -3.7], [0, -6.2, 3.7, -3.7]], 1.42); a.l([[37.5, -4], [84 - look, -13 - pitch * 0.58]], 1.4) }
      a.at(0, 30.3, 1, 0, () => {
        if (talk > 0.055) {
          const w = 18.6 - 10 * max(0, talk - 0.97)
          const y = 3 + talk * 8.35
          a.f('48111c', [[-w, -0.7], [-w, -y * 1.11, w, -y * 1.23, w, -1.8], [w, y * 0.93, -w, y * 1.31, -w, -0.7]], 1.04, '130e10')
        } else a.l([[-16.8, -smile * 4.2], [0, smile * 9.3, 17.6, -smile * 4.2]], 1.6, '130f12')
      })
    })
  }
  const head = (who, m) =>
    a.at(0, 0, 1, m.tilt ?? 0, () => {
      if (who.hair === 'tail') a.f(who.hairs, [[-68, -53], [-111, -74, -134, -20, -112, 29], [-100, 47, -124, 57, -126, 55], [-87, 81, -78, 42, -80, -2], [-74, -29, -57, -15, -68, -53]], 1.45)
      if (who.hair === 'bob') a.f(who.hairs, [[-78, -6], [-79, 31, -76, 57, -88, 69], [-62, 81, -21, 78, 14, 78], [37, 78, 59, 72, 65, 67], [62, 58, 78, 22, 72, -12], [40, -39]], 1.35)
      a.o(0, 0, 78, 77, who.skin, 1.26, '080809')
      // the one shadow, on the side away from the light
      a.clip(oval(0, 0, 78, 77), () => a.f('2011153c', [[-100, -92], [-7, -80], [-63, -58, -60, 43, 19, 76], [12, 88, -92, 98]], 0))
      HAIR[who.hair](who.hairs, who.skin)
      face(who, m)
    })
  const body = (who) => {
    const p = a.f(who.cloth, [[-61, 201], [-73, 163, -64, 72, -17, 61], [41, 52, 67, 103, 61, 203], [38, 226, -47, 224, -61, 201]], 1.4)
    a.clip(p, () => {
      if (who.wear === 'suit') {
        a.f('e8e9e9', [[-20, 67], [16, 152], [46, 65]])
        a.f('622e37', [[4, 76], [22, 76], [17, 85], [23, 122], [16, 147], [5, 121], [10, 85]])
        a.l([[-9, 61], [-34, 101], [-11, 105], [-27, 118], [15, 155], [14, 214]], 1.3)
        a.l([[34, 71], [54, 101], [37, 103], [48, 115], [15, 155]], 1.4)
      }
      if (who.wear === 'coat') {
        a.l([[16, 91], [11, 220]], 1.5)
        for (const y of [121, 155, 191]) a.o(24, y, 2.8, 2.8, '291f22', 0)
        a.b(-44, 126, 36, 30, null, 1.4, 5)
        a.l([[-45, 136], [-26, 141, -7, 136]], 1.4)
      }
      if (who.wear !== 'suit') a.f('fafafa', [[-29, 65], [-12, 98], [12, 77], [33, 97], [47, 58]])
      if (who.wear === 'apron') {
        a.l([[-28, 75], [-29, 124]], 7, '455359'); a.l([[43, 86], [44, 124]], 7, '455359')
        a.f('566568', [[-30, 115], [47, 116], [52, 155], [72, 160], [75, 230], [-76, 232], [-76, 146], [-34, 150]])
        a.l([[-22, 163], [38, 163], [37, 190], [-21, 190], [-22, 163]])
      }
      if (who.sash) { a.f('e2aa4a', [[64, 104], [-30, 186], [-18, 202], [76, 122]], 1.3) }
      a.f('0d070a3c', [[-84, 38], [4, 60], [-44, 90, -62, 211, 50, 203], [74, 199], [75, 235], [-80, 234]], 0)
    })
    if (who.sash) { a.o(-22, 194, 14, 14, 'a8453c', 1.3); star(-22, 194, 7.5, 'f7eccb') }
  }
  const star = (x, y, r, c) => a.f(c, Array.from({ length: 10 }, (_, i) => { const [q, n] = [(i * PI) / 5 - PI / 2, i % 2 ? r * 0.45 : r]; return [x + n * cos(q), y + n * sin(q)] }), 0)
  const limb = (from, to, bend, w) => { const [x, y] = mix(from, to, 0.5); a.l([from, [x + bend[0], y + bend[1], ...to]], w, '080809') }

  /** Everybody who has been in a film. hair: bob, tail, wave, beanie, bun. wear: suit, coat, apron. */
  const CAST = {
    nico: { hair: 'beanie', hairs: 'c48432', skin: 'cf9f80', cloth: 'a5472f', wear: 'coat' },
    mayor: { hair: 'bun', hairs: '34242f', skin: '8f5a3e', cloth: '3d4664', wear: 'suit', glasses: true, sash: true },
    maya: { hair: 'bob', hairs: '4b2a25', skin: 'e2b99c', cloth: '2f7a69', wear: 'coat' },
    clerk: { hair: 'wave', hairs: '2b2226', skin: 'b9785a', cloth: '42424c', wear: 'suit', glasses: true },
    baker: { hair: 'tail', hairs: '7a3428', skin: 'e3b596', cloth: 'c9a24e', wear: 'apron' },
  }
  /**
   * Somebody. x, y: the middle of their head; k: size, at 1 the head is 156 wide; side -1 looks left; lean in degrees.
   * m: the face (see `face`) and tilt; hands: { right, left } points of the picture; ground: where the floor is, then they have legs; feet: [[x, y], [x, y]].
   */
  const person = (name, x, y, k, { side = 1, lean = 0, m = {}, hands = {}, bend = {}, ground, feet, over } = {}) => {
    const who = CAST[name] ?? name
    const [c, s] = [cos((lean * PI) / 180), sin((lean * PI) / 180)]
    const pt = (u, v) => [x + (u * c - v * s) * k, y + (u * s + v * c) * k]
    if (ground) {
      const mid = pt(0, 201)[0]
      a.o(mid + 6 * k, ground + 2, k * 84, k * 8, '20191d49', 0)
      for (const [j, d] of [[0, -1], [1, 1]]) {
        const toe = feet?.[j] ?? [mid + d * k * 32, ground]
        limb(pt(d * 19, 206), toe, [d * 6 * k - (feet ? side * -14 * k : 0), -6 * k], 5 * k)
        a.l([toe, [toe[0] + side * 11 * k, toe[1]]], 5 * k, '080809')
      }
    }
    const arm = (right) => {
      const d = right ? 1 : -1
      const tip = (right ? hands.right : hands.left) ?? pt(72 * d, 200)
      limb(pt(47 * d, 96), tip, (right ? bend.right : bend.left) ?? [d * 34 * k, 10 * k], 5 * k)
    }
    if (side < 0 ? hands.right === undefined : true) arm(side < 0)
    a.at(x, y, k, lean, () => { a.g.scale(side, 1); body(who); head(who, m) })
    arm(side > 0)
    if (side < 0 && hands.right !== undefined) arm(true)
    over?.()
  }
  /** A firm with a face: its thing is on its head. logo(): the thing, round 0, 0, about 60 high. */
  const firm = (x, y, k, { side = 1, m = {}, hand, logo, cloth = '414d6b', tilt = 0 } = {}) => {
    const h = hand ? [((hand[0] - x) * side) / k, (hand[1] - y) / k] : [70, 205]
    a.at(x, y, k, 0, () => {
      a.g.scale(side, 1)
      a.l([[-46, 92], [-112, 150, -66, 209]], 5, '080809')
      a.f(cloth, [[-58, 214], [-84, 54, 3, 52, 26, 65], [72, 84, 69, 191, 57, 214]], 1.7)
      a.f('fbf5ed', [[-33, 65], [8, 167], [44, 67]])
      a.f('903f3a', [[2, 78], [25, 79], [17, 90], [20, 134], [8, 160], [-2, 133], [9, 90]])
      a.l([[-33, 75], [-47, 105], [-24, 109], [-36, 122], [8, 169], [43, 118], [32, 106], [51, 100], [42, 76]], 1.5)
      a.l([[9, 166], [9, 214]], 1.4)
      for (const u of [176, 195]) a.o(1, u, 2, 2, 'c3b38f', 1)
      a.l([[47, 96], [(h[0] + 60) / 2, (h[1] + 110) / 2 + 24, ...h]], 5, '080809')
      a.at(0, 0, 1, tilt, () => {
        a.o(0, 0, 81, 79, 'e9e8e2', 1.6)
        a.clip(oval(0, 0, 81, 79), () => a.f('3834392c', [[-77, -19], [-72, -49, -48, -64, -35, -69], [-92, 30, -6, 93, 53, 58], [-2, 109, -94, 61, -77, -19]], 0))
        a.at(-32, -6, 1, 5, logo)
        for (const d of [-1, 1]) {
          const u = 32 + d * 15
          if (m.blink > 0.7) a.l([[u - 5, 0], [u, 2.6, u + 5, 0]], 1.8)
          else a.o(u, -2, 3.9, 6.8, '19151a', 0)
          a.l([[u - 9, -20 - 2 * d], [u, -25, u + 9, -20 + 2 * d]], 1.6)
        }
        if (m.talk > 0.05) a.o(31, 30, 11, 3 + 9 * m.talk, '48111c', 1.2)
        else a.l([[12, 24], [30, 24 + 22 * (m.smile ?? 0.7), 48, 20]], 2.2)
      })
    })
  }
  /** 0 to 1: a blink every few seconds. n: another number for each person. */
  const blink = (t, n = 1) => { const q = (t + n * 1.31) % (3.1 + (n % 3) * 0.6); return q < 0.16 ? sin((q / 0.16) * PI) : 0 }
  return { a, clamp, e, mix, keys, pop, person, firm, star, blink, poly, oval, CAST, ink, face, limb }
})()
