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
  const face = new FontFace('Tone Sans', `url("${new URL('fonts/rethink-sans.woff2', here).href}")`, { weight: '400 800' })
  const mono = new FontFace('Tone Mono', `url("${new URL('fonts/jetbrains-mono.woff2', here).href}")`, { weight: '100 800' })
  document.fonts.add(face)
  document.fonts.add(mono)
  const C = { page: '#14171b', ink: '#14171b', white: '#ffffff', hum: '#fbc414', echo: '#9cf2b8', drip: '#ff6b4a', calm: '#7dfbb0', grey: '#7f868e' }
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
  const TIGHT = -0.04
  const setFont = (g, px, weight = 600) => ((g.font = `${weight} ${px}px 'Tone Sans'`), (g.letterSpacing = `${TIGHT * px}px`))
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
  const PICTURES = ['room', 'calm', 'quilt', 'table', 'mic', 'fridge', 'door', 'keys', 'tap', 'tap-string']
  const loadArt = () => Promise.all(PICTURES.map((name) => ((art[name] = new Image()), (art[name].src = new URL(`kitchen/${name}.webp`, here).href), art[name].decode())))
  const ground = (g, part) => {
    if (dry) return
    g.fillStyle = part.color
    g.fillRect(-W, -H, W * 3, H * 3)
  }

  // ---- sound, drawn ----
  /** Uneven like a real recording, the same at each call. */
  const rough = (x) => {
    const i = Math.floor(x)
    return mix(hash(i), hash(i + 1), smooth(x - i))
  }
  /** What a noise does to a thing that stands in the room: a jitter in pixels, k strong. */
  const buzz = (u, k, seed = 0) => ({ x: Math.sin(u * 187 + seed * 5) * k * S * 0.0021, y: Math.sin(u * 231 + seed * 3) * k * S * 0.0026 })
  /**
   * A recording as a shape: loud(p) says how loud it is at p, 0 to 1 along box { x, y, w, h }. seed moves the grain along.
   * head: where the playhead is; what lies behind it has the second colour.
   */
  const wave = (g, box, loud, color, { seed = 0, fine = 0.0062, dense = 0.3, head, played } = {}) => {
    if (dry) return mark(g, box.x, box.y)
    const step = S * fine
    const n = Math.ceil(box.w / step)
    const mid = box.y + box.h / 2
    const bars = (from, to, fill) => {
      g.fillStyle = fill
      g.beginPath()
      for (let i = from; i < to; i++) {
        const p = (i + 0.5) / n
        const tall = Math.max(S * 0.0022, loud(p) * box.h * 0.5 * (dense + (1 - dense) * rough(i * 0.83 + seed)) * (0.72 + 0.28 * rough(i * 0.21 + seed * 0.3 + 40)))
        g.rect(box.x + i * step, mid - tall, step * 0.62, tall * 2)
      }
      g.fill()
    }
    const cut = head === undefined ? 0 : Math.round(clamp(head) * n)
    if (cut > 0) bars(0, cut, played ?? color)
    bars(cut, n, color)
  }
  /** The line round the speaker's card: all of it is there from the start and shakes with the noise; what is still is drawn calm, from the lower left on. */
  const outline = (g, box, u, still, noise) => {
    if (dry) return
    if (full) {
      // the card runs to the edges, the line stands inside it; as the card grows to the whole picture it goes out over them
      const e = S * 0.034 * clamp(box.y / (S * 0.5))
      box = { x: box.x + e, y: box.y + e, w: box.w - 2 * e, h: box.h - e }
    }
    const [x0, y0, x1, y1] = [box.x, box.y, box.x + box.w, box.y + box.h]
    const long = box.h * 2 + box.w
    const at = (d) => (d < box.h ? [x0, y1 - d, -1, 0] : d < box.h + box.w ? [x0 + d - box.h, y0, 0, -1] : [x1, y0 + (d - box.h - box.w), 1, 0])
    const line = (from, to, color, width, shake) => {
      if (to - from < 1) return
      g.beginPath()
      const step = shake ? S * 0.0075 : S * 0.05
      const stops = [from]
      for (let d = from + step; d < to; d += step) stops.push(d)
      for (const corner of [box.h, box.h + box.w]) if (corner > from && corner < to) stops.push(corner)
      stops.push(to)
      stops.sort((a, b) => a - b).forEach((d, i) => {
        const [x, y, nx, ny] = at(d)
        const k = shake ? (i % 2 ? 1 : -1) * shake * S * 0.021 * rough(i * 0.37 + Math.floor(u * 24) * 7.7) ** 1.6 * smooth((d - from) / (S * 0.06)) : 0
        g[i ? 'lineTo' : 'moveTo'](x + nx * k, y + ny * k)
      })
      g.strokeStyle = color
      g.lineWidth = width
      g.lineJoin = 'miter'
      g.stroke()
    }
    const done = long * clamp(still)
    line(done, long, noise > 0.02 ? '#f4f2ec' : '#565c64', S * 0.0042, noise)
    line(0, done, C.calm, S * 0.0078, 0)
    if (still > 0.002 && still < 0.998) {
      const [x, y] = at(done)
      g.fillStyle = C.calm
      g.beginPath()
      g.arc(x, y, S * 0.0105, 0, 7)
      g.fill()
    }
  }

  // ---- the stack: bands on top of each other that share one height ----
  /**
   * Where each band is when they weigh this much: a band with 0 is a strip, the rest is shared. gap: how far apart.
   * With `full: true` the Part is only where the words are: the bands run on to both sides, and the first one up to the top edge.
   */
  let full = false
  const stack = (part, weights, gap = S * 0.0125) => {
    full = !!part.full
    const low = S * (full ? 0.1 : 0.128)
    const all = weights.reduce((a, b) => a + b, 0) || 1
    const free = part.h - low * weights.length - gap * (weights.length - 1)
    let y = part.y
    return weights.map((k, i) => {
      const h = low + (free * k) / all
      const box = { x: part.x, y, w: part.w, h, share: clamp(k / all), open: clamp((k / all - 0.34) * 1.52) }
      y += h + gap
      if (!full) return box
      const up = i ? 0 : box.y // how much of the first one is above its words
      return { ...box, x: 0, w: W, y: box.y - up, h: h + up, up, left: box.x, right: W - box.x - box.w }
    })
  }
  const inside = (g, box, draw) => {
    g.save()
    g.beginPath()
    g.rect(box.x, box.y, box.w, box.h)
    g.clip()
    draw()
    g.restore()
  }
  /** A picture that fills a box, held at a point of the picture (0 to 1). */
  const cover = (g, name, box, [ax, ay] = [0.5, 0.5], zoom = 1) => {
    if (dry) return mark(g, box.x, box.y), mark(g, box.x + box.w, box.y + box.h)
    const pic = art[name]
    const z = Math.max(box.w / pic.width, box.h / pic.height) * zoom
    const [w, h] = [box.w / z, box.h / z]
    g.imageSmoothingQuality = 'medium'
    g.drawImage(pic, (pic.width - w) * ax, (pic.height - h) * ay, w, h, box.x, box.y, box.w, box.h)
  }
  /** The name of a band. In a strip it is small, open it has the size of its Part. */
  const name = (g, u, part, box, no, { color = C.ink, jolt, shakes = 0, still = false } = {}) => {
    // a strip, a third of the stack, all of it: three sizes, and it grows through them
    const k = clamp(box.share * 3)
    const third = S * 0.17
    const px = mix(S * 0.056, mix(third, fit(part, 800), box.open), k)
    const { up = 0, left = 0, right = 0 } = box
    const mid = box.y + (box.h + up) / 2
    const x = box.x + mix(left + S * 0.108, part.x - box.x, k)
    const y = mix(mid + px * 0.34, box.y + up + mix(S * 0.05, part.y - part.top, box.open) + px * LOW, k)
    letters(part.text, px, 800).forEach((l, i) => {
      const b = buzz(u, shakes * (0.8 + k * 1.6), i)
      const j = jolt ? jolt(i) : 0
      put(g, x + l.x + b.x, y + b.y - j * px, j * (i % 2 ? 9 : -9), 1, 1, () => text(g, l.char, 0, 0, px, color, 800))
    })
    if (!dry) {
      g.font = `600 ${S * 0.027}px 'Tone Mono'`
      g.letterSpacing = '0px'
      g.fillStyle = color
      g.fillText(no, box.x + left + S * 0.032, mix(mid + S * 0.0095, box.y + up + S * 0.056, k))
      if (still) tick(g, box.x + box.w - right - S * mix(part.handle && !right ? 0.152 : 0.062, 0.062, k), mix(mid, box.y + up + S * 0.05, k), S * 0.021, color)
    }
  }
  const tick = (g, x, y, r, color) => {
    g.strokeStyle = color
    g.lineWidth = r * 0.36
    g.lineCap = 'square'
    g.beginPath()
    g.moveTo(x - r * 0.8, y + r * 0.05)
    g.lineTo(x - r * 0.2, y + r * 0.62)
    g.lineTo(x + r * 0.9, y - r * 0.62)
    g.stroke()
    g.lineCap = 'butt'
  }
  /** Where the sound of a band lies: beside its name in a strip, along its lower edge when it is taller. */
  const track = (box, right = 0.13) => {
    const k = clamp(box.share * 3)
    const x = mix(S * 0.34, S * 0.03, k)
    return { x: box.x + x + (box.left ?? 0) * (1 - k), y: box.y + mix((box.up ?? 0) + S * 0.012, box.h - S * 0.14, k), w: box.w - x - S * right * (1 - k) - S * mix(0, right > 0.14 ? 0.14 : 0.03, k) - ((box.left ?? 0) + (box.right ?? 0)) * (1 - k), h: mix(S * 0.104, S * 0.13, k) }
  }
  /** What is done about it: a dark label at the lower edge of a band. */
  const fix = (g, u, part, box) => {
    if (u < part.from) return
    const k = enter(part, u, 'pop', 420, 26)
    const px = part.size
    const w = wide(part.text, px, 700) + S * 0.05
    const y = box.y + box.h - (part.base - part.y) * k + (1 - k) * S * 0.02
    const seen = smooth(box.open * 1.6)
    if (seen <= 0) return
    inside(g, box, () => {
      if (dry) return mark(g, part.x, y)
      g.globalAlpha = seen
      g.fillStyle = part.fill ?? C.ink
      g.fillRect(part.x, y, w, part.h)
      text(g, part.text, part.x + S * 0.024, y + part.h / 2 + px * 0.34, px, part.color, 700)
    })
  }

  // ---- band 1: the fridge ----
  /** The fridge in its box. open: how far its door stands, in degrees. keys: { x, y, r } hung on its rail, or null. draw: what is printed on the door. */
  const HOOK = [0.52, 0.352] // of the picture: the rail the keys hang on
  const hook = (box) => [box.x + box.w * HOOK[0], box.y + box.h * 0.5 + (HOOK[1] - 0.5) * box.w * (art.fridge.height / art.fridge.width)]
  const keys = (g, x, y, r, z = 1) => {
    if (dry) return mark(g, x, y)
    const w = S * 0.34 * z
    const h = (w * art.keys.height) / art.keys.width
    // they hang from the top of their ring
    put(g, x, y, r, 1, 1, () => g.drawImage(art.keys, -w * 0.46, -h * 0.3, w, h))
  }
  const fridge = (g, u, box, { open = 0, hang = null, buzzing = 0 }, print) => {
    const b = buzz(u, buzzing, 1)
    g.save()
    g.translate(b.x, b.y)
    if (open > 0.5) {
      inside(g, box, () => {
        cover(g, 'fridge', box)
        if (hang !== null) {
          const [x, y] = hook(box)
          shadow(g, x + S * 0.02, y + S * 0.18, S * 0.2, S * 0.3, 0.16, '30,60,80')
          keys(g, x, y, hang)
        }
        if (!dry) {
          // the door still keeps the room's light out, or the kitchen's falls in
          g.fillStyle = `rgba(8,14,20,${0.72 * (1 - smooth(open / 50))})`
          g.fillRect(box.x, box.y, box.w, box.h)
        }
      })
    }
    door(g, box, open, print)
    g.restore()
  }
  const door = (g, box, open, print) => {
    const a = open * RAD
    if (dry) {
      mark(g, box.x + box.w * Math.cos(a), box.y)
      print?.(g)
      return
    }
    const pic = art.door
    const z = pic.width / box.w
    const cap = Math.min(S * 0.05, box.h * 0.3)
    const face = (to) => {
      // its ends stay as they are, the middle gives
      const mid = box.h - cap * 2
      const src = Math.min(pic.height - cap * 2 * z, mid * z)
      to.drawImage(pic, 0, 0, pic.width, cap * z, box.x, box.y, box.w, cap)
      to.drawImage(pic, 0, (pic.height - src) / 2, pic.width, src, box.x, box.y + cap - 0.5, box.w, mid + 1)
      to.drawImage(pic, 0, pic.height - cap * z, pic.width, cap * z, box.x, box.y + box.h - cap, box.w, cap)
      print?.(to)
    }
    if (open < 0.05) return inside(g, box, () => face(g))
    const page = sheet('door').getContext('2d')
    page.setTransform(1, 0, 0, 1, 0, 0)
    page.clearRect(0, 0, page.canvas.width, page.canvas.height)
    page.setTransform(scale, 0, 0, scale, 0, 0)
    inside(page, box, () => face(page))
    const [far, n, cy] = [S * 2.7, 60, box.y + box.h / 2]
    const seen = (d) => [d * Math.cos(a) * (far / (far - d * Math.sin(a))), far / (far - d * Math.sin(a))]
    for (let i = 0; i < n; i++) {
      const [d0, d1] = [(i / n) * box.w, ((i + 1) / n) * box.w]
      const [[xa, ka], [xb, kb]] = [seen(d0), seen(d1)]
      const [l, r, k] = [Math.min(xa, xb), Math.max(xa, xb), (ka + kb) / 2]
      if (xb > xa) g.drawImage(page.canvas, (box.x + d0) * scale, box.y * scale, (d1 - d0) * scale, box.h * scale, box.x + l, cy - (box.h * k) / 2, r - l + 0.7, box.h * k)
      else {
        // past square: its white inner side
        g.fillStyle = blend('#aebfc6', '#e9f1f3', i / n)
        g.fillRect(box.x + l, cy - (box.h * k) / 2, r - l + 0.7, box.h * k)
      }
      g.fillStyle = `rgba(20,14,0,${0.34 * Math.sin(Math.min(a, 1.5)) * (xb > xa ? 1 : 0.3)})`
      g.fillRect(box.x + l, cy - (box.h * k) / 2, r - l + 0.7, box.h * k)
    }
  }

  // ---- band 2: the quilt ----
  /** It falls over the band from its upper edge: down 0 to 1. sway: how it still swings. */
  const quilt = (g, box, down, sway = 0) => {
    const y = box.y + box.h * down
    if (dry) return mark(g, box.x, y)
    if (down <= 0) return
    const pic = art.quilt
    const src = { x: pic.width * 0.02, y: pic.height * 0.262, w: pic.width * 0.96, h: pic.height * 0.3 }
    const z = Math.max(box.w / src.w, (box.h * 1.06) / src.h)
    inside(g, { ...box, h: box.h * Math.min(1, down) }, () => {
      const n = 26
      const long = src.h * z
      for (let i = 0; i < n; i++) {
        const p = i / n
        const shift = Math.sin(p * 5 + sway * 7) * sway * S * 0.03 * p
        g.drawImage(pic, src.x, src.y + src.h * p, src.w, src.h / n + 1, box.x - (src.w * z - box.w) / 2 + shift, y - long + long * p, src.w * z, long / n + 1.5)
      }
      const f = g.createLinearGradient(0, box.y, 0, box.y + S * 0.12)
      f.addColorStop(0, 'rgba(6,24,16,.5)')
      f.addColorStop(1, 'rgba(6,24,16,0)')
      g.fillStyle = f
      g.fillRect(box.x, box.y, box.w, S * 0.12)
    })
  }

  // ---- band 3: the tap ----
  const TAP = { mouth: [0.724, 0.343], end: [0.724, 0.885] } // of the picture
  /** The sink in its box. string: how far down it has slid (0 to 1). drop: { k: 0 forming to 1 let go, y: 0 at the tap to 1 in the sink }. */
  const tap = (g, u, box, { string = 0, drop = null, ring: hits = [] }) =>
    inside(g, box, () => {
      const pic = art.tap
      const z = Math.max(box.w / pic.width, box.h / pic.height)
      const top = box.y + (box.h - pic.height * z) * 0.18
      const left = box.x + (box.w - pic.width * z) / 2
      const on = ([x, y]) => [left + pic.width * z * x, top + pic.height * z * y]
      if (dry) return mark(g, ...on([TAP.mouth[0], mix(TAP.mouth[1], TAP.end[1], drop?.y ?? 0)])), mark(g, box.x, box.y)
      g.drawImage(pic, left, top, pic.width * z, pic.height * z)
      if (string > 0) {
        g.save()
        g.beginPath()
        g.rect(left + pic.width * z * 0.66, top + pic.height * z * 0.27, pic.width * z * 0.12, pic.height * z * 0.62 * string)
        g.clip()
        g.drawImage(art['tap-string'], left, top, pic.width * z, pic.height * z)
        g.restore()
      }
      const [ex, ey] = on(TAP.end)
      for (const s of hits) {
        if (s <= 0 || s > 0.7) continue
        g.strokeStyle = `rgba(150,60,40,${0.5 * (1 - s / 0.7)})`
        g.lineWidth = S * 0.004
        g.beginPath()
        g.ellipse(ex, ey, S * 0.2 * out(s / 0.7, 3), S * 0.03 * out(s / 0.7, 3), 0, 0, 7)
        g.stroke()
        for (let i = 0; i < 5; i++) {
          const a = -Math.PI / 2 + (i - 2) * 0.42
          const [vx, vy] = [Math.cos(a) * S * 0.42, Math.sin(a) * S * 0.62]
          bead(g, ex + vx * s, ey + vy * s + S * 2.2 * s * s, S * 0.0075 * (1 - s / 0.7))
        }
      }
      if (drop && drop.y < 1) {
        const [x, y] = on([TAP.mouth[0], mix(TAP.mouth[1], TAP.end[1], drop.y)])
        bead(g, x, y + S * 0.006, S * 0.019 * drop.k, 1 + 0.5 * clamp(1 - drop.k) + (drop.y > 0 && !string ? 0.35 : 0))
      }
    })
  /** A drop of water: it shows the wall upside down, dark at its edge and with one light. */
  const bead = (g, x, y, r, tall = 1) => {
    if (dry || r < 0.4) return
    put(g, x, y, 0, r, r * tall, () => {
      const f = g.createLinearGradient(0, -1.4, 0, 1)
      for (const [at, c] of [[0, '#b83a20'], [0.45, '#f08a6c'], [0.8, '#ffe4d8'], [1, '#c9684e']]) f.addColorStop(at, c)
      g.fillStyle = f
      g.beginPath()
      g.moveTo(0, -1.7)
      g.bezierCurveTo(0.3, -0.9, 1, -0.5, 1, 0.1)
      g.arc(0, 0.1, 1, 0, Math.PI)
      g.bezierCurveTo(-1, -0.5, -0.3, -0.9, 0, -1.7)
      g.fill()
      g.fillStyle = '#ffffff'
      g.beginPath()
      g.ellipse(-0.36, -0.12, 0.16, 0.3, 0.4, 0, 7)
      g.fill()
    })
  }

  // ---- the caption: two or three words on a black strip, swapped at once ----
  const groups = (say) => {
    const all = []
    for (const w of say) {
      const last = all.at(-1)
      if (!last || w[4] || last.length > 2 || /[.,?!:]$/.test(last.at(-1)[2]) || w[0] - last.at(-1)[1] > 0.4) all.push([w])
      else last.push(w)
    }
    return all
  }
  const caption = (g, u, part, say) => {
    const said = groups(say).findLast((words) => now >= words[0][0] - 0.05)
    if (!said || now > said.at(-1)[1] + 0.7) return
    const line = said.map((w) => w[2]).join(' ')
    const px = part.size
    const w = wide(line, px, 700) + S * 0.044
    if (dry) return
    g.fillStyle = '#050607'
    g.fillRect(part.x + part.w / 2 - w / 2, part.y, w, part.h)
    text(g, line, part.x + part.w / 2, part.y + part.h / 2 + px * 0.34, px, part.color, 700, 'center')
  }

  // ---- the kitchen, and who speaks in it ----
  const PLATE = [1296, 1920]
  const SPOT = [628, 1012] // where its eyes are in the picture of the kitchen
  // ---- a figure of this film's own, in KAPE's place ----
  let own = null
  const layers = {}
  const layer = (name, w, h) => {
    const c = (layers[name] ??= document.createElement('canvas'))
    if (c.width !== w || c.height !== h) (c.width = w), (c.height = h)
    const p = c.getContext('2d')
    p.setTransform(1, 0, 0, 1, 0, 0)
    p.globalCompositeOperation = 'source-over'
    p.globalAlpha = 1
    p.clearRect(0, 0, w, h)
    return p
  }
  let drawn = ''
  /** Who is in the picture: KAPE, or the figure given to motion.yours, with the light of the place laid on it. all: as kape.draw takes it. */
  const someone = (g, u, all) => {
    if (!own) return kape.draw(g, u, all)
    const { x, y, pix, light = {}, blink = [] } = all
    const [since, pose] = all.pose.reduce((last, k) => (u >= k[0] - 1e-6 ? k : last), all.pose[0])
    const m = g.getTransform()
    const q = Math.ceil(clamp(Math.hypot(m.a, m.b) * pix, 0.5, 4) * 2) / 2
    const [w, h] = [600 * q, 720 * q]
    const key = JSON.stringify([u, pose, q, light], (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v))
    if (key !== drawn) {
      drawn = key
      const p = layer('own', w, h)
      p.setTransform(q, 0, 0, q, 300 * q, 300 * q)
      p.lineJoin = p.lineCap = 'round'
      p.save()
      own(p, { pose, since: u - since, now: u, blink: blink.some((b) => u >= b && u < b + 0.12) })
      p.restore()
      const lit = layer('lit', w, h)
      lit.drawImage(layers.own, 0, 0)
      lit.globalCompositeOperation = 'multiply'
      lit.fillStyle = blend(light.shade, '#f0e4d6', 0.5)
      lit.fillRect(0, 0, w, h)
      for (const [color, k] of light.top) {
        const f = lit.createLinearGradient(0, 188 * q, 0, 460 * q)
        f.addColorStop(0, color)
        f.addColorStop(1, `${color}00`)
        lit.fillStyle = f
        lit.globalCompositeOperation = 'soft-light'
        lit.globalAlpha = Math.min(1, k * 1.6)
        lit.fillRect(0, 0, w, h)
        lit.globalAlpha = 1
      }
      lit.globalCompositeOperation = 'destination-in'
      lit.drawImage(layers.own, 0, 0)
      // the side of it that looks to a light: what is left when its own shape, a little further from the light, is taken away
      const rim = (color, k, dx, dy) => {
        if (k <= 0.01) return
        const e = layer('rim', w, h)
        e.drawImage(layers.own, 0, 0)
        e.globalCompositeOperation = 'destination-out'
        e.drawImage(layers.own, dx * q, dy * q)
        e.globalCompositeOperation = 'source-in'
        e.fillStyle = color
        e.fillRect(0, 0, w, h)
        lit.globalCompositeOperation = 'lighter'
        lit.globalAlpha = Math.min(1, k)
        lit.drawImage(layers.rim, 0, 0)
        lit.globalAlpha = 1
      }
      for (const [color, k, dx, dy] of light.edge ?? []) rim(color, k * 0.8, dx * 3, dy * 3)
    }
    const s = u - since
    const hop = 0.9 * Math.sin(u * 2.2) - (since < 0 || s > 0.5 ? 0 : 7 * Math.exp(-s * 13) * Math.cos(s * 26))
    g.drawImage(layers.lit, x - 300 * pix, y + (hop - 300) * pix, 600 * pix, 720 * pix)
  }
  /**
   * What this film brings instead of KAPE and the kitchen. Call it after motion.speaker(null), in every Scene, with the same things.
   * figure(g, { pose, since, now, blink }): draws the one this film is about. The middle between its eyes is at 0, 0,
   * the top of its head at -112, its soles at 270, its body 95 to each side; it has 300 to each side and above it. pose: the name the Scene gives
   * for this moment, since: for how many seconds. Give it plain colours in full light: the light of the place is laid on it here.
   * pictures: { name: (g) => ... }: drawn in place of the picture of that name, from corner to corner of a box as large as that one
   * (style.md has the sizes). What is not painted lets through what is behind it.
   */
  const yours = ({ figure, pictures = {} }) => {
    own = figure ?? own
    return (motion.ready = motion.ready.then(() => {
      for (const [name, draw] of Object.entries(pictures)) {
        if (!art[name]) throw new Error(`Room tone has no picture "${name}", only ${PICTURES.join(', ')}`)
        const c = Object.assign(document.createElement('canvas'), { width: art[name].width, height: art[name].height })
        const p = c.getContext('2d')
        p.lineJoin = p.lineCap = 'round'
        draw(p)
        art[name] = c
      }
    }))
  }
  const speaker = (video) => {
    live = video
    return (motion.ready = Promise.all([face.load(), mono.load(), video ? video.ready : kape.ready, loadArt()]))
  }
  /**
   * The kitchen in a box. zoom: 1 is the card, 1.5 the whole picture. eyes: [x, y] in the picture. calm: the fridge is off (0 or 1),
   * quilt: how far it hangs down. noise: how much all of it shakes. behind(g): drawn between the room and the speaker.
   */
  const studio = (g, u, box, { zoom = 1, eyes, act, calm = 0, hung = 0, noise = 0, behind, table = 0, foot = 0, dim = 0, part }) =>
    inside(g, box, () => {
      const [ex, ey] = eyes
      const b = buzz(u, noise, 4)
      const breath = Math.sin(u * 0.9) * S * 0.0016
      const z = 0.87 * (S / 1080) * zoom ** 1.02
      const layer = (pic, near, x0, y0, w) => {
        const k = z * near
        g.drawImage(pic, ex + (x0 - SPOT[0]) * k + breath * near + b.x * 0.5, ey + (y0 - SPOT[1]) * k + b.y * 0.5, w * k, ((w * pic.height) / pic.width) * k)
      }
      if (dry) {
        mark(g, ex, ey)
        mark(g, ex - 400 * z, ey - 400 * z)
        behind?.(g)
        return
      }
      g.imageSmoothingQuality = 'medium'
      if (live) {
        const f = live.frame
        const [w, h] = [f.videoWidth || f.width, f.videoHeight || f.height]
        const k = Math.max(box.w / w, box.h / h) * (part.zoom ?? 1)
        g.drawImage(f, box.x + box.w / 2 - (w * k) / 2 + (part.shiftX ?? 0), box.y + box.h / 2 - (h * k) / 2 + (part.shiftY ?? 0), w * k, h * k)
        behind?.(g)
        return
      }
      layer(calm ? art.calm : art.room, 1, 0, foot * 0.8 / z, PLATE[0])
      if (hung > 0) {
        // the line first, then the cloth falls open under it
        const top = ey + foot * 0.8 + (430 - SPOT[1]) * z
        const long = 780 * z
        g.save()
        g.beginPath()
        g.rect(-W, top - S, W * 3, S + long * Math.min(1, hung))
        g.clip()
        g.translate(0, -long * Math.max(0, 1 - hung) * 0.35)
        shadow(g, ex, top + long * 0.62, S * 1.5 * zoom, long * 1.3, 0.35)
        layer(art.quilt, 1, 0, foot * 0.8 / z, PLATE[0])
        g.restore()
      }
      if (dim > 0) {
        // the room goes quiet: only the lamp above it is left
        g.fillStyle = `rgba(6,14,14,${0.78 * dim})`
        g.fillRect(-W, -H, W * 3, H * 3)
        shadow(g, ex, ey - 150 * act.pix, 420 * act.pix, 460 * act.pix, 0.3 * dim, '255,206,130')
      }
      behind?.(g)
      // its shadow on what is behind it, then KAPE in the light of the lamp above and the window at its right
      const pix = act.pix * (S / 1080)
      shadow(g, ex + 26 * pix, ey + 34 * pix, 270 * pix, 330 * pix, 0.42, '10,14,10')
      const snap = (v) => Math.round(v / pix) * pix
      const whole = Math.abs(act.pix - Math.round(act.pix)) < 0.01
      const at = { x: whole ? snap(ex + b.x) : ex + b.x, y: whole ? snap(ey + b.y) : ey + b.y }
      someone(g, now, { ...act, ...at, pix, light: { shade: blend('#d9c9b4', '#b3a290', dim), top: [['#ffdca6', 0.42 + 0.2 * dim]], edge: [['#ffd08a', 0.62, 0, 1], ['#86a4ff', 0.3, -1, 0]] } })
      // the lamp's light also lies in the air in front of it
      shadow(g, ex - 30 * pix, ey - 130 * pix, 330 * pix, 220 * pix, 0.1, '255,214,150')
      if (table > 0) layer(art.table, 1, -26, mix(520, -214, table) + foot / z, PLATE[0] * 1.04)
      if (table > 0 && dim > 0) {
        const f = g.createLinearGradient(0, ey + foot + 130 * act.pix, 0, H)
        f.addColorStop(0, `rgba(6,10,10,0)`)
        f.addColorStop(1, `rgba(6,10,10,${0.7 * dim})`)
        g.fillStyle = f
        g.fillRect(-W, ey + foot + 138 * act.pix, W * 3, H)
      }
      mic(g, box, z, ex, ey + foot, b)
    })
  const mic = (g, box, z, ex, ey, b) => {
    const w = 560 * z * 1.08
    const x = ex - 640 * z * 1.04
    const y = ey + 40 * z * 1.08
    g.drawImage(art.mic, x + b.x, y + b.y, w, w)
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    ready: face.load(), page, film, C, RAD, clamp, mix, smooth, out, into, hash, spring, enter, ring, blend, shake, camera, put, shadow, text, wide, fit, letters, mark, sheet,
    ground, buzz, wave, outline, stack, inside, cover, name, track, tick, fix, fridge, door, hook, keys, quilt, tap, bead, caption, speaker, yours, studio, still,
    get dry() { return dry },
  }
  return motion
})()
