// The motion helper of this Style: the page, a camera that also leans, Parts, captions.
// Loaded after actors.js. Everything comes from t alone.
//
// The world is 1280x720 as 16:9 sees it. 9:16 sees x 280 to 1000 and y -280 to 1000 of it: more above the stage, more house in front.
const motion = (() => {
  const { a, e, mix } = cast
  const face = new FontFace('Last Trick', `url("${new URL('fonts/archivo-black.woff2', document.currentScript.src).href}")`, { weight: '100 900' })
  document.fonts.add(face)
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
    u = W / (tall ? 720 : 1280)
    const [vw, vh] = tall ? [720, 1280] : [1280, 720]
    /** The renderAt of a Scene. The camera is the last Part on the lane `camera` that is on: see, zoom, roll, go { see, zoom, roll, from, to }, narrow for 9:16. */
    const film = (draw) => (t, parts) => {
      const p = Object.values(parts).filter((q) => q.lane === 'camera' && q.on).at(-1) ?? { see: [640, 360], from: 0, to: 9 }
      const { see, zoom = 1, roll = 0, go = {} } = { ...p, ...(tall ? p.narrow : null) }
      const k = e(t, go.from ?? p.from, go.to ?? Math.min(p.to, window.TOTAL))
      const [x, y, z, r] = mix([...see, zoom, roll], [...(go.see ?? see), go.zoom ?? zoom, go.roll ?? roll], k)
      g.setTransform(scale * u, 0, 0, scale * u, 0, 0)
      g.globalAlpha = 1
      g.save()
      g.translate(vw / 2, vh / 2)
      g.rotate(r)
      g.scale(z, z)
      g.translate(-x, -y)
      draw(t, parts)
      g.restore()
      for (const q of Object.values(parts)) if (q.lane === 'type' && q.on) caption(q)
    }
    return { a, g, tall, film }
  }
  /** Kept as a picture after the first time, for places full of lines. */
  const kept = new Map()
  const once = (name, x, y, w, h, draw, sharp = 1.5) => {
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
  const [X0, Y0] = [() => (tall ? 280 : 0), () => (tall ? -280 : 0)]
  const box = (x, y, w, h) => ({ x: (x - w / 2 - X0()) * u, y: (y - h / 2 - Y0()) * u, w: w * u, h: h * u })
  /** The box of somebody: x, y the floor under them, k their size. tallAt: the three for 9:16. */
  const stand = (x, y, k, tallAt) => { if (tall && tallAt) [x, y, k] = tallAt; return box(x, y - 350 * k, 320 * k, 700 * k) }
  const who = (part) => { const k = part.w / u / 320; return [(part.x + part.w / 2) / u + X0(), (part.y + part.h / 2) / u + Y0() + 350 * k, k] }
  /** A place of the picture as a hand sees it: for a glove that has to be somewhere. */
  const reach = ([x, y, k], [px, py]) => [(px - x) / k, (py - y + 404 * k) / k]
  /** Where a caption stands: one line in the middle, low; 9:16 has it higher, free of every app's buttons. */
  const told = () => (tall ? { x: 40 * u, y: 985 * u, w: 640 * u, h: 100 * u, size: 50 * u } : { x: 90 * u, y: 566 * u, w: 1100 * u, h: 68 * u, size: 57 * u })
  const caption = (p) => {
    g.save()
    Object.assign(g, { textAlign: 'center', textBaseline: 'middle' })
    let size = p.size / u
    const font = () => (g.font = `900 ${size}px "Last Trick"`)
    font()
    const lines = p.text.split('\n')
    const wide = Math.max(...lines.map((l) => g.measureText(l).width))
    if (wide > p.w / u) { size *= p.w / u / wide; font() } // longer words: smaller, never cut off
    lines.forEach((l, i) => {
      const [x, y] = [(p.x + p.w / 2) / u, (p.y + p.h / 2) / u + (i - (lines.length - 1) / 2) * size * 1.14]
      g.strokeStyle = '#1a1420'
      g.lineWidth = size * 0.24
      g.strokeText(l, x, y)
      g.fillStyle = p.color
      g.fillText(l, x, y)
    })
    g.restore()
  }
  /** Every picture of the Scene is painted once before it plays, so that no cut has to wait for one. */
  const warm = () => window.renderAt?.(0)
  return { page, once, box, stand, who, reach, told, tall: () => tall, ready: face.load().then(warm) }
})()
