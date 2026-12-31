// The people of this Style: soft white figures with round heads, no clothes, thick limbs. MIT, see LICENSE.txt.
// Loaded after motion.js. A pose is a list of joints, counted from the floor between the feet; size 1 is 345 high.
const figure = (() => {
  const { a, mix, hash } = motion
  const [INK, WHITE] = ['#0a0a0a', '#ffffff']
  // head, neck, hip, elbows and hands (l, r), knees and feet, tilt of the head
  const P = (head, neck, hip, le, lh, re, rh, lk, lf, rk, rf, tilt = 0) => ({ head, neck, hip, le, lh, re, rh, lk, lf, rk, rf, tilt })
  const POSES = {
    stand: P([0, -300], [0, -236], [0, -130], [-30, -178], [-36, -118], [30, -178], [36, -118], [-14, -66], [-16, 0], [14, -66], [16, 0]),
    point: P([0, -300], [0, -236], [0, -130], [-30, -178], [-36, -118], [58, -214], [112, -214], [-14, -66], [-16, 0], [14, -66], [18, 0]),
    accuse: P([4, -300], [0, -236], [0, -130], [-34, -180], [-20, -128], [52, -196], [82, -240], [-14, -66], [-16, 0], [14, -66], [16, 0]),
    // hands at the head, feet turned out
    despair: P([0, -250], [0, -190], [0, -76], [-72, -170], [-44, -262], [72, -170], [44, -262], [-22, -40], [-44, -8], [22, -40], [44, -8]),
    run: P([50, -262], [20, -204], [-14, -112], [-36, -218], [-76, -190], [54, -170], [108, -176], [-50, -76], [-96, -92], [-2, -58], [-12, 0], 0.1),
    run2: P([46, -266], [18, -208], [-8, -114], [32, -166], [80, -180], [-28, -186], [-66, -160], [32, -78], [22, -14], [-32, -66], [-84, -60], 0.1),
    down: P([60, -76], [26, -42], [-60, -26], [70, -20], [112, -10], [10, -8], [54, 2], [-104, -18], [-150, -14], [-100, -30], [-148, -30], 0.3),
    crawl: P([42, -126], [16, -66], [-34, -24], [4, -40], [34, -4], [60, -62], [112, -20], [-80, -14], [-132, -10], [-80, -26], [-128, -24]),
    stagger: P([28, -272], [2, -212], [-24, -118], [-54, -176], [-22, -126], [40, -166], [78, -108], [-60, -66], [-92, 0], [28, -72], [44, 0], 0.12),
  }
  const eye = {
    cross: (i) => { a.l([[i * 26, -14], [i * 8, -5]], 5, INK); a.o(i * 15, 1, 4, 4.6, INK) },
    shut: (i) => { a.l([[i * 26, -9], [i * 9, -2], [i * 25, 5]], 4.6, INK); a.l([[i * 27, -24], [i * 16, -27, i * 8, -20]], 3.4, INK) },
    dot: (i) => { a.l([[i * 24, -14], [i * 10, -18]], 4, INK); a.o(i * 14, -3, 4, 5, INK) },
  }
  const mouth = {
    shout: () => a.f([[-13, 24], [-10, 10, 0, 10], [12, 10, 14, 23], [0, 17, -13, 24]], INK, 2, INK),
    sad: () => a.l([[-13, 21], [0, 12, 13, 20]], 4.6, INK),
    flat: () => a.l([[-10, 17], [10, 17]], 4.6, INK),
    cry: () => a.f([[-19, 25], [-14, 9, 0, 9], [14, 9, 19, 25], [0, 16, -19, 25]], INK, 3, INK),
  }
  const FACES = { angry: ['cross', 'shout'], firm: ['cross', 'sad'], hurt: ['shut', 'sad'], cry: ['shut', 'cry'], lost: ['dot', 'sad'], calm: ['dot', 'flat'] }
  /**
   * Somebody. x, y the floor, k the size, a pose, a face or null for somebody seen from behind.
   * fill: white, or a grey for the crowd; thick: how heavy the limbs are; edge: the dark line around them; light: a white rim on the side of the light.
   */
  const person = (x, y, k, pose, face, { d = 1, r = 0, fill = WHITE, thick = 1, edge = 6, light = 0, look = 0 } = {}) => {
    const p = typeof pose === 'string' ? POSES[pose] : pose
    const body = 52 * thick
    const legs = [[[p.hip[0] - 13 * thick, p.hip[1]], p.lk, p.lf], [[p.hip[0] + 13 * thick, p.hip[1]], p.rk, p.rf]]
    const arm = (i) => [[p.neck[0] + i * (body / 2 - 10), p.neck[1] + 14], i < 0 ? p.le : p.re, i < 0 ? p.lh : p.rh]
    const [dx, dy] = [p.neck[0] - p.hip[0], p.neck[1] - p.hip[1]]
    const l = Math.hypot(dx, dy) || 1
    const [nx, ny] = [(-dy / l) * (body / 2 - 8), (dx / l) * (body / 2 - 8)]
    const trunk = [[p.neck[0] + nx, p.neck[1] + ny + 6], [p.neck[0] - nx, p.neck[1] - ny + 6], [p.hip[0] - nx * 1.06, p.hip[1] - ny], [p.hip[0] + nx * 1.06, p.hip[1] + ny]]
    a.at(x, y, [d * k, k], r, () => {
      const w = 25 * thick
      const parts = [() => { for (const q of legs) a.l(q, w + 2, fill) }, () => a.f(trunk, fill, 16, fill), () => a.l(arm(-1), w, fill), () => a.l(arm(1), w, fill)]
      // first all of it a little larger in black, then in its own colour: one outline round the whole
      for (const q of legs) a.l(q, w + 2 + edge * 2, INK)
      a.f(trunk, INK, 16 + edge * 2, INK)
      for (const i of [-1, 1]) a.l(arm(i), w + edge * 2, INK)
      a.o(...p.head, 45 + edge, 45 + edge, INK)
      if (light) a.at(light, -2, 1, 0, () => { for (const q of parts) q(); a.o(...p.head, 45, 45, fill) })
      const own = fill
      if (light) { a.see(1, () => { for (const q of legs) a.l(q, w + 2, '#f4f4f4'); a.f(trunk, '#f4f4f4', 16, '#f4f4f4'); a.at(-light, 0, 1, 0, () => { for (const q of legs) a.l(q, w + 2, own); a.f(trunk, own, 16, own) }) }) }
      else { parts[0](); parts[1]() }
      parts[2]()
      parts[3]()
      // the few lines inside
      a.l([[p.hip[0], p.hip[1] + 10], [p.hip[0], p.hip[1] + 24]], 4.4, INK)
      for (const i of [-1, 1]) { const q = arm(i); const m = mix(q[0], q[1], 0.75); if (Math.abs(q[1][0] - p.neck[0]) < body * 0.9) a.l([[m[0] - i * 12, m[1] - 8], [m[0] - i * 12, m[1] + 26]], 3.4, INK) }
      a.at(...p.head, 1, p.tilt, () => {
        a.o(0, 0, 45, 45, INK, 5, INK)
        if (light) { a.o(0, 0, 44, 44, '#f6f6f6'); a.o(-light, 3, 42, 43, own) } else a.o(0, 0, 44, 44, own)
        if (face) a.at(9 * look, 0, 1, 0, () => { const [y, m] = FACES[face]; eye[y](-1); eye[y](1); mouth[m]() })
      })
      // hands at the head go over it
      if (p.lh[1] < p.head[1] + 20 && Math.abs(p.lh[0] - p.head[0]) < 70) for (const i of [-1, 1]) { const q = arm(i); a.l([mix(q[1], q[2], 0.3), q[2]], w + 7, INK); a.l([q[1], q[2]], w, fill) }
    })
  }
  /** A crowd that points at the middle: rows from far and dark to near. x, y the feet of the one in the middle. */
  const crowd = (t, one) => {
    const bob = (n) => 4 * Math.sin(t * 7 + n * 2.1)
    const row = (y, k, fill, xs, pose = 'accuse') => { for (const x of xs) person(x, y + bob(x), k, hash(x) > 0.4 ? pose : 'point', 'angry', { d: x < 340 ? 1 : -1, fill, look: 0.5 }) }
    row(604, 0.64, '#5c5c5c', [-150, -70, 6, 72, 154, 480, 566, 640, 720, 800])
    row(640, 0.8, '#8d8d8d', [-200, -110, -12, 136, 210, 420, 524, 654, 760, 860])
    row(690, 0.9, '#f6f6f6', [-230, -130, 60, 596, 780, 880], 'point')
    row(800, 1.02, '#ffffff', [-160, 40, 628, 810], 'point')
    one()
    for (const [x, d, k] of [[-190, 1, 1.4], [10, 1, 1.3], [184, 1, 1.38], [456, -1, 1.38], [640, -1, 1.32], [840, -1, 1.4]]) person(x, 1190 + bob(x + 3) / 2, k, 'accuse', null, { d, fill: '#a9a9a9', light: 6, edge: 4 })
  }
  return { POSES, WHITE, INK, person, crowd }
})()
