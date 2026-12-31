// The motion helper of this Style: the page, the light, the brush line, the camera and the words. people.js (the cast and its moves) and
// places.js (settings and props) build on it. A Scene loads kc-parts.js, motion.js, people.js, places.js, then its own script.
//
// All drawing is in U, one grown figure's height: x from the middle of the stage, y UP from the ground. Everything comes from t alone.
//
//   const { at, line } = motion.page()
//   window.renderAt = kcParts(parts, motion.film((g, t, p, cam) => { ...cam.layer(g, 0.3, () => motion.hills(g)) ... }))
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Stick Hand', `url("${new URL('fonts/grandstander.woff2', here).href}")`, { weight: '800' })
  document.fonts.add(face)
  const INK = '#17142e'
  const PAPER = '#fff3d6'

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

  // ---- light: one name sets the whole place ----
  // sky, far, mid, ground, front: the flat colours of the layers. over, k: what lies over every other colour, and how much of it.
  const LIGHTS = {
    day: { sky: '#ffd04a', low: '#ffe6a0', far: '#f6a94c', mid: '#ee7f4b', ground: '#2f8f86', front: '#1f5f63', over: '#ffd04a', k: 0.04 },
    evening: { sky: '#ff8f6b', low: '#ffc27a', far: '#d9607a', mid: '#a8467f', ground: '#5b3277', front: '#38215a', over: '#a8467f', k: 0.24 },
    night: { sky: '#4a78e6', low: '#86aefa', far: '#3d5fc6', mid: '#324aa6', ground: '#27307c', front: '#1b2058', over: '#2c3f9e', k: 0.34 },
    dark: { sky: '#6a6c94', low: '#7f80a3', far: '#5b5c84', mid: '#4c4d74', ground: '#363657', front: '#26263f', over: '#4a4b72', k: 0.62 },
  }
  let L = LIGHTS.day
  /** The light of the place: a name, or two names and how far it is from the first to the second. */
  const light = (a, b = a, k = 0) => {
    const [p, q] = [LIGHTS[a], LIGHTS[b]]
    L = k <= 0 ? p : Object.fromEntries(Object.keys(p).map((n) => [n, n === 'k' ? mix(p.k, q.k, clamp(k)) : blend(p[n], q[n], k)]))
    return L
  }
  /** A colour as this light shows it. own: how much of its own it keeps, 0 to 1 (people keep 0.65, a lamp 1). */
  const lit = (color, own = 0) => blend(color, L.over, L.k * (1 - own))

  // ---- the page ----
  let main, W, H, S, U, GROUND, EYE, scale, tall, narrow
  let now = 0
  let at, day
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
    /**
     * The place of the told line, where it never covers the act. 9:16: above the heads, in the free area of every app; leaf: true
     * when the day leaf is there too, the line then stands beside it. Else: low, on the ground under the feet.
     */
    const line = ({ leaf = false } = {}) => (tall ? { x: W * (leaf ? 0.345 : 0.112), y: H * 0.158, w: W * (leaf ? 0.543 : 0.776), h: S * 0.186, size: S * 0.07 } : { x: W * (W > H ? 0.06 : 0.07), y: H * 0.835, w: W * (W > H ? 0.62 : 0.86), h: S * 0.15, size: S * 0.064 })
    /** The place of the day leaf: top left, inside the free area of every app. */
    day = () => ({ x: W * (tall ? 0.112 : W > H ? 0.05 : 0.07), y: H * (tall ? 0.158 : 0.075), w: S * 0.21, h: S * 0.17, size: S * 0.1 })
    return { g: main, W, H, S, U, at, line, day, half: W / 2 / U, up: GROUND / U, tall, narrow, high: tall ? 1.04 : GROUND / U - 0.44 }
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
      near = clamp(W / U / (b - a), 0.8, tall ? 1.42 : Object.values(parts).some((p) => p.lane === 'type' && p.on && p.y === day().y) ? 1 : 1.45) // the heads stay under the line, in 1:1 under the day leaf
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
        draw()
        g.restore()
      },
    }
  }
  /** Wraps the drawing of a Scene: draw(g, t, parts, cam). Camera Parts are found by their lane. */
  const film = (draw) => (t, parts) => {
    now = t
    const g = main
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.globalAlpha = 1
    g.clearRect(0, 0, W, H)
    draw(g, t, parts, shot(t, Object.values(parts).filter((p) => p.lane === 'camera'), parts))
    g.setTransform(scale, 0, 0, scale, 0, 0)
    tooth(g)
  }
  /** The tooth of the paper, over all of it: made once. */
  let grain
  const tooth = (g) => {
    if (!grain) {
      grain = Object.assign(document.createElement('canvas'), { width: 256, height: 256 })
      const ctx = grain.getContext('2d')
      const px = ctx.createImageData(256, 256)
      for (let i = 0; i < 65536; i++) {
        const v = hash(i * 0.731) < 0.5 ? 0 : 255
        px.data.set([v, v, v, hash(i * 1.37) ** 3 * 26], i * 4)
      }
      ctx.putImageData(px, 0, 0)
    }
    g.fillStyle = g.createPattern(grain, 'repeat')
    g.fillRect(0, 0, W, H)
  }

  // ---- the line: a brush that is never quite still ----
  const LINE = 0.026 // U, the outline of everything
  const OFF = [0.013, -0.011] // the colour is printed a little beside its line, always to the same side
  const BOIL = 7 // new drawings a second, four that go round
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
  const trace = (g, all, closed, seed, amp) => {
    const drawing = Math.floor(now * BOIL + 1e-6) % 4
    g.beginPath()
    all.forEach(([x, y, s, nx, ny], i) => {
      const k = (noise(s * 7, seed) * 0.7 + noise(s * 11, seed + 3 + drawing) * 0.45) * amp
      if (i) g.lineTo(x + nx * k, y + ny * k)
      else g.moveTo(x + nx * k, y + ny * k)
    })
    if (closed) g.closePath()
  }
  const seedOf = (pts) => Math.round((pts[0][0] * 31.7 + pts[0][1] * 57.3 + pts.length * 3.1) * 40) % 997
  /** A brush line through pts. w: its width in U. curved: soft through the points. seed: give one when the points move, or the line flickers. */
  const stroke = (g, pts, { w = LINE, color = INK, curved = false, closed = false, seed = seedOf(pts), rough = 1 } = {}) => {
    const all = cut(curved ? curve(pts, closed) : pts, closed, 0.05)
    Object.assign(g, { strokeStyle: color, lineCap: 'round', lineJoin: 'round' })
    // two passes that do not quite meet: the line is thick and thin like a brush
    g.lineWidth = w * 0.86
    trace(g, all, closed, seed, 0.0055 * rough)
    g.stroke()
    g.lineWidth = w * 0.7
    trace(g, all, closed, seed + 40, 0.0065 * rough)
    g.stroke()
  }
  /** A thing: its colour, a little beside its line, then the line. fill or line false leaves one out. off: 0 prints the colour in place. */
  const shape = (g, pts, { fill = PAPER, line = INK, w = LINE, curved = false, seed = seedOf(pts), off = 1, own = 0 } = {}) => {
    if (fill) {
      const all = cut(curved ? curve(pts, true) : pts, true, 0.08)
      g.save()
      g.translate(OFF[0] * off, OFF[1] * off)
      g.fillStyle = lit(fill, own)
      trace(g, all, true, seed + 9, 0.004)
      g.fill()
      g.restore()
    }
    if (line) stroke(g, pts, { w, color: line === true ? INK : line, curved, closed: true, seed })
  }
  const round = (x, y, rx, ry = rx, n = 10, turn = 0) => Array.from({ length: n }, (_, i) => [x + rx * Math.cos((i / n) * 2 * Math.PI + turn), y + ry * Math.sin((i / n) * 2 * Math.PI + turn)])
  const oval = (g, x, y, rx, ry, how = {}) => shape(g, round(x, y, rx, ry), { curved: true, ...how })
  /** A box that stands on y, its middle at x. */
  const box = (g, x, y, w, h, how = {}) => shape(g, [[x - w / 2, y], [x + w / 2, y], [x + w / 2, y + h], [x - w / 2, y + h]], how)
  /** Printed dots inside the outline: the only way anything is shaded. from, to: [x, y] where the dots are largest and where they are gone. */
  const dots = (g, pts, { color = INK, from, to, size = 0.034, most = 0.62, curved = false, alpha = 0.55 } = {}) => {
    const all = curved ? curve(pts, true) : pts
    const [xs, ys] = [all.map((p) => p[0]), all.map((p) => p[1])]
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const [a, b] = [from ?? [0, y0], to ?? [0, y1]]
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    const far = dx * dx + dy * dy || 1
    g.save()
    g.beginPath()
    all.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)))
    g.closePath()
    g.clip()
    g.beginPath()
    for (let j = Math.floor(y0 / size); j * size <= y1; j++) {
      for (let i = Math.floor(x0 / size) - 1; i * size <= x1; i++) {
        const [x, y] = [(i + (j & 1) / 2) * size, j * size]
        const r = most * size * (1 - clamp(((x - a[0]) * dx + (y - a[1]) * dy) / far))
        if (r < size * 0.09) continue
        g.moveTo(x + r, y)
        g.arc(x, y, r, 0, 7)
      }
    }
    g.globalAlpha *= alpha
    g.fillStyle = color
    g.fill()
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
  /** Letters that belong to the place (a shop sign, a note): their middle at x, y, `size` high. */
  const letters = (g, text, x, y, size, color = INK, wide = 99) => {
    g.save()
    g.translate(x, y)
    g.scale(size / 100, -size / 100)
    g.font = "800 100px 'Stick Hand'"
    Object.assign(g, { textAlign: 'center', textBaseline: 'middle', fillStyle: color })
    const w = g.measureText(text).width
    const k = Math.min(1, (wide / size) * 100 / w)
    g.scale(k, k)
    g.fillText(text, 0, 6)
    g.restore()
  }

  // ---- the told line ----
  const rowsOf = (g, part) => {
    g.font = `800 ${part.size}px 'Stick Hand'`
    const wide = (s) => g.measureText(s).width
    const room = part.w - part.size * 0.7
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
    const k = Math.min(1, ...rows.map((r) => room / Math.max(1, wide(r))), part.h / (rows.length * part.size * 1.28))
    return { rows, size: part.size * k }
  }
  /**
   * The line that tells the story: an ink stroke is laid down per row, the words come word by word, 0.07 s apart, each up from
   * 0.35 of its size. It leaves in 0.18 s. Words between stars, *the moon*, are in the Part's second colour `loud`.
   */
  const say = (g, t, part) => {
    if (!part.on) return
    g.save()
    g.setTransform(scale, 0, 0, scale, 0, 0)
    const plain = { ...part, text: part.text.replaceAll('*', '') }
    const { rows, size } = rowsOf(g, plain)
    g.font = `800 ${size}px 'Stick Hand'`
    Object.assign(g, { textAlign: 'left', textBaseline: 'alphabetic' })
    // which words, by their number, stand between stars
    const loud = part.text.split('*').flatMap((bit, i) => bit.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).map(() => i % 2 === 1))
    const s = t - part.from
    const gone = part.leave(0.18)
    const own = part.ease === undefined || part.ease === 'pop'
    const step = size * 1.28
    let n = 0
    rows.forEach((row, i) => {
      const w = g.measureText(row).width + size * 0.7
      const k = out((s - i * 0.09) / 0.22, 3) * gone
      if (k <= 0) return
      const y = part.y + i * step
      // the stroke: rough at its right end, straight where the brush came down
      const edge = Array.from({ length: 9 }, (_, j) => [part.x + w * k + (noise(j * 1.7, i + 5) - 0.6) * size * 0.16, y + (j / 8) * step * 1.02])
      const body = [[part.x - size * 0.06, y + size * 0.03], [part.x + w * 0.5 * k, y - size * 0.03], ...edge, [part.x + w * 0.4 * k, y + step * 1.05], [part.x + size * 0.03, y + step]]
      for (const [dx, dy, color] of [[size * 0.09, size * 0.09, part.loud ?? '#ff5436'], [0, 0, part.ground ?? INK]]) {
        g.fillStyle = color
        g.beginPath()
        body.forEach(([x, yy], j) => (j ? g.lineTo(x + dx, yy + dy) : g.moveTo(x + dx, yy + dy)))
        g.fill()
      }
      let x = part.x + size * 0.35
      for (const word of row.split(' ')) {
        const late = s - 0.08 - n * 0.07
        const e = own ? spring(late, 420, 26) : late <= 0 ? 0 : late >= 0.4 ? 1 : kcParts.EASES[part.ease](late / 0.4)
        g.globalAlpha = clamp(late / 0.08) * gone
        g.fillStyle = loud[n++] ? part.loud ?? '#ff5436' : part.color
        g.fillText(word, x, y + step * 0.74 + (1 - e) * size * 0.35)
        x += g.measureText(`${word} `).width
      }
      g.globalAlpha = 1
    })
    g.restore()
  }

  /**
   * The leaf of a tear-off calendar: a small word over a large number, 'DAY\n5'. At the Part's start the leaf before (`was`) is torn off:
   * it swings on its left corner, then falls. Without `was` the block drops in on its nail.
   */
  const leaf = (g, t, part) => {
    if (!part.on) return
    const { x, y, w, h } = part
    const s = t - part.from
    const card = (text) => {
      const [small, large = ''] = text.split('\n')
      g.fillStyle = INK
      g.fillRect(-w / 2 - w * 0.028, -h * 0.03, w * 1.056, h * 1.06)
      g.fillStyle = PAPER
      g.fillRect(-w / 2, 0, w, h)
      g.fillStyle = part.color
      g.fillRect(-w / 2, 0, w, h * 0.33)
      Object.assign(g, { textAlign: 'center', textBaseline: 'alphabetic', fillStyle: PAPER, font: `800 ${part.size * 0.44}px 'Stick Hand'` })
      g.fillText(small, 0, h * 0.27, w * 0.9)
      g.fillStyle = INK
      g.font = `800 ${part.size}px 'Stick Hand'`
      g.fillText(large, 0, h * 0.9, w * 0.9)
    }
    g.save()
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.translate(x + w / 2, y)
    g.rotate((part.was ? 0.05 * ring(s, 15, 4) : (1 - spring(s, 190, 11)) * -0.3) - 0.02)
    g.fillStyle = '#00000038'
    g.fillRect(-w / 2 + w * 0.05, h * 0.07, w, h)
    card(part.text)
    if (part.was && s < 1) {
      const off = clamp((s - 0.1) / 0.16)
      const fall = Math.max(0, s - 0.24)
      g.save()
      g.translate(-w / 2 - fall * w * 0.9, 2.6 * H * fall * fall - 0.35 * H * fall * (fall < 0.07 ? 1 : 0.07 / fall))
      g.rotate(into(off) * 0.34 + fall * 1.9)
      g.translate(w / 2, 0)
      card(part.was)
      g.restore()
    }
    for (const n of [-0.24, 0.24]) {
      g.strokeStyle = INK
      g.lineWidth = w * 0.045
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(n * w, -h * 0.1)
      g.lineTo(n * w, h * 0.09)
      g.stroke()
    }
    g.restore()
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)))
  }
  return {
    page, at: (...a) => at(...a), top: () => GROUND / U, isTall: () => tall, isNarrow: () => narrow, spot, film, light, lit, LIGHTS, stroke, shape, oval, box, dots, round, curve, put, letters, say, leaf, still, INK, PAPER, LINE,
    clamp, mix, smooth, out, into, hash, noise, spring, ring, blend, now: () => now, L: () => L, ready: Promise.all([face.load(), document.fonts.ready]),
  }
})()
