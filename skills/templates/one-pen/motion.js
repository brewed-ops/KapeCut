// The motion helper of this Style: a white board and one pen. Things are drawn stroke by stroke, then selected, dragged and stretched like
// in a drawing program. Carried over from the live sketch look of Stickman Video Director (MIT, see LICENSE.txt), as Parts of a KapeCut
// Scene. A Scene loads kc-parts.js, then letters.js, then this file.
//
// All places are on a plane 1280 wide: 720 high in 16:9, 2276 in 9:16, 1280 in 1:1. at() turns them into the pixels of a Part.
//
//   const { at, go } = motion.page()
//   window.renderAt = kcParts([{ id: 'umbrella', lane: 'layout', draw: 'umbrella', label: 'umbrella', from: 0, pen: 1.1, ...at(...) }], motion.draw)
//
// motion.draw draws every Part by its `draw`, in the order of the list. Everything comes from t alone.
const motion = (() => {
  const PAPER = '#fefefc'
  const INK = '#161616'
  const GREY = '#6d6f70'
  const TOLD = '#565656'
  const RED = '#b82924'
  const EDGE = '#6f7674' // the box and the handles of what is selected
  /** How wide the pen is for: an outline, a thing beside the people, a line inside, a letter. */
  const PEN = { contour: 4.85, object: 4.25, detail: 2.9, fine: 2.25 }

  // ---- numbers ----
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k))
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))
  /** The number of [[second, number], ...] at s: it goes smoothly from one to the next. */
  const course = (list, s) => {
    const next = list.findIndex(([at]) => at > s)
    if (next === 0) return list[0][1]
    if (next < 0) return list.at(-1)[1]
    const [[a, v], [b, w]] = [list[next - 1], list[next]]
    return mix(v, w, smooth((s - a) / (b - a)))
  }

  // ---- the page ----
  let g, W, H, K, scale, shape, fat
  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    g = c.getContext('2d')
    K = W / 1280 // pixels of the film to one of the plane
    shape = H > W * 1.2 ? 'tall' : W > H * 1.2 ? 'wide' : 'square'
    fat = { wide: 1, square: 1.35, tall: 1.75 }[shape] // the pen, the pointer and the handles, so that they are as strong on a narrow picture
    /** The box of a Part from three places on the plane, one for each format: [x, y, w, h], and the height of capitals for words. */
    const at = (wide, tall, square) => {
      const [x, y, w, h, size] = { wide, tall, square }[shape]
      return { x: x * K, y: y * K, w: w * K, h: h * K, ...(size && { size: size * K }) }
    }
    /** A way through boxes: go([[0.2, a], [1.6, b]]), in seconds after the Part's own from. */
    const go = (stops) =>
      Object.fromEntries(['x', 'y', 'w', 'h'].map((v) => [v, stops.every(([, box]) => box[v] === stops[0][1][v]) ? stops[0][1][v] : { points: stops.map(([s, box], i) => (i ? [s, box[v], 'smooth'] : [s, box[v]])) }]))
    const each = (v, late, f) => (v?.points ? { points: v.points.map(([s, n, ...ease]) => [s - late, f(n), ...ease]) } : f(v))
    /** The box of what is selected: around another one, wherever that goes. late: how much later its from is. */
    const around = (box, late = 0, room = 6) => {
      const r = room * fat * K
      return { x: each(box.x, late, (n) => n - r), y: each(box.y, late, (n) => n - r), w: each(box.w, late, (n) => n + 2 * r), h: each(box.h, late, (n) => n + 2 * r) }
    }
    /** A pointer at a place of the plane, one for each format. */
    const tip = (wide, tall, square) => at(...[wide, tall, square].map(([x, y]) => [x, y, 24 * fat, 32 * fat]))
    /** Where the told words stand: at the foot, in 9:16 above the drawing, clear of what an app lays over the picture. */
    const told = () => at([110, 626, 1060, 60, 26], [142, 341, 996, 130, 50], [80, 1140, 1120, 80, 37])
    return { at, go, around, tip, told, shape, wide: shape === 'wide', tall: shape === 'tall' }
  }

  // ---- one pen ----
  /** A soft line through points. */
  const curve = (pts, n = 9) => {
    const out = [pts[0]]
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b, c, d] = [pts[i - 1] ?? pts[i], pts[i], pts[i + 1], pts[i + 2] ?? pts[i + 1]]
      for (let j = 1; j <= n; j++) {
        const u = j / n
        out.push([0, 1].map((v) => 0.5 * (2 * b[v] + (c[v] - a[v]) * u + (2 * a[v] - 5 * b[v] + 4 * c[v] - d[v]) * u * u + (3 * b[v] - a[v] - 3 * c[v] + d[v]) * u ** 3)))
      }
    }
    return out
  }
  const lengthOf = (pts) => pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0)
  /** A line as a hand draws it: points every few pixels, a hair beside the way, the same in every Frame. */
  const byHand = (pts, seed, rough) => {
    const long = lengthOf(pts)
    if (long < 0.01) return [pts[0], pts.at(-1)]
    const n = Math.max(2, Math.ceil(long / 5))
    const out = []
    let [i, gone] = [0, 0]
    for (let j = 0; j <= n; j++) {
      const s = (long * j) / n
      let part = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1])
      while (gone + part < s - 1e-6 && i < pts.length - 2) (gone += part), i++, (part = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]))
      const k = part ? clamp((s - gone) / part) : 0
      const [dx, dy] = [(pts[i + 1][0] - pts[i][0]) / (part || 1), (pts[i + 1][1] - pts[i][1]) / (part || 1)]
      const off = rough * (Math.sin(s / 13 + hash(seed) * 9) * 0.55 + Math.sin(s / 31 + hash(seed + 3) * 9) * 0.8)
      out.push([mix(pts[i][0], pts[i + 1][0], k) - dy * off, mix(pts[i][1], pts[i + 1][1], k) + dx * off])
    }
    return out
  }
  /**
   * Draws strokes [{ pts, w, color }] one after the other, never two at once: each for as long as its way is, with a short lift between.
   * k: how much of all of it is there.
   */
  const strokes = (list, k = 1, seed = 1, rough = 0.75) => {
    const long = list.map(({ pts }) => Math.max(3, lengthOf(pts)))
    const lift = 7 * fat
    let left = clamp(k) * (long.reduce((a, b) => a + b, 0) + lift * (list.length - 1))
    list.forEach(({ pts, w = PEN.contour, color = INK }, i) => {
      if (left <= 0 && k < 1) return
      const all = byHand(pts, seed + i * 5, rough * fat)
      const part = k >= 1 ? 1 : smooth(left / long[i]) * 0.35 + clamp(left / long[i]) * 0.65 // slower where it begins and ends
      const end = part * (all.length - 1)
      g.beginPath()
      g.moveTo(...all[0])
      for (let j = 1; j <= end; j++) g.lineTo(...all[j])
      const j = Math.floor(end)
      if (j < all.length - 1) g.lineTo(mix(all[j][0], all[j + 1][0], end - j), mix(all[j][1], all[j + 1][1], end - j))
      Object.assign(g, { strokeStyle: color, lineWidth: w * fat, lineCap: 'round', lineJoin: 'round' })
      g.stroke()
      left -= long[i] + lift
    })
  }

  // ---- letters of the pen ----
  const MARKS = { '\u0301': [[[0.28, 0.2], [0.42, 0.04]]], '\u0300': [[[0.22, 0.04], [0.36, 0.2]]], '\u0308': [[[0.2, 0.12], [0.2, 0.14]], [[0.42, 0.12], [0.42, 0.14]]], '\u0302': [[[0.18, 0.2], [0.31, 0.04], [0.44, 0.2]]], '\u0303': [[[0.14, 0.16], [0.24, 0.08], [0.36, 0.15], [0.47, 0.07]]], '\u0327': [[[0.32, 1.04], [0.38, 1.16], [0.24, 1.24]]] }
  /** The strokes of one row of words, from 0, 0. size: height of a capital. */
  const lettersOf = (text, size) => {
    const out = []
    let x = 0
    const plain = text.normalize('NFD').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...')
    ;[...plain].forEach((letter, i) => {
      const mark = MARKS[letter]
      const [lines, wide] = window.PEN_LETTERS[letter] ?? (mark ? [mark, 0] : [[], 0])
      const base = mark ? x - out.wide : x
      const [tall, slant, shift] = [1 + 0.022 * Math.sin(i * 2.38 + 0.4), 0.018 * Math.sin(i * 1.9), 0.012 * Math.sin(i * 1.7)]
      for (const line of lines) out.push(line.map(([a, b]) => [base + (a + slant * b) * size, (b * tall + shift) * size]))
      if (mark) return
      if (!window.PEN_LETTERS[letter] && letter.trim()) out.push(Object.assign([[x, 0]], { letter })), (x += (out.wide = size * 1.35))
      else x += out.wide = (wide + 0.015) * size
    })
    return { lines: out, wide: x }
  }
  /** Words in rows in the middle of a box: at each new line, and where they would run out of it. k: how much is written. */
  const write = (p, k = 1, w = p.w / K, h = p.h / K) => {
    let size = p.size / K
    let rows
    for (; ; size *= 0.95) {
      rows = p.text.split('\n').flatMap((given) => {
        const rows = ['']
        for (const word of given.split(/\s+/).filter(Boolean)) {
          const longer = rows.at(-1) ? `${rows.at(-1)} ${word}` : word
          if (rows.at(-1) && lettersOf(longer, size).wide > w) rows.push(word)
          else rows[rows.length - 1] = longer
        }
        // two rows of like length look better than a long one and one word
        if (rows.length !== 2) return rows
        const words = given.split(/\s+/).filter(Boolean)
        const long = (row) => lettersOf(row, size).wide
        const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
        const best = Math.min(...cuts.map((c) => Math.max(...c.map(long))))
        return cuts.find((c) => Math.max(...c.map(long)) === best)
      })
      if (size < 6 || (rows.length * size * 1.75 <= h * 1.12 && rows.every((r) => lettersOf(r, size).wide <= w * 1.01))) break
    }
    const line = size * 1.75
    const list = []
    rows.forEach((row, i) => {
      const { lines, wide } = lettersOf(row, size)
      const [x, y] = [p.left ? 0 : (w - wide) / 2, (h - rows.length * line) / 2 + i * line + size * 0.3]
      for (const pts of lines) {
        if (!pts.letter) list.push({ pts: pts.map(([a, b]) => [a + x, b + y]), w: p.thick ?? (size / 26) * (1.75 / fat), color: p.color })
        else if (k >= 1) Object.assign(g, { font: `300 ${size * 1.3}px sans-serif`, fillStyle: p.color, textBaseline: 'alphabetic', textAlign: 'left' }), g.fillText(pts.letter, pts[0][0] + x, y + size)
      }
    })
    strokes(list, k, 3, 0.12)
  }

  // ---- things, each on a plane of its own ----
  const S = 0.5
  const umbrella = (w, h) => {
    const u = h / 223 // the hook keeps its shape when the canopy is pulled wide
    const x = (v) => v * w
    const [ends, rib] = [[0, 0.25, 0.5, 0.752, 1], 117 * u]
    const roof = Array.from({ length: 41 }, (_, i) => {
      const v = -1 + i / 20
      return [x((v + 1) / 2), rib * (1 - (Math.sqrt(Math.max(0, 1 - v * v)) + 1 - v * v) / 2)]
    })
    const rim = []
    for (let i = 4; i > 0; i--) for (let j = i === 4 ? 0 : 1; j <= 8; j++) rim.push([x(mix(ends[i], ends[i - 1], j / 8)), rib - (i === 4 && !j ? 0 : 3 * u * Math.min(1, j / 4 + (i < 4))) - 40 * u * (j / 8) * (1 - j / 8)])
    rim[rim.length - 1][1] = rib
    const bow = (to, by) => Array.from({ length: 13 }, (_, i) => ((i /= 12), [x((1 - i) ** 2 * S + 2 * i * (1 - i) * by + i * i * to), rib * (2 * i * (1 - i) * 0.44 + i * i * 0.975)]))
    const hook = Array.from({ length: 11 }, (_, i) => {
      const a = (i / 10) * Math.PI * 1.06
      return [x(S) + 1 * u - 15 * u + Math.cos(a) * 15 * u, 203 * u + Math.sin(a) * 19 * u]
    })
    return [{ pts: roof }, { pts: rim, w: PEN.object }, { pts: bow(0.25, 0.278), w: PEN.detail }, { pts: bow(0.752, 0.73), w: PEN.detail }, { pts: [[x(S), 115 * u], [x(S) + u, 203 * u], ...hook], w: PEN.object }]
  }
  /** A person, from the middle of its head. small: the other one, a little shorter. mood: -1 sad to 1 glad. holds: 0 to 1, one hand up. */
  const FRIENDS = {
    tall: { box: [46, 42, 112, 234], head: [38, 40], neck: 41, arm: 54, hip: 102, foot: 190, feet: [[-31, -43], [36, 47]], left: [[0, 54], [-19, 65], [-31, 85], [-29, 98], [-23, 104]], low: [[0, 54], [14, 62], [27, 69], [35, 74], [30, 81], [24, 90], [18, 99]], high: [[0, 54], [14, 61], [24, 66], [31, 58], [39, 28], [47, 0], [63, -30]] },
    small: { box: [41, 39, 88, 213], head: [34.5, 37], neck: 38, arm: 50, hip: 96, foot: 172, feet: [[-27, -37], [34, 43]], left: [[0, 50], [-18, 60], [-27, 78], [-25, 90], [-20, 95]], low: [[0, 50], [10, 54], [18, 60], [24, 69], [26, 78], [24, 88], [20, 95]], high: [[0, 50], [12, 57], [22, 61], [28, 54], [36, 26], [43, 0], [56, -28]] },
  }
  const friend = (w, h, { small, mood, holds }) => {
    const f = FRIENDS[small ? 'small' : 'tall']
    const [left, top, , high] = f.box
    const u = h / high
    const on = (pts) => pts.map(([x, y]) => [(x + left) * u, (y + top) * u])
    const head = Array.from({ length: 33 }, (_, i) => ((i = -Math.PI / 2 + (i / 32) * 2 * Math.PI), [Math.cos(i) * f.head[0], Math.sin(i) * f.head[1]]))
    const eye = (x) => on([[x + 1.2 * Math.max(0, -mood) * Math.sign(x), -9], [x - 0.6 * Math.sign(x), 2]])
    const mouth = Array.from({ length: 9 }, (_, i) => ((i = i / 4 - 1), [i * 11.5, 15 - 1.5 * mood + mood * 8 * (0.55 - i * i)]))
    const arm = curve(f.low.map((p, i) => [mix(p[0], f.high[i][0], holds), mix(p[1], f.high[i][1], holds)]))
    return [
      { pts: on(head) },
      { pts: eye(-13), w: PEN.object }, { pts: eye(12), w: PEN.object }, { pts: on(mouth), w: PEN.object },
      { pts: on([[0, f.neck], [-1, f.hip]]), w: PEN.object },
      { pts: on([[-1, f.hip], [mix(-1, f.feet[0][0], 0.55), mix(f.hip, f.foot, 0.58)], [f.feet[0][0], f.foot], [f.feet[0][1], f.foot]]), w: PEN.object },
      { pts: on([[-1, f.hip], [mix(-1, f.feet[1][0], 0.5), mix(f.hip, f.foot, 0.54)], [f.feet[1][0], f.foot], [f.feet[1][1], f.foot]]), w: PEN.object },
      { pts: on(curve(f.left)), w: PEN.object }, { pts: on(arm), w: PEN.object },
    ]
  }
  const sized = (w, h, wide, high, pts) => pts.map(([x, y]) => [(x * w) / wide, (y * h) / high])
  const plank = (w, h) => {
    const on = (...pts) => sized(w, h, 416, 28, pts)
    return [
      { pts: on([11, 5], [180, 2], [358, 0], [416, 8]) }, { pts: on([416, 8], [402, 24]), w: PEN.object }, { pts: on([402, 24], [220, 28], [13, 26]) }, { pts: on([13, 26], [0, 18], [11, 5]), w: PEN.object },
      { pts: on([12, 10], [180, 12], [402, 9]), w: PEN.detail, color: GREY }, { pts: on([82, 16], [87, 19], [89, 26]), w: PEN.detail, color: GREY },
    ]
  }
  const puddle = (w, h) => [{ pts: curve(sized(w, h, 373, 37, [[0, 21], [24, 11], [62, 7], [112, 10], [180, 2], [262, 0], [340, 6], [373, 18], [340, 28], [218, 32], [104, 36], [36, 31], [0, 21]])), w: 3.1, color: GREY }]
  const brace = (w, h, color) => [{ pts: curve(sized(w, h, 260, 31, [[0, 0], [3, 9], [14, 15], [60, 16], [112, 16], [126, 20], [130, 31], [134, 20], [148, 16], [200, 16], [246, 15], [257, 9], [260, 0]]), 5), w: PEN.detail, color }]

  // ---- how it is put on the board ----
  /** Draws in the box of a Part, 0, 0 its upper left corner. */
  const inside = (p, draw) => {
    const [w, h] = [p.w / K, p.h / K]
    g.save()
    g.globalAlpha = p.opacity ?? 1
    g.translate(p.x / K + w / 2, p.y / K + h / 2)
    g.rotate(((p.turn ?? 0) * Math.PI) / 180)
    g.translate(-w / 2, -h / 2)
    draw(w, h)
    g.restore()
  }
  /** How much of it the pen has drawn: `pen` seconds from its from; without it, it is there. */
  const drawn = (t, p) => (p.pen ? clamp((t - p.from) / p.pen) : 1)
  const thing = (make, seed) => (t, p) => inside(p, (w, h) => strokes(make(w, h, p.color), drawn(t, p), seed))

  const KINDS = {
    umbrella: thing(umbrella, 11),
    plank: thing(plank, 23),
    puddle: thing(puddle, 31),
    brace: thing(brace, 37),
    /** A person. `small`, `mood` and `holds`: a number, or [[second, number], ...] after its from. */
    friend: (t, p) => inside(p, (w, h) => {
      const now = (v, none) => (Array.isArray(v) ? course(v, t - p.from) : (v ?? none))
      strokes(friend(w, h, { small: p.small, mood: now(p.mood, 1), holds: now(p.holds, 0) }), drawn(t, p), p.small ? 47 : 41)
    }),
    /** Any line: `ways` as fractions of its box, `soft` for a bow through them, `arrow` for a head at its end, `thick`. */
    line: (t, p) => inside(p, (w, h) => {
      const given = p.ways.map(([x, y]) => [x * w, y * h])
      const pts = p.soft ? curve(given) : given
      const list = [{ pts, w: p.thick ?? PEN.object, color: p.color }]
      if (p.arrow) {
        const [[a, b], [c, d]] = [pts.at(-2), pts.at(-1)]
        const angle = Math.atan2(d - b, c - a)
        for (const v of [2.6, -2.6]) list.push({ pts: [[c, d], [c + Math.cos(angle + v) * 20 * fat, d + Math.sin(angle + v) * 20 * fat]], w: p.thick ?? PEN.object, color: p.color })
      }
      strokes(list, drawn(t, p), 53)
    }),
    /** Words on the board that the pen writes, letter by letter. */
    label: (t, p) => inside(p, (w, h) => write(p, drawn(t, p), w, h)),
    /** What is told: it only stands there. */
    told: (t, p) => inside(p, (w, h) => write(p, 1, w, h)),
    /** Rain: a few thin dashes that fall in its box, none under the Part named in `dry`. `since`: seconds it has rained at 0. */
    rain: (t, p, parts) => {
      const [x0, y0, w, h] = [p.x / K, p.y / K, p.w / K, p.h / K]
      const roof = p.dry && parts[p.dry]?.on ? parts[p.dry] : undefined
      const s = t + (p.since ?? 0)
      Object.assign(g, { strokeStyle: '#8f959b', lineWidth: 1.7 * fat, lineCap: 'round' })
      const trails = p.trails ?? 7
      for (let i = 0; i < trails; i++) {
        const fall = s * (0.42 + hash(i) * 0.14) + hash(i + 40)
        const turn = Math.floor(fall)
        const x = x0 + w * ((i + 0.15 + hash(i * 3 + turn * 7) * 0.7) / trails)
        for (let j = 0; j < 3; j++) {
          const v = (fall % 1) - j * 0.13
          if (v < 0 || v > 1) continue
          const [a, b] = [x - v * h * 0.28, y0 + v * h]
          if (roof && a > roof.x / K - 6 && a < (roof.x + roof.w) / K + 6 && b > roof.y / K + 10) continue
          g.globalAlpha = 0.85 * Math.min(1, v * 6, (1 - v) * 5) * clamp(s / 0.4)
          g.beginPath()
          g.moveTo(a, b)
          g.lineTo(a - 3 * fat, b + 9 * fat)
          g.stroke()
        }
      }
      g.globalAlpha = 1
    },
    /** The box a pointer pulls over things to select them. */
    marquee: (t, p) => inside(p, (w, h) => {
      Object.assign(g, { fillStyle: 'rgba(74,134,232,.035)', strokeStyle: '#8b929b', lineWidth: 1.6 * fat })
      g.fillRect(0, 0, w, h)
      g.strokeRect(0, 0, w, h)
    }),
    /** A selected thing: a thin box with eight handles; `corners` for four. */
    select: (t, p) => inside(p, (w, h) => {
      const r = 5 * fat
      Object.assign(g, { fillStyle: '#ffffff', strokeStyle: EDGE, lineWidth: 1.7 * fat })
      g.strokeRect(0, 0, w, h)
      for (const [i, j] of [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2]]) {
        if (p.corners && (i === 1 || j === 1)) continue
        g.beginPath()
        g.rect((w * i) / 2 - r, (h * j) / 2 - r, 2 * r, 2 * r)
        g.fill()
        g.stroke()
      }
    }),
    /** The pointer, its tip at the upper left of its box. `way`: 'corner' or 'side' while something is stretched. */
    cursor: (t, p) => inside(p, () => {
      g.scale(fat * 0.82, fat * 0.82)
      const pulls = { corner: 45, side: 0 }[p.way]
      if (pulls !== undefined) g.rotate((pulls * Math.PI) / 180)
      const pts = pulls === undefined ? [[0, 0], [0, 27], [9, 21], [14.5, 32], [20, 29], [15, 18], [24, 18]] : [[-15, 0], [-7, -7], [-7, -2], [7, -2], [7, -7], [15, 0], [7, 7], [7, 2], [-7, 2], [-7, 7]]
      g.beginPath()
      pts.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)))
      g.closePath()
      Object.assign(g, { lineJoin: 'round', strokeStyle: '#ffffff', lineWidth: 6, fillStyle: pulls === undefined ? '#ffffff' : INK })
      g.stroke()
      g.fill()
      if (pulls === undefined) Object.assign(g, { strokeStyle: INK, lineWidth: 2.6 }), g.stroke()
    }),
  }
  const draw = (t, parts) => {
    const all = Object.values(parts)
    const view = all.find((p) => p.draw === 'view')
    g.setTransform(scale * K, 0, 0, scale * K, 0, 0)
    Object.assign(g, { globalAlpha: 1, fillStyle: PAPER })
    g.fillRect(0, 0, 1280, H / K)
    for (const p of all) {
      if (!p.on || !KINDS[p.draw]) continue
      g.save()
      // the told words stand still, the board comes nearer: `view` is the piece of the plane one sees
      if (view && p.draw !== 'told') g.scale(W / view.w, W / view.w), g.translate(-view.x / K, -view.y / K)
      KINDS[p.draw](t, p, parts)
      g.restore()
    }
  }
  /** Shows ?t= when the page is opened by itself. */
  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.renderAt(Number(t))
  }
  return { page, draw, still, PAPER, INK, GREY, TOLD, RED, ready: Promise.resolve() }
})()
