// The motion helper of this Style: the page, the camera, the scratchy pen, hatching, painted plates, the hide round the picture and the words.
// rig.js (how a figure moves), people.js (how it is dressed) and places.js (the cave, the hill) build on it.
//
// All drawing is in U, one grown figure's height: x from the middle of the stage, y UP from the ground. Everything comes from t alone.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Stone Age', `url("${new URL('fonts/londrina-solid.woff2', here).href}")`, { weight: '900' })
  document.fonts.add(face)
  const C = { INK: '#1c1411', PAPER: '#f7f1e6', HIDE: '#efe3c8', OCHRE: '#c9873c', RUST: '#a9482a', FIRE: '#ff7a1c', STONE: '#a7a197', FUR: '#7a4b2a' }

  // ---- numbers ----
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k))
  const glide = (k) => ((k = clamp(k)), k * k * k * (k * (k * 6 - 15) + 10))
  const out = (k, n = 3) => 1 - (1 - clamp(k)) ** n
  const into = (k, n = 2) => clamp(k) ** n
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))
  const noise = (x, seed = 0) => {
    const i = Math.floor(x)
    return mix(hash(i + seed * 17.3), hash(i + 1 + seed * 17.3), smooth(x - i)) * 2 - 1
  }
  /** A spring s seconds after it was let go: 0 to 1, past it and back. k: how stiff, d: how soon it is still. */
  const spring = (s, k = 260, d = 18) => {
    if (s <= 0) return 0
    const w = Math.sqrt(k)
    const z = Math.min(0.999, d / (2 * w))
    const wd = w * Math.sqrt(1 - z * z)
    return 1 - Math.exp(-z * w * s) * (Math.cos(wd * s) + ((z * w) / wd) * Math.sin(wd * s))
  }
  const ring = (s, speed = 16, dies = 6) => (s <= 0 ? 0 : Math.exp(-dies * s) * Math.sin(speed * s))
  const rgb = (c) => (c[0] === '#' ? (c.length === 4 ? [...c.slice(1)].map((v) => parseInt(v + v, 16)) : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))) : c.match(/[\d.]+/g).slice(0, 3).map(Number))
  const blend = (a, b, k) => {
    const [p, q] = [rgb(a), rgb(b)]
    return `rgb(${p.map((v, i) => Math.round(mix(v, q[i], clamp(k)))).join(',')})`
  }
  const fade = (c, a) => `rgba(${rgb(c).join(',')},${a})`

  // ---- the page ----
  let main, W, H, S, U, GROUND, EYE, scale, tall, narrow
  let now = 0
  let at, BOX
  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    S = Math.min(W, H)
    tall = H > W * 1.2 // 9:16
    narrow = W < H * 1.2
    U = S * (tall ? 0.6 : 0.47)
    GROUND = H * (tall ? 0.72 : 0.76)
    EYE = H * (tall ? 0.45 : 0.42) // where the camera puts what it looks at
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    main = c.getContext('2d')
    /** The box of a Part, in pixels, from the stage: its foot stands on x, y. */
    BOX = U * (tall ? 0.4 : 0.8) // a Part's box is the stage drawn small, so that who stands far out is still in the picture
    at = (x, y = 0, w = 0.46, h = 1) => ({ x: W / 2 + (x - w / 2) * BOX, y: GROUND - (y + h) * BOX, w: w * BOX, h: h * BOX })
    /** The place of the told line: low in the middle, like the title under a picture. 9:16: above the heads, free of every app's buttons. */
    const line = () => (tall ? { x: W * 0.112, y: H * 0.15, w: W * 0.776, h: S * 0.27, size: S * 0.115 } : { x: W * 0.14, y: H * 0.835, w: W * 0.72, h: S * 0.11, size: S * 0.09 })
    return { g: main, W, H, S, U, at, line, half: W / 2 / U, up: GROUND / U, tall, narrow }
  }
  /** Where a Part stands on the stage, in U: the middle of its foot, its width and height. */
  const spot = (part) => ({ x: (part.x + part.w / 2 - W / 2) / BOX, y: (GROUND - part.y - part.h) / BOX, w: part.w / BOX, h: part.h / BOX })

  // ---- the camera ----
  const FAR = 3.4 // U from the lens to the plane the cast stands on
  /**
   * The shot that plays at t: the last camera Part that is on. see: [x, y] in the middle (or a function of t that gives it), or who: 'kid' and see is then how far beside
   * that head; zoom: 1 shows the stage; push: it creeps nearer. go: { see, zoom, from, to } the camera travels there between these
   * seconds of the Part. hits: [[when, how hard]]. narrow: {} and tall: {} change any of it for 9:16.
   */
  const shot = (t, shots, parts) => {
    const base = (GROUND - EYE) / U
    const on = shots.filter((p) => p.on).at(-1) ?? { from: 0, to: 99 }
    const s = narrow ? { ...on, ...on.narrow, ...(tall ? on.tall : null) } : on
    const age = t - on.from
    let [px, py] = (typeof s.see === 'function' ? s.see(t) : s.see) ?? (s.who ? [0, 0] : [0, base])
    if (s.who) {
      const f = motion.follow(t, parts, s.who, s.lag)
      px += f[0]
      py = s.stand !== undefined ? s.stand : py + f[1]
    }
    let zoom = s.zoom ?? 1
    if (s.go) {
      const k = glide((age - s.go.from) / (s.go.to - s.go.from))
      zoom = Math.exp(mix(Math.log(zoom), Math.log(s.go.zoom ?? zoom), k))
      // zooming out about a point: the place goes with the size, or the picture would swim
      const q = s.go.zoom && s.go.zoom !== s.zoom ? (1 / zoom - 1 / (s.zoom ?? 1)) / (1 / s.go.zoom - 1 / (s.zoom ?? 1)) : k
      if (s.go.see) [px, py] = [mix(px, s.go.see[0], q), mix(py, s.go.see[1], q)]
    }
    zoom *= 1 + (s.push ?? 0) * clamp(age / Math.max(0.01, on.to - on.from))
    const shake = (s.hits ?? []).reduce((sum, [when, hard]) => sum + ring(age - when, 44, 9) * hard, 0)
    return view(px, py, zoom, shake, base)
  }
  const view = (x, y, zoom, shake, base) => ({
    x, y, zoom,
    /** Draws at a depth: 0 the sky, 0.3 far, 0.6 middle, 1 where the cast stands, 1.4 in front of the lens. */
    layer(g, depth, draw) {
      const z = 1 + (zoom - 1) * Math.min(1.3, depth)
      g.save()
      g.setTransform(scale, 0, 0, scale, 0, 0)
      g.translate(W / 2, EYE + shake * U)
      g.scale(U * z, -U * z)
      g.translate(-x * depth, -mix(base, y, depth))
      draw()
      g.restore()
    },
    /** A point in space on the plane of the cast: z in U behind it (under 0: before it). Draw with it inside layer 1. */
    at(px, py, pz = 0) {
      const k = FAR / Math.max(0.12, FAR + pz)
      return [x + (px - x) * k, y + (py - y) * k]
    },
    /** What the picture shows on layer 1: [left, bottom, right, top]. */
    box: [x - W / 2 / U / zoom, y - (H - EYE) / U / zoom, x + W / 2 / U / zoom, y + EYE / U / zoom],
  })
  /** Wraps the drawing of a Scene: draw(g, t, parts, cam). blur: [[from, to]], the seconds in which the picture smears as a lens does. */
  let pile
  const film = (draw, { blur = [] } = {}) => (t, parts) => {
    const g = main
    const one = (s) => {
      now = s
      g.setTransform(scale, 0, 0, scale, 0, 0)
      g.globalAlpha = 1
      g.clearRect(0, 0, W, H)
      draw(g, s, parts, shot(s, Object.values(parts).filter((p) => p.lane === 'camera'), parts))
    }
    if (!blur.some(([a, b]) => t >= a && t < b)) return one(t)
    pile ??= Object.assign(document.createElement('canvas'), { width: g.canvas.width, height: g.canvas.height })
    const h = pile.getContext('2d')
    const N = 6
    for (let i = 0; i < N; i++) {
      one(t + ((i - (N - 1) / 2) / N) * (0.62 / 30))
      h.globalAlpha = 1 / (i + 1)
      h.drawImage(g.canvas, 0, 0)
    }
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.globalAlpha = 1
    g.drawImage(pile, 0, 0)
  }

  // ---- painted once, shown in every Frame ----
  const plates = new Map()
  /** A painting x0..x1 by y0..y1 in U, made on the first call and kept under `name`. fine: 1 is sharp at zoom 1. soft: blurred, in U. */
  const plate = (g, name, [x0, y0, x1, y1], paint, { fine = 1, soft = 0 } = {}) => {
    let c = plates.get(name)
    if (!c) {
      const k = Math.min(U * scale * fine, 4096 / Math.max(x1 - x0, y1 - y0))
      c = Object.assign(document.createElement('canvas'), { width: Math.ceil((x1 - x0) * k), height: Math.ceil((y1 - y0) * k) })
      const p = c.getContext('2d')
      p.setTransform(k, 0, 0, -k, -x0 * k, y1 * k)
      paint(p)
      if (soft) {
        const d = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height })
        const q = d.getContext('2d')
        q.filter = `blur(${soft * k}px)`
        q.drawImage(c, 0, 0)
        c = d
      }
      plates.set(name, c)
    }
    g.save()
    g.translate(x0, y1)
    g.scale(1, -1)
    g.drawImage(c, 0, 0, x1 - x0, y1 - y0)
    g.restore()
  }

  // ---- the pen: scratchy, thick and thin, and quite still ----
  const LINE = 0.021 // U, the outline of everything
  /** Points on a soft curve through the given ones. */
  const curve = (pts, closed = false, m = 8) => {
    const n = pts.length
    const p = (i) => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)])
    const res = []
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)]
      for (let j = 0; j < m; j++) {
        const k = j / m
        res.push([0, 1].map((v) => 0.5 * (2 * b[v] + (c[v] - a[v]) * k + (2 * a[v] - 5 * b[v] + 4 * c[v] - d[v]) * k * k + (3 * b[v] - a[v] - 3 * c[v] + d[v]) * k ** 3)))
      }
    }
    if (!closed) res.push(pts[n - 1])
    return res
  }
  const trace = (g, pts, closed) => {
    g.beginPath()
    pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])))
    if (closed) g.closePath()
  }
  const seedOf = (pts) => Math.round((pts[0][0] * 31.7 + pts[0][1] * 57.3 + pts.length * 3.1) * 40) % 997
  /** The same way, but by hand: cut in short bits, each a little beside where it should be. */
  const shaky = (pts, closed, seed, amp) => {
    const res = []
    const n = pts.length
    let s = 0
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b] = [pts[i], pts[(i + 1) % n]]
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6
      const m = Math.max(1, Math.round(d / 0.045))
      for (let j = 0; j < m; j++) {
        const k = (noise((s + (d * j) / m) * 6, seed) * 0.7 + noise((s + (d * j) / m) * 17, seed + 3) * 0.4) * amp
        res.push([mix(a[0], b[0], j / m) + ((b[1] - a[1]) / d) * k, mix(a[1], b[1], j / m) - ((b[0] - a[0]) / d) * k])
      }
      s += d
    }
    if (!closed) res.push(pts[n - 1])
    return res
  }
  /** A pen line through pts: two passes that do not quite meet. seed: give one when the points move, or the line flickers. */
  const stroke = (g, pts, { w = LINE, color = C.INK, curved = false, closed = false, seed = seedOf(pts), rough = 1 } = {}) => {
    const all = curved ? curve(pts, closed) : pts
    Object.assign(g, { strokeStyle: color, lineCap: 'round', lineJoin: 'round', lineWidth: w * 0.84 })
    trace(g, shaky(all, closed, seed, 0.0042 * rough), closed)
    g.stroke()
    g.lineWidth = w * 0.6
    trace(g, shaky(all, closed, seed + 40, 0.0062 * rough), closed)
    g.stroke()
  }
  /** One flat colour in one pen line. fill or line: null leaves it out. inside: draws shade and marks, clipped to the shape, under the line. */
  const shape = (g, pts, { fill = C.PAPER, line = C.INK, w = LINE, curved = false, inside, seed = seedOf(pts), rough = 1 } = {}) => {
    const all = shaky(curved ? curve(pts, true) : pts, true, seed, 0.0042 * rough)
    trace(g, all, true)
    if (fill) (g.fillStyle = fill), g.fill()
    if (inside) {
      g.save()
      g.clip()
      inside(g)
      g.restore()
    }
    if (line) stroke(g, curved ? curve(pts, true) : pts, { w, color: line, closed: true, seed, rough })
  }
  /** Strokes of the pen side by side: the only shade a figure or a thing has. Call it inside a shape. box: [x0, y0, x1, y1]. */
  const hatch = (g, [x0, y0, x1, y1], { gap = 0.03, a = 1.05, color = C.INK, w = 0.008, seed = 1, alpha = 0.75 } = {}) => {
    g.save()
    g.globalAlpha *= alpha
    const long = (y1 - y0) / Math.sin(a)
    for (let x = x0 - Math.cos(a) * long, i = 0; x < x1; x += gap, i++) {
      const [p, q] = [hash(i + seed) * 0.25, 1 - hash(i * 3 + seed) * 0.3]
      stroke(g, [[x + Math.cos(a) * long * p, y0 + (y1 - y0) * p], [x + Math.cos(a) * long * q, y0 + (y1 - y0) * q]], { w, color, seed: seed + i })
    }
    g.restore()
  }
  const round = (x, y, rx, ry = rx, n = 12) => Array.from({ length: n }, (_, i) => [x + rx * Math.cos((i / n) * 2 * Math.PI), y + ry * Math.sin((i / n) * 2 * Math.PI)])
  const oval = (g, x, y, rx, ry, how = {}) => shape(g, round(x, y, rx, ry, 14), { curved: true, ...how })
  const box = (g, x, y, w, h, how) => shape(g, [[x - w / 2, y], [x + w / 2, y], [x + w / 2, y + h], [x - w / 2, y + h]], how)
  /** Draws with its own middle, turn (counter-clockwise, in radians) and size. */
  const put = (g, x, y, r, k, draw) => {
    g.save()
    g.translate(x, y)
    if (r) g.rotate(r)
    if (Array.isArray(k)) g.scale(...k)
    else if (k !== 1) g.scale(k, k)
    draw()
    g.restore()
  }
  /** A soft pool of light or shade. */
  const glow = (g, x, y, r, color, a = 1, flat = 1, how = 'source-over') => {
    g.save()
    g.translate(x, y)
    g.scale(1, flat)
    const c = g.createRadialGradient(0, 0, 0, 0, 0, r)
    c.addColorStop(0, fade(color, a))
    c.addColorStop(0.45, fade(color, a * 0.36))
    c.addColorStop(1, fade(color, 0))
    g.globalCompositeOperation = how
    g.fillStyle = c
    g.fillRect(-r, -r, 2 * r, 2 * r)
    g.restore()
  }

  // ---- the picture lies on a hide ----
  /** The rest of the hide round the picture, torn by hand, and the tooth of it over everything. Once, at the end of a Frame. */
  let skin
  const hide = (g) => {
    if (!skin) {
      skin = Object.assign(document.createElement('canvas'), { width: g.canvas.width, height: g.canvas.height })
      const q = skin.getContext('2d')
      q.setTransform(scale, 0, 0, scale, 0, 0)
      const e = S * 0.026
      const edge = []
      const side = (x0, y0, x1, y1, seed) => { for (let i = 0; i < 40; i++) { const k = i / 40; const o = noise(k * 9, seed) * e * 0.3 + noise(k * 31, seed) * e * 0.12; edge.push([mix(x0, x1, k) + (y1 !== y0 ? o : 0), mix(y0, y1, k) + (x1 !== x0 ? o : 0)]) } }
      side(e, e, W - e, e, 1)
      side(W - e, e, W - e, H - e, 2)
      side(W - e, H - e, e, H - e, 3)
      side(e, H - e, e, e, 4)
      q.fillStyle = C.HIDE
      q.beginPath()
      q.rect(0, 0, W, H)
      edge.forEach((p, i) => (i ? q.lineTo(...p) : q.moveTo(...p)))
      q.closePath()
      q.fill('evenodd')
      q.strokeStyle = fade(C.INK, 0.85)
      q.lineWidth = S * 0.0052
      trace(q, edge, true)
      q.stroke()
      // stains and fibres, faint
      for (let i = 0; i < 900; i++) {
        const [x, y] = [hash(i * 3.1) * W, hash(i * 5.7) * H]
        q.strokeStyle = hash(i) > 0.5 ? 'rgba(60,30,10,0.05)' : 'rgba(255,240,210,0.05)'
        q.lineWidth = S * 0.0016
        q.beginPath()
        q.moveTo(x, y)
        q.lineTo(x + (hash(i * 2) - 0.5) * S * 0.04, y + (hash(i * 4) - 0.5) * S * 0.04)
        q.stroke()
      }
    }
    g.save()
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.drawImage(skin, 0, 0)
    g.restore()
  }

  // ---- the told line ----
  /**
   * The words are cut in stone: cream with a thick dark edge, set in the middle. They are knocked in one by one, 0.09 s apart, each a
   * little too large at first; the word between stars comes last, 0.3 s after the others, in fire colour. No way out but the cut.
   */
  const say = (g, t, part) => {
    if (!part.on) return
    g.save()
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.font = `900 ${part.size}px 'Stone Age'`
    Object.assign(g, { textAlign: 'left', textBaseline: 'alphabetic', lineJoin: 'round', letterSpacing: `${part.size * 0.02}px` })
    const bits = part.text.split('*').flatMap((bit, i) => bit.split(/(\n)|\s+/).filter(Boolean).map((word) => ({ word, loud: i % 2 === 1 })))
    for (let i = bits.length - 1; i > 0; i--) if (!/[\p{L}\p{N}\n]/u.test(bits[i].word)) (bits[i - 1].word += bits[i].word), bits.splice(i, 1)
    const gap = part.size * 0.26
    const rows = [{ all: [], w: 0 }]
    for (const b of bits) {
      const w = g.measureText(b.word).width
      if (b.word === '\n' || (rows.at(-1).w && rows.at(-1).w + gap + w > part.w)) rows.push({ all: [], w: 0 })
      if (b.word === '\n') continue
      const r = rows.at(-1)
      r.all.push({ ...b, w, x: r.w ? r.w + gap : 0 })
      r.w += (r.w ? gap : 0) + w
    }
    const step = part.size * 1.08
    const k = Math.min(1, part.h / (rows.length * step), ...rows.map((r) => part.w / r.w))
    const s = t - part.from
    const own = part.ease === undefined || part.ease === 'pop'
    g.translate(part.x + part.w / 2, part.y)
    g.scale(k, k)
    let n = 0
    rows.forEach((row, i) => {
      for (const b of row.all) {
        const late = s - 0.09 * n - (b.loud ? 0.3 : 0)
        n++
        if (late <= 0) continue
        const e = own ? 1 + 0.55 * (1 - clamp(late / 0.07)) + 0.05 * ring(late - 0.07, 40, 14) : 0.4 + 0.6 * (late >= 0.4 ? 1 : kcParts.EASES[part.ease](late / 0.4))
        g.save()
        g.globalAlpha = clamp(late / 0.05)
        g.translate(b.x - row.w / 2 + b.w / 2, i * step + part.size * 0.5)
        g.rotate((hash(n * 3.3 + part.text.length) - 0.5) * 0.045)
        g.scale(e, e)
        Object.assign(g, { strokeStyle: part.edge ?? C.INK, lineWidth: part.size * 0.2, fillStyle: b.loud ? part.loud ?? '#ffb03b' : part.color })
        g.strokeText(b.word, -b.w / 2, part.size * 0.34)
        g.fillText(b.word, -b.w / 2, part.size * 0.34)
        g.restore()
      }
    })
    g.restore()
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)))
  }
  return {
    C, page, at: (...a) => at(...a), isTall: () => tall, isNarrow: () => narrow, spot, film, plate, stroke, shape, oval, box, round, curve, trace, put, glow, hatch, hide, say, still, LINE,
    clamp, mix, smooth, glide, out, into, hash, noise, spring, ring, blend, fade, now: () => now, ready: Promise.all([face.load(), document.fonts.ready]),
  }
})()
