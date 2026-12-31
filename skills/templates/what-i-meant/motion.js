// The motion helper of this Style. A Scene loads it after kc-parts.js and kape.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. Fonts and pictures are found beside this file.
//
//   motion.speaker(null)                        KAPE speaks, or: motion.speaker(kcVideo('../speaker.mp4')) for a Video file
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 16 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time. What is printed on a sheet
// is drawn once for a Frame, and only the paper moves inside it.
const motion = (() => {
  const here = document.currentScript.src
  const FACES = { polite: 'Polite', blunt: 'Blunt' } // what is said, and what is meant
  const files = { Polite: 'caprasimo', Blunt: 'bowlbyone' }
  const fonts = Promise.all(Object.entries(files).map(([name, file]) => {
    const font = new FontFace(name, `url("${new URL(`fonts/${file}.woff2`, here).href}")`)
    document.fonts.add(font)
    return font.load()
  }))
  const C = { ink: '#1f1a1c', cream: '#f5ecd8', mustard: '#eab43e', tomato: '#e4573b', teal: '#2f8279', pink: '#efaaa0', kraft: '#cfa770', blue: '#3a539c', back: '#f4efe4' }
  /** Eased 0 to 1 between two moments. */
  const during = (u, from, to) => smooth((u - from) / (to - from))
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

  // ---- what is printed ----
  const pics = {}
  const picture = (name) => {
    const i = (pics[name] = new Image())
    i.src = new URL(`paper/${name}.webp`, here).href
    return i.decode()
  }
  let cut = false
  /** cut: true for a video with a clear ground (a .webm with alpha): then the person is cut out of paper. A plain one is a photo that was torn out and pasted on. */
  const speaker = (video, asked = {}) => {
    live = video
    cut = Boolean(asked.cut)
    return (motion.ready = Promise.all([fonts, video ? video.ready : kape.ready, picture('creases'), picture('wall')]))
  }
  const LIGHT = { fill: [0.92, 0.9, 0.88], lift: [0.02, 0.015, 0.02], lamps: [{ x: -1.2, y: -1.3, z: 0.9, color: [0.5, 0.45, 0.38], soft: 0.3 }] }
  /** A line that paper tears along: from a to b, bent and rough. seed: another one. */
  const rough = (a, b, seed, bend = 0.02, fine = 0.006) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    const long = Math.hypot(dx, dy)
    const n = Math.max(4, Math.round(long / (S * 0.012)))
    const [f, p] = [1 + hash(seed) * 1.6, hash(seed + 0.3) * 7]
    const line = []
    for (let i = 0; i < n; i++) {
      const k = i / n
      const e = (Math.sin(k * f * 6.28 + p) * bend + Math.sin(k * f * 17 + p * 2) * bend * 0.35) * Math.sin(k * Math.PI) ** 0.5 + (hash(seed * 9.1 + i * 1.7) - 0.5) * 2 * fine
      line.push([a[0] + dx * k - (dy / long) * e * S, a[1] + dy * k + (dx / long) * e * S])
    }
    return line
  }
  /** A torn shape: its corners, with rough lines between them. */
  const torn = (corners, seed = 1, bend, fine) => corners.flatMap((a, i) => rough(a, corners[(i + 1) % corners.length], seed + i * 3.7, bend, fine))
  const trace = (g, shape) => {
    g.beginPath()
    shape.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    g.closePath()
  }
  const dots = () => {
    // the screen of a cheap print: soft dots, turned by 45 degrees
    if (!sheets.has('dots')) {
      const d = Math.max(4, Math.round(15 * scale))
      const c = sheet('dots', d, d)
      const p = c.getContext('2d')
      const px = p.createImageData(d, d)
      for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) {
        const v = 128 + 63 * (Math.cos(((x + 0.5) / d) * 6.283) + Math.cos(((y + 0.5) / d) * 6.283))
        px.data.set([v, v, v, 255], (y * d + x) * 4)
      }
      p.putImageData(px, 0, 0)
    }
    return sheets.get('dots')
  }
  const clean = (name) => {
    const c = sheet(name)
    const g = c.getContext('2d')
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.globalCompositeOperation = 'source-over'
    g.globalAlpha = 1
    g.filter = 'none'
    g.clearRect(0, 0, c.width, c.height)
    return g
  }
  const raw = (g, draw) => {
    g.save()
    g.setTransform(1, 0, 0, 1, 0, 0)
    draw()
    g.restore()
  }
  /** The person, as they are on a sheet. blunt: one ink, in dots. act: as kape.draw takes it. big: how much larger. */
  const person = (g, part, act, { blunt, big = 1 } = {}) => {
    const eye = [Math.round(part.x + part.w / 2), Math.round(part.y + S * 0.407)]
    const p = clean('person')
    p.setTransform(scale, 0, 0, scale, 0, 0)
    let photo = null
    if (live) {
      const f = live.frame
      const [w, h] = [f.videoWidth || f.width, f.videoHeight || f.height]
      if (cut) {
        const q = (Math.max(W / w, (H * 0.66) / h) * (part.zoom ?? 1)) * big
        p.drawImage(f, eye[0] + (part.shiftX ?? 0) - (w * q) / 2, H - h * q + (part.shiftY ?? 0), w * q, h * q)
      } else {
        const box = [S * 0.05, S * 0.545, S * 0.9, H - S * 0.5]
        photo = torn([[box[0], box[1]], [box[0] + box[2], box[1] - S * 0.02], [box[0] + box[2], box[1] + box[3]], [box[0], box[1] + box[3]]], 5, 0.012)
        const q = Math.max(box[2] / w, box[3] / h) * (part.zoom ?? 1) * big
        p.save()
        trace(p, photo)
        p.clip()
        p.drawImage(f, W / 2 - (w * q) / 2 + (part.shiftX ?? 0), box[1] + box[3] * 0.4 - h * q * 0.36 + (part.shiftY ?? 0), w * q, h * q)
        p.restore()
      }
    } else kape.draw(p, now, { ...act, pix: 5 * (S / 1080), x: eye[0], y: eye[1], light: LIGHT })
    if (blunt) {
      const q = clean('ink')
      q.filter = 'grayscale(1) brightness(1.25) contrast(1.05)'
      q.drawImage(p.canvas, 0, 0)
      q.filter = 'none'
      q.globalCompositeOperation = 'source-atop'
      q.globalAlpha = 0.42
      q.rotate(Math.PI / 4)
      q.fillStyle = q.createPattern(dots(), 'repeat')
      q.fillRect(-q.canvas.height, -q.canvas.height, q.canvas.height * 3, q.canvas.height * 3)
      raw(g, () => {
        g.globalCompositeOperation = 'multiply'
        g.filter = 'contrast(4)'
        g.drawImage(q.canvas, 0, 0)
      })
      return
    }
    // cut out of white paper: a rim all round, and the shadow of the scissors' edge
    const rim = clean('rim')
    const r = S * (photo ? 0.012 : 0.013) * scale
    for (let i = 0; i < 20; i++) rim.drawImage(p.canvas, Math.cos((i / 20) * 6.283) * r, Math.sin((i / 20) * 6.283) * r)
    rim.globalCompositeOperation = 'source-in'
    rim.fillStyle = '#fbf6ea'
    rim.fillRect(0, 0, rim.canvas.width, rim.canvas.height)
    raw(g, () => {
      g.shadowColor = 'rgba(30,16,10,0.5)'
      g.shadowBlur = S * 0.016 * scale
      ;[g.shadowOffsetX, g.shadowOffsetY] = [S * 0.006 * scale, S * 0.009 * scale]
      g.drawImage(rim.canvas, 0, 0)
    })
    raw(g, () => g.drawImage(p.canvas, 0, 0))
  }
  const wide = (text, px, face) => {
    main.save()
    main.font = `100px '${face}'`
    const w = main.measureText(text).width / 100
    main.restore()
    return w * px
  }
  /** A word, printed: the ink of its shadow a little beside it, as when the second plate was not laid straight. */
  const word = (g, part, { face = FACES.polite, under } = {}) => {
    if (!part || part.on === false || now < part.from || (part.to !== undefined && now >= part.to)) return
    const px = Math.min(part.size, (part.w / wide(part.text, 1, face)))
    g.save()
    g.font = `${px}px '${face}'`
    const [x, y] = [part.x, part.y + px * 0.9]
    if (under) {
      g.fillStyle = under
      for (let i = 1; i <= 6; i++) g.fillText(part.text, x + px * 0.0085 * i, y + px * 0.0085 * i)
    }
    g.fillStyle = part.color
    g.fillText(part.text, x, y)
    g.restore()
  }
  /** The grounds that polite sheets are printed on: rays, stripes, rounds or a sun. */
  const GROUNDS = {
    rays: (g, ink, x, y) => {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * 6.283 + 0.1
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(x + Math.cos(a) * H, y + Math.sin(a) * H)
        g.lineTo(x + Math.cos(a + 0.224) * H, y + Math.sin(a + 0.224) * H)
        g.fill()
      }
    },
    stripes: (g) => {
      for (let i = 0; i < 9; i++) g.fillRect(0, S * 0.62 + i * S * 0.16, W, S * 0.08)
    },
    rounds: (g) => {
      for (let j = 0; j < 9; j++) for (let i = 0; i < 6; i++) {
        g.beginPath()
        g.arc(W * ((i + (j % 2) / 2) / 5), S * 0.62 + j * S * 0.16, S * 0.042, 0, 7)
        g.fill()
      }
    },
    sun: (g, ink, x, y) => {
      g.beginPath()
      g.arc(x, y + S * 0.04, S * 0.47, 0, 7)
      g.fill()
    },
    none: () => {},
  }
  const printed = new Map()
  /**
   * A sheet as it is on the wall, drawn once for a Frame. ground: its colour, form and ink: what is on it. words(g): what is printed over it.
   * blunt: a cheap print in one ink. act: the person's poses, or none.
   */
  const print = (name, { ground, form = 'none', ink = C.cream, part, act, blunt = false, big = 1, words }) => {
    if (dry) return null
    const c = sheet(`print ${name}`)
    if (printed.get(name) === now) return c
    printed.set(name, now)
    const g = clean(`print ${name}`)
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.fillStyle = ground
    g.fillRect(0, 0, W, H)
    g.fillStyle = ink
    GROUNDS[form](g, ink, part.x + part.w / 2, part.y + S * 0.38)
    if (act) person(g, part, act, { blunt, big })
    words?.(g)
    // it was folded, wet and pasted: creases, another way round on each
    const n = Math.floor(hash(name.length * 3.3 + name.charCodeAt(0)) * 4)
    g.save()
    g.globalCompositeOperation = 'hard-light'
    g.globalAlpha = 0.5
    g.translate(n % 2 ? W : 0, n > 1 ? H : 0)
    g.scale(n % 2 ? -1 : 1, n > 1 ? -1 : 1)
    g.drawImage(pics.creases, 0, 0, W, H)
    g.restore()
    return c
  }

  // ---- paper that tears ----
  const dotOf = ([x, y], [a, b]) => x * a + y * b
  /** The part of a shape that lies before a line (from: along the way w). */
  const before = (shape, w, at, side = 1) => {
    const res = []
    shape.forEach((p, i) => {
      const q = shape[(i + 1) % shape.length]
      const [a, b] = [(at - dotOf(p, w)) * side, (at - dotOf(q, w)) * side]
      if (a >= 0) res.push(p)
      if (a * b < 0) res.push([mix(p[0], q[0], a / (a - b)), mix(p[1], q[1], a / (a - b))])
    })
    return res
  }
  /**
   * How far a rip is. rip: { shape: what comes off, way: where it is pulled, in degrees, from, takes, seed }. The paper folds back on a line that
   * runs over the shape: slow at first, where it holds, then all at once.
   */
  const ripped = (u, rip) => {
    const w = [Math.cos(rip.way * RAD), Math.sin(rip.way * RAD)]
    if (u <= rip.from) return { w, k: 0 }
    const ends = rip.shape.map((p) => dotOf(p, w))
    const [a, b] = [Math.min(...ends), Math.max(...ends)]
    const k = clamp((u - rip.from) / rip.takes)
    const e = rip.start ? (k < 0.45 ? rip.start * out(k / 0.45, 2) : mix(rip.start, 1, into((k - 0.45) / 0.55, 1.5))) : into(k, 1.45)
    const L = S * (rip.flap ?? 0.42)
    const at = a + e * (b - a + L * 1.1)
    return { w, k, at, L: Math.min(L, (at - a) * 0.8), open: before(rip.shape, w, at) }
  }
  /** A sheet that hangs on the wall. rips: what has been torn from it. A white rim shows where the print came off with less than the paper. */
  const hang = (g, pic, u, rips = []) => {
    const on = rips.map((rip) => [rip, ripped(u, rip)]).filter(([, r]) => r.k > 0)
    if (dry) {
      for (const [rip, r] of on) if (r.k < 1) for (const s of [-0.4, 0, 0.4]) mark(g, r.w[0] * r.at - r.w[1] * s * S, r.w[1] * r.at + r.w[0] * s * S)
      return
    }
    if (!on.length) return g.drawImage(pic, 0, 0, W, H)
    const p = clean('sheet print')
    p.drawImage(pic, 0, 0)
    const w = clean('sheet')
    w.fillStyle = C.back
    w.fillRect(0, 0, w.canvas.width, w.canvas.height)
    for (const [rip, r] of on) {
      if (r.open.length < 3) continue
      for (const [ctx, more] of [[p, 0.014], [w, 0]]) {
        ctx.setTransform(scale, 0, 0, scale, 0, 0)
        ctx.globalCompositeOperation = 'destination-out'
        ctx.fillStyle = '#000'
        trace(ctx, r.open)
        ctx.fill()
        if (more) {
          // the rim is not as wide everywhere
          ctx.beginPath()
          r.open.forEach(([x, y], i) => {
            const q = S * (0.004 + 0.021 * (0.5 + 0.5 * Math.sin(i * 0.23 + (rip.seed ?? 1))) * (0.6 + 0.4 * hash(i * 0.71)))
            ctx.moveTo(x + q, y)
            ctx.arc(x, y, q, 0, 7)
          })
          ctx.fill()
        }
      }
    }
    w.setTransform(1, 0, 0, 1, 0, 0)
    w.globalCompositeOperation = 'source-atop'
    w.drawImage(p.canvas, 0, 0)
    g.save()
    g.shadowColor = 'rgba(24,14,12,0.55)'
    g.shadowBlur = S * 0.022 * scale
    ;[g.shadowOffsetX, g.shadowOffsetY] = [S * 0.006 * scale, S * 0.012 * scale]
    g.drawImage(w.canvas, 0, 0, W, H)
    g.restore()
    for (const [rip, r] of on) if (r.k < 1) flap(g, rip, r)
  }
  /** What is being pulled off, seen from behind: its white back, folded over the line. */
  const flap = (g, rip, { w, at, L, open }) => {
    const piece = before(open, w, at - L, -1).map((p) => {
      const d = 2 * (at - dotOf(p, w))
      return [p[0] + w[0] * d, p[1] + w[1] * d]
    })
    if (piece.length < 3) return
    g.save()
    g.shadowColor = 'rgba(24,14,12,0.6)'
    g.shadowBlur = S * 0.06 * scale
    ;[g.shadowOffsetX, g.shadowOffsetY] = [w[0] * S * 0.02 * scale, (w[1] * 0.02 + 0.02) * S * scale]
    const [x, y] = [w[0] * at, w[1] * at]
    const round = g.createLinearGradient(x, y, x + w[0] * L, y + w[1] * L)
    for (const [k, c] of [[0, '#b9ae9d'], [0.1, '#e6dfd0'], [0.26, '#fffcf4'], [0.55, '#eee7d9'], [0.86, '#d3c9b8'], [1, '#c4b9a7']]) round.addColorStop(k, c)
    g.fillStyle = round
    trace(g, piece)
    g.fill()
    g.shadowColor = 'transparent'
    g.clip()
    g.globalCompositeOperation = 'multiply'
    g.globalAlpha = 0.35
    g.filter = 'brightness(1.6)'
    g.drawImage(pics.creases, 0, 0, W, H)
    g.restore()
  }
  /** Small bits that fly when it rips. */
  const bits = (g, u, rip, colors = [C.back], n = 16) => {
    const s0 = u - rip.from
    if (s0 <= 0 || s0 > rip.takes + 1.6) return
    const w = [Math.cos(rip.way * RAD), Math.sin(rip.way * RAD)]
    for (let i = 0; i < n; i++) {
      const [a, b, c] = [hash(i * 3.3 + rip.from), hash(i * 5.9 + rip.from), hash(i * 8.1 + rip.from)]
      const s = s0 - a * rip.takes
      if (s <= 0) continue
      const p = rip.shape[Math.floor(b * rip.shape.length)]
      const x = p[0] + w[0] * s * S * (0.3 + c) + Math.sin(s * 5 + i) * S * 0.02
      const y = p[1] + (-0.5 * c - 0.15) * S * s + 1.5 * S * s * s
      if (y > H + S * 0.1) continue
      if (dry) { if (i < 3) mark(g, x, y); continue }
      put(g, x, y, i * 50 + s * 300 * (c - 0.5), 1, Math.cos(s * 9 + i), () => {
        g.fillStyle = colors[i % colors.length]
        const r = S * (0.008 + 0.02 * a)
        g.beginPath()
        for (let q = 0; q < 6; q++) g.lineTo(Math.cos(q * 1.05) * r * (0.6 + 0.7 * hash(i + q)), Math.sin(q * 1.05) * r * (0.5 + 0.7 * hash(i * 2 + q)))
        g.fill()
      })
    }
  }
  /** A new sheet is slapped on the wall at a moment: from nearer, a little turned, and flat with a bang. draw(): what hangs there. */
  const slap = (g, u, at, draw, turn = 3) => {
    const s = u - at
    if (s <= -0.16) return
    const k = clamp((s + 0.16) / 0.16)
    if (k >= 1) return draw()
    const e = into(k, 1.8)
    put(g, W / 2 + S * 0.02 * turn * (1 - e), H / 2 + S * 1.5 * (1 - e), turn * 2.2 * (1 - e), 1 + 0.16 * (1 - e), 1 + 0.16 * (1 - e), () => {
      g.translate(-W / 2, -H / 2)
      if (dry) for (const [x, y] of [[0, 0], [W, 0], [W / 2, H / 2]]) mark(g, x, y)
      else {
        g.save()
        g.shadowColor = 'rgba(20,10,10,0.6)'
        g.shadowBlur = S * 0.12 * scale
        g.fillStyle = C.back
        g.fillRect(0, 0, W, H)
        g.restore()
      }
      draw()
    })
  }
  /** The bare wall under all of it. */
  const wall = (g) => !dry && g.drawImage(pics.wall, 0, 0, W, H)
  /** A hole that leaves shreds of the sheet at the edges of the picture: how far in at the left, top, right and bottom, parts of S. */
  const blob = (l, t, r, b, seed) => torn([[l * S, t * S], [W * 0.5, t * S * 0.6], [W - r * S, t * S * 1.1], [W - r * S * 0.75, H * 0.5], [W - r * S, H - b * S], [W * 0.45, H - b * S * 0.8], [l * S, H - b * S], [l * S * 0.8, H * 0.45]], seed, 0.028)
  /** Everything: what hangs there, and a camera that feels the hits. */
  const scene = (g, u, { zoom = 1, hits = [] }, draw) => {
    const cam = shake(u, hits)
    camera(g, { x: cam.x, y: cam.y, r: cam.r * 0.5, zoom: cam.zoom * (1.012 * zoom) }, draw)
    if (dry) return
    // light from above left, as on a wall in the street
    const v = g.createLinearGradient(0, 0, W, H)
    v.addColorStop(0, 'rgba(255,244,214,0.16)')
    v.addColorStop(0.45, 'rgba(255,244,214,0)')
    v.addColorStop(1, 'rgba(34,14,20,0.3)')
    g.fillStyle = v
    g.fillRect(-W, -H, W * 3, H * 3)
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    ready: fonts, page, film, C, RAD, FACES, clamp, mix, smooth, out, into, hash, spring, knock: ring, during, shake, camera, put, shadow, rough, torn, blob, print, person, word, hang, bits, slap, wall, scene, speaker, still, mark,
    get dry() { return dry }, get now() { return now },
  }
  return motion
})()
