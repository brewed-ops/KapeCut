// The motion helper of this Style: the page, the camera, the clean ink line, painted plates, the line of light and the words.
// rig.js (how a figure moves), people.js (how it is dressed) and places.js (the two worlds) build on it.
//
// All drawing is in U, one grown figure's height: x from the middle of the stage, y UP from the ground. Everything comes from t alone.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Two Worlds', `url("${new URL('fonts/outfit.woff2', here).href}")`, { weight: '700' })
  document.fonts.add(face)
  const C = { INK: '#16181f', PAPER: '#ffffff', SHIRT: '#ff8a1f', HAT: '#12939b', LIGHT: '#ff2f62', HAIR: '#3a2434', MUD: '#6a4a35' }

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
    BOX = U * (tall ? 0.55 : 1) // a Part's box is the stage drawn small, so that who stands far out is still in the picture
    at = (x, y = 0, w = 0.46, h = 1) => ({ x: W / 2 + (x - w / 2) * BOX, y: GROUND - (y + h) * BOX, w: w * BOX, h: h * BOX })
    /** The place of the told line. 9:16: above the heads, free of every app's buttons. Else: top left, on the sky or the white. high: false puts it low. */
    const line = ({ high = true } = {}) => (tall ? { x: W * 0.112, y: H * 0.15, w: W * 0.776, h: S * 0.3, size: S * 0.1 } : { x: W * 0.062, y: high ? H * 0.1 : H * 0.74, w: W * 0.52, h: S * 0.24, size: S * 0.086 })
    return { g: main, W, H, S, U, at, line, half: W / 2 / U, up: GROUND / U, tall, narrow }
  }
  /** Where a Part stands on the stage, in U: the middle of its foot, its width and height. */
  const spot = (part) => ({ x: (part.x + part.w / 2 - W / 2) / BOX, y: (GROUND - part.y - part.h) / BOX, w: part.w / BOX, h: part.h / BOX })

  // ---- the camera ----
  const FAR = 3.4 // U from the lens to the plane the cast stands on
  /**
   * The shot that plays at t: the last camera Part that is on. see: [x, y] in the middle, or who: 'kid' and see is then how far beside
   * that head; zoom: 1 shows the stage; push: it creeps nearer. go: { see, zoom, from, to } the camera travels there between these
   * seconds of the Part. hits: [[when, how hard]]. narrow: {} and tall: {} change any of it for 9:16.
   */
  const shot = (t, shots, parts) => {
    const base = (GROUND - EYE) / U
    const on = shots.filter((p) => p.on).at(-1) ?? { from: 0, to: 99 }
    const s = narrow ? { ...on, ...on.narrow, ...(tall ? on.tall : null) } : on
    const age = t - on.from
    let [px, py] = s.see ?? (s.who ? [0, 0] : [0, base])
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

  // ---- the line: clean, even, round at its ends ----
  const LINE = 0.0175 // U, the outline of everything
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
  const stroke = (g, pts, { w = LINE, color = C.INK, curved = false, closed = false } = {}) => {
    Object.assign(g, { strokeStyle: color, lineCap: 'round', lineJoin: 'round', lineWidth: w })
    trace(g, curved ? curve(pts, closed) : pts, closed)
    g.stroke()
  }
  /** One flat colour in one clean outline. fill or line: null leaves it out. inside: draws shade, clipped to the shape, under the outline. */
  const shape = (g, pts, { fill = C.PAPER, line = C.INK, w = LINE, curved = false, inside } = {}) => {
    const all = curved ? curve(pts, true) : pts
    trace(g, all, true)
    if (fill) {
      g.fillStyle = fill
      g.fill()
    }
    if (inside) {
      g.save()
      g.clip()
      inside(g)
      g.restore()
      trace(g, all, true)
    }
    if (line) {
      Object.assign(g, { strokeStyle: line, lineCap: 'round', lineJoin: 'round', lineWidth: w })
      g.stroke()
    }
  }
  const round = (x, y, rx, ry = rx, n = 12) => Array.from({ length: n }, (_, i) => [x + rx * Math.cos((i / n) * 2 * Math.PI), y + ry * Math.sin((i / n) * 2 * Math.PI)])
  const oval = (g, x, y, rx, ry, { fill = C.PAPER, line = C.INK, w = LINE, inside } = {}) => {
    const path = () => (g.beginPath(), g.ellipse(x, y, rx, ry, 0, 0, 7))
    path()
    if (fill) (g.fillStyle = fill), g.fill()
    if (inside) {
      g.save()
      g.clip()
      inside(g)
      g.restore()
      path()
    }
    if (line) Object.assign(g, { strokeStyle: line, lineWidth: w }), g.stroke()
  }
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

  // ---- the line of light: the thing the whole film hangs on ----
  /** pts in U. k: how much of it is there, 0 to 1. on: how bright, 0 to 1. dark: true in a dark place, it then shines on what is near. */
  const light = (g, pts, { k = 1, w = 0.03, color = C.LIGHT, on = 1, dark = false } = {}) => {
    if (k <= 0 || pts.length < 2) return
    let all = pts
    if (k < 1) {
      const d = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]))
      let left = d.reduce((a, b) => a + b, 0) * k
      const i = d.findIndex((v) => (left -= v) <= 0)
      const q = 1 + left / (d[i] || 1)
      all = [...pts.slice(0, i + 1), [mix(pts[i][0], pts[i + 1][0], q), mix(pts[i][1], pts[i + 1][1], q)]]
    }
    g.save()
    Object.assign(g, { lineCap: 'round', lineJoin: 'round' })
    trace(g, all, false)
    g.globalCompositeOperation = dark ? 'screen' : 'source-over'
    for (const [n, a] of dark ? [[13, 0.07], [7, 0.13], [3.4, 0.3]] : [[5.5, 0.07], [3, 0.14]]) {
      Object.assign(g, { strokeStyle: fade(color, a * on), lineWidth: w * n })
      g.stroke()
    }
    g.globalCompositeOperation = 'source-over'
    Object.assign(g, { strokeStyle: color, lineWidth: w, globalAlpha: 0.35 + 0.65 * on })
    g.stroke()
    Object.assign(g, { strokeStyle: '#ffe3ea', lineWidth: w * 0.36, globalAlpha: on })
    g.stroke()
    g.restore()
    return all.at(-1)
  }

  // ---- the told line ----
  /**
   * The words stand free on the picture, no plate. They come up out of the line they stand on, 0.06 s apart; the word between stars
   * gets the line of light drawn under it, and is in its colour. It leaves in 0.16 s.
   */
  const say = (g, t, part) => {
    if (!part.on) return
    g.save()
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.font = `700 ${part.size}px 'Two Worlds'`
    Object.assign(g, { textAlign: 'left', textBaseline: 'alphabetic', letterSpacing: `${-0.022 * part.size}px` })
    const bits = part.text.split('*').flatMap((bit, i) => bit.split(/(\n)|\s+/).filter(Boolean).map((word) => ({ word, loud: i % 2 === 1 })))
    // a sign after the stars belongs to the word before it
    for (let i = bits.length - 1; i > 0; i--) if (!/[\p{L}\p{N}\n]/u.test(bits[i].word)) (bits[i - 1].tail = bits[i].word), bits.splice(i, 1)
    const gap = part.size * 0.25
    const wide = (b) => g.measureText(b.word + (b.tail ?? '')).width
    const rows = [[]]
    let x = 0
    for (const b of bits) {
      if (b.word === '\n' || (x && x + wide(b) > part.w)) rows.push([]), (x = 0)
      if (b.word === '\n') continue
      rows.at(-1).push({ ...b, x })
      x += wide(b) + gap
    }
    const s = t - part.from
    const gone = part.leave(0.16)
    const own = part.ease === undefined || part.ease === 'settle'
    const step = part.size * 1.1
    const k = Math.min(1, part.h / (rows.length * step))
    g.translate(part.x, part.y)
    g.scale(k, k)
    let n = 0
    rows.forEach((row, i) => {
      const y = i * step + part.size * 0.86
      for (const b of row) {
        const late = s - 0.06 * n++
        const e = own ? spring(late, 230, 25) : late <= 0 ? 0 : late >= 0.45 ? 1 : kcParts.EASES[part.ease](late / 0.45)
        g.save()
        g.beginPath()
        g.rect(b.x - gap, y - part.size * 1.1, wide(b) + gap * 2, part.size * 1.36)
        g.clip()
        g.globalAlpha = gone
        g.fillStyle = b.loud ? part.loud ?? C.LIGHT : part.color
        g.fillText(b.word, b.x, y + (1 - e) * part.size * 1.3)
        if (b.tail) (g.fillStyle = part.color), g.fillText(b.tail, b.x + g.measureText(b.word).width, y + (1 - e) * part.size * 1.3)
        g.restore()
      }
      const loud = row.filter((b) => b.loud)
      if (loud.length) {
        const q = out((s - 0.06 * n - 0.12) / 0.42, 4) * gone
        const [a, b] = [loud[0].x, loud.at(-1).x + g.measureText(loud.at(-1).word).width]
        if (q > 0) {
          Object.assign(g, { strokeStyle: part.loud ?? C.LIGHT, lineCap: 'round', lineWidth: part.size * 0.07, globalAlpha: 1 })
          g.beginPath()
          g.moveTo(a, y + part.size * 0.17)
          g.lineTo(mix(a, b, q), y + part.size * 0.17)
          g.stroke()
        }
      }
    })
    g.restore()
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)))
  }
  return {
    C, page, at: (...a) => at(...a), isTall: () => tall, isNarrow: () => narrow, spot, film, plate, stroke, shape, oval, box, round, curve, trace, put, glow, light, say, still, LINE,
    clamp, mix, smooth, glide, out, into, hash, noise, spring, ring, blend, fade, now: () => now, ready: Promise.all([face.load(), document.fonts.ready]),
  }
})()
