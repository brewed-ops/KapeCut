// The motion helper of this Style. A Scene loads it after kc-parts.js and kape.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. Fonts and pictures are found beside this file.
//
//   motion.speaker(null)                        KAPE speaks, or: motion.speaker(kcVideo('../speaker.mp4')) for a Video file
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 16 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time. Here little is ever fast.
const motion = (() => {
  const here = document.currentScript.src
  const FACE = 'Calm'
  const font = new FontFace(FACE, `url("${new URL('fonts/hanken.woff2', here).href}")`)
  document.fonts.add(font)
  const fonts = font.load()
  const C = { ink: '#26241f', soon: '#bcb4a5', pill: '#fffdf7', paper: '#e9e4d8', sand: '#d9a55c' }
  /** Eased 0 to 1 between two moments. */
  const during = (u, from, to) => smooth((u - from) / (to - from))
  /** The same, softer at both ends: for all that glides. */
  const glide = (u, from, to) => ((u = clamp((u - from) / (to - from))), u * u * u * (u * (u * 6 - 15) + 10))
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

  // ---- the room and the paper ----
  const pics = {}
  const NAMES = ['room', 'desk', 'full', 'cup', 'page', 'hour', 'ball']
  const picture = (name) => {
    const i = (pics[name] = new Image())
    i.src = new URL(`room/${name}.webp`, here).href
    return i.decode()
  }
  /**
   * Where each thing stands on the desk: the middle of its picture and how wide that is, parts of the Frame's width and height; its foot, part of the picture's height.
   * top: where the steam leaves the cup. mid and glass: the sand's middle, how wide it is, and where the glass begins, is narrow and ends. */
  const THINGS = {
    cup: { x: 0.145, y: 0.6501, w: 0.1907, foot: 0.94, top: [0.13, 0.12] },
    page: { x: 0.5135, y: 0.6803, w: 0.307, foot: 0.8, flat: true },
    hour: { x: 0.8485, y: 0.6154, w: 0.1526, foot: 0.95, mid: [0, 0.285], glass: [0.15, 0.5, 0.875] },
    ball: { x: 0.35, y: 0.682, w: 0.0881, foot: 0.9 },
  }
  let cut = false
  /** cut: true for a video with a clear ground (a .webm with alpha): then the person sits in the room. A plain one keeps its own room behind the desk. */
  const speaker = (video, asked = {}) => {
    live = video
    cut = Boolean(asked.cut)
    return (motion.ready = Promise.all([fonts, video ? video.ready : kape.ready, ...NAMES.map(picture)]))
  }
  const LIGHT = { fill: [0.6, 0.6, 0.58], lift: [0.015, 0.015, 0.01], lamps: [{ x: -1.7, y: -0.7, z: 0.7, color: [1.35, 1.05, 0.74], soft: 0.25 }, { x: 1.6, y: 0, z: 0.7, color: [0.25, 0.3, 0.38], soft: 0.2 }] }
  const BLEED = 1.1 // the pictures are wider and higher than the Frame by this
  const all = (g, name) => g.drawImage(pics[name], (W * (1 - BLEED)) / 2, (H * (1 - BLEED)) / 2, W * BLEED, H * BLEED)
  /** The room with the speaker at the desk. act: as kape.draw takes it. clear: 0 all that lies about is there, 1 it is gone. things: which of the three stand there. */
  const room = (g, part, act, { clear = 0, things = ['page', 'hour', 'cup'], onDesk } = {}) => {
    if (dry) return
    g.imageSmoothingQuality = 'high'
    if (live) {
      if (cut) all(g, 'room')
      const f = live.frame
      const [w, h] = [f.videoWidth || f.width, f.videoHeight || f.height]
      const [bw, bh] = cut ? [W, H * 0.8] : [W * 1.06, H * 1.06]
      const q = Math.max(bw / w, bh / h) * (part.zoom ?? 1)
      g.drawImage(f, W / 2 - (w * q) / 2 + (part.shiftX ?? 0), H * 0.42 - h * q * (cut ? 0.36 : 0.4) + (part.shiftY ?? 0), w * q, h * q)
    } else {
      all(g, 'room')
      const eye = [Math.round(part.x + part.w / 2), Math.round(part.y + S * 0.41)]
      shadow(g, eye[0] + S * 0.1, eye[1] + S * 0.2, S * 1.1, S * 1.3, 0.3, '16,18,8')
      kape.draw(g, now, { ...act, pix: 4 * (S / 1080), x: eye[0], y: eye[1], light: LIGHT })
    }
    if (clear < 1) all(g, 'full')
    if (clear > 0) {
      g.save()
      g.globalAlpha *= clear
      all(g, 'desk')
      g.restore()
    }
    for (const name of things) thing(g, now, name)
    onDesk?.()
  }
  /**
   * One thing. Without more it stands on the desk; k 0 to 1 takes it to the middle of the paper, where it is `size` wide (of S). x: how far beside the middle, in Frames.
   * It has its own shadow, so it stands on the desk and on the paper. dx, dy, r: moved and turned on the desk; gone: 0 to 1, it is forgotten.
   */
  const thing = (g, u, name, k = 0, { size = 0.5, x = 0, y = 0.55, dx = 0, dy = 0, r = 0, gone = 0 } = {}) => {
    const t = THINGS[name]
    const pic = pics[name]
    const w = mix(t.w * W, size * S, k)
    const h = (w * pic.height) / pic.width
    const [cx, cy] = [mix((t.x + dx) * W, W * (0.5 + x), k), mix((t.y + dy) * H, H * y, k)]
    if (dry) return mark(g, cx, cy)
    if (cx < -w || cx > W + w) return
    if (gone >= 1) return
    g.save()
    g.globalAlpha *= 1 - gone
    if (gone > 0) g.filter = `blur(${S * 0.02 * gone * scale}px)`
    // what is in the air has its shadow on the desk
    const [foot, near] = [cy - dy * H - h / 2 + h * t.foot, clamp(1 + dy * 9)]
    // the light comes from the left: a long soft shadow to the right, a dark one under it
    put(g, cx + w * 0.16, foot - h * 0.0, 0, 1, 1, () => shadow(g, 0, 0, w * 1.5, w * 0.3, mix(0.34, 0.3, k) * near, '40,26,10'))
    shadow(g, cx, foot, w * (t.flat ? 1.12 : 0.95), w * (t.flat ? 0.24 : 0.17), mix(0.6, 0.5, k) * near, '30,18,6')
    g.imageSmoothingQuality = 'high'
    put(g, cx, cy, r, 1, 1, () => g.drawImage(pic, -w / 2, -h / 2, w, h))
    if (name === 'cup') steam(g, u, cx + w * t.top[0], cy - h / 2 + h * t.top[1], w)
    if (name === 'hour') sand(g, u, cx + w * t.mid[0], cy - h / 2, w, h, t)
    g.restore()
  }
  /** Steam: two soft threads that begin on the coffee, wind and get wider and paler as they rise. */
  const steam = (g, u, x, y, w) => {
    for (const i of [0, 1]) {
      for (let q = 0; q < 26; q++) {
        const up = q / 25
        // each thread comes and goes by itself
        const life = 0.55 + 0.45 * Math.sin(u * 0.7 + i * 2.6 - up * 2.4)
        const sway = Math.sin(up * 5.2 - u * 1.15 + i * 2.1) * w * 0.075 * up ** 0.7 + Math.sin(up * 2.1 - u * 0.5 + i) * w * 0.06 * up
        const r = w * (0.07 + 0.13 * up)
        shadow(g, x + (i - 0.5) * w * 0.17 + sway, y - up * w * (0.78 + 0.16 * i), r, r * 1.5, 0.34 * life * Math.sin(Math.PI * Math.min(1, up * 1.15 + 0.1)) ** 0.8, '255,254,248')
      }
    }
  }
  /** The hour runs: less above, more below, and a thread between. */
  const sand = (g, u, x, top, w, h, t) => {
    const [a, m, b] = [top + h * t.glass[0], top + h * t.glass[1], top + h * t.glass[2]]
    const gone = clamp(0.25 + u * 0.02)
    const r = w * t.mid[1]
    const at = (k) => r * Math.min(1, 0.09 + 0.98 * k ** 0.6)
    g.save()
    g.globalCompositeOperation = 'multiply'
    g.fillStyle = C.sand
    const high = 0.72 * (1 - gone) ** 0.6
    g.beginPath()
    g.ellipse(x, m - (m - a) * high, at(high), at(high) * 0.2, 0, 0, 7)
    g.fill()
    g.beginPath()
    for (let i = 0; i <= 10; i++) g.lineTo(x - at((high * i) / 10), m - ((m - a) * high * i) / 10)
    for (let i = 10; i >= 0; i--) g.lineTo(x + at((high * i) / 10), m - ((m - a) * high * i) / 10)
    g.fill()
    g.fillRect(x - r * 0.025, m, r * 0.05, (b - m) * 0.86)
    // below it lies as a hill, up against the glass
    const low = 0.3 + 0.35 * gone
    const wall = r * 0.96
    g.beginPath()
    g.moveTo(x - wall, b - (b - m) * 0.05)
    g.lineTo(x - wall * 0.97, b - (b - m) * low * 0.42)
    g.bezierCurveTo(x - wall * 0.5, b - (b - m) * low * 0.62, x - wall * 0.2, b - (b - m) * low, x, b - (b - m) * low * 1.06)
    g.bezierCurveTo(x + wall * 0.2, b - (b - m) * low, x + wall * 0.5, b - (b - m) * low * 0.62, x + wall * 0.97, b - (b - m) * low * 0.42)
    g.lineTo(x + wall, b - (b - m) * 0.05)
    g.quadraticCurveTo(x, b + r * 0.16, x - wall, b - (b - m) * 0.05)
    g.fill()
    g.restore()
  }
  /** The paper: pale, with its grain, and the window's light lying over it, moved along with x (in Frames). */
  const paper = (g, u, x = 0) => {
    if (!sheets.has('fibres')) {
      const c = sheet('fibres', 540, 960)
      const p = c.getContext('2d')
      const px = p.createImageData(540, 960)
      for (let i = 0; i < 540 * 960; i++) {
        const v = hash(i * 0.37) + hash(Math.floor(i / 3) * 1.91) * 0.6 + hash(Math.floor((i % 540) / 5) + Math.floor(i / 540 / 4) * 211) * 0.5
        px.data.set([96, 78, 50, Math.max(0, v - 1.15) * 44], i * 4)
      }
      p.putImageData(px, 0, 0)
    }
    g.fillStyle = C.paper
    g.fillRect(-W, -H, W * 3, H * 3)
    const from = (((-x * W) % W) + W) % W
    for (const q of [from - W, from]) g.drawImage(sheets.get('fibres'), q, 0, W, H)
    const light = g.createLinearGradient(0, 0, W, H * 0.9)
    light.addColorStop(0, 'rgba(255,244,214,0.75)')
    light.addColorStop(0.5, 'rgba(255,244,214,0.1)')
    light.addColorStop(1, 'rgba(120,96,58,0.2)')
    g.fillStyle = light
    g.fillRect(0, 0, W, H)
    // two panes of morning, soft at their edges
    g.save()
    g.filter = `blur(${S * 0.022 * scale}px)`
    g.fillStyle = 'rgba(255,250,232,0.62)'
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const [a, b] = [W * (0.06 + i * 0.27) + u * S * 0.003, H * (0.3 + j * 0.19) + i * S * 0.07]
      g.beginPath()
      g.moveTo(a, b)
      g.lineTo(a + W * 0.24, b + S * 0.062)
      g.lineTo(a + W * 0.32, b + H * 0.17 + S * 0.062)
      g.lineTo(a + W * 0.08, b + H * 0.17)
      g.fill()
    }
    g.restore()
  }
  /**
   * All goes but one place: the room gets soft and pale paper spreads from [x, y] (of the Frame) until there is nothing else. k: how far it is.
   * back: the other way, the room comes through the paper from there. draw: the room. What stands on the paper is drawn after it.
   */
  const spread = (g, u, k, [x, y], draw, { back = false, far = 0 } = {}) => {
    if (dry) return
    if (back ? k <= 0 : k >= 1) return paper(g, u, far)
    if (back ? k >= 1 : k <= 0) return draw(g)
    const lay = (name, paint) => {
      const c = sheet(name)
      const p = c.getContext('2d')
      p.setTransform(1, 0, 0, 1, 0, 0)
      p.globalCompositeOperation = 'source-over'
      p.clearRect(0, 0, c.width, c.height)
      p.setTransform(scale, 0, 0, scale, 0, 0)
      paint(p)
      return p
    }
    const under = lay('under', (p) => (back ? paper(p, u, far) : draw(p)))
    const soft = back ? 0 : S * 0.03 * smooth(k * 1.6)
    g.save()
    if (soft > 0.5) g.filter = `blur(${soft * scale}px)`
    const m = soft * 2.5
    g.drawImage(under.canvas, -m, -m, W + m * 2, H + m * 2)
    g.restore()
    const over = lay('over', (p) => (back ? draw(p) : paper(p, u, far)))
    const r = S * 2.7 * k
    const hole = over.createRadialGradient(x * W, y * H, 0, x * W, y * H, Math.max(1, r))
    for (const [at, a] of [[0, 1], [0.42, 1], [0.62, 0.72], [0.82, 0.24], [1, 0]]) hole.addColorStop(at, `rgba(0,0,0,${a * clamp(k * 5)})`)
    over.globalCompositeOperation = 'destination-in'
    over.fillStyle = hole
    over.fillRect(-W, -H, W * 3, H * 3)
    g.drawImage(over.canvas, 0, 0, W, H)
  }

  // ---- what is said ----
  const wide = (text, px) => {
    main.save()
    main.font = `100px '${FACE}'`
    main.letterSpacing = '-1.5px'
    const w = main.measureText(text).width / 100
    main.restore()
    return w * px
  }
  /** The line in its pale pill. times: when each word is said; until then it is only there. It comes and goes slowly, by itself. */
  const pill = (g, u, part, times) => {
    if (dry || part.on === false || u < part.from) return
    const end = part.to ?? 1e9
    const k = Math.min(smooth((u - part.from) / 0.35), 1 - smooth((u - end + 0.3) / 0.3))
    if (k <= 0) return
    const pad = part.size * 0.62
    const px = Math.min(part.size, (part.w - pad * 2) / wide(part.text, 1))
    const w = wide(part.text, px) + pad * 2
    const h = px * 1.95
    const y = part.y + (1 - k) * S * 0.012
    g.save()
    g.globalAlpha *= k
    g.shadowColor = 'rgba(60,42,14,0.26)'
    g.shadowBlur = S * 0.035 * scale
    g.shadowOffsetY = S * 0.01 * scale
    g.fillStyle = C.pill
    g.beginPath()
    g.roundRect(part.x, y, w, h, h / 2)
    g.fill()
    g.shadowColor = 'transparent'
    g.font = `${px}px '${FACE}'`
    g.letterSpacing = `${-px * 0.015}px`
    let x = part.x + pad
    part.text.split(' ').forEach((word, i) => {
      g.fillStyle = blend(C.soon, part.color, smooth((u - (times?.[i] ?? part.from) + 0.04) / 0.18))
      g.fillText(word, x, y + h / 2 + px * 0.34)
      x += wide(`${word} `, px)
    })
    g.restore()
  }
  /** Everything, seen by a camera that is never quite still and never in a hurry. */
  const scene = (g, u, { zoom = 1, at = [0.5, 0.5] }, draw) => {
    camera(g, { x: Math.sin(u * 0.6) * S * 0.002, y: Math.cos(u * 0.5) * S * 0.002, zoom: zoom * 1.006 }, draw, [W * at[0], H * at[1]])
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    ready: fonts, page, film, C, RAD, THINGS, pics, clamp, mix, smooth, out, into, hash, spring, during, glide, camera, put, shadow, room, thing, paper, spread, pill, scene, speaker, still, mark,
    get dry() { return dry }, get now() { return now },
  }
  return motion
})()
