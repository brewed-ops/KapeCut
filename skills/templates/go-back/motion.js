// The motion helper of this Style. A Scene loads it after kc-parts.js and kape.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. Fonts and pictures are found beside this file.
//
//   motion.speaker(null)                        KAPE speaks, or: motion.speaker(kcVideo('../speaker.mp4')) for a Video file
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 16 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  const FACE = 'Deck'
  const font = new FontFace(FACE, `url("${new URL('fonts/martian.woff2', here).href}")`)
  document.fonts.add(font)
  const fonts = font.load()
  const C = { ink: '#1b1214', paper: '#fff4dc', mark: '#fff04a' }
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

  // ---- one room, twice ----
  // -a is the room as it is at first, -b the same with everything changed. room is behind the speaker, cloth is the table before them, things is what stands on it.
  const pics = {}
  const NAMES = ['room-a', 'room-b', 'cloth-a', 'cloth-b', 'things-a', 'things-b']
  const picture = (name) => {
    const i = (pics[name] = new Image())
    i.src = new URL(`room/${name}.webp`, here).href
    return i.decode()
  }
  /** The things that change: the box each has in the Frame, [left, top, right, bottom], parts of W and H. Where two boxes meet, the first of them has the place. `cloth` is the table, `wall` the room. */
  const THINGS = { clock: [0.19, 0.592, 0.355, 0.725], cake: [0.355, 0.59, 0.672, 0.735], cup: [0.672, 0.63, 0.866, 0.735], plant: [-0.05, 0.36, 0.27, 0.735], lamp: [0.77, 0.45, 1.05, 0.735] }
  let cut = false
  /** cut: true for a video with a clear ground (a .webm with alpha): then the person is in the room, and the wall changes too. A plain one keeps its own room behind the table. */
  const speaker = (video, asked = {}) => {
    live = video
    cut = Boolean(asked.cut)
    return (motion.ready = Promise.all([fonts, video ? video.ready : kape.ready, ...NAMES.map(picture)]))
  }
  /** film, but the Video file is shown at the second `when(u)` of this Scene, not at u: so it can run backwards. */
  const filmAt = (when, draw) => {
    const paint = film(draw)
    return (t, parts) => {
      if (!live) return paint(t, parts)
      const video = live
      const at = Math.max(0, (parts.speaker?.startAt ?? 0) + when(t))
      return video.frameAt(at).then((frame) => {
        video.frame = frame
        live = null
        kept = video
        try { paint(t, parts) } finally { live = video }
      })
    }
  }
  let kept = null
  const shown = () => live ?? kept
  const L = (a, b, k) => a.map((v, i) => mix(v, b[i], k))
  const light = (k) => ({ fill: L([0.8, 0.7, 0.64], [0.62, 0.72, 0.78], k), lift: [0.02, 0.012, 0.015], lamps: [{ x: -1.4, y: -1.2, z: 0.8, color: L([0.95, 0.72, 0.5], [0.7, 0.75, 0.72], k), soft: 0.25 }, { x: 1.5, y: 0.5, z: 0.5, color: L([0.7, 0.42, 0.16], [0.1, 0.3, 0.3], k), soft: 0.2 }] })
  const BLEED = 1.1
  const all = (g, name, k = 1) => {
    if (k <= 0) return
    g.save()
    g.globalAlpha *= k
    g.drawImage(pics[name], (W * (1 - BLEED)) / 2, (H * (1 - BLEED)) / 2, W * BLEED, H * BLEED)
    g.restore()
  }
  /** Runs draw on a sheet of its own, clean, in the picture's coordinates. */
  const on = (name, draw) => {
    const c = sheet(name)
    const g = c.getContext('2d')
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.globalCompositeOperation = 'source-over'
    g.globalAlpha = 1
    g.clearRect(0, 0, c.width, c.height)
    g.setTransform(scale, 0, 0, scale, 0, 0)
    draw(g)
    return c
  }
  let table = -1
  /** What stands before the speaker, each thing as far on its way from -a to -b as `state` says (0 to 1). It is mixed once for a Frame. */
  const front = (g, state) => {
    if (table !== now) {
      table = now
      on('table', (t) => {
        const names = Object.keys(THINGS)
        names.forEach((n, i) => {
          const k = state[n] ?? 0
          const [l, top, r, b] = THINGS[n]
          t.drawImage(on('one', (o) => {
            // two pictures with clear grounds are mixed by adding them, or the edge between them would shine through
            o.globalCompositeOperation = 'lighter'
            all(o, 'things-a', 1 - k)
            all(o, 'things-b', k)
            o.globalCompositeOperation = 'destination-in'
            o.fillRect(l * W, top * H, (r - l) * W, (b - top) * H)
            o.globalCompositeOperation = 'destination-out'
            for (const m of names.slice(0, i)) o.fillRect(THINGS[m][0] * W, THINGS[m][1] * H, (THINGS[m][2] - THINGS[m][0]) * W, (THINGS[m][3] - THINGS[m][1]) * H)
          }), 0, 0, W, H)
        })
      })
    }
    all(g, 'cloth-a')
    all(g, 'cloth-b', state.cloth ?? 0)
    g.drawImage(sheets.get('table'), 0, 0, W, H)
  }
  /** The whole picture: the room, the speaker, the table. act: as kape.draw takes it; when: the second it acts at, if not this one. state: how far each thing has changed. */
  const room = (g, part, act, state = {}, when = now) => {
    if (dry) return
    g.imageSmoothingQuality = 'high'
    const video = shown()
    const wall = state.wall ?? 0
    if (!video || cut) {
      all(g, 'room-a')
      all(g, 'room-b', wall)
    }
    if (video) {
      const f = video.frame
      const [w, h] = [f.videoWidth || f.width, f.videoHeight || f.height]
      const [bw, bh] = cut ? [W, H * 0.78] : [W * 1.06, H * 1.06]
      const q = Math.max(bw / w, bh / h) * (part.zoom ?? 1)
      const top = H * 0.44 - h * q * (cut ? 0.36 : 0.4) + (part.shiftY ?? 0)
      g.drawImage(f, W / 2 - (w * q) / 2 + (part.shiftX ?? 0), cut ? top : Math.min(-H * 0.02, top), w * q, h * q)
    } else {
      const eye = [Math.round(part.x + part.w / 2), Math.round(part.y + S * 0.41)]
      shadow(g, eye[0] + S * 0.05, eye[1] + S * 0.2, S * 1.1, S * 1.3, 0.26, '30,10,8')
      kape.draw(g, when, { ...act, pix: 4 * (S / 1080), x: eye[0], y: eye[1], light: light(wall) })
    }
    front(g, state)
  }

  // ---- the tape ----
  /** The picture as a tape shows it that runs fast: torn into lines that slip sideways, and pale bars that climb. how: 0 to 1. draw: the picture. */
  const tape = (g, u, how, draw) => {
    if (dry || how <= 0) return draw(g)
    const pic = on('tape', draw)
    const n = 48
    for (let i = 0; i < n; i++) {
      const f = Math.floor(now * 30 + 0.5)
      const bar = (((i / n + now * 2.1) % 0.5) + 0.5) % 0.5 < 0.07 ? 1 : 0
      const slip = ((hash(i * 1.3 + f * 7.7) - 0.5) * 0.02 + bar * (0.1 + 0.05 * hash(i + f))) * how * W
      g.drawImage(pic, 0, (i / n) * pic.height, pic.width, pic.height / n + 1, slip, (i / n) * H, W, H / n + 1)
      if (slip > 0) g.drawImage(pic, 0, (i / n) * pic.height, slip * scale, pic.height / n + 1, 0, (i / n) * H, slip, H / n + 1)
      if (bar) {
        g.fillStyle = `rgba(255,248,230,${(0.18 + 0.4 * hash(i * 5 + f)) * how})`
        for (let q = 0; q < 5; q++) g.fillRect(hash(i + q * 9 + f) * W, ((i + hash(q + i)) / n) * H, W * 0.25 * hash(q * 3 + f), S * 0.005)
      }
    }
  }
  const wide = (text, px) => {
    main.save()
    main.font = `100px '${FACE}'`
    main.letterSpacing = '-6px'
    const w = main.measureText(text).width / 100
    main.restore()
    return w * px
  }
  /** Words on a strip of label tape, as it comes out of the machine: it runs in from the left. */
  const label = (g, u, part, { quick = 0.22 } = {}) => {
    if (u < part.from || part.on === false || (part.to !== undefined && u >= part.to)) return
    const pad = part.size * 0.34
    const px = Math.min(part.size, (part.w - pad * 2) / wide(part.text, 1))
    const [w, h] = [wide(part.text, px) + pad * 2, px * 1.5]
    const k = out((u - part.from) / quick, 3)
    const [x, y] = [part.x, part.y + (part.h - h) / 2]
    if (dry) return mark(g, x + w * k, y)
    g.save()
    g.beginPath()
    g.rect(x - S * 0.1, y - S * 0.1, S * 0.1 + w * k, h + S * 0.2)
    g.clip()
    g.shadowColor = 'rgba(30,8,8,0.4)'
    g.shadowBlur = S * 0.02 * scale
    g.shadowOffsetY = S * 0.008 * scale
    g.fillStyle = part.ground ?? C.paper
    g.fillRect(x, y, w, h)
    g.shadowColor = 'transparent'
    g.fillStyle = part.color
    g.font = `${px}px '${FACE}'`
    g.letterSpacing = `${-px * 0.06}px`
    g.fillText(part.text, x + pad - w * (1 - k), y + h / 2 + px * 0.36)
    g.restore()
  }
  /** The mark of a tape that runs back: two triangles, and how far it still is. */
  const back = (g, u, x, y, r) => {
    if (dry) return
    g.fillStyle = C.paper
    g.shadowColor = 'rgba(30,8,8,0.5)'
    g.shadowBlur = S * 0.02 * scale
    for (const i of [0, 1]) {
      const a = x + i * r * 1.05
      g.globalAlpha = Math.floor(now * 7) % 2 === i ? 1 : 0.55
      g.beginPath()
      g.moveTo(a, y)
      g.lineTo(a + r, y - r * 0.75)
      g.lineTo(a + r, y + r * 0.75)
      g.fill()
    }
    g.globalAlpha = 1
    g.shadowColor = 'transparent'
  }
  /** A ring drawn round a thing by hand, with a thick yellow pen. at: when. */
  const ring_ = (g, u, name, at, to = 1e9) => {
    if (u < at || u >= to) return
    const [l, t, r, b] = THINGS[name]
    const [cx, cy] = [((Math.max(l, 0.015) + Math.min(r, 0.985)) / 2) * W, ((t + b) / 2) * H]
    const [rx, ry] = [((Math.min(r, 0.985) - Math.max(l, 0.015)) / 2) * W * 1.06, ((b - t) / 2) * H * 1.08]
    const k = out((u - at) / 0.3, 2)
    if (dry) return
    g.save()
    g.strokeStyle = C.mark
    g.lineWidth = S * 0.017
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.shadowColor = 'rgba(30,8,8,0.45)'
    g.shadowBlur = S * 0.012 * scale
    g.beginPath()
    const seed = cx
    for (let i = 0; i <= 60 * k; i++) {
      const a = -2.2 + (i / 60) * 6.9
      const q = 1 + 0.035 * Math.sin(a * 2 + seed) + (i / 60) * 0.05
      g.lineTo(cx + Math.cos(a) * rx * q, cy + Math.sin(a) * ry * q)
    }
    g.stroke()
    g.restore()
  }
  const scene = (g, u, { zoom = 1, at = [0.5, 0.5], hits = [] }, draw) => {
    const cam = shake(u, hits)
    camera(g, { x: cam.x, y: cam.y, r: cam.r * 0.4, zoom: cam.zoom * zoom * 1.004 }, () => {
      if (dry) for (const [x, y] of [[0.1, 0.3], [0.9, 0.8]]) mark(g, W * x, H * y)
      draw()
    }, [W * at[0], H * at[1]])
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    ready: fonts, page, film, filmAt, C, RAD, THINGS, clamp, mix, smooth, out, into, hash, spring, knock: ring, during, camera, put, shadow, room, tape, label, back, ring: ring_, scene, speaker, still, mark,
    get dry() { return dry }, get now() { return now },
  }
  return motion
})()
