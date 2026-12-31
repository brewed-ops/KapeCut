// The motion helper of this Style: the page, the camera, people as Parts, the smear of a fast camera, the captions.
// Loaded after people.js. Everything comes from t alone.
//
// Places are in the picture's own units: 1280x720 when it lies, 720x1280 when it stands.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Deadpan', `url("${new URL('fonts/archivo-black.woff2', here).href}")`)
  document.fonts.add(face)
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  /** 0 before a, 1 after b, soft at both ends. */
  const ease = (t, a, b) => ((t = clamp((t - a) / (b - a))), t * t * (3 - 2 * t))
  /** A row of moments [[t, value], ...]: the value at t, soft between them. Values are numbers or lists of numbers. */
  const keys = (t, list) => {
    if (t <= list[0][0]) return list[0][1]
    for (let i = 1; i < list.length; i++) {
      const [a, b] = [list[i - 1], list[i]]
      if (t > b[0]) continue
      const k = ease(t, a[0], b[0])
      return Array.isArray(a[1]) ? a[1].map((v, n) => mix(v, b[1][n], k)) : mix(a[1], b[1], k)
    }
    return list.at(-1)[1]
  }
  /** The value that stands at t, with no way between: for eyes, mouths, brows. */
  const held = (t, list) => list.findLast(([from]) => t >= from)?.[1] ?? list[0][1]

  let g, u, W, H, tall, a, scale
  /** The painter `a` of people.js on the Scene's canvas. fine: 2 when a person is seen very close. */
  const page = ({ fine = 1 } = {}) => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    tall = H > W
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    g = c.getContext('2d')
    g.imageSmoothingQuality = 'high'
    u = W / (tall ? 720 : 1280)
    a = studio(g)
    motion.a = a
    const [vw, vh] = tall ? [720, 1280] : [1280, 720]
    /**
     * The renderAt of a Scene. shots: Parts on the lane `camera`; the last one that is on counts: see [x, y] in the middle of the picture, zoom.
     * smear: [from, to] seconds in which the camera flies: drawn three times over a 45th of a second.
     */
    const film = (draw, { smear = [] } = {}) => (t, parts) => {
      const once = (s, alpha) => {
        const all = Object.values(parts).filter((p) => p.lane === 'camera')
        const p = all.filter((q) => q.on).at(-1) ?? { see: [vw / 2, vh / 2] }
        const { see, zoom = 1 } = { ...p, ...(tall && p.narrow) }
        const val = (v) => (typeof v === 'function' ? v(s) : v)
        const [[x, y], z] = [val(see), val(zoom)]
        g.setTransform(scale * u, 0, 0, scale * u, 0, 0)
        g.globalAlpha = alpha
        a.begin(s, vw, vh, fine)
        g.save()
        g.translate(vw / 2, vh / 2)
        g.scale(z, z)
        g.translate(-x, -y)
        draw(s, parts, { x, y, z, left: x - vw / 2 / z, right: x + vw / 2 / z })
        g.restore()
      }
      if (smear.some(([p, q]) => t >= p && t < q)) {
        // each picture is made whole beside the page and then laid over the last ones
        const main = g.canvas
        const pile = (motion.pile ??= document.createElement('canvas'))
        if (pile.width !== main.width || pile.height !== main.height) [pile.width, pile.height] = [main.width, main.height]
        const q = pile.getContext('2d')
        for (let i = 0; i < 3; i++) {
          once(t + (i - 1) / 90, 1)
          q.globalAlpha = 1 / (i + 1)
          q.drawImage(main, 0, 0)
        }
        g.setTransform(1, 0, 0, 1, 0, 0)
        g.globalAlpha = 1
        g.drawImage(pile, 0, 0)
      } else once(t, 1)
      g.setTransform(scale * u, 0, 0, scale * u, 0, 0)
      a.finish()
      for (const p of Object.values(parts)) if (p.lane === 'type' && p.on) caption(p)
    }
    return { a, g, tall, film }
  }

  /** 9:16 looks at the world of 16:9 from x 280 to 1000 and y -256 to 1024. */
  const X0 = () => (tall ? 280 : 0)
  const Y0 = () => (tall ? -256 : 0)
  /** The box of a person who stands with both feet at x, y (`size` 1 is 330 high). stands: the same for 9:16. */
  const stand = (x, y, size, stands) => {
    if (tall && stands) [x, y, size] = stands
    return { x: (x - X0() - 95 * size) * u, y: (y - Y0() - 330 * size) * u, w: 190 * size * u, h: 330 * size * u }
  }
  /** Draws the person `who` in their Part's box. pose: see style.md. facing: 1 right, -1 left. */
  const person = (part, who, pose = {}, facing = 1) => {
    if (part.on === false) return
    a.actor(who, (part.x + part.w / 2) / u + X0(), (part.y + part.h) / u + Y0(), part.h / u / 330, facing, pose)
  }
  /** The same for a thing: the middle of its foot and its size, where `h` units high is 1. */
  const spot = (part, h) => ({ x: (part.x + part.w / 2) / u + X0(), y: (part.y + part.h) / u + Y0(), s: part.h / u / h })
  const box = (x, y, w, h, stands) => {
    if (tall && stands) [x, y, w, h] = stands
    return { x: (x - X0() - w / 2) * u, y: (y - Y0() - h) * u, w: w * u, h: h * u }
  }

  /** Where a caption stands: one line in the middle, low; 9:16 has it higher, free of every app's buttons. */
  const told = () => (tall ? { x: 40 * u, y: 1050 * u, w: 640 * u, h: 64 * u, size: 42 * u } : { x: 160 * u, y: 622 * u, w: 960 * u, h: 48 * u, size: 34 * u })
  const caption = (p) => {
    g.save()
    Object.assign(g, { textAlign: 'center', textBaseline: 'middle', lineJoin: 'round', globalAlpha: 1 })
    let size = p.size / u
    g.font = `${size}px Deadpan`
    const lines = p.text.split('\n')
    const wide = Math.max(...lines.map((l) => g.measureText(l).width))
    if (wide > p.w / u) g.font = `${(size *= p.w / u / wide)}px Deadpan` // longer words: smaller, never cut off
    lines.forEach((l, i) => {
      const [x, y] = [(p.x + p.w / 2) / u, (p.y + p.h / 2) / u + (i - (lines.length - 1) / 2) * size * 1.2]
      g.strokeStyle = '#231d21'
      g.lineWidth = size * 0.2
      g.strokeText(l, x, y)
      g.fillStyle = p.color
      g.fillText(l, x, y)
    })
    g.restore()
  }
  /** A blink every few seconds, never two people at once. n: another number for each person. */
  const blink = (t, n = 1) => (((t + n * 1.37) % (2.9 + (n % 3) * 0.7)) < 0.12 ? 1 : 0)
  /** Every picture of the Scene is painted once before it plays, so that no cut has to wait for one. */
  const warm = () => { for (let t = 0; t < window.TOTAL; t += 0.4) window.renderAt?.(t) }
  return { clamp, mix, ease, keys, held, page, stand, person, spot, box, told, blink, tall: () => tall, ready: face.load().then(warm) }
})()
