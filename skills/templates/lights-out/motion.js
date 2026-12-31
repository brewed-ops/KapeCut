// The motion helper of this Style: white and grey shapes on a dark old television, one red. Carried over from the television look of
// Stickman Video Director (MIT, see LICENSE.txt), as Parts of a KapeCut Scene. A Scene loads kc-parts.js, then this file.
//
// All places are on a plane 1280 wide: 720 high in 16:9, 2276 in 9:16, 1280 in 1:1. at() turns them into the pixels of a Part.
//
//   const { at } = motion.page()
//   window.renderAt = kcParts([{ id: 'rule', lane: 'type', draw: 'title', text: 'RULE', from: 0, ...at(...), color: motion.WHITE }], motion.draw)
//
// motion.draw draws every Part by its `draw`, in the order of the list, then puts the light of the tube over all of it. Everything comes
// from t alone.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Night Signal', `url("${new URL('fonts/inter-extrabold.woff2', here).href}")`, { weight: '800' })
  document.fonts.add(face)
  const BLACK = '#030506'
  const WHITE = '#ffffff'
  const PALE = '#bac5c8' // the side of a thing that has no light, furniture
  const GREY = '#9aa2a6' // names, frames
  const SLATE = '#56666e'
  const DIM = '#3a4044' // what is far away
  const GLASS = '#141f26'
  const RED = '#f0333f'

  // ---- numbers ----
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k))
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))
  const between = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k)]
  const blend = (a, b, k) => {
    const [x, y] = [a, b].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
    return `rgb(${x.map((v, i) => Math.round(mix(v, y[i], clamp(k))))})`
  }
  /** The number of [[second, number], ...] at s: it goes smoothly from one to the next. A single number stays. */
  const course = (list, s, none = 0) => {
    if (!Array.isArray(list)) return list ?? none
    const next = list.findIndex(([at]) => at > s)
    if (next === 0) return list[0][1]
    if (next < 0) return list.at(-1)[1]
    const [[a, v], [b, w]] = [list[next - 1], list[next]]
    return mix(v, w, smooth((s - a) / (b - a)))
  }

  // ---- the page ----
  let g, W, H, K, scale, shape, fat, sheets
  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    g = c.getContext('2d')
    const sheet = (part) => Object.assign(document.createElement('canvas'), { width: Math.ceil(c.width / part), height: Math.ceil(c.height / part) }).getContext('2d')
    sheets = { clean: sheet(1), one: sheet(1), small: sheet(4), soft: sheet(4) }
    K = W / 1280 // pixels of the film to one of the plane
    shape = H > W * 1.2 ? 'tall' : W > H * 1.2 ? 'wide' : 'square'
    fat = { wide: 1, square: 1.3, tall: 1.7 }[shape] // thin lines, so that they hold on a narrow picture
    /** The box of a Part from three places on the plane, one for each format: [x, y, w, h], and the size of the letters for words. */
    const at = (wide, tall, square) => {
      const [x, y, w, h, size] = { wide, tall, square }[shape]
      return { x: x * K, y: y * K, w: w * K, h: h * K, ...(size && { size: size * K }) }
    }
    /** A way between two boxes that at() gave, from s0 to s1 seconds after the Part's own from. */
    const move = (a, b, s0, s1) => Object.fromEntries(['x', 'y', 'w', 'h'].map((v) => [v, { points: [[s0, a[v]], [s1, b[v], 'smooth']] }]))
    /** Where the told words stand: at the foot, in 9:16 above the picture, clear of what an app lays over it. */
    const told = () => at([110, 610, 1060, 62, 34], [142, 372, 996, 170, 68], [90, 1130, 1100, 84, 50])
    return { at, move, told, shape, wide: shape === 'wide', tall: shape === 'tall' }
  }

  // ---- shapes: a box, a circle, a way of the letters M, L, C, Q and Z, a round limb ----
  const painter = (c, x = 0, y = 0, zoom = 1) => {
    const inside = (f) => {
      c.save()
      c.translate(x, y)
      c.scale(zoom, zoom)
      c.beginPath()
      f()
      c.restore()
    }
    const finish = (fill, stroke, width = 2) => {
      if (fill) (c.fillStyle = fill), c.fill()
      if (stroke) Object.assign(c, { strokeStyle: stroke, lineWidth: width, lineJoin: 'round', lineCap: 'round' }), c.stroke()
    }
    const p = {
      zoom,
      box: (a, b, w, h, r, fill, stroke, width) => inside(() => (c.roundRect(a, b, w, h, Math.min(r, w / 2, h / 2)), finish(fill, stroke, width))),
      dot: (a, b, r, fill, stroke, width) => inside(() => (c.arc(a, b, r, 0, 7), finish(fill, stroke, width))),
      line: (pts, stroke, width) => inside(() => (pts.forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q))), finish(null, stroke, width))),
      poly: (pts, fill, stroke, width) => inside(() => (pts.forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q))), c.closePath(), finish(fill, stroke, width))),
      path: (way, fill, stroke, width) => inside(() => {
        for (const [, letter, rest] of way.matchAll(/([MLCQZ])([^MLCQZ]*)/g)) {
          const n = rest.trim().split(/[\s,]+/).filter(Boolean).map(Number)
          const [name, count] = { M: ['moveTo', 2], L: ['lineTo', 2], C: ['bezierCurveTo', 6], Q: ['quadraticCurveTo', 4], Z: ['closePath', 0] }[letter]
          if (!count) c[name]()
          for (let i = 0; count && i < n.length; i += count) c[name](...n.slice(i, i + count))
        }
        finish(fill, stroke, width)
      }),
      /** Thick and round, with a dark gap around it where it lies on another white shape. */
      limb: (pts, width, fill, gap = 0) => {
        if (gap) p.line(pts, BLACK, width + gap * 2)
        p.line(pts, fill, width)
      },
    }
    return p
  }

  // ---- things ----
  const windowOf = (p, x, y, w, h, frame, lit) => {
    p.box(x - w * 0.07, y + h, w * 1.14, h * 0.12, 1, frame)
    p.box(x, y, w, h, 2, frame)
    const pane = blend(GLASS, '#f4f7f8', lit)
    const [a, b] = [(w - 6 - w * 0.2) / 2, (h - 6 - h * 0.14) / 2]
    for (const i of [0, 1]) for (const j of [0, 1]) p.box(x + w * 0.1 + i * (a + 6), y + h * 0.07 + j * (b + 6), a, b, 0, pane)
  }
  /** A house, 318 by 428: `lit`: 0 to 1, or over time; `far` for one in the background. */
  const house = (p, lit, far) => {
    const [wall, roof, frame, door] = far ? [DIM, '#1b242a', '#5a6165', '#141b20'] : [PALE, SLATE, WHITE, '#23323b']
    const bright = far ? lit * 0.62 : lit
    p.box(214, 0, 30, 60, 1, frame), p.box(208, 0, 42, 8, 1, frame)
    p.box(186, 16, 18, 40, 1, frame), p.box(181, 14, 28, 7, 1, frame)
    p.poly([[36, 31], [282, 31], [318, 125], [0, 125]], roof)
    p.box(16, 124, 287, 304, 0, wall)
    for (const [x, y] of [[48, 133], [188, 133], [188, 273]]) windowOf(p, x, y, 78, 96, frame, bright)
    p.path('M 61 428 L 61 306 C 61 246 153 246 153 306 L 153 428 Z', frame)
    p.path('M 74 294 C 76 256 138 256 140 294 Z', blend(GLASS, '#f4f7f8', bright))
    for (const x of [90, 107, 124]) p.line([[107, 296], [x + (x - 107) * 0.6, 262]], frame, 5)
    p.box(72, 299, 70, 129, 1, door)
    for (const [x, y] of [[80, 310], [111, 310], [80, 352], [111, 352]]) p.box(x, y, 23, y > 320 ? 26 : 32, 2, null, far ? '#1d262c' : '#31434d', 1.6)
    p.dot(135, 362, 4, frame)
    p.box(96, 384, 22, 5, 1, frame)
  }
  const moon = (p) => p.path('M 24 0 C 2 6 -6 30 10 46 C 22 58 42 52 46 38 C 28 44 14 24 24 0 Z', PALE)
  /** A person on a chair, from the side, 116 by 180. */
  const seated = (p) => {
    p.box(0, 32, 23, 118, 9, PALE)
    p.box(4, 129, 88, 20, 7, PALE)
    for (const x of [8, 74]) p.box(x, 140, 7, 30, 3, PALE)
    p.limb([[90, 110], [109, 122], [109, 160]], 20, PALE)
    p.path('M 34 62 C 34 42 63 40 65 60 L 70 92 C 88 94 112 92 112 116 L 111 162 C 111 176 91 176 91 162 L 90 130 L 56 130 C 40 130 34 120 34 104 Z', WHITE)
    p.dot(50, 19, 19, WHITE)
    p.limb([[50, 60], [66, 94], [100, 97]], 11, WHITE, 1.6)
  }
  /** The same person from the front, 184 by 302. */
  const facing = (p) => {
    p.box(12, 61, 161, 150, 24, PALE)
    p.box(0, 139, 34, 117, 14, PALE), p.box(150, 139, 34, 117, 14, PALE)
    p.box(20, 180, 145, 76, 8, PALE)
    for (const x of [21, 153]) p.box(x, 240, 11, 56, 4, PALE)
    p.path('M 38 112 C 38 88 56 78 78 78 L 106 78 C 128 78 146 88 146 112 L 146 180 C 146 196 124 196 124 180 L 124 128 L 121 128 L 121 212 C 140 208 148 222 144 238 L 138 286 C 134 308 108 306 110 284 L 112 250 L 72 250 L 74 284 C 76 306 50 308 46 286 L 40 238 C 36 222 44 208 63 212 L 63 128 L 60 128 L 60 180 C 60 196 38 196 38 180 Z', WHITE)
    p.dot(92, 32, 32, WHITE)
  }
  /** A person who stands, from the side, 84 by 218: `arm` 0 at its side to 1 out in front; `step`: how far a foot is in front, -1 to 1. */
  const standing = (p, arm, step) => {
    const x = 26
    p.limb([[x - 3, 124], [x - 5 - step * 18, 206]], 16, PALE)
    p.limb([[x - 5 - step * 18, 209], [x + 3 - step * 18, 210]], 13, PALE)
    p.limb([[x + 1, 124], [x + 2 + step * 18, 206]], 17, WHITE)
    p.limb([[x + 2 + step * 18, 209], [x + 10 + step * 18, 210]], 14, WHITE)
    p.box(x - 13, 47, 27, 92, 12, WHITE)
    p.dot(x, 20, 20, WHITE)
    const hand = between([x + 15, 118], [x + 56, 84], arm)
    p.limb([[x + 2, 62], between([x + 9, 92], [x + 26, 82], arm), hand], 12.5, WHITE, 1.8)
  }
  /** A fridge, 120 by 236. `open`: 0 to 1. */
  const fridge = (p, open) => {
    p.box(10, 226, 14, 10, 2, SLATE), p.box(96, 226, 14, 10, 2, SLATE)
    p.box(0, 0, 120, 230, 12, PALE)
    if (open > 0.01) {
      p.box(7, 82, 106, 141, 6, '#e9eff0')
      for (const y of [128, 172]) p.box(7, y, 106, 4, 0, PALE)
      p.dot(34, 116, 11, GREY), p.box(66, 98, 16, 30, 4, GREY), p.box(24, 150, 40, 22, 4, GREY)
    }
    const w = mix(120, 34, smooth(open))
    p.path(`M 0 78 L ${w} ${78 - 10 * open} L ${w} ${228 + 10 * open} L 0 228 Z`, WHITE, BLACK, 2)
    p.box(w - 17, 96, 6, 46, 3, SLATE)
    p.box(0, 0, 120, 74, 12, WHITE)
    p.box(103, 26, 6, 34, 3, SLATE)
  }
  const wallWindow = (p) => {
    p.box(8, 0, 72, 66, 3, BLACK, WHITE, 4)
    p.line([[44, 0], [44, 66]], WHITE, 3)
    p.line([[8, 33], [80, 33]], WHITE, 3)
    p.line([[1, 69], [87, 69]], WHITE, 5)
    p.dot(65, 16, 9, WHITE), p.dot(70, 13, 8, BLACK)
    for (const [x, y] of [[21, 13], [32, 23], [65, 53]]) p.dot(x, y, 1.2, GREY)
  }
  const clock = (p, t, part) => {
    p.dot(22, 22, 20, BLACK, WHITE, 2.6)
    for (let i = 0; i < 12; i += 3) p.line([15, 17.5].map((r) => [22 + r * Math.sin((i * Math.PI) / 6), 22 - r * Math.cos((i * Math.PI) / 6)]), GREY, 1.4)
    const minutes = (part.hour ?? 2) * 60 + course(part.minutes, t - part.from)
    for (const [turn, long, w] of [[minutes / 720, 9, 2.8], [minutes / 60, 14, 2]]) p.line([[22, 22], [22 + long * Math.sin(turn * 2 * Math.PI), 22 - long * Math.cos(turn * 2 * Math.PI)]], WHITE, w)
  }
  /** A lamp on a foot, 150 by 250. lit: how bright. */
  const lamp = (p, c, lit) => {
    if (lit > 0.01) {
      c.save()
      c.globalAlpha *= lit
      p.poly([[42, 54], [108, 54], [190, 246], [-40, 246]], 'rgba(186,197,200,.13)')
      c.restore()
    }
    p.line([[75, 50], [75, 240]], GREY, 5)
    p.box(44, 238, 62, 8, 4, GREY)
    p.path('M 52 0 L 98 0 L 116 54 L 34 54 Z', blend(SLATE, WHITE, lit))
  }
  /** A candle, 60 by 200. */
  const candle = (p, t, burns) => {
    if (burns) {
      const [lean, tall] = [Math.sin(t * 9) * 3 + Math.sin(t * 23) * 1.4, 1 + Math.sin(t * 13) * 0.05]
      const top = 46 - 42 * tall
      p.path(`M 30 52 C 8 46 16 26 ${30 + lean} ${top} C 42 24 50 46 30 52 Z`, WHITE)
      p.path(`M 30 49 C 22 45 25 34 ${30 + lean * 0.4} ${top + 20} C 37 34 38 45 30 49 Z`, PALE)
    }
    p.line([[30, 62], [30, 48]], GREY, 3)
    p.path('M 11 72 C 11 60 49 60 49 72 L 49 176 L 11 176 Z', WHITE)
    p.path('M 34 64 C 46 64 49 66 49 72 L 49 176 L 40 176 L 40 96 C 40 84 33 88 34 76 Z', PALE)
    p.dot(68, 180, 10, null, GREY, 5)
    p.path('M -10 174 L 70 174 L 58 192 L 2 192 Z', GREY)
    p.box(8, 188, 44, 6, 3, SLATE)
  }
  /** A hand torch, seen from above, 96 by 34, its light to the left foot of the box. */
  const torch = (p) => {
    p.box(34, 7, 62, 20, 6, WHITE)
    p.path('M 0 0 L 22 0 L 38 7 L 38 27 L 22 34 L 0 34 Z', PALE)
    p.box(56, 4, 15, 6, 3, SLATE)
  }
  const sofa = (p) => {
    p.box(10, 0, 100, 40, 9, SLATE)
    p.box(4, 30, 112, 30, 7, PALE)
    p.box(0, 18, 18, 44, 7, WHITE), p.box(102, 18, 18, 44, 7, WHITE)
  }
  const doorOf = (p) => {
    p.box(0, 0, 10, 72, 2, PALE)
    p.box(10, 2, 46, 68, 4, null, PALE, 3)
  }

  // ---- how a Part is put on the screen ----
  /** A thing that is drawn w wide on 0, 0 of its own plane. Its height follows. */
  const thing = (wide, make) => (t, p) => make(painter(g, p.x / K, p.y / K, p.w / K / wide), t, p)
  const now = (v, t, p, none) => course(v, t - p.from, none)
  /** A light that goes on or off as a tube does: with a short flutter. steps: [[second, 0 or 1], ...]. */
  const flutter = (steps, s, none) => {
    if (!Array.isArray(steps)) return steps ?? none
    let v = steps[0][1]
    for (const [at, to] of steps.slice(1)) {
      if (s < at) break
      const k = s - at
      v = k < 0.05 ? to : k < 0.1 ? 1 - to : k < 0.15 ? mix(1 - to, to, 0.7) : k < 0.19 ? mix(1 - to, to, 0.3) : to
    }
    return v
  }
  const write = (t, p) => {
    const [x, y, w, h] = [p.x / K, p.y / K, p.w / K, p.h / K]
    let size = p.size / K
    let rows
    for (; ; size *= 0.96) {
      g.font = `800 ${size}px 'Night Signal'`
      g.letterSpacing = `${-size * 0.012}px`
      rows = p.text.toUpperCase().split('\n').flatMap((given) => {
        const rows = ['']
        for (const word of given.split(/\s+/).filter(Boolean)) {
          const longer = rows.at(-1) ? `${rows.at(-1)} ${word}` : word
          if (rows.at(-1) && g.measureText(longer).width > w) rows.push(word)
          else rows[rows.length - 1] = longer
        }
        return rows
      })
      if (size < 8 || (rows.length * size * 1.18 <= h * 1.1 && rows.every((r) => g.measureText(r).width <= w * 1.01))) break
    }
    Object.assign(g, { fillStyle: p.color, textBaseline: 'alphabetic', textAlign: p.left ? 'left' : p.right ? 'right' : 'center' })
    const top = p.top ? y : y + (h - rows.length * size * 1.18) / 2
    rows.forEach((row, i) => {
      const long = g.measureText(row).width
      const from = p.left ? x : p.right ? x + w : x + w / 2
      const left = p.left ? x : p.right ? x + w - long : x + (w - long) / 2
      g.save()
      if (p.opens) {
        // it is uncovered from its left
        g.beginPath()
        g.rect(left - 4, 0, (long + 8) * clamp((t - p.from) / p.opens), H / K)
        g.clip()
      }
      g.fillText(row, from, top + size * (0.94 + i * 1.18))
      g.restore()
    })
    g.letterSpacing = '0px'
  }

  const KINDS = {
    title: write,
    /** Small grey names. */
    name: write,
    told: write,
    house: thing(318, (p, t, part) => house(p, flutter(part.lit, t - part.from, 0), part.far)),
    moon: thing(48, moon),
    seated: thing(116, seated),
    facing: thing(184, facing),
    standing: thing(84, (p, t, part) => standing(p, now(part.arm, t, part, 0), now(part.step, t, part, 0))),
    fridge: thing(120, (p, t, part) => fridge(p, now(part.open, t, part, 0))),
    window: thing(88, wallWindow),
    clock: thing(44, clock),
    lamp: thing(150, (p, t, part) => lamp(p, g, flutter(part.lit, t - part.from, 1))),
    candle: thing(60, (p, t, part) => candle(p, t, t - part.from < (part.out ?? 99))),
    torch: thing(96, torch),
    sofa: thing(120, sofa),
    door: thing(56, doorOf),
    /** The floor: a thin line and a fainter one under it. */
    ground: (t, p) => {
      const q = painter(g, p.x / K, p.y / K)
      q.line([[0, 0], [p.w / K, 0]], '#50595d', 1.6 * fat)
      q.line([[p.w / K * 0.04, 9 * fat], [p.w / K * 0.96, 9 * fat]], '#1b2022', 1.4 * fat)
    },
    stars: (t, p) => {
      for (let i = 0; i < 9; i++) {
        g.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(t * 0.8 + i * 2))
        painter(g).dot((p.x + p.w * hash(i)) / K, (p.y + p.h * hash(i + 20)) / K, 1.3 * fat, GREY)
      }
      g.globalAlpha = 1
    },
    /** A thin line across its box: `ways` as fractions of it; it draws itself in `over` seconds; `arrow` gives it a head. */
    line: (t, p) => {
      const pts = (p.ways ?? [[0, 0.5], [1, 0.5]]).map(([x, y]) => [(p.x + x * p.w) / K, (p.y + y * p.h) / K])
      const k = p.over ? smooth((t - p.from) / p.over) : 1
      if (k <= 0) return
      const [a, b] = [pts[0], between(pts[0], pts.at(-1), k)]
      const q = painter(g)
      q.line([a, b], p.color, (p.thick ?? 3) * fat)
      if (!p.arrow || k < 0.9) return
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
      q.line([[b[0] + Math.cos(angle + 2.5) * 13 * fat, b[1] + Math.sin(angle + 2.5) * 13 * fat], b, [b[0] + Math.cos(angle - 2.5) * 13 * fat, b[1] + Math.sin(angle - 2.5) * 13 * fat]], p.color, (p.thick ?? 3) * fat)
    },
    /** NO: a red ring that draws itself, then its bar. */
    no: (t, p) => {
      const s = t - p.from
      const [x, y, r] = [(p.x + p.w / 2) / K, (p.y + p.h / 2) / K, (p.w / 2) / K]
      const [ring, bar] = [smooth(s / 0.32), smooth((s - 0.3) / 0.16)]
      Object.assign(g, { strokeStyle: p.color, lineWidth: r * 0.1, lineCap: 'round' })
      g.beginPath()
      g.arc(x, y, r * 0.95, -2.3, -2.3 + ring * 2 * Math.PI)
      g.stroke()
      if (bar > 0) painter(g).line([[x - r * 0.67, y - r * 0.67], [mix(x - r * 0.67, x + r * 0.67, bar), mix(y - r * 0.67, y + r * 0.67, bar)]], p.color, r * 0.1)
    },
    /** A picture in the picture: a thin round frame. `cam`: its name; `clock`: [hours, minutes, seconds] it began at; `corners` around it. */
    frame: (t, p) => {
      const [x, y, w, h] = [p.x / K, p.y / K, p.w / K, p.h / K]
      const q = painter(g, x, y)
      if (p.filled !== false) q.box(0, 0, w, h, 14 * fat, BLACK)
      q.box(0, 0, w, h, 14 * fat, null, GREY, 2 * fat)
      if (!p.cam) return
      const size = 13 * fat
      Object.assign(g, { font: `800 ${size}px 'Night Signal'`, textBaseline: 'middle', fillStyle: WHITE, textAlign: 'left' })
      if ((t * 1.1) % 1 < 0.62) q.dot(26 * fat, 21 * fat, 4.6 * fat, RED)
      g.fillText('REC', x + 40 * fat, y + 22 * fat)
      g.fillStyle = GREY
      g.fillText(p.cam.toUpperCase(), x + 22 * fat, y + h - 19 * fat)
      const [a, b, c] = p.clock ?? [2, 0, 0]
      const s = a * 3600 + b * 60 + c + Math.floor(t)
      g.textAlign = 'right'
      g.fillText([s / 3600, (s / 60) % 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':'), x + w - 22 * fat, y + h - 19 * fat)
    },
    /** A cone of light or of sight, its tip at the middle of the upper side of its box; it opens in `over` seconds. */
    cone: (t, p) => {
      const k = p.over ? smooth((t - p.from) / p.over) : 1
      const [x, y, w, h] = [p.x / K, p.y / K, p.w / K, p.h / K]
      if (k <= 0) return
      g.globalAlpha = 0.2 * (p.opacity ?? 1)
      painter(g).poly([[x + w / 2, y], [x + w / 2 + (w / 2) * k, y + h], [x + w / 2 - (w / 2) * k, y + h]], p.color)
      g.globalAlpha = 0.75 * (p.opacity ?? 1)
      painter(g).poly([[x + w / 2, y], [x + w / 2 + (w / 2) * k, y + h], [x + w / 2 - (w / 2) * k, y + h]], null, p.color, 1.5 * fat)
      g.globalAlpha = 1
    },
  }

  // ---- the tube: soft white, blue at the left of a shape and red at its right, thin rows, darker corners ----
  const tube = (t) => {
    const c = g.canvas
    const { clean, one, small, soft } = sheets
    const px = K * scale // pixels to one of the plane
    clean.globalCompositeOperation = 'copy'
    clean.drawImage(c, 0, 0)
    // the light that spills over dark places, at a quarter of the size
    Object.assign(small, { globalCompositeOperation: 'copy', filter: 'none', imageSmoothingQuality: 'high' })
    small.drawImage(c, 0, 0, small.canvas.width, small.canvas.height)
    soft.globalCompositeOperation = 'copy'
    soft.filter = 'none'
    soft.globalAlpha = 1
    soft.drawImage(small.canvas, 0, 0)
    for (const [r, a] of [[4.5, 0.5], [17, 0.5]]) {
      Object.assign(soft, { globalCompositeOperation: r < 5 ? 'copy' : 'lighter', filter: `blur(${(r * fat * px) / 4}px)`, globalAlpha: a })
      soft.drawImage(small.canvas, 0, 0)
    }
    // two Frames after a cut the picture is not quite in its place
    const jump = t < 1 / 30 ? 4 : t < 2 / 30 ? -2 : 0
    g.setTransform(1, 0, 0, 1, 0, 0)
    Object.assign(g, { globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: '#000' })
    g.fillRect(0, 0, c.width, c.height)
    g.globalCompositeOperation = 'lighter'
    for (const [color, off] of [['#ff0000', 1], ['#00ff00', 0], ['#0000ff', -1]]) {
      Object.assign(one, { globalCompositeOperation: 'copy', globalAlpha: 1 })
      one.drawImage(clean.canvas, 0, 0)
      Object.assign(one, { globalCompositeOperation: 'multiply', fillStyle: color })
      one.fillRect(0, 0, c.width, c.height)
      g.drawImage(one.canvas, (off * 1.1 * Math.min(fat, 1.4) + jump) * px, 0)
    }
    Object.assign(g, { globalCompositeOperation: 'screen', globalAlpha: 0.42 })
    g.drawImage(soft.canvas, 0, 0, c.width, c.height)
    // thin rows, the same at every size of the picture
    Object.assign(g, { globalCompositeOperation: 'multiply', globalAlpha: 1, fillStyle: 'rgb(238,238,238)' })
    const row = Math.max(2, Math.round(2 * fat * px))
    g.beginPath()
    for (let y = 0; y < c.height; y += row) g.rect(0, y, c.width, Math.max(1, Math.round(row / 2)))
    g.fill()
    const dark = g.createRadialGradient(c.width / 2, c.height / 2, 0, c.width / 2, c.height / 2, Math.hypot(c.width, c.height) / 2)
    dark.addColorStop(0, '#ffffff')
    dark.addColorStop(0.55, '#f4f4f4')
    dark.addColorStop(1, '#c4c4c4')
    g.fillStyle = dark
    g.fillRect(0, 0, c.width, c.height)
    // the round glass
    g.globalCompositeOperation = 'source-over'
    const r = 26 * fat * px
    g.beginPath()
    g.rect(0, 0, c.width, c.height)
    g.roundRect(px, px, c.width - 2 * px, c.height - 2 * px, r)
    g.fillStyle = '#000'
    g.fill('evenodd')
    g.beginPath()
    g.roundRect(1.5 * px, 1.5 * px, c.width - 3 * px, c.height - 3 * px, r)
    Object.assign(g, { strokeStyle: '#1a1e20', lineWidth: 1.4 * px })
    g.stroke()
  }
  const draw = (t, parts) => {
    g.setTransform(scale * K, 0, 0, scale * K, 0, 0)
    Object.assign(g, { globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: BLACK })
    g.fillRect(0, 0, 1280, H / K)
    for (const p of Object.values(parts)) {
      if (!p.on || !KINDS[p.draw]) continue
      g.save()
      g.globalAlpha = p.opacity ?? 1
      if (p.turn) g.translate((p.x + p.w / 2) / K, (p.y + p.h / 2) / K), g.rotate((p.turn * Math.PI) / 180), g.translate(-(p.x + p.w / 2) / K, -(p.y + p.h / 2) / K)
      KINDS[p.draw](t, p)
      g.restore()
    }
    tube(t)
  }
  /** Shows ?t= when the page is opened by itself. */
  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)))
  }
  return { page, draw, still, WHITE, PALE, GREY, SLATE, DIM, RED, ready: face.load() }
})()
