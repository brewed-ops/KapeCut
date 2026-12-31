// The motion helper of this Style: paper, ink, crayon things, handwriting. Carried over from the minimal hand-drawn look of Stickman
// Video Director (MIT, see LICENSE.txt), as Parts of a KapeCut Scene. A Scene loads kc-parts.js, then this file.
//
// All places are on a plane 1280 wide: 720 high in 16:9, 2276 in 9:16, 1280 in 1:1. at() turns them into the pixels of a Part.
//
//   const { at } = motion.page()
//   window.renderAt = kcParts([{ id: 'title', lane: 'type', draw: 'title', text: 'ONE IDEA.', ... }], motion.draw)
//
// motion.draw draws every Part by its `draw`, in the order of the list. Everything comes from t alone.
const motion = (() => {
  const here = document.currentScript.src
  const HAND = "'Crayon Hand'"
  const faces = [['regular', '400'], ['bold', '700']].map(([file, weight]) => new FontFace('Crayon Hand', `url("${new URL(`fonts/comic-neue-${file}.woff2`, here).href}")`, { weight }))
  faces.forEach((f) => document.fonts.add(f))
  const PAPER = '#fdfdfc'
  const INK = '#171717'
  const SOFT = '#595f5a'

  // ---- the pictures: width by height as they are in art/ ----
  const ART = {
    typing: [454, 626], panic: [531, 657], thinking: [435, 617], // the figure
    bulb: [342, 388], note: [344, 440], 'script-page': [288, 380], camera: [512, 370], clapper: [392, 328], calendar: [382, 372],
  }
  const pictures = {}
  const load = (name) => new Promise((done, fail) => {
    const img = new Image()
    img.onload = () => done((pictures[name] = img))
    img.onerror = () => fail(new Error(`art/${name}.webp could not be read`))
    img.src = new URL(`art/${name}.webp`, here).href
  })

  // ---- numbers ----
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k))
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))

  // ---- the page ----
  let g, W, H, K, scale, shape
  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    g = c.getContext('2d')
    g.imageSmoothingQuality = 'high'
    K = W / 1280 // pixels of the film to one of the plane
    shape = H > W * 1.2 ? 'tall' : W > H * 1.2 ? 'wide' : 'square'
    /**
     * The box of a Part from three places on the plane, one for each format: [x, y, w, h]. A picture needs no h: give its name as the
     * last argument. `size` of letters goes in as a fifth number.
     */
    const at = (wide, tall, square, art) => {
      const [x, y, w, h = art ? (w * ART[art][1]) / ART[art][0] : 100, size] = { wide, tall, square }[shape]
      return { x: x * K, y: y * K, w: w * K, h: h * K, ...(size && { size: size * K }) }
    }
    /** A way between two boxes that at() gave, from s0 to s1 seconds after the Part's own from. */
    const move = (a, b, s0, s1) => Object.fromEntries(['x', 'y', 'w', 'h'].map((v) => [v, { points: [[s0, a[v]], [s1, b[v], 'smooth']] }]))
    /** Where the told words stand: one line at the foot, in 9:16 under the title, clear of what an app lays over the picture. */
    const told = () => ({ ...at([110, 620, 1060, 66, 34], [142, 565, 996, 150, 58], [110, 1165, 1060, 70, 42]), left: shape === 'tall' })
    return { at, move, told, shape, wide: shape === 'wide', tall: shape === 'tall' }
  }

  // ---- the paper: nearly white, with a grid one hardly sees ----
  const paper = () => {
    g.setTransform(scale * K, 0, 0, scale * K, 0, 0)
    Object.assign(g, { globalAlpha: 1, fillStyle: PAPER, strokeStyle: 'rgba(76,90,105,.05)', lineWidth: 0.8 })
    const high = H / K
    g.fillRect(0, 0, 1280, high)
    const end = shape === 'wide' ? 606 : high // in 16:9 the row of the told words has none
    g.beginPath()
    for (let x = 32; x < 1280; x += 64) g.moveTo(x, 0), g.lineTo(x, end)
    for (let y = 16; y < end; y += 64) g.moveTo(0, y), g.lineTo(1280, y)
    g.stroke()
  }

  // ---- ink ----
  /** One pen line through points [x, y], a hair unsteady, the same in every Frame. k: how much of it is drawn, 0 to 1. */
  const ink = (pts, { color = INK, w = 3, k = 1, seed = 1, rough = 1 } = {}) => {
    if (k <= 0) return
    const all = []
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]]
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 70))
      for (let j = i ? 1 : 0; j <= n; j++) {
        const off = j % n ? (hash(seed + i * 7 + j) - 0.5) * 2.6 * rough : 0
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
        const d = Math.hypot(dx, dy) || 1
        all.push([mix(a[0], b[0], j / n) - (dy / d) * off, mix(a[1], b[1], j / n) + (dx / d) * off])
      }
    }
    const long = all.slice(1).map((p, i) => Math.hypot(p[0] - all[i][0], p[1] - all[i][1]))
    let left = long.reduce((a, b) => a + b, 0) * clamp(k)
    Object.assign(g, { strokeStyle: color, lineWidth: w, lineCap: 'round', lineJoin: 'round' })
    g.beginPath()
    g.moveTo(...all[0])
    let tip = all[0]
    for (let i = 0; i < long.length && left > 0; i++) {
      const part = Math.min(1, left / (long[i] || 1))
      tip = [mix(all[i][0], all[i + 1][0], part), mix(all[i][1], all[i + 1][1], part)]
      g.lineTo(...tip)
      left -= long[i]
    }
    g.stroke()
    return tip
  }
  /** A box whose corners do not quite agree. */
  const crooked = (x, y, w, h, off = 2, seed = 1) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b], i) => [a + (hash(seed + i) - 0.5) * 2 * off, b + (hash(seed + i + 9) - 0.5) * 2 * off])
  const fill = (pts, color) => {
    g.fillStyle = color
    g.beginPath()
    pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)))
    g.fill()
  }
  const write = (text, x, y, size, { color = INK, bold = true, align = 'left' } = {}) => {
    Object.assign(g, { font: `${bold ? 700 : 400} ${size}px ${HAND}`, fillStyle: color, textAlign: align, textBaseline: 'alphabetic' })
    g.fillText(text, x, y)
  }
  /** The rows of a text in a box: at each new line, and where it would run out of the box; smaller when it is too high for it. */
  const rowsOf = (text, w, h, size, bold, line) => {
    for (; ; size *= 0.94) {
      g.font = `${bold ? 700 : 400} ${size}px ${HAND}`
      const rows = text.split('\n').flatMap((given) => {
        const rows = ['']
        for (const word of given.split(/\s+/).filter(Boolean)) {
          const longer = rows.at(-1) ? `${rows.at(-1)} ${word}` : word
          if (rows.at(-1) && g.measureText(longer).width > w) rows.push(word)
          else rows[rows.length - 1] = longer
        }
        return rows
      })
      if ((rows.length * size * line <= h * 1.02 && rows.every((r) => g.measureText(r).width <= w * 1.01)) || size < 8) return { rows, size }
    }
  }

  // ---- how a thing comes in ----
  /** Card on paper: up from 0.58 past its size to 1.07 and back, with a small turn, in 0.42 s. */
  const pop = (s) => {
    const p = clamp(s / 0.42)
    const out = (k) => 1 - (1 - k) ** 3
    return p < 0.68 ? { size: mix(0.58, 1.07, out(p / 0.68)), turn: mix(-0.08, 0.02, out(p / 0.68)), alpha: clamp(p / 0.4) } : { size: mix(1.07, 1, smooth((p - 0.68) / 0.32)), turn: mix(0.02, 0, smooth((p - 0.68) / 0.32)), alpha: 1 }
  }
  /** Draws in the box of a Part, 0, 0 its upper left corner, with its turn, its opacity and its way in and out. */
  const inside = (t, p, draw) => {
    const s = t - p.from
    const came = p.ease === 'pop' ? pop(s) : p.ease ? { size: 1, turn: 0, alpha: p.enter(0.3) } : { size: 1, turn: 0, alpha: 1 }
    const gone = p.fades ? smooth((p.to - t) / p.fades) : 1
    const [x, y, w, h] = [p.x / K, p.y / K, p.w / K, p.h / K]
    g.save()
    g.globalAlpha = came.alpha * gone * (p.opacity ?? 1)
    g.translate(x + w / 2, y + h / 2)
    g.rotate(((p.turn ?? 0) * Math.PI) / 180 + came.turn)
    g.scale(came.size, came.size)
    g.translate(-w / 2, -h / 2)
    draw(w, h, s)
    g.restore()
  }

  // ---- what a Part can be ----
  const laptop = (k) => {
    // on a plane of 878 by 468, the desk: its screen, its foot, its keys
    const line = (pts, how) => ink(pts.map(([x, y]) => [x - 310, y - 97]), { w: 2.6, rough: 0.4, ...how })
    fill([[474, 342], [657, 357], [702, 497], [515, 482]].map(([x, y]) => [x - 310, y - 97]), PAPER)
    line([[474, 342], [657, 357], [702, 497], [515, 482], [474, 342]])
    line([[486, 355], [648, 368], [687, 484], [525, 470], [486, 355]], { w: 1.2, color: '#77736a' })
    const rows = [[516, 383, 58, '#2b3f63'], [520, 395, 75], [523, 407, 93], [526, 419, 57, '#2b3f63'], [529, 431, 75], [532, 443, 93]]
    rows.forEach(([x, y, w, color = '#8d877c'], i) => line([[x, y], [x + w, y + w * 0.085]], { w: 1.9, color, k: clamp(k * 3 - i * 0.4 + 0.6) }))
    line([[515, 482], [515, 490], [734, 548], [923, 561], [930, 554], [734, 539], [515, 482]], { w: 2.2 })
    line([[702, 497], [930, 554]])
    for (let i = 0; i < 12; i++) line([[548 + i * 12, 494 + i * 2.6], [640 + i * 14, 511 + i * 2.7]], { w: 0.9, color: '#6d6a63' })
  }
  /** Crayon over a colour: thin light strokes, all one way. */
  const crayon = (x, y, w, h, seed) => {
    for (let i = 0; i < (w * h) / 420; i++) {
      const [a, b, l] = [x + hash(seed + i) * w, y + hash(seed + i + 0.4) * h, 6 + hash(seed + i + 0.7) * 20]
      ink([[a, b], [a + l, b + l * 0.24]], { w: 1.1, color: 'rgba(255,255,255,.3)', rough: 0 })
    }
  }
  const KINDS = {
    /** A title: capitals in strong handwriting. `line`: height of a row. */
    title: (t, p) => inside(t, p, (w, h) => {
      const { rows, size } = rowsOf(p.text, w, h, p.size / K, true, 1.2)
      rows.forEach((r, i) => write(r, p.middle ? w / 2 : 0, size * (0.86 + i * 1.2), size, { color: p.color, align: p.middle ? 'center' : 'left' }))
    }),
    /** Small words: what is told, or a name under a thing. */
    words: (t, p) => inside(t, p, (w, h) => {
      const { rows, size } = rowsOf(p.text, w, h, p.size / K, false, 1.3)
      const top = p.left ? 0 : (h - rows.length * size * 1.3) / 2
      rows.forEach((r, i) => write(r, p.left ? 0 : w / 2, top + size * (0.98 + i * 1.3), size, { color: p.color, bold: false, align: p.left ? 'left' : 'center' }))
    }),
    /** A picture of art/, by its name in `art`. The figure is never quite still. `text`: written on the note. */
    art: (t, p) => inside(t, p, (w, h) => {
      const alive = ['typing', 'panic', 'thinking'].includes(p.art)
      if (alive) {
        const hard = p.art === 'panic' ? 1 : 0.35
        g.translate(w / 2, h)
        g.rotate(Math.sin(t * 4.2) * 0.011 * hard)
        g.scale(1, 1 + Math.sin(t * 5.6 + 1) * 0.006 * hard)
        g.translate(-w / 2, -h)
      }
      g.drawImage(pictures[p.art], 0, 0, w, h)
      if (!p.text) return
      const { rows, size } = rowsOf(p.text, w * 0.8, h * 0.4, w * 0.148, true, 1.15)
      g.rotate(-0.012)
      rows.forEach((r, i) => write(r, w * 0.5, h * 0.36 + i * size * 1.15, size, { align: 'center' }))
    }),
    /** The figure at its laptop, with the table: 878 by 468. */
    desk: (t, p) => inside(t, p, (w, h, s) => {
      g.scale(w / 878, h / 468)
      ink([[0, 465], [878, 465]], { w: 2.4, seed: 4 })
      laptop(clamp(s / 1.2))
      const bob = Math.sin(t * 9) * 1.1
      g.translate(426, 0)
      g.rotate(Math.sin(t * 3.4) * 0.003)
      g.drawImage(pictures.typing, 0, bob, 342, 466 - bob)
    }),
    /** A pen line across its box: `ways` as fractions of the box, `thick`. It draws itself in `over` seconds. */
    line: (t, p) => inside(t, { ...p, ease: undefined }, (w, h, s) => {
      ink((p.ways ?? [[0, 0.5], [1, 0.5]]).map(([x, y]) => [x * w, y * h]), { color: p.color, w: p.thick ?? 5, k: p.over ? kcParts.EASES.calm(clamp(s / p.over)) : 1, seed: 3 })
    }),
    /** An arrow in a bow from the left foot of its box to its right foot. */
    arrow: (t, p) => inside(t, { ...p, ease: undefined }, (w, h, s) => {
      const k = kcParts.EASES.calm(clamp(s / (p.over ?? 0.5)))
      const down = p.down // 9:16: it falls from the top to the foot
      const point = (u) => (down ? [w * 4 * u * (1 - u) * 0.9, h * u] : [w * u, h * (0.9 - 3.4 * u * (1 - u))])
      const pts = Array.from({ length: 25 }, (_, i) => point(i / 24))
      const n = Math.max(2, Math.ceil(k * 25))
      ink(pts.slice(0, n), { color: p.color, w: 3.6, rough: 0 })
      if (k < 0.93) return
      const [[a, b], [c, d]] = [point(0.93), point(1)]
      const angle = Math.atan2(d - b, c - a)
      ink([angle - 2.55, angle + 2.55].map((v) => [c + Math.cos(v) * 24, d + Math.sin(v) * 24]).flatMap((v, i) => (i ? [[c, d], v] : [v])), { color: p.color, w: 3.6, rough: 0 })
    }),
    /** A screen that can stand for any channel, page or app, in crayon. */
    screen: (t, p) => inside(t, p, (w, h) => {
      const body = Array.from({ length: 41 }, (_, i) => {
        const a = (i / 40) * 2 * Math.PI
        const soft = (v) => Math.sign(v) * Math.abs(v) ** 0.24
        return [w / 2 + (soft(Math.cos(a)) * w * 0.98) / 2, h * 0.45 + (soft(Math.sin(a)) * h * 0.88) / 2]
      })
      ink([[w * 0.36, h * 0.88], [w * 0.31, h]], { w: 3.4 })
      ink([[w * 0.64, h * 0.88], [w * 0.69, h]], { w: 3.4 })
      g.save()
      fill(body, p.color)
      g.clip()
      crayon(0, 0, w, h * 0.9, 5)
      g.restore()
      ink(body, { w: 3.6, rough: 0 })
      const play = [[w * 0.41, h * 0.24], [w * 0.63, h * 0.45], [w * 0.41, h * 0.66], [w * 0.41, h * 0.24]]
      fill(play, PAPER)
      ink(play, { w: 3.6, rough: 0.6 })
    }),
    /** Three lines that a pencil writes, one after the other, in `over` seconds. */
    pencil: (t, p) => inside(t, { ...p, ease: undefined }, (w, h, s) => {
      const k = clamp(s / (p.over ?? 1.1)) * 3
      let tip
      ;[[1, '#3b3a35'], [1, '#8f8b7d'], [0.72, '#8f8b7d']].forEach(([long, color], i) => {
        const at = clamp(k - i)
        if (at > 0) tip = ink([[0, h * i * 0.5], [w * long, h * i * 0.5]], { color, w: 2.6, k: at, seed: i + 2, rough: 0.5 }) ?? tip
      })
      if (!tip || k >= 3) return
      const z = w / 250
      g.translate(tip[0], tip[1] + Math.sin(t * 40) * 1.5)
      g.rotate(-0.95)
      g.scale(z, z)
      fill([[12, -6], [70, -6], [70, 6], [12, 6]], '#f0c75a')
      ink([[0, 0], [12, -6], [70, -6], [70, 6], [12, 6], [0, 0]], { w: 2.4, rough: 0 })
      ink([[12, -6], [12, 6]], { w: 1.8, rough: 0 })
    }),
    /** A sheet with a thin frame: a page or a film in it. `bar`: [from, to] seconds in which its red line runs through. */
    frame: (t, p) => inside(t, p, (w, h, s) => {
      const box = crooked(0, 0, w, h, 3, 6)
      fill(box, PAPER)
      ink([...box, box[0]], { w: p.thick ?? 3.4, color: p.color, rough: 0.5 })
      if (!p.bar) return
      ink([[w * 0.035, h * 0.925], [w * 0.955, h * 0.925]], { w: 1.4, color: '#b9b7b0', rough: 0.3 })
      const k = clamp((s - p.bar[0]) / (p.bar[1] - p.bar[0]))
      const x = mix(w * 0.035, w * 0.955, k)
      if (k > 0) ink([[w * 0.035, h * 0.925], [x, h * 0.925]], { w: 4, color: '#ec4338', rough: 0.2 })
      g.fillStyle = '#ec4338'
      g.beginPath()
      g.arc(x, h * 0.925, 5, 0, 7)
      g.fill()
    }),
    /** A mouse pointer. */
    pointer: (t, p) => inside(t, p, (w, h) => {
      const pts = [[0, 0], [w, h * 0.42], [w * 0.5, h * 0.55], [w * 0.28, h], [0, 0]]
      fill(pts, PAPER)
      ink(pts, { w: 2.2, rough: 0 })
    }),
  }
  const draw = (t, parts) => {
    paper()
    for (const p of Object.values(parts)) if (p.on && KINDS[p.draw]) KINDS[p.draw](t, p)
  }
  /** Shows ?t= when the page is opened by itself. */
  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)))
  }
  return { page, draw, still, PAPER, INK, SOFT, RED: '#ec4338', GREEN: '#3fa36c', YELLOW: '#f0c75a', BLUE: '#a9cddd', ready: Promise.all([...faces.map((f) => f.load()), ...Object.keys(ART).map(load)]) }
})()
