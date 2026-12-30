// The motion helper of this Style. A Scene loads it after kc-parts.js and wispy.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. The font is found beside this file.
//
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 32 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Step Grotesk', `url("${new URL('fonts/bricolage.woff2', here).href}")`, { weight: '500 800', stretch: '75% 100%' })
  document.fonts.add(face)
  // a green wall, one bright green for what is in step, a dull one for what is not
  const C = { wall: '#19351d', night: '#0c1a0e', lit: '#28592f', grid: '#4c7a53', mint: '#97f9a2', dull: '#7b9484', white: '#fafcfa', ink: '#0e1f11' }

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
  /** first: the earliest moment the lens may see. Below 0 a Scene that starts in full swing has its blur from the first Frame on. */
  const film = (draw, first = 0) => (t, parts) => {
    const at = (u) => {
      dry = true
      marks = []
      main.setTransform(scale, 0, 0, scale, 0, 0)
      draw(main, u, parts)
      dry = false
      return marks
    }
    const [now, before] = [at(t), at(Math.max(first, t - SHUTTER))]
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
        one(layer, Math.max(first, t - (SHUTTER * (n - 1 - i)) / n))
        main.globalAlpha = 1 / (i + 1)
        main.drawImage(layer.canvas, 0, 0)
      }
      main.globalAlpha = 1
    }
    if (floor) shine(floor), (floor = null)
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

  /** A floor that shines: what stands above y is seen in it, upside down, and goes out over `long`. m: the camera's matrix, whose places y and long are in. Once a Frame, over the finished picture. */
  const shine = ({ m, y, long, k }) => {
    const g = main
    const c = sheet('shine', Math.ceil(main.canvas.width / 3), Math.ceil(main.canvas.height / 3))
    const s = c.getContext('2d')
    const small = new DOMMatrix([c.width / main.canvas.width, 0, 0, c.height / main.canvas.height, 0, 0])
    s.globalCompositeOperation = 'copy'
    s.setTransform(small.multiply(m).multiply(new DOMMatrix([1, 0, 0, -1, 0, 2 * y])).multiply(m.inverse()))
    s.drawImage(g.canvas, 0, 0)
    s.globalCompositeOperation = 'destination-in'
    s.setTransform(small.multiply(m))
    const f = s.createLinearGradient(0, y, 0, y + long)
    f.addColorStop(0, `rgba(0,0,0,${k})`)
    f.addColorStop(1, 'rgba(0,0,0,0)')
    s.fillStyle = f
    s.fillRect(-9 * S, y, 18 * S, 9 * S)
    g.save()
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.imageSmoothingQuality = 'medium'
    g.drawImage(c, 0, 0, main.canvas.width, main.canvas.height)
    g.restore()
  }

  // ---- the wall ----
  // Places are in parts of S: x from the middle, y down from the line that everything hangs from. A square of the wall is CELL, two beads wide.
  const CELL = 0.045
  const FLOOR = 0.84
  const TOP = 0.2 // where the first beads hang
  /** cam: { x, y, zoom, r } the place in the middle of the picture; ky: a knock, r: a lean in degrees. */
  let full = false // the name's Part has `full`: strings to both edges, and a floor that shines
  let floor = null // the shining floor of this Frame, drawn by film
  const view = (g, cam, draw) => {
    g.save()
    g.translate(W / 2, H / 2 + (cam.ky ?? 0) * S)
    g.rotate((cam.r ?? 0) * RAD)
    g.scale(cam.zoom, cam.zoom)
    g.translate(-cam.x * S, -cam.y * S)
    if (dry) mark(g, cam.x * S, cam.y * S), mark(g, (cam.x + 0.4) * S, (cam.y + 0.4) * S)
    draw()
    if (full && !dry) floor = { m: g.getTransform(), y: FLOOR * S, long: 0.62 * S, k: 0.5 }
    g.restore()
  }
  /** The green wall with its squares and the floor. light: { x, y, k } where the lamp points; dark: 0 to 1, how far the rest goes out. */
  const wall = (g, cam, { light, dark = 0 } = {}) => {
    if (dry) return
    g.fillStyle = blend(C.wall, C.night, 0.35 + dark * 0.5)
    g.fillRect(-S, -S, W + 2 * S, H + 2 * S)
    view(g, cam, () => {
      if (light) soft(g, light.x * S, light.y * S, S * (light.r ?? 0.95), S * (light.r ?? 0.95) * 1.15, C.lit, light.k ?? 1)
      g.lineWidth = Math.max(0.0011, 0.0016 / cam.zoom) * S
      g.strokeStyle = clear(C.grid, 0.34 * (1 - dark * 0.45))
      g.beginPath()
      const [w, h] = [(W / S / cam.zoom) * 0.62 + 0.15, (H / S / cam.zoom) * 0.62 + 0.1]
      for (let i = Math.floor((cam.x - w) / CELL); i <= (cam.x + w) / CELL; i++) g.moveTo(i * CELL * S, (cam.y - h) * S), g.lineTo(i * CELL * S, Math.min(FLOOR, cam.y + h) * S)
      for (let i = Math.floor((cam.y - h) / CELL); i <= Math.min(FLOOR / CELL, (cam.y + h) / CELL); i++) g.moveTo((cam.x - w) * S, i * CELL * S), g.lineTo((cam.x + w) * S, i * CELL * S)
      g.stroke()
      // the floor: the wall ends, a step comes forward
      const k = g.createLinearGradient(0, FLOOR * S, 0, (FLOOR + 0.5) * S)
      k.addColorStop(0, blend(C.lit, C.night, 0.25 + dark * 0.5))
      k.addColorStop(1, C.night)
      g.fillStyle = k
      g.fillRect(-3 * S, FLOOR * S, 6 * S, 3 * S)
      g.fillStyle = clear(C.mint, 0.32 * (1 - dark * 0.7))
      g.fillRect(-3 * S, FLOOR * S, 6 * S, 0.003 * S)
    })
  }
  const shade = (g, x, y, w, k = 1) => soft(g, x * S, y * S, w * S, w * S * 0.2, '#020703', 0.75 * k)

  // ---- the line, and what hangs from it ----
  /** How far the line is down at x. hits: [[when, x, how far], ...]: it gives way there, and the dent runs out to both sides. */
  const sag = (x, u, hits = []) => {
    let y = 0
    for (const [at, from, hard] of hits) {
      const s = u - at
      if (s <= 0 || s > 1.6) continue
      const far = Math.abs(x - from)
      y += hard * Math.exp(-s * 5) * Math.cos(s * 21) * Math.exp(-((far / 0.3) ** 2)) * Math.min(1, s * 45)
      y += hard * 0.5 * Math.exp(-s * 3 - ((far - s * 1.5) / 0.09) ** 2)
    }
    return y
  }
  const line = (g, u, hits, color = C.white) => {
    if (dry) return
    g.lineJoin = g.lineCap = 'round'
    for (const [dy, c, w] of [[0.022, 'rgba(2,8,4,.34)', 0.013], [0, color, 0.011]]) {
      g.strokeStyle = c
      g.lineWidth = w * S
      g.beginPath()
      for (let x = -1.5; x <= 1.5; x += 0.02) g.lineTo((x + dy * 0.7) * S, (sag(x, u, hits) + dy) * S)
      g.stroke()
    }
  }
  const beads = new Map()
  /**
   * The name as strings of beads: [{ x, rows: [y, ...], end }], one string for each column of squares its letters cover, so it can be
   * read only while they all hang the same way. part: a Part with the words, and its w and h: how wide and high they are.
   * With `full: true` on it more strings hang on both sides of the name, out over the edges of the picture: { side: true }, never bright.
   */
  const strings = (part) => {
    full = !!part.full
    const key = [part.text, Math.round(part.w), Math.round(part.h), full].join('|')
    if (beads.has(key)) return beads.get(key)
    const cell = CELL / 2
    const cols = Math.max(8, Math.round(part.w / S / cell))
    const rows = Math.max(6, Math.round(part.h / S / cell))
    const N = 8
    const c = Object.assign(document.createElement('canvas'), { width: cols * N, height: rows * N })
    const ctx = c.getContext('2d', { willReadFrequently: true })
    setFont(ctx, 200, 800, 75)
    ctx.letterSpacing = '5px'
    const m = ctx.measureText(part.text)
    const [wide, high] = [m.actualBoundingBoxLeft + m.actualBoundingBoxRight, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent]
    const kx = (cols * N) / wide
    const ky = Math.min((rows * N) / high, kx * 1.75)
    ctx.setTransform(kx, 0, 0, ky, 0, (rows * N - high * ky) / 2)
    ctx.fillText(part.text, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent)
    const px = ctx.getImageData(0, 0, c.width, c.height).data
    const list = []
    for (let i = 0; i < cols; i++) {
      const at = []
      for (let j = 0; j < rows; j++) {
        let sum = 0
        for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) sum += px[((j * N + b) * cols * N + i * N + a) * 4 + 3]
        if (sum / N / N > 122) at.push(TOP + (j + 0.5) * cell)
      }
      if (at.length) list.push({ x: (i - cols / 2 + 0.5) * cell, rows: at, end: at.at(-1), i: list.length })
    }
    if (full) {
      const [edge, last] = [W / S / 2 + 0.3, list.length]
      for (const to of [-1, 1]) {
        for (let n = 1; ; n++) {
          const x = to * ((cols / 2 + 1.2) * cell + n * cell * 1.7)
          if (Math.abs(x) > edge) break
          const i = last + n * 2 + (to > 0 ? 1 : 0)
          const at = []
          // short runs of beads with a gap between, like the columns of letters nobody can read
          for (let j = Math.floor(hash(i * 2.3) * 4); j < rows * mix(0.7, 1.25, hash(i * 5.9)); j++) if (hash(i * 9.1 + Math.floor(j / 3)) < 0.72) at.push(TOP + (j + 0.5) * cell)
          if (at.length) list.push({ x, rows: at, end: at.at(-1), i, side: true })
        }
      }
    }
    beads.set(key, list)
    return list
  }
  /** The string nearest to x; low: only of those that reach that far down. */
  const nearest = (list, x, low = 0) => ((list = list.filter((s) => !s.side)), (list = list.some((s) => s.end > low) ? list.filter((s) => s.end > low) : list), list.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)))
  /** Every string by its own clock: its angle in degrees at the film's time T. */
  const adrift = (s, T) => {
    const [a, b, c] = [hash(s.i * 3.1 + 1), hash(s.i * 7.7 + 2), hash(s.i * 1.3 + 5)]
    return (17 + 15 * a) * Math.sin(T * (4.1 + 2.5 * b) + c * 6.28) + 5 * Math.sin(T * 2.3 + a * 6.28)
  }
  /** A place on string s, r below the line, when it hangs at `angle` (a function of the moment). The lower beads come a little later. */
  const on = (s, r, u, angle, hits) => {
    const a = angle(s, u - r * 0.055) * RAD
    return [s.x + r * Math.sin(a), sag(s.x, u, hits) + r * Math.cos(a)]
  }
  /**
   * All strings. angle(s, u): degrees; how(s): { k: 0 grey to 1 in step, o: how much of it is seen, size, glint: 0 to 1, cord }.
   */
  const hang = (g, u, list, angle, how, { hits, color = C.mint } = {}) => {
    const size = (CELL / 2) * 0.84 * S
    const sets = list.map((s) => ({ s, h: { k: 0, o: 1, size: 1, glint: 0, cord: 1, ...how(s) } })).filter((e) => e.h.o > 0.01)
    if (dry) {
      for (const { s } of sets) {
        const [x, y] = on(s, s.end, u, angle, hits)
        mark(g, x * S, y * S)
      }
      return
    }
    const places = sets.map(({ s, h }) => {
      const [now, late] = [angle(s, u) * RAD, angle(s, u - 0.055) * RAD]
      const y0 = sag(s.x, u, hits)
      return { s, h, y0, at: s.rows.map((r) => ((a) => [s.x + r * Math.sin(a), y0 + r * Math.cos(a), a])(mix(now, late, r))) }
    })
    // what they throw on the wall
    for (const { h, at, s, y0 } of places) {
      g.globalAlpha = 0.36 * h.o
      g.fillStyle = '#030a05'
      const e = at.at(-1)
      g.strokeStyle = 'rgba(3,10,5,.6)'
      g.lineWidth = 0.002 * S
      g.beginPath()
      g.moveTo((s.x + 0.02) * S, (y0 + 0.03) * S)
      g.lineTo((e[0] + 0.03) * S, (e[1] + 0.042) * S)
      g.stroke()
      for (const [x, y] of at) g.fillRect((x + 0.03) * S - size / 2, (y + 0.042) * S - size / 2, size, size)
    }
    for (const { h, at, s, y0 } of places) {
      g.globalAlpha = h.o
      const e = at.at(-1)
      g.strokeStyle = blend(blend(C.dull, C.night, 0.25), color, h.k * 0.7)
      g.globalAlpha = h.o * h.cord * 0.75
      g.lineWidth = 0.0024 * S
      g.beginPath()
      g.moveTo(s.x * S, y0 * S)
      g.quadraticCurveTo(mix(s.x, at[0][0], 0.6) * S, mix(y0, at[0][1], 0.55) * S, e[0] * S, e[1] * S)
      g.stroke()
      g.globalAlpha = h.o
      const face = s.side ? blend(C.dull, blend(color, C.wall, 0.72), h.k) : blend(blend(C.dull, color, h.k), C.white, h.glint)
      const edge = clear(C.white, s.side ? 0.3 - 0.2 * h.k : 0.3)
      g.fillStyle = face
      const w = size * h.size
      for (const [x, y, a] of at) {
        g.save()
        g.translate(x * S, y * S)
        g.rotate(-a)
        g.beginPath()
        g.roundRect(-w / 2, -w / 2, w, w, w * 0.22)
        g.fill()
        g.fillStyle = edge
        g.fillRect(-w * 0.34, -w * 0.4, w * 0.68, w * 0.12)
        g.fillStyle = face
        g.restore()
      }
    }
    g.globalAlpha = 1
  }
  // ---- words ----
  const setFont = (g, px, weight = 700, wide = 100) => {
    g.fontStretch = wide < 80 ? 'condensed' : 'normal'
    g.font = `${weight} ${wide < 80 ? 'condensed ' : ''}${px}px 'Step Grotesk'`
  }
  /**
   * What is said, in a white slip that grows with each word. beats: when each word comes, in seconds after `from`. part.mark: the words
   * that get a green field; when none of them is in the text any more, its longest word gets it. how: { r, y } a lean and a push from a hit.
   */
  const slip = (g, u, part, beats, { r = 0, y = 0 } = {}) => {
    if (u < part.from || u >= part.to) return
    const words = part.text.split(/\s+/).filter(Boolean)
    const plain = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
    const marked = new Set((part.mark ?? '').split(/\s+/).map(plain).filter(Boolean))
    if (!words.some((w) => marked.has(plain(w)))) marked.add(plain(words.reduce((a, b) => (plain(b).length > plain(a).length ? b : a), '')))
    const when = words.map((_, i) => part.from + (beats[i] ?? beats.at(-1) + (i + 1 - beats.length) * 0.22))
    const [cx, cy] = [part.x + part.w / 2, part.y + part.h / 2 + y]
    if (dry) return mark(g, cx, cy), mark(g, cx + part.w / 2, cy + (part.w / 2) * r * RAD)
    const px = part.size
    setFont(g, px, 800)
    g.letterSpacing = `${-0.02 * px}px`
    const gap = px * 0.25
    const wide = words.map((w) => g.measureText(w).width)
    const come = (i) => {
      const s = u - when[i]
      return s <= 0 ? 0 : part.ease === undefined || part.ease === 'pop' ? spring(s, 620, 34) : (kcParts.EASES[part.ease] ?? kcParts.EASES.calm)(clamp(s / 0.3))
    }
    let w = 0
    words.forEach((_, i) => (w += come(i) * (wide[i] + (i ? gap : 0))))
    const all = wide.reduce((a, b) => a + b, 0) + gap * (words.length - 1)
    const pad = px * 0.42
    const fit = Math.min(1, part.w / (all + 2 * pad))
    const first = come(0)
    const last = out(1 - clamp((u - part.to + 0.14) / 0.14), 2)
    if (first <= 0) return g.letterSpacing = '0px'
    put(g, cx, cy, r, fit * mix(0.6, 1, Math.min(first, 1.06)) * mix(0.8, 1, last), fit * mix(0.3, 1, first) * last, () => {
      const [bw, bh] = [w + 2 * pad, px * 1.5]
      g.fillStyle = 'rgba(2,8,4,.4)'
      g.beginPath()
      g.roundRect(-bw / 2 + px * 0.1, -bh / 2 + px * 0.16, bw, bh, px * 0.32)
      g.fill()
      const box = new Path2D()
      box.roundRect(-bw / 2, -bh / 2, bw, bh, px * 0.32)
      g.fillStyle = part.color
      g.fill(box)
      g.clip(box)
      let x = -bw / 2 + pad
      words.forEach((word, i) => {
        const k = come(i)
        if (k <= 0) return
        if (marked.has(plain(word))) {
          const m = out((u - when[i] - 0.1) / 0.24, 3)
          g.fillStyle = C.mint
          g.beginPath()
          g.roundRect(x - px * 0.13, -px * 0.52, (wide[i] + px * 0.26) * m, px * 1.04, px * 0.16)
          g.fill()
          if (m > 0.05) (g.strokeStyle = C.ink), (g.lineWidth = px * 0.045), g.stroke()
        }
        g.globalAlpha = clamp((u - when[i]) / 0.08)
        g.fillStyle = C.ink
        g.fillText(word, x, px * 0.34 + (1 - k) * px * 0.7)
        g.globalAlpha = 1
        x += wide[i] + gap
      })
    })
    g.letterSpacing = '0px'
  }
  /** How many are in step: a tag under the slip. n of all; hit: 0 to 1, how much it jumps now. */
  const tally = (g, u, part, n, all, hit = 0) => {
    if (u < part.from || u >= part.to) return
    const y = part.y + part.h / 2
    if (dry) return mark(g, part.x + part.w / 2, y)
    const px = part.size
    setFont(g, px, 700)
    const w = g.measureText(part.text).width
    put(g, part.x + part.w / 2 - (w + px * 2.6) / 2, y, 0, 1, 1, () => {
      g.fillStyle = part.color
      g.fillText(part.text, 0, px * 0.34)
      put(g, w + px * 0.5, 0, 0, 1 + 0.12 * hit, 1 + 0.12 * hit, () => {
        setFont(g, px * 1.15, 800)
        const text = `${n}`
        const bw = g.measureText('00').width + px * 0.8
        const k = n / all
        g.fillStyle = blend(C.dull, C.mint, n ? 0.35 + 0.65 * k : 0)
        g.beginPath()
        g.roundRect(0, -px * 0.85, bw, px * 1.7, px * 0.36)
        g.fill()
        g.fillStyle = C.ink
        g.textAlign = 'center'
        g.fillText(text, bw / 2, px * 0.4)
        g.textAlign = 'left'
      })
    })
  }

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
   */
  const yours = (all) => Object.assign(mine, all)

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
    ready: face.load(), page, film, C, RAD, CELL, FLOOR, TOP, clamp, mix, smooth, out, into, hash, spring, ring, keys, blend, clear, put, soft, view, wall, shade, sag, line, strings, nearest, adrift, on, hang, setFont, slip, tally, hops, dragged, ghost, yours, still, mark,
    get dry() { return dry },
  }
})()
