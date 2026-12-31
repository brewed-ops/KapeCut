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
  const FACE = 'Hard Word'
  const font = new FontFace(FACE, `url("${new URL('fonts/dela-gothic.woff2', here).href}")`)
  document.fonts.add(font)
  const fonts = font.load()
  const C = { paper: '#e9e4da', ink: '#15161c', white: '#fffaf0', gold: '#d9a53a' }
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
    const n = far < 3 * scale ? 1 : Math.round(clamp(far / (5 * scale), 4, 14))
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

  // ---- how it breaks ----
  // Rays run from the blow to the edges of the picture and rings cross them, as in glass. The same blow always breaks it the same way.
  const inside = (poly) => {
    // cut to the picture's own edges
    let p = poly
    for (const [axis, at, side] of [[0, 0, 1], [0, W, -1], [1, 0, 1], [1, H, -1]]) {
      const ok = (q) => (q[axis] - at) * side >= 0
      p = p.flatMap((q, i) => {
        const b = p[(i + 1) % p.length]
        const k = (at - q[axis]) / (b[axis] - q[axis] || 1)
        const cross = [mix(q[0], b[0], k), mix(q[1], b[1], k)]
        return ok(q) ? (ok(b) ? [q] : [q, cross]) : ok(b) ? [cross] : []
      })
    }
    return p
  }
  let broken = null
  /** The pieces of a blow at x, y (of W and H): [{ at: its middle, shape: [[x, y], ...], far: how far from the blow, i }], and its cracks. */
  const breakAt = (bx, by) => {
    const key = `${bx}|${by}`
    if (broken?.key === key) return broken
    const [cx, cy] = [bx * W, by * H]
    const N = 9
    const angle = (i) => ((i + 0.85 * (hash((i % N) * 3.7 + 4) - 0.5)) / N) * Math.PI * 2
    const knot = (i, d) => [cx + Math.cos(angle(i)) * d * S, cy + Math.sin(angle(i)) * d * S]
    const pieces = []
    const cracks = []
    for (let i = 0; i < N; i++) {
      cracks.push([knot(i, 0), knot(i, 2.4), i])
      // each part between two rays breaks where it likes: seldom at the same distance as the one beside it
      const rings = [0.1 + 0.12 * hash(i * 5.1), 0.42 + 0.34 * hash(i * 2.9 + 1), hash(i * 8.3) > 0.45 ? 0.98 + 0.4 * hash(i * 4.4) : 0].filter(Boolean)
      let before = [0, 0]
      for (const [r, ring] of [...rings, 2.4].entries()) {
        const next = [ring * (0.74 + 0.5 * hash(i * 6.1 + r)), ring * (0.74 + 0.5 * hash(i * 7.9 + r * 2))]
        const shape = inside([knot(i, before[0]), knot(i, next[0]), knot(i + 1, next[1]), knot(i + 1, before[1])].filter((q, n, all) => n === 0 || q[0] !== all[0][0] || q[1] !== all[0][1]))
        if (ring < 2) cracks.push([knot(i, next[0]), knot(i + 1, next[1]), r + 0.5])
        before = next
        if (shape.length < 3) continue
        const mid = shape.reduce((m, q) => [m[0] + q[0] / shape.length, m[1] + q[1] / shape.length], [0, 0])
        pieces.push({ shape, at: mid, far: Math.hypot(mid[0] - cx, mid[1] - cy) / S, i: pieces.length })
      }
    }
    return (broken = { key, pieces, cracks, at: [cx, cy] })
  }
  /** One crack is never straight: the points on its way from a to b. */
  const jag = ([a, b, r]) => {
    const n = Math.max(4, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / S / 0.09))
    return Array.from({ length: n + 1 }, (_, i) => {
      const k = i / n
      const off = i && i < n ? (hash(i * 3.3 + a[0] + r) - 0.5) * S * 0.017 : 0
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return [mix(a[0], b[0], k) - ((b[1] - a[1]) / len) * off, mix(a[1], b[1], k) + ((b[0] - a[0]) / len) * off]
    })
  }
  const reach = (crack, [cx, cy]) => crack.slice(0, 2).map((q) => Math.hypot(q[0] - cx, q[1] - cy) / S)
  /** The cracks as they run out from the blow: far is how far they are, of S. */
  const cracks = (g, blow, far, a = 1) => {
    if (dry || far <= 0) return
    g.save()
    g.lineJoin = 'round'
    for (const [color, w, off] of [['rgba(10,12,20,0.75)', 0.0055, 0.0018], ['rgba(255,255,255,0.95)', 0.0024, 0]]) {
      g.strokeStyle = color
      g.lineWidth = S * w
      g.globalAlpha = a
      g.beginPath()
      for (const c of blow.cracks) {
        const [from, to] = reach(c, blow.at)
        if (Math.min(from, to) > far) continue
        const pts = from <= to ? jag(c) : jag(c).reverse()
        const k = clamp((far - Math.min(from, to)) / Math.max(0.02, Math.abs(to - from)))
        pts.slice(0, 1 + Math.ceil(k * (pts.length - 1))).forEach(([x, y], i) => (i ? g.lineTo(x + S * off, y + S * off) : g.moveTo(x + S * off, y + S * off)))
      }
      g.stroke()
    }
    g.restore()
  }
  /** The gold that runs along the cracks, from the edges of the picture to where the blow was. k: 0 to 1; heads of light run before it. */
  const seams = (g, u, blow, k, shine = 0) => {
    if (dry || k <= 0) return
    const most = 1.75
    const front = most * (1 - k)
    const pts = []
    for (const c of blow.cracks) {
      const [from, to] = reach(c, blow.at)
      const line = from >= to ? jag(c) : jag(c).reverse() // from the outside in
      const [hi, lo] = [Math.max(from, to), Math.min(from, to)]
      if (hi < front) continue
      const q = clamp((hi - front) / Math.max(0.03, hi - lo))
      const n = q * (line.length - 1)
      const way = line.slice(0, Math.floor(n) + 1)
      if (n % 1 > 0.01) { const [a, b] = [line[Math.floor(n)], line[Math.floor(n) + 1]]; way.push([mix(a[0], b[0], n % 1), mix(a[1], b[1], n % 1)]) }
      if (way.length > 1) pts.push({ way, tip: q < 1 && way.at(-1), c })
    }
    g.save()
    g.lineJoin = g.lineCap = 'round'
    const metal = g.createLinearGradient(0, 0, W, H)
    for (let i = 0; i <= 10; i++) metal.addColorStop(i / 10, ['#8d5b12', '#d9a53a', '#ffe9a8', '#c98d26'][(i * 7) % 4])
    const line = (style, w, dx, dy) => {
      g.strokeStyle = style
      for (const { way, c } of pts) {
        // poured by hand: no two are as thick
        g.lineWidth = S * w * (0.72 + 0.7 * hash(c[0][0] + c[1][1]))
        g.beginPath()
        way.forEach(([x, y], i) => (i ? g.lineTo(x + dx * S, y + dy * S) : g.moveTo(x + dx * S, y + dy * S)))
        g.stroke()
      }
    }
    line('rgba(20,12,4,0.55)', 0.0135, 0.002, 0.0035)
    line(metal, 0.0105, 0, 0)
    line('rgba(255,246,206,0.85)', 0.003, -0.0016, -0.0022)
    if (shine > 0) {
      // a light goes over the gold
      const x = mix(-0.5, 1.5, shine) * W
      const sweep = g.createLinearGradient(x - S * 0.3, 0, x + S * 0.3, S * 0.2)
      sweep.addColorStop(0, 'rgba(255,255,240,0)')
      sweep.addColorStop(0.5, 'rgba(255,255,240,1)')
      sweep.addColorStop(1, 'rgba(255,255,240,0)')
      line(sweep, 0.012, 0, 0)
    }
    for (const { tip } of pts) if (tip) shadow(g, ...tip, S * 0.12, S * 0.12, 0.9, '255,214,120')
    g.restore()
  }
  /** Path of a shape round its own middle. */
  const trace = (g, shape, [mx, my]) => {
    g.beginPath()
    shape.forEach(([x, y], i) => (i ? g.lineTo(x - mx, y - my) : g.moveTo(x - mx, y - my)))
    g.closePath()
  }
  /** A piece of the picture at x, y: size s, turned by r, tipped by tip degrees round the line at `axis` degrees. full: the canvas it is a piece of. */
  const piece = (g, p, full, x, y, { s = 1, r = 0, tip = 0, axis = 0, high = 1, dull = 0 } = {}) => {
    if (dry) return mark(g, x, y)
    const lean = Math.cos(tip * RAD)
    put(g, x, y, r, s, s, () => {
      g.rotate(axis * RAD)
      g.scale(1, Math.sign(lean || 1) * Math.max(0.04, Math.abs(lean)))
      g.rotate(-axis * RAD)
      if (high > 0) {
        g.save()
        g.shadowColor = `rgba(38,34,52,${0.5 * Math.min(1, high)})`
        g.shadowBlur = S * 0.03 * high * scale
        ;[g.shadowOffsetX, g.shadowOffsetY] = [S * 0.024 * high * scale, S * 0.036 * high * scale]
        trace(g, p.shape, p.at)
        g.fillStyle = '#7f8fa6'
        g.fill()
        g.restore()
      }
      g.save()
      trace(g, p.shape, p.at)
      g.clip()
      g.drawImage(full, -p.at[0], -p.at[1], W, H)
      if (dull > 0) (g.fillStyle = `rgba(112,120,134,${dull})`), g.fillRect(-W, -H, W * 2, H * 2)
      // it catches the window when it tips
      const glint = clamp(Math.abs(Math.sin(tip * RAD)) * 0.5)
      if (glint > 0.02) (g.fillStyle = `rgba(${tip > 0 ? '255,255,255' : '12,16,34'},${glint})`), g.fillRect(-W, -H, W * 2, H * 2)
      g.restore()
      // the edge of the glass
      trace(g, p.shape, p.at)
      g.lineJoin = 'round'
      g.lineWidth = (S * 0.0075) / Math.max(0.5, s)
      g.strokeStyle = 'rgba(196,222,232,0.95)'
      g.stroke()
      g.lineWidth = (S * 0.002) / Math.max(0.5, s)
      g.strokeStyle = 'rgba(40,62,88,0.8)'
      g.stroke()
    })
  }

  // ---- words ----
  const wide = (text, px) => {
    main.save()
    main.font = `100px '${FACE}'`
    const w = main.measureText(text).width / 100
    main.restore()
    return w * px
  }
  const fit = (part) => Math.min(part.size, part.w / wide(part.text, 1))
  /** Words as they are said, each pressed down from 1.25 of its size. times: when each comes; none: 0.2 apart. They go letter by letter, down. */
  const say = (g, u, part, { times } = {}) => {
    if (u < part.from || part.on === false) return
    const px = fit(part)
    let x = part.x
    const gone = part.to === undefined ? 0 : into((u - part.to + 0.16) / 0.16, 2)
    part.text.split(' ').forEach((word, i) => {
      const s = u - (times?.[i] !== undefined ? times[i] + part.from - times[0] : part.from + i * 0.2)
      const w = wide(word, px)
      if (s > 0 && gone < 1) {
        const e = part.ease === undefined || part.ease === 'pop' ? spring(s, 480, 26) : enter({ ...part, from: 0 }, s)
        const y = part.y + part.h * 0.82 + gone * px * 0.8
        if (dry) mark(g, x, y)
        else
          put(g, x + w / 2, y, 0, mix(1.25, 1, e), mix(1.25, 1, e), () => {
            g.globalAlpha *= clamp(s / 0.06) * (1 - gone)
            g.font = `${px}px '${FACE}'`
            g.textAlign = 'center'
            g.fillStyle = part.color
            if (part.color !== C.ink) (g.shadowColor = 'rgba(8,10,24,0.7)'), (g.shadowBlur = S * 0.025 * scale), (g.shadowOffsetY = S * 0.005 * scale)
            g.fillText(word, 0, 0)
          })
      }
      x += w + px * 0.3
    })
  }
  /** The hard word: a block of black that comes from behind the camera and lands at `at`. { dx, dy, r, s }: where it is off its place. */
  const FLY = 0.2
  const block = (g, u, part, at, { dx = 0, dy = 0, r = 0, s = 1 } = {}) => {
    const q = u - (at - FLY)
    if (q < 0 || part.on === false) return
    const k = clamp(q / FLY)
    const big = k < 1 ? mix(4.6, 1, k ** 0.55) : 1 + 0.06 * ring(u - at, 40, 14)
    const px = fit(part)
    const [cx, cy] = [part.x + part.w / 2 + dx * S, part.y + part.h / 2 + dy * S]
    if (dry) return mark(g, cx + part.w * big * s, cy)
    put(g, cx, cy, r + (1 - k) * -9, big * s, big * s, () => {
      g.font = `${px}px '${FACE}'`
      g.textAlign = 'center'
      const y = px * 0.355
      g.save()
      g.shadowColor = 'rgba(4,6,16,0.6)'
      g.shadowBlur = S * 0.04 * scale
      g.shadowOffsetY = S * 0.025 * scale
      g.fillStyle = '#2b2d38'
      g.fillText(part.text, 0, y)
      g.restore()
      for (let i = 9; i > 0; i--) (g.fillStyle = i > 7 ? '#0a0b10' : '#3a3c49'), g.fillText(part.text, S * 0.0022 * i, y + S * 0.0026 * i)
      g.fillStyle = part.color
      g.fillText(part.text, 0, y)
      g.strokeStyle = 'rgba(255,255,255,0.22)'
      g.lineWidth = S * 0.0022
      g.strokeText(part.text, -S * 0.0008, y - S * 0.0012)
    })
  }

  // ---- the place and who speaks ----
  const pics = {}
  const picture = (name) => {
    const i = (pics[name] = new Image())
    i.src = new URL(`room/${name}.webp`, here).href
    return i.decode()
  }
  /** cut: true for a video with a clear ground (a .webm with alpha): then the shelves of this Style are behind the person. Nothing else changes. */
  let cut = false
  const speaker = (video, asked = {}) => {
    live = video
    cut = Boolean(asked.cut)
    return (motion.ready = Promise.all([fonts, video ? video.ready : kape.ready, picture('room'), picture('bench')]))
  }
  const LIGHT = {
    fill: [0.66, 0.68, 0.78],
    lift: [0.008, 0.01, 0.024],
    lamps: [
      { x: -1.6, y: -1.1, z: 0.7, soft: 0.2, color: [1.35, 1.45, 1.6] },
      { x: 1.5, y: 0.2, z: 0.35, soft: 0.15, color: [0.95, 0.56, 0.26] },
    ],
  }
  /**
   * The picture that breaks, whole: the speaker before the shelves, on its own canvas. The speaker Part's box is head and chest with view.pix 4.
   * view: { pix, x, y (of S), face: how near a video is }. name: more than one of them in a Frame need names of their own.
   */
  const whole = (part, { view = {}, act = {}, name = 'whole' } = {}) => {
    const c = sheet(name)
    if (dry) return c
    const g = c.getContext('2d')
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.imageSmoothingEnabled = true
    g.imageSmoothingQuality = 'high'
    const { pix: art = 4, x: vx = 0, y: vy = 0 } = view
    const near = art / 4
    const eye = [Math.round(part.x + part.w / 2 + vx * S), Math.round(part.y + 112 * art * (S / 1080) + vy * S)]
    if (!live || cut) {
      const p = pics.room
      const w = W * 1.1 * mix(1, near, 0.5)
      const h = (w * p.height) / p.width
      g.drawImage(p, W / 2 - w / 2 + vx * S * 0.4, H * 0.5 - h / 2, w, h)
      shadow(g, eye[0] + S * 0.05, eye[1] + S * 0.15, S * 1.3 * near, S * 1.7 * near, 0.5, '6,8,26')
    }
    if (live) {
      const f = live.frame
      const [w, h] = [f.videoWidth || f.width, f.videoHeight || f.height]
      const q = Math.max(W / w, H / h) * (part.zoom ?? 1) * (near < 1 && !cut ? 1 : near)
      g.drawImage(f, W / 2 + (part.shiftX ?? 0) + vx * S - (w * q) / 2, H * 0.38 + (part.shiftY ?? 0) + vy * S * 0.4 - h * q * 0.38, w * q, h * q)
    } else kape.draw(g, now, { ...act, pix: art * (S / 1080), x: eye[0], y: eye[1], light: LIGHT })
    if (!live || cut) {
      // the bench hides where a person, or KAPE, ends
      const p = pics.bench
      const w = W * mix(1, near, 0.7)
      const h = (w * p.height) / p.width
      g.drawImage(p, W / 2 - w / 2 + vx * S, H * (0.735 + (near - 1) * 0.2) + vy * S - h * 0.72, w, h)
    }
    const v = g.createRadialGradient(W / 2, H * 0.4, S * 0.5, W / 2, H * 0.45, H * 0.68)
    v.addColorStop(0, 'rgba(8,10,30,0)')
    v.addColorStop(1, 'rgba(8,10,30,0.6)')
    g.fillStyle = v
    g.fillRect(0, 0, W, H)
    return c
  }
  /** What is behind the picture: pale paper, light from the left. */
  const paper = (g) => {
    if (dry) return
    const l = g.createLinearGradient(-W * 0.2, 0, W * 1.2, H)
    l.addColorStop(0, '#f6f2ea')
    l.addColorStop(0.55, C.paper)
    l.addColorStop(1, '#c9c3bb')
    g.fillStyle = l
    g.fillRect(-W, -H, W * 3, H * 3)
  }
  /** Small splinters that fly from x, y at a moment. up: they are pulled down again. */
  const splinters = (g, u, at, x, y, n, hard) => {
    const s = u - at
    if (dry || s <= 0 || s > 1.1) return
    for (let i = 0; i < n; i++) {
      const a = hash(i * 1.9 + at) * Math.PI * 2
      const v = S * hard * (0.3 + hash(i * 5.3))
      const [px, py] = [x + Math.cos(a) * v * s, y + Math.sin(a) * v * s + S * 1.5 * s * s]
      const r = S * (0.006 + 0.012 * hash(i * 7.1)) * (1 - smooth((s - 0.7) / 0.4))
      put(g, px, py, s * 700 * (hash(i) - 0.5) + i * 40, 1, 0.4 + 0.6 * Math.abs(Math.sin(s * 14 + i)), () => {
        g.fillStyle = i % 3 ? 'rgba(214,234,244,0.95)' : '#ffffff'
        g.beginPath()
        g.moveTo(-r, r * 0.7)
        g.lineTo(r * 1.2, 0)
        g.lineTo(-r * 0.2, -r)
        g.fill()
      })
    }
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    ready: fonts, page, film, C, RAD, FLY, clamp, mix, smooth, out, into, hash, spring, knock: ring, during, shake, camera, put, shadow, wide, breakAt, cracks, seams, piece, say, block, speaker, whole, paper, splinters, still, mark, sheet,
    get dry() { return dry }, get now() { return now },
  }
  return motion
})()
