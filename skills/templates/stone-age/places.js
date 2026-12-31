// The cave, the hill and what stands in them. Units are U, y up from the ground.
;(() => {
  const { C, clamp, mix, smooth, hash, noise, blend, fade, stroke, shape, oval, put, curve, trace, plate, glow, hatch } = motion
  const { sin, cos, PI, abs, max, min, floor } = Math
  const wide = () => (motion.isTall() ? 5.2 : 4.6)

  // ---- stone ----
  /**
   * The outline of a slab round 0, 0: a disc of radius R; sides: how far each of its four sides is cut flat, 0 to 1 (right, top, left, bottom);
   * broken: how far each corner is off, 0 to 1 (top right, top left, bottom left, bottom right). a: half of the square that comes out.
   */
  const slab = ({ R = 0.42, a = 0.31, sides = [0, 0, 0, 0], broken = [0, 0, 0, 0] } = {}) => Array.from({ length: 56 }, (_, i) => {
    const q = (i / 56) * 2 * PI
    let r = R * (1 + 0.012 * noise(i * 0.7, 3))
    sides.forEach((c, n) => {
      const f = cos(q - (n * PI) / 2)
      if (c > 0 && f > 0.3) r = min(r, mix(R * 1.02, a / f, c))
    })
    const n = floor(((q / PI) * 2) % 4)
    if (broken[n]) r = min(r, mix(r, a * (1.07 + 0.03 * noise(i * 1.1, 5)), broken[n]))
    return [cos(q) * r, sin(q) * r]
  })
  const PROPS = {
    /** The wheel, or what is left of it. The Part's `cut` gives sides and broken corners: an object, or a function of t. */
    wheel: (g, w, h, color = C.STONE, t, part) => {
      const cut = (typeof part.cut === 'function' ? part.cut(t) : part.cut) ?? {}
      const pts = slab({ R: w / 2, a: w * 0.37, ...cut })
      shape(g, pts, {
        fill: color, w: 0.024, seed: 11,
        inside: () => {
          for (let i = 0; i < 30; i++) stroke(g, [[(hash(i) - 0.5) * w, (hash(i * 3) - 0.5) * w], [(hash(i) - 0.5) * w + 0.02, (hash(i * 3) - 0.5) * w - 0.012]], { w: 0.007, color: fade(C.INK, 0.45), seed: i })
          hatch(g, [-w * 0.1, -w * 0.5, w * 0.62, -w * 0.12], { gap: 0.028, a: 0.7, alpha: 0.4 })
          stroke(g, [[-w * 0.3, w * 0.2], [-w * 0.18, w * 0.12], [-w * 0.2, w * 0.02]], { w: 0.009, seed: 12 })
        },
      })
      oval(g, 0, 0, w * 0.1, w * 0.1, { fill: '#3b2f2a', w: 0.018, seed: 13 })
    },
    chisel: (g, w, h) => shape(g, [[-w / 2, h * 0.3], [w / 2, h * 0.36], [w * 0.3, -h / 2], [0, -h * 0.62], [-w * 0.3, -h / 2]], { fill: '#6d675f', w: 0.012, seed: 14 }),
    /** A stone on a stick. */
    hammer: (g, w, h) => {
      stroke(g, [[0, -h * 0.5], [0.004, h * 0.4]], { w: 0.046, seed: 15 })
      stroke(g, [[0, -h * 0.5], [0.004, h * 0.4]], { w: 0.026, color: '#a8743f', seed: 15 })
      shape(g, [[-w / 2, h * 0.2], [w * 0.4, h * 0.16], [w / 2, h * 0.4], [w * 0.3, h * 0.56], [-w * 0.42, h * 0.52]], { fill: C.STONE, w: 0.016, seed: 16 })
      for (const k of [0.24, 0.32, 0.4]) stroke(g, [[-w * 0.12, h * k], [w * 0.14, h * (k + 0.04)]], { w: 0.01, color: '#d9c9a4', seed: 17 })
    },
    bowl: (g, w, h, c = '#8a6a4a', t) => {
      shape(g, [[-w / 2, h * 0.2], [w / 2, h * 0.2], [w * 0.36, -h * 0.36], [w * 0.14, -h * 0.5], [-w * 0.14, -h * 0.5], [-w * 0.36, -h * 0.36]], { fill: c, w: 0.018, seed: 18, inside: () => hatch(g, [0, -h, w, h * 0.3], { alpha: 0.5 }) })
      oval(g, 0, h * 0.2, w / 2, h * 0.17, { fill: '#c98f3a', w: 0.014, seed: 19 })
      for (const n of [-0.22, 0.05, 0.26]) stroke(g, [0, 1, 2, 3, 4].map((i) => [n * w + sin(t * 2.4 + i * 1.3 + n * 9) * w * 0.07, h * (0.45 + i * 0.3)]), { w: 0.01, color: fade('#fff6e0', 0.75), curved: true, seed: 20 })
    },
    club: (g, w, h) => shape(g, [[-w * 0.16, -h / 2], [w * 0.16, -h / 2], [w * 0.5, h * 0.3], [w * 0.2, h / 2], [-w * 0.3, h * 0.47], [-w * 0.46, h * 0.2]], { fill: '#8a6238', w: 0.016, curved: true, seed: 21 }),
    meat: (g, w, h) => {
      stroke(g, [[-w * 0.5, -h * 0.3], [0, 0]], { w: 0.045, seed: 22 })
      stroke(g, [[-w * 0.5, -h * 0.3], [0, 0]], { w: 0.025, color: '#fffaf0', seed: 22 })
      oval(g, w * 0.16, h * 0.08, w * 0.34, h * 0.36, { fill: '#b5533c', w: 0.018, seed: 23, inside: () => hatch(g, [0, -h, w, h], { alpha: 0.4 }) })
    },
    stone: (g, w, h) => rock(g, 0, -h / 2, w, h, 5),
    stick: (g, w, h) => stroke(g, [[0, -h / 2], [0.012, 0], [-0.006, h / 2]], { w: 0.026, color: '#6b4a2c', seed: 24 }),
  }
  const thing = (g, part, w, h, t) => {
    const draw = typeof part.thing === 'function' ? part.thing : PROPS[part.thing]
    if (!draw) throw new Error(`${part.id}: there is no prop "${part.thing}". There are: ${Object.keys(PROPS).join(', ')}; or give a function (g, w, h, color, t)`)
    draw(g, w, h, part.color, t, part)
  }
  const rock = (g, x, y, w, h, seed = 1, color = '#9b7a55') => {
    const r = (n) => hash(n * 2.3 + seed * 5.7)
    const pts = [[-0.5, 0], [-0.5, 0.35 + 0.15 * r(1)], [-0.3, 0.8 + 0.1 * r(2)], [0.02, 1], [0.32, 0.8 + 0.1 * r(3)], [0.5, 0.4 + 0.1 * r(4)], [0.5, 0]].map(([a, b]) => [x + a * w, y + b * h])
    shape(g, pts, {
      fill: color, curved: false, seed, inside: () => {
        trace(g, [pts[1], pts[2], pts[3], pts[4], [x + 0.1 * w, y + 0.62 * h], [x - 0.2 * w, y + 0.56 * h]], true)
        g.fillStyle = blend(color, '#ffe9c0', 0.28)
        g.fill()
        hatch(g, [x + 0.05 * w, y, x + 0.6 * w, y + 0.55 * h], { gap: 0.03, seed, alpha: 0.6 })
      },
    })
  }

  // ---- the cave ----
  const wash = (g, [x0, y0, x1, y1], n, colors, seed, a = 0.1) => {
    for (let i = 0; i < n; i++) {
      const [x, y, r] = [mix(x0, x1, hash(i * 1.7 + seed)), mix(y0, y1, hash(i * 3.3 + seed)), 0.06 + 0.4 * hash(i * 5.1 + seed) ** 2]
      trace(g, curve(Array.from({ length: 9 }, (_, j) => [x + cos((j / 9) * 2 * PI) * r * (0.7 + 0.6 * hash(i * 9 + j)), y + sin((j / 9) * 2 * PI) * r * (0.5 + 0.5 * hash(i * 7 + j))]), true, 5), true)
      g.fillStyle = fade(colors[i % colors.length], a)
      g.fill()
    }
  }
  /** What they painted on the wall: a mammoth, hands, a hunt. */
  const paintings = (g, x, y, k = 1) => put(g, x, y, 0.03, k, () => {
    const red = fade('#7d2d16', 0.72)
    const s = (pts, w = 0.022) => stroke(g, pts, { w, color: red, curved: true })
    s([[-0.42, 0], [-0.4, 0.2], [-0.24, 0.32], [0, 0.28], [0.16, 0.36], [0.3, 0.26], [0.34, 0.08], [0.3, -0.06]], 0.03)
    for (const q of [-0.36, -0.2, 0.06, 0.2]) s([[q, 0.12], [q + 0.01, -0.08]], 0.028)
    s([[0.3, 0.08], [0.42, 0], [0.54, 0.08]])
    oval(g, 0.22, 0.24, 0.014, 0.014, { fill: red, line: null })
    for (const [a, b] of [[0.75, 0.1], [0.98, 0.16], [1.2, 0.06]]) {
      s([[a, b + 0.18], [a, b]], 0.02)
      s([[a - 0.05, b - 0.1], [a, b], [a + 0.06, b - 0.1]], 0.018)
      s([[a - 0.13, b + 0.2], [a, b + 0.13], [a + 0.09, b + 0.08]], 0.016)
      oval(g, a, b + 0.22, 0.03, 0.03, { fill: red, line: null })
    }
    for (const [a, b, r] of [[-0.85, 0.3, -0.2], [-0.66, 0.02, 0.2], [-1.02, 0.02, 0.05]]) put(g, a, b, r, 0.9, () => {
      oval(g, 0, 0, 0.055, 0.06, { fill: red, line: null })
      for (let i = 0; i < 5; i++) stroke(g, [[(i - 2) * 0.022, 0.03], [(i - 2) * 0.036, 0.13 - 0.018 * abs(i - 2)]], { w: 0.02, color: red })
    })
  })
  const flame = (g, x, y, h, t, seed = 1) => {
    const f = (k, w, color, line, q) => {
      const pts = [[-0.5, 0], [-0.62, 0.28], [-0.36, 0.52], [-0.4, 0.8], [-0.12, 0.62], [0.02, 1.08], [0.2, 0.66], [0.42, 0.78], [0.38, 0.46], [0.6, 0.26], [0.46, 0]]
      shape(g, pts.map(([a, b], i) => [x + a * w * h + b * h * 0.1 * sin(t * 7.3 + b * 4 + seed) * (b > 0.1), y + b * h * k * (1 + (i % 2 ? 0.13 : 0.03) * sin(t * (9 + i) + i * 2 + seed + q))]), { fill: color, line, w: 0.015, curved: true, seed: 30 + q })
    }
    f(1, 0.62, C.FIRE, C.INK, 0)
    f(0.68, 0.42, '#ffc23a', null, 1)
    f(0.36, 0.24, '#fff3b8', null, 2)
  }
  const fire = (g, x, y, h, t) => {
    for (const [a, b, r] of [[-0.02, 0.02, 0.24], [0.04, 0.03, -0.3], [0, 0.05, 0.04]]) put(g, x + a, y + b, r, 1, () => {
      stroke(g, [[-0.2, 0], [0.2, 0]], { w: 0.07, seed: 31 })
      stroke(g, [[-0.2, 0], [0.2, 0]], { w: 0.045, color: '#6b4327', seed: 31 })
    })
    flame(g, x, y + 0.05, h, t)
    for (let i = 0; i < 6; i++) {
      const q = (t * 0.55 + hash(i * 3.1)) % 1
      g.globalAlpha = 1 - q
      oval(g, x + sin(q * 7 + i * 2) * 0.08 + (hash(i) - 0.5) * 0.16, y + h * (0.7 + q * 1.5), 0.013 * (1.2 - q), 0.018 * (1.2 - q), { fill: '#ffb03b', line: null })
      g.globalAlpha = 1
    }
    for (const [a, w, s] of [[-0.3, 0.17, 3], [0.29, 0.19, 7], [-0.13, 0.15, 5], [0.12, 0.16, 9]]) rock(g, x + a, y - 0.05, w, 0.1, s, '#8a7360')
  }
  /** The cave: walls in folds, teeth of stone, paintings, a way out at `mouthAt` (night, or `day`). fireAt: x, or false. */
  const cave = (g, t, cam, { mouthAt = 1.45, day = false, fireAt = -1.35, paintAt = -0.25, seed = 1 } = {}, inside) => {
    const X = wide()
    cam.layer(g, 0.55, () => {
      plate(g, `out-${day}`, [-3, -1, 5, 3], (q) => {
        const c = q.createLinearGradient(0, 2.2, 0, 0)
        c.addColorStop(0, day ? '#e9c98e' : '#1d2140')
        c.addColorStop(1, day ? '#f6e3b4' : '#47466b')
        q.fillStyle = c
        q.fillRect(-3, -1, 8, 4)
        if (!day) for (let i = 0; i < 70; i++) oval(q, mix(-2, 4, hash(i * 1.3)), 0.5 + 1.9 * hash(i * 2.9), 0.008 + 0.008 * hash(i), 0.008 + 0.008 * hash(i), { fill: '#fff4d0', line: null })
        if (!day) oval(q, mouthAt * 0.8 + 0.12, 1.28, 0.12, 0.12, { fill: '#ffe9b0', w: 0.012 })
        shape(q, curve([[-3, 0.35], [-1, 0.5], [0.4, 0.36], [1.2, 0.52], [2, 0.4], [3.4, 0.6], [5, 0.4], [5, -1], [-3, -1]].slice(0, 7)).concat([[5, -1], [-3, -1]]), { fill: day ? '#b98a50' : '#2c2a4a', w: 0.014 })
      }, { fine: 0.8 })
    })
    cam.layer(g, 0.9, () => plate(g, `cave-${mouthAt}-${paintAt}`, [-X, -1.2, X, 3.6], (q) => {
      const hole = curve([[mouthAt - 0.5, -0.3], [mouthAt - 0.52, 0.5], [mouthAt - 0.4, 1.05], [mouthAt - 0.1, 1.36], [mouthAt + 0.24, 1.3], [mouthAt + 0.5, 0.95], [mouthAt + 0.58, 0.4], [mouthAt + 0.54, -0.3]], false, 6)
      const c = q.createRadialGradient(-0.9, 0.7, 0.3, -0.4, 1, 4.4)
      c.addColorStop(0, '#dca257')
      c.addColorStop(0.45, '#b5743a')
      c.addColorStop(1, '#5e341f')
      q.fillStyle = c
      q.beginPath()
      q.rect(-X, -1.2, 2 * X, 4.8)
      hole.forEach((p, i) => (i ? q.lineTo(...p) : q.moveTo(...p)))
      q.closePath()
      q.fill('evenodd')
      q.save()
      q.beginPath()
      q.rect(-X, -1.2, 2 * X, 4.8)
      hole.forEach((p, i) => (i ? q.lineTo(...p) : q.moveTo(...p)))
      q.closePath()
      q.clip('evenodd')
      // folds: each a lighter and a darker side
      for (let i = 0; i < 17; i++) {
        const x = -X + (i + 0.5 * hash(i + seed)) * ((2 * X) / 16)
        const pts = curve(Array.from({ length: 7 }, (_, j) => [x + 0.22 * noise(j * 0.8 + i * 3, seed) + 0.05 * j * (hash(i) - 0.5), 3.6 - j * 0.66]), false, 6)
        trace(q, [...pts, ...[...pts].reverse().map(([a, b], j) => [a + 0.16 + 0.2 * abs(noise(j * 0.14, i)), b])], true)
        q.fillStyle = fade(i % 2 ? '#ffd899' : '#4a230f', i % 2 ? 0.16 : 0.2)
        q.fill()
        const [p0, p1] = [floor(pts.length * 0.5 * hash(i * 3)), floor(pts.length * (0.6 + 0.4 * hash(i * 5)))]
        stroke(q, pts.slice(p0, p1), { w: 0.012, color: '#3a1f12', seed: i })
        if (hash(i * 9) > 0.4) hatch(q, [x + 0.03, 0.4 + hash(i) * 1.4, x + 0.26, 0.75 + hash(i) * 1.4], { gap: 0.045, w: 0.007, color: '#3a1f12', seed: i, alpha: 0.5 })
      }
      wash(q, [-X, 0, X, 3], 90, ['#ffdf9f', '#5a2c12', '#e9a850'], 4, 0.07)
      paintings(q, paintAt, 1.12, 0.8)
      // the ring of stone round the way out
      const ring = hole.map(([x, y]) => [mouthAt + 0.04 + (x - mouthAt - 0.04) * 1.22, y * 1.13])
      trace(q, [...hole, ...[...ring].reverse()], true)
      q.fillStyle = fade('#4a230f', 0.35)
      q.fill()
      stroke(q, ring, { w: 0.014, color: '#3a1f12' })
      q.restore()
      stroke(q, hole, { w: 0.026 })
    }, { fine: 1.1 }))
    cam.layer(g, 1, () => {
      plate(g, 'cave-floor', [-X, -2.6, X, 0.5], (q) => {
        const edge = curve(Array.from({ length: 21 }, (_, i) => [-X + (i / 20) * 2 * X, 0.1 + 0.05 * noise(i * 0.9, 6)]), false, 5)
        shape(q, [...edge, [X, -2.6], [-X, -2.6]], { fill: '#a86d38', w: 0.016, line: '#3a1f12' })
        q.save()
        q.beginPath()
        q.rect(-X, -2.6, 2 * X, 2.68)
        q.clip()
        const c = q.createLinearGradient(0, 0.1, 0, -1.3)
        c.addColorStop(0, fade('#e9b56c', 0.7))
        c.addColorStop(1, fade('#4a230f', 0.6))
        q.fillStyle = c
        q.fillRect(-X, -2.6, 2 * X, 2.7)
        wash(q, [-X, -1.6, X, 0], 60, ['#ffdf9f', '#5a2c12'], 8, 0.09)
        for (let i = 0; i < 60; i++) { const [x, y] = [mix(-X, X, hash(i * 1.9)), -0.1 - 1.3 * hash(i * 4.3)]; stroke(q, [[x, y], [x + 0.06 + 0.06 * hash(i), y - 0.006]], { w: 0.009, color: fade('#3a1f12', 0.7), seed: i }) }
        for (let i = 0; i < 16; i++) rock(q, mix(-X, X, hash(i * 6.1)), -0.16 - 1.2 * hash(i * 3.7), 0.06 + 0.07 * hash(i), 0.04 + 0.03 * hash(i), i, '#b98a55')
        q.restore()
        for (const [x, w, h, s] of [[mouthAt - 0.66, 0.34, 0.26, 3], [mouthAt + 0.72, 0.5, 0.36, 4], [-2.4, 0.6, 0.5, 6], [-2.86, 0.4, 0.3, 8]]) rock(q, x, 0.02, w, h, s, '#a57843')
      })
      if (fireAt !== false) fire(g, fireAt, 0.02, 0.46, t)
      inside()
      if (fireAt !== false) glow(g, fireAt, 0.35, 2.6, '#ff9a3c', 0.3 + 0.05 * sin(t * 9.1) * sin(t * 5.3), 0.85, 'screen')
    })
    cam.layer(g, 1.25, () => plate(g, 'teeth', [-X, 0.9, X, 4.4], (q) => {
      for (let i = 0; i < 22; i++) {
        const x = -X + (i + 0.6 * hash(i * 2)) * ((2 * X) / 21)
        const [w, h] = [0.12 + 0.13 * hash(i * 3.3), 0.16 + 0.5 * hash(i * 5.9) ** 1.6]
        const y = motion.isTall() ? 2.12 : 1.62
        shape(q, [[x - w, y + 2.6], [x - w, y + 0.3], [x - w * 0.45, y - h * 0.3], [x + 0.01, y - h], [x + w * 0.4, y - h * 0.35], [x + w, y + 0.3], [x + w, y + 2.6]], { fill: '#6e3f22', w: 0.02, seed: i, inside: () => hatch(q, [x, y - h, x + w, y + 0.6], { gap: 0.032, seed: i, alpha: 0.6 }) })
      }
      const c = q.createLinearGradient(0, 4.4, 0, motion.isTall() ? 2 : 1.4)
      c.addColorStop(0, '#2b140a')
      c.addColorStop(0.55, fade('#2b140a', 0.6))
      c.addColorStop(1, fade('#2b140a', 0))
      q.globalCompositeOperation = 'source-atop'
      q.fillStyle = c
      q.fillRect(-X, 0.9, 2 * X, 4)
    }, { fine: 0.9 }))
  }

  // ---- outside ----
  const mammoth = (g, x, y, k, t, seed = 1, color = '#6b4a35') => put(g, x, y, 0, k, () => {
    const step = sin(t * 2.2 + seed * 2)
    const leg = (q, n) => shape(g, [[q - 0.09, 0.4], [q - 0.075 + 0.05 * step * n, 0.02], [q + 0.085 + 0.05 * step * n, 0.02], [q + 0.09, 0.4]], { fill: n > 0 ? color : blend(color, C.INK, 0.3), w: 0.022, seed: 40 + q * 10 })
    leg(-0.28, -1)
    leg(0.3, -1)
    const nod = 0.03 * sin(t * 1.1 + seed)
    shape(g, [[-0.62, 0.42], [-0.58, 0.8], [-0.36, 0.98], [-0.05, 0.98], [0.16, 1.08], [0.42, 1.2 + nod], [0.62, 1.05 + nod], [0.68, 0.78 + nod], [0.52, 0.56], [0.46, 0.3], [0.32, 0.4], [0.2, 0.27], [0.04, 0.38], [-0.12, 0.27], [-0.28, 0.38], [-0.44, 0.27]], { fill: color, w: 0.026, curved: true, seed: 41, inside: () => { for (let i = 0; i < 46; i++) { const [a, b] = [mix(-0.6, 0.6, hash(i * 1.3)), mix(0.3, 1.15, hash(i * 2.7))]; stroke(g, [[a, b], [a + 0.02, b - 0.08]], { w: 0.012, color: fade(C.INK, 0.5), seed: i }) } } })
    leg(-0.46, 1)
    leg(0.14, 1)
    const swing = 0.05 * sin(t * 1.4 + seed)
    stroke(g, [[0.66, 0.84 + nod], [0.8, 0.62], [0.78 + swing, 0.34], [0.86 + swing, 0.18]], { w: 0.13, curved: true, seed: 42 })
    stroke(g, [[0.66, 0.84 + nod], [0.8, 0.62], [0.78 + swing, 0.34], [0.86 + swing, 0.18]], { w: 0.09, color, curved: true, seed: 42 })
    stroke(g, [[0.6, 0.7 + nod], [0.82, 0.5], [1.06, 0.56], [1.1, 0.76]], { w: 0.068, curved: true, seed: 43 })
    stroke(g, [[0.6, 0.7 + nod], [0.82, 0.5], [1.06, 0.56], [1.1, 0.76]], { w: 0.038, color: '#fff4dc', curved: true, seed: 43 })
    oval(g, 0.55, 0.88 + nod, 0.022, 0.026, { fill: C.INK, line: null })
    stroke(g, [[-0.61, 0.76], [-0.7, 0.56], [-0.68, 0.42]], { w: 0.024, curved: true, seed: 44 })
  })
  const bush = (g, x, y, k, seed = 1) => {
    for (let i = 0; i < 11; i++) {
      const a = PI * (0.12 + (0.76 * i) / 10)
      stroke(g, [[x, y], [x + cos(a) * k * 0.6, y + sin(a) * k * 0.6], [x + cos(a) * k * (1 + 0.3 * hash(i + seed)), y + sin(a) * k * (0.9 + 0.3 * hash(i + seed))]], { w: 0.02 * k * 3, color: i % 2 ? '#6f7a3c' : '#4c5a30', curved: true, seed: i })
    }
  }
  /** Sky, table mountains and the wide valley. sun: [x, y]. late: 0 noon, 1 the sun goes down. */
  const valley = (g, t, cam, { sun = [0.6, 1.5], late = 0, herd = true } = {}) => {
    const X = 6.4
    cam.layer(g, 0, () => {
      const c = g.createLinearGradient(0, 2.3, 0, 0)
      c.addColorStop(0, blend('#8fb7b0', '#c8683c', late))
      c.addColorStop(1, blend('#f3dfae', '#ffc566', late))
      g.fillStyle = c
      g.fillRect(-9, -9, 18, 18)
    })
    cam.layer(g, 0.06, () => {
      glow(g, sun[0], sun[1], 1.7, '#fff3c0', 0.75)
      oval(g, sun[0], sun[1], 0.2 + 0.08 * late, 0.2 + 0.08 * late, { fill: blend('#fff3c8', '#ff9a4a', late), w: 0.016 })
      for (const [x, y, k, n] of [[-1.7, 1.75, 1, 1], [1.7, 2.05, 1.2, 2], [0, 2.35, 0.8, 3], [3.1, 1.55, 0.9, 4], [-3.2, 2.2, 1.1, 5]]) {
        const q = x + 0.03 * t * n * 0.4
        shape(g, [[-0.5, 0], [-0.44, 0.09], [-0.24, 0.13], [-0.12, 0.23], [0.1, 0.22], [0.2, 0.13], [0.4, 0.1], [0.5, 0]].map(([a, b]) => [q + a * k, y + b * k]), { fill: blend('#fdf3da', '#ffb98a', late), w: 0.014, curved: true, seed: n })
      }
    })
    const table = (q, y, h, color, seed, step) => {
      for (let i = -5; i <= 5; i++) {
        const [x, w, k] = [i * step + (hash(i + seed) - 0.5) * step * 0.7, step * (0.3 + 0.3 * hash(i * 2 + seed)), h * (0.4 + 0.7 * hash(i * 3 + seed))]
        shape(q, [[x - w * 1.35, y - 0.3], [x - w * 0.95, y + k * 0.55], [x - w * 0.8, y + k * 0.95], [x - w * 0.3, y + k], [x + w * 0.2, y + k * 0.97], [x + w * 0.84, y + k], [x + w, y + k * 0.5], [x + w * 1.4, y - 0.3]], { fill: color, w: 0.014, seed: i + 9, line: blend(color, C.INK, 0.6), inside: () => { hatch(q, [x + w * 0.2, y - 0.2, x + w * 1.4, y + k], { gap: 0.05, a: 1.35, w: 0.009, color: blend(color, C.INK, 0.6), alpha: 0.6, seed: i + 9 }); stroke(q, [[x - w, y + k * 0.7], [x + w, y + k * 0.66]], { w: 0.009, color: blend(color, C.INK, 0.45) }) } })
      }
      shape(q, [...curve(Array.from({ length: 19 }, (_, i) => [-X + (i / 18) * 2 * X, y + 0.06 * noise(i * 1.1, seed)]), false, 4), [X, y - 5], [-X, y - 5]], { fill: color, w: 0.012, line: blend(color, C.INK, 0.5) })
    }
    cam.layer(g, 0.16, () => plate(g, 'tables-1', [-X, -3, X, 2.4], (q) => table(q, 0.35, 0.95, '#c9a27c', 3, 1.2), { fine: 0.7 }))
    cam.layer(g, 0.3, () => plate(g, 'tables-2', [-X, -4, X, 2.4], (q) => { table(q, 0.02, 0.8, '#c08a55', 8, 1.7); wash(q, [-X, -1.5, X, 0], 40, ['#e9c98e', '#8f7a3c'], 3, 0.12) }, { fine: 0.8 }))
    if (late) cam.layer(g, 0, () => { g.globalAlpha = 0.16 * late; g.fillStyle = '#7a2a3a'; g.fillRect(-9, -9, 18, 18); g.globalAlpha = 1 })
  }
  /** Ground with this outline, dry grass on its edge. pts from left to right. */
  const land = (g, pts, base, { color = '#c4904c', seed = 1, grass = 1 } = {}) => {
    const all = curve(pts, false, 6)
    shape(g, [...all, [pts.at(-1)[0], base], [pts[0][0], base]], {
      fill: color, w: 0.024, seed, inside: () => {
        const [x0, x1] = [pts[0][0], pts.at(-1)[0]]
        const top = max(...pts.map((p) => p[1]))
        for (let i = 0; i < all.length - 1; i += 2) { // darker the deeper, along the edge
          const [x, y] = all[i]
          stroke(g, [[x, y - 0.05 - 0.05 * hash(i)], [x + 0.03, y - 0.13 - 0.08 * hash(i)]], { w: 0.009, color: fade('#4a230f', 0.6), seed: i })
        }
        const c = g.createLinearGradient(0, top, 0, top - 2.4)
        c.addColorStop(0, fade('#ffe0a0', 0.3))
        c.addColorStop(1, fade('#5a2c12', 0.55))
        g.fillStyle = c
        g.fillRect(x0, base, x1 - x0, top - base)
        wash(g, [x0, top - 2.4, x1, top], 70, ['#ffdf9f', '#5a2c12', '#8f7a3c'], seed + 4, 0.09)
        for (let i = 0; i < 80; i++) { const [x, y] = [mix(x0, x1, hash(i * 1.9 + seed)), top - 2.6 * hash(i * 4.3 + seed)]; stroke(g, [[x, y], [x + 0.07, y - 0.012]], { w: 0.009, color: fade('#3a1f12', 0.55), seed: i }) }
      },
    })
    if (grass) for (let i = 0; i < all.length; i += 3) if (hash(i * 3.7 + seed) > 0.5) { const [x, y] = all[i]; for (const n of [-1, 0, 1]) stroke(g, [[x + n * 0.02, y], [x + n * 0.04, y + 0.06 + 0.05 * hash(i + n)]], { w: 0.011, color: '#6b6a30', seed: i + n }) }
  }

  Object.assign(motion, { thing, PROPS, slab, SET: { cave, fire, flame, rock, valley, land, bush, mammoth, paintings, wash } })
})()
