// The motion helper of this Style: a small theatre of real pixels, 320 by 180 of them. Carried over from the pixel theatre of
// Stickman Video Director (MIT, see LICENSE.txt), as Parts of a KapeCut Scene. A Scene loads kc-parts.js, then this file.
//
// Everything is drawn on ONE small grid and then made larger without smoothing: 320 x 180 in 16:9, 180 x 320 in 9:16, 216 x 216 in 1:1.
// All places are whole pixels of that grid. at() turns them into the pixels of a Part.
//
//   const { at } = motion.page()
//   window.renderAt = kcParts([{ id: 'hall', lane: 'layout', draw: 'hall', label: 'hall', from: 0, ...at([0, 0, 320, 180], ...) }], motion.draw)
//
// motion.draw draws every Part by its `draw`, in the order of the list. Everything comes from t alone.
const motion = (() => {
  const INK = '#080e1c'
  const CREAM = '#fff0cc'
  const TEAL = '#71c4c0'
  const GOLD = '#ecb45a'
  const RED = '#a64a3c'
  const CORAL = '#ba6558'
  const SAND = '#e0c38d'
  const VIOLET = '#b29bc3'
  const WHITE = '#ffffff'
  const FAR = '#c7cbd2' // the arm and leg on the far side
  const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
  // the letters: seven rows each
  const LETTERS = {
    "A": '01110 10001 10001 11111 10001 10001 10001',
    "B": '11110 10001 10001 11110 10001 10001 11110',
    "C": '01111 10000 10000 10000 10000 10000 01111',
    "D": '11110 10001 10001 10001 10001 10001 11110',
    "E": '11111 10000 10000 11110 10000 10000 11111',
    "F": '11111 10000 10000 11110 10000 10000 10000',
    "G": '01111 10000 10000 10111 10001 10001 01111',
    "H": '10001 10001 10001 11111 10001 10001 10001',
    "I": '111 010 010 010 010 010 111',
    "J": '00111 00010 00010 00010 10010 10010 01100',
    "K": '10001 10010 10100 11000 10100 10010 10001',
    "L": '10000 10000 10000 10000 10000 10000 11111',
    "M": '10001 11011 10101 10101 10001 10001 10001',
    "N": '10001 11001 10101 10011 10001 10001 10001',
    "O": '01110 10001 10001 10001 10001 10001 01110',
    "P": '11110 10001 10001 11110 10000 10000 10000',
    "Q": '01110 10001 10001 10001 10101 10010 01101',
    "R": '11110 10001 10001 11110 10100 10010 10001',
    "S": '01111 10000 10000 01110 00001 00001 11110',
    "T": '11111 00100 00100 00100 00100 00100 00100',
    "U": '10001 10001 10001 10001 10001 10001 01110',
    "V": '10001 10001 10001 10001 10001 01010 00100',
    "W": '10001 10001 10001 10101 10101 11011 10001',
    "X": '10001 10001 01010 00100 01010 10001 10001',
    "Y": '10001 10001 01010 00100 00100 00100 00100',
    "Z": '11111 00001 00010 00100 01000 10000 11111',
    "0": '01110 10001 10011 10101 11001 10001 01110',
    "1": '010 110 010 010 010 010 111',
    "2": '01110 10001 00001 00010 00100 01000 11111',
    "3": '11110 00001 00001 01110 00001 00001 11110',
    "4": '00010 00110 01010 10010 11111 00010 00010',
    "5": '11111 10000 10000 11110 00001 00001 11110',
    "6": '01110 10000 10000 11110 10001 10001 01110',
    "7": '11111 00001 00010 00100 01000 01000 01000',
    "8": '01110 10001 10001 01110 10001 10001 01110',
    "9": '01110 10001 10001 01111 00001 00001 01110',
    ":": '0 1 1 0 1 1 0',
    "/": '00001 00010 00010 00100 01000 01000 10000',
    " ": '000 000 000 000 000 000 000',
    "+": '00000 00100 00100 11111 00100 00100 00000',
    "'": '1 1 0 0 0 0 0',
    "?": '01110 10001 00001 00010 00100 00000 00100',
    ".": '0 0 0 0 0 0 1',
    ",": '00 00 00 00 00 01 10',
    "!": '1 1 1 1 1 0 1',
    "-": '000 000 000 111 000 000 000',
    ">": '1000 0100 0010 0001 0010 0100 1000',
    "<": '0001 0010 0100 1000 0100 0010 0001',
    "=": '0000 0000 1111 0000 1111 0000 0000',
    "\"": '101 101 000 000 000 000 000',
    ";": '00 01 00 00 01 01 10',
    "(": '01 10 10 10 10 10 01',
    ")": '10 01 01 01 01 01 10',
  }

  // ---- numbers ----
  const { round, floor, sin, cos, abs, hypot, PI } = Math
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k))
  const hash = (n) => ((n = sin(n * 127.1 + 311.7) * 43758.5453), n - floor(n))
  /** The value of [[second, value], ...] at s: numbers go smoothly from one to the next, words change at once. */
  const course = (list, s, none) => {
    if (!Array.isArray(list)) return list ?? none
    const next = list.findIndex(([at]) => at > s)
    if (next === 0) return list[0][1]
    if (next < 0) return list.at(-1)[1]
    const [[a, v], [b, w]] = [list[next - 1], list[next]]
    return typeof v === 'number' ? mix(v, w, smooth((s - a) / (b - a))) : v
  }

  // ---- the grid ----
  const colours = {}
  const rgb = (c) => (colours[c] ??= (255 << 24) | (parseInt(c.slice(5, 7), 16) << 16) | (parseInt(c.slice(3, 5), 16) << 8) | parseInt(c.slice(1, 3), 16))
  const sheet = (w, h) => ({ w, h, px: new Int32Array(w * h) })
  let on // the sheet that is drawn on
  let out, small, image, stage, layer, W, H, K, shape
  const dot = (x, y, c) => {
    if ((x = round(x)) >= 0 && x < on.w && (y = round(y)) >= 0 && y < on.h) on.px[y * on.w + x] = rgb(c)
  }
  /** Fills from x, y to x + w, y + h (not the last ones). */
  const box = (x, y, w, h, c) => {
    ;[x, y, w, h] = [x, y, w, h].map(round)
    const v = rgb(c)
    for (let b = Math.max(0, y); b < Math.min(on.h, y + h); b++) on.px.fill(v, b * on.w + clamp(x, 0, on.w), b * on.w + clamp(x + w, 0, on.w))
  }
  const framed = (x, y, w, h, c, edge = INK) => (box(x, y, w, h, edge), box(x + 1, y + 1, w - 2, h - 2, c))
  /** A line of single pixels: a stair, never a smooth bar. */
  const line = (x0, y0, x1, y1, c) => {
    ;[x0, y0, x1, y1] = [x0, y0, x1, y1].map(round)
    const [dx, dy, sx, sy] = [abs(x1 - x0), -abs(y1 - y0), x0 < x1 ? 1 : -1, y0 < y1 ? 1 : -1]
    for (let e = dx + dy; ; ) {
      dot(x0, y0, c)
      if (x0 === x1 && y0 === y1) return
      const d = 2 * e
      if (d >= dy) (e += dy), (x0 += sx)
      if (d <= dx) (e += dx), (y0 += sy)
    }
  }
  const lines = (pts, c) => pts.slice(1).forEach((p, i) => line(...pts[i], ...p, c))
  const oval = (cx, cy, rx, ry, c) => {
    for (let y = -round(ry); y <= round(ry); y++) {
      const half = round(rx * Math.sqrt(Math.max(0, 1 - (y / (ry + 0.4)) ** 2)))
      box(round(cx) - half, round(cy) + y, half * 2 + 1, 1, c)
    }
  }
  const shapeOf = (pts, c) => {
    const [a, b] = [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))]
    for (let y = Math.max(0, round(a)); y < Math.min(on.h, round(b)); y++) {
      const cuts = pts.flatMap(([x0, y0], i) => {
        const [x1, y1] = pts[(i + 1) % pts.length]
        return y0 <= y + 0.5 !== y1 <= y + 0.5 ? [x0 + ((y + 0.5 - y0) / (y1 - y0)) * (x1 - x0)] : []
      }).sort((p, q) => p - q)
      for (let i = 0; i + 1 < cuts.length; i += 2) box(round(cuts[i]), y, Math.max(1, round(cuts[i + 1]) - round(cuts[i])), 1, c)
    }
  }
  /** One colour turns into another down the picture, by the pattern of an old screen. */
  const fade = (x, y, w, h, top, foot) => {
    const [a, b] = [top, foot].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
    for (let yy = Math.max(0, y); yy < Math.min(on.h, y + h); yy++) {
      const k = (yy - y) / Math.max(1, h - 1)
      const four = [0, 1, 2, 3].map((i) => {
        const d = (BAYER[yy & 3][i] / 16 - 0.5) * 12
        const [r, g, u] = a.map((v, n) => clamp(round(mix(v, b[n], k) + d), 0, 255))
        return (255 << 24) | (u << 16) | (g << 8) | r
      })
      for (let xx = Math.max(0, x); xx < Math.min(on.w, x + w); xx++) on.px[yy * on.w + xx] = four[xx & 3]
    }
  }
  const glyph = (c) => (LETTERS[c] ?? LETTERS['?']).split(' ')
  const long = (text) => [...text].reduce((n, c) => n + glyph(c)[0].length + 1, -1)
  const print = (text, x, y, c, shadow = true) => {
    if (shadow) print(text, x + 1, y + 1, INK, false)
    ;[x, y] = [round(x), round(y)]
    for (const letter of text) {
      const rows = glyph(letter)
      rows.forEach((row, b) => [...row].forEach((bit, a) => bit === '1' && dot(x + a, y + b, c)))
      x += rows[0].length + 1
    }
  }

  // ---- the page ----
  const page = () => {
    const c = document.getElementById('c')
    const [w, h] = [c.width, c.height]
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    const scale = asked > 0 ? asked : 1
    c.width = 2 * round((w * scale) / 2)
    c.height = 2 * round((h * scale) / 2)
    shape = h > w * 1.2 ? 'tall' : w > h * 1.2 ? 'wide' : 'square'
    ;[W, H] = { wide: [320, 180], tall: [180, 320], square: [216, 216] }[shape]
    K = w / W // pixels of the film to one of the grid
    out = c.getContext('2d')
    small = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d')
    image = small.createImageData(W, H)
    stage = sheet(W, H)
    layer = sheet(W, H)
    /** The box of a Part from three places on the grid, one for each format: [x, y, w, h]. */
    const at = (wide, tall, square) => {
      const [x, y, w, h] = { wide, tall, square }[shape]
      return { x: x * K, y: y * K, w: w * K, h: h * K }
    }
    /** A way between two boxes that at() gave, from s0 to s1 seconds after the Part's own from. */
    const move = (a, b, s0, s1, ease = 'even') => Object.fromEntries(['x', 'y', 'w', 'h'].map((v) => [v, { points: [[s0, a[v]], [s1, b[v], ease]] }]))
    const all = () => at([0, 0, 320, 180], [0, 0, 180, 320], [0, 0, 216, 216])
    /** Where the told words stand: at the foot, in 9:16 above the picture, clear of what an app lays over it. */
    const told = () => at([14, 163, 292, 11], [20, 58, 140, 24], [10, 192, 196, 20])
    /** One of three values, for each format. */
    const pick = (wide, tall, square) => ({ wide, tall, square })[shape]
    return { at, move, pick, all, told, shape }
  }

  // ---- the figure ----
  /** Elbow or knee: two bones of fixed length. A hand that is too far away stays at the end of the arm. */
  const joint = (a, b, p, q, bend) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    const d = clamp(hypot(dx, dy), 0.01, p + q - 0.01)
    const along = (p * p - q * q + d * d) / (2 * d)
    const high = Math.sqrt(Math.max(0, p * p - along * along))
    const [ux, uy] = [dx / hypot(dx, dy), dy / hypot(dx, dy)]
    return [[a[0] + along * ux - bend * high * uy, a[1] + along * uy + bend * high * ux], [a[0] + ux * d, a[1] + uy * d]]
  }
  // where the hands are, from the shoulder: the near one, the far one
  const HANDS = {
    idle: [[-2, 14.4], [2, 14.4]],
    reach: [[-3, 13.8], [13.7, 3]],
    show: [[-3, 13.8], [10, 9]],
    shield: [[-6, 11], [8, -5]],
    shrug: [[-10, 6], [10, 6]],
    map: [[6, 10], [12, 4]],
    sad: [[-2, 14.4], [5, 12.5]],
    point: [[-3, 14], [13, -3]],
    hip: [[-4, 8], [12, 6]],
    stir: [[-2, 14], [13.5, 4]],
    lap: [[2.2, 11.2], [4.8, 11.4]],
  }
  const limb = (pts, far) => {
    lines(pts.map(([x, y]) => [round(x) + 1, round(y)]), '#0c101c')
    lines(pts, far ? FAR : WHITE)
  }
  /** The figure on x, foot: `act` one of HANDS, `mood`, `look` 1 to the right, `steps` how far its walk is, `lean`. Gives its places. */
  const figure = (x, foot, { act = 'idle', before, k = 1, mood = 'neutral', look = 1, steps, lean = 0, blink, bag, seated }) => {
    let hip = [x, foot - 17.85]
    let feet = [[x - 2, foot], [x + 2, foot]]
    if (steps !== undefined) {
      hip = [x, foot - 15.6 - abs(cos(steps)) * 0.8]
      feet = [steps, steps + PI].map((a) => [x + sin(a) * 4.8, foot - Math.max(0, -cos(a) * -1) * 2.8])
    }
    if (seated) (hip = [x, foot - 13]), (feet = [[x + 7 * look, foot], [x + 10 * look, foot]])
    const shoulder = [hip[0] + 12 * sin(lean), hip[1] - 12 * cos(lean)]
    const head = [shoulder[0] + 8 * sin(lean), shoulder[1] - 8 * cos(lean)]
    const [a, b] = [HANDS[before ?? act] ?? HANDS.idle, HANDS[act] ?? HANDS.idle]
    const arms = [0, 1].map((i) => {
      const to = [shoulder[0] + mix(a[i][0], b[i][0], k) * look, shoulder[1] + mix(a[i][1], b[i][1], k)]
      return [shoulder, ...joint(shoulder, to, 7.3, 7.3, i ? -look : look)]
    })
    for (const i of [1, 0]) {
      const forward = steps !== undefined || seated
      const [knee, end] = joint(hip, feet[i], 9, 9, forward ? -look : feet[i][0] < hip[0] ? 1 : -1)
      limb([hip, knee, end], i)
      box(round(end[0]) - 2, round(end[1]), 5, 1, i ? FAR : WHITE)
    }
    limb([hip, shoulder, [head[0], head[1] + 4]])
    for (const i of [1, 0]) limb(arms[i], i)
    const [hx, hy] = head.map(round)
    oval(hx, hy, 5, 5, INK)
    oval(hx, hy, 4, 4, WHITE)
    for (const e of [-2, 2]) {
      box(hx + e - 1, hy, 3, 1, INK)
      if (!blink) dot(hx + e + look, hy + 1, INK)
    }
    if (mood === 'shock') box(hx, hy + 3, 2, 2, INK)
    else if (mood === 'happy') lines([[hx - 2, hy + 2], [hx - 1, hy + 3], [hx + 1, hy + 3], [hx + 2, hy + 2]], INK)
    else if (mood === 'sad') {
      line(hx - 3, hy - 1, hx - 1, hy - 2, INK), line(hx + 1, hy - 2, hx + 3, hy - 1, INK)
      lines([[hx - 2, hy + 3], [hx - 1, hy + 2], [hx + 1, hy + 2], [hx + 2, hy + 3]], INK)
    } else box(hx - 1, hy + 3, 4, 1, INK)
    if (bag) {
      line(shoulder[0] - look, shoulder[1] + 1, hip[0] + look * 3, hip[1] + 2, '#a4703a')
      const bx = round(hip[0]) + (look > 0 ? 2 : -8)
      framed(bx, round(hip[1]) + 1, 7, 6, GOLD)
      box(bx + 1, round(hip[1]) + 3, 5, 1, '#6d4a2a')
    }
    return { hip, shoulder, head, hand: arms[1][2], near: arms[0][2] }
  }

  // ---- things ----
  const steam = (x, y, t, c = SAND) => {
    for (let i = 0; i < 3; i++) {
      const up = (t * 0.55 + i * 0.37) % 1
      const at = [x - 6 + i * 6, y - floor(up * 11)]
      lines([[at[0], at[1]], [at[0] + 1, at[1] - 2], [at[0] + 2, at[1] - 4]], c)
    }
  }
  const bowl = (x, y, t, full) => {
    // 34 wide, x its middle, y its foot
    oval(x, y - 16, 16, 4, INK)
    shapeOf([[x - 16, y - 16], [x + 17, y - 16], [x + 11, y], [x - 10, y]], RED)
    oval(x, y - 14, 14, 4, '#fde59f')
    lines([[x - 9, y - 13], [x - 5, y - 11], [x + 5, y - 11], [x + 10, y - 13]], '#c99b52')
    lines([[x + 4, y - 16], [x + 8, y - 15], [x + 10, y - 14]], '#7d9a55')
    box(x - 12, y - 9, 25, 2, '#f0cf96')
    if (full) steam(x, y - 24, t)
  }
  const cup = (x, y, t) => {
    // the small bowl on the counter
    oval(x, y - 7, 8, 3, INK)
    shapeOf([[x - 8, y - 6], [x + 9, y - 6], [x + 6, y], [x - 5, y]], RED)
    oval(x, y - 7, 7, 2, '#fde59f')
    lines([[x + 1, y - 8], [x + 4, y - 7]], '#7d9a55')
    line(x - 6, y - 5, x + 6, y - 5, '#f0cf96')
    steam(x + 3, y - 14, t * 0.7)
  }
  /** Its foot on x, y; it falls to a side by `turn` degrees around its top. */
  const umbrella = (x, y, turn = 0) => {
    const a = (turn * PI) / 180
    const top = [x, y - 41]
    const p = (dx, dy) => [top[0] + dx, top[1] + dy]
    const foot = [top[0] - sin(a) * 41, top[1] + cos(a) * 41]
    for (const i of [0, 1]) line(top[0] + i, top[1] + 6, foot[0] + i, foot[1], '#efd6a2')
    shapeOf([p(0, 0), p(-10, 4), p(-20, 12), p(20, 12), p(11, 4)], CORAL)
    shapeOf([p(0, -1), p(-6, 4), p(-9, 11), p(10, 11), p(6, 4)], '#efd29e')
  }
  const island = (x, y) => shapeOf([[x, y], [x + 9, y - 8], [x + 32, y - 7], [x + 51, y]], SAND)
  const tower = (x, y) => {
    framed(x - 14, y - 30, 29, 30, '#708197', '#263045')
    box(x - 14, y - 1, 29, 1, '#708197')
    for (let i = 0; i < 9; i++) box(x - 10 + (i % 3) * 8, y - 24 + floor(i / 3) * 8, 4, 4, '#eccc89')
    box(x - 3, y - 4, 7, 4, '#263045')
  }
  const gull = (x, y, t, stands) => {
    if (stands) {
      oval(x, y - 6, 4, 2, '#d9dac6')
      oval(x + 5, y - 9, 2, 2, '#ecebd6')
      dot(x + 6, y - 9, INK), box(x + 8, y - 8, 2, 1, '#e59a4c')
      line(x - 7, y - 7, x - 4, y - 5, '#d9dac6')
      line(x - 1, y - 3, x - 1, y - 1, '#8f7a55'), line(x + 2, y - 3, x + 2, y - 1, '#8f7a55')
      return
    }
    const up = sin(t * 11) > 0 ? -2 : 1
    for (const d of [0, 1]) lines([[x - 9, y + up * -1 + d], [x - 5, y - 2 + d], [x, y + 1 + d], [x + 5, y - 2 + d], [x + 9, y + up * -1 + d]], '#eeecc6')
  }
  const box2 = (p) => [p.x, p.y, p.w, p.h].map((v) => round(v / K))
  /** The windows of a house, some of them lit. */
  const windows = (x, y, w, h, seed, dx = 8, dy = 12) => {
    for (let b = y, n = 0; b + 5 < y + h; b += dy) for (let a = x; a + 3 < x + w; a += dx, n++) box(a, b, 3, 5, hash(seed + n * 3.7) < 0.3 ? '#756f61' : '#3d4856')
  }

  // ---- how a Part is put on the grid. Each gets t, the Part and its box in whole pixels of the grid ----
  const KINDS = {
    /** The hall of choices: columns and a tiled floor. h down to the foot of the picture; `floor`: how high the floor is. */
    hall: (t, p, [x, y, w, h]) => {
      const f = h - (p.floor ?? 32)
      fade(x, y, w, round(f * 0.7), '#251f3a', '#625267')
      box(x, y + round(f * 0.7), w, h, '#625267')
      const gap = p.gap ?? 100
      for (let c = x + round((w / 2) % gap) - 48 - gap; c < x + w; c += gap) box(c, y, 7, f, '#3e314c'), box(c, y, 1, f, '#775a6c')
      floorOf(x, y + f, w, h - f)
    },
    /** A shelf that carries a choice, 60 wide, y its board. `item`: bowl, beach or tower. `breaks`: the second it falls to pieces. */
    shelf: (t, p, [x, y]) => {
      const s = t - p.from - (p.breaks ?? 99)
      const m = x + 30
      if (s < 0) {
        box(x, y + 1, 63, 5, INK), box(x + 1, y, 60, 4, p.color), box(x + 6, y + 5, 51, 10, '#2d2f45')
        print(p.letter, m - 1, y + 6, p.color)
      } else if (s < 0.75) {
        for (let i = 0; i < 9; i++) box(x + 2 + i * 7 + (i - 4) * s * 16 , y + s * s * 95 + ((i * 7) % 3) * 5 * s * 2, 6, 4, i % 2 ? '#d5b06c' : p.color)
      }
      if (p.item === 'bowl') bowl(m, y, t, true)
      if (p.item === 'tower') tower(m, y)
      if (p.item === 'beach' && s < 0.8) {
        if (s < 0) island(x + 4, y), lines([[x + 3, y - 15], [x + 9, y - 17], [x + 16, y - 17], [x + 25, y - 14]], TEAL)
        umbrella(m + 6 + clamp(s, 0, 1) * 6, y - 2 + (s > 0 ? s * s * 70 : 0), s > 0 ? s * 38 : 0)
      }
    },
    /** A letter that is left over: it follows `to`, a list of [second, x, y] on the grid from its own place. */
    letter: (t, p, [x, y]) => {
      const s = t - p.from
      const way = p.way ?? [[0, 0, 0]]
      print(p.text, x + course(way.map(([a, b]) => [a, b]), s), y + course(way.map(([a, , b]) => [a, b]), s), p.color)
    },
    /** The small arrow over a choice. `steps`: [[second, pixels from there], ...], it jumps. */
    pointer: (t, p, [x, y]) => {
      const now = (p.steps ?? [[0, 0]]).filter(([s]) => s <= t - p.from).at(-1) ?? p.steps[0]
      const b = y + (floor(t * 4) % 2)
      for (let i = 0; i < 5; i++) box(x + now[1] + i, b + i, 9 - i * 2, 1, p.color)
      if (p.under) box(x + now[1] - 3, p.under, 15, 1, TEAL)
    },
    /** The figure: x its left side, y + h its feet. `way`: [[second, pixels from there], ...]; it walks while they change. */
    figure: (t, p, [x, y, w, h]) => {
      const s = t - p.from
      const middle = x + w / 2
      const place = (s) => middle + (p.way ? line1(p.way, s) : 0)
      const m = place(s)
      const walks = p.way && abs(place(s + 0.04) - place(s - 0.04)) > 0.1
      const acts = Array.isArray(p.act) ? p.act : [[0, p.act ?? 'idle']]
      const i = Math.max(0, acts.findLastIndex(([a]) => a <= s))
      const body = figure(m, y + h - 1, {
        act: acts[i][1],
        before: acts[i - 1]?.[1],
        k: smooth((s - acts[i][0]) / 0.22),
        mood: course(p.mood, s, 'neutral'),
        look: course(p.look, s, 1),
        steps: walks ? m / 2.6 : undefined,
        lean: course(p.lean, s, 0),
        blink: (t + 0.7) % 2.4 > 2.28,
        bag: p.bag !== false && !p.cook,
        seated: p.seated,
      })
      const [hx, hy] = body.hand.map(round)
      const holds = course(p.holds, s, '')
      const side = course(p.look, s, 1)
      if (holds === 'sticks') {
        line(hx, hy, hx + 11 * side, hy - 2, '#e0bd78'), line(hx, hy + 1, hx + 11 * side, hy - 1, '#b88a4c')
        if (p.noodles && s < p.noodles) lines([[hx + 9, hy], [hx + 9, hy + 3], [hx + 10, hy + 6]], '#f0d590'), lines([[hx + 11, hy - 1], [hx + 11, hy + 4], [hx + 10, hy + 7]], '#fde59f')
      }
      if (holds === 'map') {
        shapeOf([[hx, hy - 1], [hx + 6, hy + 1], [hx + 12, hy - 1], [hx + 12, hy + 10], [hx + 6, hy + 12], [hx, hy + 10]], '#ecdfb6')
        lines([[hx + 2, hy + 4], [hx + 5, hy + 7], [hx + 9, hy + 3]], '#4f8f8c'), line(hx + 6, hy + 1, hx + 6, hy + 11, '#cbb88a')
      }
      if (holds === 'paper') box(hx - 1, hy, 8, 3, INK), box(hx - 1, hy, 7, 2, '#e6d3ad')
      if (p.cook) {
        box(m - 4, body.shoulder[1] + 5, 9, 11, '#e6dfcb'), line(m - 4, body.shoulder[1] + 12, m + 4, body.shoulder[1] + 12, '#b0ab9d')
        hat(round(body.head[0]), round(body.head[1]) - 4)
        line(hx, hy, hx + (p.spoon ?? 9), hy + 1, '#8a5a3a')
      }
    },
    /** A cook's hat that is left in the air and falls: `falls` seconds. */
    hat: (t, p, [x, y]) => {
      const s = clamp((t - p.from) / (p.falls ?? 1))
      hat(x + 6 + round(s * 4), y + 13 + round(s * s * (p.far ?? 50)))
    },
    /** What the figure says: a dark plate with a coloured upper edge. Its tail at `tail` pixels from the left. */
    bubble: (t, p, [x, y, w, h]) => {
      const rows = wrap(p.text, w - 10)
      const wide = Math.max(...rows.map(long)) + 11
      const high = rows.length * 10 + 5
      const a = p.right ? x + w - wide : x
      const b = y + h - high - 5
      box(a, b + 1, wide, high - 1, INK), box(a + 1, b, wide - 2, 1, p.color)
      const tail = clamp(p.tail ?? 10, 3, wide - 8)
      for (let i = 0; i < 5; i++) box(a + tail, b + high + i, 5 - i, 1, INK)
      rows.forEach((row, i) => print(row, a + 6, b + 4 + i * 10, CREAM, false))
    },
    /** Told words: rows in the middle of the box. */
    told: (t, p, [x, y, w, h]) => {
      const rows = wrap(p.text, w)
      const top = shape === 'tall' ? y : y + h - rows.length * 11 + (rows.length > 1 ? 2 : 2)
      rows.forEach((row, i) => print(row, x + round((w - long(row)) / 2), top + i * 11, p.color))
    },

    /** The street at night, all of the picture. `ground`: how high the pavement is over the foot; `road`: how much of it is road. */
    street: (t, p, [x, y, w, h]) => {
      const g = y + h - (p.ground ?? 32)
      const more = Math.max(0, g - y - 172) * 0.45 // taller houses under a tall sky
      fade(x, y, w, g - y - 40, '#14222f', '#2c3548')
      fade(x, g - 60, w, 36, '#2f3a48', '#4a474e')
      const sky = g - y - 148 // how much more sky than in 16:9
      for (let i = 0; i < 40 + sky / 3; i++) {
        if ((t * 0.7 + hash(i)) % 1 < 0.9) dot(x + hash(i + 50) * w, y + hash(i + 90) * (45 + sky), hash(i) < 0.3 ? '#c8d2d8' : '#5f7d8c')
      }
      const m = [x + w - 32, y + sky > 60 ? 40 : 26]
      oval(...m, 6, 6, '#d4d3b6'), oval(m[0] - 4, m[1] - 2, 5, 6, '#1a2836')
      // houses, the same ones in every format, from the left
      ;[[62, 48, 124, '#2f3a48'], [114, 34, 112, '#252f43'], [150, 49, 128, '#2a3546'], [203, 39, 104, '#2f3a48'], [244, 40, 118, '#252f43'], [288, 40, 92, '#2f3a48']].forEach(([a, b, low, c], i) => {
        const high = round(low + more * (0.6 + hash(i + 3) * 0.7))
        box(x + a, g - 24 - high + 24, b, high - 24, c)
        windows(x + a + 4, g - high + 8, b - 4, high - 44, i * 40 + 7)
      })
      box(x, g - 24, w, 24, '#383e48'), box(x, g - 25, w, 1, '#4d4d53')
      // the closed shop at the left, a lamp, a cable with small lights
      box(x, g - 101, 55, 98, '#504352'), box(x + 4, g - 93, 46, 87, '#162337'), box(x + 5, g - 92, 44, 85, '#232e42')
      for (let b = g - 87; b < g - 6; b += 6) box(x + 6, b, 43, 1, '#4d4d5c')
      box(x + 76, g - 69, 1, 30, '#1a2438'), box(x + 77, g - 69, 11, 1, '#1a2438'), box(x + 80, g - 69, 8, 4, '#cfb990')
      for (let b = 0; b < 28; b++) for (let a = 0; a < 18; a++) if (!((a + b * 2) % 4) && b % 2 === 0 && abs(a - 8) < 2 + b * 0.27) dot(x + 76 + a, g - 64 + b, '#6b6a68')
      const cable = (a) => g - 119 + (a / 320) * 11
      line(x, cable(0), x + w, cable(w), '#0f1826')
      for (const a of [30, 104, 198, 292]) if (a < w) box(x + a, cable(a) + 2, 3, 6, '#80695a')
      box(x, g, w, 4, '#706f69'), box(x, g + 4, w, 2, '#383e48'), box(x, g + 6, w, h, '#232a3d')
      for (const [b, o] of [[12, 4], [25, 9]]) for (let a = o; a < w; a += 35) box(x + a, g + b, 28, 1, '#41454f')
    },
    /** The noodle shop, 160 by 110: y its roof, y + h its foot. `sign`: the words over it. `cracks`: the second it gets cracks. */
    shop: (t, p, [x, y, w, h]) => {
      box(x, y, 157, h, INK)
      box(x + 3, y + 3, 151, h - 5, '#75594f')
      for (let b = y + 6, r = 0; b < y + h - 2; b += 8, r++) {
        box(x + 3, b, 151, 1, '#5f4742')
        for (let a = x + 3 + (r % 2 ? 11 : 0); a < x + 154; a += 22) box(a, b, 1, 8, '#5f4742')
      }
      box(x + 10, y + 9, 137, 21, '#211e2a'), box(x + 13, y + 12, 130, 15, '#a74b3a')
      print(p.sign, x + 13 + round((130 - long(p.sign)) / 2) - 13, y + 16, '#fde59f')
      // the room
      box(x + 11, y + 44, 136, 52, '#44363a'), box(x + 14, y + 44, 130, 52, '#b78b5f')
      box(x + 22, y + 52, 8, 26, '#805e49'), box(x + 127, y + 52, 8, 26, '#805e49'), box(x + 30, y + 47, 90, 5, '#e5be7d')
      for (let i = 0; i < 7; i++) box(x + 32 + i * 14, y + 52, 7, 7, i % 2 ? '#986146' : '#d3b06f')
      // pot on the fire
      box(x + 89, y + 84, 46, 8, '#0b1019'), box(x + 96, y + 92, 34, 3, '#43393d')
      for (let i = 0; i < 4; i++) {
        const f = 3 + round(abs(sin(t * 9 + i * 2)) * 3)
        for (let r = 0; r < f + 1; r++) box(x + 96 + i * 8 - floor(((r / (f + 1)) * 5) / 2), y + 94 - f + r, 1 + 2 * floor(((r / (f + 1)) * 5) / 2), 1, '#d4994b')
      }
      shapeOf([[x + 88, y + 69], [x + 135, y + 69], [x + 131, y + 86], [x + 92, y + 86]], '#657174'), box(x + 93, y + 83, 38, 1, '#454f55')
      box(x + 87, y + 69, 3, 4, '#a9b0a2'), box(x + 133, y + 69, 3, 4, '#a9b0a2')
      oval(x + 111, y + 69, 22, 4, INK), oval(x + 111, y + 69, 20, 3, '#ecd18a')
      for (let i = 0; i < 5; i++) lines([[x + 95 + i * 7, y + 69 + (i % 2)], [x + 98 + i * 7, y + 70 - (i % 2)], [x + 101 + i * 7, y + 69]], '#b98f4e')
      steam(x + 105, y + 58 - ((t * 6) % 9), t, '#e5be7d'), steam(x + 121, y + 52, t + 0.5, '#e5be7d')
      // counter
      box(x + 9, y + 95, 139, 6, '#dfbc82'), box(x + 9, y + 101, 139, 7, '#6d493a')
      // the striped roof, two lamps
      box(x - 2, y + 43, 163, 2, INK)
      for (let i = 0; i < 160; i++) {
        const far = Math.max(0, 6 - i, i - 153)
        // each light stripe is wider at its foot
        for (let b = far * 2; b < 13; b++) dot(x - 2 + i, y + 30 + b, abs(((i + 12) % 17) - 8) < 4 + b * 0.16 ? '#debb81' : '#a24d3e')
      }
      for (const a of [x + 5, x + 151]) line(a, y + 45, a, y + 50, INK), oval(a, y + 56, 4, 5, '#c86842'), box(a - 2, y + 53, 1, 7, '#e89a68')
      const c = t - p.from - (p.cracks ?? 99)
      if (c > 0) for (const [a, b, ways] of [[100, 30, [[3, 6], [-2, 9], [-9, 18]]], [30, 104, [[8, -6], [14, 2], [24, -5]]]]) lines([[x + a, y + b], ...ways.slice(0, 1 + floor(c / 0.12)).map(([dx, dy]) => [x + a + dx, y + b + dy])], INK)
    },
    /** What is left: a stool and planks. */
    stool: (t, p, [x, y, w, h]) => {
      box(x, y + h - 14, 17, 5, '#7e4a39')
      for (const a of [x + 4, x + 12]) box(a, y + h - 9, 2, 9, '#8a6a4c')
    },
    ground: (t, p, [x, y, w, h]) => box(x, y, w, h, p.color),
    cup: (t, p, [x, y, w, h]) => cup(x + round(w / 2), y + h, t),

    /** Sea and evening sky, all of the picture. `sea`: where the water begins, from the top; `sun`: its place. */
    sea: (t, p, [x, y, w, h]) => {
      const s = y + (p.sea ?? 110)
      fade(x, y, w, round((s - y) * 0.76), '#4a4a64', '#c5b58d'), box(x, y + round((s - y) * 0.76), w, h, '#c5b58d')
      oval(x + (p.sun?.[0] ?? w - 57), y + (p.sun?.[1] ?? round((s - y) * 0.4)), 11, 11, '#d9c6a0')
      const peaks = [[0, 10], [32, 19], [55, 16], [78, 25], [110, 12], [150, 16], [178, 9], [220, 19], [252, 14], [286, 21], [320, 14]]
      shapeOf([[x, s], ...peaks.map(([a, b]) => [x + a, s - b]), [x + 320, s]], '#5f717a')
      box(x, s, w, h, '#3b6b7b')
      for (const [r, [b, gap, wide, c]] of [[5, 63, 25, '#5f9a94'], [16, 63, 25, '#5f9a94'], [31, 77, 25, '#5f9a94'], [46, 63, 25, '#5f9a94'], [66, 71, 25, '#4f8a88'], [90, 66, 28, '#4f8a88'], [118, 80, 28, '#4f8a88']].entries()) {
        for (let a = -gap; a < w; a += gap) box(x + a + ((t * (5 + r * 1.3) + r * 23) % gap), s + b, wide, 1, c)
      }
    },
    /** The bank the figure stands on. w wide, y its grass. */
    bank: (t, p, [x, y, w, h]) => {
      shapeOf([[x, y], [x + w * 0.45, y], [x + w * 0.8, y + 1], [x + w, y + 9], [x + w, y + 14], [x, y + 14]], '#cdb78a')
      shapeOf([[x, y + 11], [x + w, y + 13], [x + w * 0.88, y + h], [x, y + h]], '#7d7a68')
      for (let a = 8; a < w * 0.75; a += 22) for (const d of [-3, 0, 3]) line(x + a, y + 2, x + a + d, y - 3 - (d === 0 ? 0 : 1), d ? '#5d663c' : '#8a7a4a')
    },
    suitcase: (t, p, [x, y, w, h]) => {
      const b = y + h
      box(x + 4, b - 16, 5, 1, '#92c1d3'), box(x + 4, b - 16, 1, 4, '#92c1d3'), box(x + 8, b - 16, 1, 4, '#92c1d3')
      framed(x, b - 13, 13, 12, '#ba854b'), box(x + 6, b - 11, 1, 8, '#e0b070'), dot(x + 2, b - 1, INK), dot(x + 10, b - 1, INK)
    },
    /** A bridge from the bank to the island, foot at its left and lower end. `pull`: the second the void takes it, the far planks first. */
    bridge: (t, p, [x, y, w, h]) => {
      const s = t - p.from - (p.pull ?? 99)
      const n = 14
      const board = (k) => [x + k * w, y + h - 3 - k * (h - 28)]
      const [vx, vy] = p.into ?? [0, 0]
      const at = (i) => {
        // plank i, from 0 at the bank to n - 1: its way into the void
        const k = smooth((s - (n - 1 - i) * 0.075) / 0.75)
        const [a, b] = board((i + 0.5) / n)
        return [mix(a, vx, k), mix(b, vy, k) - sin(k * PI) * 9, k]
      }
      for (let i = 0; i < n; i++) {
        const [a, b, k] = at(i)
        if (k >= 1) continue
        const wide = w / n
        if (k > 0) {
          box(a - 3, b - 2, 7 - k * 3, 3, '#d5b87b')
          if (i % 3 === 0) line(a - 4, b - 7, a, b - 1, '#a5916c')
          continue
        }
        const [x0, y0] = board(i / n)
        const [x1, y1] = board((i + 1) / n)
        for (const d of [0, 1, 2]) line(x0, y0 + d, x1, y1 + d, d === 1 && i % 2 ? '#8f774d' : '#d5b87b')
        line(x0 + 1, y0 + 1, x0 + wide / 2, (y0 + y1) / 2 + 1, '#7e6843')
        if (i % 2 === 0) box(x0 + 1, y0 - 17, 2, 18, '#a5916c')
        line(x0 + 1, y0 - 17, x1 + 1, y1 - 17, '#d5b87b')
        const c = t - p.from - (p.cracks ?? 99)
        if (c > 0 && i > 0 && i < 7 && i % 2) lines([[x0 - 1, y0 - 4], [x0 + 2, y0], [x0 + 4, y0 - 5], [x0 + 6, y0 - 1], [x0 + 8, y0 - 4]], '#1a2a30')
      }
    },
    /** The dark hole: its box is what it is at its largest. `opens` and `closes`: seconds. */
    void: (t, p, [x, y, w, h]) => {
      const s = t - p.from
      const k = smooth(s / 0.5) * (1 - 0.75 * smooth((s - (p.closes ?? 99)) / 0.25))
      const [cx, cy, rx, ry] = [x + w / 2, y + h / 2, (w / 2) * k, (h / 2) * k]
      if (rx < 2) return
      oval(cx, cy, rx, ry, '#5f8f92'), oval(cx, cy, rx - 2, ry - 2, '#131c30'), oval(cx, cy, rx - 6 * k, ry - 5 * k, '#030b18')
      for (let i = 0; i < 26; i++) {
        const a = i * 2.4 + t * 0.6
        const far = 1 + 0.32 * ((hash(i) + 1 - ((t * 0.8) % 1)) % 1)
        box(cx + cos(a) * rx * far, cy + sin(a) * ry * far, 3 - (i % 2), 2, i % 3 ? '#8fb3a5' : '#4f8f9a')
      }
    },
    umbrella: (t, p, [x, y, w, h]) => {
      const s = clamp((t - p.from - (p.pull ?? 99)) / 0.7)
      if (s >= 1) return
      const [vx, vy] = p.into ?? [0, 0]
      umbrella(mix(x + w / 2, vx, s * s), mix(y + h, vy + 20, s * s), s * 60)
    },
    island: (t, p, [x, y, w, h]) => shapeOf([[x, y + 5], [x + 13, y], [x + w - 8, y], [x + w, y + 5], [x + w, y + h], [x + 6, y + h]], '#b6a077'),
    /** `way`: [[second, x, y], ...] from its own place. `stands`: from and to second it sits there. */
    gull: (t, p, [x, y]) => {
      const s = t - p.from
      const way = p.way ?? [[0, 0, 0]]
      const [a, b] = [line1(way.map(([c, d]) => [c, d]), s), line1(way.map(([c, , d]) => [c, d]), s)]
      gull(x + a, y + b, t, p.stands && s >= p.stands[0] && s < p.stands[1])
    },
    /** Three rows of waves; `calm`: from and to second in which they go flat. */
    waves: (t, p, [x, y, w, h]) => {
      const s = y + (p.sea ?? 97)
      fade(x, y, w, round((s - y) * 0.75), '#5c5b67', '#bab39b'), box(x, y + round((s - y) * 0.75), w, h, '#bab39b')
      const still = p.calm ? 1 - smooth((t - p.from - p.calm[0]) / (p.calm[1] - p.calm[0])) : 1
      box(x, s, w, h, '#3b737f')
      const foot = y + h - (p.beach ?? 19)
      ;[[0.14, 6, 70, '#457b86', 20], [0.43, 7, 62, '#679d9d', 24], [0.73, 8, 78, '#8bb7ab', 30]].forEach(([k, high, wide, c, v], r) => {
        const base = s + (foot - s) * k
        const top = (a) => base - sin(a / (wide * 0.72) + t * 1.5 + r * 2) * high * still
        for (let a = 0; a < w; a++) box(x + a, top(a), 1, (foot - s) * (r === 2 ? 0.4 : 0.25) + 8, c)
        for (let a = r * 17; a < w; a += 58) for (let i = 0; i < 17 * still; i++) box(x + ((a + t * v * still + i) % w), top((a + t * v * still + i) % w) + 1, 1, r === 2 ? 2 : 1, '#ecefd0')
      })
      box(x, foot, w, h, '#bcac84')
      const [a, b] = [x + (p.shell ?? 96), foot - 1]
      box(a - 5, b + 1, 10, 1, '#9f9270'), shapeOf([[a - 5, b], [a - 3, b - 5], [a, b - 7], [a + 4, b - 5], [a + 6, b]], '#e6d3ad'), lines([[a - 1, b - 5], [a + 1, b - 3], [a - 1, b - 1]], '#a5806a')
    },

    /** A room at work: columns, floor. The things in it are Parts of their own. */
    office: (t, p, [x, y, w, h]) => {
      const f = y + h - (p.floor ?? 32)
      fade(x, y + 12, w, f - y - 40, '#32304a', '#63535f'), box(x, f - 29, w, 29, '#64545f'), box(x, y, w, 12, '#252338')
      for (let a = x + 19; a < x + w; a += p.gap ?? 92) box(a, y + 12, 4, f - y - 12, '#493f52'), box(a + 4, y + 14, 1, f - y - 14, '#826e70')
      floorOf(x, f, w, h)
    },
    night: (t, p, [x, y, w, h]) => {
      box(x, y, w, h, INK), box(x + 3, y + 3, w - 6, h - 6, '#253d54')
      for (const [a, b, c] of [[2, 16, 17], [18, 17, 29], [38, 19, 23]]) {
        box(x + 3 + a, y + h - 3 - c, b, c, '#1e2a42')
        for (let i = 0; i < 6; i++) if (y + h - c + floor(i / 2) * 7 < y + h - 5) dot(x + 6 + a + (i % 2) * 6, y + h - c + floor(i / 2) * 7, a === 38 ? '#a08050' : '#8fa0b0')
      }
      box(x + round(w * 0.47), y + 4, 2, h - 8, '#7f7b7e')
    },
    cabinet: (t, p, [x, y, w, h]) => {
      box(x, y, w, h, '#3b4154')
      for (let i = 0; i < 3; i++) box(x + 3, y + 2 + i * 12, w - 6, 10, '#6b5c64'), box(x + 4, y + 3 + i * 12, w - 8, 8, '#3b3e4f'), box(x + round(w / 2) - 3, y + 6 + i * 12, 7, 1, '#b9a98c')
    },
    /** Its hands go `fast` times as fast as real ones. */
    clock: (t, p, [x, y, w]) => {
      const r = round(w / 2)
      oval(x + r, y + r, r, r, INK), oval(x + r, y + r, r - 2, r - 2, '#c9c3a6')
      for (let i = 0; i < 4; i++) dot(x + r + cos((i * PI) / 2) * (r - 4), y + r + sin((i * PI) / 2) * (r - 4), INK)
      const m = -0.9 + (t * (p.fast ?? 60) * PI) / 1800
      line(x + r, y + r, x + r + cos(m) * (r - 4), y + r + sin(m) * (r - 4), INK)
      line(x + r, y + r, x + r + cos(m / 12 - 1) * (r - 6), y + r + sin(m / 12 - 1) * (r - 6), INK)
    },
    desk: (t, p, [x, y, w, h]) => {
      const f = y + h
      for (const a of [x + 6, x + 54]) box(a, f - 18, 4, 18, '#463a44')
      box(x, f - 22, 61, 5, INK), box(x + 2, f - 22, 57, 3, '#b79271')
      box(x + 4, f - 24, 10, 2, '#e6d3ad')
      box(x + 28, f - 29, 5, 5, '#5f6b74'), box(x + 23, f - 24, 16, 2, '#7c8a90')
      framed(x + 15, f - 49, 33, 21, '#335f68'), box(x + 16, f - 48, 31, 1, INK)
      for (const [b, l] of [[-43, 17], [-39, 9], [-35, 20]]) box(x + 21, f + b, l, 1, '#8fc4b4')
      box(x + 48, f - 31, 8, 8, '#d6cad2'), box(x + 56, f - 29, 2, 1, '#b0a4ac'), box(x + 57, f - 28, 1, 3, '#b0a4ac')
    },
    /** The way out, light behind it. `sign` over it. */
    exit: (t, p, [x, y, w, h]) => {
      const m = x + round(w / 2)
      box(m - 26, y, 51, 17, INK), box(m - 24, y + 2, 47, 13, '#3c6860')
      print(p.sign, m - round(long(p.sign) / 2), y + 5, '#d3e1b4', false)
      const top = y + 21
      box(x, top, w, y + h - top, INK), box(x + 4, top + 3, w - 8, y + h - top - 3, '#c8bc8b')
      box(x + 11, top + 6, w - 22, y + h - top - 9, '#a09a7a'), box(x + 23, top + 11, w - 46, y + h - top - 14, '#d4c59a')
      for (let b = top + 13; b < y + h - 3; b += 4) for (let a = 0; a < (b - top) * 0.22; a += 4) dot(m + a, b, '#8f8562'), dot(m - 4 - a, b, '#8f8562')
    },
  }
  const line1 = (list, s) => {
    const next = list.findIndex(([at]) => at > s)
    if (next === 0) return list[0][1]
    if (next < 0) return list.at(-1)[1]
    const [[a, v], [b, w]] = [list[next - 1], list[next]]
    return mix(v, w, (s - a) / (b - a))
  }
  const hat = (x, y) => {
    box(x - 6, y - 12, 13, 13, INK), box(x - 1, y - 14, 4, 2, INK), box(x - 7, y - 11, 15, 5, INK)
    box(x - 5, y - 11, 11, 9, '#fbf4d8'), box(x - 6, y - 10, 13, 3, '#fbf4d8'), box(x, y - 13, 2, 2, '#fbf4d8'), box(x - 4, y - 3, 9, 3, '#e6dfcb')
  }
  const floorOf = (x, y, w, h) => {
    box(x, y, w, h, '#201c33')
    box(x, y, w, 1, '#1a1730')
    for (const b of [2, 10, 26, 48, 76, 110]) if (b < h) box(x, y + b, w, 1, '#544157')
    for (let a = -30; a < w + 60; a += 23) line(x + a, y + 2, x + a - (h > 40 ? h * 0.8 : 28), y + h - 1, '#3d3049')
    for (const b of [2, 10, 26, 48, 76, 110]) if (b < h) box(x, y + b, w, 1, '#544157')
  }
  /** Rows that fit. A line break in the text stays. */
  const wrap = (text, w) => text.toUpperCase().split('\n').flatMap((given) => {
    const rows = ['']
    for (const word of given.split(/\s+/).filter(Boolean)) {
      const longer = rows.at(-1) ? `${rows.at(-1)} ${word}` : word
      if (rows.at(-1) && long(longer) > w) rows.push(word)
      else rows[rows.length - 1] = longer
    }
    // two rows of like length look better than a long one and one word
    if (rows.length === 2) {
      const words = given.split(/\s+/).filter(Boolean)
      const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
      return cuts.filter((c) => c.every((row) => long(row) <= w)).sort((a, b) => Math.max(...a.map(long)) - Math.max(...b.map(long)))[0] ?? rows
    }
    return rows
  })

  // ---- the picture ----
  /** A thing falls into squares of 4 by 4: they drift apart, sink and go out. k from 0 to 1. */
  const shatter = (from, k) => {
    const n = 4
    for (let y = 0, i = 0; y < H; y += n) for (let x = 0; x < W; x += n, i++) {
      const own = clamp((k - hash(i) * 0.1) / 0.9)
      const away = own * (16 + 26 * hash(i + 0.3))
      const angle = hash(i + 0.7) * 2 * PI
      const [dx, dy] = [round(cos(angle) * away * 0.8), round(sin(angle) * away * 0.55 + own * own * 22)]
      const thin = clamp((own - 0.38) / 0.5) * 16
      for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
        const v = from.px[(y + b) * W + x + a]
        if (!v || x + a >= W || y + b >= H) continue
        const [c, d] = [x + a + dx, y + b + dy]
        if (c < 0 || c >= W || d < 0 || d >= H) continue
        // it goes out by mixing with what is behind it, in four steps
        const g = floor(thin / 4) / 4
        const old = stage.px[d * W + c]
        const part = (s) => round(mix((v >> s) & 255, (old >> s) & 255, g))
        stage.px[d * W + c] = g >= 1 ? old : (255 << 24) | (part(16) << 16) | (part(8) << 8) | part(0)
      }
    }
  }
  /** Shows a part of the stage larger, pixel by pixel. */
  const near = (x, y, w) => {
    const k = w / W
    layer.px.set(stage.px)
    for (let b = 0; b < H; b++) for (let a = 0; a < W; a++) stage.px[b * W + a] = layer.px[clamp(floor(y + b * k), 0, H - 1) * W + clamp(floor(x + a * k), 0, W - 1)]
  }
  const draw = (t, parts) => {
    on = stage
    stage.px.fill(rgb(INK))
    for (const p of Object.values(parts)) {
      if (!p.on) continue
      const box = box2(p)
      if (p.draw === 'view') near(box[0], box[1], box[2])
      if (!KINDS[p.draw]) continue
      const s = t - p.from - (p.shatters ?? 99)
      if (s < 0) KINDS[p.draw](t, p, box)
      else if (s < (p.over ?? 1.15)) {
        on = layer
        layer.px.fill(0)
        KINDS[p.draw](p.from + p.shatters, p, box)
        on = stage
        shatter(layer, s / (p.over ?? 1.15))
      }
    }
    new Int32Array(image.data.buffer).set(stage.px)
    small.putImageData(image, 0, 0)
    out.imageSmoothingEnabled = false
    out.drawImage(small.canvas, 0, 0, out.canvas.width, out.canvas.height)
  }
  /** Shows ?t= when the page is opened by itself. */
  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)))
  }
  return { page, draw, still, INK, CREAM, TEAL, GOLD, RED, CORAL, SAND, VIOLET, WHITE, ready: Promise.resolve() }
})()
