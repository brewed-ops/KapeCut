// The motion helper of this Style. A Scene loads it after kc-parts.js and kape.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. The font is found beside this file.
//
//   motion.speaker(null)                        KAPE speaks, or: motion.speaker(kcVideo('../speaker.mp4')) for a Video file
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 18 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Wash Type', `url("${new URL('fonts/anybody-black.woff2', here).href}")`, { weight: '900' })
  document.fonts.add(face)
  const C = { cream: '#f8f1e0', coral: '#f2583a', mint: '#8fc2a6', dark: '#10221b', lamp: '#ffc97d' }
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
  const TIGHT = -0.03
  const setFont = (g, px, weight = 600) => ((g.font = `${weight} ${px}px 'Wash Type'`), (g.letterSpacing = `${TIGHT * px}px`))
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

  const HEAVY = 900
  // ---- pictures ----
  const art = {}
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
  const PICTURES = ['room', 'bench', 'front', 'glass', ...MONTHS, 'lunch']
  const made = {} // the pictures this film draws itself
  const loadArt = () => Promise.all(PICTURES.filter((name) => !made[name]).map((name) => ((art[name] = new Image()), (art[name].src = new URL(`pictures/${name}.webp`, here).href), art[name].decode())))
  const speaker = (video) => {
    live = video
    return (motion.ready = Promise.all([face.load(), kape.ready, video?.ready, loadArt()]))
  }

  // ---- words: heavy, wet, and pressed flat when they land ----
  /**
   * A word in its Part. It falls in from above, squashes on its line and stands up again, letter after letter.
   * away: when it is sucked out again, towards to: [x, y].
   */
  const word = (g, u, part, { away = Infinity, to = [W / 2, H / 2], gap = 0.028, shade = 'rgba(6,20,14,.6)' } = {}) => {
    const s = u - part.from
    if (s < 0 || u > away + 0.5) return
    const px = fit(part, HEAVY)
    const base = part.y + part.h * 0.5 + px * 0.35
    const left = part.x + (part.align === 'center' ? (part.w - wide(part.text, px, HEAVY)) / 2 : 0)
    letters(part.text, px, HEAVY).forEach((l, i) => {
      if (l.char === ' ') return
      const t = s - i * gap
      if (t <= 0) return
      const fall = clamp(t / 0.13)
      const wob = ring(t - 0.13, 27, 9)
      const gone = into((u - away - i * 0.012) / 0.3, 2.2)
      if (gone >= 1) return
      const x = mix(left + l.x + l.w / 2, to[0], gone)
      const y = mix(base - (1 - fall * fall) * S * 0.5, to[1], gone)
      put(g, x, y, 160 * gone * (i % 2 ? 1 : -1), (1 + 0.34 * wob) * (1 - gone), (1 - 0.42 * wob) * (1 + 0.5 * (1 - fall)) * (1 - gone), () => {
        if (dry) return mark(g, 0, 0)
        g.shadowColor = shade
        g.shadowBlur = px * 0.16 * scale
        g.shadowOffsetY = px * 0.05 * scale
        text(g, l.char, 0, 0, px, part.color, HEAVY, 'center')
        g.shadowColor = 'transparent'
      })
    })
  }
  /** A speech bubble around the text of a Part, blown up from the end of its tail. side: -1 the tail is at its left. */
  const bubble = (g, u, part, { side = -1, fill = '#ffffff', until = Infinity } = {}) => {
    const s = u - part.from
    if (s <= 0 || u > until) return
    const px = fit(part, HEAVY)
    const w = wide(part.text, px, HEAVY) + px * 1.1
    const h = px * 1.75
    const [tx, ty] = [side < 0 ? w * 0.16 : w * 0.84, h * 1.34]
    const k = spring(s, 300, 15)
    put(g, part.x + tx, part.y + ty, 2.5 * side * (1 - k) * 4 - side * 1.6, k, k, () => {
      if (dry) return mark(g, 0, 0), mark(g, -w * 0.5, -h)
      g.translate(-tx, -ty)
      g.shadowColor = 'rgba(40,20,5,.35)'
      g.shadowBlur = px * 0.3 * scale
      g.shadowOffsetY = px * 0.12 * scale
      g.fillStyle = fill
      g.beginPath()
      g.moveTo(tx + px * 0.1 * side, h * 0.7)
      g.quadraticCurveTo(tx + px * 0.1 * side, h * 1.05, tx, ty)
      g.quadraticCurveTo(tx - px * 0.6 * side, h * 1.12, tx - px * 0.85 * side, h * 0.7)
      g.fill()
      g.beginPath()
      g.roundRect(0, 0, w, h, h * 0.46)
      g.fill()
      g.shadowColor = 'transparent'
      text(g, part.text, px * 0.55, h * 0.5 + px * 0.35, px, part.color, HEAVY)
    })
  }

  // ---- the photos of a year ----
  // the ones someone is in: the picture, how it stands there, its place and size
  const IN = { may: ['idle', 0.24, 0.52], jul: ['jump', 0.74, 0.4], aug: ['wave', 0.2, 0.5], dec: ['celebrate', 0.5, 0.34], feb: ['arms-wide', 0.5, 0.5], sep: ['laptop', 0.25, 0.52] }
  const SIDE = 330
  /** A photo with its white edge, kept. washed: 0 to 1, how much of it is gone. soft: out of focus. */
  const print = (name, washed = 0, soft = false, person = false) => {
    const key = `print-${name}-${washed}-${soft}-${person}`
    if (sheets.has(key)) return sheets.get(key)
    const size = SIDE + 80
    const c = sheet(key, size, size)
    const p = c.getContext('2d')
    if (soft) {
      p.filter = 'blur(9px)'
      p.drawImage(print(name, washed, false, person), 0, 0)
      p.filter = 'none'
      return c
    }
    p.translate(40, 40)
    p.shadowColor = 'rgba(4,18,12,.45)'
    p.shadowBlur = 20
    p.shadowOffsetY = 10
    p.fillStyle = '#fbfaf4'
    p.fillRect(0, 0, SIDE, SIDE)
    p.shadowColor = 'transparent'
    const e = 16
    p.save()
    p.beginPath()
    p.rect(e, e, SIDE - e * 2, SIDE - e * 2)
    p.clip()
    p.imageSmoothingQuality = 'high'
    p.drawImage(art[name], e, e, SIDE - e * 2, SIDE - e * 2)
    if (person && IN[name] && !own) {
      const [pose, x, y] = IN[name]
      kape.draw(p, 0, { x: Math.round(SIDE * x), y: Math.round(SIDE * y), pix: 1, pose: [[-9, pose]] })
    }
    if (washed) {
      // the colours run first, then the picture
      p.globalCompositeOperation = 'saturation'
      p.fillStyle = `rgba(128,128,128,${Math.min(1, washed * 1.1)})`
      p.fillRect(0, 0, SIDE, SIDE)
      p.globalCompositeOperation = 'source-over'
      p.fillStyle = `rgba(250,249,243,${washed ** 1.4})`
      p.fillRect(0, 0, SIDE, SIDE)
    }
    p.restore()
    return c
  }
  /** A photo with its middle at 0, 0, w wide. */
  const photo = (g, name, w, { washed = 0, soft = false, someone: person = false } = {}) => {
    if (dry) return mark(g, -w / 2, -w / 2), mark(g, w / 2, w / 2)
    const k = w / SIDE
    g.drawImage(print(name, Math.round(washed * 12) / 12, soft, person), -w / 2 - 40 * k, -w / 2 - 40 * k, w + 80 * k, w + 80 * k)
  }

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
      lit.fillStyle = blend(light.shade, '#d8c8b4', 0.45) // the green of the tiles, but skin stays skin in the dark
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
   * What this film brings instead of KAPE and the photos of its year. Call it after motion.speaker(null), in every Scene, with the same functions.
   * figure(g, { pose, since, now, blink }): draws the one this film is about. The middle between its eyes is at 0, 0,
   * the top of its head at -112, the seat it sits on at 214, its soles at 270, its body 95 to each side; it has 300 to each side and above it. pose: the name the Scene gives
   * for this moment, since: for how many seconds. Give it plain colours in full light: the light of the place is laid on it here.
   * pictures: { name: (g) => ... }: a picture drawn in place of the one of that name ('jan' to 'dec', and 'lunch', the one that keeps its colour), from corner to corner of a box of 400 x 400.
   */
  const yours = (mine) => {
    own = mine.figure ?? own
    for (const [name, draw] of Object.entries(mine.pictures ?? {})) {
      const c = Object.assign(document.createElement('canvas'), { width: 600, height: 600 })
      const p = c.getContext('2d')
      p.scale(1.5, 1.5)
      draw(p)
      made[name] = art[name] = c
    }
  }

  // ---- the laundrette ----
  // all of it is laid out for 1080 x 1920 and grows with S
  const DRUM = [540, 960, 178] // the open drum behind the bench: its middle and how wide it is, from the middle
  const SEAT = 1404
  /**
   * The room with everything in it. cam: { zoom, x, y, r } about the drum. spin: how far the drum has turned, in degrees;
   * lamp: 0 to 1, how much light comes out of it; night: 0 to 1, how dark the room is; act: say and blink for the speaker.
   * back(g), front(g): what flies behind the speaker and before them, in 1080ths.
   */
  const room = (g, u, part, { cam = {}, spin = 0, lamp = 0.3, night = 0, act = {}, drop = 0, back, front }) => {
    const k = S / 1080
    const hand = { x: S * 0.003 * Math.sin(u * 1.3), y: S * 0.003 * Math.sin(u * 1.8 + 1), r: 0.18 * Math.sin(u * 0.9) }
    camera(g, { x: (cam.x ?? 0) + hand.x, y: (cam.y ?? 0) + hand.y, r: (cam.r ?? 0) + hand.r, zoom: cam.zoom ?? 1 }, () => {
      g.scale(k, k)
      if (H !== 1920 * k) g.translate(0, (H / k - 1920) / 2)
      if (dry) return mark(g, 400, 700), mark(g, 760, 1250), back?.(g), front?.(g)
      g.imageSmoothingQuality = 'medium'
      // drop: 1 before the speaker lands on the bench, 0 when seated
      const full = (pic, near) => g.drawImage(pic, -135 + (hand.x / k) * near, -40 + (hand.y / k) * near, 1350, (1350 * pic.height) / pic.width)
      if (live) {
        // the video is the room: what flies goes round the one in it
        const f = live.frame
        const [w, h] = [f.videoWidth || f.width, f.videoHeight || f.height]
        const z = Math.max(1080 / w, 1920 / h) * 1.1 * (part.zoom ?? 1)
        g.drawImage(f, 540 - (w * z) / 2 + (part.shiftX ?? 0) / k, 960 - (h * z) / 2 + (part.shiftY ?? 0) / k, w * z, h * z)
        if (night) (g.fillStyle = `rgba(5,20,14,${0.5 * night})`), g.fillRect(-1080, -1920, 3240, 5760)
        back?.(g)
        front?.(g)
        return
      }
      full(art.room, -0.5)
      // the drum turns: the round piece of the same picture
      g.save()
      g.beginPath()
      g.arc(DRUM[0], DRUM[1], DRUM[2] * 0.93, 0, 7)
      g.clip()
      g.translate(DRUM[0], DRUM[1])
      g.rotate(spin * RAD)
      g.translate(-DRUM[0], -DRUM[1])
      full(art.room, 0)
      g.restore()
      if (night > 0) {
        g.save()
        g.globalCompositeOperation = 'multiply'
        g.fillStyle = blend('#ffffff', '#36584c', night)
        g.fillRect(-1080, -1920, 3240, 5760)
        g.restore()
      }
      const beam = (r, a) => {
        g.save()
        g.globalCompositeOperation = 'lighter'
        const l = g.createRadialGradient(DRUM[0], DRUM[1], 20, DRUM[0], DRUM[1], r)
        l.addColorStop(0, `rgba(255,190,105,${a})`)
        l.addColorStop(0.35, `rgba(255,170,80,${a * 0.36})`)
        l.addColorStop(1, 'rgba(255,150,60,0)')
        g.fillStyle = l
        g.fillRect(DRUM[0] - r, DRUM[1] - r, r * 2, r * 2)
        g.restore()
      }
      if (lamp > 0) beam(760, 0.62 * lamp)
      back?.(g)
      full(art.bench, 0.3)
      if (night > 0) {
        // the bench is in the dark as well; only its own shape is tinted
        const b = sheet('bench-night')
        const p = b.getContext('2d')
        p.setTransform(scale, 0, 0, scale, 0, 0)
        p.globalCompositeOperation = 'source-over'
        p.clearRect(0, 0, 1350, 2000)
        p.drawImage(art.bench, -135, -40, 1350, 2000)
        p.globalCompositeOperation = 'source-in'
        p.fillStyle = '#08190f'
        p.fillRect(-135, -40, 1350, 2000)
        g.globalAlpha = 0.56 * night
        g.drawImage(b, 0, 0, b.width / scale, b.height / scale)
        g.globalAlpha = 1
      }
      const pix = 2
      shadow(g, 540, SEAT - 4, 460, 60, 0.6, '30,16,6')
      const st = own ? 214 : kape.tall('sit')
      const y = Math.round((SEAT + 8 - st * pix - 940 * drop) / pix) * pix
      shadow(g, 540, y + 60, 420, 560, 0.3 * (1 - lamp * 0.6), '6,22,15')
      someone(g, now, {
        pose: [[-9, 'sit']], ...act, pix, x: 540, y,
        // tubes above, green from the tiles, and the warm drum at its back
        light: { shade: blend('#dbe6d6', '#6f9180', night), top: [['#f2fff2', 0.4 * (1 - night)], ['#ffc27a', 0.3 * lamp]], edge: [['#f4fff4', 0.6 * (1 - night * 0.8), 0, 1], ['#ffb45e', lamp, 1, 0], ['#ffb45e', lamp, -1, 0], ['#ffd59a', 0.7 * lamp, 0, 2]] },
      })
      front?.(g)
    })
  }

  // ---- the storm ----
  const MANY = 132
  const BEAT = (n) => 6.6 * (1 - (1 - n / 12) ** 1.35) // when month n begins: slow at first, then faster and faster
  const END = 7.2
  const LAST = 84 // the drum gives all it has left: these come on top, in the last two seconds and a half
  const PIECES = Array.from({ length: MANY + LAST }, (_, i) => {
    const late = i >= MANY
    const m = late ? 10 + (i % 2) : Math.floor((i / MANY) * 12)
    const born = late ? mix(4.7, END - 0.25, ((i - MANY) / LAST) ** 0.8) : mix(BEAT(m), m < 11 ? BEAT(m + 1) : END + 0.7, (i / MANY) * 12 - m) - Math.min(1.15, 0.15 + 0.4 * m)
    return { i, m, late, born, a: i * 2.399, far: 0.82 + 0.5 * hash(i * 1.7), size: 190 + 90 * hash(i * 3.3), turn: (hash(i * 5.1) - 0.5) * 2, flips: 1.5 + 2.5 * hash(i * 7.7), hangs: 0.7 + 0.8 * hash(i * 2.9), floor: hash(i * 9.3), someone: i % 2 === 1 }
  })
  const DEEP = 3.9 // from the lens to the bench, in the same measure as z
  /** Where a photo is, t seconds into the storm: { x, y, z, s, r, yaw }, or null. */
  const flight = (p, t) => {
    const life = 2.7 - 0.09 * p.m + (p.late ? 0.75 : 0)
    const k = (t - p.born) / life
    if (k <= 0 || k >= 1) return null
    // out of the drum, round the one on the bench, then past the lens
    const z = k < 0.72 ? mix(1.9, -0.75, smooth(k / 0.72)) : mix(-0.75, -3.55, ((k - 0.72) / 0.28) ** 1.7)
    const s = DEEP / (DEEP + z)
    const a = p.a + (2.4 + 0.12 * p.m) * k * 1.9
    const r = mix(30, 540 * p.far, out(k / 0.5, 2))
    return { x: DRUM[0] + Math.cos(a) * r * s * 0.86, y: DRUM[1] - 30 + Math.sin(a) * r * s * 1.15, z, s: s * mix(0.25, 1, out(k / 0.3, 2)), r: p.turn * 40 * Math.sin(k * 5 + p.a), yaw: Math.cos(k * Math.PI * p.flips + p.a) }
  }
  /**
   * The photos of the storm at t. behind: only those behind the speaker, or only those before them. fall: seconds since they were let go.
   * white: 0 to 1, washed; on its own it follows t. Each photo pales in its own time: all at once would be a flash.
   */
  const storm = (g, t, { behind, fall = -1, white = clamp((t - 3.9) / 3.0) } = {}) => {
    const all = PIECES.map((p) => [p, flight(p, t)]).filter(([, f]) => f && f.z > 0 === behind).sort((a, b) => b[1].z - a[1].z)
    for (const [p, f] of all) {
      const w = p.size * f.s
      let { x, y, r } = f
      let flat = 1
      let yaw = Math.max(0.16, Math.abs(f.yaw)) * (f.yaw < 0 ? -1 : 1)
      if (fall >= 0) {
        // let go: each hangs a moment longer than it can, then falls like paper; far ones come to lie on the tiles
        const wait = 0.34 * hash(p.i * 4.1)
        const q = Math.max(0, fall - wait)
        const land = f.z > -0.35 ? mix(1500, 1880, p.floor) : 3400
        const down = 0.5 * 5200 * q * q
        y += down
        x += 60 * Math.sin(q * 6 + p.a) * Math.min(1, q * 2)
        if (y > land) {
          y = land
          flat = 0.34
          r = p.turn * 60
          yaw = 1
        } else r += p.turn * 90 * q
        if (y > 2500) continue
      }
      put(g, x, y, r, Math.abs(yaw), flat, () => photo(g, MONTHS[p.m], w, { washed: clamp(white * 1.4 - 0.4 * hash(p.i * 6.1)), soft: f.z < -1.7, someone: p.someone }))
    }
  }

  /** What was in the drum as well: white sheets that snow down for a second and cover the tiles. s: seconds since. before: those nearer than the bench. */
  const snow = (g, s, before) => {
    if (s < 0 || dry) return
    for (let i = 0; i < 74; i++) {
      const land = 1395 + 510 * (i / 74) ** 0.8
      if (land > 1500 !== before) continue
      const t = s - 0.75 * hash(i * 3.7)
      if (t <= 0) continue
      const w = mix(120, 250, (land - 1395) / 510)
      const y = -260 + 2300 * t + 900 * t * t
      const x = -70 + 1220 * hash(i * 8.9)
      const lies = y >= land
      const last = lies ? 1 : 0
      put(g, x + (lies ? 0 : 40 * Math.sin(t * 9 + i)), Math.min(y, land), (hash(i * 2.3) - 0.5) * 150 + (1 - last) * 60 * Math.sin(t * 7 + i), 1, lies ? 0.32 : 0.55 + 0.45 * Math.sin(t * 11 + i), () => photo(g, 'jan', w, { washed: 1 }))
    }
  }

  // ---- the machine from near ----
  const MOUTH = [540, 960, 366]
  /** The front of the machine fills the picture. inside(g): what is in the drum. door: 0 open to 1 shut. shiver: px. */
  const machine = (g, u, { cam = {}, spin = 0, door = 1, inside, lamp = 0.4, front }) => {
    const k = S / 1080
    camera(g, cam, () => {
      g.scale(k, k)
      if (H !== 1920 * k) g.translate(0, (H / k - 1920) / 2)
      if (dry) return mark(g, 300, 700), mark(g, 780, 1200), inside?.(g), front?.(g)
      g.imageSmoothingQuality = 'medium'
      const full = (pic) => g.drawImage(pic, -135, -40, 1350, 2000)
      full(art.front)
      g.save()
      g.beginPath()
      g.arc(MOUTH[0], MOUTH[1], MOUTH[2] * 1.2, 0, 7)
      g.clip()
      g.save()
      g.beginPath()
      g.arc(MOUTH[0], MOUTH[1], MOUTH[2] * 1.2, 0, 7)
      g.clip()
      g.translate(MOUTH[0], MOUTH[1])
      g.rotate(spin * RAD)
      g.translate(-MOUTH[0], -MOUTH[1])
      full(art.front)
      g.restore()
      inside?.(g)
      g.save()
      g.globalCompositeOperation = 'lighter'
      const l = g.createRadialGradient(MOUTH[0], MOUTH[1] - 60, 10, MOUTH[0], MOUTH[1], MOUTH[2] * 1.2)
      l.addColorStop(0, `rgba(255,196,120,${0.4 * lamp})`)
      l.addColorStop(1, 'rgba(255,150,60,0)')
      g.fillStyle = l
      g.fillRect(0, 400, 1080, 1100)
      g.restore()
      g.restore()
      // the door swings on its left side
      if (door > 0.02) {
        const hinge = MOUTH[0] - MOUTH[2] * 1.3
        g.save()
        g.translate(hinge, 0)
        g.transform(door, (1 - door) * 0.16, 0, 1, 0, -(1 - door) * 150)
        g.translate(-hinge, 0)
        g.fillStyle = `rgba(190,225,214,${0.1 + 0.16 * (1 - door)})`
        g.beginPath()
        g.arc(MOUTH[0], MOUTH[1], MOUTH[2], 0, 7)
        g.fill()
        const shine = g.createLinearGradient(260, 560, 760, 1300)
        shine.addColorStop(0.18, 'rgba(255,255,255,0)')
        shine.addColorStop(0.2, 'rgba(255,255,255,.2)')
        shine.addColorStop(0.36, 'rgba(255,255,255,.07)')
        shine.addColorStop(0.38, 'rgba(255,255,255,0)')
        g.fillStyle = shine
        g.fill()
        full(art.glass)
        g.restore()
      }
      front?.(g)
    })
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    page, film, speaker, yours, C, mix, clamp, smooth, out, into, hash, spring, ring, enter, blend, shake, camera, put, shadow, mark, wide, fit, text, art, word, bubble, photo, room, storm, snow, machine,
    MONTHS, BEAT, END, DRUM, MOUTH, still,
    get dry() { return dry }, get now() { return now },
  }
  return motion
})()
