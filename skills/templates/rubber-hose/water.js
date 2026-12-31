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
    const up = Math.sin(Math.PI * clamp(age / 13)) ** 0.7 * 150 * size
    const wide = (70 + 60 * smooth(age / 9)) * size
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
      g.fillStyle = back ? 'rgba(125,148,156,0.72)' : 'rgba(150,172,180,0.7)'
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
  /**
   * A sheet of water that falls over something round and tears at its hem. x, y: the crown. rx: half its width at the hem,
   * hem: the y of the hem. flare: 0 hangs, 1 flies out like a skirt.
   */
  const sheet = (g, f, { x, y, top, rx, hem, flare = 0.5, alpha = 0.72, teeth = 13, foam = 1 }) => {
    const n = teeth
    const edge = (i) => {
      const p = (i / n) * 2 - 1
      const j = hash(i * 1.3 + Math.floor(f / 2) * 0.7)
      return [x + p * rx, hem - flare * 130 * Math.abs(p) ** 2.4 + (i % 2 ? 1 : -1) * (26 + 34 * j)]
    }
    const outline = () => {
      g.beginPath()
      g.moveTo(x - top, y)
      g.bezierCurveTo(x - top - 20, y + (hem - y) * 0.55, x - rx * 0.9, hem - 130 * flare - 70, ...edge(0))
      for (let i = 1; i <= n; i++) {
        const [a, b] = [edge(i - 1), edge(i)]
        g.quadraticCurveTo(a[0] + (b[0] - a[0]) * 0.2, (a[1] + b[1]) / 2, ...b)
      }
      g.bezierCurveTo(x + rx * 0.9, hem - 130 * flare - 70, x + top + 20, y + (hem - y) * 0.55, x + top, y)
      g.quadraticCurveTo(x, y - top * 0.55, x - top, y)
    }
    g.save()
    outline()
    g.globalAlpha = alpha
    g.fillStyle = '#8ba4ad'
    g.fill()
    g.globalAlpha = 1
    ink(g, 5, PALE)
    g.clip()
    for (let i = 0; i < n; i++) { // the foam that hangs from it, in tongues
      const [ex, ey] = edge(i)
      const p = (i / n) * 2 - 1
      const l = 60 + 90 * hash(i + 11) * foam
      path(g, `M${ex - 30} ${ey + 60}Q${ex - 22} ${ey - l * 0.4} ${ex - p * 40} ${ey - l}Q${ex + 20} ${ey - l * 0.3} ${ex + 34} ${ey + 60}Z`, `rgba(211,226,228,${0.85 * foam})`)
    }
    for (let i = 0; i < 7; i++) {
      const p = (i / 6) * 2 - 1
      const k = (f / 8 + hash(i)) % 1
      const X = x + p * mix(top * 0.8, rx * 0.75, k)
      const Y = mix(y, hem - 80, k)
      path(g, `M${X - 7} ${Y}Q${X + p * 22 - 12} ${Y + 50} ${X + p * 30} ${Y + 86}Q${X + p * 20 + 10} ${Y + 40} ${X + 8} ${Y}Z`, 'rgba(211,226,228,0.75)')
    }
    g.restore()
  }
  return { bead, drip, rain, puddle, crown, spray, gush, sheet, BLUE, DEEP, PALE }
})()
