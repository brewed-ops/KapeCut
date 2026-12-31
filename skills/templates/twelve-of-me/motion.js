// The motion helper of this Style. A Scene loads it after kc-parts.js and kape.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. Fonts and pictures are found beside this file.
//
//   motion.speaker(null)                        KAPE speaks, or: motion.speaker(kcVideo('../speaker.mp4')) for a Video file
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 16 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time. What is on a tile is drawn
// once for a Frame, and only the tile turns inside it.
const motion = (() => {
  const here = document.currentScript.src
  const FACE = 'Board'
  const font = new FontFace(FACE, `url("${new URL('fonts/bigshoulders.woff2', here).href}")`)
  document.fonts.add(font)
  const fonts = font.load()
  const C = { ink: '#14251f', board: '#173a30', gap: '#081712', cream: '#fff6e2', mint: '#b4dcc6', no: '#ee4326', yes: '#19a35b', seats: ['#b4dcc6', '#f3d9a4', '#f0b9a0', '#d8e3b0', '#a9d3d6', '#f4e6cc'] }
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

  // ---- the wall: 3 tiles wide, 5 high ----
  // The first row is the line that is said; the twelve below it are the speaker, twelve times.
  const [COLS, ROWS] = [3, 5]
  let cut = false
  /** cut: true for a video with a clear ground (a .webm with alpha): then each of the twelve sits before a colour of their own. A plain one keeps its room, tinted. */
  const speaker = (video, asked = {}) => {
    live = video
    cut = Boolean(asked.cut)
    return (motion.ready = Promise.all([fonts, video ? video.ready : kape.ready]))
  }
  const LIGHT = { fill: [0.86, 0.85, 0.84], lift: [0.015, 0.02, 0.02], lamps: [{ x: -1.1, y: -1.5, z: 0.9, color: [0.62, 0.58, 0.5], soft: 0.3 }] }
  const done = new Map()
  /** A canvas that is drawn once for a Frame: w x h in the picture's pixels. */
  const once = (name, w, h, draw) => {
    const c = sheet(name, Math.round(w * scale), Math.round(h * scale))
    if (done.get(name) === now) return c
    done.set(name, now)
    const g = c.getContext('2d')
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.clearRect(0, 0, w, h)
    draw(g)
    return c
  }
  const wide = (text, px) => {
    main.save()
    main.font = `100px '${FACE}'`
    const w = main.measureText(text).width / 100
    main.restore()
    return w * px
  }
  const words = (g, part, color = part.color) => {
    if (!part || part.on === false) return
    const px = Math.min(part.size, part.w / wide(part.text, 1))
    g.font = `${px}px '${FACE}'`
    g.fillStyle = color
    g.fillText(part.text, part.x, part.y + part.h / 2 + px * 0.36)
  }
  /** The video on a box: covers it. big: nearer; flip: from the other side. */
  const film_ = (g, part, w, h, { big = 1, flip, ground } = {}) => {
    const f = live.frame
    const [a, b] = [f.videoWidth || f.width, f.videoHeight || f.height]
    const q = Math.max(w / a, h / b) * big * (part.zoom ?? 1)
    const k = w / W
    g.save()
    if (flip) g.translate(w, 0), g.scale(-1, 1)
    // the face stays where it is, however near one is
    const [x, y] = [w / 2 + (part.shiftX ?? 0) * k, h * (part.eyes ?? 0.42) + (part.shiftY ?? 0) * k]
    g.drawImage(f, x - (a * q) / 2, clampTop(y - b * q * 0.36, h, b * q), a * q, b * q)
    g.restore()
    if (!cut && ground) {
      g.save()
      g.globalCompositeOperation = 'multiply'
      g.fillStyle = blend(ground, '#ffffff', ground === C.yes ? 0.62 : 0.35)
      g.fillRect(0, 0, w, h)
      g.restore()
    }
  }
  const clampTop = (y, h, tall) => (cut ? y : Math.min(0, Math.max(h - tall, y)))
  /** The whole wall as one picture: the speaker, large, and the line over them. act.near: how many screen pixels one of the art has. */
  const whole = (name, part, act, line) => once(`whole ${name}`, W, H, (g) => {
    g.fillStyle = C.mint
    g.fillRect(0, 0, W, H)
    g.fillStyle = '#c6e8d5'
    g.beginPath()
    g.arc(W * 0.5, S * 1.12, S * 0.62, 0, 7)
    g.fill()
    if (live && cut) film_(g, { ...part, eyes: 0.56 }, W, H)
    else if (live) {
      // a line over a room needs a quiet ground: the video begins under the first row
      g.save()
      g.translate(0, H / ROWS)
      g.beginPath()
      g.rect(0, 0, W, H)
      g.clip()
      film_(g, { ...part, eyes: 0.38 }, W, H * (1 - 1 / ROWS), { ground: '#e9f3ea' })
      g.restore()
    }
    else kape.draw(g, now, { ...act, pix: (act.near ?? 6) * (S / 1080), x: Math.round(W * 0.5), y: Math.round(H * 0.57), light: LIGHT })
    words(g, line, C.ink)
  })
  /** The line that is said, over the first row. on: its ground. */
  const line = (part, { on = C.board, color } = {}) => once(`line ${part.id} ${on}`, W, H, (g) => {
    g.fillStyle = on
    g.fillRect(0, 0, W, H)
    words(g, part, color)
  })
  /** One of the twelve. i: which. act: as kape.draw takes it, and flip: looks the other way; on: another ground; aside: how far from the middle, for a hand that needs room. */
  const seat = (i, part, act = {}) => once(`seat ${i}`, W / COLS, H / ROWS, (g) => {
    const [w, h] = [W / COLS, H / ROWS]
    const ground = act.on ?? C.seats[(i * 5 + Math.floor(i / 3)) % C.seats.length]
    g.fillStyle = ground
    g.fillRect(0, 0, w, h)
    if (live) film_(g, part, w, h, { ground, flip: hash(i * 3.1) < 0.45, big: 1 + 0.5 * hash(i * 7.7) })
    else {
      g.save()
      if (act.flip) g.translate(w, 0), g.scale(-1, 1)
      kape.draw(g, now, { pose: [[0, 'hips']], ...act, pix: 2 * (S / 1080), x: Math.round(w / 2 + (act.aside ?? 0) * S), y: Math.round(h * 0.55), light: LIGHT })
      g.restore()
    }
    // the number of the seat
    g.font = `${S * 0.04}px '${FACE}'`
    g.fillStyle = act.on === C.yes ? C.cream : C.ink
    g.fillText(String(i + 1), S * 0.018, S * 0.048)
  })
  /** A vote: one word on a tile. */
  const vote = (text, on) => once(`vote ${text} ${on}`, W / COLS, H / ROWS, (g) => {
    const [w, h] = [W / COLS, H / ROWS]
    g.fillStyle = on
    g.fillRect(0, 0, w, h)
    const px = Math.min(S * 0.27, (w * 0.8) / wide(text, 1))
    g.font = `${px}px '${FACE}'`
    g.textAlign = 'center'
    g.fillStyle = C.cream
    g.fillText(text, w / 2, h / 2 + px * 0.36)
    g.textAlign = 'left'
  })
  /**
   * The wall. faces(i): what tile i (0 to 14, row by row) has shown: [[since when, () => canvas, 'whole' when the canvas is the whole wall], ...]. A tile turns over when the next one begins.
   * gap: 0 closed, one picture; 1 a wall of tiles. pops(i): how far a tile stands out of the wall, 0 to 1. hits: what shakes it.
   */
  const wall = (g, u, { faces, gap = 1, pops, hits = [], zoom = 1, at = [0.5, 0.5] }) => {
    const cam = shake(u, hits)
    camera(g, { x: cam.x, y: cam.y, r: cam.r * 0.4, zoom: cam.zoom * zoom * 1.004 }, () => {
      if (!dry) {
        g.fillStyle = C.gap
        g.fillRect(-W, -H, W * 3, H * 3)
      }
      const list = Array.from({ length: COLS * ROWS }, (_, i) => ({ i, up: pops?.(i) ?? 0 })).sort((a, b) => a.up - b.up)
      for (const { i, up } of list) tile(g, u, i, faces(i), gap, up)
      if (dry) return
      const v = g.createLinearGradient(0, 0, W, H)
      v.addColorStop(0, 'rgba(255,250,225,0.13)')
      v.addColorStop(0.5, 'rgba(255,250,225,0)')
      v.addColorStop(1, 'rgba(4,24,20,0.26)')
      g.fillStyle = v
      g.fillRect(-W, -H, W * 3, H * 3)
    }, [W * at[0], H * at[1]])
  }
  const TURN = 0.62 // s until a tile that turns is still; it is over after a third of it
  const tile = (g, u, i, faces, gap, up) => {
    const [w, h] = [W / COLS, H / ROWS]
    const [cx, cy] = [w * ((i % COLS) + 0.5), h * (Math.floor(i / COLS) + 0.5)]
    let n = 0
    faces.forEach(([from], k) => u >= from && (n = k))
    const s = u - faces[n][0]
    const a = n > 0 && s < TURN * 2 ? spring(s, 260, 19) * Math.PI : Math.PI // 0: the one before, straight; PI: this one
    const over = a > Math.PI / 2
    const tall = Math.max(0.012, Math.abs(Math.cos(a)))
    const lean = Math.sin(a) // how far its edge comes towards us
    const [, face, all] = faces[over ? n : Math.max(0, n - 1)]
    const inset = S * 0.007 * gap
    const big = 1 + 0.34 * up + 0.05 * Math.abs(lean)
    if (dry) {
      put(g, cx, cy, 0, big, big * Math.cos(a), () => (mark(g, -w / 2, -h / 2), mark(g, w / 2, h / 2)))
      return
    }
    const pic = face()
    put(g, cx, cy, 0, big, big * tall, () => {
      g.beginPath()
      g.roundRect(-w / 2 + inset, -h / 2 + inset, w - inset * 2, h - inset * 2, S * 0.012 * gap)
      if (up > 0.01) {
        g.save()
        g.shadowColor = `rgba(2,14,10,${0.7 * clamp(up * 2)})`
        g.shadowBlur = S * 0.09 * up * scale
        g.shadowOffsetY = S * 0.035 * up * scale
        g.fill()
        g.restore()
      }
      g.save()
      // half a pixel more on every side, or a line shows between two tiles that are one picture
      const e = gap < 0.02 ? 0.8 / scale : 0
      if (!e) g.clip()
      if (all) g.drawImage(pic, (i % COLS) * w * scale - e * scale, Math.floor(i / COLS) * h * scale - e * scale, (w + e * 2) * scale, (h + e * 2) * scale, -w / 2 - e, -h / 2 - e, w + e * 2, h + e * 2)
      else g.drawImage(pic, -w / 2, -h / 2, w, h)
      // light from above: a tile that leans back catches it, one that leans over is dark
      if (Math.abs(lean) > 0.02) {
        g.fillStyle = over ? `rgba(3,18,14,${0.55 * Math.abs(lean)})` : `rgba(255,252,235,${0.4 * Math.abs(lean)})`
        g.fillRect(-w, -h, w * 2, h * 2)
      }
      if (gap > 0.02) {
        const t = S * 0.0065 * gap
        g.fillStyle = 'rgba(255,255,255,0.4)'
        g.fillRect(-w / 2 + inset, -h / 2 + inset, w, t)
        g.fillStyle = 'rgba(0,20,14,0.26)'
        g.fillRect(-w / 2 + inset, h / 2 - inset - t * 1.4, w, t * 1.4)
      }
      g.restore()
    })
  }
  /** How far tile i is from tile k, in tiles. */
  const away = (i, k) => Math.hypot((i % COLS) - (k % COLS), (Math.floor(i / COLS) - Math.floor(k / COLS)) * 1.05)

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    ready: fonts, page, film, C, RAD, clamp, mix, smooth, out, into, hash, spring, knock: ring, during, shake, camera, put, whole, line, seat, vote, wall, away, speaker, still, mark,
    get dry() { return dry }, get now() { return now },
  }
  return motion
})()
