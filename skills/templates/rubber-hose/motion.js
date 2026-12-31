// The motion helper of this Style: numbers, keyed poses, the ink line and the page. figure.js, cloud.js and water.js build on it.
// All places are in pixels of a 1920x1080 picture. Everything comes from t alone.
const motion = (() => {
  const here = document.currentScript.src
  const INK = '#0d0d0c'
  const WHITE = '#ecebe0'
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k))
  const out = (k, n = 3) => 1 - (1 - clamp(k)) ** n
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))

  /**
   * Keyed numbers: rows [frame, n, n, ...] at 24 a second, in order. Gives the numbers at f. The curve passes through every
   * row, is flat where a value turns round, and never goes past a row, so a held pose stays still.
   */
  const keyed = (rows, f) => {
    const n = rows.length
    if (f <= rows[0][0] || n === 1) return rows[0].slice(1)
    if (f >= rows[n - 1][0]) return rows[n - 1].slice(1)
    let i = 0
    while (rows[i + 1][0] <= f) i++
    const [a, b] = [rows[i], rows[i + 1]]
    const h = b[0] - a[0]
    const k = (f - a[0]) / h
    const slope = (j, c) => {
      if (j === 0 || j === n - 1) return 0
      const l = (rows[j][c] - rows[j - 1][c]) / (rows[j][0] - rows[j - 1][0])
      const r = (rows[j + 1][c] - rows[j][c]) / (rows[j + 1][0] - rows[j][0])
      return l * r <= 0 ? 0 : (2 * l * r) / (l + r)
    }
    return a.slice(1).map((v, c) => {
      const [p, q, d] = [slope(i, c + 1) * h, slope(i + 1, c + 1) * h, b[c + 1] - v]
      return v + p * k + (3 * d - 2 * p - q) * k * k + (p + q - 2 * d) * k * k * k
    })
  }
  /** The last row that has begun at f: for faces and hands, which change in one Frame. */
  const step = (rows, f) => (rows.filter((r) => r[0] <= f).at(-1) ?? rows[0])[1]

  // ---- the ink line ----
  const ink = (g, w, c = INK) => {
    g.strokeStyle = c
    g.lineWidth = w
    g.lineCap = g.lineJoin = 'round'
    g.stroke()
  }
  const path = (g, d, fill, w = 0, c = INK) => {
    const p = new Path2D(d)
    if (fill) (g.fillStyle = fill), g.fill(p)
    if (w) {
      g.strokeStyle = c
      g.lineWidth = w
      g.lineCap = g.lineJoin = 'round'
      g.stroke(p)
    }
  }
  const oval = (g, x, y, rx, ry, turn, fill, w = 0, c = INK) => {
    g.beginPath()
    g.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), turn, 0, 7)
    if (fill) (g.fillStyle = fill), g.fill()
    if (w) ink(g, w, c)
  }
  /** A hose: one bend from a to c, through b. */
  const hose = (g, a, b, c, w, col = INK) => {
    g.beginPath()
    g.moveTo(...a)
    g.quadraticCurveTo(2 * b[0] - (a[0] + c[0]) / 2, 2 * b[1] - (a[1] + c[1]) / 2, ...c)
    ink(g, w, col)
  }
  const put = (g, x, y, turn, s, draw) => {
    g.save()
    g.translate(x, y)
    g.rotate(turn)
    Array.isArray(s) ? g.scale(...s) : g.scale(s, s)
    draw()
    g.restore()
  }

  // ---- the page ----
  const art = {}
  const load = (name) => {
    art[name] = new Image()
    art[name].src = new URL(`art/${name}.webp`, here).href
    return art[name].decode()
  }
  const page = () => {
    const c = document.getElementById('c')
    const [W, H] = [c.width, c.height]
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    const s = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * s) / 2)
    c.height = 2 * Math.round((H * s) / 2)
    const g = c.getContext('2d')
    /** draw(g, f, parts): f is the drawing's own frame, 24 a second. */
    const film = (draw) => (t, parts) => {
      g.setTransform(s * (W / 1920), 0, 0, s * (H / 1080), 0, 0)
      g.globalAlpha = 1
      draw(g, t * 24, parts)
    }
    return { g, W, H, film }
  }
  /** How far the user moved a Part from the box it was given. */
  const moved = (p, box) => [p.x + p.w / 2 - box.x - box.w / 2, p.y + p.h - box.y - box.h]
  /** The film's own life over the picture: grain that changes 12 times a second. */
  let grain
  const old = (g, f) => {
    if (!grain) {
      grain = document.createElement('canvas')
      grain.width = grain.height = 256
      const q = grain.getContext('2d')
      const d = q.createImageData(256, 256)
      for (let i = 0; i < d.data.length; i += 4) {
        const v = hash(i * 0.37) > 0.5 ? 255 : 0
        d.data[i] = d.data[i + 1] = d.data[i + 2] = v
        d.data[i + 3] = hash(i * 0.91 + 3) * 13
      }
      q.putImageData(d, 0, 0)
    }
    const n = Math.floor(f / 2)
    g.save()
    g.translate(-Math.floor(hash(n) * 256), -Math.floor(hash(n + 9) * 256))
    g.fillStyle = g.createPattern(grain, 'repeat')
    g.fillRect(0, 0, 2300, 1400)
    g.restore()
  }
  return { INK, WHITE, clamp, mix, smooth, out, hash, keyed, step, ink, path, oval, hose, put, art, page, moved, old, ready: Promise.all(['street', 'street-near', 'pipe'].map(load)) }
})()
