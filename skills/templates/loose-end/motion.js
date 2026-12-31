// The motion helper of this Style: the page, the camera, the chalk line and the words. rig.js (how a figure moves), people.js (how it
// is drawn) and places.js (places, the thought) build on it. A Scene loads kc-parts.js, motion.js, rig.js, people.js, places.js.
//
// All drawing is in U, one grown figure's height: x from the middle of the stage, y UP from the ground. Everything comes from t alone.
//
//   const { at, line } = motion.page()
//   window.renderAt = kcParts(parts, motion.film((g, t, p, cam) => { ...cam.layer(g, 0.35, () => SET.town(g, t)) ... }))
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Loose Hand', `url("${new URL('fonts/shantell-sans.woff2', here).href}")`, { weight: '800' })
  document.fonts.add(face)
  const FONT = "'Loose Hand'"
  const BLACK = '#0b0b0f'
  const WHITE = '#f6f4ee'
  const YELLOW = '#ffe03d'
  const GREY = '#8d8d99'

  // ---- numbers ----
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k))
  const out = (k, n = 3) => 1 - (1 - clamp(k)) ** n
  const into = (k, n = 2) => clamp(k) ** n
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))
  /** A line of soft random hills, -1 to 1. */
  const noise = (x, seed = 0) => {
    const i = Math.floor(x)
    return mix(hash(i + seed * 17.3), hash(i + 1 + seed * 17.3), smooth(x - i)) * 2 - 1
  }
  /** A spring s seconds after it was let go: 0 to 1, past it and back. k: how stiff, d: how soon it is still. */
  const spring = (s, k = 260, d = 18) => {
    if (s <= 0) return 0
    const w = Math.sqrt(k)
    const z = Math.min(0.999, d / (2 * w))
    const wd = w * Math.sqrt(1 - z * z)
    return 1 - Math.exp(-z * w * s) * (Math.cos(wd * s) + ((z * w) / wd) * Math.sin(wd * s))
  }
  /** A knock s seconds ago: up at once, then swinging out. */
  const ring = (s, speed = 16, dies = 6) => (s <= 0 ? 0 : Math.exp(-dies * s) * Math.sin(speed * s))
  const rgb = (c) => (c[0] === '#' ? (c.length === 4 ? [...c.slice(1)].map((v) => parseInt(v + v, 16)) : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))) : c.match(/[\d.]+/g).slice(0, 3).map(Number))
  const blend = (a, b, k) => {
    const [p, q] = [rgb(a), rgb(b)]
    return `rgb(${p.map((v, i) => Math.round(mix(v, q[i], clamp(k)))).join(',')})`
  }

  // ---- the page ----
  let main, W, H, S, U, GROUND, EYE, scale, tall, narrow
  let boil = 0 // the moment of the drawing, the same for all samples of one Frame
  let at
  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    S = Math.min(W, H)
    tall = H > W * 1.2 // 9:16
    narrow = W < H * 1.2 // 9:16 and 1:1
    U = S * (tall ? 0.6 : 0.47)
    GROUND = H * (tall ? 0.72 : 0.74)
    EYE = H * (tall ? 0.45 : 0.42) // where the camera puts what it looks at
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    main = c.getContext('2d')
    /** The box of a Part, in pixels, from the stage: its foot stands on x, y. */
    at = (x, y = 0, w = 0.46, h = 1) => ({ x: W / 2 + (x - w / 2) * U, y: GROUND - (y + h) * U, w: w * U, h: h * U })
    /** The place of the told line, where it never covers the act. 9:16: above the heads, in the free area of every app. Else: low, under the feet. */
    const line = () => (tall ? { x: W * 0.112, y: H * 0.15, w: W * 0.776, h: S * 0.22, size: S * 0.086 } : { x: W * 0.07, y: H * (W > H ? 0.84 : 0.825), w: W * (W > H ? 0.7 : 0.86), h: S * 0.15, size: S * (W > H ? 0.084 : 0.078) })
    return { g: main, W, H, S, U, at, line, half: W / 2 / U, up: GROUND / U, tall, narrow, high: tall ? 1.04 : GROUND / U - 0.44 }
  }
  /** Where a Part stands on the stage, in U: the middle of its foot, its width and height. */
  const spot = (part) => ({ x: (part.x + part.w / 2 - W / 2) / U, y: (GROUND - part.y - part.h) / U, w: part.w / U, h: part.h / U })

  // ---- the camera ----
  /**
   * The shot that plays at t: the last camera Part that is on. see: [x, y] it looks at; who: a person or thing it follows, `see` is then
   * how far beside it. zoom: 1 shows the stage. push: how much nearer it comes over the shot. Without any: the stage as it is.
   *
   * 9:16 and 1:1 are laid out for themselves. A shot with `see` keeps the ground low (9:16: 0.72 to 0.75 of the height) and comes as
   * near as the people in it allow; fit: [x0, x1] says which stretch of the stage must be in it instead. A shot with `who` has that
   * one near the middle; stand: true keeps the ground in it. narrow: {} changes any of it for both, tall: {} for 9:16 alone.
   */
  const shot = (t, shots, parts) => {
    const base = (GROUND - EYE) / U
    const on = shots.filter((p) => p.on).at(-1)
    const own = on && narrow ? { ...on.narrow, ...(tall ? on.tall : null) } : {}
    const s = on ? { ...on, ...own } : on
    let [px, py] = s?.see ?? (s?.who ? [0, 0] : [0, base])
    let near = s?.zoom ?? 1
    const low = narrow && (s?.who ? s.stand : py <= 1)
    if (narrow && s?.who && !own.see) px *= 0.3
    if (narrow && s && !s.who && py <= 1 && (s.fit || !own.zoom)) {
      const [a, b] = s.fit ?? motion.span(s, parts) ?? [px - 0.8, px + 0.8]
      px = (a + b) / 2
      near = clamp(W / U / (b - a), 0.8, tall ? 1.42 : 1.35) // the heads stay under the line
    }
    const [fx, fy] = s?.who ? motion.follow(t, parts, s.who) : [0, 0]
    const age = s ? (t - s.from) / Math.max(0.01, s.to - s.from) : 0
    const zoom = near * (1 + (s?.push ?? 0) * clamp(age))
    const x = px + fx
    // the ground: a little lower when it is near, always at one height of the picture
    const y = low ? (H * mix(GROUND / H, tall ? 0.75 : 0.8, clamp((zoom - 1) / 0.4)) - EYE) / (U * zoom) : py + fy
    const shake = (s?.hits ?? []).reduce((sum, [when, hard]) => sum + ring(t - s.from - when, 44, 9) * hard, 0)
    return {
      x, y, zoom,
      /** Draws at a depth: 0 the sky, 0.3 far, 0.6 middle, 1 where the cast stands, 1.4 in front of the lens. */
      layer(g, depth, draw) {
        const z = 1 + (zoom - 1) * Math.min(1.3, depth)
        g.save()
        g.setTransform(scale, 0, 0, scale, 0, 0)
        g.translate(W / 2, EYE + shake * U)
        g.scale(U * z, -U * z)
        g.translate(-x * depth, -mix(base, y, depth))
        TONE = TONES.find(([d]) => depth < d)[1]
        draw()
        TONE = WHITE
        g.restore()
      },
    }
  }
  /**
   * Wraps the drawing of a Scene: draw(g, t, parts, cam). Camera Parts are found by their lane.
   * fast: [[from, to, n]] stretches with fast moves: there a Frame is n drawings over the time a shutter is open, laid together.
   */
  let sheet
  const film = (draw, fast = []) => (t, parts) => {
    boil = t
    const cams = Object.values(parts).filter((p) => p.lane === 'camera')
    const paint = (g, s) => {
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.globalAlpha = 1
      g.fillStyle = BLACK
      g.fillRect(0, 0, g.canvas.width, g.canvas.height)
      draw(g, s, parts, shot(s, cams, parts))
    }
    const n = fast.find(([a, b]) => t >= a && t <= b)?.[2] ?? 1
    if (n < 2) return paint(main, t)
    sheet ??= Object.assign(document.createElement('canvas'), { width: main.canvas.width, height: main.canvas.height }).getContext('2d')
    main.setTransform(1, 0, 0, 1, 0, 0)
    for (let i = 0; i < n; i++) {
      paint(sheet, t + ((i + 0.5) / n - 0.5) * 0.022)
      main.globalAlpha = 1 / (i + 1)
      main.drawImage(sheet.canvas, 0, 0)
    }
    main.globalAlpha = 1
  }

  // ---- the line: one loose white line, drawn anew twelve times a second ----
  const LINE = 0.021 // U, the outline of everything
  const BOIL = 12 // new drawings a second, five that go round
  // How far away: the line gets darker, nothing else does. The layer sets it.
  const TONES = [[0.1, '#3c3c47'], [0.4, '#55555f'], [0.8, '#868692'], [1.2, WHITE], [9, '#6a6a76']]
  let TONE = WHITE
  let pen = null
  /**
   * Things that draw themselves: k 0 to 1 is how much of all that `draw` draws is on the paper, one line after the other, about n
   * lines. Colour comes with its line.
   */
  const sketch = (k, n, draw) => {
    if (k >= 1) return draw()
    const was = pen
    pen = { k: clamp(k), n, i: 0 }
    draw()
    pen = was
  }
  /** How much of the next line is there. */
  const share = () => (pen ? clamp(pen.k * (pen.n + 5) - pen.i++, 0, 5) / 5 : 1)
  const cut = (pts, closed, step) => {
    const res = []
    const n = pts.length
    let s = 0
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b] = [pts[i], pts[(i + 1) % n]]
      const d = Math.hypot(b[0] - a[0], b[1] - a[1])
      const m = Math.max(1, Math.round(d / step))
      for (let j = 0; j < m; j++) res.push([mix(a[0], b[0], j / m), mix(a[1], b[1], j / m), s + (d * j) / m, (b[1] - a[1]) / (d || 1), -(b[0] - a[0]) / (d || 1)])
      s += d
    }
    if (!closed) res.push([...pts[n - 1], s, ...(res.at(-1)?.slice(3) ?? [0, 0])])
    return res
  }
  /** Points on a soft curve through the given ones. */
  const curve = (pts, closed = false, m = 6) => {
    const n = pts.length
    const p = (i) => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)])
    const res = []
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)]
      for (let j = 0; j < m; j++) {
        const k = j / m
        res.push([0, 1].map((v) => 0.5 * (2 * b[v] + (c[v] - a[v]) * k + (2 * a[v] - 5 * b[v] + 4 * c[v] - d[v]) * k * k + (3 * b[v] - a[v] - 3 * c[v] + d[v]) * k ** 3)))
      }
    }
    if (!closed) res.push(pts[n - 1])
    return res
  }
  const trace = (g, all, closed, seed, amp, k = 1) => {
    const drawing = Math.floor(boil * BOIL + 1e-6) % 5
    const n = k >= 1 ? all.length : Math.max(2, Math.ceil(all.length * k))
    g.beginPath()
    for (let i = 0; i < n; i++) {
      const [x, y, s, nx, ny] = all[i]
      const d = (noise(s * 5, seed) * 0.6 + noise(s * 9, seed + 3 + drawing * 7) * 0.75) * amp
      if (i) g.lineTo(x + nx * d, y + ny * d)
      else g.moveTo(x + nx * d, y + ny * d)
    }
    if (closed && k >= 1) g.closePath()
  }
  const seedOf = (pts) => Math.round((pts[0][0] * 31.7 + pts[0][1] * 57.3 + pts.length * 3.1) * 40) % 997
  /** A line through pts. w: its width in U. curved: soft through the points. loose: 0 one line, 1 a second one that misses the first. */
  const stroke = (g, pts, { w = LINE, color = TONE, curved = false, closed = false, seed = seedOf(pts), rough = 1, loose = 0.6, k = share() } = {}) => {
    if (k <= 0) return
    const all = cut(curved ? curve(pts, closed) : pts, closed, 0.045)
    Object.assign(g, { strokeStyle: color, lineCap: 'round', lineJoin: 'round', lineWidth: w })
    trace(g, all, closed, seed, 0.0075 * rough, k)
    g.stroke()
    if (!loose) return
    g.lineWidth = w * 0.5
    trace(g, all, closed, seed + 40, 0.021 * rough * loose, k)
    g.stroke()
  }
  /** A thing: black inside, so that it covers what is behind it, then its line. fill: null leaves it open. */
  const shape = (g, pts, { fill = BLACK, line = TONE, w = LINE, curved = false, seed = seedOf(pts), rough = 1, loose = 0.6 } = {}) => {
    const k = share()
    if (k <= 0) return
    if (fill) {
      const all = cut(curved ? curve(pts, true) : pts, true, 0.08)
      g.fillStyle = fill
      if (fill !== BLACK) g.globalAlpha *= smooth(k * 2 - 1)
      trace(g, all, true, seed + 9, 0.004)
      g.fill()
      if (fill !== BLACK) g.globalAlpha = 1
    }
    if (line) stroke(g, pts, { w, color: line, curved, closed: true, seed, rough, loose, k })
  }
  const round = (x, y, rx, ry = rx, n = 10, turn = 0) => Array.from({ length: n }, (_, i) => [x + rx * Math.cos((i / n) * 2 * Math.PI + turn), y + ry * Math.sin((i / n) * 2 * Math.PI + turn)])
  const oval = (g, x, y, rx, ry, how = {}) => shape(g, round(x, y, rx, ry), { curved: true, ...how })
  /** A box that stands on y, its middle at x. */
  const box = (g, x, y, w, h, how = {}) => shape(g, [[x - w / 2, y], [x + w / 2, y], [x + w / 2, y + h], [x - w / 2, y + h]], how)
  /** Shade: quick slanting lines inside an outline. gap: between them. */
  const hatch = (g, pts, { gap = 0.045, slant = 0.9, w = 0.01, color = TONE, seed = 5 } = {}) => {
    const k = share()
    if (k <= 0) return
    const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])]
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    g.save()
    g.beginPath()
    pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)))
    g.closePath()
    g.clip()
    const lean = (y1 - y0) * slant
    const n = Math.ceil((x1 - x0 + lean) / gap)
    for (let i = 0; i < n * k; i++) {
      const x = x0 - lean + (i + hash(i + seed) * 0.5) * gap
      stroke(g, [[x, y0], [x + lean, y1]], { w, color, seed: seed + i, loose: 0, k: 1 })
    }
    g.restore()
  }
  /** Draws with its own middle, turn (counter-clockwise, in radians) and size. */
  const put = (g, x, y, r, k, draw) => {
    g.save()
    g.translate(x, y)
    if (r) g.rotate(r)
    if (Array.isArray(k)) g.scale(...k)
    else if (k !== 1) g.scale(k, k)
    draw()
    g.restore()
  }
  /** Letters that belong to the place (a sign, a clock): their middle at x, y, `size` high. */
  const letters = (g, text, x, y, size, color = TONE, wide = 99) => {
    if (share() < 0.5) return
    const drawing = Math.floor(boil * BOIL * 0.7) % 4
    g.save()
    g.translate(x, y)
    g.rotate((hash(drawing + 0.3) - 0.5) * 0.02)
    g.scale(size / 100, -size / 100)
    g.font = `800 100px ${FONT}`
    Object.assign(g, { textAlign: 'center', textBaseline: 'middle', fillStyle: color })
    const w = g.measureText(text).width
    const k = Math.min(1, ((wide / size) * 100) / w)
    g.scale(k, k)
    g.fillText(text, 0, 6)
    g.restore()
  }

  // ---- the told line ----
  const rowsOf = (g, part) => {
    g.font = `800 ${part.size}px ${FONT}`
    const wide = (s) => g.measureText(s).width
    const room = part.w - part.size * 0.5
    const rows = []
    for (const given of part.text.split('\n')) {
      let row = ''
      for (const word of given.split(/\s+/).filter(Boolean)) {
        if (row && wide(`${row} ${word}`) > room) {
          rows.push(row)
          row = word
        } else row = row ? `${row} ${word}` : word
      }
      rows.push(row)
    }
    if (rows.length === 2 && !part.text.includes('\n')) {
      // two rows of about one length, not a full one and a last word
      const words = rows.join(' ').split(' ')
      const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
      rows.splice(0, 2, ...cuts.reduce((a, b) => (Math.max(...b.map(wide)) < Math.max(...a.map(wide)) ? b : a)))
    }
    const k = Math.min(1, ...rows.map((r) => room / Math.max(1, wide(r))), part.h / (rows.length * part.size * 1.2))
    return { rows, size: part.size * k }
  }
  /**
   * The line that tells the story. Each letter falls into its place, 0.02 s after the one before, and swings to rest. Words between
   * stars, *don't*, are in the Part's second colour `loud` and larger. hits: [[t, hard]] times of the Scene that shake it, first the
   * letters at the left (`way: -1`: at the right). It leaves by falling, in the last 0.25 s before `to`.
   */
  const say = (g, t, part) => {
    if (!part.on) return
    g.save()
    g.setTransform(scale, 0, 0, scale, 0, 0)
    const loudOf = part.text.split('*').flatMap((bit, i) => bit.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).map(() => i % 2 === 1))
    const { rows, size } = rowsOf(g, { ...part, text: part.text.replaceAll('*', '') })
    Object.assign(g, { textAlign: 'center', textBaseline: 'alphabetic' })
    const s = t - part.from
    const left = part.to - t
    const drawing = Math.floor(boil * BOIL * 0.7 + 1e-6) % 4
    const step = size * 1.2
    const total = part.text.length
    for (const pass of [0, 1]) {
      let [n, w] = [0, 0]
      rows.forEach((row, i) => {
        let x = part.x
        for (const word of row.split(' ')) {
          const loud = loudOf[w++]
          const big = size * (loud ? 1.18 : 1)
          g.font = `800 ${big}px ${FONT}`
          const chars = [...word]
          chars.forEach((c, j) => {
            const wide = g.measureText(chars.slice(0, j + 1).join('')).width
            const own = g.measureText(c).width
            const late = s - n * 0.02
            const e = part.ease === undefined || part.ease === 'pop' ? spring(late, 330, 17) : late <= 0 ? 0 : kcParts.EASES[part.ease](clamp(late / 0.5))
            let [dy, turn] = [-(1 - e) * size * 1.5, (1 - e) * (hash(n + 3) - 0.5) * 1.6]
            for (const [when, hard] of part.hits ?? []) {
              const h = t - when - (part.way === -1 ? total - n : n) * 0.014
              dy -= Math.abs(ring(h, 13, 5)) * hard * size
              turn += ring(h, 15, 5) * hard * (hash(n) - 0.5) * 1.4
            }
            const fall = part.to < 100 ? Math.max(0, 0.25 - left - hash(n + 9) * 0.06) : 0
            dy += 26 * fall * fall * size
            turn += fall * (hash(n + 1) - 0.5) * 7
            g.save()
            g.globalAlpha = clamp(late / 0.05)
            g.translate(x + wide - own / 2, part.y + step * (i + 0.8) + dy)
            g.rotate(turn + (hash(n * 3 + drawing) - 0.5) * 0.05)
            const y = (hash(n * 5 + drawing) - 0.5) * size * 0.025
            // black round each letter: lines of the place end before the words
            Object.assign(g, { strokeStyle: BLACK, lineJoin: 'round', lineWidth: size * 0.34 })
            if (pass) g.fillStyle = loud ? part.loud ?? YELLOW : part.color
            pass ? g.fillText(c, 0, y) : g.strokeText(c, 0, y)
            g.restore()
            n++
          })
          x += g.measureText(word).width + size * 0.3
        }
      })
    }
    g.restore()
  }
  /**
   * Huge letters that stand in the place like things, and can be knocked over: { text, x, y, size, color }, y the ground they stand on.
   * knock(i, x): the second at which something hits letter i, or null. from: when they come up, one after the other.
   */
  const stand = (g, t, { text, x, y = 0, size = 0.7, color = WHITE, from = -9, knock }) => {
    g.save()
    g.font = `800 100px ${FONT}`
    const k = size / 74 // 74: how high a capital is
    const all = [...text]
    const wide = g.measureText(text).width * k
    const drawing = Math.floor(boil * BOIL * 0.7 + 1e-6) % 4
    all.forEach((c, i) => {
      const own = g.measureText(c).width * k
      const mid = x - wide / 2 + g.measureText(all.slice(0, i + 1).join('')).width * k - own / 2
      const up = spring(t - from - i * 0.07, 240, 15)
      if (up <= 0) return
      const hit = knock?.(i, mid)
      const s = hit === null || hit === undefined ? 0 : Math.max(0, t - hit)
      const v = 1.5 + hash(i + 2) * 0.9
      g.save()
      g.translate(mid + s * v * 1.1, y + size / 2 + s * (2.4 + hash(i) * 1.2) - 4.2 * s * s)
      g.rotate(-s * (4 + 4 * hash(i + 5)) + (hash(i * 3 + drawing) - 0.5) * 0.04)
      g.scale(k * (2 - up), -k * up)
      Object.assign(g, { textAlign: 'center', textBaseline: 'alphabetic', fillStyle: color })
      g.fillText(c, 0, 37)
      g.restore()
    })
    g.restore()
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)))
  }
  return {
    page, at: (...a) => at(...a), top: () => GROUND / U, isTall: () => tall, isNarrow: () => narrow, spot, film, sketch, stroke, shape, oval, box, hatch, round, curve, put, letters, say, stand, still,
    BLACK, WHITE, YELLOW, GREY, LINE, tone: (c) => (c ? (TONE = c) : TONE), boil: () => boil,
    clamp, mix, smooth, out, into, hash, noise, spring, ring, blend, ready: Promise.all([face.load(), document.fonts.ready]),
  }
})()
