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
  const face = new FontFace('Way Sans', `url("${new URL('fonts/mona-sans.woff2', here).href}")`, { weight: '200 900', stretch: '75% 125%' })
  document.fonts.add(face)
  const C = { white: '#ffffff', yellow: '#ffd90f', ink: '#14110d', pale: '#e9ebee', night: '#0b0f0d' }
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
  const TIGHT = -0.05
  const setFont = (g, px, weight = 600) => ((g.font = `${weight} ${px}px 'Way Sans'`), (g.letterSpacing = `${TIGHT * px}px`), (g.wordSpacing = `${0.07 * px}px`))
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
  const PICTURES = ['corner', 'table', 'map', 'far', 'sweet', 'small', 'hot', 'fancy', 'late']
  const made = {} // the pictures this film draws itself
  const loadArt = () => Promise.all(PICTURES.filter((name) => !made[name]).map((name) => ((art[name] = new Image()), (art[name].src = new URL(`pictures/${name}.webp`, here).href), art[name].decode())))

  // ---- words: each one a Part, set close, thrown at the picture one by one ----
  const HEAVY = 860
  /**
   * A word in its Part. It comes at the viewer's side of the picture, hits its place and squashes, and the words that stand
   * already (after: their hits) are knocked by it. away: when it is gone again, thrown to a side (dir: [x, y] in S).
   */
  const word = (g, u, part, { hits = [], away = Infinity, dir = [0, -1], heavy = HEAVY } = {}) => {
    const s = u - part.from
    if (s < 0 || u > away + 0.3) return
    const px = fit(part, heavy)
    const k = part.ease === undefined || part.ease === 'pop' ? 1 - (1 - clamp(s / 0.13)) ** 2 : enter(part, u)
    const hit = ring(s - 0.12, 30, 13)
    const knock = hits.reduce((sum, h) => sum + (h > part.from + 0.05 ? ring(u - h - 0.12, 26, 11) : 0), 0)
    const gone = into((u - away) / 0.24, 2)
    const w = wide(part.text, px, heavy)
    const side = hash(part.from * 9.1) < 0.5 ? -1 : 1
    put(g, part.x + w / 2 + dir[0] * S * 1.2 * gone, part.y + part.h * 0.5 - S * 0.012 * knock + dir[1] * S * 1.2 * gone, (1 - k) * 9 * side + 1.4 * hit * side + (part.turn ?? 0), mix(1.9, 1, k) * (1 + 0.05 * hit), mix(1.9, 1, k) * (1 - 0.1 * hit), () => {
      if (dry) return mark(g, -w / 2, 0), mark(g, w / 2, 0)
      g.globalAlpha *= smooth(s / 0.05)
      // its own shadow, so it stands off the picture
      g.shadowColor = part.shade ?? 'rgba(5,6,4,.55)'
      g.shadowBlur = S * mix(0.05, 0.014, k) * scale
      g.shadowOffsetY = S * mix(0.05, 0.006, k) * scale
      text(g, part.text, -w / 2, px * 0.355, px, part.color, heavy)
      g.shadowColor = 'transparent'
    })
  }
  /** How much light the yellow words throw on the speaker. */
  const shine = (u, parts) => clamp(parts.reduce((sum, p) => sum + (p.color === C.yellow || p.lit ? smooth((u - p.from) / 0.12) * (p.size / S) * 4.4 : 0), 0))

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
      lit.fillStyle = light.shade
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
   * What this film brings instead of KAPE, the cups and the way that draws a cup. Call it after motion.speaker(null), in every Scene, with the same things.
   * figure(g, { pose, since, now, blink }): draws the one this film is about. The middle between its eyes is at 0, 0,
   * the top of its head at -112, its soles at 270 when it walks, its body 95 to each side; it has 300 to each side and above it. pose: the name the Scene gives
   * for this moment, since: for how many seconds. Give it plain colours in full light: the light of the place is laid on it here.
   * On the map it is seen whole and small. The thing that was looked for is in its hand at 1, 106, 46 wide, in Scene 1 and in Scene 6.
   * pictures: { name: (g) => ... }: a picture drawn in place of the one of that name ('far', 'sweet', 'small', 'hot', 'fancy', 'late'), from corner to corner of a box of 400 x 400.
   * way: [[x, y], ...]: the outline of the thing as one line, at any size, in the order it is walked. It is fitted to its place on the map.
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
    if (mine.way) lay(mine.way)
  }

  // ---- the corner by the window, and who sits in it ----
  const SPOT = [470, 1030] // where its eyes are in the picture of the room
  const speaker = (video) => {
    live = video
    return (motion.ready = Promise.all([face.load(), video ? video.ready : kape.ready, loadArt()]))
  }
  /**
   * The room, the speaker and the table. cam: { x, y, zoom, r } of the whole shot. act: pose, say and blink as kape.draw takes them, pix.
   * eyes: [x, y] in the picture. behind(g): words behind the head. shine: 0 to 1, yellow light from the words. bulbs: how bright the string is.
   */
  const corner = (g, u, part, { eyes, act, cam = {}, behind, glow = 0, glowSide = 1, bulbs = 1 }) => {
    const hand = { x: S * 0.004 * Math.sin(u * 1.3) + S * 0.002 * Math.sin(u * 3.1), y: S * 0.004 * Math.sin(u * 1.7 + 1), r: 0.25 * Math.sin(u * 0.8) }
    camera(g, { x: (cam.x ?? 0) + hand.x, y: (cam.y ?? 0) + hand.y, r: (cam.r ?? 0) + hand.r, zoom: (cam.zoom ?? 1) * 1.02 }, () => {
      const [ex, ey] = eyes
      if (dry) return mark(g, ex, ey), mark(g, ex + S * 0.4, ey + S * 0.4), behind?.(g)
      g.imageSmoothingQuality = 'medium'
      if (live) {
        const f = live.frame
        const [w, h] = [f.videoWidth || f.width, f.videoHeight || f.height]
        const k = Math.max(W / w, H / h) * 1.06 * (part.zoom ?? 1)
        g.drawImage(f, W / 2 - (w * k) / 2 + (part.shiftX ?? 0), H / 2 - (h * k) / 2 + (part.shiftY ?? 0), w * k, h * k)
        behind?.(g)
        return
      }
      const z = (1.1 * S * act.pix) / 1080 / 3
      const layer = (pic, near, up = 0) => g.drawImage(pic, ex - SPOT[0] * z + hand.x * near, ey - SPOT[1] * z + hand.y * near + up, 1296 * z, ((1296 * pic.height) / pic.width) * z)
      layer(art.corner, -0.7)
      if (bulbs < 1) (g.fillStyle = `rgba(4,8,8,${0.5 * (1 - bulbs)})`), g.fillRect(-W, -H, W * 3, H * 3)
      behind?.(g)
      const pix = (act.pix * S) / 1080
      shadow(g, ex + 20 * pix, ey + 60 * pix, 290 * pix, 380 * pix, 0.5, '4,8,6')
      const snap = (v) => Math.round(v / pix) * pix
      const whole = Math.abs(act.pix - Math.round(act.pix)) < 0.01
      someone(g, now, {
        ...act, pix, x: whole ? snap(ex) : ex, y: whole ? snap(ey) : ey,
        // the lamp is at its upper right, the wet street at its left, and the yellow words light the side they stand on
        light: { shade: blend('#bfa58d', '#d6ba8c', glow), top: [['#ffc27a', 0.42 * bulbs], ['#ffe04a', 0.16 * glow]], edge: [['#ffb765', 0.5 * bulbs, 0, 1], ['#5f86e8', 0.42, 1, 0], ['#ffd90f', 0.75 * glow, -glowSide, 0], ['#ffd90f', 0.4 * glow, -2 * glowSide, 0]] },
      })
      layer(art.table, 0.9, 120 * z)
      // the table is dark where it sits in front of it, and takes the yellow too
      const top = ey + (1370 + 120 - SPOT[1]) * z
      shadow(g, ex, top + S * 0.09, S * 0.8, S * 0.2, 0.55, '10,4,2')
      if (glow > 0) shadow(g, ex + S * 0.34 * glowSide, top + S * 0.16, S * 0.8, S * 0.3, 0.3 * glow, '255,217,15')
      const low = g.createLinearGradient(0, H * 0.72, 0, H)
      low.addColorStop(0, 'rgba(6,6,5,0)')
      low.addColorStop(1, 'rgba(6,6,5,.62)')
      g.fillStyle = low
      g.fillRect(-W, H * 0.7, W * 3, H)
    })
  }

  /** Where it sits in the shot the line comes home to: its eyes and the middle of its cup, and how wide that cup is. */
  const seat = () => {
    const pix = (3 * S) / 1080
    const eyes = [W * 0.335, H * 0.5]
    return { eyes, mug: { x: eyes[0] + 1 * pix, y: eyes[1] + 106 * pix, w: 46 * pix } }
  }
  const star = (g, x, y, r, color) => {
    if (dry) return
    g.fillStyle = color
    g.beginPath()
    for (let i = 0; i < 10; i++) {
      const [a, d] = [(i * Math.PI) / 5 - Math.PI / 2, i % 2 ? r * 0.45 : r]
      g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * d, y + Math.sin(a) * d)
    }
    g.fill()
  }

  // ---- a photo with a white edge, its pin, its shadow ----
  const photo = (g, name, w, { edge = 0.05, lift = 1, dim = 0 } = {}) => {
    if (dry) return mark(g, -w / 2, -w / 2), mark(g, w / 2, w / 2)
    const e = w * edge
    g.save()
    g.shadowColor = `rgba(20,10,0,${mix(0.55, 0.34, clamp(lift))})`
    const z = Math.hypot(g.getTransform().a, g.getTransform().b)
    g.shadowBlur = w * mix(0.03, 0.14, clamp(lift)) * z
    g.shadowOffsetX = w * mix(0.012, 0.05, clamp(lift)) * z
    g.shadowOffsetY = w * mix(0.02, 0.09, clamp(lift)) * z
    g.fillStyle = '#fbf8f0'
    g.fillRect(-w / 2, -w / 2, w, w)
    g.restore()
    g.imageSmoothingQuality = 'medium'
    g.drawImage(art[name], -w / 2 + e, -w / 2 + e, w - 2 * e, w - 2 * e)
    if (dim > 0) (g.fillStyle = `rgba(20,12,4,${dim})`), g.fillRect(-w / 2, -w / 2, w, w)
  }
  /** The same for a crowd of them: made once with its shadow, then only drawn. */
  const crowd = (g, name, w) => {
    if (dry) return mark(g, -w / 2, -w / 2), mark(g, w / 2, w / 2)
    const pic = sheet(`crowd-${name}`, 640, 640)
    if (!pic.done) {
      const p = pic.getContext('2d')
      p.translate(320, 320)
      p.shadowColor = 'rgba(20,10,0,.5)'
      p.shadowBlur = 34
      p.shadowOffsetY = 16
      p.shadowOffsetX = 8
      p.fillStyle = '#fbf8f0'
      p.fillRect(-256, -256, 512, 512)
      p.shadowColor = 'transparent'
      p.imageSmoothingQuality = 'high'
      p.drawImage(art[name], -231, -231, 462, 462)
      pic.done = true
    }
    g.drawImage(pic, -w * 0.625, -w * 0.625, w * 1.25, w * 1.25)
  }
  /** Where number i of 61 comes to lie, so that nothing of the ground is left. */
  const lie = (i) => {
    const cell = (i * 23) % 63
    return [W * (((cell % 7) + 0.5 + 0.5 * (hash(i * 3.1) - 0.5)) / 7), H * ((Math.floor(cell / 7) + 0.5 + 0.4 * (hash(i * 6.7) - 0.5)) / 9)]
  }
  const pin = (g, r) => {
    if (dry) return
    g.fillStyle = 'rgba(20,10,0,.35)'
    g.beginPath()
    g.ellipse(r * 0.7, r * 0.8, r, r * 0.7, 0.5, 0, 7)
    g.fill()
    const f = g.createRadialGradient(-r * 0.35, -r * 0.4, 0, 0, 0, r)
    f.addColorStop(0, '#fff6c2')
    f.addColorStop(0.35, C.yellow)
    f.addColorStop(1, '#a87c00')
    g.fillStyle = f
    g.beginPath()
    g.arc(0, 0, r, 0, 7)
    g.fill()
  }

  // ---- the map and the way over it ----
  // Points in a picture of 1080 x 1920. The way is one line, and seen from far enough it is the thing that was looked for.
  const WAY = [[640, 330], [660, 353], [666, 374], [661, 395], [646, 416], [626, 436], [601, 456], [574, 476], [549, 497], [526, 518], [510, 539], [502, 562], [504, 585], [520, 610], [539, 641], [541, 668], [530, 691], [512, 712], [494, 732], [480, 753], [477, 774], [489, 798], [536, 799], [581, 803], [622, 810], [658, 818], [686, 829], [705, 841], [715, 854], [715, 866], [705, 879], [686, 891], [658, 902], [622, 910], [581, 917], [536, 921], [489, 922], [442, 921], [397, 917], [356, 910], [320, 902], [292, 891], [273, 879], [263, 866], [263, 854], [273, 841], [292, 829], [320, 818], [356, 810], [397, 803], [442, 799], [489, 798], [536, 799], [581, 803], [622, 810], [658, 818], [686, 829], [705, 841], [715, 854], [716, 871], [714, 895], [713, 919], [728, 926], [758, 920], [788, 918], [817, 919], [843, 925], [866, 936], [885, 951], [900, 972], [910, 999], [914, 1031], [912, 1069], [903, 1102], [888, 1130], [868, 1152], [845, 1169], [819, 1182], [791, 1190], [763, 1195], [735, 1196], [708, 1193], [694, 1212], [688, 1250], [678, 1280], [665, 1301], [648, 1316], [626, 1325], [600, 1330], [575, 1331], [552, 1334], [527, 1335], [502, 1336], [476, 1336], [451, 1335], [426, 1334], [403, 1331], [376, 1329], [348, 1323], [326, 1309], [309, 1289], [296, 1262], [287, 1228], [280, 1186], [276, 1137], [272, 1083], [269, 1035], [267, 994], [265, 959], [264, 928], [263, 899], [262, 873], [262, 860]]
  let far, LONG
  const measure = () => {
    far = [0]
    WAY.forEach(([x, y], i) => i && far.push(far[i - 1] + Math.hypot(x - WAY[i - 1][0], y - WAY[i - 1][1])))
    LONG = far.at(-1)
  }
  measure()
  const HEART = [489, 1100, 470] // the middle of the thing itself (the cup without its steam) and how wide it is: the line shrinks about it
  const lay = (points) => {
    const [xs, ys] = [0, 1].map((n) => points.map((p) => p[n]))
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const k = Math.min(640 / (x1 - x0 || 1), 860 / (y1 - y0 || 1))
    WAY.splice(0, WAY.length, ...points.map(([x, y]) => [540 + (x - (x0 + x1) / 2) * k, 870 + (y - (y0 + y1) / 2) * k]))
    HEART.splice(0, 3, 540, 870, (x1 - x0) * k)
    measure()
  }
  /** The spot at a share of the way, 0 to 1. */
  const spot = (k) => {
    const d = clamp(k) * LONG
    const i = Math.max(1, far.findIndex((f) => f >= d))
    const q = (d - far[i - 1]) / (far[i] - far[i - 1] || 1)
    return [mix(WAY[i - 1][0], WAY[i][0], q), mix(WAY[i - 1][1], WAY[i][1], q)]
  }
  const trace = (g, from, to) => {
    g.beginPath()
    g.moveTo(...spot(from))
    far.forEach((f, i) => f > from * LONG && f < to * LONG && g.lineTo(...WAY[i]))
    g.lineTo(...spot(to))
  }
  /** The line itself: tape with a dark edge. thick in the map's own pixels. */
  const line = (g, to, thick, { from = 0, color = C.yellow, shade = 1 } = {}) => {
    if (dry || to <= from) return
    g.lineJoin = g.lineCap = 'round'
    g.save()
    g.translate(thick * 0.16, thick * 0.3)
    trace(g, from, to)
    g.strokeStyle = `rgba(28,14,0,${0.4 * shade})`
    g.lineWidth = thick * 1.36
    g.stroke()
    g.restore()
    trace(g, from, to)
    g.strokeStyle = C.ink
    g.lineWidth = thick * 1.26
    g.globalAlpha *= shade
    g.stroke()
    g.globalAlpha = 1
    g.strokeStyle = color
    g.lineWidth = thick
    g.stroke()
  }
  /** The map seen from above: the spot `at` of the map lies at `on` of the picture. dark: how little light there is. */
  const map = (g, { at, on = [W / 2, H / 2], zoom = 1, turn = 0, dark = 0.4 }, draw) => {
    const z = (zoom * S) / 1080
    g.save()
    g.translate(on[0], on[1])
    g.rotate(turn * RAD)
    g.scale(z, z)
    g.translate(-at[0], -at[1])
    if (dry) mark(g, at[0], at[1]), mark(g, at[0] + 300, at[1] + 300)
    else {
      g.fillStyle = '#3a2a16'
      g.fillRect(-3000, -3000, 7000, 8000)
      g.imageSmoothingQuality = 'medium'
      g.drawImage(art.map, -80, -100, 1240, 2120)
      // past its edge lies the next sheet
      for (const [sx, sy, x, y] of [[1, -1, -80, 100], [1, -1, -80, -4140], [-1, 1, 80, -100], [-1, 1, -2400, -100]]) {
        g.save()
        g.scale(sx, sy)
        g.drawImage(art.map, x, y, 1240, 2120)
        g.restore()
      }
      // evening on it, so white and yellow stand out
      g.fillStyle = `rgba(46,24,6,${dark})`
      g.fillRect(-3000, -3000, 7000, 8000)
    }
    draw(g, z)
    g.restore()
    if (dry) return
    const f = g.createRadialGradient(W * 0.46, H * 0.44, S * 0.3, W * 0.5, H * 0.5, H * 0.66)
    f.addColorStop(0, 'rgba(24,10,0,0)')
    f.addColorStop(1, 'rgba(24,10,0,.72)')
    g.fillStyle = f
    g.fillRect(-W, -H, W * 3, H * 3)
  }
  /** KAPE on the map: a small figure that throws a long shadow. x, y: its feet, in the map's pixels; z: the map's zoom. */
  const walker = (g, u, z, { x, y, pix, act, flip = 1, hop = 0 }) => {
    if (dry) return mark(g, x, y)
    if (live) return
    const p = pix / z
    const tall = own ? 270 : kape.tall(kape.stand(now, act).name)
    if (own) shadow(g, x + 60 * p, y, 330 * p, 70 * p, 0.6 / (1 + hop * 0.01), '26,13,4')
    else kape.cast(g, now, { ...act, x, y, pix: p }, { flip, k: 0.42 / (1 + hop * 0.01) })
    g.save()
    g.translate(x, y - hop / z)
    g.scale(flip, 1)
    someone(g, now, { ...act, x: 0, y: -tall * p, pix: p, light: { shade: '#cdb090', top: [['#ffdf9e', 0.4]], edge: [['#ffe2a0', 0.6, flip, 0], ['#ffe2a0', 0.3, 0, 1]] } })
    g.restore()
  }

  // ---- the phone ----
  /** turn: about its upright middle, in degrees. inner(g, w, h) draws the screen. */
  const phone = (g, { x, y, w, turn = 0, r = 0 }, inner) => {
    const h = w * 2.08
    if (dry) return mark(g, x - w / 2, y - h / 2), mark(g, x + w / 2, y + h / 2)
    const page = sheet('phone').getContext('2d')
    page.setTransform(1, 0, 0, 1, 0, 0)
    page.clearRect(0, 0, page.canvas.width, page.canvas.height)
    const m = Math.min(1, (H * 0.96) / h) // what fits on the sheet
    page.setTransform(scale * m, 0, 0, scale * m, 0, 0)
    const e = w * 0.034
    page.fillStyle = '#0a0a0b'
    page.beginPath()
    page.roundRect(0, 0, w, h, w * 0.155)
    page.fill()
    page.strokeStyle = '#8c8f94'
    page.lineWidth = w * 0.009
    page.beginPath()
    page.roundRect(w * 0.0045, w * 0.0045, w - w * 0.009, h - w * 0.009, w * 0.15)
    page.stroke()
    page.save()
    page.beginPath()
    page.roundRect(e, e, w - 2 * e, h - 2 * e, w * 0.125)
    page.clip()
    page.translate(e, e)
    inner(page, w - 2 * e, h - 2 * e)
    page.restore()
    page.fillStyle = '#0a0a0b'
    page.beginPath()
    page.roundRect(w * 0.36, e * 1.9, w * 0.28, w * 0.075, w * 0.04)
    page.fill()
    // light over the glass, from the side it turns to
    const f = page.createLinearGradient(w * (0.1 + turn / 60), 0, w * (0.8 + turn / 60), h * 0.5)
    f.addColorStop(0, 'rgba(255,255,255,0)')
    f.addColorStop(0.5, 'rgba(255,255,255,.1)')
    f.addColorStop(0.52, 'rgba(255,255,255,0)')
    page.fillStyle = f
    page.beginPath()
    page.roundRect(e, e, w - 2 * e, h - 2 * e, w * 0.125)
    page.fill()
    const a = turn * RAD
    const [deep, n] = [S * 3, 80]
    const seen = (d) => { const k = deep / (deep + d * Math.sin(a)); return [d * Math.cos(a) * k, k] }
    put(g, x, y, r, 1, 1, () => {
      shadow(g, S * 0.05, h * 0.05, w * 1.5, h * 1.16, 0.34, '40,44,60')
      // its edge, seen from the side
      const [edge] = seen(a > 0 ? -w / 2 : w / 2)
      g.fillStyle = '#55585e'
      g.beginPath()
      g.roundRect(-w / 2 * Math.cos(a) - Math.abs(Math.sin(a)) * w * 0.05 * (a > 0 ? 1 : 0), -h / 2 + w * 0.03, w * Math.cos(a) + Math.abs(Math.sin(a)) * w * 0.05, h - w * 0.06, w * 0.13)
      if (edge) g.fill()
      for (let i = 0; i < n; i++) {
        const [d0, d1] = [(i / n - 0.5) * w, ((i + 1) / n - 0.5) * w]
        const [[xa, ka], [xb, kb]] = [seen(d0), seen(d1)]
        const k = (ka + kb) / 2
        g.drawImage(page.canvas, (i / n) * w * scale * m, 0, (w / n) * scale * m, h * scale * m, xa, (-h * k) / 2, xb - xa + 0.7, h * k)
      }
    })
  }

  // ---- the folder ----
  /** open: 0 shut to 1 with its front laid down. full: how much it swells. between(g) draws what comes out, between back and front. front(g, w, h): what is printed on it. */
  const folder = (g, { x, y, w, open = 0, full = 0, r = 0, squash = 0, color = C.yellow }, between, front) => {
    const h = w * 0.74
    const back = blend(color, '#5a3c00', 0.34)
    put(g, x, y, r, 1 + squash * 0.5, 1 - squash, () => {
      if (dry) return mark(g, -w / 2, -h), mark(g, w / 2, 0), between?.(g)
      shadow(g, 0, 0, w * 1.35, w * 0.16, 0.42, '50,50,70')
      g.fillStyle = back
      g.beginPath()
      g.moveTo(-w / 2, 0)
      g.lineTo(-w / 2, -h * 1.04)
      g.quadraticCurveTo(-w / 2, -h * 1.12, -w * 0.45, -h * 1.12)
      g.lineTo(-w * 0.2, -h * 1.12)
      g.lineTo(-w * 0.13, -h)
      g.lineTo(w * 0.46, -h)
      g.quadraticCurveTo(w / 2, -h, w / 2, -h * 0.94)
      g.lineTo(w / 2, 0)
      g.fill()
    })
    between?.(g)
    put(g, x, y, r, 1 + squash * 0.5, 1 - squash, () => {
      if (dry) return
      // the front leans to the viewer: lower and wider at its upper edge
      const top = -h * mix(0.93, 0.36, open)
      const out2 = w * (0.5 + 0.1 * open + 0.02 * full)
      const belly = h * 0.09 * full
      const f = g.createLinearGradient(0, top, 0, 0)
      f.addColorStop(0, blend(color, '#ffffff', 0.34 * (1 - open) + 0.1))
      f.addColorStop(0.16, color)
      f.addColorStop(1, blend(color, '#c27c00', 0.4))
      g.fillStyle = f
      g.save()
      g.shadowColor = 'rgba(60,34,0,.45)'
      g.shadowBlur = S * 0.02 * scale
      g.shadowOffsetY = -S * 0.004 * scale
      g.beginPath()
      g.moveTo(-w / 2 + w * 0.03, belly * 0.4)
      g.quadraticCurveTo(-w / 2, 0, -w / 2, -w * 0.03)
      g.lineTo(-out2, top + w * 0.03)
      g.quadraticCurveTo(-out2, top, -out2 + w * 0.03, top)
      g.quadraticCurveTo(0, top - belly, out2 - w * 0.03, top)
      g.quadraticCurveTo(out2, top, out2, top + w * 0.03)
      g.lineTo(w / 2, -w * 0.03)
      g.quadraticCurveTo(w / 2, 0, w / 2 - w * 0.03, belly * 0.4)
      g.quadraticCurveTo(0, belly, -w / 2 + w * 0.03, belly * 0.4)
      g.fill()
      g.restore()
      g.save()
      g.transform(1, 0, 0, mix(1, 0.4, open), 0, 0)
      front?.(g, w, h)
      g.restore()
    })
  }

  /**
   * Light that spreads over a pale ground from a place, as when something lands there: k 0 to 1. What it has not reached is in the shade.
   * A pale picture never comes at once after a dark one; that would be a flash.
   */
  const spread = (g, k, x, y) => {
    if (dry || k >= 1) return
    const far = Math.hypot(W, H) * 1.25
    const r = mix(0, far + H * 0.6, k)
    const l = g.createRadialGradient(x, y, Math.max(0, r - H * 0.6), x, y, Math.max(1, r))
    l.addColorStop(0, 'rgba(46,50,62,0)')
    l.addColorStop(1, 'rgba(46,50,62,.44)')
    g.fillStyle = l
    g.fillRect(-W, -H, W * 3, H * 3)
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    ready: face.load(), page, film, C, RAD, clamp, mix, smooth, out, into, hash, spring, enter, ring, blend, shake, camera, put, shadow, text, wide, fit, letters, mark, sheet, PICTURES,
    art, seat, star, word, shine, speaker, yours, corner, photo, crowd, lie, pin, map, spot, trace, line, HEART, walker, phone, folder, spread, still,
    get dry() { return dry }, get live() { return live }, get now() { return now },
  }
  return motion
})()
