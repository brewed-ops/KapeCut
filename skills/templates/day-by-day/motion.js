// The motion helper of this Style: the page, the camera, Parts, the day in the corner, captions, the darker edges of the paper.
// Loaded after pen.js. Everything comes from t alone.
//
// The world is 480x270 as 16:9 sees it. 9:16 sees x 105 to 375 and y -105 to 375 of it: more ceiling, more floor.
const motion = (() => {
  const { a, e, mix, write, across } = pen
  const face = new FontFace('Day by Day', `url("${new URL('fonts/archivo-black.woff2', document.currentScript.src).href}")`, { weight: '100 900' })
  document.fonts.add(face)

  let g, u, W, H, scale, tall, grain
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
    a.use(g)
    u = W / (tall ? 270 : 480)
    const [vw, vh] = tall ? [270, 480] : [480, 270]
    // the tooth of the paper, always in the same place
    grain = Object.assign(document.createElement('canvas'), { width: vw * 2, height: vh * 2 })
    const q = grain.getContext('2d')
    const img = q.createImageData(vw * 2, vh * 2)
    let r = 87
    for (let i = 0; i < img.data.length; i += 4) { r = (r * 16807) % 2147483647; img.data[i] = img.data[i + 1] = img.data[i + 2] = r % 2 ? 255 : 0; img.data[i + 3] = r % 13 }
    q.putImageData(img, 0, 0)
    const edge = g.createRadialGradient(0, 0, 0.45, 0, 0, 1.42)
    edge.addColorStop(0, '#20171200')
    edge.addColorStop(1, '#20171266')
    /** The renderAt of a Scene. The camera is the last Part on the lane `camera` that is on: see, zoom, go { see, zoom, from, to }, narrow for 9:16. */
    const film = (day, draw) => (t, parts) => {
      const p = Object.values(parts).filter((q) => q.lane === 'camera' && q.on).at(-1) ?? { see: [240, 135], from: 0, to: 9 }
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
      draw(t, parts)
      g.restore()
      g.save()
      g.translate(vw / 2, vh / 2)
      g.scale(vw / 2, vh / 2)
      g.fillStyle = edge
      g.fillRect(-1, -1, 2, 2)
      g.restore()
      g.drawImage(grain, 0, 0, vw, vh)
      for (const q of Object.values(parts)) if (q.lane === 'type' && q.on) q.id === 'day' ? plate(q) : caption(q)
    }
    return { a, g, tall, film }
  }
  const [X0, Y0] = [() => (tall ? 105 : 0), () => (tall ? -105 : 0)]
  const box = (x, y, w, h) => ({ x: (x - w / 2 - X0()) * u, y: (y - h / 2 - Y0()) * u, w: w * u, h: h * u })
  /** The box of somebody: x, y the ground under them, z their size. tallAt: the three for 9:16. A near face is cut by the picture, so its box is the head. */
  const stand = (x, y, z, tallAt) => { if (tall && tallAt) [x, y, z] = tallAt; return z > 1.6 ? box(x, y - 93 * z, 40 * z, 40 * z) : box(x, y - 58 * z, 40 * z, 116 * z) }
  const who = (part) => { const [w, h] = [part.w / u, part.h / u]; const z = w / 40; const [x, y] = [part.x / u + X0() + w / 2, part.y / u + Y0() + h / 2]; return [x, y + (h > w * 1.5 ? 58 : 93) * z, z] }
  /** The box of a thing: x, y its middle, w, h its size. */
  const thing = (x, y, w, h, tallAt) => { if (tall && tallAt) [x, y, w, h] = tallAt; return box(x, y, w, h) }
  const spot = (part) => ({ x: (part.x + part.w / 2) / u + X0(), y: (part.y + part.h / 2) / u + Y0(), w: part.w / u, h: part.h / u })

  /** The day, top left; lower in 9:16, under every app's buttons. */
  const day = (n) => ({ id: 'day', lane: 'type', text: `Day ${n}`, from: 0, color: '#fff7df', ...(tall ? { x: 20 * u, y: 40 * u, w: 62 * u, h: 28 * u, size: 11 * u } : { x: 12 * u, y: 10 * u, w: 52 * u, h: 24 * u, size: 9.4 * u }) })
  const plate = (q) => {
    const [x, y, w, h] = [q.x / u, q.y / u, q.w / u, q.h / u]
    a.b(x, y, w, h, '304b40', 1.2, 'a28256')
    const k = Math.min(q.size / u / 6, (w - 10) / across(q.text, 1))
    write(x + w / 2, y + h / 2, q.text, k, q.color.slice(1), false)
  }
  /** Where a caption stands: one line in the middle, low; 9:16 has it higher, free of every app's buttons. */
  const told = () => (tall ? { x: 15 * u, y: 376 * u, w: 240 * u, h: 32 * u, size: 13.6 * u } : { x: 60 * u, y: 228 * u, w: 360 * u, h: 22 * u, size: 12.4 * u })
  const caption = (q) => {
    const lines = q.text.split('\n')
    const k = Math.min(q.size / u / 6, ...lines.map((l) => q.w / u / across(l, 1))) // longer words: smaller, never cut off
    lines.forEach((l, i) => write((q.x + q.w / 2) / u, (q.y + q.h / 2) / u + (i - (lines.length - 1) / 2) * k * 10, l, k, q.color.slice(1)))
  }
  return { page, box, stand, who, thing, spot, day, told, tall: () => tall, ready: face.load() }
})()
