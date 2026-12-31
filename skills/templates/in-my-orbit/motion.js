// The motion helper of this Style. A Scene loads it after kc-parts.js and kape.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. Fonts and pictures are found beside this file.
//
//   motion.speaker(null)                        KAPE speaks, or: motion.speaker(kcVideo('../speaker.mp4')) for a Video file
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 20 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  const FACE = 'Orbit Wide'
  const font = new FontFace(FACE, `url("${new URL('fonts/unbounded.woff2', here).href}")`, { weight: '200 900' })
  document.fonts.add(font)
  const fonts = font.load()
  const C = { band: '#f6e8c9', ink: '#1a1410', brass: '#d99a3c', red: '#d8321f', star: '#fff3cf' }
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
    const n = far < 3 * scale ? 1 : Math.round(clamp(far / (5 * scale), 4, 20))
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
  /** Eased 0 to 1 between two moments. */
  const during = (u, from, to) => smooth((u - from) / (to - from))
  /** How far something has turned at u, in degrees. speeds: [[from when, degrees per second], ...]; each new speed is reached in `soft` s. */
  const turned = (u, speeds, start = 0, soft = 0.35) =>
    speeds.reduce((sum, [at, speed], i) => {
      const step = speed - (i ? speeds[i - 1][1] : 0)
      const s = u - at
      if (!i) return sum + speed * s
      return s <= 0 ? sum : sum + step * (s < soft ? (s * s) / (2 * soft) : s - soft / 2)
    }, start)

  let cut = false // the speaker's video has a clear ground
  /** Things and the ring can go behind the speaker. A plain video has no behind: there only the front half of every orbit is seen. */
  const round = () => !live || cut

  // ---- the orbit ----
  // 90 degrees is right in front of the speaker, 270 right behind; things in front go from right to left.
  const ORBIT = { x: 0.455, y: 0.135, tilt: -5 } // the ring, of S, in the wide shot
  const PATH = { x: 0.485, y: 0.27, tilt: -8 } // the things: a wider way round, so in front they pass under the words
  const WIDER = 1.42 // for a plain video: the orbit leaves the picture at both sides
  const spot = (mid, deg, k = 1) => {
    const [a, wide] = [deg * RAD, round() ? 1 : WIDER]
    const [x, y] = [Math.cos(a) * PATH.x * S * k * mid.near * wide, (Math.sin(a) * PATH.y + 0.035) * S * k * mid.near]
    return { x: mid.x + x, y: mid.y + y + x * Math.tan(PATH.tilt * RAD), deep: Math.sin(a) }
  }

  // ---- the ring with the words ----
  const face = (px) => `800 ${px}px '${FACE}'`
  const wide = (text, px) => {
    main.save()
    main.font = `800 100px '${FACE}'`
    const w = main.measureText(text).width / 100
    main.restore()
    return w * px
  }
  /**
   * What is said runs along a ring round the speaker: each word is in front at the moment it is said, the next ones come from the right.
   * parts: the type Parts of the Scene, one after the other; the middle of a Part's box is where its words stop in front.
   * times[id]: when each word is said, in Scene time; none: 0.26 apart. half: 'back' before the speaker is drawn, 'front' after.
   * mid: from motion.scene. band: how high the ring is without words, of S. spin: degrees the ring itself has turned.
   */
  const ring_ = (g, u, half, mid, parts, { times = {}, band = 0.07, spin = 0, jolt = 0 } = {}) => {
    if (half === 'back' && !round()) return
    const said = parts.filter((p) => p && p.on !== false && u >= p.from && (p.to === undefined || u < p.to))
    const part = said.at(-1)
    // the ring is as high as its words
    let high = band * S
    const x0 = mid.x
    let y0 = mid.y + ORBIT.y * S * 0.94 * mid.near
    for (const p of parts) if (p) {
      const k = p.on === false ? 0 : spring(u - p.from + 0.05, 260, 24) * (p.to === undefined ? 1 : 1 - during(u, p.to - 0.1, p.to + 0.16))
      high = mix(high, p.size * 1.62, k)
      y0 = mix(y0, p.y + p.h / 2 + mid.dy - (p.x + p.w / 2 - x0) * Math.tan(ORBIT.tilt * RAD), k)
    }
    const RX = ORBIT.x * 0.92 * S * mid.near * (round() ? 1 : WIDER)
    const RY = ORBIT.y * 0.94 * S * mid.near
    const lean = Math.tan((ORBIT.tilt + jolt) * RAD)
    const at = (a) => [x0 + Math.cos(a) * RX, y0 - RY + Math.sin(a) * RY + Math.cos(a) * RX * lean]
    if (dry) mark(g, ...at((90 + spin * 0.2) * RAD))
    const [a0, a1] = half === 'back' ? [Math.PI, Math.PI * 2] : [0, Math.PI]
    const N = 40
    const rim = (off) => {
      for (let i = 0; i <= N; i++) { const [x, y] = at(mix(a0, a1, i / N)); g.lineTo(x, y + off) }
    }
    const strip = (from, to, fill) => {
      g.fillStyle = fill
      g.beginPath()
      rim(from)
      for (let i = N; i >= 0; i--) { const [x, y] = at(mix(a0, a1, i / N)); g.lineTo(x, y + to) }
      g.fill()
    }
    const side = g.createLinearGradient(x0 - RX, 0, x0 + RX, 0)
    const tones = half === 'back' ? ['#2b241b', '#4b4436', '#5a5240', '#3e382c', '#231d16'] : ['#6d5b43', '#e4cfa6', C.band, '#e9d5ad', '#5d4c38']
    ;[0, 0.17, 0.46, 0.8, 1].forEach((k, i) => side.addColorStop(k, tones[i]))
    if (!dry) {
      if (half === 'front') {
        // its shadow falls on the chest
        g.save()
        g.filter = `blur(${S * 0.016 * scale}px)`
        strip(high * 0.2, high * 0.78, 'rgba(10,8,14,0.5)')
        g.restore()
      }
      strip(-high / 2, high / 2, side)
      const brass = g.createLinearGradient(x0 - RX, 0, x0 + RX, 0)
      const metal = half === 'back' ? ['#2a1a08', '#5a3c14', '#2a1a08'] : ['#5b3a12', '#ffd58a', '#c98a30', '#f0bd66', '#4d300e']
      metal.forEach((c, i) => brass.addColorStop(i / (metal.length - 1), c))
      strip(-high / 2 - S * 0.007, -high / 2 + S * 0.004, brass)
      strip(high / 2 - S * 0.004, high / 2 + S * 0.007, brass)
    }
    // the marks of a setting circle: they show that it turns
    const words = part ? lineOf(u, part, times[part.id], Math.asin(clamp((part.x + part.w / 2 - x0) / RX, -0.9, 0.9)) * RX) : null
    const run = words ? words.pos / RX : 0
    if (!dry) {
      const step = 5 * RAD
      for (let i = 0; i < 72; i++) {
        const a = (((i * step - (spin * RAD) + (words ? run : 0)) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
        if (a < a0 || a > a1 || Math.abs(Math.sin(a)) < 0.06) continue
        const [x, y] = at(a)
        g.fillStyle = half === 'back' ? 'rgba(10,8,6,0.6)' : `rgba(70,48,24,${0.85 * Math.abs(Math.sin(a))})`
        const long = i % 6 ? 0.012 : 0.02
        g.fillRect(x - S * 0.0013, y + high / 2 - S * (0.005 + long), S * 0.0026 * Math.max(0.4, Math.abs(Math.sin(a))), S * long)
      }
    }
    if (!part) return
    const px = part.size
    for (const w of words.list) {
      let x = w.x
      for (const char of w.word) {
        const cw = wide(char, px)
        const a = Math.PI / 2 - (x + cw / 2 - words.pos) / RX // to the right of the middle is a smaller angle
        x += cw
        if (a < -Math.PI / 2 || a > Math.PI * 1.5) continue
        const [sin, cos] = [Math.sin(a), Math.cos(a)]
        if (half === 'back' ? sin >= -0.05 : sin <= 0.05) continue
        const [px0, py0] = at(a)
        if (dry) { if (Math.abs(sin) > 0.5) mark(g, px0, py0); continue }
        g.save()
        g.transform(sin, (-RY * cos + RX * lean * sin) / RX, 0, 1, px0, py0 + px * 0.27)
        g.font = face(px)
        g.textAlign = 'center'
        g.fillStyle = part.color
        g.globalAlpha *= half === 'back' ? 0.55 : mix(0.3, 1, w.said) * smooth((sin - 0.05) / 0.3)
        g.fillText(char, 0, 0)
        g.restore()
      }
    }
  }
  const GO = 0.2
  /** Where each word of a line is along the ring, and which place of it is in front at u. */
  const lineOf = (u, part, times, aside = 0) => {
    const px = part.size
    const gap = wide('n', px) * 0.62
    let x = 0
    const list = part.text.split(' ').map((word, i) => {
      const w = wide(word, px)
      const t = times?.[i] !== undefined ? times[i] + part.from - times[0] : part.from + i * 0.26
      const it = { word, x, mid: x + w / 2, t, said: smooth((u - t + 0.06) / 0.1) }
      x += w + gap
      return it
    })
    // what fits in front stands still there as one group; the ring turns on when the next group begins
    const groups = []
    for (const w of list) {
      const last = groups.at(-1)
      if (last && w.x + (w.mid - w.x) * 2 - last.x <= part.w * 1.04) (last.end = 2 * w.mid - w.x), (last.mid = (last.x + last.end) / 2)
      else groups.push({ x: w.x, end: 2 * w.mid - w.x, mid: w.mid, t: w.t })
    }
    let pos = groups[0].mid - px * 3.4 * (1 - (part.ease === undefined || part.ease === 'settle' ? spring(u - part.from + 0.08, 210, 21) : enter({ ...part, from: part.from - 0.08 }, u)))
    groups.forEach((it, i) => {
      if (i) pos += (it.mid - groups[i - 1].mid) * spring(u - it.t + 0.16, 230, 23)
    })
    if (part.to !== undefined) pos += into((u - part.to + GO) / GO, 2) * px * 9
    return { list, pos: pos - aside }
  }

  // ---- the things ----
  const VIEWS = 16
  const pics = {}
  const picture = (name) => {
    const i = (pics[name] = new Image())
    i.src = new URL(`things/${name}.webp`, here).href
    return i.decode()
  }
  const THINGS = ['plant', 'mail', 'weight', 'gift', 'books', 'phone', 'clock']
  /** One thing: x, y its middle, size of its box, view 0 to 1 (seen from the left to seen from the right), r in degrees. */
  const thing = (g, name, x, y, size, { view = 0.5, r = 0, dim = 0, sx = 1, sy = 1 } = {}) => {
    if (dry) return mark(g, x, y)
    const p = pics[name]
    const c = p.height
    const n = Math.round(clamp(view) * (VIEWS - 1))
    put(g, x, y, r, sx, sy, () => {
      g.drawImage(p, n * c, 0, c, c, -size / 2, -size / 2, size, size)
      if (dim > 0) (g.globalAlpha *= dim), g.drawImage(shade(name), n * c, 0, c, c, -size / 2, -size / 2, size, size)
    })
  }
  /** The same pictures in the dark blue of the dome: what is far behind has less light. */
  const shade = (name) => {
    if (!sheets.has(`dark-${name}`)) {
      const p = pics[name]
      const c = sheet(`dark-${name}`, p.width, p.height).getContext('2d')
      c.drawImage(p, 0, 0)
      c.globalCompositeOperation = 'source-in'
      c.fillStyle = '#0a1a1c'
      c.fillRect(0, 0, p.width, p.height)
    }
    return sheets.get(`dark-${name}`)
  }
  const SIZE = 0.215 // of S, at the sides of the orbit
  /**
   * Everything that circles. list: [{ name, at: degrees when nothing has turned yet, from: joins at this moment (thrown in from outside), front: [when, until when],
   * up: k (then it becomes star k), r(s), dy(s), sx(s), sy(s): what is done with it while in front, size }]. turn: degrees the orbit has turned.
   * jolt: [[when, how hard], ...]. half: 'back' or 'front'.
   */
  const things = (g, u, half, mid, list, { turn = 0, jolt = [], stage = [0.46, 0.715], big = 0.4 } = {}) => {
    const now_ = list.map((it, i) => {
      const deg = it.at + turn
      const o = spot(mid, deg, 1.06)
      const bob = Math.sin(u * 1.7 + i * 2.1) * S * 0.012
      const kick = jolt.reduce((sum, [t, hard]) => sum + ring(u - t - i * 0.012, 15, 4) * hard, 0)
      let [x, y, size, deep, r] = [o.x, o.y + bob - Math.abs(kick) * S * 0.12, SIZE * S * mid.near * (1 + 0.27 * o.deep) * (it.scale ?? 1), o.deep, Math.sin(u * 1.3 + i) * 7 + kick * 60 * (i % 2 ? 1 : -1)]
      let view = 0.5 + 0.5 * Math.sin(u * 1.1 + i * 1.9)
      if (it.from !== undefined) {
        const k = spring(u - it.from, 60, 12)
        if (u < it.from) return null
        const far = [mid.x + (i % 2 ? 1 : -1) * S * 0.95, mid.y - S * (0.75 - 0.2 * (i % 3))]
        ;[x, y] = [mix(far[0], x, k), mix(far[1], y, k)]
        r += (1 - k) * 160
      }
      let [sx, sy, front] = [1, 1, 0]
      if (it.front && u > it.front[0]) {
        const s = u - it.front[0]
        front = clamp(spring(s, 130, 17), 0, 1.06)
        const goal = [stage[0] * W + mid.dx, stage[1] * H + mid.dy]
        // it comes round the side of the speaker, never through them
        const swing = Math.sin(clamp(front) * Math.PI) * S * 0.16
        ;[x, y] = [mix(x, goal[0], front) + swing * (Math.cos(deg * RAD) < 0 ? -1 : 1), mix(y, goal[1], front)]
        size = mix(size, (it.big ?? big) * S, front)
        deep = mix(deep, 1.5, clamp(front * 2))
        r = mix(r, it.r?.(s) ?? 0, front)
        y += (it.dy?.(s) ?? 0) * S
        ;[sx, sy] = [it.sx?.(s) ?? 1, it.sy?.(s) ?? 1]
        view = mix(view, 0.5 + 0.22 * Math.sin(s * 2.2), clamp(front))
        const go = u - it.front[1]
        if (go > 0) {
          if (it.up === undefined) {
            // back into its orbit
            const k = smooth(go / 0.6)
            ;[x, y, size, deep, r] = [mix(x, o.x, k), mix(y, o.y, k), mix(size, SIZE * S * mid.near * (1 + 0.27 * o.deep), k), mix(1.5, o.deep, k), r * (1 - k)]
          } else {
            const k = go / UP
            if (k >= 1) return null
            const q = into(k, 2.4)
            const to = star(it.up)
            ;[x, y, size] = [mix(x, to[0], q) + Math.sin(k * Math.PI) * S * 0.2 * (it.up % 2 ? 1 : -1) * (round() ? 1 : 0.8), mix(y, to[1], q), mix(size, S * 0.03, into(k, 1.6))]
            r += k * k * 420
          }
        }
      }
      return { ...it, x, y, size, deep, r, view, sx, sy }
    })
    for (const t of now_.filter(Boolean).sort((a, b) => a.deep - b.deep)) {
      if (half === 'back' ? t.deep >= 0 : t.deep < 0) continue
      if (half === 'back' && !round()) continue
      if (t.deep > 0.3 && t.y > mid.y - S * 0.1) shadow(g, t.x + S * 0.015, t.y + t.size * 0.3, t.size * 1.02, t.size * 0.9, 0.4 * clamp(t.deep), '8,8,16')
      const out = round() ? 0 : smooth((0.12 - t.deep) / 0.12)
      if (out < 1) thing(g, t.name, t.x, t.y, t.size, { view: t.view, r: t.r, sx: t.sx, sy: t.sy, dim: clamp(0.18 - t.deep * 0.42) })
    }
  }

  // ---- the stars: what is done hangs over the head, and in the end it is a face ----
  const UP = 0.42 // s from the front to its place among the stars
  const STARS = [[0.372, 0.066], [0.628, 0.066], [0.285, 0.118], [0.415, 0.148], [0.585, 0.148], [0.715, 0.118]] // of W and H: two eyes, four for the smile
  const star = (k) => [STARS[k][0] * W, STARS[k][1] * H]
  /** list: [[k, since when, 1 when it is a flash of its own], ...]; join: 0 to 1, how far the line of the smile is drawn; wink: when one eye shuts. */
  const stars = (g, u, list, { join = 0, wink = Infinity } = {}) => {
    if (dry) return
    if (join > 0) {
      g.save()
      g.strokeStyle = 'rgba(255,243,207,0.75)'
      g.lineWidth = S * 0.004
      g.lineJoin = g.lineCap = 'round'
      const pts = [2, 3, 4, 5].map(star)
      const all = 3 * join
      g.beginPath()
      g.moveTo(...pts[0])
      for (let i = 0; i < 3; i++) if (all > i) { const k = Math.min(1, all - i); g.lineTo(mix(pts[i][0], pts[i + 1][0], k), mix(pts[i][1], pts[i + 1][1], k)) }
      g.stroke()
      g.restore()
    }
    for (const [k, at] of list) {
      const s = u - at
      if (s < 0) continue
      const [x, y] = star(k)
      const flash = Math.exp(-s * 6)
      const r = S * (0.028 + 0.005 * Math.sin(u * 3 + k * 2) + 0.05 * flash)
      const shut = k === 1 ? 1 - 0.9 * Math.max(0, 1 - Math.abs(u - wink - 0.16) / 0.16) : 1
      shadow(g, x, y, r * 7, r * 7 * shut, 0.5 + 0.5 * flash, '255,226,160')
      put(g, x, y, s < 1 ? (1 - out(s, 3)) * 120 : 0, 1, shut, () => {
        g.fillStyle = C.star
        g.beginPath()
        for (let i = 0; i < 8; i++) { const [a, q] = [(i * Math.PI) / 4, i % 2 ? 0.36 : 1.25]; g.lineTo(Math.cos(a) * r * q, Math.sin(a) * r * q) }
        g.fill()
      })
    }
  }

  // ---- who speaks ----
  /** cut: true for a video with a clear ground (a .webm with alpha): then the dome is round the person, and the orbit goes behind the head. */
  const speaker = (video, asked = {}) => {
    live = video
    cut = Boolean(asked.cut)
    return (motion.ready = Promise.all([fonts, video ? video.ready : kape.ready, picture('dome'), ...THINGS.map(picture)]))
  }
  /** The light on KAPE: lamps low on both sides, the night from above. warm: 0 to 1, a call from someone one loves. */
  const light = (warm = 0) => {
    const w = Math.round(warm * 20) / 20
    return {
      fill: [mix(0.6, 0.74, w), mix(0.6, 0.6, w), mix(0.62, 0.48, w)],
      lift: [0.012, 0.024, 0.026],
      lamps: [
        { x: -1.25, y: -1.5, z: 0.5, soft: 0.15, color: [mix(0.6, 0.35, w), mix(0.95, 0.5, w), mix(1.05, 0.55, w)] },
        { x: 1.5, y: 0.5, z: 0.2, soft: 0.1, color: [mix(1.7, 2.1, w), mix(0.92, 1.1, w), mix(0.36, 0.42, w)] },
        { x: -1.6, y: 0.8, z: 0.15, soft: 0.1, color: [0.9, 0.46, 0.17] },
        { x: 0.1, y: 0.5, z: 1.9, soft: 0.3, color: [0.62, 0.55, 0.45] },
      ],
    }
  }
  /**
   * The dome, the speaker, and what goes round them. The speaker Part's box is the head and chest in the wide shot (view.pix 4); view: { pix, x, y }: a nearer
   * shot is a cut to pix 5, moved by x, y (parts of S). push: how much nearer the camera is, at: the spot it goes to, in parts of W and H. roll: degrees.
   * hits: [[when, how hard], ...]. behind(g, mid) and front(g, mid) draw things, ring and stars; sky(g, mid) what hangs in the dome.
   */
  const scene = (g, u, part, { view = {}, act = {}, push = 0, at = [0.5, 0.42], roll = 0, hits = [], warm = 0, sky, behind, front }) => {
    const { pix: art = 4, x: vx = 0, y: vy = 0 } = view
    const pix = art * (S / 1080)
    const near = art / 4
    const eye = [Math.round(part.x + part.w / 2 + vx * S), Math.round(part.y + 112 * pix + vy * S)]
    const mid = { x: eye[0], y: eye[1] + S * 0.12 * near, near, dx: 0, dy: 0 }
    const all = { ...act, pix, x: eye[0], y: eye[1], light: light(warm) }
    const breath = [Math.sin(u * 0.8) * S * 0.003, Math.sin(u * 1.1 + 1) * S * 0.003]
    const cam = shake(u, hits)
    camera(g, { x: cam.x + breath[0], y: cam.y + breath[1], r: cam.r * 0.6 + roll, zoom: cam.zoom * (1.012 + Math.abs(roll) * 0.022) * (1 + push) }, () => {
      const film = () => {
        const f = live.frame
        const [w, h] = [f.videoWidth || f.width, f.videoHeight || f.height]
        const q = Math.max(W / w, H / h) * (part.zoom ?? 1) * near
        g.drawImage(f, W / 2 + (part.shiftX ?? 0) - (w * q) / 2, H * 0.4 + (part.shiftY ?? 0) - h * q * 0.4, w * q, h * q)
      }
      if (dry) mark(g, ...eye)
      else if (!round()) {
        film()
        const v = g.createLinearGradient(0, 0, 0, H * 0.3)
        v.addColorStop(0, 'rgba(6,18,20,0.62)')
        v.addColorStop(1, 'rgba(6,18,20,0)')
        g.fillStyle = v
        g.fillRect(-W, -H, W * 3, H * 1.3)
      } else {
        // the dome is far away: it moves less than the speaker when the camera does
        const p = pics.dome
        const z = 1.1 * mix(1, near, 0.45) * (1 - push * 0.45)
        const [bw, bh] = [W * z, (W * z * p.height) / p.width]
        g.imageSmoothingQuality = 'high'
        g.drawImage(p, W / 2 - bw / 2 - breath[0] * 2, H / 2 - bh / 2 - breath[1] * 2, bw, bh)
        if (warm > 0) shadow(g, W * 0.5, H * 0.45, W * 2, H * 1.1, 0.34 * warm, '255,140,60')
        shadow(g, eye[0], eye[1] + 40 * pix, 330 * pix, 420 * pix, 0.4, '4,10,12')
      }
      sky?.(g, mid)
      behind?.(g, mid)
      if (!dry && live && cut) film()
      else if (!dry && !live) kape.draw(g, now, all)
      front?.(g, mid)
      if (!dry) {
        const v = g.createRadialGradient(W / 2, H * 0.44, S * 0.55, W / 2, H * 0.47, H * 0.66)
        v.addColorStop(0, 'rgba(3,9,11,0)')
        v.addColorStop(1, 'rgba(3,9,11,0.6)')
        g.fillStyle = v
        g.fillRect(-W, -H, W * 3, H * 3)
      }
    }, [at[0] * W, at[1] * H])
    return all
  }
  /** Drops that fall from y0 to y1 between two moments. */
  const water = (g, u, from, to, x, y0, y1, w) => {
    if (dry || u < from || u > to + 0.6) return
    for (let i = 0; i < 26; i++) {
      const t = mix(from, to, i / 26)
      const s = u - t
      const y = y0 + S * 0.3 * s + 0.5 * S * 7 * s * s
      if (s < 0 || y > y1) continue
      g.fillStyle = i % 3 ? '#7fd0ee' : '#d9f5ff'
      g.beginPath()
      g.ellipse(x + (hash(i * 3.3) - 0.5) * w, y, S * 0.005, S * (0.008 + 0.006 * clamp(s * 5)), 0, 0, 7)
      g.fill()
    }
  }
  /** Lines round something that rings, shakes or lands: x, y, from how far, s seconds after. */
  const clang = (g, u, at, x, y, r, n = 9, color = C.star) => {
    const s = u - at
    if (dry || s <= 0 || s > 0.34) return
    const [a, b] = [r * mix(0.85, 1.5, out(s / 0.24)), r * mix(0.95, 1.62, out(s / 0.34, 2))]
    g.save()
    g.strokeStyle = color
    g.lineWidth = S * 0.0085 * (1 - s / 0.4)
    g.lineCap = 'round'
    for (let i = 0; i < n; i++) {
      const q = (i / n) * Math.PI * 2 + at
      g.beginPath()
      g.moveTo(x + Math.cos(q) * Math.min(a, b), y + Math.sin(q) * Math.min(a, b))
      g.lineTo(x + Math.cos(q) * b, y + Math.sin(q) * b)
      g.stroke()
    }
    g.restore()
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    ready: fonts, page, film, C, RAD, UP, ORBIT, clamp, mix, smooth, out, into, hash, spring, knock: ring, during, turned, shake, camera, put, shadow, wide, ring: ring_, thing, things, star, stars, speaker, light, scene, water, clang, still, mark, sheet, round, spot,
    get dry() { return dry }, get now() { return now },
  }
  return motion
})()
