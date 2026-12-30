// The motion helper of this Style. A Scene loads it after kc-parts.js and kape.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. Fonts and the room are found beside this file.
//
//   motion.speaker(null)                        KAPE speaks, or: motion.speaker(kcVideo('../speaker.mp4')) for a Video file
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 16 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  const face = (name, file, weight, style = 'normal') => {
    const f = new FontFace(name, `url("${new URL(`fonts/${file}`, here).href}")`, { weight, style })
    document.fonts.add(f)
    return f.load()
  }
  const fonts = Promise.all([face('Board Sans', 'archivo.woff2', '500 900'), face('Board Serif', 'instrument-serif-italic.woff2', '400', 'italic')])
  const C = { board: '#050506', bar: '#1d1e21', ink: '#ffffff', grey: '#8d8f94', red: '#e3132c', lamp: '#ffb066', teal: '#2fb9c6' }
  const RAD = Math.PI / 180

  // ---- numbers ----
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k))
  const out = (k, n = 4) => 1 - (1 - clamp(k)) ** n
  const into = (k, n = 3) => clamp(k) ** n
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))
  /** A spring s seconds after it was let go: 0 to 1, past it and back. k: how stiff, d: how soon it is still. */
  const spring = (s, k = 420, d = 17) => {
    if (s <= 0) return 0
    const w = Math.sqrt(k)
    const z = Math.min(0.999, d / (2 * w))
    const wd = w * Math.sqrt(1 - z * z)
    return 1 - Math.exp(-z * w * s) * (Math.cos(wd * s) + ((z * w) / wd) * Math.sin(wd * s))
  }
  /** The way in of a Part, u: a moment. The Style's own spring for 'pop' (or the stiffness given), KapeCut's curve for an ease the user picked. */
  const enter = (part, u, own = 'pop', k, d) => {
    const s = u - part.from
    if (s <= 0) return 0
    if (part.ease === undefined || part.ease === own) return spring(s, k, d)
    return s >= 0.5 ? 1 : (kcParts.EASES[part.ease] ?? kcParts.EASES.calm)(s / 0.5)
  }
  /** A knock s seconds ago: up at once, then swinging out. */
  const ring = (s, speed = 26, dies = 9) => (s <= 0 ? 0 : Math.exp(-dies * s) * Math.sin(speed * s))
  const blend = (a, b, k) => {
    const n = (c) => (c.length === 4 ? [...c.slice(1)].map((v) => parseInt(v + v, 16)) : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
    const [p, q] = [n(a), n(b)]
    return '#' + p.map((v, i) => Math.round(mix(v, q[i], clamp(k))).toString(16).padStart(2, '0')).join('')
  }

  // ---- the page and the camera ----
  let main, W, H, S, scale
  const sheets = new Map()
  /** A canvas of the picture's size, kept by name. */
  const sheet = (name, w = main.canvas.width, h = main.canvas.height) => {
    if (!sheets.has(name)) sheets.set(name, Object.assign(document.createElement('canvas'), { width: w, height: h }))
    return sheets.get(name)
  }
  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    S = Math.min(W, H)
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    main = c.getContext('2d')
    return { g: main, W, H, S }
  }
  let live = null // the speaker's Video file, when there is one
  let dry = false
  let now = 0 // the Frame's own time: what changes from one Frame to the next (a pose, a mouth) goes by it, so it never blurs
  let marks = []
  /** Every move says where it is: film compares two moments to know how fast the picture moves. */
  const mark = (g, x, y) => {
    const m = g.getTransform()
    marks.push([m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f])
  }
  const SHUTTER = 0.024 // s that a Frame is open
  const film = (draw) => (t, parts) => {
    if (live) return live.frameAt(Math.max(0, t + (parts.speaker?.startAt ?? 0))).then((frame) => ((live.frame = frame), paintFrame(draw, t, parts)))
    paintFrame(draw, t, parts)
  }
  const paintFrame = (draw, t, parts) => {
    now = t
    const at = (u) => {
      dry = true
      marks = []
      main.setTransform(scale, 0, 0, scale, 0, 0)
      draw(main, u, parts)
      dry = false
      return marks
    }
    const [ends, before] = [at(t), at(Math.max(0, t - SHUTTER))]
    const [w, h] = [main.canvas.width, main.canvas.height]
    const near = ([x, y]) => x > -w * 0.4 && x < w * 1.4 && y > -h * 0.3 && y < h * 1.3
    let far = 0
    if (ends.length === before.length) ends.forEach((p, i) => (near(p) || near(before[i])) && (far = Math.max(far, Math.hypot(p[0] - before[i][0], p[1] - before[i][1]))))
    const n = far < 3 * scale ? 1 : Math.round(clamp(far / (5 * scale), 4, 16))
    const one = (ctx, u) => {
      ctx.save()
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      ctx.clearRect(0, 0, W, H)
      draw(ctx, u, parts)
      ctx.restore()
    }
    main.setTransform(1, 0, 0, 1, 0, 0)
    if (n === 1) one(main, t)
    else {
      const layer = sheet('layer').getContext('2d')
      main.clearRect(0, 0, w, h)
      for (let i = 0; i < n; i++) {
        one(layer, Math.max(0, t - (SHUTTER * (n - 1 - i)) / n))
        main.globalAlpha = 1 / (i + 1)
        main.drawImage(layer.canvas, 0, 0)
      }
      main.globalAlpha = 1
    }
    grain(t)
  }
  /** A fine grain over all of it: it keeps the soft grounds free of bands. */
  const grain = (t) => {
    if (!sheets.has('grain')) {
      const c = sheet('grain', 256, 256)
      const ctx = c.getContext('2d')
      const px = ctx.createImageData(256, 256)
      for (let i = 0; i < 65536; i++) {
        const v = hash(i * 0.731) < 0.5 ? 0 : 255
        px.data.set([v, v, v, 1 + hash(i * 1.37) * 5], i * 4)
      }
      ctx.putImageData(px, 0, 0)
    }
    const f = Math.floor(t * 30 + 0.5)
    main.save()
    main.setTransform(1, 0, 0, 1, -Math.floor(hash(f) * 256), -Math.floor(hash(f + 0.5) * 256))
    main.fillStyle = main.createPattern(sheets.get('grain'), 'repeat')
    main.fillRect(0, 0, main.canvas.width + 256, main.canvas.height + 256)
    main.restore()
  }
  /** What the hits do to the camera: [[when, how hard, from which side in degrees], ...]. */
  const shake = (u, hits) => {
    const cam = { x: 0, y: 0, r: 0, zoom: 1 }
    for (const [at, hard, side = 90] of hits) {
      const k = ring(u - at, 58, 10) * hard * S
      cam.x += Math.cos(side * RAD) * k
      cam.y += Math.sin(side * RAD) * k
      cam.r += (ring(u - at, 41, 9) * hard * 22 * (hash(at) < 0.5 ? -1 : 1)) || 0
      cam.zoom += Math.abs(ring(u - at, 9, 7)) * hard * 0.9
    }
    return cam
  }
  const camera = (g, { x = 0, y = 0, r = 0, zoom = 1 }, draw, [cx, cy] = [W / 2, H / 2]) => {
    g.save()
    g.translate(cx + x, cy + y)
    g.rotate(r * RAD)
    g.scale(zoom, zoom)
    g.translate(-cx, -cy)
    draw()
    g.restore()
  }
  const put = (g, x, y, r, sx, sy, draw) => {
    g.save()
    g.translate(x, y)
    if (r) g.rotate(r * RAD)
    g.scale(sx, sy)
    draw()
    g.restore()
  }

  /** A soft shadow or a soft light: w wide, h high, k strong. */
  const shadow = (g, x, y, w, h, k, color = '6,7,10') => {
    if (dry || k <= 0) return
    put(g, x, y, 0, w / 2, h / 2, () => {
      const soft = g.createRadialGradient(0, 0, 0, 0, 0, 1)
      for (const [at, a] of [[0, 1], [0.35, 0.72], [0.65, 0.28], [0.85, 0.07], [1, 0]]) soft.addColorStop(at, `rgba(${color},${a * k})`)
      g.fillStyle = soft
      g.fillRect(-1, -1, 2, 2)
    })
  }

  // ---- words: a heavy sans, and one word of each line in a thin italic serif, written *so* ----
  const TIGHT = -0.045
  const setFont = (g, px, serif, weight = 800) => {
    g.font = serif ? `italic 400 ${px * 1.17}px 'Board Serif'` : `${weight} ${px}px 'Board Sans'`
    g.letterSpacing = `${(serif ? -0.028 : TIGHT) * px}px`
  }
  /** A line as its words: [{ text, serif, x, w }], and how wide it is, at size 1. */
  const lines = new Map()
  const setLine = (line, weight = 800) => {
    const key = `${weight}|${line}`
    if (!lines.has(key)) {
      let x = 0
      const words = []
      main.save()
      let serif = false
      for (const raw of line.split(' ')) {
        if (raw.startsWith('*')) serif = true
        const ends = /\*[.,!?:]?$/.test(raw) && (raw.length > 1 || !raw.startsWith('*'))
        const word = raw.replaceAll('*', '')
        setFont(main, 100, serif, weight)
        const w = main.measureText(word).width / 100
        words.push({ text: word, serif, x, w })
        x += w + 0.23
        if (ends) serif = false
      }
      main.restore()
      lines.set(key, { words, w: Math.max(0.01, x - 0.23) })
    }
    return lines.get(key)
  }
  const fit = (part, weight) => Math.min(part.size, part.w / setLine(part.text, weight).w)
  const word = (g, w, x, y, px, color, weight = 800) => {
    if (dry) return mark(g, x, y)
    setFont(g, px, w.serif, weight)
    g.fillStyle = color
    g.fillText(w.text, x, y)
  }
  /**
   * A title: its words come in from the right, one after the other, 0.09 s apart, each over 0.42 s on an ease-out of 4, as measured. The
   * camera's own blur does the rest. at: where the line begins, 0 left, 0.5 middle. hits: [[when, how hard], ...] make it jump.
   */
  const title = (g, u, part, { at = 0.5, weight = 800, hits = [], gap = 0.09 } = {}) => {
    if (u < part.from) return
    const px = fit(part, weight)
    const { words, w } = setLine(part.text, weight)
    const x0 = part.x + (part.w - w * px) * at
    const gone = u > part.to ? 1 : 0
    if (gone) return
    words.forEach((one, i) => {
      const k = part.ease && part.ease !== 'settle' ? enter({ ...part, from: part.from + i * gap }, u) : out((u - part.from - i * gap) / 0.42, 4)
      if (k <= 0) return
      const jolt = hits.reduce((n, [when, hard]) => n + hard * ring(u - when - i * 0.014, 30, 9), 0) * S * 0.022
      g.save()
      g.globalAlpha *= clamp(k * 3)
      word(g, one, x0 + one.x * px + (1 - k) * S * 0.34, part.y + part.h * 0.78 + Math.max(-S * 0.004, jolt), px, part.color, weight)
      g.restore()
    })
  }
  /** The word being said: one at a time, cut in on its Frame, with a small push. say: [[from, to, word, stressed], ...]. */
  const caption = (g, u, part, say, k = 1) => {
    if (u < part.from || u > part.to || k <= 0.02) return
    const one = say.filter(([a]) => now >= a - 0.02).at(-1) // by the Frame, not the moment: a cut has no blur
    if (!one || now > one[1] + 0.34) return
    const s = Math.max(0, u - one[0] + 0.02)
    const line = setLine(one[2], 700)
    const px = Math.min(part.size, part.w / line.w) * (0.9 + 0.1 * spring(s, 700, 30)) * k
    if (dry) return
    g.save()
    g.shadowColor = 'rgba(0,0,0,.55)'
    g.shadowBlur = S * 0.014 * scale
    for (const w of line.words) word(g, w, part.x + part.w / 2 + (w.x - line.w / 2) * px, part.y + part.h / 2 + px * 0.34, px, part.color, 700)
    g.restore()
  }

  // ---- the red pen ----
  /** A stroke of a felt pen through points, drawn as far as k, 0 to 1: it is thick where the hand is slow, splits and dries up where it is fast. */
  const pen = (g, points, k, width, color = C.red, seed = 1) => {
    if (k <= 0) return null
    // the way through the points, evenly spaced
    const way = []
    for (let i = 0; i < points.length - 1; i++) {
      const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]]
      const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / (S * 0.006)))
      for (let j = i ? 1 : 0; j <= n; j++) {
        const q = j / n
        const c = (a) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * q + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * q * q + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * q ** 3)
        way.push([c(0), c(1)])
      }
    }
    const end = Math.max(1, Math.floor((way.length - 1) * clamp(k)))
    if (dry) return mark(g, ...way[end]), way[end]
    g.save()
    g.lineCap = 'round'
    g.lineJoin = 'round'
    const hairs = 9
    for (let h = 0; h < hairs; h++) {
      const off = (h / (hairs - 1) - 0.5) * width * 0.82
      const wet = 1 - Math.abs(h / (hairs - 1) - 0.5)
      g.strokeStyle = color
      g.lineWidth = width * 0.24
      g.beginPath()
      let down = false
      for (let i = 0; i <= end; i++) {
        const [a, b] = [way[Math.max(0, i - 1)], way[Math.min(way.length - 1, i + 1)]]
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        const q = i / way.length
        const slim = 0.72 + 0.28 * Math.sin(q * 5 + seed) + 0.1 * Math.sin(i * 0.21 + seed * 3)
        const o = off * slim + width * 0.03 * Math.sin(i * 0.5 + h * 9 + seed)
        const [x, y] = [way[i][0] - ((b[1] - a[1]) / l) * o, way[i][1] + ((b[0] - a[0]) / l) * o]
        const dries = q > 0.55 && hash(Math.floor(i / 7) * 3.7 + h * 17 + seed) < (q - 0.55) * 1.5 * (1.3 - wet)
        if (dries) down = false
        else if (down) g.lineTo(x, y)
        else g.moveTo(x, y), (down = true)
      }
      g.stroke()
    }
    g.restore()
    return way[end]
  }
  /** A ring by hand around a box: starts at the upper left, goes round a little more than once. */
  const ringed = (x, y, w, h, seed = 0) => Array.from({ length: 15 }, (_, i) => {
    const a = (-125 + i * 29.5) * RAD
    const r = 1 + 0.05 * Math.sin(i * 1.7 + seed) + i * 0.006
    return [x + w / 2 + Math.cos(a) * (w / 2) * r, y + h / 2 + Math.sin(a) * (h / 2) * r]
  })

  // ---- the board ----
  /** The black board, from the top of the picture down to low: a heavy thing with an edge, lit a little by the room under it. */
  const board = (g, low, glow = 1) => {
    if (dry) return mark(g, 0, low)
    g.fillStyle = C.board
    g.fillRect(-W * 0.2, -H * 0.2, W * 1.4, low + H * 0.2)
    const up = g.createLinearGradient(0, low - S * 0.6, 0, low)
    up.addColorStop(0, 'rgba(64,50,40,0)')
    up.addColorStop(1, `rgba(74,54,40,${0.26 * glow})`)
    g.fillStyle = up
    g.fillRect(-W * 0.2, low - S * 0.6, W * 1.4, S * 0.6)
    const lamp = g.createRadialGradient(W * 0.5, H * 0.2, 0, W * 0.5, H * 0.2, S * 0.75)
    lamp.addColorStop(0, 'rgba(92,96,108,.2)')
    lamp.addColorStop(1, 'rgba(92,96,108,0)')
    g.fillStyle = lamp
    g.fillRect(-W * 0.2, -H * 0.1, W * 1.4, low + H * 0.1)
  }
  /** One rule on the board: a dark bar with a red edge, its number and its words. at: { x, y, r }, dim 0 to 1. part: { text, num, x, y, w, h, size }. */
  const rule = (g, part, at = {}, { dim = 0, hot = 0, gleam = -1 } = {}) => {
    const { x = 0, y = 0, r = 0 } = at
    put(g, part.x + part.w / 2 + x, part.y + part.h / 2 + y, r, 1, 1, () => {
      const [w, h] = [part.w, part.h]
      if (dry) return mark(g, -w / 2, 0), mark(g, w / 2, 0)
      g.save()
      g.shadowColor = 'rgba(0,0,0,.6)'
      g.shadowBlur = S * 0.02 * scale
      g.shadowOffsetY = S * 0.008 * scale
      const f = g.createLinearGradient(-w / 2, 0, w / 2, 0)
      f.addColorStop(0, blend(blend('#141518', '#34060d', hot), '#ffffff', 0))
      f.addColorStop(0.62, blend('#2b2d32', '#5a0a16', hot))
      f.addColorStop(1, blend('#17181b', '#2c050b', hot))
      g.fillStyle = f
      g.fillRect(-w / 2, -h / 2, w, h)
      g.restore()
      g.fillStyle = 'rgba(255,255,255,.13)'
      g.fillRect(-w / 2, -h / 2, w, S * 0.0019)
      g.fillStyle = 'rgba(0,0,0,.5)'
      g.fillRect(-w / 2, h / 2 - S * 0.0028, w, S * 0.0028)
      g.fillStyle = part.fill ?? C.red
      g.fillRect(-w / 2, -h / 2, S * 0.0075, h)
      if (gleam > 0 && gleam < 1) {
        const q = -w / 2 + w * (gleam * 1.5 - 0.25)
        const s = g.createLinearGradient(q - w * 0.16, 0, q + w * 0.16, 0)
        s.addColorStop(0, 'rgba(255,255,255,0)')
        s.addColorStop(0.5, 'rgba(255,255,255,.26)')
        s.addColorStop(1, 'rgba(255,255,255,0)')
        g.save()
        g.beginPath()
        g.rect(-w / 2, -h / 2, w, h)
        g.clip()
        g.fillStyle = s
        g.fillRect(-w / 2, -h / 2, w, h)
        g.restore()
      }
      const line = setLine(part.text, 750)
      const px = Math.min(part.size, (w * 0.8) / line.w)
      const ink = blend(part.color, '#55575d', dim)
      const y0 = px * 0.35
      word(g, { text: part.num, serif: false }, -w / 2 + S * 0.036, y0, part.size * 0.72, blend('#8d8f94', '#4b4d52', dim), 700)
      for (const one of line.words) word(g, one, -w / 2 + S * 0.118 + one.x * px, y0, px, ink, 750)
    })
  }

  // ---- the room and who speaks in it ----
  const pics = {}
  const picture = (name) => {
    const i = (pics[name] = new Image())
    i.src = new URL(`room/${name}.webp`, here).href
    return i.decode()
  }
  const speaker = (video) => {
    live = video
    return (motion.ready = Promise.all([fonts, video ? video.ready : kape.ready, ...['back', 'front', 'beans'].map(picture)]))
  }
  /** The light of the room on the speaker: lamps at the left, teal from behind at the right, white from the board above. dark: 1, the board shuts it out. */
  const roomLight = ({ dark = 0, board = 1, red = 0, key = 1 } = {}) => ({
    fill: [0.33 - 0.14 * dark, 0.31 - 0.13 * dark, 0.34 - 0.12 * dark],
    lift: [0.016, 0.017, 0.022],
    lamps: [
      { x: -1.5, y: -0.75, z: 0.95, soft: 0.12, color: [2.95, 2.15, 1.45].map((v) => v * key * (1 - 0.62 * dark)) },
      { x: 1.25, y: -0.35, z: -0.42, soft: 0, color: [0.2, 1.35, 1.6].map((v) => v * key * (1 - 0.35 * dark)) },
      { x: -1.15, y: 0.1, z: -0.5, soft: 0, color: [1.5, 0.82, 0.36].map((v) => v * key * (1 - 0.6 * dark)) },
      { x: 0.1, y: -1.7, z: 0.7, soft: 0.1, color: [0.62, 0.64, 0.7].map((v) => v * board) },
      { x: 0.5, y: 0.7, z: 0.8, soft: 0.2, color: [1.0, 0.06, 0.08].map((v) => v * red) },
    ],
  })
  /**
   * The speaker in the room, cut to a card or as large as the picture. box: { x, y, w, h, round }, over: how far the head may stand out above it.
   * eye: [x, y] of the eyes. room: { z, x, y }: how large the room behind is and which spot of it lies behind the eyes (0 to 1 of the
   * picture room/back.webp). act: as kape.draw takes it. table: where the table's edge lies, or null.
   */
  const scene = (g, u, part, { box, over = 0, eye, room, act = {}, light = {}, table = null, between, front }) => {
    const pix = (act.pix ?? 3) * (S / 1080)
    const snap = (v) => Math.round(v / pix) * pix
    const [ex, ey] = [eye[0], eye[1]]
    const shape = (inset = 0) => {
      g.beginPath()
      g.roundRect(box.x + inset, box.y + inset, box.w - inset * 2, Math.max(1, box.h - inset * 2), Math.min(box.round, box.h / 2))
    }
    if (dry) {
      mark(g, box.x, box.y)
      mark(g, ex, ey)
      between?.(g)
      front?.(g)
      return
    }
    g.save()
    shape()
    g.clip()
    const z = (room.z * S) / 864
    const [bw, bh] = [864 * z, 1536 * z]
    if (live) {
      const f = live.frame
      const [w, h] = [f.videoWidth || f.width, f.videoHeight || f.height]
      const q = Math.max(box.w / w, box.h / h) * (part.zoom ?? 1)
      g.drawImage(f, box.x + box.w / 2 - (w * q) / 2 + (part.shiftX ?? 0), box.y + box.h / 2 - (h * q) / 2 + (part.shiftY ?? 0), w * q, h * q)
    } else {
      g.imageSmoothingQuality = 'medium'
      g.drawImage(pics.back, ex - bw * room.x, ey - bh * room.y, bw, bh)
      const d = light.dark ?? 0
      if (d > 0) (g.fillStyle = `rgba(4,5,8,${0.58 * d})`), g.fillRect(box.x, box.y, box.w, box.h)
    }
    between?.(g)
    if (!live) shadow(g, ex + S * 0.03, ey + 190 * pix, 330 * pix, 420 * pix, 0.55, '4,5,8')
    g.restore()
    const figure = () => kape.draw(g, now, { ...act, pix, x: snap(ex), y: snap(ey), light: roomLight(light) })
    const top = () => {
      // in front of the speaker: the table, far out of focus
      if (table !== null && !live) {
        const tw = S * 1.32 * (room.z / 1.5) ** 0.5
        g.drawImage(pics.front, W / 2 - tw / 2 - (ex - W / 2) * 0.4, table - tw * 0.153, tw, (tw * 340) / 864)
      }
      front?.(g)
      // the board's shadow falls into the room
      const s = g.createLinearGradient(0, box.y, 0, box.y + S * 0.16)
      s.addColorStop(0, 'rgba(0,0,0,.5)')
      s.addColorStop(1, 'rgba(0,0,0,0)')
      if (box.round) (g.fillStyle = s), g.fillRect(box.x, box.y, box.w, S * 0.16)
    }
    if (!live && over > 0) {
      // the head stands out above the card: there it is lit by the board alone
      g.save()
      g.beginPath()
      g.rect(box.x, box.y - over, box.w, over + 1)
      g.clip()
      figure()
      g.restore()
    }
    g.save()
    shape()
    g.clip()
    if (!live) figure()
    top()
    g.restore()
    if (box.round) {
      g.save()
      shape(S * 0.0008)
      g.strokeStyle = 'rgba(255,255,255,.1)'
      g.lineWidth = S * 0.0018
      g.stroke()
      g.restore()
    }
  }
  /** Where everything lies when the board reaches down to low: the card gets what is left of the picture, the speaker is pushed down in it. */
  const split = (low) => {
    const least = S * 0.14
    const foot = H - S * 0.11
    const tight = smooth((low - H * 0.5) / (H * 0.35))
    const y = Math.min(foot - least, low + S * mix(0.128, 0.052, tight))
    const h = foot - y
    return {
      tight, foot,
      box: { x: S * 0.0625, y, w: S * 0.875, h, round: S * mix(0.05, 0.03, tight) },
      over: S * mix(0.062, 0, tight),
      eye: [W / 2, y + Math.min(S * 0.352, h * mix(0.56, 0.38, tight))],
      caption: { y: low + S * mix(0.041, 0.026, tight), k: mix(1, 0.8, tight) },
      table: foot - S * 0.17 + S * 0.42 * smooth((S * 0.78 - h) / (S * 0.42)),
    }
  }
  /** Letters that fall in from above, 0.045 s apart, each lands on its line, sinks in a little and comes back. */
  const drop = (g, u, part, { weight = 900, shade = 0.5 } = {}) => {
    if (u < part.from || u > part.to) return
    const px = fit(part, weight)
    const line = setLine(part.text, weight)
    const x0 = part.x + (part.w - line.w * px) / 2
    for (const one of line.words) {
      let x = 0
      ;[...one.text].forEach((char, i) => {
        main.save()
        setFont(main, 100, one.serif, weight)
        x = main.measureText(one.text.slice(0, i)).width / 100
        main.restore()
        const s = u - part.from - i * 0.045
        const k = part.ease && part.ease !== 'spring' ? enter({ ...part, from: part.from + i * 0.045 }, u) : s < 0.2 ? into(s / 0.2, 2) : 1 + 0.05 * ring(s - 0.2, 24, 9)
        if (s <= 0) return
        g.save()
        g.shadowColor = `rgba(0,0,0,${shade})`
        g.shadowBlur = S * 0.035 * scale
        g.shadowOffsetY = S * 0.012 * scale
        word(g, { text: char, serif: one.serif }, x0 + (one.x + x) * px, part.y + part.h * 0.8 - (1 - k) * (part.y + part.h), px, part.color, weight)
        g.restore()
      })
    }
  }
  /** The box of the serif word on a rule, for a ring around it: [x, y, w, h]. */
  const spot = (part) => {
    const line = setLine(part.text, 750)
    const px = Math.min(part.size, (part.w * 0.8) / line.w)
    const one = line.words.find((q) => q.serif) ?? line.words[0]
    return [part.x + S * 0.118 + (one.x - 0.2) * px, part.y + part.h * 0.02, (one.w + 0.34) * px, part.h * 0.98]
  }
  /** One coffee bean, n of eight pictures: far ones are small and dark, near ones large and out of focus. */
  const softBeans = []
  const bean = (g, x, y, size, r, n, soft = 0) => {
    if (dry) return mark(g, x, y)
    const level = soft > 0.66 ? 2 : soft > 0.2 ? 1 : 0
    softBeans[level] ??= (() => {
      const c = Object.assign(document.createElement('canvas'), { width: 960, height: 480 })
      const p = c.getContext('2d')
      if (level) p.filter = `blur(${level * 5}px)`
      p.drawImage(pics.beans, 0, 0)
      return c
    })()
    put(g, x, y, r, 1, 1, () => g.drawImage(softBeans[level], (n % 4) * 240, (n >> 2) * 240, 240, 240, -size / 2, -size / 2, size, size))
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    ready: fonts, page, film, C, RAD, clamp, mix, smooth, out, into, hash, spring, enter, ring, blend, shake, camera, put, shadow, setLine, fit, word, title, caption, pen, ringed, board, rule, scene, spot, split, drop, bean, speaker, still, mark, sheet,
    get dry() { return dry },
  }
  return motion
})()
