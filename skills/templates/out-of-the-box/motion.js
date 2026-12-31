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
  const FONTS = [['Wall Letters', 'young-serif'], ['Label Type', 'courier-prime']].map(([name, file]) => new FontFace(name, `url("${new URL(`fonts/${file}.woff2`, here).href}")`))
  FONTS.forEach((f) => document.fonts.add(f))
  const fonts = Promise.all(FONTS.map((f) => f.load()))
  const C = { ink: '#221a12', side: '#5a271c', card: '#fbf8f0', wall: '#e8806c' }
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
  const FLOOR = 0.905 // of H: where things come to lie

  let cut = false // the speaker's video has a clear ground
  /** The speaker can come out of the frame. With a plain video the frame itself goes: it leans, reaches and jumps with the person in it. */
  const free = () => !live || cut

  // ---- the letters on the wall ----
  const wide = (text, px, font = 'Wall Letters') => {
    main.save()
    main.font = `100px '${font}'`
    const w = main.measureText(text).width / 100
    main.restore()
    return w * px
  }
  const fit = (part, font) => Math.min(part.size, part.w / wide(part.text, 1, font))
  /** One letter, cut out of black board: its side is seen below and at the right, and it throws a shadow on what is behind it. high: how far it is off the wall. */
  const letter = (g, char, x, y, r, px, color, { high = 1, sx = 1, sy = 1, a = 1 } = {}) => {
    if (dry) return mark(g, x, y)
    put(g, x, y, r, sx, sy, () => {
      g.globalAlpha *= a
      g.font = `${px}px 'Wall Letters'`
      g.textAlign = 'center'
      const turn = -r * RAD // the light does not turn with the letter
      const off = (k) => [Math.cos(turn) * k * 0.8 - Math.sin(turn) * k, Math.sin(turn) * k * 0.8 + Math.cos(turn) * k]
      const [dx, dy] = off(px * (0.03 + 0.05 * high))
      g.save()
      g.shadowColor = 'rgba(90,18,10,0.42)'
      g.shadowBlur = px * (0.03 + 0.1 * high) * scale
      ;[g.shadowOffsetX, g.shadowOffsetY] = [px * (0.05 + 0.1 * high) * scale, px * (0.05 + 0.12 * high) * scale]
      g.fillStyle = C.side
      g.fillText(char, dx * 0.4, dy * 0.4)
      g.restore()
      g.fillStyle = C.side
      for (let i = 4; i > 0; i--) { const [ox, oy] = off((px * 0.034 * i) / 4); g.fillText(char, ox, oy) }
      g.fillStyle = color
      g.fillText(char, 0, 0)
    })
  }
  const spots = (part) => {
    const px = fit(part)
    let x = part.x
    return [...part.text].map((char, i) => {
      const w = wide(char, px)
      x += w
      return { char, i, px, w, x: x - w / 2, y: part.y + part.h * 0.8 }
    })
  }
  /**
   * A word on the wall: its letters are pressed on one after the other, `lag` s apart. fall: when it comes loose (a moment, or undefined):
   * it swings on its first letter's nail, then all letters drop to the floor and stay there. pile: how many words lie there already. hits: [[when, how hard], ...] shake it.
   */
  const SWING = 0.52
  const word = (g, u, part, { fall, pile = 0, lag = 0.035, hits = [] } = {}) => {
    if (u < part.from || part.on === false) return
    const all = spots(part)
    const nail = [all[0].x, all[0].y - all[0].px * 0.42]
    const s = fall === undefined ? -1 : u - fall
    const swing = (q) => 52 * (1 - Math.exp(-q * 5) * Math.cos(q * 11))
    for (const l of all) {
      if (l.char === ' ') continue
      if (s < 0) {
        const q = u - part.from - l.i * lag
        if (q <= 0) continue
        const e = part.ease === undefined || part.ease === 'pop' ? spring(q, 520, 24) : enter({ ...part, from: 0 }, q)
        const shaken = hits.reduce((sum, [at, hard]) => sum + ring(u - at - l.i * 0.01, 30, 7) * hard, 0)
        letter(g, l.char, l.x, l.y - Math.abs(shaken) * l.px * 0.2, shaken * 9, l.px, part.color, { high: 1.6 * (1 - e), sx: mix(1.35, 1, e), sy: mix(1.35, 1, e), a: clamp(q / 0.05) })
      } else {
        // turned round the nail until the nail gives way
        const q = Math.min(s, SWING)
        const r = swing(q) * RAD
        const [dx, dy] = [l.x - nail[0], l.y - nail[1]]
        const [x, y] = [nail[0] + dx * Math.cos(r) - dy * Math.sin(r), nail[1] + dx * Math.sin(r) + dy * Math.cos(r)]
        if (s < SWING) letter(g, l.char, x, y, swing(q), l.px, part.color, { high: 0.6 })
        else drop(g, l, x, y, swing(q), s - SWING - l.i * 0.018, part.color, pile)
      }
    }
  }
  const FALL = 5.2 // of S, per second and second
  const lies = (l, x, pile) => ({ y: H * FLOOR + S * [0, 0.045, 0.012][pile % 3] + S * 0.05 * (hash(l.i * 3.1 + x) - 0.3), r: [84, -78, 172, 12, -96, 40][(l.i + pile * 2) % 6] + 14 * hash(l.i + 2 + pile), dx: S * (0.2 * (hash(l.i * 1.7 + x * 0.01 + pile) - 0.5) + [-0.04, 0.12, 0.3][pile % 3]) })
  /** A letter that falls from x, y: it hits the floor, jumps twice and lies. */
  const drop = (g, l, x, y, r, s, color, pile) => {
    const end = lies(l, l.x, pile)
    const G = FALL * S
    const h = end.y - y
    const t1 = Math.sqrt((2 * h) / G)
    let [yy, k] = [end.y, 1]
    if (s < 0) [yy, k] = [y, 0]
    else if (s < t1) (yy = y + 0.5 * G * s * s), (k = (s / t1) * 0.62)
    else {
      let [q, v] = [s - t1, G * t1 * 0.3]
      k = 0.62 + 0.38 * smooth(q / 0.5)
      for (let i = 0; i < 2; i++) {
        const t = (2 * v) / G
        if (q < t) { yy = end.y - v * q + 0.5 * G * q * q; break }
        q -= t
        v *= 0.4
      }
    }
    letter(g, l.char, x + end.dx * k, yy, mix(r, end.r, k), l.px, color, { high: 0.25, sy: mix(1, 0.72, clamp((k - 0.62) * 3)) })
  }
  /** When the letters of a word that comes loose at `fall` hit the floor. */
  const lands = (part, fall) => fall + SWING + Math.sqrt((2 * (H * FLOOR - part.y - part.h)) / (FALL * S))
  /** Letters that have been lying there since an earlier Scene. text: the word; x, y, w, h, size as its Part had them. */
  const lying = (g, part, pile = 0) => {
    for (const l of spots(part)) {
      const end = lies(l, l.x, pile)
      // turned round the nail they had moved: the same sum as in word
      const r = 52 * (1 - Math.exp(-SWING * 5) * Math.cos(SWING * 11)) * RAD
      const first = spots(part)[0]
      const nail = [first.x, first.y - first.px * 0.42]
      const x = nail[0] + (l.x - nail[0]) * Math.cos(r) - (l.y - nail[1]) * Math.sin(r)
      letter(g, l.char, x + end.dx, end.y, end.r, l.px, C.ink, { high: 0.25, sy: 0.72 })
    }
  }
  /** The card beside the picture. lines: [[since when, title, small line], ...]: it is typed anew, 24 letters a second. */
  const label = (g, u, x, y, lines) => {
    if (dry) return
    const [w, h] = [S * 0.36, S * 0.105]
    g.save()
    g.shadowColor = 'rgba(90,18,10,0.4)'
    g.shadowBlur = S * 0.012 * scale
    ;[g.shadowOffsetX, g.shadowOffsetY] = [S * 0.005 * scale, S * 0.007 * scale]
    g.fillStyle = C.card
    g.fillRect(x, y, w, h)
    g.restore()
    const [at, title, more] = lines.findLast(([t]) => u >= t) ?? lines[0]
    const n = Math.floor((u - at) * 24)
    g.fillStyle = C.ink
    g.font = `${S * 0.034}px 'Label Type'`
    g.fillText(title.slice(0, n), x + S * 0.02, y + S * 0.046)
    g.font = `${S * 0.024}px 'Label Type'`
    g.globalAlpha *= 0.72
    g.fillText(more.slice(0, Math.max(0, n - title.length)), x + S * 0.02, y + S * 0.082)
    g.globalAlpha /= 0.72
  }

  // ---- the place ----
  const pics = {}
  const picture = (name) => {
    const i = (pics[name] = new Image())
    i.src = new URL(`room/${name}.webp`, here).href
    return i.decode()
  }
  const PLACE = ['room', 'frame', 'painting', 'plinth', 'mug']
  /** The coffee on its plinth: x its middle, foot of the plinth at y. mug: null when it is gone, or { dx, dy, r } how it moves. */
  const TOP = 0.487 // how high the plinth is, of S
  const plinth = (g, u, x, y, mug = {}) => {
    if (dry) return mug && mark(g, x + (mug.dx ?? 0) * S, y - (mug.dy ?? 0) * S)
    const p = pics.plinth
    const w = S * 0.56
    const h = (w * p.height) / p.width
    shadow(g, x + S * 0.06, y - S * 0.005, S * 0.52, S * 0.07, 0.5, '40,18,4')
    g.drawImage(p, x - w / 2, y - h * 0.945, w, h)
    if (!mug) return
    const m = pics.mug
    const mw = S * 0.215
    const mh = (mw * m.height) / m.width
    const [mx, my] = [x + (mug.dx ?? 0) * S, y - TOP * S + (mug.dy ?? 0) * S]
    shadow(g, mx, y - TOP * S, mw * 0.8, S * 0.03, 0.45, '60,30,10')
    // it stands on the edge of its foot when it tips
    const edge = (mug.r ?? 0) > 0 ? mw * 0.24 : -mw * 0.24
    put(g, mx + edge, my, mug.r ?? 0, 1, 1, () => g.drawImage(m, -mw * 0.42 - edge, -mh * 0.93, mw, mh))
    if (Math.abs(mug.r ?? 0) < 4)
      for (let i = 0; i < 9; i++) {
        const s = (u * 0.34 + i / 9) % 1
        shadow(g, mx + Math.sin(s * 7 - u * 1.5) * S * 0.02 * s, my - mh * 0.8 - s * S * 0.17, S * mix(0.03, 0.07, s), S * 0.08, 0.34 * Math.sin(Math.PI * s), '255,250,240')
      }
  }

  // ---- who speaks ----
  /** cut: true for a video with a clear ground (a .webm with alpha): then the person comes out of the frame, before a painted sky. */
  const speaker = (video, asked = {}) => {
    live = video
    cut = Boolean(asked.cut)
    return (motion.ready = Promise.all([fonts, video ? video.ready : kape.ready, ...PLACE.map(picture)]))
  }
  /** The light on KAPE: a high window at the left, the coral wall gives some of it back. */
  const LIGHT = {
    fill: [0.78, 0.72, 0.7],
    lift: [0.015, 0.01, 0.004],
    lamps: [
      { x: -1.5, y: -1.5, z: 0.9, soft: 0.2, color: [1.5, 1.4, 1.22] },
      { x: 1.5, y: 0.3, z: 0.4, soft: 0.2, color: [0.5, 0.26, 0.2] },
    ],
  }
  /**
   * The wall with the picture on it. The speaker Part's box is what is seen through the frame. frame: { x, y (of S), r, s } how it hangs off its place;
   * plain: the same for a video that is not cut out, where the frame does what the speaker would do.
   * who: { pix: 3 in the picture, 4 leaning out of it, x, y (of S): off their place, out: they are before the frame, hide: not in the picture }.
   * walk: null, or { pix, x, y (eyes, of W and H), r }: the speaker has left and is before the wall, near to the camera.
   * wall(g): words, card; front(g): what stands before it all. zoom, at: the camera. varnish: 0 to 1, how much of an old painting it still is.
   */
  const scene = (g, u, part, { frame = {}, plain, who = {}, walk = null, act = {}, zoom = 1, at = [0.5, 0.45], hits = [], varnish = 0, wall, front }) => {
    const cam = shake(u, hits)
    const breath = [Math.sin(u * 0.7) * S * 0.002, Math.sin(u * 0.95 + 1) * S * 0.002]
    const f = free() ? frame : { ...frame, ...plain }
    const [bw, bh] = [part.w, part.h]
    const [cx, cy] = [part.x + bw / 2, part.y + bh / 2]
    camera(g, { x: cam.x + breath[0], y: cam.y + breath[1], r: cam.r * 0.5, zoom: cam.zoom * 1.01 * zoom }, () => {
      if (!dry) {
        const p = pics.room
        const w = W * 1.148
        g.imageSmoothingQuality = 'high'
        g.drawImage(p, W / 2 - w / 2, H / 2 - (w * p.height) / p.width / 2, w, (w * p.height) / p.width)
        // the high window's light lies on the wall and moves by a little
        g.save()
        g.globalCompositeOperation = 'soft-light'
        g.translate(W * 0.1 + u * S * 0.004, H * 0.2)
        g.transform(1, 0.34, 0, 1, 0, 0)
        for (let i = 0; i < 3; i++) {
          const ray = g.createLinearGradient(0, 0, W * 0.3, 0)
          ray.addColorStop(0, 'rgba(255,240,214,0)')
          ray.addColorStop(0.15, 'rgba(255,240,214,0.8)')
          ray.addColorStop(0.85, 'rgba(255,240,214,0.7)')
          ray.addColorStop(1, 'rgba(255,240,214,0)')
          g.fillStyle = ray
          g.fillRect(i * W * 0.31 - W * 0.05, -H * 0.12, W * 0.28, H * 0.55)
        }
        g.restore()
      }
      wall?.(g)
      /** What is seen of the video, over the box x, y, w, h. The face is kept at the middle and a third from the top. */
      const film = (x, y, w, h, k = 1) => {
        const v = live.frame
        const [vw, vh] = [v.videoWidth || v.width, v.videoHeight || v.height]
        const q = Math.max(w / vw, h / vh) * (part.zoom ?? 1) * k
        g.drawImage(v, x + w / 2 + (part.shiftX ?? 0) - (vw * q) / 2, y + h * 0.4 + (part.shiftY ?? 0) - vh * q * 0.4, vw * q, vh * q)
      }
      const person = (pix, ex, ey, still) => {
        if (!live) return void kape.draw(g, now, { ...act, pix: pix * (S / 1080), x: Math.round(ex), y: Math.round(ey), light: LIGHT, still })
        const k = pix / 3
        film(ex - (bw * k) / 2, ey - bh * 0.42 * k, bw * k, bh * k)
      }
      const solid = (draw, far = 1) => {
        // it stands off the wall: its shadow falls to the right and down
        g.save()
        g.shadowColor = 'rgba(60,12,6,0.5)'
        g.shadowBlur = S * 0.03 * far * scale
        ;[g.shadowOffsetX, g.shadowOffsetY] = [S * 0.022 * far * scale, S * 0.028 * far * scale]
        draw()
        g.restore()
      }
      const hang = () => put(g, cx + (f.x ?? 0) * S, cy + (f.y ?? 0) * S, f.r ?? 0, f.s ?? 1, f.s ?? 1, () => {
        if (dry) return mark(g, 0, 0), mark(g, bw / 2, -bh / 2)
        const eye = [(who.x ?? 0) * S, -bh * 0.08 + (live && who.out ? Math.max(0, who.y ?? 0) : who.y ?? 0) * S]
        const fw = (bw * 1.66) / 1.24
        const fh = (fw * pics.frame.height) / pics.frame.width
        shadow(g, S * 0.03, S * 0.05, fw * 1.25, fh * 1.22, 0.42, '86,16,8')
        g.save()
        g.beginPath()
        g.rect(-bw / 2 - 2, -bh / 2 - 2, bw + 4, bh + 4)
        g.clip()
        if (free()) g.drawImage(pics.painting, -bw / 2 - 4, -bh / 2 - 4, bw + 8, bh + 8)
        if (live && !cut) film(-bw / 2, -bh / 2, bw, bh)
        else if (!who.hide && !walk) person(who.pix ?? 3, ...eye, varnish > 0.5)
        if (varnish > 0) {
          g.globalCompositeOperation = 'multiply'
          g.fillStyle = `rgba(196,150,84,${0.62 * varnish})`
          g.fillRect(-bw, -bh, bw * 2, bh * 2)
          g.globalCompositeOperation = 'source-over'
        }
        // the frame throws a shadow on the picture
        for (const [x0, y0, x1, y1] of [[-bw / 2, 0, -bw / 2 + S * 0.05, 0], [0, -bh / 2, 0, -bh / 2 + S * 0.06]]) {
          const dark = g.createLinearGradient(x0, y0, x1, y1)
          dark.addColorStop(0, 'rgba(30,14,0,0.55)')
          dark.addColorStop(1, 'rgba(30,14,0,0)')
          g.fillStyle = dark
          g.fillRect(-bw / 2 - 2, -bh / 2 - 2, bw + 4, bh + 4)
        }
        g.restore()
        g.drawImage(pics.frame, -fw / 2, -fh / 2, fw, fh)
        if (who.out && free() && !walk) {
          // before the frame: all of them that is above its sill
          g.save()
          g.beginPath()
          g.rect(-W * 2, -H * 2, W * 4, H * 2 + bh / 2 + (live ? 0 : who.sill ?? 0) * S)
          g.clip()
          solid(() => person(who.pix ?? 3, ...eye), 0.8)
          g.restore()
        }
      })
      // a frame that has jumped down stands before everything
      const down = walk && !free()
      if (!down) hang()
      front?.(g)
      if (down) hang()
      if (walk && free()) {
        if (dry) mark(g, walk.x * W, walk.y * H)
        else {
          solid(() => {
            if (!live) return put(g, 0, 0, 0, 1, 1, () => person(walk.pix ?? 5, walk.x * W, walk.y * H))
            // a person filmed to the belt: so large that the picture's edge cuts them, not the video's
            const y = Math.max(walk.y, 0.45)
            const k = Math.max((walk.pix ?? 5) / 3, (H * (1.04 - y)) / (bh * 0.58))
            film(walk.x * W - (bw * k) / 2, y * H - bh * 0.42 * k, bw * k, bh * k)
          }, 2.4)
        }
      }
      if (!dry) {
        const v = g.createRadialGradient(W / 2, H * 0.42, S * 0.6, W / 2, H * 0.46, H * 0.68)
        v.addColorStop(0, 'rgba(56,10,8,0)')
        v.addColorStop(1, 'rgba(56,10,8,0.42)')
        g.fillStyle = v
        g.fillRect(-W, -H, W * 3, H * 3)
      }
    }, [at[0] * W, at[1] * H])
  }
  /** Somebody goes by behind the camera: their shadow crosses the wall from the left to the right between two moments. */
  const passer = (g, u, from, to) => {
    if (dry || u <= from || u >= to) return
    const k = (u - from) / (to - from)
    const x = mix(-0.75, 1.75, k) * W
    const y = Math.abs(Math.sin(k * Math.PI * 4)) * S * 0.02
    g.save()
    g.globalCompositeOperation = 'multiply'
    for (const [dx, dy, w, h] of [[0, 0.13, 0.52, 0.36], [0.02, 0.15, 0.6, 0.09], [0, 0.62, 1.1, 0.95]]) shadow(g, x + dx * S, H * dy + y + S * 0.14, w * S * 1.3, h * H * 1.15, 0.8, '120,44,40')
    g.restore()
  }
  /** Dust thrown up at x, y. */
  const dust = (g, u, at, x, y, k = 1) => {
    const s = u - at
    if (dry || s <= 0 || s > 0.8) return
    for (let i = 0; i < 12; i++) {
      const side = i % 2 ? 1 : -1
      const far = out(s / 0.7, 3) * S * (0.12 + 0.24 * hash(i * 2.2)) * k
      shadow(g, x + side * far, y - S * 0.05 * hash(i) * out(s / 0.6), S * 0.12 * k * (0.5 + s), S * 0.06 * k * (0.5 + s), 0.5 * (1 - s / 0.8), '255,236,196')
    }
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    ready: fonts, page, film, C, RAD, SWING, FLOOR, clamp, mix, smooth, out, into, hash, spring, knock: ring, during, shake, camera, put, shadow, wide, word, lands, lying, label, plinth, speaker, scene, passer, dust, free, still, mark, sheet,
    get dry() { return dry }, get now() { return now },
  }
  return motion
})()
