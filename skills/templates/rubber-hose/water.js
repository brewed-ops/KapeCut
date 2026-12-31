// Water, as cartoons drew it: flat blue-grey you can see through, with a pale edge and hard bands of light.
const water = (() => {
  const { path, oval, put, ink, hash, clamp, smooth, mix } = motion
  const [BLUE, DEEP, PALE] = ['#8fa9b1', '#71899299', '#d3e2e4']
  const bead = (g, x, y, r, turn = 0, long = 1) => put(g, x, y, turn, [r, r * long], () => {
    path(g, 'M0 -2.6Q0.2 -1.2 0.8 -0.1Q1.1 0.9 0 1.05Q-1.1 0.9 -0.8 -0.1Q-0.2 -1.2 0 -2.6Z', '#a9c1c8', 0.22, '#5d737b')
    path(g, 'M-0.35 0.1Q-0.45 0.5 -0.1 0.7', null, 0.25, '#eef6f5')
  })
  /** Drops that fall one after the other from a line x0 to x1 at top, for `long` frames each. */
  const drip = (g, f, { x0, x1, top, bottom, n = 9, long = 22, r = 6, on = 0, off = 1e9 }) => {
    for (let i = 0; i < n; i++) {
      const born = hash(i + 5) * long
      const life = (f + born) / long
      const k = life % 1
      const turn = Math.floor(life)
      const at = f - k * long
      if (at < on || at > off) continue
      const y = mix(top, bottom, k * k * 0.7 + k * 0.3)
      bead(g, mix(x0, x1, hash(i * 3.1 + turn * 7.7)), y, r * clamp(k * 6), 0, 1 + k * 0.5)
    }
  }
  /** Hard rain: long pale strokes. */
  const rain = (g, f, { x0, x1, top, bottom, n = 60 }) => {
    for (let i = 0; i < n; i++) {
      const k = (f / 9 + hash(i)) % 1
      const turn = Math.floor(f / 9 + hash(i))
      const x = mix(x0, x1, hash(i * 1.7 + turn * 3.3))
      const y = mix(top, bottom, k)
      const l = 34 + 44 * hash(i + 40)
      if (y + l > bottom + 40) continue
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x, y + l)
      ink(g, 2.6, `rgba(205,220,226,${0.75 * clamp(k * 5)})`)
    }
  }
  const puddle = (g, x, y, rx, ry, a = 1) => {
    if (a <= 0) return
    g.save()
    g.globalAlpha = a
    g.beginPath()
    for (let i = 0; i <= 48; i++) {
      const q = (i / 48) * Math.PI * 2
      const k = 1 + 0.05 * Math.sin(q * 3 + 1) + 0.035 * Math.sin(q * 5)
      g.lineTo(x + Math.cos(q) * rx * k, y + Math.sin(q) * ry * k)
    }
    g.fillStyle = 'rgba(112,136,144,0.62)'
    g.fill()
    ink(g, 3, 'rgba(190,206,208,0.75)')
    path(g, `M${x - rx * 0.6} ${y - ry * 0.3}Q${x - rx * 0.2} ${y - ry * 0.62} ${x + rx * 0.2} ${y - ry * 0.5}M${x + rx * 0.3} ${y + ry * 0.35}Q${x + rx * 0.5} ${y + ry * 0.4} ${x + rx * 0.72} ${y + ry * 0.08}`, null, 3, 'rgba(214,226,226,0.6)')
    g.restore()
  }
  /** A crown of water that jumps up where a foot lands: age in frames, 0 to about 14. */
  const crown = (g, x, y, age, size = 1) => {
    if (age <= 0 || age > 15) return
    const up = Math.sin(Math.PI * clamp(age / 13)) ** 0.7 * 175 * size
    const wide = (92 + 52 * smooth(age / 8)) * size
    g.save()
    g.globalAlpha = clamp((15 - age) / 5)
    const wall = (back) => {
      const n = 9
      g.beginPath()
      g.moveTo(x - wide * 0.72, y)
      for (let i = 0; i <= n; i++) {
        const p = (i / n) * 2 - 1
        const h = up * (0.35 + 0.75 * Math.abs(p) ** 1.4) * (0.75 + 0.5 * hash(i + (back ? 20 : 0))) * (back ? 0.8 : 1)
        const [bx, by] = [x + p * wide * 0.78, y - h * 0.42]
        const [tx, ty] = [x + p * wide * (1.12 + 0.3 * Math.abs(p)), y - h]
        g.quadraticCurveTo(bx - 6, by, tx, ty)
        g.quadraticCurveTo(bx + 8, by + 6, x + (p + 1 / n) * wide * 0.8, y - h * 0.3)
      }
      g.lineTo(x + wide * 0.72, y)
      g.quadraticCurveTo(x, y + 24 * size, x - wide * 0.72, y)
      g.fillStyle = back ? 'rgba(120,143,150,0.85)' : 'rgba(143,165,172,0.82)'
      g.fill()
      ink(g, 3, 'rgba(214,228,230,0.9)')
    }
    wall(true)
    wall(false)
    g.restore()
    for (let i = 0; i < 12; i++) {
      const a = -Math.PI / 2 + (hash(i + 3) - 0.5) * 2.3
      const v = (13 + 12 * hash(i + 8)) * size
      const [px, py] = [x + Math.cos(a) * v * age * 1.5, y - 40 * size + Math.sin(a) * v * age + 0.95 * age * age]
      if (py < y) bead(g, px, py, 5.5 * size * clamp((16 - age) / 5), Math.atan2(Math.sin(a) * v + 1.9 * age, Math.cos(a) * v * 1.5) - Math.PI / 2, 1.4)
    }
  }
  /** Drops thrown from one point: age in frames. */
  const spray = (g, x, y, age, { n = 12, a = -2.2, wide = 1.2, v = 20, r = 7, long = 16, seed = 0 }) => {
    if (age <= 0 || age > long) return
    for (let i = 0; i < n; i++) {
      const q = a + (hash(i + seed) - 0.5) * wide
      const s = v * (0.5 + 0.8 * hash(i + seed + 30))
      const [vx, vy] = [Math.cos(q) * s, Math.sin(q) * s + 1.8 * age]
      bead(g, x + Math.cos(q) * s * age, y + Math.sin(q) * s * age + 0.9 * age * age, r * (0.6 + 0.7 * hash(i + seed + 60)) * clamp((long - age) / 5), Math.atan2(vy, vx) - Math.PI / 2, 1.3)
    }
  }
  /** The gush out of a spout at a, that bends down to b. wide: at both ends. k: how far it has come. Bands of light run down it. */
  const gush = (g, f, a, b, wide, k = 1, cut = 0) => {
    const at = (p, side) => {
      const x = mix(a[0], b[0], 1 - (1 - p) ** 1.9)
      const y = mix(a[1], b[1], p ** 1.5)
      return [x + side * mix(wide[0], wide[1], p), y + (side > 0 ? 24 : 0) * (1 - p)]
    }
    const n = 22
    g.save()
    g.beginPath()
    for (let i = 0; i <= n; i++) g.lineTo(...at(mix(cut, k, i / n), -0.5))
    for (let i = 7; i >= 0; i--) g.lineTo(...at(Math.min(1.06, k + (i % 2 ? 0.05 : 0)), i / 7 - 0.5))
    for (let i = n; i >= 0; i--) g.lineTo(...at(mix(cut, k, i / n), 0.5))
    g.closePath()
    g.fillStyle = BLUE
    g.fill()
    ink(g, 5, PALE)
    g.clip()
    for (let j = -1; j < 5; j++) {
      const p0 = (j + ((f / 7) % 1)) / 4
      const band = (off, len, c) => {
        g.beginPath()
        for (let i = 0; i <= 10; i++) g.lineTo(...at(clamp(p0 + off, 0, 1.2), i / 10 - 0.5))
        for (let i = 10; i >= 0; i--) g.lineTo(...at(clamp(p0 + off + len * (i % 2 ? 0.4 : 1.1 + 0.5 * hash(i + j * 0)), 0, 1.25), i / 10 - 0.5))
        g.fillStyle = c
        g.fill()
      }
      band(0.09, 0.12, '#718992')
      band(0, 0.075, PALE)
    }
    g.restore()
  }
  /** Water that runs down both sides of something round, from its crown to y1. */
  const runoff = (g, f, x, y, r, y1, k) => {
    if (k <= 0) return
    g.save()
    g.globalAlpha = Math.min(1, k * 1.5)
    for (const side of [-1, 1]) {
      const w = 34 * k
      const wave = Math.sin(f * 0.9 + side) * 5
      const p = new Path2D()
      p.moveTo(x + side * r * 0.2, y - 6)
      p.bezierCurveTo(x + side * r * 0.9, y + 4, x + side * (r + 6), y + r * 0.6, x + side * (r - 6) + wave, y1)
      p.lineTo(x + side * (r - 6 - 2.4 * w) + wave, y1)
      p.bezierCurveTo(x + side * (r - w), y + r * 1.1, x + side * (r - w), y + r * 0.5, x + side * r * 0.2, y + 26)
      p.closePath()
      g.fillStyle = 'rgba(143,169,177,0.85)'
      g.fill(p)
      g.strokeStyle = PALE
      g.lineWidth = 4
      g.stroke(p)
    }
    g.restore()
  }
  /** One tongue of water from a to its tip c, bent over b: broad where it starts, round at the tip. */
  const tongue = (a, b, c, w) => {
    const q = Math.atan2(c[1] - a[1], c[0] - a[0])
    const [nx, ny] = [-Math.sin(q) * w, Math.cos(q) * w]
    const p = new Path2D()
    p.moveTo(a[0] - nx, a[1] - ny)
    p.quadraticCurveTo(b[0] - nx * 0.9, b[1] - ny * 0.9, c[0] - nx * 0.22, c[1] - ny * 0.22)
    p.quadraticCurveTo(c[0] + (c[0] - b[0]) * 0.12, c[1] + (c[1] - b[1]) * 0.12, c[0] + nx * 0.22, c[1] + ny * 0.22)
    p.quadraticCurveTo(b[0] + nx * 0.9, b[1] + ny * 0.9, a[0] + nx, a[1] + ny)
    p.closePath()
    return p
  }
  /**
   * Water that hits something round and bursts off it, in tongues that shoot out and then hang. x, y: the crown. out: how far
   * they reach to each side, fall: how low they hang, r: half the width of what is hit, cover: how far down it is under water, 0 to 1.
   */
  const burst = (g, f, { x, y, out, fall, r, cover = 0, alpha = 1 }) => {
    if (alpha <= 0) return
    const beat = Math.floor(f / 2)
    const jump = (i, seed) => hash(i * 1.9 + seed) * 0.8 + hash(i * 1.9 + seed + beat * 0.37) * 0.2
    /** One layer: a skirt with n round tongues at its hem, each of its own length. k: how big, w: how broad a tongue is. */
    const layer = (n, k, w, seed, color, line) => {
      const p = new Path2D()
      const [R, D] = [out * k, fall * k]
      p.moveTo(x - r * 0.8, y - 20)
      p.quadraticCurveTo(x, y - 74, x + r * 0.8, y - 20)
      p.bezierCurveTo(x + mix(r, R, 0.5), y - 26, x + R * 0.78, y + D * 0.12, x + R * 0.66, y + D * 0.5)
      p.quadraticCurveTo(x, y + D * 0.98, x - R * 0.66, y + D * 0.5)
      p.bezierCurveTo(x - R * 0.78, y + D * 0.12, x - mix(r, R, 0.5), y - 26, x - r * 0.8, y - 20)
      const all = [p]
      for (let i = 0; i < n; i++) {
        const q = ((i + 0.3 + 0.4 * hash(i + seed + 70)) / n) * 2 - 1
        const l = 0.66 + 0.5 * jump(i, seed)
        const side = Math.abs(q)
        const from = [x + q * R * 0.5, y + D * (0.42 - 0.34 * side)]
        const tip = [x + q * R * (0.72 + 0.42 * l), y + D * l * (1.12 - 0.62 * side ** 2)]
        all.push(tongue(from, [mix(from[0], tip[0], 0.62) + q * 46, mix(from[1], tip[1], 0.36) - 34 * side], tip, w * (0.7 + 0.7 * hash(i + seed + 9))))
      }
      if (line) {
        g.strokeStyle = PALE
        g.lineWidth = line
        for (const q of all) g.stroke(q)
      }
      g.fillStyle = color
      for (const q of all) g.fill(q)
    }
    g.save()
    g.globalAlpha = alpha
    g.lineJoin = 'round'
    layer(13, 1, 46, 3, '#8aa3ab', 15)
    layer(11, 0.74, 30, 31, PALE, 0)
    layer(11, 0.68, 27, 31, '#9bb3ba', 0)
    layer(9, 0.4, 20, 57, PALE, 0)
    layer(9, 0.33, 17, 57, '#7d969f', 0)
    g.restore()
    if (cover > 0) { // the skin of water over what stands under it: one sees through it
      g.save()
      g.globalAlpha = alpha * 0.62
      g.beginPath()
      g.moveTo(x - r, y + 40)
      g.bezierCurveTo(x - r * 0.9, y - r * 0.35, x + r * 0.9, y - r * 0.35, x + r, y + 40)
      const low = y + cover * r * 2.2
      g.lineTo(x + r * 1.06, low)
      for (let i = 10; i >= 0; i--) g.quadraticCurveTo(x + ((i + 0.5) / 5 - 1) * r, low + 60 * hash(i + beat * 0.3), x + (i / 5 - 1) * r * 1.06, low - 18)
      g.closePath()
      g.fillStyle = '#8ea8b0'
      g.fill()
      g.globalAlpha = alpha
      ink(g, 5, PALE)
      g.clip()
      for (let i = 0; i < 9; i++) {
        const k = (f / 9 + hash(i)) % 1
        const p = (i / 8) * 2 - 1
        g.fillStyle = 'rgba(211,226,228,0.85)'
        g.fill(tongue([x + p * r * 0.75, mix(y, low - 60, k)], [x + p * r * 0.84, mix(y, low, k) + 30], [x + p * r * 0.88, mix(y, low, k) + 100], 11))
      }
      g.restore()
    }
  }
  return { bead, drip, rain, puddle, crown, spray, gush, burst, runoff, BLUE, DEEP, PALE }
})()
