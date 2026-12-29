// The motion helper of this Style. A Scene loads it after kc-parts.js and wispy.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. The font is found beside this file.
//
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 32 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Fable Serif', `url("${new URL('fonts/youngserif.woff2', here).href}")`)
  document.fonts.add(face)
  // the night, the soil, the one blue, the line everything is drawn with, and one small warm light
  const C = { sky: '#0b141c', low: '#1b2d3b', far: '#111f2a', near: '#0a1319', grass: '#16241a', wall: '#251b14', soil: '#130e0a', mark: '#a99b82', line: '#e9dfc9', water: '#1f6fbd', deep: '#123d70', top: '#4590cf', white: '#f6f1e4', lamp: '#ffc46b', wood: '#6b4a33', tin: '#8d959c' }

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
  /** A knock s seconds ago: up at once, then swinging out. */
  const ring = (s, speed = 26, dies = 9) => (s <= 0 ? 0 : Math.exp(-dies * s) * Math.sin(speed * s))
  /** The value at u of [[t, value], ...], each reached softly. */
  const keys = (list, u) => {
    let i = 0
    while (i < list.length - 1 && u >= list[i + 1][0]) i++
    if (i === list.length - 1 || u <= list[0][0]) return list[u <= list[0][0] ? 0 : i][1]
    return mix(list[i][1], list[i + 1][1], smooth((u - list[i][0]) / (list[i + 1][0] - list[i][0])))
  }
  const rgb = (c) => (c[0] === '#' ? (c.length === 4 ? [...c.slice(1)].map((v) => parseInt(v + v, 16)) : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))) : c.match(/[\d.]+/g).slice(0, 3).map(Number))
  const blend = (a, b, k) => {
    const [p, q] = [rgb(a), rgb(b)]
    return `rgb(${p.map((v, i) => Math.round(mix(v, q[i], clamp(k)))).join(',')})`
  }
  const clear = (c, a) => `rgba(${rgb(c).join(',')},${a})`

  // ---- the page and the camera ----
  let main, W, H, S, scale
  const sheets = new Map()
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
  let dry = false
  let marks = []
  /** Every move says where it is: film compares two moments to know how fast the picture moves. */
  const mark = (g, x, y) => {
    const m = g.getTransform()
    marks.push([m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f])
  }
  const SHUTTER = 0.02 // s that a Frame is open
  const film = (draw) => (t, parts) => {
    const at = (u) => {
      dry = true
      marks = []
      main.setTransform(scale, 0, 0, scale, 0, 0)
      draw(main, u, parts)
      dry = false
      return marks
    }
    const [now, before] = [at(t), at(Math.max(0, t - SHUTTER))]
    const [w, h] = [main.canvas.width, main.canvas.height]
    const near = ([x, y]) => x > -w * 0.4 && x < w * 1.4 && y > -h * 0.3 && y < h * 1.3
    let far = 0
    if (now.length === before.length) now.forEach((p, i) => (near(p) || near(before[i])) && (far = Math.max(far, Math.hypot(p[0] - before[i][0], p[1] - before[i][1]))))
    const n = far < 3 * scale ? 1 : Math.round(clamp(far / (4 * scale), 3, 32))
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
  const put = (g, x, y, r, sx, sy, draw) => {
    g.save()
    g.translate(x, y)
    if (r) g.rotate(r * RAD)
    g.scale(sx, sy)
    draw()
    g.restore()
  }

  // ---- light ----
  /** A soft round of colour, rx and ry wide around x, y. */
  const soft = (g, x, y, rx, ry, color, k) => {
    if (dry || k <= 0) return
    put(g, x, y, 0, rx, ry, () => {
      const f = g.createRadialGradient(0, 0, 0, 0, 0, 1)
      for (const [at, a] of [[0, 1], [0.12, 0.86], [0.3, 0.55], [0.5, 0.26], [0.72, 0.08], [0.88, 0.015], [1, 0]]) f.addColorStop(at, clear(color, a * k))
      g.fillStyle = f
      g.fillRect(-1, -1, 2, 2)
    })
  }

  // ---- the land, cut open ----
  // Places in the land are in parts of S: x from the middle of the pit, y down from its rim.
  const DEEP = 2.52 // the floor
  const SHELF = 2.02 // where the boat lies
  const PIT = [[-0.5, -0.01], [-0.46, 0.05], [-0.445, 0.3], [-0.47, 0.62], [-0.432, 1], [-0.448, 1.5], [-0.41, 2], [-0.375, DEEP - 0.03], [-0.34, DEEP], [-0.07, DEEP], [-0.035, DEEP - 0.1], [-0.045, SHELF + 0.03], [-0.02, SHELF], [0.36, SHELF], [0.385, 1.66], [0.402, 1.27], [0.452, 1.235], [0.445, 0.66], [0.468, 0.3], [0.488, 0.055], [0.54, -0.01]]
  /** The pit from the rim down, and on up to the sky when open. */
  const pit = (open = 0) => {
    const p = new Path2D()
    PIT.forEach(([x, y], i) => {
      if (!i) return p.moveTo(x * S, y * S)
      const [a, b] = PIT[i - 1]
      p.quadraticCurveTo((a + (x - a) * 0.35) * S, (b + (y - b) * 0.65) * S, x * S, y * S)
    })
    if (open) p.lineTo(4 * S, 0), p.lineTo(4 * S, -open * S), p.lineTo(-4 * S, -open * S), p.lineTo(-4 * S, 0)
    p.closePath()
    return p
  }
  const pen = (g, color, w) => ((g.strokeStyle = color), (g.lineWidth = w * S), (g.lineCap = g.lineJoin = 'round'))
  /** The camera looks at x, y (in parts of S) from zoom away; a layer further off moves less (depth under 1). */
  const view = (g, cam, draw, depth = 1) => {
    const down = depth === 1 ? 1 : 0.84 + depth * 0.14
    g.save()
    g.translate(W / 2 + (cam.kx ?? 0), H / 2 + (cam.ky ?? 0))
    g.scale(cam.zoom, cam.zoom)
    g.translate(-cam.x * S * depth, -cam.y * S * down)
    if (dry && depth === 1) for (const [x, y] of [[-0.4, 0], [0.4, 0]]) mark(g, (cam.x + x / cam.zoom) * S, (cam.y + y) * S)
    draw()
    g.restore()
  }
  /** Knocks of the camera: [[when, how hard], ...]. */
  const knocks = (u, hits) => hits.reduce((sum, [at, hard]) => sum + ring(u - at, 52, 9) * hard * S, 0)

  /** The sky, with the moon or the sun at [x, y, r] in parts of the picture's width. light: 0 night to 1 day. */
  const sky = (g, u, { moon, sun, light = 0, stars = 1 }) => {
    if (dry) return
    const k = g.createLinearGradient(0, 0, 0, H * 0.9)
    k.addColorStop(0, blend(C.sky, '#28485c', light))
    k.addColorStop(1, blend(C.low, '#6f8c8d', light))
    g.fillStyle = k
    g.fillRect(0, 0, W, H)
    for (let i = 0; i < 90; i++) {
      const o = stars * (1 - light * 1.6) * (0.35 + 0.5 * hash(i * 3.3)) * (0.75 + 0.25 * Math.sin(u * (1 + hash(i) * 2) + i))
      if (o <= 0) continue
      g.fillStyle = clear(C.white, o)
      g.beginPath()
      g.arc(hash(i * 1.7) * W, hash(i * 2.9) * H * 0.75, S * (0.0009 + 0.0014 * hash(i * 5.1)), 0, 7)
      g.fill()
    }
    for (const [disc, color] of [[moon, '#d6e0e4'], [sun, '#f3dca6']]) {
      if (!disc) continue
      const [x, y, r] = disc.map((v) => v * S)
      for (const [far, o] of [[2.3, 0.05], [1.65, 0.09]]) (g.fillStyle = clear(color, o)), g.beginPath(), g.arc(x, y, r * far, 0, 7), g.fill()
      g.fillStyle = color
      g.beginPath()
      g.arc(x, y, r, 0, 7)
      g.fill()
      if (color === '#d6e0e4') for (const [a, b, c] of [[-0.3, -0.25, 0.2], [0.35, 0.1, 0.14], [-0.05, 0.42, 0.11]]) (g.fillStyle = 'rgba(120,140,152,.28)'), g.beginPath(), g.arc(x + a * r, y + b * r, c * r, 0, 7), g.fill()
    }
  }
  const tree = (g, x, y, h, fill, edge) => {
    g.fillStyle = fill
    pen(g, edge, 0.0022)
    g.beginPath()
    g.rect((x - h * 0.022) * S, (y - h * 0.5) * S, h * 0.044 * S, h * 0.55 * S)
    g.fill()
    g.stroke()
    const crown = new Path2D()
    for (const [a, b, r] of [[-0.2, -0.52, 0.17], [0.21, -0.5, 0.16], [-0.09, -0.74, 0.21], [0.12, -0.7, 0.19]]) {
      const c = new Path2D()
      c.arc((x + a * h) * S, (y + b * h) * S, r * h * S, 0, 7)
      g.stroke(c)
      crown.addPath(c)
    }
    g.fill(crown)
  }
  /** Hills and trees behind the rim, in two layers. light: as for the sky. */
  const behind = (g, u, cam, light = 0) => {
    if (dry) return
    const wind = Math.sin(u * 0.9) * 0.004
    for (const [depth, fill, edge, seed, n] of [[0.35, C.far, '#233542', 3, 11], [0.68, C.near, '#1f3038', 8, 9]])
      view(g, cam, () => {
        const f = blend(fill, '#3e5a5c', light * (depth < 0.5 ? 0.8 : 0.45))
        g.fillStyle = f
        g.beginPath()
        g.moveTo(-3 * S, 2 * S)
        for (let i = 0; i <= 24; i++) g.lineTo((-3 + i / 4) * S, (-0.08 - 0.05 * Math.sin(i * 0.8 + seed) - (depth < 0.5 ? 0.12 : 0)) * S)
        g.lineTo(3 * S, 2 * S)
        g.fill()
        for (let i = 0; i < n; i++) {
          const x = -2.3 + (i / (n - 1)) * 4.6 + (hash(i + seed) - 0.5) * 0.3
          if (Math.abs(x) < (depth > 0.5 ? 0.62 : 0.36)) continue // the middle belongs to the moon
          tree(g, x + wind, -0.06 - (depth < 0.5 ? 0.1 : 0), (depth < 0.5 ? 0.34 : 0.56) + 0.2 * hash(i * 2 + seed), f, blend(edge, '#7f9894', light * 0.5))
        }
      }, depth)
  }
  /** The wall at the back of the pit, ruled and numbered like a gauge: marks [[y, text], ...]. lamp: { x, y, k } a small light in it. */
  const back = (g, { marks = [], lamp, light = 0 }) => {
    if (dry) return
    g.save()
    g.clip(pit())
    const k = g.createLinearGradient(0, 0, 0, DEEP * S)
    k.addColorStop(0, blend(C.wall, '#6d5a45', light * 0.55))
    k.addColorStop(0.35, blend(C.wall, '#6d5a45', light * 0.22))
    k.addColorStop(1, blend(C.wall, '#000000', 0.32))
    g.fillStyle = k
    g.fillRect(-S, -S, S * 2, S * 4)
    if (lamp) soft(g, lamp.x * S, lamp.y * S, S * 0.72, S * 0.72, C.lamp, 0.3 * lamp.k)
    pen(g, clear(C.mark, 0.34), 0.0026)
    for (let y = 0.12, i = 0; y < DEEP - 0.04; y += 0.0785, i++) {
      g.beginPath()
      for (let x = -0.5; x <= 0.5; x += 0.05) g.lineTo(x * S, (y + 0.0035 * Math.sin(x * 9 + i * 2.1) + 0.0015 * Math.sin(x * 31 + i)) * S)
      g.stroke()
    }
    g.textAlign = 'left'
    for (const [y, text] of marks) {
      setFont(g, S * 0.17)
      g.fillStyle = blend(C.wall, '#000000', 0.12)
      g.lineWidth = S * 0.03
      g.strokeStyle = g.fillStyle
      g.strokeText(text, -0.4 * S, y * S)
      g.fillText(text, -0.4 * S, y * S)
      pen(g, clear(C.mark, 0.8), 0.0032)
      g.strokeText(text, -0.4 * S, y * S)
    }
    g.restore()
  }
  /** The soil around the pit, with what lies in it, and the grass on its rim. */
  const soil = (g, u, light = 0) => {
    if (dry) return
    const all = new Path2D()
    all.rect(-4 * S, 0, 8 * S, 5 * S)
    all.addPath(pit())
    const k = g.createLinearGradient(0, 0, 0, 3 * S)
    k.addColorStop(0, blend('#2a2018', '#6d5a45', light * 0.5))
    k.addColorStop(0.18, blend('#1b140f', '#6d5a45', light * 0.18))
    k.addColorStop(1, '#0b0806')
    g.fillStyle = k
    g.fill(all, 'evenodd')
    g.save()
    g.clip(all, 'evenodd')
    pen(g, clear(C.mark, 0.3), 0.0024)
    for (let i = 0; i < 120; i++) {
      const [x, y, r] = [(hash(i * 1.3) - 0.5) * 3.4, 0.14 + hash(i * 2.7) * 3.4, 0.008 + 0.014 * hash(i * 4.1)]
      g.beginPath()
      if (i % 3) g.ellipse(x * S, y * S, r * S, r * 0.72 * S, hash(i) * 3, 0, 7)
      else {
        g.moveTo((x - r * 2.6) * S, y * S)
        g.quadraticCurveTo(x * S, (y - r * 1.4) * S, (x + r * 2.6) * S, (y + r * 0.3) * S)
      }
      g.stroke()
    }
    // somebody else's boat trips: a fish of bones, a shell
    pen(g, clear(C.mark, 0.42), 0.003)
    for (const [x, y, r, turn] of [[-0.62, 1.32, 0.1, 0.3], [0.66, 1.9, 0.085, -0.5], [0.1, 3.02, 0.12, 0.1]]) {
      put(g, x * S, y * S, turn / RAD, r * S, r * S, () => {
        g.lineWidth = 0.03
        g.beginPath()
        g.moveTo(-0.7, 0)
        g.lineTo(0.6, 0)
        for (let i = 0; i < 6; i++) g.moveTo(-0.45 + i * 0.17, -0.12 - 0.05 * i), g.lineTo(-0.52 + i * 0.17, 0), g.lineTo(-0.45 + i * 0.17, 0.12 + 0.05 * i)
        g.moveTo(-0.7, 0)
        g.lineTo(-1, -0.28)
        g.moveTo(-0.7, 0)
        g.lineTo(-1, 0.28)
        g.moveTo(1.05, 0.02)
        g.ellipse(0.8, 0, 0.25, 0.22, 0, 0, 7)
        g.moveTo(0.9, -0.05)
        g.arc(0.86, -0.05, 0.04, 0, 7)
        g.stroke()
      })
    }
    g.restore()
    pen(g, clear(C.mark, 0.75), 0.0036)
    g.stroke(pit())
    // the rim: turf that hangs over a little, and blades of grass
    for (const side of [-1, 1]) {
      const edge = side < 0 ? -0.485 : 0.515
      const p = new Path2D()
      p.moveTo(side * 4 * S, -0.03 * S)
      p.lineTo(edge * S, -0.028 * S)
      p.quadraticCurveTo((edge - side * 0.035) * S, -0.012 * S, (edge - side * 0.012) * S, 0.018 * S)
      for (let i = 0; i < 60; i++) p.lineTo((edge + side * (0.02 + i * 0.06)) * S, (0.024 + 0.014 * Math.sin(i * 2.4)) * S)
      p.lineTo(side * 4 * S, 0.03 * S)
      p.closePath()
      g.fillStyle = blend(C.grass, '#56704a', light * 0.6)
      g.fill(p)
      pen(g, blend('#3d5440', '#a9bd92', light * 0.5), 0.0024)
      g.stroke(p)
      for (let i = 0; i < 70; i++) {
        const x = edge + side * (0.01 + i * 0.036 + hash(i) * 0.02)
        const h = 0.018 + 0.03 * hash(i * 3.1)
        const bend = 0.012 * Math.sin(u * 1.4 + x * 5) + side * 0.004
        g.beginPath()
        g.moveTo(x * S, -0.026 * S)
        g.quadraticCurveTo(x * S, (-0.026 - h * 0.6) * S, (x + bend) * S, (-0.026 - h) * S)
        g.stroke()
      }
    }
  }

  // ---- the water, that tells the story ----
  /**
   * How far its surface is off its level at x: a swell, and rings of what fell in, [[when, x, how hard], ...]. In parts of S. */
  const wave = (x, u, { swell = 0.004, rings = [], front = 9 } = {}) => {
    let y = swell * (Math.sin(x * 7 + u * 1.7) * 0.6 + Math.sin(x * 13 - u * 2.3) * 0.4 + Math.sin(x * 2.6 + u * 0.8) * 0.8)
    if (Math.abs(x) > front - 0.3) y += 0.55 * smooth((Math.abs(x) - front + 0.3) / 0.3) - 0.05 * Math.exp(-(((Math.abs(x) - front + 0.34) / 0.09) ** 2))
    for (const [at, from, hard] of rings) {
      const s = u - at
      if (s <= 0 || s > 3) continue
      const far = Math.abs(x - from)
      y += hard * Math.exp(-s * 2.1 - (Math.max(0, far - s * 0.75) / 0.05) ** 2) * Math.cos((far - s * 0.75) * 46) * Math.min(1, s * 30) * (1 / (1 + far * 3))
    }
    return y
  }
  const surface = (level, u, how, lift = 0) => {
    const p = []
    for (let x = -2.2; x <= 2.2; x += 0.01) p.push([x * S, (level + wave(x, u, how) + lift) * S])
    return p
  }
  /** What stands behind the things in it: the surface seen from a little above. */
  const waterBack = (g, u, level, how) => {
    if (dry || level >= DEEP) return
    g.save()
    g.clip(pit(3))
    const band = Math.min(0.034, (DEEP - level) * 0.6)
    g.fillStyle = C.top
    g.beginPath()
    surface(level - band, u, { ...how, swell: (how?.swell ?? 0.004) * 0.6 }).forEach((p) => g.lineTo(...p))
    surface(level + 0.01, u, how).reverse().forEach((p) => g.lineTo(...p))
    g.fill()
    g.restore()
  }
  /** The water itself, over what is under its surface. life: 0 to 1, how much lives in it; clock: the time its fish go by, when a cut must not move them. */
  const water = (g, u, level, how, { life = 0, lamp, clock = u } = {}) => {
    if (dry || level >= DEEP) return
    g.save()
    g.clip(pit(3))
    const line = surface(level, u, how)
    const body = new Path2D()
    line.forEach((p) => body.lineTo(...p))
    body.lineTo(2.2 * S, 4 * S)
    body.lineTo(-2.2 * S, 4 * S)
    body.closePath()
    const k = g.createLinearGradient(0, level * S, 0, Math.max(level + 0.5, DEEP) * S)
    k.addColorStop(0, clear(C.water, 0.93))
    k.addColorStop(1, clear(C.deep, 0.97))
    g.fillStyle = k
    g.fill(body)
    g.clip(body)
    if (lamp) soft(g, lamp.x * S, (level + 0.02) * S, S * 0.3, S * 0.16, C.lamp, 0.34 * lamp.k)
    // short strokes that drift under the surface
    pen(g, 'rgba(120,180,226,.38)', 0.0026)
    for (let i = 0; i < 46; i++) {
      const y = level + 0.05 + (hash(i * 3.7) * 1.1) ** 1.3 * 2.2
      const x = ((((hash(i * 1.9) * 2.6 + clock * 0.018 * (i % 2 ? 1 : -1)) % 2.6) + 2.6) % 2.6) - 1.3
      const w = 0.03 + 0.03 * hash(i * 7)
      g.beginPath()
      g.moveTo((x - w) * S, y * S)
      g.bezierCurveTo((x - w * 0.4) * S, (y - 0.012) * S, (x + w * 0.3) * S, (y + 0.012) * S, (x + w) * S, (y - 0.003) * S)
      g.stroke()
    }
    for (let i = 0; i < 16; i++) {
      const here = clamp((life - hash(i * 9.7)) * 8)
      if (here <= 0) continue
      const deep = Math.min(DEEP - 0.08, level + 0.12 + hash(i * 2.3) * (DEEP - level - 0.1))
      const speed = 0.05 + 0.06 * hash(i * 4.9)
      const a = clock * speed * 5 + i * 2.4
      g.save()
      g.globalAlpha *= here
      fish(g, Math.sin(a) * 0.3 * (0.6 + 0.4 * hash(i)), deep + 0.02 * Math.sin(clock * 0.9 + i), 0.03 + 0.02 * hash(i * 6.1), Math.cos(a), clock * 9 + i)
      g.restore()
    }
    g.restore()
    g.save()
    g.clip(pit(3))
    pen(g, 'rgba(222,240,252,.95)', 0.0042)
    g.beginPath()
    line.forEach((p) => g.lineTo(...p))
    g.stroke()
    g.restore()
  }
  /** A small fish of lines, r long to each side; way: 1 to the right, -1 to the left, between them it turns. */
  const fish = (g, x, y, r, way, beat = 0) => {
    const w = Math.sign(way || 1) * Math.max(0.25, Math.min(1, Math.abs(way) * 2))
    put(g, x * S, y * S, 0, r * S * w, r * S, () => {
      const wag = 0.16 * Math.sin(beat)
      const p = new Path2D(`M0.95 0 C0.5 -0.5 -0.2 -0.45 -0.55 -0.06 L-1 ${-0.36 + wag} L-0.86 ${wag * 0.6} L-1 ${0.36 + wag} L-0.55 0.06 C-0.2 0.45 0.5 0.5 0.95 0Z`)
      g.fillStyle = '#7d8a8c'
      g.fill(p)
      g.strokeStyle = C.line
      g.lineWidth = 0.09
      g.lineJoin = 'round'
      g.stroke(p)
      g.fillStyle = C.line
      g.beginPath()
      g.arc(0.55, -0.08, 0.075, 0, 7)
      g.fill()
    })
  }
  /** What flies up where something falls in: drops that were thrown at `at`, at x and y, hard: how far. */
  const splash = (g, u, at, x, y, hard, n = 9) => {
    const s = u - at
    if (dry || s <= 0 || s > 0.9) return
    for (let i = 0; i < n; i++) {
      const vx = ((i + 0.5) / n - 0.5) * 2.2 * hard + (hash(i + at) - 0.5) * 0.4 * hard
      const vy = -(1.5 + hash(i * 3 + at) * 1.3) * hard
      const [px, py] = [x + vx * s, y + vy * s + 3.4 * s * s]
      if (py > y + 0.02) continue
      drop(g, px, py, 0.006 + 0.007 * hash(i * 5 + at) * (0.5 + hard), Math.atan2(vy + 6.8 * s, vx))
    }
  }
  /** One drop of it, pointed against its way. */
  const drop = (g, x, y, r, way = Math.PI / 2, long = 1.6) => {
    if (dry) return mark(g, x * S, y * S)
    put(g, x * S, y * S, way / RAD, r * S, r * S, () => {
      const p = new Path2D(`M1 0 C1 0.75 0 0.95 -${long * 1.2} 0 C0 -0.95 1 -0.75 1 0Z`)
      g.fillStyle = C.top
      g.fill(p)
      g.strokeStyle = '#dff0fc'
      g.lineWidth = 0.2
      g.stroke(p)
    })
  }

  // ---- the boat ----
  const HULL = new Path2D('M-1 -0.2 C-0.5 -0.06 0.5 -0.06 1 -0.26 C0.92 0.14 0.72 0.36 0.5 0.36 L-0.5 0.36 C-0.76 0.36 -0.92 0.12 -1 -0.2Z')
  /**
   * A boat with whoever sits in it. at: { x, y, r } the middle of its keel (parts of S, degrees); w: half its length; draw(g): what sits in it,
   * drawn between its two sides about the middle of the seat; swing: the lamp on its bow, in degrees.
   */
  const boat = (g, at, w, draw, { swing = 0, lamp = 1, inside = () => {} } = {}) => {
    g.save()
    g.translate(at.x * S, at.y * S)
    g.rotate(at.r * RAD)
    const k = w * S
    if (dry) {
      mark(g, -k, -0.2 * k), mark(g, k, -0.2 * k)
      draw?.(g)
      return g.restore()
    }
    g.lineCap = g.lineJoin = 'round'
    g.save()
    g.translate(0, -0.36 * k)
    // the far side, and the pole with its lamp
    g.scale(k, k)
    g.fillStyle = blend(C.wood, '#000000', 0.45)
    g.strokeStyle = C.line
    g.lineWidth = 0.018
    const far = new Path2D('M-1 -0.2 C-0.5 -0.3 0.5 -0.32 1 -0.26 C0.5 -0.02 -0.5 -0.02 -1 -0.2Z')
    g.fill(far)
    g.stroke(far)
    g.lineWidth = 0.034
    g.beginPath()
    g.moveTo(0.7, -0.1)
    g.bezierCurveTo(0.73, -0.7, 0.72, -1.02, 0.86, -1.04)
    g.quadraticCurveTo(0.99, -1.05, 1, -0.92)
    g.stroke()
    put(g, 1, -0.92, swing, 1, 1, () => {
      g.lineWidth = 0.016
      if (lamp > 0) {
        const f = g.createRadialGradient(0, 0.17, 0, 0, 0.17, 0.62)
        f.addColorStop(0, clear(C.lamp, 0.5 * lamp))
        f.addColorStop(0.4, clear(C.lamp, 0.14 * lamp))
        f.addColorStop(1, clear(C.lamp, 0))
        g.fillStyle = f
        g.fillRect(-0.7, -0.5, 1.4, 1.4)
      }
      g.beginPath()
      g.moveTo(0, 0)
      g.lineTo(0, 0.06)
      g.stroke()
      const glass = new Path2D('M-0.08 0.08 L0.08 0.08 L0.1 0.25 L-0.1 0.25Z')
      g.fillStyle = blend('#4a3a28', '#ffe2ac', lamp)
      g.fill(glass)
      g.stroke(glass)
      g.lineWidth = 0.03
      g.beginPath()
      g.moveTo(-0.11, 0.265)
      g.lineTo(0.11, 0.265)
      g.moveTo(-0.07, 0.065)
      g.lineTo(0.07, 0.065)
      g.stroke()
    })
    g.restore()
    draw?.(g)
    g.save()
    g.translate(0, -0.36 * k)
    g.scale(k, k)
    const wood = g.createLinearGradient(-1, 0, 1, 0)
    wood.addColorStop(0, blend(C.wood, '#000000', 0.3))
    wood.addColorStop(1, blend(C.wood, C.lamp, 0.3 * lamp))
    g.fillStyle = wood
    g.fill(HULL)
    g.save()
    g.clip(HULL)
    g.strokeStyle = clear(C.line, 0.5)
    g.lineWidth = 0.013
    for (const y of [0.05, 0.19]) {
      g.beginPath()
      g.moveTo(-1, y - 0.16)
      g.bezierCurveTo(-0.5, y, 0.5, y, 1, y - 0.2)
      g.stroke()
    }
    g.restore()
    // a patch, with stitches: it has been mended before
    g.lineWidth = 0.014
    g.strokeStyle = clear(C.line, 0.8)
    g.fillStyle = blend(C.wood, '#000000', 0.2)
    put(g, -0.38, 0.13, 9, 1, 1, () => {
      g.beginPath()
      g.rect(-0.13, -0.08, 0.26, 0.16)
      g.fill()
      g.stroke()
      for (const [x, y] of [[-0.13, 0], [0.13, 0], [0, -0.08], [0, 0.08]]) g.beginPath(), g.moveTo(x - 0.022, y - 0.022), g.lineTo(x + 0.022, y + 0.022), g.stroke()
    })
    g.strokeStyle = C.line
    g.lineWidth = 0.026
    g.stroke(HULL)
    g.restore()
    inside(g)
    g.restore()
  }
  /** The actor in that boat, for its draw(g). at(v): where the boat is at any time, so what hangs on the actor swings after it. */
  const aboard = (g, u, part, at, w, act = {}) => {
    if (u < part.from || u >= part.to) return null
    const [dx, dy] = [part.x - (part.homeX ?? part.x), part.y - (part.homeY ?? part.y)]
    const b = at(u)
    const own = { ...part, x: dx - part.w / 2, y: dy - w * S * 0.34 - part.h }
    const move = (v) => {
      const [a, m] = [at(v), act.move?.(v) ?? {}]
      return { x: (a.x - b.x) * S + (m.x ?? 0), y: (a.y - b.y) * S + (m.y ?? 0), r: m.r ?? 0, sx: m.sx ?? 1, sy: m.sy ?? 1 }
    }
    const all = { float: 0, ...act, move }
    const places = wispy.where(u, own, all)
    if (!dry) return player(g, u, own, all)
    mark(g, ...places.head)
    return places
  }
  /** The oar, drawn in a paw's own place (art units), turned by r degrees. */
  const oar = (r) => (g) =>
    put(g, 0, 0, r, 1, 1, () => {
      g.lineCap = g.lineJoin = 'round'
      const p = new Path2D('M0 -46 L0 62 M0 62 C-11 66 -12 104 0 110 C12 104 11 66 0 62Z')
      g.strokeStyle = C.line
      g.lineWidth = 12
      g.stroke(p)
      g.fillStyle = g.strokeStyle = '#8a6244'
      g.lineWidth = 6
      g.stroke(p)
      g.fill(p)
    })
  /** A tin cup in a paw (art units), turned by r degrees, full: 0 to 1. */
  const cup = (r, full = 1, size = 1) => (g) =>
    put(g, 0, 0, r, size, size, () => {
      if (mine.cup) return mine.cup(g, clamp(full))
      g.lineJoin = g.lineCap = 'round'
      g.strokeStyle = C.line
      g.lineWidth = 5
      g.beginPath()
      g.arc(21, -12, 10, -1.6, 1.6)
      g.stroke()
      const p = new Path2D('M-20 -34 L20 -34 L16 8 L-16 8Z')
      g.fillStyle = C.tin
      g.fill(p)
      if (full > 0) {
        g.fillStyle = C.top
        g.beginPath()
        g.ellipse(0, -33, 17, 4.5, 0, 0, 7)
        g.globalAlpha *= clamp(full)
        g.fill()
        g.globalAlpha /= clamp(full) || 1
      }
      g.stroke(p)
      g.lineWidth = 3
      g.beginPath()
      g.moveTo(-18, -20)
      g.lineTo(18, -20)
      g.stroke()
    })

  // ---- words ----
  const setFont = (g, px) => (g.font = `${px}px 'Fable Serif'`)
  /**
   * The words of a Part, one at a time in one place. beats: when each comes (seconds after `from`), the last one stays until `to`. how(i):
   * { x, y, r, sx, sy, o } in pixels and degrees, for a word that something moves.
   */
  const caption = (g, u, part, beats, how = () => null) => {
    if (u < part.from || u >= part.to) return
    const words = part.text.split(/\s+/).filter(Boolean)
    let i = -1
    while (i + 1 < words.length && u - part.from >= (beats[i + 1] ?? beats.at(-1) + (i + 2 - beats.length) * 0.3)) i++
    if (i < 0) return
    const at = beats[i] ?? beats.at(-1) + (i + 1 - beats.length) * 0.3
    const s = u - part.from - at
    const own = part.ease === undefined || part.ease === 'pop'
    const k = own ? spring(s + 0.03, 700, 30) : s >= 0.35 ? 1 : (kcParts.EASES[part.ease] ?? kcParts.EASES.calm)(s / 0.35)
    const last = clamp((part.to - u) / 0.12)
    const { x = 0, y = 0, r = 0, sx = 1, sy = 1, o = 1 } = how(i) ?? {}
    const [cx, base] = [part.x + part.w / 2 + x, part.y + part.h * 0.76 + y + (1 - k) * part.size * 0.32]
    if (dry) return mark(g, cx, base)
    put(g, cx, base, r, sx, sy, () => {
      setFont(g, part.size)
      const wide = g.measureText(words[i]).width
      const fit = Math.min(1, part.w / wide)
      g.scale(fit, fit)
      g.textAlign = 'center'
      g.globalAlpha *= clamp(s / 0.07 + 0.3) * last * o
      g.shadowColor = 'rgba(4,8,12,.75)'
      g.shadowBlur = part.size * 0.3 * scale
      g.fillStyle = part.color
      g.fillText(words[i], 0, 0)
      g.fillText(words[i], 0, 0)
    })
  }

  // ---- an actor of this film's own, in Wispy's place ----
  const mine = {}
  const coat = (name, n) => {
    const c = sheet(name, n, n)
    if (c.width !== n) c.width = c.height = n
    const p = c.getContext('2d')
    p.setTransform(1, 0, 0, 1, 0, 0)
    p.globalCompositeOperation = 'source-over'
    p.globalAlpha = 1
    p.clearRect(0, 0, n, n)
    return p
  }
  /** Wispy, or the actor given to motion.yours, in the same box, with the same hops, lean and squash and the same light on it. */
  const player = (g, u, part, act) => {
    if (!mine.actor) return wispy.draw(g, u, part, act)
    const at = wispy.where(u, part, act)
    const [o, x, y] = [[0, 0], [1, 0], [0, 1]].map(at.out)
    const [a, b, c, d] = [x[0] - o[0], x[1] - o[1], y[0] - o[0], y[1] - o[1]]
    const back = ([X, Y]) => ((X -= o[0]), (Y -= o[1]), [(d * X - c * Y) / (a * d - b * c), (a * Y - b * X) / (a * d - b * c)])
    const now = (list, value) => {
      const i = Math.max(0, list.findLastIndex((k) => u >= k[0]))
      return mix(value(list[Math.max(0, i - 1)]), value(list[i]), i ? smooth((u - list[i][0]) / 0.16) : 1)
    }
    const poses = Array.isArray(act.pose) ? act.pose : [[-9, act.pose ?? 'idle']]
    const [since, pose] = poses.findLast((k) => u >= k[0]) ?? poses[0]
    const looks = act.look ?? [[-9, 0, 0]]
    const m = g.getTransform()
    const n = 100 * Math.ceil(clamp(4.8 * Math.hypot(a, b) * Math.hypot(m.a, m.b), 2, 19))
    const p = coat('actor', n)
    p.scale(n / 480, n / 480)
    p.translate(140, 190)
    p.lineJoin = p.lineCap = 'round'
    const hands = { L: back(at.paws.L), R: back(at.paws.R) }
    p.save()
    for (const side of ['L', 'R']) if (act.hold?.[side]) p.save(), p.translate(...hands[side]), act.hold[side](p), p.restore()
    mine.actor(p, { pose, since: u - since, now: u, look: [now(looks, (k) => k[1]), now(looks, (k) => k[2])], blink: (act.blink ?? []).some((v) => u >= v && u < v + 0.12) || (u + (act.seed ?? 0) * 0.7) % 3.1 < 0.11, hands })
    p.restore()
    // the light of the place, and the shade on its other side
    const lay = (color, k, lx, ly) => {
      if (!(k > 0.01)) return
      const f = p.createRadialGradient(100 + lx * 75, 104 + ly * 85, 6, 100 + lx * 75, 104 + ly * 85, 170)
      f.addColorStop(0, color)
      f.addColorStop(1, color + '00')
      p.globalAlpha = clamp(k)
      p.fillStyle = f
      p.fillRect(-140, -190, 480, 480)
    }
    const { light, shade = 0 } = act
    p.globalCompositeOperation = 'source-atop'
    if (light) lay('#1c1630', shade * 0.75, -(light.x ?? 0), -(light.y ?? 1) * 0.6), lay(light.color, (light.k ?? 0.3) * 0.5, light.x ?? 0, light.y ?? 1)
    g.save()
    g.globalAlpha *= part.opacity ?? 1
    g.transform(a, b, c, d, ...o)
    g.drawImage(p.canvas, -140, -190, 480, 480)
    g.restore()
    return at
  }
  /**
   * What this film brings instead of Wispy. Call it once in every Scene, right after motion.page(), with the same things.
   * actor(g, { pose, since, now, look, blink, hands }): draws it in a box 200 wide and 186 high, its soles in the middle of the lower
   * edge (100, 186), its body from 38 to 162, its eyes at (70, 64) and (130, 64). pose: the name the Scene gives for this moment, look:
   * [x, y], where it looks, -1 to 1. hands: { L: [x, y], R: [x, y] }, where its hands are now: lead both arms there. The film moves,
   * leans, squashes and lights it.
   * cup(g, full): what it pours from, in its right hand: the hand holds it at 0, 0, it is 40 wide and goes up to -34. It is tipped here.
   * full: 1 to 0, how much is left in it.
   */
  const yours = (all) => Object.assign(mine, all)

  // ---- the actor: a way of hops ----
  /**
   * stops: [{ at, x, y, air, up, spin, hard }]: it lands at `at` on x, y (y may be a function of the moment, for a thing that gives way),
   * after `air` s in the air, `up` px over the straight line, `spin` turns; hard: how much the landing squashes it. Gives its feet at u:
   * { x, y, r, sx, sy, air }. It crouches before each jump and stretches with its speed.
   */
  const hops = (stops, u) => {
    const y = (stop, at) => (typeof stop.y === 'function' ? stop.y(at) : stop.y)
    let i = 0
    while (i < stops.length - 1 && u >= stops[i + 1].at - (stops[i + 1].air ?? 0.26)) i++
    const [here, next] = [stops[i], stops[i + 1]]
    const air = here.air ?? 0.26
    if (u < here.at && i > 0) {
      const p = clamp((u - here.at + air) / air)
      const from = stops[i - 1]
      const [y0, y1] = [y(from, here.at - air), y(here, here.at)]
      const up = here.up ?? S * 0.16
      const way = (q) => mix(y0, y1, q) - up * 4 * q * (1 - q)
      const speed = (way(Math.min(1, p + 0.04)) - way(Math.max(0, p - 0.04))) / (0.08 * air) / S
      const k = clamp(Math.abs(speed) * 0.045, 0, 0.3)
      return { x: mix(from.x, here.x, p), y: way(p), r: 360 * (here.spin ?? 0) * smooth(p) + ((here.x - from.x) / S) * 26 * Math.sin(Math.PI * p), sx: 1 - k * 0.6, sy: 1 + k, air: Math.sin(Math.PI * p) }
    }
    const landed = ring(u - here.at, 25, 9) * (here.hard ?? 0.4)
    const off = next ? next.at - (next.air ?? 0.26) : Infinity
    const crouch = next ? smooth((u - off + 0.15) / 0.11) * (next.crouch ?? 0.24) : 0
    const down = landed + crouch
    return { x: here.x, y: y(here, u), r: 0, sx: 1 + down * 0.7, sy: Math.max(0.3, 1 - down), air: 0 }
  }
  /** The feet of an actor, moved along when the user drags its Part away from where the Scene has it (homeX, homeY). */
  const dragged = (part, feet) => {
    const [dx, dy] = [part.x - (part.homeX ?? part.x), part.y - (part.homeY ?? part.y)]
    return (v) => {
      const f = feet(v)
      return { ...f, x: f.x + dx, y: f.y + dy }
    }
  }
  /** The actor on the feet a Scene gives (a function of the moment; z: how much larger than its Part). Gives where its head and paws are. */
  const ghost = (g, u, own, feet, act = {}) => {
    if (u < own.from || u >= own.to) return null
    const [X, Y, z] = [own.x + own.w / 2, own.y + own.h, feet(u).z ?? 1]
    const part = { ...own, x: X - (own.w * z) / 2, y: Y - own.h * z, w: own.w * z, h: own.h * z }
    const move = (v) => {
      const f = feet(v)
      return { x: f.x - X, y: f.y - Y, r: f.r ?? 0, sx: f.sx ?? 1, sy: f.sy ?? 1 }
    }
    const all = { float: 0, ...act, move }
    const at = wispy.where(u, part, all)
    if (dry) {
      for (const p of [at.feet, at.head, at.paws.L, at.paws.R]) mark(g, ...p)
      return at
    }
    return player(g, u, part, all)
  }
  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  return {
    ready: face.load(), page, film, C, RAD, DEEP, SHELF, clamp, mix, smooth, out, into, hash, spring, ring, keys, blend, clear, put, soft, view, knocks, sky, behind, back, soil, wave, waterBack, water, fish, splash, drop, boat, aboard, oar, cup, caption, setFont, hops, dragged, ghost, yours, still, mark,
    get dry() { return dry },
  }
})()
