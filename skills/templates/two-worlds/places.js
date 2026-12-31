// The two worlds and what stands in them. Units are U, y up from the ground.
//
//   SET.white(g, t, cam, {...})    the clean room: a floor of tiles and floating blocks, in true perspective
//   SET.wild(g, t, cam, {...})     the landscape: sky, peaks, valley, and the crags you give it
//   SET.door(g, cam, x, {...})     the way from one to the other
//   PROPS                          things for the hands
;(() => {
  const { C, clamp, mix, smooth, hash, noise, blend, fade, stroke, shape, oval, put, curve, trace, plate, glow } = motion
  const { sin, cos, PI, abs, max, min, floor } = Math

  // ---- the white room ----
  const W0 = { front: '#eef1f5', side: '#d3dae3', top: '#fdfeff', under: '#c3ccd8', edge: '#b4bfcc', floor: '#f7f9fb', grid: '#c9d3de' }
  const quad = (g, cam, pts, fill, line, w = 0.007) => shape(g, pts.map((p) => cam.at(...p)), { fill, line, w })
  /** A block with its middle at x, y (its foot), z. */
  const block = (g, cam, x, y, z, w, h, d = w, { fog = clamp(z / 16), tint } = {}) => {
    const f = (c) => blend(tint ? blend(c, tint, 0.25) : c, '#fbfcfd', fog)
    const [x0, x1, y1, z0, z1] = [x - w / 2, x + w / 2, y + h, z - d / 2, z + d / 2]
    const line = f(W0.edge)
    if (cam.x > x1) quad(g, cam, [[x1, y, z0], [x1, y, z1], [x1, y1, z1], [x1, y1, z0]], f(W0.side), line)
    if (cam.x < x0) quad(g, cam, [[x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0]], f(W0.side), line)
    if (cam.y > y1) quad(g, cam, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], f(W0.top), line)
    if (cam.y < y) quad(g, cam, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], f(W0.under), line)
    quad(g, cam, [[x0, y, z0], [x1, y, z0], [x1, y1, z0], [x0, y1, z0]], f(W0.front), line)
  }
  /** Shade a block casts on the floor under it, softer the higher it hangs. */
  const blockShade = (g, cam, x, y, z, w) => {
    const [sx, sy] = cam.at(x, 0, z)
    glow(g, sx, sy, w * (0.95 + y * 0.35) * (3.4 / (3.4 + z)), '#8494a8', 0.5 / (1 + y * 1.6), 0.2)
  }
  const white = (g, t, cam, { blocks = [], seed = 1, tint = '#ffffff' } = {}) => {
    cam.layer(g, 0, () => {
      const c = g.createRadialGradient(0, 1.5, 0.2, 0, 1.2, 4.2)
      c.addColorStop(0, '#ffffff')
      c.addColorStop(0.5, '#f8fafc')
      c.addColorStop(1, '#dde4ec')
      g.fillStyle = c
      g.fillRect(-9, -9, 18, 18)
    })
    cam.layer(g, 1, () => {
      const [l, b, r] = cam.box
      const far = cam.at(0, 0, 60)[1]
      const f = g.createLinearGradient(0, far, 0, b)
      f.addColorStop(0, fade('#ffffff', 0))
      f.addColorStop(0.18, '#ffffff')
      f.addColorStop(1, '#e6ebf1')
      g.fillStyle = f
      g.fillRect(l, b - 1, r - l, far - b + 1)
      // tiles
      const near = -2.7
      for (let i = -44; i <= 44; i++) {
        const x = i * 0.62
        if (abs(x - cam.x) > 27) continue
        const [p, q] = [cam.at(x, 0, near), cam.at(x, 0, 16)]
        const c = g.createLinearGradient(0, b, 0, q[1])
        c.addColorStop(0, '#b9c5d2')
        c.addColorStop(0.55, fade(W0.grid, 0.8))
        c.addColorStop(1, fade('#ffffff', 0))
        stroke(g, [p, q], { w: 0.0065, color: c })
      }
      for (let i = 0; i < 26; i++) {
        const z = near + i * 0.62
        const y = cam.at(0, 0, z)[1]
        stroke(g, [[l - 1, y], [r + 1, y]], { w: 0.0065 * (3.4 / (3.4 + z)) ** 0.5, color: fade(W0.grid, 1 - clamp(i / 25)) })
      }
      // far off: blocks that hang and breathe, each at its own pace. The middle stays free
      const all = []
      for (let i = 0; i < 30; i++) {
        const side = i % 2 ? 1 : -1
        const z = 3.5 + hash(i * 3.7 + seed) * 11
        const w = 0.5 + hash(i * 1.9 + seed) * 1.1
        all.push([side * (2.3 + z * 0.33 + hash(i * 5.3 + seed) * 4.6), 0.1 + hash(i * 7.1 + seed) * 4.6 + 0.09 * sin(t * (0.5 + hash(i)) + i * 2), z, w, w * (0.8 + hash(i * 2.2) * 0.9), w])
      }
      all.sort((a, b) => b[2] - a[2])
      for (const [x, y, z, w] of all) if (y < 1.6) blockShade(g, cam, x, y, z, w)
      for (const v of all) block(g, cam, ...v)
      for (const v of [...blocks].sort((a, b) => b[2] - a[2])) if (v[2] > 0) blockShade(g, cam, v[0], max(0, v[1]), v[2], v[3]), block(g, cam, ...v)
    })
  }

  // ---- the wild: rock ----
  const ROCK = {
    day: { lit: '#b98a63', mid: '#5d4f56', dark: '#2f2c3c', line: '#17151f', grass: '#6f8d52' },
    storm: { lit: '#6f7488', mid: '#434759', dark: '#23263a', line: '#11131d', grass: '#566a5c' },
    dark: { lit: '#3a4362', mid: '#232a42', dark: '#12162a', line: '#080a14', grass: '#26384a' },
    gold: { lit: '#e0a45c', mid: '#6a5160', dark: '#33293f', line: '#1b1424', grass: '#8f8b46' },
  }
  /**
   * A wall of rock under the edge `top` ([x, y] from left to right) down to `base`: split into slabs, each with a lit upper part that ends
   * in a jagged shade, cracks in broken ink. sun: 1 light from the right, -1 from the left. grain: how wide a slab is, in U.
   */
  const crag = (g, top, base, { rock = 'day', seed = 1, sun = 1, grain = 0.3, grass = 0, lit = 1, line = 0.015 } = {}) => {
    const R = typeof rock === 'string' ? ROCK[rock] : rock
    const h = (n) => hash(n * 1.37 + seed * 9.1)
    const [x0, x1] = [top[0][0], top.at(-1)[0]]
    const yAt = (x) => {
      const i = clamp(top.findIndex((p) => p[0] >= x), 1, top.length - 1)
      const [a, b] = [top[i - 1], top[i]]
      return mix(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0] || 1)))
    }
    const high = max(...top.map((p) => p[1]))
    const body = [...top, [x1, base], [x0, base]]
    g.save()
    trace(g, body, true)
    const c = g.createLinearGradient(0, high, 0, base)
    c.addColorStop(0, R.mid)
    c.addColorStop(0.75, R.dark)
    c.addColorStop(1, R.dark)
    g.fillStyle = c
    g.fill()
    g.clip()
    // the joints between slabs, from the edge down
    const joints = []
    for (let x = x0, i = 0; x < x1 + grain; i++) {
      const pts = [[x, yAt(min(x, x1)) + 0.02]]
      let q = x
      for (let y = pts[0][1], j = 0; y > base; j++) {
        const dy = grain * (0.5 + 1.3 * h(i * 7 + j * 3))
        y -= dy
        q += (h(i * 5.1 + j * 2.7) - 0.5) * grain * 0.75 - sun * dy * 0.05
        pts.push([q, y])
        if (h(i * 3.3 + j * 8.1) > 0.62) pts.push([(q += (h(i + j * 4.4) - 0.5) * grain * 0.9), y - grain * 0.05])
      }
      joints.push(pts)
      x += grain * (0.45 + 1.1 * h(i * 2.9))
    }
    const along = (pts, k) => {
      const f = k * (pts.length - 1)
      const i = min(pts.length - 2, floor(f))
      return [mix(pts[i][0], pts[i + 1][0], f - i), mix(pts[i][1], pts[i + 1][1], f - i)]
    }
    for (let i = 0; i < joints.length - 1; i++) {
      const [a, b] = sun > 0 ? [joints[i], joints[i + 1]] : [joints[i + 1], joints[i]]
      const kind = h(i * 6.7)
      // the whole slab, a little lighter or darker than the next
      g.fillStyle = kind > 0.5 ? fade(R.dark, 0.55) : fade(R.mid, 0.4)
      trace(g, [...a, ...[...b].reverse()], true)
      g.fill()
      // its lit faces: one under the edge, then others further down, each less lit
      if (lit) for (let from = kind > 0.3 ? 0 : 0.12 + 0.2 * h(i * 3.9), n = 0; from < 0.85 && n < 5; n++) {
        const deep = (0.09 + 0.2 * h(i * 9.9 + n * 5.3) ** 1.3) * min(1.2, lit)
        const w = 0.3 + 0.55 * h(i * 4.7 + n * 2.9)
        const m = (k) => { const [p, q] = [along(a, min(1, k)), along(b, min(1, k))]; return [mix(q[0], p[0], w), mix(q[1], p[1], w)] }
        const y0 = along(b, from)[1]
        const f = g.createLinearGradient(0, y0, 0, along(b, min(1, from + deep * 1.2))[1])
        const less = min(0.85, n * 0.24)
        f.addColorStop(0, blend(R.lit, R.mid, less))
        f.addColorStop(0.6, blend(R.lit, R.mid, min(0.92, less + 0.3)))
        f.addColorStop(1, blend(R.lit, R.mid, 0.92))
        g.fillStyle = f
        const e = (k) => along(b, min(1, from + deep * k))
        trace(g, n ? [e(0), e(0.5), e(1), m(from + deep * 0.9), m(from + deep * 0.45), m(from + deep * 0.12)] : [b[0], e(0.5), e(1), [mix(m(from + deep * 0.8)[0], e(1)[0], 0.4), m(from + deep * 0.86)[1]], m(from + deep * 0.95), m(from + deep * 0.5), m(0)], true)
        g.fill()
        if (n && h(i + n * 7) > 0.35) stroke(g, [m(from + deep * 0.12), e(0)], { w: line * 0.7, color: R.line })
        from += deep + 0.05 + 0.2 * h(i * 2.1 + n * 4.4)
      }
      // the shaded side of the joint
      g.fillStyle = fade(R.line, 0.35)
      const e = 0.4 + 0.6 * h(i * 8.3)
      const n = max(2, floor(a.length * e))
      trace(g, [...a.slice(0, n), ...a.slice(0, n).reverse().map(([x, y], j) => [x + sun * grain * 0.16 * (j / n) * h(i + j), y])], true)
      g.fill()
    }
    for (let i = 0; i < joints.length; i++) {
      const pts = joints[i]
      const n = max(2, floor(pts.length * (0.35 + 0.65 * h(i * 5.9))))
      stroke(g, pts.slice(0, n), { w: line * (0.55 + 0.6 * h(i)), color: R.line })
      if (h(i * 7.7) > 0.4) {
        const p = along(pts, 0.2 + 0.5 * h(i * 1.3))
        stroke(g, [p, [p[0] + grain * 0.3, p[1] - grain * 0.12], [p[0] + grain * 0.42, p[1] - grain * 0.42]], { w: line * 0.5, color: R.line })
      }
    }
    // the edge itself catches the light
    const rim = top.map(([x, y], i) => [x, y - grain * (0.1 + 0.14 * h(i * 3.1))])
    g.fillStyle = fade(grass ? R.grass : R.lit, 0.95)
    if (lit) {
      const under = []
      for (let x = x0, i = 0; x <= x1; x += grain * 0.34, i++) under.push([x, yAt(x) - grain * (0.07 + 0.2 * h(i * 3.1 + 5) * (i % 2 ? 1 : 0.35))])
      trace(g, [...top, ...under.reverse()], true)
      g.fill()
      stroke(g, under, { w: line * 0.45, color: fade(R.line, 0.7) })
    }
    g.restore()
    stroke(g, top, { w: line * 1.5, color: R.line })
    if (grass) for (let i = 0, x = x0; x < x1; x += 0.1 + 0.3 * h(i++ * 2.1)) if (h(i * 4.9) < grass) tuft(g, x, yAt(x), 0.07 + 0.08 * h(i), R, i + seed)
  }
  const tuft = (g, x, y, k, R = ROCK.day, seed = 1, sway = 0) => {
    for (let i = -3; i <= 3; i++) {
      const lean = i * 0.16 + (hash(seed + i) - 0.5) * 0.2 + sway
      const q = k * (1.15 - abs(i) * 0.13)
      trace(g, [[x + i * k * 0.12 - k * 0.07, y - 0.004], [x + i * k * 0.12 + lean * q * 0.5, y + q * 0.6], [x + i * k * 0.14 + lean * q * 1.4, y + q], [x + i * k * 0.12 + k * 0.08, y - 0.004]], true)
      g.fillStyle = blend(R.grass, R.line, i % 2 ? 0.45 : 0.15)
      g.fill()
    }
  }
  /** One stone, cut in planes. */
  const rock = (g, x, y, w, h, { rock = 'day', seed = 1, sun = 1, line = 0.015 } = {}) => {
    const R = typeof rock === 'string' ? ROCK[rock] : rock
    const r = (n) => hash(n * 2.3 + seed * 5.7)
    const pts = [[-0.5, 0], [-0.52, 0.24 + 0.14 * r(1)], [-0.36, 0.62 + 0.2 * r(2)], [-0.1, 0.94], [0.16, 1 - 0.1 * r(3)], [0.4, 0.62 + 0.14 * r(4)], [0.53, 0.26 + 0.1 * r(5)], [0.48, 0]].map(([a, b]) => [x + a * w * sun, y + b * h])
    const ridge = [[x - 0.02 * w * sun, y + 0.6 * h], [x + 0.1 * w * sun, y + 0.3 * h], [x + 0.05 * w * sun, y]]
    shape(g, pts, {
      fill: R.mid, line: R.line, w: line,
      inside: () => {
        trace(g, [pts[2], pts[3], pts[4], pts[5], ridge[0]], true)
        g.fillStyle = R.lit
        g.fill()
        trace(g, [pts[5], pts[6], pts[7], ridge[2], ridge[1], ridge[0]], true)
        g.fillStyle = blend(R.lit, R.mid, 0.55)
        g.fill()
        trace(g, [pts[0], pts[1], pts[2], [x - 0.3 * w * sun, y + 0.3 * h], [x - 0.2 * w * sun, y]], true)
        g.fillStyle = R.dark
        g.fill()
        stroke(g, [pts[2], ridge[0], pts[5]], { w: line * 0.6, color: R.line })
        stroke(g, [ridge[0], ridge[1], [ridge[2][0], y + 0.1 * h]], { w: line * 0.6, color: R.line })
        stroke(g, [[x - 0.34 * w * sun, y + 0.34 * h], [x - 0.24 * w * sun, y + 0.2 * h]], { w: line * 0.5, color: R.line })
      },
    })
  }

  // ---- the wild: sky and distance ----
  const AIR = {
    day: { high: '#3f9db5', low: '#cfeadb', cloud: '#fffdf2', shade: '#bfe0dc', peak: '#6fa2a8', near: '#4f8a83', field: '#8fae69', field2: '#5f8a5a', ink: '#3b6a72' },
    storm: { high: '#2c3247', low: '#7f8798', cloud: '#565e78', shade: '#373e55', peak: '#56607a', near: '#444c64', field: '#4d5f5d', field2: '#3d4b50', ink: '#262c40' },
    dark: { high: '#0c1020', low: '#1c2440', cloud: '#1a2138', shade: '#12182b', peak: '#19213a', near: '#141a30', field: '#17223a', field2: '#121a2f', ink: '#0a0e1c' },
    gold: { high: '#6b6684', low: '#ffe39a', cloud: '#8d7d92', shade: '#6a5f7e', peak: '#c79a86', near: '#98748a', field: '#c4a55c', field2: '#7f7a50', ink: '#6b4f68' },
  }
  const cloud = (g, x, y, k, A, seed = 1) => {
    const bumps = Array.from({ length: 6 }, (_, i) => [x + (i - 2.5) * 0.3 * k, y + 0.02 * k, (0.16 + 0.2 * hash(i * 3.3 + seed) * sin((PI * (i + 0.7)) / 6.4)) * k])
    const path = (dx, dy, q) => {
      g.beginPath()
      for (const [a, b, r] of bumps) g.moveTo(a + r * q + dx, b + dy), g.arc(a + dx, b + dy, r * q, 0, 7)
    }
    g.save()
    g.beginPath()
    g.rect(x - 3 * k, y - 0.02 * k, 6 * k, 3 * k)
    g.clip()
    path(0, 0, 1)
    g.fillStyle = A.shade
    g.fill()
    path(0.035 * k, 0.055 * k, 0.9)
    g.fillStyle = A.cloud
    g.fill()
    g.restore()
    // long thin ends
    for (const [dx, w, dy] of [[-0.2, 1.7, 0], [0.5, 1.1, -0.07]]) {
      trace(g, curve([[x + (dx - w / 2) * k, y + dy * k], [x + dx * k, y + (dy + 0.035) * k], [x + (dx + w / 2) * k, y + dy * k], [x + dx * k, y + (dy - 0.03) * k]], true), true)
      g.fillStyle = A.shade
      g.fill()
    }
  }
  /** A wide roof of heavy cloud, its lower edge in lumps. */
  const roof = (g, y, color, seed, t = 0, rim) => {
    const pts = [[-9, 9], [-9, y]]
    for (let i = 0; i <= 60; i++) pts.push([-9 + i * 0.3, y + 0.16 * noise(i * 0.55 + t * 0.12, seed) - 0.075 * abs(sin(i * 0.62 + seed + noise(i * 0.31, seed) * 2))])
    pts.push([9, 9])
    trace(g, curve(pts, false, 4), true)
    g.fillStyle = color
    g.fill()
    if (rim) stroke(g, curve(pts.slice(2, -1), false, 4), { w: 0.016, color: rim })
  }
  const peaks = (g, y, high, color, A, seed, step = 0.9) => {
    for (let i = -8; i <= 8; i++) {
      const x = i * step + (hash(i + seed) - 0.5) * step * 0.6
      const h = high * (0.45 + 0.75 * hash(i * 2.7 + seed))
      const w = step * (0.9 + 0.5 * hash(i * 1.3 + seed))
      const tip = [x + 0.06, y + h]
      trace(g, [[x - w, y - 1], [x - w * 0.5, y + h * 0.42], [x - w * 0.2, y + h * 0.7], tip, [x + w * 0.24, y + h * 0.6], [x + w * 0.55, y + h * 0.3], [x + w, y - 1]], true)
      g.fillStyle = color
      g.fill()
      trace(g, [tip, [x + w * 0.24, y + h * 0.6], [x + w * 0.55, y + h * 0.3], [x + w, y - 1], [x + w * 0.2, y - 1], [x + w * 0.12, y + h * 0.3], [x - w * 0.04, y + h * 0.52], [x + 0.05, y + h * 0.7]], true)
      g.fillStyle = blend(color, A.low, 0.32)
      g.fill()
      stroke(g, [[x - w * 0.5, y + h * 0.42], [x - w * 0.2, y + h * 0.7], tip, [x + w * 0.24, y + h * 0.6], [x + w * 0.55, y + h * 0.3]], { w: 0.007, color: blend(color, A.ink, 0.55) })
    }
  }
  const hills = (g, y, color, A, seed, trees = 1) => {
    const top = Array.from({ length: 41 }, (_, i) => [-8 + i * 0.4, y + 0.22 * noise(i * 0.42, seed) + 0.05 * noise(i * 1.3, seed + 2)])
    const all = curve(top, false, 5)
    trace(g, [...all, [8, y - 4], [-8, y - 4]], true)
    g.fillStyle = color
    g.fill()
    g.save()
    g.clip()
    for (let i = 0; i < 26; i++) {
      const x = -8 + i * 0.64 + hash(i + seed) * 0.4
      trace(g, curve([[x, y - 0.1 - 0.3 * hash(i * 3 + seed)], [x + 0.5, y + 0.02 - 0.3 * hash(i * 3 + seed)], [x + 1.1, y - 0.14 - 0.3 * hash(i * 3 + seed)], [x + 0.5, y - 0.22 - 0.3 * hash(i * 3 + seed)]], true), true)
      g.fillStyle = blend(color, i % 2 ? A.field2 : A.low, 0.3)
      g.fill()
    }
    g.restore()
    stroke(g, all, { w: 0.007, color: blend(color, A.ink, 0.6) })
    if (trees) for (let i = 0; i < 90; i++) {
      const j = floor(hash(i * 1.7 + seed) * (all.length - 1))
      const [x, q] = all[j]
      const yy = q - 0.03 - 0.36 * hash(i * 4.1 + seed) ** 1.5
      const h = 0.05 + 0.05 * hash(i)
      trace(g, [[x - h * 0.34, yy], [x, yy + h], [x + h * 0.34, yy]], true)
      g.fillStyle = blend(A.field2, A.ink, 0.35)
      g.fill()
    }
  }
  /** Rays that fan out below x, y; they breathe. */
  const rays = (g, x, y, t, k, long = 5) => {
    g.save()
    g.globalCompositeOperation = 'screen'
    for (let i = 0; i < 9; i++) {
      const a = -PI / 2 + (i - 4) * 0.21 + 0.03 * sin(t * 0.4 + i * 2)
      const w = 0.035 + 0.05 * hash(i * 3.1)
      const c = g.createLinearGradient(x, y, x + cos(a) * long, y + sin(a) * long)
      c.addColorStop(0, fade('#ffe9a8', 0.75 * k * (0.7 + 0.3 * sin(t * (0.6 + hash(i)) + i * 3))))
      c.addColorStop(1, fade('#ffd070', 0))
      g.fillStyle = c
      trace(g, [[x + cos(a) * 0.08, y], [x + cos(a - w) * long, y + sin(a - w) * long], [x + cos(a + w) * long, y + sin(a + w) * long]], true)
      g.fill()
    }
    g.restore()
  }
  /** Sky and distance. air: 'day' | 'storm' | 'dark' | 'gold', or two of them and k, how far it has turned. drift: wind in the clouds. valley: false leaves out hills and river. */
  const wild = (g, t, cam, { air = 'day', to, k = 0, drift = 0.03, valley = true, sun = [0.9, 1.2] } = {}) => {
    const paint = (name, a) => {
      const A = AIR[name]
      g.save()
      const draw = (depth, f) => cam.layer(g, depth, () => { g.globalAlpha = a; f() })
      draw(0, () => plate(g, `sky-${name}`, [-6, -4.6, 6, 6], (p) => {
        const c = p.createLinearGradient(0, 3.4, 0, 0.1)
        c.addColorStop(0, A.high)
        c.addColorStop(1, A.low)
        p.fillStyle = c
        p.fillRect(-9, -9, 18, 18)
      }, { fine: 0.2 }))
      if (name === 'gold') cam.layer(g, 0.06, () => { glow(g, sun[0], sun[1], 3.2, '#fff0b0', a, 0.8); rays(g, sun[0], sun[1] + 0.1, t, a, 5.4) })
      if (name === 'day') draw(0.08, () => {
        for (const [x, y, s, n] of [[-2.9, 1.9, 1.5, 1], [2.6, 2.3, 1.7, 2], [0.3, 1.35, 0.8, 3], [-1.1, 2.75, 0.9, 4], [4.4, 1.5, 1.2, 5], [-5, 2.6, 1.3, 6]]) {
          const q = ((x + t * drift * (0.6 + s * 0.4) + 6.5 + 13) % 13) - 6.5
          put(g, q, 0.86 + (y - 1.35) * (motion.isTall() ? 0.95 : 0.52), 0, 1, () => plate(g, `cloud-${n}`, [-2, -0.3, 2, 0.8], (p) => cloud(p, 0, 0, s, A, n * 3), { fine: 1 }))
        }
      })
      else draw(0.1, () => {
        const open = name === 'gold' ? 0.2 : 0
        const lift = motion.isTall() ? 0.45 : 0
        roof(g, 0.98 + lift + open, blend(A.cloud, A.low, 0.4), 3, t * drift * 14, name === 'gold' ? fade('#ffe9a8', 0.8) : null)
        roof(g, 1.2 + lift + open, blend(A.cloud, A.low, 0.12), 8, t * drift * 22, name === 'gold' ? fade('#ffdf94', 0.55) : null)
        roof(g, 1.42 + lift + open, A.shade, 13, t * drift * 32)
      })
      if (valley) {
        draw(0.16, () => plate(g, `peaks-${name}`, [-6, -2, 6, 2.2], (p) => peaks(p, 0.3, 0.95, A.peak, A, 4), { fine: 0.8 }))
        draw(0.26, () => plate(g, `peaks2-${name}`, [-6.4, -2.4, 6.4, 2], (p) => { peaks(p, 0.06, 0.75, A.near, A, 11, 1.25); hills(p, 0.12, blend(A.field, A.low, 0.25), A, 5) }, { fine: 0.8 }))
        draw(0.4, () => plate(g, `field-${name}`, [-7, -4, 7, 1], (p) => {
          hills(p, -0.25, A.field, A, 9)
          const river = curve([[-0.6, -0.5], [0.1, -0.66], [-0.3, -0.84], [0.7, -1.1], [0.2, -1.5], [1.4, -2.2]], false, 8)
          stroke(p, river, { w: 0.06, color: blend(A.low, '#ffffff', 0.4) })
          hills(p, -1.25, A.field2, A, 17)
        }, { fine: 0.9 }))
      }
      g.restore()
    }
    paint(air, 1)
    if (to && k > 0) paint(to, clamp(k))
  }

  // ---- the door between the two ----
  /** A door in a white slab, seen from the side the camera is on: its plane is crosswise to the way. open: 0 to 1. through(g): draws the other side. */
  const door = (g, cam, x, { open = 1, through, high = 1.42, y = 0, tint = '#ffffff' } = {}) => {
    const right = cam.x > x // which face we see
    const [a, b] = [-0.5, 1.5] // the opening, from near to far
    const [z0, z1] = [-0.72, 1.78]
    const [top, wall, thick] = [y + high, y + high + 0.24, right ? 0.14 : -0.14]
    const f = (c) => blend(c, tint, 0.18)
    // the slab: the edge nearest to us, then the face with a hole in it
    quad(g, cam, [[x, y, z0], [x + -thick, y, z0], [x + -thick, wall, z0], [x, wall, z0]], f(W0.front), '#8d99a8', 0.011)
    g.save()
    const hole = [[x, y, a], [x, y, b], [x, top, b], [x, top, a]].map((p) => cam.at(...p))
    trace(g, hole, true)
    g.save()
    g.clip()
    through?.(g, hole)
    // the thickness of the wall, inside
    quad(g, cam, [[x, y, b], [x - thick, y, b], [x - thick, top, b], [x, top, b]], f(W0.under), null)
    g.restore()
    const frame = [[x, y, z0], [x, y, z1], [x, wall, z1], [x, wall, z0]].map((p) => cam.at(...p))
    g.beginPath()
    frame.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)))
    g.closePath()
    hole.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)))
    g.closePath()
    g.fillStyle = f(W0.side)
    g.fill('evenodd')
    Object.assign(g, { strokeStyle: '#8d99a8', lineWidth: 0.011, lineJoin: 'round' })
    g.stroke()
    // what closes it: a panel that goes up into the slab
    const up = y + (top - y) * clamp(open)
    if (open < 1) {
      quad(g, cam, [[x, up, a], [x, up, b], [x, top, b], [x, top, a]], f('#f4f6f9'), '#8d99a8', 0.011)
      for (const k of [0.33, 0.66]) stroke(g, [cam.at(x, mix(up, top, k), a), cam.at(x, mix(up, top, k), b)], { w: 0.007, color: '#aab5c2' })
    }
    g.restore()
  }

  // ---- things for the hands ----
  const PROPS = {
    /** The reel the line of light comes off. turns: how far it has turned, in radians, or a function of t. */
    reel: (g, w, h, c = C.LIGHT, t, part) => {
      const r = w / 2
      const a = typeof part.turns === 'function' ? part.turns(t) : part.turns ?? 0
      oval(g, 0, 0, r, r, { fill: '#2a2e39', w: 0.014 })
      oval(g, 0, 0, r * 0.74, r * 0.74, { fill: c, w: 0.01, inside: () => { for (const k of [0.68, 0.6, 0.52]) oval(g, 0, 0, r * k, r * k, { fill: null, line: '#ff9db3', w: 0.006 }) } })
      oval(g, 0, 0, r * 0.42, r * 0.42, { fill: '#f4f6f8', w: 0.01 })
      for (let i = 0; i < 3; i++) stroke(g, [[0, 0], [cos(a + (i * 2 * PI) / 3) * r * 0.36, sin(a + (i * 2 * PI) / 3) * r * 0.36]], { w: 0.014 })
      oval(g, 0, 0, r * 0.12, r * 0.12, { fill: C.INK, line: null })
    },
    cup: (g, w, h, c = '#ffffff', t) => {
      shape(g, [[-w * 0.4, h * 0.5], [w * 0.4, h * 0.5], [w * 0.32, -h * 0.5], [-w * 0.32, -h * 0.5]], { fill: c, w: 0.012 })
      stroke(g, [[w * 0.38, h * 0.3], [w * 0.66, h * 0.12], [w * 0.34, -h * 0.2]], { w: 0.014, curved: true })
      for (const n of [-0.12, 0.12]) stroke(g, [0, 1, 2, 3].map((i) => [n * w + sin(t * 3 + i * 1.6 + n * 9) * w * 0.09, h * (0.66 + i * 0.2)]), { w: 0.008, color: '#aeb9c6', curved: true })
    },
    box: (g, w, h, c = '#d9a05f') => {
      shape(g, [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], { fill: c, w: 0.014 })
      stroke(g, [[-w / 2, h * 0.2], [w / 2, h * 0.2]], { w: 0.01 })
    },
    phone: (g, w, h, c = '#262a36') => {
      shape(g, [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], { fill: c, w: 0.012 })
      shape(g, [[-w * 0.38, -h * 0.4], [w * 0.38, -h * 0.4], [w * 0.38, h * 0.4], [-w * 0.38, h * 0.4]], { fill: '#bfeaff', line: null })
    },
    paper: (g, w, h, c = '#ffffff') => {
      shape(g, [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], { fill: c, w: 0.012 })
      for (const k of [0.28, 0.08, -0.12, -0.3]) stroke(g, [[-w * 0.34, h * k], [w * 0.3, h * k]], { w: 0.009, color: '#9fabb9' })
    },
    stone: (g, w, h) => rock(g, 0, -h / 2, w, h, { seed: 3 }),
  }
  const thing = (g, part, w, h, t) => {
    const draw = typeof part.thing === 'function' ? part.thing : PROPS[part.thing]
    if (!draw) throw new Error(`${part.id}: there is no prop "${part.thing}". There are: ${Object.keys(PROPS).join(', ')}; or give a function (g, w, h, color, t)`)
    draw(g, w, h, part.color, t, part)
  }

  Object.assign(motion, { thing, PROPS, ROCK, AIR, SET: { white, block, blockShade, wild, crag, rock, tuft, cloud, roof, rays, peaks, hills, door } })
})()
