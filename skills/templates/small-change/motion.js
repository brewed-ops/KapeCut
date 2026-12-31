// The motion helper of this Style: the page, the camera, Parts, captions, and what lands on the picture (price tags, bubbles, a clock).
// Loaded after people.js. Everything comes from t alone.
//
// The world is 960x540 as 16:9 sees it. 9:16 sees x 210 to 750 and y -210 to 750 of it, so there is more sky above and more ground below.
const motion = (() => {
  const { a, clamp, e, mix, keys, pop, ink } = book
  const here = document.currentScript.src
  const faces = [['Small Change', 'comic-neue'], ['Small Change Loud', 'poppins-bold']].map(([name, file]) => new FontFace(name, `url("${new URL(`fonts/${file}.woff2`, here).href}")`, { weight: '700' }))
  for (const f of faces) document.fonts.add(f)

  let g, u, W, H, scale, tall
  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    tall = H > W
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    g = c.getContext('2d')
    g.lineCap = g.lineJoin = 'round'
    g.imageSmoothingQuality = 'high'
    a.use(g)
    u = W / (tall ? 540 : 960)
    const [vw, vh] = tall ? [540, 960] : [960, 540]
    /** The renderAt of a Scene. The camera is the last Part on the lane `camera` that is on: see, zoom, go { see, zoom, from, to }, narrow for 9:16. */
    const film = (draw) => (t, parts) => {
      const p = Object.values(parts).filter((q) => q.lane === 'camera' && q.on).at(-1) ?? { see: [480, 270] }
      const { see, zoom = 1, go } = { ...p, ...(tall ? p.narrow : null) }
      const k = go ? e(t, go.from ?? p.from, go.to ?? Math.min(p.to, window.TOTAL)) : 0
      const [x, y] = go?.see ? mix(see, go.see, k) : see
      const z = go?.zoom ? mix(zoom, go.zoom, k) : zoom
      g.setTransform(scale * u, 0, 0, scale * u, 0, 0)
      g.globalAlpha = 1
      g.save()
      g.translate(vw / 2, vh / 2)
      g.scale(z, z)
      g.translate(-x, -y)
      draw(t, parts, { x, y, z })
      g.restore()
      for (const q of Object.values(parts)) if (q.lane === 'type' && q.on) caption(q)
    }
    return { a, g, tall, film }
  }
  /** Kept as a picture after the first time, for places full of lines. */
  const kept = new Map()
  const once = (name, x, y, w, h, draw, sharp = 1) => {
    if (!kept.has(name)) {
      const k = scale * u * sharp
      const c = Object.assign(document.createElement('canvas'), { width: Math.ceil(w * k), height: Math.ceil(h * k) })
      const q = c.getContext('2d')
      q.setTransform(k, 0, 0, k, -x * k, -y * k)
      q.lineCap = q.lineJoin = 'round'
      a.use(q)
      draw()
      a.use(g)
      kept.set(name, c)
    }
    g.drawImage(kept.get(name), x, y, w, h)
  }

  // ---- boxes: where a Part stands in the world ----
  const X0 = () => (tall ? 210 : 0)
  const Y0 = () => (tall ? -210 : 0)
  const box = (x, y, w, h) => ({ x: (x - w / 2 - X0()) * u, y: (y - h / 2 - Y0()) * u, w: w * u, h: h * u })
  /** The box of somebody: x, y the middle of their head, k their size. tallAt: the three for 9:16. */
  const sit = (x, y, k, tallAt) => { if (tall && tallAt) [x, y, k] = tallAt; return box(x, y + 66 * k, 160 * k, 290 * k) }
  const who = (part) => ({ k: part.h / u / 290, x: (part.x + part.w / 2) / u + X0(), y: (part.y + part.h / 2) / u + Y0() - (66 * part.h) / u / 290 })
  /** The box of a thing: x, y its middle, w, h its size. */
  const thing = (x, y, w, h, tallAt) => { if (tall && tallAt) [x, y, w, h] = tallAt; return box(x, y, w, h) }
  const spot = (part) => ({ x: (part.x + part.w / 2) / u + X0(), y: (part.y + part.h / 2) / u + Y0(), w: part.w / u, h: part.h / u })

  // ---- what lands on the picture ----
  /** A price on card. s: the words, k: size, r: degrees. */
  const tag = (x, y, s, k = 1, r = -4, color = ink) =>
    a.at(x, y, k, r, () => {
      a.b(-70, -32, 149, 76, '18101338', 0, 4)
      a.f('f4e4c5', [[-76, -39], [72, -39], [76, 38], [-76, 39]], 1.8)
      a.txt(-1, 20, s, 54, color, { n: 2, most: 134 })
    })
  /** Written words that lie on nothing: LOST, DELIVERY, 10 min. */
  const word = (x, y, s, h, color = 'fff4dc', n = 2, k = 1) => a.at(x, y, k, 0, () => a.txt(0, h * 0.35, s, h, color, { n }))
  /** A paper with written words. */
  const note = (x, y, s, w, h, k = 1) => a.at(x, y, k, 0, () => { a.b(-w / 2 + 3, -h / 2 + 4, w, h, '1810133a', 0, 2); a.b(-w / 2, -h / 2, w, h, 'f7ebd3', 1.6, 2); a.txt(0, h * 0.24, s, h * 0.72, ink, { most: w - 16 }) })
  /** What somebody says: it is written letter by letter. x, y: its left top; to: the point of its tail. */
  const says = (s, i, x, y, w, h, to) => {
    if (i < 1) return
    const r = Math.min(h * 0.34, 14)
    const q = x + w * (to[0] > x + w * 0.5 ? 0.72 : 0.15)
    a.f('fffefd', [[x + r, y], [x + w - r, y], [x + w, y, x + w, y + r], [x + w, y + h - r], [x + w, y + h, x + w - r, y + h], [q + Math.min(w * 0.145, 34), y + h], to, [q, y + h], [x + r, y + h], [x, y + h, x, y + h - r], [x, y + r], [x, y, x + r, y]], 1.66, '171316')
    g.save()
    const size = h * 0.6
    g.font = `700 ${size}px "Small Change"`
    const wide = Math.min(w - 30, g.measureText(s).width)
    g.restore()
    a.txt(x + (w - wide) / 2, y + h * 0.7, s.slice(0, Math.floor(i)), size, '171518', { al: 0 })
  }
  /** How many letters are written at t. */
  const typed = (t, s, from, per = 0.045) => clamp((t - from) / per, 0, s.length)
  const clock = (x, y, r, minutes) => {
    a.o(x + 3, y + 4, r, r, '18101338', 0)
    a.o(x, y, r, r, 'faf1de', 2)
    for (let i = 0; i < 12; i++) { const [c, s] = [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)]; a.l([[x + c * r * 0.84, y + s * r * 0.84], [x + c * r * 0.92, y + s * r * 0.92]], 1.8) }
    const hand = (q, l, w, c) => a.l([[x, y], [x + l * Math.sin(q), y - l * Math.cos(q)]], w, c)
    hand(((8 + minutes / 60) * Math.PI) / 6, r * 0.5, 4, ink)
    hand((minutes * Math.PI) / 30, r * 0.74, 3, 'a4442f')
    a.o(x, y, 3.4, 3.4, ink, 0)
  }
  /** Three strokes beside somebody who has just seen something. */
  const spark = (x, y, k, turn = 30, c = 'fff4dc') => { if (k > 0) a.at(x, y, k, turn, () => { for (const d of [-1, 0, 1]) a.l([[d * 11, -12], [d * 19, -32 - 7 * (d === 0)]], 3, c) }) }

  /** Where a caption stands: one line in the middle, low; 9:16 has it higher, free of every app's buttons. */
  const told = () => (tall ? { x: 30 * u, y: 786 * u, w: 480 * u, h: 44 * u, size: 30 * u } : { x: 100 * u, y: 456 * u, w: 760 * u, h: 44 * u, size: 33 * u })
  const caption = (p) => {
    g.save()
    Object.assign(g, { textAlign: 'center', textBaseline: 'middle', lineJoin: 'round' })
    let size = p.size / u
    g.font = `700 ${size}px "Small Change"`
    const lines = p.text.split('\n')
    const wide = Math.max(...lines.map((l) => g.measureText(l).width))
    if (wide > p.w / u) g.font = `700 ${(size *= p.w / u / wide)}px "Small Change"` // longer words: smaller, never cut off
    lines.forEach((l, i) => {
      const [x, y] = [(p.x + p.w / 2) / u, (p.y + p.h / 2) / u + (i - (lines.length - 1) / 2) * size * 1.15]
      g.strokeStyle = '#291e23'
      g.lineWidth = size * 0.17
      g.strokeText(l, x, y)
      g.fillStyle = p.color
      g.fillText(l, x, y)
    })
    g.restore()
  }
  return { page, once, box, sit, who, thing, spot, tag, word, note, says, typed, clock, spark, told, tall: () => tall, ready: Promise.all(faces.map((f) => f.load())) }
})()
