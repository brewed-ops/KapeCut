// The motion helper of this Style. A Scene loads it after kc-parts.js and kape.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. The fonts are found beside this file.
//
//   motion.speaker(null)                        KAPE speaks, or: motion.speaker(kcVideo('../speaker.mp4')) for a Video file
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 18 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  // one family, three hands: 100 is written, 400 is printed, 700 is the comic
  const [PEN, PRESS, COMIC] = [100, 400, 700]
  const faces = [['nycd', PEN], ['rozha', PRESS], ['bangers', COMIC]].map(([file, weight]) => new FontFace('Ink Type', `url("${new URL(`fonts/${file}.woff2`, here).href}")`, { weight: String(weight) }))
  faces.forEach((f) => document.fonts.add(f))
  const C = { paper: '#efe5cf', ink: '#1d130c', blue: '#1d3f73', cream: '#f6ecd6', lamp: '#eda63f', night: '#1b110a' }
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
    const n = far < 3 * scale ? 1 : Math.round(clamp(far / (8 * scale), 3, 18))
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

  /** A soft shadow on the ground, w wide, k dark. */
  const shadow = (g, x, y, w, h, k, color = '11,13,24') => {
    if (dry || k <= 0) return
    put(g, x, y, 0, w / 2, h / 2, () => {
      const soft = g.createRadialGradient(0, 0, 0, 0, 0, 1)
      for (const [at, a] of [[0, 1], [0.35, 0.72], [0.65, 0.28], [0.85, 0.07], [1, 0]]) soft.addColorStop(at, `rgba(${color},${a * k})`)
      g.fillStyle = soft
      g.fillRect(-1, -1, 2, 2)
    })
  }

  // ---- words ----
  const TIGHT = -0.012
  const setFont = (g, px, weight = 600) => ((g.font = `${weight} ${px}px 'Ink Type'`), (g.letterSpacing = `${TIGHT * px}px`))
  const wide = (text, px, weight = 600) => {
    main.save()
    setFont(main, 100, weight)
    const w = main.measureText(text).width / 100 - TIGHT
    main.restore()
    return w * px
  }
  /** The size that fits a line in its box. */
  const fit = (part, weight = 600) => Math.min(part.size, part.w / wide(part.text, 1, weight))
  const LOW = 0.78 // the baseline, down the box of a line
  const text = (g, words, x, y, px, color, weight = 600, align = 'left') => {
    if (dry) return mark(g, x, y)
    setFont(g, px, weight)
    g.fillStyle = color
    g.textAlign = align
    g.fillText(words, x, y)
    g.textAlign = 'left'
  }
  /** Where each letter of a line stands: [{ char, x, w }], from its left edge. */
  const letters = (words, px, weight = 600) => [...words].map((char, i) => ({ char, x: i ? wide(words.slice(0, i), px, weight) + TIGHT * px : 0, w: wide(char, px, weight) }))

  // ---- pictures ----
  const art = {}
  const PICTURES = ['loft', 'bench', 'page', 'cork']
  const loadArt = () => Promise.all(PICTURES.map((name) => ((art[name] = new Image()), (art[name].src = new URL(`pictures/${name}.webp`, here).href), art[name].decode())))
  const speaker = (video) => {
    live = video
    return (motion.ready = Promise.all([...faces.map((f) => f.load()), kape.ready, video?.ready, loadArt()]))
  }

  // ---- the line of ink ----
  /** A smooth way through points: [{ x, y, at }], at: how far along, in px. */
  const way = (points) => {
    const all = []
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]]
      const n = Math.max(4, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 7))
      for (let j = 0; j < n; j++) {
        const t = j / n
        const f = (q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3)
        all.push({ x: f(0), y: f(1), at: 0 })
      }
    }
    all.push({ x: points.at(-1)[0], y: points.at(-1)[1], at: 0 })
    for (let i = 1; i < all.length; i++) all[i].at = all[i - 1].at + Math.hypot(all[i].x - all[i - 1].x, all[i].y - all[i - 1].y)
    return all
  }
  /** Where the line is, a share (0 to 1) of its way. */
  const spot = (path, share) => {
    const d = clamp(share) * path.at(-1).at
    let i = path.findIndex((p) => p.at >= d)
    if (i < 1) i = 1
    const [a, b] = [path[i - 1], path[i]]
    const k = (d - a.at) / (b.at - a.at || 1)
    return [mix(a.x, b.x, k), mix(a.y, b.y, k), Math.atan2(b.y - a.y, b.x - a.x)]
  }
  /**
   * The line, drawn from one share of its way to another: thick where the pen goes slowly, thin where it is fast, its ends pointed.
   * alive: a moment; it breathes like smoke by a few px, more towards its free end.
   */
  const ink = (g, path, to, thick, { from = 0, color = C.ink, alive, sway = 9 } = {}) => {
    if (dry || to <= from) return
    const long = path.at(-1).at
    const [a, b] = [from * long, Math.min(1, to) * long]
    const pts = path.filter((p) => p.at >= a && p.at <= b)
    const [ex, ey] = spot(path, to)
    pts.push({ x: ex, y: ey, at: b })
    if (pts.length < 3) return
    const sides = [[], []]
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]
      const [q, r] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]]
      const l = Math.hypot(r.x - q.x, r.y - q.y) || 1
      const [nx, ny] = [-(r.y - q.y) / l, (r.x - q.x) / l]
      // the pen: down strokes press, up strokes are light
      const press = 0.62 + 0.38 * clamp((r.y - q.y) / l) + 0.13 * Math.sin(p.at * 0.021) + 0.06 * Math.sin(p.at * 0.09)
      const ends = Math.min(1, (p.at - a) / (thick * 5) + (from > 0 ? 0.1 : 0.25), (b - p.at) / (thick * 2.6) + 0.12)
      const w = (thick / 2) * press * ends
      const o = alive === undefined ? 0 : sway * Math.sin(p.at * 0.012 - alive * 3.1) * clamp(p.at / 260)
      sides[0].push([p.x + nx * (w + o), p.y + ny * (w + o)])
      sides[1].push([p.x + nx * (o - w), p.y + ny * (o - w)])
    }
    g.fillStyle = color
    g.beginPath()
    ;[...sides[0], ...sides[1].reverse()].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    g.closePath()
    g.fill('nonzero')
  }
  // the letters of the line, in one stroke: x to the right, y down, 0 the line they stand on, 1 the height of an o
  const PENS = {
    c: [0.95, [0.78, -0.78], [0.52, -1], [0.2, -0.8], [0.08, -0.42], [0.24, -0.07], [0.55, 0.01], [0.86, -0.2]],
    o: [1.06, [0.55, -1], [0.2, -0.86], [0.06, -0.45], [0.22, -0.05], [0.52, 0], [0.8, -0.32], [0.8, -0.74], [0.56, -1], [0.62, -0.76], [0.96, -0.8]],
    f: [0.86, [0.3, -0.95], [0.6, -1.5], [0.7, -2.05], [0.52, -2.36], [0.32, -2], [0.27, -1], [0.27, 0.2], [0.3, 0.92], [0.48, 1.1], [0.6, 0.68], [0.42, 0.08], [0.74, -0.12]],
    e: [0.86, [0.14, -0.3], [0.5, -0.5], [0.7, -0.8], [0.5, -1.02], [0.22, -0.82], [0.1, -0.42], [0.28, -0.05], [0.58, 0.01], [0.88, -0.24]],
  }
  /** The points of a word written in one stroke, w wide, standing on y. */
  const written = (word, x, y, w) => {
    const long = [...word].reduce((sum, c) => sum + PENS[c][0], 0)
    const k = w / long
    let at = 0
    return [...word].flatMap((c) => {
      const pts = PENS[c].slice(1).map(([a, b]) => [x + (at + a + 0.12 * -b) * k, y + b * k])
      at += PENS[c][0]
      return pts
    })
  }

  // ---- words ----
  /** Pressed on the paper by the machine: it comes down in 2 Frames, too much ink at first, and jumps back a hair. shift: the second ink, off its place. */
  const press = (g, u, part, { weight = PRESS, shift, away = Infinity, turn = 0 } = {}) => {
    const s = u - part.from
    if (s < 0 || u >= away) return
    const px = fit(part, weight)
    const k = clamp(s / 0.07)
    const wet = Math.exp(-Math.max(0, s - 0.07) * 7)
    const big = mix(1.5, 1, k * k) * (1 + 0.03 * ring(s - 0.07, 32, 12))
    const w = wide(part.text, px, weight)
    put(g, part.x + w / 2, part.y + part.h / 2, turn, big, big, () => {
      if (dry) return mark(g, -w / 2, 0), mark(g, w / 2, 0)
      g.globalAlpha *= smooth(s / 0.045)
      if (shift) text(g, part.text, -w / 2 + px * 0.035, px * 0.36 + px * 0.028, px, shift, weight)
      text(g, part.text, -w / 2, px * 0.36, px, part.color, weight)
      if (wet > 0.04 && s > 0.07) {
        g.strokeStyle = part.color
        g.lineJoin = 'round'
        g.lineWidth = px * 0.05 * wet
        g.strokeText(part.text, -w / 2, px * 0.36)
      }
    })
  }
  /** Written by hand, from its first letter to its last, in takes seconds. */
  const write = (g, u, part, { takes = 0.5, turn = 0, away = Infinity, color = part.color } = {}) => {
    const s = u - part.from
    if (s < 0 || u >= away) return
    if (dry) return
    const px = fit(part, PEN)
    const w = wide(part.text, px, PEN)
    const k = clamp(s / takes)
    put(g, part.x, part.y + part.h / 2, turn, 1, 1, () => {
      g.save()
      if (k < 1) {
        // the edge of what is written leans like the hand
        const e = w * 1.04 * k
        g.beginPath()
        g.moveTo(-px, -px * 1.4)
        g.lineTo(e + px * 0.25, -px * 1.4)
        g.lineTo(e - px * 0.2, px * 1.4)
        g.lineTo(-px, px * 1.4)
        g.clip()
      }
      text(g, part.text, 0, px * 0.33, px, color, PEN)
      g.lineWidth = px * 0.022
      g.lineJoin = 'round'
      g.strokeStyle = color
      g.strokeText(part.text, 0, px * 0.33)
      g.restore()
    })
  }

  // ---- the loft of a printer, in the morning ----
  const SPOT = [470, 1030] // where its eyes are in the picture of the room
  /**
   * The room, the speaker and the bench. eyes: [x, y] in the picture; cam: { x, y, zoom, r } of the whole shot;
   * act: pose, say and blink as kape.draw takes them, pix; room: how far the room is shifted against it; behind(g): between the two.
   */
  const loft = (g, u, part, { eyes, act, cam = {}, room = [0, 0], step = 0, behind, front }) => {
    const hand = { x: S * 0.004 * Math.sin(u * 1.2) + S * 0.002 * Math.sin(u * 2.9), y: S * 0.004 * Math.sin(u * 1.6 + 1), r: 0.22 * Math.sin(u * 0.9) }
    camera(g, { x: (cam.x ?? 0) + hand.x, y: (cam.y ?? 0) + hand.y, r: (cam.r ?? 0) + hand.r, zoom: (cam.zoom ?? 1) * 1.02 }, () => {
      const [ex, ey] = eyes
      if (dry) return mark(g, ex, ey), mark(g, ex + S * 0.4, ey + S * 0.4), behind?.(g), front?.(g)
      g.imageSmoothingQuality = 'medium'
      if (live) {
        const f = live.frame
        const [w, h] = [f.videoWidth || f.width, f.videoHeight || f.height]
        const k = Math.max(W / w, H / h) * 1.06 * (part.zoom ?? 1)
        g.drawImage(f, W / 2 - (w * k) / 2 + (part.shiftX ?? 0), H / 2 - (h * k) / 2 + (part.shiftY ?? 0), w * k, h * k)
        behind?.(g)
        front?.(g)
        return
      }
      const z = (1.1 * S) / 1080
      const layer = (pic, near, up = 0) => g.drawImage(pic, W / 2 - 540 * z * 1.1 + room[0] + hand.x * near, H * 0.5 - SPOT[1] * z + room[1] + hand.y * near + up, 1296 * z, ((1296 * pic.height) / pic.width) * z)
      layer(art.loft, -0.7)
      behind?.(g)
      const pix = (act.pix * S) / 1080
      shadow(g, ex + 60 * pix, ey + 70 * pix, 300 * pix, 380 * pix, 0.4, '52,30,14')
      const snap = (v) => Math.round(v / pix) * pix
      kape.draw(g, now, {
        ...act, pix, x: snap(ex), y: snap(ey),
        // the sun is low at its left, the room gives its warm light back
        light: { shade: '#d8bd9c', top: [['#ffd9a0', 0.45]], edge: [['#fff0cf', 0.75, 1, 0], ['#ffdca0', 0.4, 2, 0], ['#ffe6bd', 0.45, 0, 1]] },
      })
      // bars of the window's shadow go over it, as over the wall
      layer(art.bench, 0.9, 30 * z + S * 0.9 * step)
      shadow(g, ex + S * 0.05, ey + (1370 - SPOT[1]) * z + S * 0.06, S * 0.75, S * 0.13, 0.42, '40,20,8')
      front?.(g)
      const low = g.createLinearGradient(0, H * 0.74, 0, H)
      low.addColorStop(0, 'rgba(30,16,6,0)')
      low.addColorStop(1, 'rgba(30,16,6,.5)')
      g.fillStyle = low
      g.fillRect(-W, H * 0.7, W * 3, H)
    })
  }

  // ---- paper ----
  /** Marks all over a sheet, for a camera that moves along it: one of them is always in the picture. */
  const marks9 = (g, x, y, w, h) => {
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 12; j++) mark(g, x + (w * i) / 8, y + (h * j) / 12)
  }
  /** A sheet of paper over all of w x h, tinted. */
  const paper = (g, x, y, w, h, tint) => {
    if (dry) return mark(g, x, y), mark(g, x + w, y + h)
    g.drawImage(art.page, x, y, w, h)
    if (!tint) return
    g.save()
    g.globalCompositeOperation = 'multiply'
    g.fillStyle = tint
    g.fillRect(x, y, w, h)
    g.restore()
  }
  /** Lines of small print in a column. Returns where the next line would stand. */
  const column = (g, words, x, y, w, px, color, until = Infinity) => {
    setFont(g, px, PRESS)
    g.fillStyle = color
    const all = words.split(' ')
    let line = ''
    let i = 0
    while (y < until) {
      const next = all[i++ % all.length]
      if (line && g.measureText(`${line} ${next}`).width > w) {
        const parts = line.split(' ')
        const gap = parts.length > 1 ? (w - parts.reduce((sum, p) => sum + g.measureText(p).width, 0)) / (parts.length - 1) : 0
        let at = x
        for (const p of parts) g.fillText(p, at, y), (at += g.measureText(p).width + gap)
        y += px * 1.32
        line = next
      } else line = line ? `${line} ${next}` : next
    }
    return y
  }
  /** Something still, drawn once and kept: w x h in px of the picture, at twice the fineness when sharp. */
  const kept = (name, w, h, draw, fine = 1) => {
    const k = scale * fine
    const had = sheets.has(name)
    const c = sheet(name, Math.ceil(w * k), Math.ceil(h * k))
    if (!had) {
      const p = c.getContext('2d')
      p.setTransform(k, 0, 0, k, 0, 0)
      const was = dry
      dry = false
      draw(p)
      dry = was
    }
    return c
  }

  /** A sheet on the drying line: it hangs from two pegs and moves in the draught. draw(g, w, h) prints on it. */
  const SHEET = { x: 34, y: 78, w: 560, h: 996 } // in 1080ths of S; the same shape as the picture
  const hang = (g, u, draw, { blow = 0, day = 1 } = {}) => {
    const k = S / 1080
    const [x, y, w, h] = [SHEET.x * k, SHEET.y * k, SHEET.w * k, SHEET.h * k]
    if (!dry) {
      g.strokeStyle = '#5a4128'
      g.lineWidth = 5 * k
      g.beginPath()
      g.moveTo(-W * 0.2, y - 16 * k)
      g.quadraticCurveTo(W * 0.4, y + 22 * k, W * 1.2, y - 40 * k)
      g.stroke()
    }
    put(g, x + w / 2, y, 0.7 * Math.sin(u * 1.5) + blow, 1, 1, () => {
      g.translate(-w / 2, 0)
      if (dry) return mark(g, 0, 0), mark(g, w, h), draw(g, w, h)
      g.save()
      g.shadowColor = 'rgba(40,20,6,.5)'
      g.shadowBlur = 50 * k * scale
      g.shadowOffsetX = 26 * k * scale
      g.shadowOffsetY = 30 * k * scale
      g.fillStyle = C.paper
      g.fillRect(0, 0, w, h)
      g.restore()
      g.drawImage(art.page, 0, 0, w, h)
      g.save()
      g.beginPath()
      g.rect(0, 0, w, h)
      g.clip()
      draw(g, w, h)
      // the light comes through the window's side of it; day: how much of it there is
      g.globalAlpha = day
      const l = g.createLinearGradient(0, 0, w, h * 0.3)
      l.addColorStop(0, 'rgba(255,226,170,.28)')
      l.addColorStop(0.5, 'rgba(255,226,170,0)')
      l.addColorStop(1, 'rgba(70,40,14,.2)')
      g.fillStyle = l
      g.fillRect(0, 0, w, h)
      g.restore()
      g.globalAlpha = day
      for (const at of [0.1, 0.9]) {
        g.fillStyle = '#b98a52'
        g.fillRect(w * at - 9 * k, -30 * k, 18 * k, 62 * k)
        g.fillStyle = 'rgba(60,34,12,.5)'
        g.fillRect(w * at + 3 * k, -30 * k, 6 * k, 62 * k)
      }
      g.globalAlpha = 1
    })
  }

  // ---- KAPE in print, in the king's service ----
  /** A pose as one ink on paper, with the hat of a soldier. It is kept, so a whole army costs little. */
  const printed = (name, { color = C.blue, hat = true, dots = true } = {}) =>
    kept(`printed-${name}-${color}-${hat}`, 420, 560, (p) => {
      p.setTransform(1, 0, 0, 1, 0, 0)
      p.canvas.width = 420
      p.canvas.height = 560
      p.imageSmoothingEnabled = false
      kape.draw(p, 0, { x: 210, y: 190, pix: 1, pose: [[-9, name]] })
      const shape = document.createElement('canvas')
      if (hat) {
        const [hx, hy] = [name === 'closeup' ? 208 : 206, 190 - 58]
        p.fillStyle = '#120c08'
        for (let r = 0; r < 52; r++) {
          const y = hy - 52 + r
          const half = r < 34 ? 74 * Math.sqrt(1 - ((34 - r) / 35) ** 2) : 74 + (r - 34) * 1.5
          p.fillRect(Math.round(hx - half), y, Math.round(half * 2), 1)
        }
        p.fillStyle = '#fff'
        p.beginPath()
        p.arc(hx + 26, hy - 26, 12, 0, 7)
        p.fill()
        p.fillStyle = '#120c08'
        p.beginPath()
        p.arc(hx + 26, hy - 26, 6, 0, 7)
        p.fill()
      }
      Object.assign(shape, { width: 420, height: 560 }).getContext('2d').drawImage(p.canvas, 0, 0)
      const cover = (how, fill) => ((p.globalCompositeOperation = how), (p.fillStyle = fill), p.fillRect(0, 0, 420, 560))
      cover('saturation', '#808080')
      cover('color-dodge', '#5a5a5a')
      cover('screen', color)
      cover('multiply', C.cream)
      p.globalCompositeOperation = 'source-over'
      if (dots) {
        p.fillStyle = color
        for (let y = 0; y < 560; y += 5) for (let x = (y / 5) % 2 ? 2.5 : 0; x < 420; x += 5) {
          const k = clamp((x + y * 0.6 - 230) / 330)
          p.beginPath()
          p.arc(x, y, 1.75 * k, 0, 7)
          p.fill()
        }
      }
      p.globalCompositeOperation = 'destination-in'
      p.drawImage(shape, 0, 0)
      p.globalCompositeOperation = 'source-over'
    })
  /** It at x, y (between the eyes), pix screen pixels to one of the art. */
  const soldier = (g, name, x, y, pix, { flip = 1, r = 0, ...how } = {}) => {
    if (dry) return mark(g, x, y)
    const pic = printed(name, how)
    put(g, x, y, r, pix * flip, pix, () => {
      g.imageSmoothingEnabled = pix < 1.5
      g.drawImage(pic, -210, -190)
      g.imageSmoothingEnabled = true
    })
  }

  // ---- the wall of houses ----
  const CARD = [250, 300]
  const TOPS = [[0.72, 0.17], [0.3, 0.2], [0.66, 0.24], [0.34, 0.15]] // where the chimney of each kind ends, in the card
  /** A house on a card, pinned to the wall. lit: someone is awake. kind: 0 to 3. */
  const house = (kind, lit) =>
    kept(`house-${kind}-${lit}`, CARD[0] + 60, CARD[1] + 60, (p) => {
      const [w, h] = CARD
      p.translate(30, 24)
      p.save()
      p.shadowColor = 'rgba(0,0,0,.6)'
      p.shadowBlur = 22 * scale
      p.shadowOffsetY = 12 * scale
      p.fillStyle = C.cream
      p.fillRect(0, 0, w, h)
      p.restore()
      p.save()
      p.beginPath()
      p.rect(0, 0, w, h)
      p.clip()
      p.drawImage(art.page, -40, -60, w * 1.5, w * 2.5)
      p.restore()
      p.strokeStyle = p.fillStyle = C.ink
      p.lineWidth = 4.2
      p.lineJoin = p.lineCap = 'round'
      const j = (n) => (hash(n + kind * 31) - 0.5) * 3.4
      const line = (...pts) => (p.beginPath(), pts.forEach(([x, y], i) => (i ? p.lineTo(x + j(i + x), y + j(i + y)) : p.moveTo(x + j(x), y + j(y)))), p.stroke())
      const [l, r, eave, base] = [w * 0.17, w * 0.83, h * (kind % 2 ? 0.44 : 0.48), h * 0.9]
      const [tx, ty] = [TOPS[kind][0] * w, TOPS[kind][1] * h]
      // chimney first, the roof lies over its foot
      p.fillRect(tx - 15, ty, 30, h * 0.24)
      p.fillRect(tx - 20, ty - 4, 40, 9)
      const roofs = [[[l - 14, eave], [w / 2, h * 0.2], [r + 14, eave]], [[l - 14, eave], [l + 26, h * 0.27], [r - 26, h * 0.27], [r + 14, eave]], [[l - 14, eave], [l + 8, h * 0.34], [w * 0.36, h * 0.34], [w * 0.36, h * 0.26], [w * 0.64, h * 0.26], [w * 0.64, h * 0.34], [r - 8, h * 0.34], [r + 14, eave]], [[l - 14, eave], [w * 0.62, h * 0.2], [r + 14, eave]]][kind]
      p.beginPath()
      roofs.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)))
      p.closePath()
      p.fillStyle = kind % 2 ? C.blue : C.ink
      p.fill()
      p.stroke()
      p.strokeStyle = 'rgba(246,236,214,.5)'
      p.lineWidth = 2
      p.save()
      p.clip()
      for (let y = h * 0.24; y < eave; y += 11) line([l - 10, y], [r + 10, y])
      p.restore()
      p.strokeStyle = C.ink
      p.lineWidth = 4.2
      line([l, eave], [l, base], [r, base], [r, eave])
      line([l - 14, eave], [r + 14, eave])
      if (kind !== 1) line([l, (eave + base) / 2], [r, (eave + base) / 2])
      if (kind === 0) line([l, eave], [l + 40, (eave + base) / 2]), line([r, eave], [r - 40, (eave + base) / 2])
      for (let row = 0; row < 2; row++) for (let i = 0; i < 3; i++) {
        const [x, y] = [l + 18 + i * 49, eave + 14 + row * 60]
        if (row === 1 && i === kind % 3) {
          p.fillStyle = C.ink
          p.fillRect(x, y + 2, 32, base - y - 2)
          continue
        }
        p.fillStyle = lit && (i + row + kind) % 3 !== 2 ? C.lamp : lit ? '#d9b277' : '#b9ab90'
        p.fillRect(x, y, 32, 36)
        p.lineWidth = 3.4
        p.strokeRect(x, y, 32, 36)
        line([x + 16, y], [x + 16, y + 36])
        line([x, y + 17], [x + 32, y + 17])
      }
      p.lineWidth = 3
      for (let i = 0; i < 16; i++) line([10 + i * 15, base + 7 + 5 * hash(i)], [20 + i * 15, base + 7 + 5 * hash(i)])
      // the pin
      p.shadowColor = 'rgba(0,0,0,.5)'
      p.shadowBlur = 6 * scale
      p.shadowOffsetY = 5 * scale
      p.fillStyle = C.lamp
      p.beginPath()
      p.arc(w / 2, 12, 9, 0, 7)
      p.fill()
    }, 1.5)
  // the town: rows of cards; the first house is the one the story starts at
  const TOWN = []
  for (let row = 0; row < 10; row++) for (let i = -5; i <= 5; i++) {
    const n = row * 11 + i + 5
    TOWN.push({ x: i * 286 + (row % 2 ? 143 : 0) + 24 * (hash(n) - 0.5), y: row * 262 + 26 * (hash(n + 7) - 0.5), r: 7 * (hash(n + 3) - 0.5), kind: Math.floor(hash(n * 3.3) * 4), wakes: 0.15 + 0.5 * Math.hypot(i, row * 0.9) / 3.4 + 0.25 * hash(n * 5) })
  }
  TOWN.sort((a, b) => a.y - b.y)
  const HOME = TOWN.findIndex((h) => Math.abs(h.x) < 60 && h.y < 60)
  Object.assign(TOWN[HOME], { kind: 0, r: -1.5, wakes: -9 })
  const top = (h) => {
    const [a, b] = [(TOPS[h.kind][0] - 0.5) * CARD[0], (TOPS[h.kind][1] - 0.5) * CARD[1]]
    const [c, s] = [Math.cos(h.r * RAD), Math.sin(h.r * RAD)]
    return [h.x + a * c - b * s, h.y + a * s + b * c]
  }
  const [hx, hy] = top(TOWN[HOME])
  /** The great line: out of the first chimney, up, and into the word. In the town's own px. */
  const WORD_W = 2230
  const WORD = way([[hx, hy], [hx + 14, hy - 90], [hx - 40, hy - 190], [hx - 210, hy - 250], [hx - 520, hy - 230], [-1130, -420], [-1330, -620], [-1290, -900], [-1110, -1010], [-900, -1000], ...written('coffee', -1110, -640, WORD_W), [1290, -790], [1420, -1040], [1390, -1300], [1520, -1520]])
  const smoke = TOWN.map((h, n) => {
    const [x, y] = top(h)
    const side = hash(n * 2.2) < 0.5 ? -1 : 1
    const tall = 150 + 130 * hash(n * 4.4)
    return way([[x, y], [x + 10 * side, y - tall * 0.25], [x - 26 * side, y - tall * 0.5], [x + 24 * side, y - tall * 0.78], [x - 6 * side, y - tall]])
  })
  /**
   * The wall at night. at: [x, y] of the town that is in the middle of the picture, zoom: S / 1080 px to one of it; awake: seconds
   * since the first house; word: 0 to 1, how much of the great line is drawn; over(g, z): what else is on it.
   */
  const wall = (g, u, { at, zoom, awake = -1, word = 0, over, turn = 0 }) => {
    const z = (zoom * S) / 1080
    g.save()
    g.translate(W / 2, H / 2)
    g.rotate(turn * RAD)
    g.scale(z, z)
    g.translate(-at[0], -at[1])
    if (dry) {
      marks9(g, -1600, -1700, 3200, 4000)
    } else {
      const c = 900
      const [vw, vh] = [W / z / 2 + 120, H / z / 2 + 120]
      for (let i = Math.floor((at[0] - vw) / c); i * c < at[0] + vw; i++) for (let j = Math.floor((at[1] - vh) / c); j * c < at[1] + vh; j++) put(g, i * c + c / 2, j * c + c / 2, 0, i % 2 ? -1 : 1, j % 2 ? -1 : 1, () => g.drawImage(art.cork, -c / 2 - 1, -c / 2 - 1, c + 2, c + 2))
      g.fillStyle = 'rgba(24,13,6,.8)'
      g.fillRect(at[0] - vw * 1.3, at[1] - vh * 1.3, vw * 2.6, vh * 2.6)
      TOWN.forEach((h, n) => {
        if (Math.abs(h.x - at[0]) > vw + 160 || Math.abs(h.y - at[1]) > vh + 190) return
        const s = awake - h.wakes
        const pop = s > 0 ? 1 + 0.07 * ring(s, 24, 9) : 1
        put(g, h.x, h.y, h.r, pop, pop, () => {
          g.drawImage(house(h.kind, s > 0), -CARD[0] / 2 - 30, -CARD[1] / 2 - 24, CARD[0] + 60, CARD[1] + 60)
          if (s <= 0) (g.fillStyle = 'rgba(20,11,5,.5)'), g.fillRect(-CARD[0] / 2, -CARD[1] / 2, CARD[0], CARD[1])
        })
      })
      // from far the town steps back behind the word
      const dusk = 0.32 * smooth((1.1 - zoom) / 0.6)
      if (dusk > 0) (g.fillStyle = `rgba(24,13,6,${dusk})`), g.fillRect(at[0] - vw * 1.3, at[1] - vh * 1.3, vw * 2.6, vh * 2.6)
      TOWN.forEach((h, n) => n !== HOME && awake > h.wakes && ink(g, smoke[n], out((awake - h.wakes) / 1.1, 2), 13, { color: C.cream, alive: u + n, sway: 12 }))
    }
    if (word > 0) {
      if (!dry) {
        g.save()
        g.shadowColor = 'rgba(10,5,2,.75)'
        g.shadowBlur = 26 * z * scale
        g.shadowOffsetY = 12 * z * scale
      }
      ink(g, WORD, word, mix(17, 52, smooth((word - 0.12) / 0.16)), { color: C.cream })
      if (!dry) g.restore()
    }
    over?.(g, z)
    g.restore()
    if (dry) return
    const v = g.createRadialGradient(W / 2, H * 0.46, H * 0.25, W / 2, H * 0.46, H * 0.72)
    v.addColorStop(0, 'rgba(10,5,2,0)')
    v.addColorStop(1, 'rgba(10,5,2,.6)')
    g.fillStyle = v
    g.fillRect(-W, -H, W * 3, H * 3)
  }
  /** The last view of the town, the way Scene 5 leaves it. */
  const FAR = { at: [40, -40], zoom: 0.405, awake: 9, word: 1 }

  /** In a tab without a clock, as when a Scene is opened alone, show one moment. */
  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    page, film, speaker, C, mix, clamp, smooth, out, into, hash, spring, ring, enter, blend, shake, camera, put, shadow, mark, marks: marks9, wide, fit, text, art, way, spot, ink, press, write, loft, paper, column, kept,
    printed, soldier, hang, SHEET, wall, TOWN, HOME, top, WORD, FAR, still, PEN, PRESS, COMIC,
    get dry() { return dry }, get now() { return now },
  }
  return motion
})()
