// The motion helper of this Style: numbers, poses, simple shapes, the page with its camera, pictures and words.
// Everything comes from t alone. The world is 1920x1080 as 16:9 sees it; 9:16 looks at a tall window of the same world.
const motion = (() => {
  const here = document.currentScript.src
  const { min, max, sin, PI, floor, ceil, round } = Math
  const clamp = (v, a = 0, b = 1) => min(b, max(a, v))
  /** Between two numbers, lists or poses. A name (a string) changes half way. */
  const mix = (a, b, k) =>
    typeof a === 'number' ? a + (b - a) * k : Array.isArray(a) ? a.map((v, i) => mix(v, b[i] ?? v, k)) : a && typeof a === 'object' ? Object.fromEntries(Object.keys(a).map((q) => [q, mix(a[q], b[q] ?? a[q], k)])) : k < 0.5 ? a : b
  /** 0 before x, 1 after y. e: soft at both ends; into: fast at the end; out: fast at the start; pop: a little too far and back. */
  const line = (t, x, y) => clamp((t - x) / (y - x))
  const e = (t, x, y) => ((t = line(t, x, y)), t * t * (3 - 2 * t))
  const into = (t, x, y) => line(t, x, y) ** 3
  const out = (t, x, y) => 1 - (1 - line(t, x, y)) ** 3
  const pop = (t, x, y) => ((t = line(t, x, y) - 1), 1 + 2.7 * t ** 3 + 1.7 * t * t)
  /** A row of moments [[t, value], ...], soft at each of them. */
  const keys = (t, ...rows) => {
    if (t <= rows[0][0]) return rows[0][1]
    for (let i = 1; i < rows.length; i++) if (t <= rows[i][0]) return mix(rows[i - 1][1], rows[i][1], e(t, rows[i - 1][0], rows[i][0]))
    return rows.at(-1)[1]
  }
  /** A row of moments that change at once: faces, hands. */
  const held = (t, ...rows) => rows.findLast((r) => t >= r[0])?.[1] ?? rows[0][1]
  /** A number from 0 to 1 that is always the same for the same n. */
  const hash = (n) => ((n = sin(n * 127.1 + 311.7) * 43758.5453), n - floor(n))

  let g
  const poly = (p, close = true) => {
    const s = new Path2D()
    s.moveTo(...p[0])
    for (const v of p.slice(1)) v.length === 2 ? s.lineTo(...v) : v.length === 4 ? s.quadraticCurveTo(...v) : s.bezierCurveTo(...v)
    if (close) s.closePath()
    return s
  }
  const oval = (x, y, u, v, r = 0) => { const s = new Path2D(); s.ellipse(x, y, max(0, u), max(0, v), r, 0, 2 * PI); return s }
  const a = {
    get g() { return g },
    use(context) { g = context },
    draw(s, c, w = 0, k = '#000') { if (c) { g.fillStyle = c; g.fill(s) } if (w) { g.strokeStyle = k; g.lineWidth = w; g.stroke(s) } return s },
    /** f: a closed shape, l: an open line; two numbers go straight there, four or six in a curve. o: an oval, b: a box with round corners. */
    f: (p, c, w = 0, k) => a.draw(poly(p), c, w, k),
    l: (p, w, k) => a.draw(poly(p, false), null, w, k),
    o: (x, y, u, v, c, w = 0, k, r = 0) => a.draw(oval(x, y, u, v, r), c, w, k),
    b(x, y, u, v, c, w = 0, k, r = 0) { const s = new Path2D(); s.roundRect(x, y, u, v, r); return a.draw(s, c, w, k) },
    /** Draw with 0, 0 at x, y, larger by k (or [wide, high]) and turned. */
    at(x, y, k, r, draw) { g.save(); g.translate(x, y); if (r) g.rotate(r); Array.isArray(k) ? g.scale(...k) : g.scale(k, k); draw(); g.restore() },
    clip(s, draw) { g.save(); g.clip(s); draw(); g.restore() },
    see(alpha, draw) { if (alpha <= 0) return; g.save(); g.globalAlpha *= min(1, alpha); draw(); g.restore() },
    grad(x, y, u, v, ...stops) { const q = g.createLinearGradient(x, y, u, v); stops.forEach((c, i) => q.addColorStop(i / (stops.length - 1), c)); return q },
    ball(x, y, r, ...stops) { const q = g.createRadialGradient(x, y, 0, x, y, r); stops.forEach((c, i) => q.addColorStop(i / (stops.length - 1), c)); return q },
  }

  // ---- the page ----
  let W, H, s, tall, win
  /** narrow: the upper left corner of what 9:16 sees of the world, 1080 wide and 1920 high (or [x, y, width]). */
  const page = (narrow = [420, -420]) => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    tall = H > W
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    s = asked > 0 ? asked : 1
    c.width = 2 * round((W * s) / 2)
    c.height = 2 * round((H * s) / 2)
    g = c.getContext('2d')
    g.lineCap = g.lineJoin = 'round'
    g.imageSmoothingQuality = 'high'
    win = tall ? [narrow[0], narrow[1], narrow[2] ?? 1080] : [0, 0, 1920]
    /**
     * The renderAt of a Scene: draw(t, parts). The camera is the last Part on the lane `camera` that is on:
     * see [x, y] the middle, zoom, roll; go { see, zoom, roll, from, to } where it moves; narrow { ... } the same for 9:16.
     */
    const film = (draw) => (t, parts) => {
      const cam = Object.values(parts).filter((q) => q.lane === 'camera' && q.on).at(-1)
      const mid = [win[0] + win[2] / 2, win[1] + (win[2] * H) / W / 2]
      const p = { see: mid, zoom: 1, roll: 0, from: 0, to: 9, ...cam, ...(tall ? cam?.narrow : null) }
      const go = p.go ?? {}
      const k = e(t, go.from ?? p.from, go.to ?? min(p.to ?? 99, window.TOTAL))
      const [x, y, z, r] = mix([...p.see, p.zoom, p.roll], [...(go.see ?? p.see), go.zoom ?? p.zoom, go.roll ?? p.roll], k)
      const f = (s * W) / win[2]
      g.setTransform(f, 0, 0, f, 0, 0)
      g.globalAlpha = 1
      g.save()
      g.translate(win[2] / 2, (win[2] * H) / W / 2)
      g.rotate(r)
      g.scale(z, z)
      g.translate(-x, -y)
      draw(t, parts)
      g.restore()
    }
    return { a, g, tall, film }
  }
  const u = () => W / win[2]
  /** A box for a Part, from its middle in the world. tallAt: other numbers for 9:16. at() reads a Part back: middle x, y, and how much larger it was made. */
  const box = (x, y, w, h, tallAt) => { if (tall && tallAt) [x, y, w = w, h = h] = tallAt; return { x: (x - w / 2 - win[0]) * u(), y: (y - h / 2 - win[1]) * u(), w: w * u(), h: h * u() } }
  const at = (p, w) => [(p.x + p.w / 2) / u() + win[0], (p.y + p.h / 2) / u() + win[1], p.w / u() / (w ?? p.w / u())]

  // ---- pictures and words ----
  const art = {}
  const load = (...names) => Promise.all(names.map((n) => { const i = new Image(); i.src = new URL(`art/${n}.webp`, here).href; return i.decode().then(() => createImageBitmap(i)).then((m) => { art[n] = m }) }))
  /** A painted place, x, y its upper left corner. */
  const picture = (n, x = 0, y = 0, w = 1920, h = (w * art[n].height) / art[n].width) => { g.imageSmoothingQuality = 'medium'; g.drawImage(art[n], x, y, w, h) }
  /** Kept as a picture after the first time, for things made of many lines. */
  const kept = new Map()
  const once = (n, x, y, w, h, draw, sharp = 1) => {
    if (!kept.has(n)) {
      const k = s * u() * sharp
      const c = Object.assign(document.createElement('canvas'), { width: ceil(w * k), height: ceil(h * k) })
      const q = c.getContext('2d')
      const now = g
      q.setTransform(k, 0, 0, k, -x * k, -y * k)
      q.lineCap = q.lineJoin = 'round'
      a.use(q)
      draw()
      a.use(now)
      kept.set(n, c)
    }
    g.drawImage(kept.get(n), x, y, w, h)
  }
  const letters = (name, file, weight = '400') => { const f = new FontFace(name, `url("${new URL(`fonts/${file}`, here).href}")`, { weight }); document.fonts.add(f); return f.load() }
  /** The words of a Part in the middle of its box, smaller when they would not fit. */
  const words = (p, font, { color = p.color, edge, wide = 0 } = {}) => {
    const [x, y] = at(p)
    let size = p.size / u()
    g.save()
    Object.assign(g, { textAlign: 'center', textBaseline: 'middle' })
    const lines = p.text.split('\n')
    g.font = font.replace('$', size)
    const w = max(...lines.map((l) => g.measureText(l).width))
    if (w > p.w / u()) g.font = font.replace('$', (size *= p.w / u() / w))
    lines.forEach((l, i) => {
      const v = y + (i - (lines.length - 1) / 2) * size * 1.12
      if (edge) { g.strokeStyle = edge; g.lineWidth = wide; g.strokeText(l, x, v) }
      g.fillStyle = color
      g.fillText(l, x, v)
    })
    g.restore()
  }
  /** Ready when all has loaded and every picture was painted once, so that no Frame has to wait. */
  const ready = (...jobs) => Promise.all(jobs).then(() => { for (let t = 0; t < window.TOTAL; t += 0.45) window.renderAt?.(t) })
  return { clamp, mix, line, e, into, out, pop, keys, held, hash, poly, oval, a, page, box, at, art, load, picture, once, letters, words, ready, tall: () => tall }
})()
