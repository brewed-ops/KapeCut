// The motion helper of this Style: warm paper, washed colours, thin ink, a round white head with two dots for eyes. The figure, arrow,
// tick, steam and label are carried over from the colourful hand-drawn look of Stickman Video Director (MIT, see LICENSE.txt); the
// room, the table and the things are drawn after it. A Scene loads kc-parts.js, then this file.
//
// All places are on a plane 1280 wide: 720 high in 16:9, 2276 in 9:16, 1280 in 1:1. at() turns them into the pixels of a Part.
//
//   const { at } = motion.page()
//   window.renderAt = kcParts([{ id: 'room', lane: 'layout', draw: 'room', ... }], motion.draw)
//
// motion.draw draws every Part by its `draw`, in the order of the list. Everything comes from t alone.
const motion = (() => {
  const here = document.currentScript.src
  const face = (name, file, weight) => new FontFace(name, `url("${new URL(`fonts/${file}.woff2`, here).href}")`, { weight })
  const faces = [face('Warm Hand', 'neucha', '400'), face('Warm Label', 'poppins-bold', '700')]
  faces.forEach((f) => document.fonts.add(f))
  const INK = '#2b2622'
  const PAPER = '#f4efe4'
  const WHITE = '#faf8f2'
  const RUST = '#b86a50'
  const SLATE = '#5f8c9c'
  const SAGE = '#5f7f5f'
  const DUST = '#7c7a6c'

  // ---- numbers ----
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k))
  const calm = (k) => 1 - (1 - clamp(k)) ** 3
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))

  // ---- the page ----
  let g, W, H, K, scale, shape, high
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
    high = H / K
    shape = H > W * 1.2 ? 'tall' : W > H * 1.2 ? 'wide' : 'square'
    /** The box of a Part from three places on the plane, one for each format: [x, y, w, h], and the size of its letters as a fifth. */
    const at = (wide, tall, square) => {
      const [x, y, w, h, size] = { wide, tall, square }[shape]
      return { x: x * K, y: y * K, w: w * K, h: h * K, ...(size && { size: size * K }) }
    }
    /** A way between two boxes that at() gave, from s0 to s1 seconds after the Part's own from. */
    const move = (a, b, s0, s1) => Object.fromEntries(['x', 'y', 'w', 'h'].map((v) => [v, { points: [[s0, a[v]], [s1, b[v], 'smooth']] }]))
    /** Where the label with the told words is: low, in 9:16 under the title, clear of what an app lays over the picture. */
    const told = () => at([90, 619, 1100, 66, 39], [142, 556, 996, 108, 62], [90, 1146, 1100, 84, 48])
    /** Where the wall meets the floor, for whoever stands there. */
    const floor = { wide: 527, tall: 1800, square: 985 }[shape]
    /** Where a table begins. */
    const table = { wide: 480, tall: 1560, square: 850 }[shape]
    return { at, move, told, floor, table, shape, wide: shape === 'wide', tall: shape === 'tall' }
  }

  // ---- ink and wash ----
  /** Points along straight sides, each side a hair unsteady, always the same. */
  const unsteady = (pts, closed, seed, rough) => {
    const all = []
    const n = pts.length
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b] = [pts[i], pts[(i + 1) % n]]
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
      const d = Math.hypot(dx, dy) || 1
      const m = Math.max(1, Math.round(d / 60))
      for (let j = 0; j < m; j++) {
        const off = (hash(seed + i * 13 + j) - 0.5) * (j ? 2.2 : 1.4) * rough
        all.push([a[0] + (dx * j) / m - (dy / d) * off, a[1] + (dy * j) / m + (dx / d) * off])
      }
    }
    if (!closed) all.push(pts[n - 1])
    return all
  }
  const path = (pts, closed) => {
    g.beginPath()
    pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)))
    if (closed) g.closePath()
  }
  const line = (pts, { color = INK, w = 2.4, seed = 3, rough = 1, k = 1 } = {}) => {
    if (k <= 0) return
    let all = unsteady(pts, false, seed, rough)
    if (k < 1) {
      const long = all.slice(1).map((p, i) => Math.hypot(p[0] - all[i][0], p[1] - all[i][1]))
      let left = long.reduce((a, b) => a + b, 0) * k
      const cut = [all[0]]
      for (let i = 0; i < long.length && left > 0; left -= long[i++]) {
        const part = Math.min(1, left / (long[i] || 1))
        cut.push([mix(all[i][0], all[i + 1][0], part), mix(all[i][1], all[i + 1][1], part)])
      }
      all = cut
    }
    Object.assign(g, { strokeStyle: color, lineWidth: w, lineCap: 'round', lineJoin: 'round' })
    path(all)
    g.stroke()
  }
  /** A thing: its colour, the uneven wash over it, its ink line. */
  const thing = (pts, color, { w = 2.4, seed = 3, rough = 1, wash = 0.5, edge = INK } = {}) => {
    const all = unsteady(pts, true, seed, rough)
    path(all, true)
    g.fillStyle = color
    g.fill()
    if (wash) {
      const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])]
      const [x, y] = [Math.min(...xs), Math.min(...ys)]
      g.save()
      g.clip()
      washOver(x, y, Math.max(...xs) - x, Math.max(...ys) - y, wash, seed)
      g.restore()
      path(all, true)
    }
    if (!edge) return
    Object.assign(g, { strokeStyle: edge, lineWidth: w, lineJoin: 'round' })
    g.stroke()
  }
  const box = (x, y, w, h, lean = 0) => [[x + lean, y], [x + w + lean, y], [x + w, y + h], [x, y + h]]
  const round = (x, y, rx, ry = rx, n = 40, seed = 0) => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI
    const off = seed ? 1 + 0.012 * Math.sin(a * 3 + seed) + 0.008 * Math.sin(a * 5 + seed * 2) : 1
    return [x + Math.cos(a) * rx * off, y + Math.sin(a) * ry * off]
  })
  const shade = (x, y, rx, ry) => {
    g.fillStyle = 'rgba(60,42,26,.13)'
    g.beginPath()
    g.ellipse(x, y, rx, ry, 0, 0, 7)
    g.fill()
  }

  // ---- the paper: soft clouds of light and dark, and a fine grain, made once ----
  let clouds
  const makeClouds = () => {
    const n = 320
    clouds = Object.assign(document.createElement('canvas'), { width: n, height: n })
    const c = clouds.getContext('2d')
    const data = c.createImageData(n, n)
    const at = (x, y, f, s) => {
      // noise that meets itself at the edges
      const [i, j] = [Math.floor(x * f), Math.floor(y * f)]
      const [u, v] = [smooth(x * f - i), smooth(y * f - j)]
      const p = (a, b) => hash((a % f) * 7.13 + (b % f) * 57.7 + s)
      return mix(mix(p(i, j), p(i + 1, j), u), mix(p(i, j + 1), p(i + 1, j + 1), u), v)
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const [a, b] = [x / n, y / n]
      const v = at(a, b, 5, 1) * 0.42 + at(a, b, 13, 2) * 0.3 + at(a, b, 40, 3) * 0.14 + hash(x * 3.1 + y * 97.3) * 0.14 - 0.5
      const i = (y * n + x) * 4
      data.data.set(v < 0 ? [74, 48, 24, Math.min(255, -v * 235)] : [255, 246, 226, Math.min(255, v * 235)], i)
    }
    c.putImageData(data, 0, 0)
  }
  const washOver = (x, y, w, h, strong, seed = 0) => {
    if (!clouds) makeClouds()
    const was = g.globalAlpha
    g.globalAlpha = was * strong
    const n = 420
    const [ox, oy] = [hash(seed) * n, hash(seed + 5) * n]
    for (let a = x - ox; a < x + w; a += n) for (let b = y - oy; b < y + h; b += n) if (a + n > x && b + n > y) g.drawImage(clouds, a, b, n + 0.5, n + 0.5)
    g.globalAlpha = was
  }

  // ---- words ----
  const HAND = "'Warm Hand'"
  const LABEL = "'Warm Label'"
  /** The rows of a text in a box: at each new line, and where it would run out of it; smaller when it is too high. */
  const rowsOf = (text, w, h, size, font, step) => {
    for (; ; size *= 0.95) {
      g.font = `${font === LABEL ? 700 : 400} ${size}px ${font}`
      const rows = text.split('\n').flatMap((given) => {
        const rows = ['']
        for (const word of given.split(/\s+/).filter(Boolean)) {
          const longer = rows.at(-1) ? `${rows.at(-1)} ${word}` : word
          if (rows.at(-1) && g.measureText(longer).width > w) rows.push(word)
          else rows[rows.length - 1] = longer
        }
        return rows
      })
      if ((rows.length * size * step <= h * 1.02 && rows.every((r) => g.measureText(r).width <= w * 1.01)) || size < 8) return { rows, size }
    }
  }
  const write = (text, x, y, size, color = INK, align = 'center') => {
    Object.assign(g, { font: `400 ${size}px ${HAND}`, fillStyle: color, textAlign: align, textBaseline: 'alphabetic' })
    g.fillText(text, x, y)
  }

  // ---- how a thing comes in ----
  const inside = (t, p, draw, how = {}) => {
    const s = t - p.from
    const came = p.ease ? p.enter(p.ease === 'pop' || p.ease === 'spring' ? 0.5 : 0.35) : 1
    const grows = p.ease === 'pop' || p.ease === 'spring'
    const gone = p.fades ? smooth((p.to - t) / p.fades) : 1
    const [x, y, w, h] = [p.x / K, p.y / K, p.w / K, p.h / K]
    g.save()
    g.globalAlpha = (grows ? clamp(s / 0.12) : came) * gone * (p.opacity ?? 1)
    const foot = how.foot ? h : h / 2
    g.translate(x + w / 2, y + foot)
    g.rotate(((p.turn ?? 0) * Math.PI) / 180)
    if (grows) g.scale(mix(0.6, 1, came), mix(0.6, 1, came))
    g.translate(-w / 2, -foot)
    draw(w, h, s)
    g.restore()
  }

  // ---- the figure ----
  /** Elbow and hand of both arms from the middle of the feet; the figure is 227 high. The right one is drawn last. */
  const POSES = {
    rest: [[-21, -112], [-16, -80], [21, -112], [17, -80]],
    hold: [[-21, -112], [-16, -80], [40, -120], [58, -152]],
    shrug: [[-36, -128], [-56, -154], [36, -128], [56, -154]],
    hips: [[-34, -126], [-6, -92], [34, -126], [6, -92]],
    think: [[-24, -112], [16, -122], [30, -124], [11, -166]],
    point: [[-21, -112], [-16, -80], [44, -148], [84, -168]],
    cheer: [[-34, -178], [-46, -218], [34, -178], [46, -218]],
  }
  /** The elbow of an arm whose hand is at a place, as near as it can get. */
  const reach = (x, y, side) => {
    const [up, low] = [50, 46]
    const [sx, sy] = [0, -156]
    let [dx, dy] = [x - sx, y - sy]
    const d = clamp(Math.hypot(dx, dy), 12, up + low - 0.5)
    const a = Math.atan2(dy, dx)
    const b = Math.acos(clamp((up * up + d * d - low * low) / (2 * up * d), -1, 1))
    return [[sx + Math.cos(a + b * side) * up, sy + Math.sin(a + b * side) * up], [sx + Math.cos(a) * d, sy + Math.sin(a) * d]]
  }
  /** What a list [[value, second], ...] says at s: the value before, the value now, and how far it is from one to the other. */
  const step = (list, s, over) => {
    const i = Math.max(0, list.findLastIndex(([, when]) => s >= when))
    return [list[Math.max(0, i - 1)][0], list[i][0], i ? smooth((s - list[i][1]) / over) : 1]
  }
  const figure = (t, p, parts) => inside(t, p, (w, h, s) => {
    const z = h / 227
    const arms = (pose) => {
      if (POSES[pose]) return POSES[pose]
      // the id of a Part: the right hand goes to its upper middle
      const it = parts[pose]
      if (!it) return POSES.rest
      const [x, y] = [(it.x + it.w / 2 - p.x - p.w / 2) / K / z, (it.y + it.h * 0.16 - p.y - p.h) / K / z]
      return [...POSES.rest.slice(0, 2), ...reach(x, y, 1)]
    }
    const [a, b, k] = step(p.acts ?? [['rest', 0]], s, 0.4)
    const breath = Math.sin(t * 2.1) * 0.8
    const [le, lh, re, rh] = arms(a).map((v, i) => [mix(v[0], arms(b)[i][0], k), mix(v[1], arms(b)[i][1], k) + breath * 0.6])
    const [g0, g1, gk] = step(p.gaze ?? [[0, 0]], s, 0.16)
    const [, mood] = step(p.moods ?? [['flat', 0]], s, 0.01)
    const gaze = mix(g0, g1, gk)
    // it walks from one place to another when its x has points
    const go = p.walks ? clamp(Math.min(s - p.walks[0], p.walks[1] - s) / 0.2) : 0
    const phase = p.walks ? (s - p.walks[0]) * 9.5 : 0
    g.translate(w / 2, h)
    g.scale(z, z)
    shade(0, 2, 27, 4)
    const thin = { w: 2.5, rough: 0 }
    for (const side of [-1, 1]) {
      const turn = phase + (side === 1 ? 0 : Math.PI)
      const lift = Math.max(0, -Math.cos(turn)) * 9 * go
      const [fx, fy] = [side * 17 * (1 - go * 0.4) + Math.sin(turn) * 20 * go, -lift]
      line([[0, -82], [fx * 0.62 + go * 3, (-82 + fy) * 0.5 - lift * 0.35], [fx, fy]], thin)
      line([[fx, fy], [fx + 9, fy]], thin)
    }
    line([[0, -82], [0, -168 + breath]], thin)
    line([[0, -154], le, lh], thin)
    // what it carries hangs from or stands in its right hand
    const held = p.holds?.findLast(([, from]) => s >= from)
    if (held) {
      g.save()
      g.translate(...rh)
      HOLDS[held[0]]?.(t, s - held[1])
      g.restore()
    }
    line([[0, -154], re, rh], thin)
    g.translate(0, -198 + breath)
    g.rotate((p.tilt ?? 0) + Math.sin(t * 1.3) * 0.012)
    path(round(0, 0, 29.5, 29.5, 40, 2), true)
    Object.assign(g, { fillStyle: WHITE, strokeStyle: INK, lineWidth: 2.5 })
    g.fill()
    g.stroke()
    const x = gaze * 7
    const shut = (t + 0.9) % 3.1 < 0.12
    g.fillStyle = INK
    for (const e of [-8, 8]) {
      if (shut) line([[x + e - 3, -4], [x + e + 3, -4]], { w: 2, rough: 0 })
      else {
        g.beginPath()
        g.ellipse(x + e, -4, 1.9, mood === 'startled' ? 3.6 : 2.6, 0, 0, 7)
        g.fill()
      }
    }
    if (mood === 'worried') for (const e of [-1, 1]) line([[x + e * 5, -14], [x + e * 12, -11.5]], { w: 1.8, rough: 0 })
    Object.assign(g, { strokeStyle: INK, lineWidth: 2 })
    g.beginPath()
    if (mood === 'happy') g.arc(x, 4, 7, 0.25, Math.PI - 0.25)
    else if (mood === 'worried') g.arc(x, 15, 6, Math.PI + 0.35, -0.35)
    else if (mood === 'startled') g.ellipse(x, 11, 3, 4, 0, 0, 7)
    else g.moveTo(x - 4, 10), g.lineTo(x + 4, 10)
    g.stroke()
  }, { foot: true })
  /** Things in a hand, drawn round the hand at 0, 0. */
  const HOLDS = {
    keys: (t, s) => {
      g.rotate(Math.sin(s * 9) * 0.5 * Math.exp(-s * 1.6))
      keys(0.42)
    },
    phone: () => {
      g.rotate(-0.12)
      thing([[-10, -40], [12, -40], [12, 2], [-10, 2]], '#2f3a3f', { w: 1.8, rough: 0, wash: 0 })
      thing([[-7, -35], [9, -35], [9, -4], [-7, -4]], '#b9d3da', { w: 0.8, rough: 0, wash: 0 })
    },
    bag: () => {
      line([[-9, 20], [-5, 0], [5, 0], [9, 20]], { w: 2, rough: 0 })
      thing([[-20, 20], [20, 20], [23, 62], [-23, 62]], '#c9a45c', { w: 2, wash: 0.5, rough: 0.6 })
    },
  }

  // ---- things ----
  /** A ring with two keys, its top at 0, 0; about 130 high at z 1. */
  const keys = (z) => {
    g.save()
    g.scale(z, z)
    Object.assign(g, { strokeStyle: INK, lineWidth: 5 })
    g.beginPath()
    g.arc(0, 20, 19, 0, 7)
    g.stroke()
    for (const [turn, color] of [[0.32, '#d2a549'], [-0.22, '#c0c2b8']]) {
      g.save()
      g.translate(0, 36)
      g.rotate(turn)
      const bit = [[-6, 32], [6, 32], [6, 62], [18, 62], [18, 70], [6, 70], [6, 77], [15, 77], [15, 85], [6, 90], [-6, 84]]
      thing(bit, color, { w: 3, rough: 0, wash: 0.4 })
      thing(round(0, 17, 18, 18, 24), color, { w: 3, rough: 0, wash: 0.4 })
      thing(round(0, 10, 5, 5, 14), PAPER, { w: 2.4, rough: 0, wash: 0 })
      g.restore()
    }
    g.restore()
  }
  const KINDS = {
    /** The wall and the floor. Fills the picture. */
    room: (t, p) => {
      const y = p.floor
      g.fillStyle = '#e0cfb4'
      g.fillRect(0, 0, 1280, y)
      washOver(0, 0, 1280, y, 0.5, 2)
      const strip = shape === 'wide' ? 26 : 38
      thing([[-9, y - strip], [1289, y - strip], [1289, y + 2], [-9, y + 2]], '#e4d5bd', { seed: 8, wash: 0.35 })
      thing([[-9, y + 1], [1289, y + 1], [1289, high + 9], [-9, high + 9]], '#6b4e34', { seed: 5, wash: 0.55 })
      const deep = high - y
      for (let i = 0; i < deep / 17; i++) {
        const [a, b, l] = [hash(i + 1) * 1200 - 60, y + 16 + i * 17 + hash(i + 4) * 8, 90 + hash(i + 8) * 330]
        line([[a, b], [a + l, b + 3]], { color: 'rgba(43,30,18,.42)', w: 1.2, seed: i })
      }
    },
    /** A table from its edge down; plain paper over it. Fills the picture. */
    table: (t, p) => {
      KINDS.paper()
      const y = p.floor
      thing([[-9, y + 8], [1289, y - 8], [1289, high + 9], [-9, high + 9]], '#d4c2a2', { seed: 5, wash: 0.3, edge: null })
      for (let i = 0; i < (high - y) / 43; i++) line([[-5, y + 38 + i * 43], [1285, y + 20 + i * 43]], { color: 'rgba(176,120,86,.5)', w: 1.1, seed: i + 2 })
    },
    /** Plain warm paper. */
    paper: () => {
      g.fillStyle = PAPER
      g.fillRect(0, 0, 1280, high)
      washOver(0, 0, 1280, high, 0.13, 4)
    },
    door: (t, p) => inside(t, p, (w, h) => {
      const f = w * 0.082
      const mat = [[w * 0.09, h + 5], [w * 0.9, h + 5], [w * 0.99, h + h * 0.07], [w * 0.02, h + h * 0.07]]
      thing(mat, '#a8702f', { seed: 3, wash: 0.7 })
      for (let i = 0; i < 40; i++) line([[w * (0.1 + 0.78 * hash(i)), h + 9 + hash(i + 3) * h * 0.05], [w * (0.1 + 0.78 * hash(i)) + 3, h + 9 + hash(i + 3) * h * 0.05]], { color: 'rgba(60,35,12,.4)', w: 1.5, rough: 0 })
      thing(box(0, 0, w, h), '#e6d8c0', { seed: 7, wash: 0.3 })
      line([[0, 0], [f, f]], { w: 1.6 })
      line([[w, 0], [w - f, f]], { w: 1.6 })
      thing(box(f, f, w - 2 * f, h - f), '#586773', { seed: 9, wash: 0.55 })
      const inner = w - 2 * f
      for (const [y, k] of [[0.115, 0.39], [0.6, 0.29]]) for (const x of [0.17, 0.585]) thing(box(f + inner * x, h * y, inner * 0.255, h * k), '#536270', { seed: 4 + x * 9, wash: 0.4, w: 1.8 })
      thing(box(f + inner * 0.87, h * 0.515, inner * 0.09, h * 0.135), '#8d6a42', { w: 1.8, seed: 2 })
      thing(round(f + inner * 0.915, h * 0.56, inner * 0.052, inner * 0.052, 24, 3), '#a9793a', { w: 2, rough: 0 })
      g.fillStyle = INK
      g.beginPath()
      g.arc(f + inner * 0.915, h * 0.61, inner * 0.014, 0, 7)
      g.fill()
      g.fillRect(f + inner * 0.908, h * 0.612, inner * 0.014, h * 0.016)
    }),
    /** A coat on its peg: 90 by 250. */
    coat: (t, p) => inside(t, p, (w, h) => {
      g.scale(w / 90, h / 250)
      g.save()
      g.translate(-6, 6)
      g.globalAlpha *= 0.12
      thing([[40, 20], [10, 90], [4, 220], [44, 236], [88, 244], [84, 110], [66, 30]], '#3a2410', { wash: 0, edge: null })
      g.restore()
      thing(round(50, 10, 10, 10, 20), '#6b4d33', { w: 2, rough: 0 })
      thing([[42, 24], [18, 78], [2, 158], [0, 172], [14, 178], [22, 140]], '#9c4a2c', { seed: 4 })
      thing([[46, 18], [34, 62], [14, 150], [10, 224], [50, 228], [54, 120], [58, 40]], '#a9532f', { seed: 6 })
      thing([[50, 16], [62, 34], [74, 90], [84, 170], [88, 244], [42, 242], [46, 150], [48, 60]], '#a9532f', { seed: 9 })
      thing([[46, 16], [56, 14], [74, 58], [66, 72], [54, 38]], '#a14d2c', { seed: 2, w: 2 })
      line([[10, 208], [50, 212]], { w: 1.8 })
      thing([[54, 186], [78, 190], [74, 226], [50, 222]], '#a14d2c', { w: 1.6, seed: 8 })
      line([[60, 80], [66, 150]], { w: 1.2, color: 'rgba(43,30,18,.55)' })
    }),
    /** A small board with one hook, to hang something on: 120 by 60. */
    hook: (t, p) => inside(t, p, (w, h) => {
      g.scale(w / 120, h / 60)
      thing(box(0, 0, 120, 38), '#b08a58', { seed: 5, wash: 0.7 })
      line([[60, 14], [60, 40], [70, 46], [76, 36]], { w: 5, rough: 0 })
      thing(round(60, 13, 6, 6, 16), '#8d6a42', { w: 1.8, rough: 0 })
    }),
    /** Keys: 60 by 130. swing: the second at which they were hung up. */
    keys: (t, p) => inside(t, p, (w, h, s) => {
      const hung = s - (p.swing ?? 0)
      g.translate(w / 2, 0)
      g.rotate(hung > 0 ? Math.sin(hung * 8) * 0.38 * Math.exp(-hung * 1.7) : 0)
      keys(h / 130)
    }),
    /** An alarm clock: 320 by 280. time: [[hours, second], ...], hours as 8.25; between two its hands run. wall: no bells, no feet. */
    clock: (t, p) => inside(t, p, (w, h, s) => {
      g.scale(w / 320, h / 280)
      const [a, b] = [p.time[0], p.time[1] ?? p.time[0]]
      const hours = mix(a[0], b[0], b[1] > a[1] ? smooth((s - a[1]) / (b[1] - a[1])) : 1)
      if (!p.wall) line([[86, 240], [74, 278]], { rough: 0 }), line([[236, 240], [248, 278]], { rough: 0 })
      for (const side of p.wall ? [] : [-1, 1]) {
        g.save()
        g.translate(160 + side * 112, 42)
        g.rotate(side * 0.38)
        thing(round(0, 0, 50, 24, 30, 4), '#b97356', { seed: 2, rough: 0, wash: 0.35 })
        g.restore()
      }
      thing(round(160, 136, 132, 132, 60, 5), '#b97356', { rough: 0, w: 3, wash: 0.35 })
      thing(round(160, 136, 109, 109, 60, 8), '#f6f1e4', { rough: 0, w: 2, wash: 0.1 })
      for (let i = 0; i < 12; i++) {
        const v = (i / 12) * 2 * Math.PI
        line([[160 + Math.sin(v) * 88, 136 - Math.cos(v) * 88], [160 + Math.sin(v) * 98, 136 - Math.cos(v) * 98]], { w: 2, rough: 0 })
      }
      for (const [n, x, y] of [['12', 160, 86], ['3', 230, 147], ['6', 160, 214], ['9', 90, 147]]) write(n, x, y, 32)
      const hand = (turn, long, w, color) => line([[160, 136], [160 + Math.sin(turn * 2 * Math.PI) * long, 136 - Math.cos(turn * 2 * Math.PI) * long]], { w, color, rough: 0 })
      hand(hours / 12, 48, 4.4)
      hand(hours, 78, 3.2)
      hand(Math.floor(t * 5) / 5 / 12, 86, 1.5, '#a5483a')
      g.fillStyle = INK
      g.beginPath()
      g.arc(160, 136, 4, 0, 7)
      g.fill()
    }),
    /** A cup of coffee: 150 by 120, with steam over it. */
    mug: (t, p) => inside(t, p, (w, h) => {
      g.scale(w / 150, h / 120)
      shade(66, 116, 76, 11)
      Object.assign(g, { strokeStyle: INK, lineWidth: 2.2 })
      g.beginPath()
      g.ellipse(121, 54, 25, 29, 0.1, -1.7, 1.9)
      g.stroke()
      thing([[2, 20], [122, 20], [111, 112], [14, 112]], '#e2dccb', { seed: 3, wash: 0.25, rough: 0.6 })
      thing(round(62, 20, 61, 16, 40), '#efe9da', { rough: 0, wash: 0 })
      thing(round(62, 21, 49, 10, 40), '#8f7560', { rough: 0, wash: 0.3, edge: null })
      for (let i = 0; i < 2; i++) {
        const ph = (t * 0.55 + i * 0.5) % 1
        const [x, y] = [50 + i * 24, 2 - ph * 40]
        Object.assign(g, { strokeStyle: `rgba(124,122,108,${0.5 * Math.sin(ph * Math.PI)})`, lineWidth: 2, lineCap: 'round' })
        g.beginPath()
        g.moveTo(x, y)
        g.bezierCurveTo(x - 8, y - 10, x + 8, y - 20, x - 2, y - 32)
        g.stroke()
      }
    }, { foot: true }),
    /** An envelope: 300 by 190. */
    letter: (t, p) => inside(t, p, (w, h) => {
      g.scale(w / 300, h / 190)
      g.save()
      g.translate(6, 8)
      thing(box(0, 0, 300, 190), 'rgba(60,42,26,.12)', { wash: 0, edge: null })
      g.restore()
      thing(box(0, 0, 300, 190), p.color, { seed: 6, wash: 0.25 })
      line([[0, 0], [150, 108], [300, 0]], { w: 2, seed: 2 })
      if (p.stamp) thing(box(244, 14, 40, 46), RUST, { w: 1.6, wash: 0.4 })
    }),
    /** A sheet of paper with a strip of tape, for one sentence to write down. Its words are Parts of their own. */
    note: (t, p) => inside(t, p, (w, h) => {
      g.save()
      g.translate(8, 10)
      thing(box(0, 0, w, h, -10), 'rgba(60,42,26,.10)', { wash: 0, edge: null })
      g.restore()
      thing(box(0, 0, w, h, -10), p.color, { seed: 6, wash: 0.25, w: 2 })
      for (let y = h * 0.28; y < h * 0.95; y += h * 0.145) line([[w * 0.08, y], [w * 0.92, y - 6]], { color: 'rgba(110,130,110,.45)', w: 1.2, seed: y })
      g.translate(w * 0.5, 0)
      g.rotate(-0.03)
      thing(box(-49, -13, 98, 26), '#cbc8b2', { wash: 0.2, edge: null })
    }),
    pen: (t, p) => inside(t, p, (w, h) => {
      line([[w * 0.1, h * 0.94], [w * 0.9, h * 0.06]], { w: w * 0.3 + 4.4, rough: 0 })
      line([[w * 0.1, h * 0.94], [w * 0.9, h * 0.06]], { w: w * 0.3, color: '#7d9594', rough: 0 })
    }),
    figure,
    /** A title in handwriting. `left: true` begins at the left. */
    title: (t, p) => inside(t, p, (w, h) => {
      const { rows, size } = rowsOf(p.text, w, h, p.size / K, HAND, 1.08)
      rows.forEach((r, i) => write(r, p.left ? 0 : w / 2, size * (0.84 + i * 1.08), size, p.color, p.left ? 'left' : 'center'))
    }),
    /** The label with the told words. It takes the width of its words. */
    label: (t, p) => inside(t, p, (w, h) => {
      const { rows, size } = rowsOf(p.text, w - 44, h * 0.72 * 2, p.size / K, LABEL, 1.25)
      const wide = Math.max(...rows.map((r) => g.measureText(r).width)) + size * 1.12
      const deep = size * (0.44 + 1.25 * rows.length)
      Object.assign(g, { fillStyle: 'rgba(249,246,236,.95)', strokeStyle: 'rgba(182,173,155,.6)', lineWidth: 1.5 })
      g.beginPath()
      g.roundRect((w - wide) / 2, (h - deep) / 2, wide, deep, size * 0.24)
      g.fill()
      g.stroke()
      Object.assign(g, { fillStyle: p.color, textAlign: 'center', textBaseline: 'alphabetic' })
      rows.forEach((r, i) => g.fillText(r, w / 2, (h - deep) / 2 + size * (1.18 + i * 1.25)))
    }),
    /** An arrow through its box: `ways` [start, bend, end] as fractions of it. It draws itself in `over` seconds. */
    arrow: (t, p) => inside(t, { ...p, ease: undefined }, (w, h, s) => {
      const k = calm(s / (p.over ?? 0.5))
      const [a, c, b] = (p.ways ?? [[0, 0.5], [0.5, 0.4], [1, 0.5]]).map(([x, y]) => [x * w, y * h])
      const at = (u) => [0, 1].map((v) => (1 - u) ** 2 * a[v] + 2 * (1 - u) * u * c[v] + u * u * b[v])
      line(Array.from({ length: Math.max(2, Math.ceil(k * 26)) }, (_, i) => at(i / 25)), { color: p.color, w: 2.8, rough: 0 })
      if (k < 0.92) return
      const turn = Math.atan2(b[1] - c[1], b[0] - c[0])
      line([[b[0] - Math.cos(turn - 0.52) * 17, b[1] - Math.sin(turn - 0.52) * 17], b, [b[0] - Math.cos(turn + 0.52) * 17, b[1] - Math.sin(turn + 0.52) * 17]], { color: p.color, w: 2.8, rough: 0 })
    }),
    /** A pen line across its box, from `ways` as fractions of it: an underline, a strike. */
    line: (t, p) => inside(t, { ...p, ease: undefined }, (w, h, s) => {
      line((p.ways ?? [[0, 0.5], [1, 0.35]]).map(([x, y]) => [x * w, y * h]), { color: p.color, w: p.thick ?? 3, k: p.over ? calm(s / p.over) : 1 })
    }),
    /** A tick that draws itself in 0.4 s. */
    tick: (t, p) => inside(t, { ...p, ease: undefined }, (w, h, s) => {
      line([[0, h * 0.55], [w * 0.34, h], [w, 0]], { color: p.color, w: Math.max(5, w * 0.09), rough: 0, k: calm(s / 0.4) })
    }),
  }
  const draw = (t, parts) => {
    g.setTransform(scale * K, 0, 0, scale * K, 0, 0)
    g.globalAlpha = 1
    KINDS.paper()
    for (const p of Object.values(parts)) if (p.on && KINDS[p.draw]) KINDS[p.draw](t, p, parts)
  }
  /** Shows ?t= when the page is opened by itself. */
  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)))
  }
  return { page, draw, still, INK, PAPER, RUST, SLATE, SAGE, DUST, ready: Promise.all(faces.map((f) => f.load())) }
})()
