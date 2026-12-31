// The pen of this Style: shapes with a line that is not quite straight, the hand lettering, the people. MIT, see LICENSE.txt.
// Loaded before motion.js. Units: 480x270 when the picture lies, 270x480 when it stands. Colours are hex without the #.
const pen = (() => {
  const { sin, cos, PI, hypot, min, max, sqrt, floor } = Math
  const K = '201712'
  const clamp = (v, a = 0, b = 1) => min(b, max(a, v))
  /** 0 before x, 1 after y, soft at both ends. */
  const e = (t, x, y) => ((t = clamp((t - x) / (y - x))), t * t * (3 - 2 * t))
  const mix = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => mix(v, b[i], k)) : a + k * (b - a))
  /** A row of moments [[t, value], ...], soft at each of them. */
  const keys = (t, ...rows) => {
    if (t <= rows[0][0]) return rows[0][1]
    for (let i = 1; i < rows.length; i++) if (t <= rows[i][0]) return mix(rows[i - 1][1], rows[i][1], e(t, rows[i - 1][0], rows[i][0]))
    return rows.at(-1)[1]
  }
  /** Up between a and b, down between c and d. */
  const pulse = (t, a, b, c, d) => e(t, a, b) * (1 - e(t, c, d))

  let g
  const hex = (c) => '#' + c
  /** Straight lines as a hand draws them: every piece leans a little, always the same way at the same place. */
  const path = (pts, closed) => {
    const s = new Path2D()
    s.moveTo(...pts[0])
    for (let j = 1; j < pts.length + (closed ? 1 : 0); j++) {
      const [u, v] = pts[j - 1]
      const [x, y] = pts[j % pts.length]
      const d = hypot(x - u, y - v)
      const n = min(24, floor(d / 9) + 1)
      const amt = min(0.55, d * 0.012)
      for (let m = 1; m < n; m++) {
        const q = (j * 5 + m * 13 + 18) * 0.78 + 0.0097 * (u + x) + 0.0026 * (v + y)
        s.lineTo(mix(u, x, m / n) + amt * sin(q), mix(v, y, m / n) + amt * sin(q * 2.3))
      }
      s.lineTo(x, y)
    }
    if (closed) s.closePath()
    return s
  }
  const paint = (s, c, w, k) => {
    if (c) { g.fillStyle = hex(c); g.fill(s) }
    if (w) { g.strokeStyle = hex(k); g.lineWidth = w; g.stroke(s) }
  }
  const a = {
    get g() { return g },
    use(context) { g = context },
    /** A closed shape of points, a box, an oval, a line. c: colour or null; w: line; k: its colour. */
    p: (pts, c, w = 1, k = K) => paint(path(pts, true), c, w, k),
    b: (x, y, u, v, c, w = 1, k = K) => a.p([[x, y], [x + u, y], [x + u, y + v], [x, y + v]], c, w, k),
    o(x, y, u, v, c, w = 0, k = K) { const s = new Path2D(); s.ellipse(x, y, max(0, u), max(0, v), 0, 0, 2 * PI); paint(s, c, w, k) },
    l: (pts, c = K, w = 1) => paint(path(pts), null, w, c),
    /** A curve: the first point, then three by three. */
    c(pts, c, w = 1, k = K) { const s = new Path2D(); s.moveTo(...pts[0]); for (let i = 1; i < pts.length; i += 3) s.bezierCurveTo(...pts[i], ...pts[i + 1], ...pts[i + 2]); paint(s, c, w, k) },
    /** Draws at x, y, z times as large, turned by r (radians), d -1 the other way round. */
    at(x, y, z, r, draw, d = 1) { g.save(); g.translate(x, y); g.scale(d * z, z); g.rotate(r); draw(); g.restore() },
    clip(pts, draw) { g.save(); g.clip(path(pts, true)); draw(); g.restore() },
    grad(top, low, x, y, w, h) { const c = g.createLinearGradient(0, y, 0, y + h); c.addColorStop(0, hex(top)); c.addColorStop(1, hex(low)); g.fillStyle = c; g.fillRect(x, y, w, h) },
    glow(x, y, r, c, k = 0.5) { g.save(); g.globalCompositeOperation = 'lighter'; const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, hex(c) + floor(k * 255).toString(16).padStart(2, '0')); q.addColorStop(1, hex(c) + '00'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.restore() },
    shadow: (x, y, z) => a.o(x, y + z, 25 * z, 4.6 * z, '2017123c'),
    /** Printed words for signs: x, y their middle, h their height, most their width. */
    sign(x, y, s, h, c = 'fff8ee', most = 600) {
      g.save()
      g.font = `900 ${h * 1.38}px "Day by Day"`
      const k = min(1, most / g.measureText(s).width)
      Object.assign(g, { textAlign: 'center', textBaseline: 'alphabetic', fillStyle: hex(c) })
      g.translate(x, y + h / 2)
      g.scale(k, 1)
      g.fillText(s, 0, 0)
      g.restore()
    },
  }

  // ---- the hand lettering: every letter is a few strokes on a field 4 wide and 6 high ----
  const arc = (x, y, w, h, p, q, n = 14) => Array.from({ length: n + 1 }, (_, i) => [x + w * cos(p + ((q - p) * i) / n), y + h * sin(p + ((q - p) * i) / n)])
  const H = PI / 2
  const ROUND = {
    '.': [[[0.4, 5.5], [0.5, 6]]], ',': [[[0.6, 5.4], [0.5, 6.2], [0, 7.2]]],
    O: [arc(2, 3, 2.04, 3, 0, 4 * H, 22)], A: [[[0, 6], [1.88, 0.1], [2.12, 0], [4, 6]], [[0.57, 4.05], [3.32, 3.88]]],
    B: [[[0, 0], [0, 6]], [[0, 0.08], ...arc(1.36, 1.54, 2.41, 1.54, -H, H), [0.15, 3.08]], [[0, 3.08], ...arc(1.66, 4.51, 2.35, 1.5, -H, H), [0, 6]]],
    C: [arc(2.25, 3, 2.22, 3, -0.78, -5.56)], D: [[[0, 0.02], [0, 6], ...arc(0.52, 3, 3.41, 3, H, -H), [0, 0.02]]], I: [[[0.46, 0], [0.56, 6]]], L: [[[0, 0], [0, 5.94], [3.57, 6]]],
    R: [[[0, 6], [0, 0], ...arc(1.22, 1.64, 2.8, 1.64, -H, H), [0, 3.28]], [[1.15, 3.27], [4, 6]]], P: [[[0, 6], [0, 0], ...arc(1.26, 1.75, 2.69, 1.76, -H, H), [0.13, 3.48]]],
    S: [[...arc(2, 1.5, 1.91, 1.52, -0.64, -4.735), ...arc(2, 4.48, 1.97, 1.51, -1.53, 2.5)]], U: [[[0, 0], ...arc(2, 4.04, 2, 1.96, PI, 0), [4, 0.04]]], G: [[...arc(2.22, 3, 2.22, 3, -0.75, -6.13), [2.18, 3.45]]],
    Y: [[[0, 0], [2.03, 3.11], [4, 0]], [[2.03, 3.11], [2.16, 6]]], W: [[[0, 0], [0.87, 5.95], [2.5, 2.9], [4.1, 6], [5.13, 0]]], M: [[[0, 6], [0.26, 0], [2.63, 3.43], [4.81, 0.03], [5.05, 6]]],
  }
  const PLAIN = {
    E: '40000646 0333', F: '400006 0333', H: '0006 4046 0343', J: '0040451605', K: '0006 400346', N: '06004640', Q: '103041453616050110 2446', T: '0040 2026', V: '002640', X: '0046 0640', Z: '00400646',
    0: '103041453616050110', 1: '102026 0646', 2: '01103041420646', 3: '0040423343453606', 4: '400444 3036', 5: '404000033344453606', 6: '40100105163645443303', 7: '004016', 8: '103041423303020110 0333444536160503', 9: '464140100102134346',
    '!': '2024 2626', '-': '0343', ':': '2122 2425', "'": '2012', '?': '01103041423324 2626', '%': '0640 0010110100 3545463635', '&': '4635241311103032220305163634', '/': '0640', '"': '1012 3032', '$': '40100102133344451606 2026',
  }
  const strokes = (ch) => ROUND[ch] ?? PLAIN[ch]?.split(' ').map((s) => Array.from({ length: s.length / 2 }, (_, i) => [+s[2 * i], +s[2 * i + 1]]))
  const MARKS = { '\u0301': [[1.6, -1], [2.6, -2]], '\u0300': [[2.4, -1], [1.4, -2]], '\u0302': [[1, -1], [2, -2], [3, -1]], '\u0303': [[0.8, -1.2], [1.6, -1.8], [2.4, -1.2], [3.2, -1.8]], '\u0308': [[1, -1.5], [1.1, -1.4]], '\u030a': arc(2, -1.5, 0.6, 0.6, 0, 6.3, 10), '\u0327': [[2.2, 6], [2.6, 7], [1.8, 7.4]] }
  const wide = (ch) => ({ I: 2.42, ' ': 2.3, L: 5.02, M: 6.58, W: 6.65, '.': 2.4, ',': 2.4, "'": 3.2 })[ch] ?? 5.54
  const letters = (s) => [...s.toUpperCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\u2026/g, '...').normalize('NFD')]
  /** How wide words are at letter size k: capitals are 6k high. */
  const across = (s, k) => (letters(s).reduce((n, ch) => n + (MARKS[ch] ? 0 : wide(ch)), 0) - 1.55) * k
  /** Words by hand: x, y their middle. halo: the pale glow that keeps them readable on anything. */
  const write = (x, y, s, k, c = K, halo = true) => {
    const all = []
    let cx = x - across(s, k) / 2
    let was = 0
    letters(s).forEach((ch, n) => {
      const put = (seg, at) => all.push(seg.map(([u, v]) => [at + k * (u + 0.034 * sin(n * 7 + v * 2.2 + u) + 0.06 * (3 - v) * sin(n + 2)), y + k * (v - 3 + 0.075 * cos(u * 1.7 + n) + 0.149 * sin(n * 11))]))
      if (MARKS[ch]) return put(MARKS[ch], was)
      was = cx
      for (const seg of strokes(ch) ?? []) put(seg, cx)
      if (ch !== ' ' && !strokes(ch)) a.sign(cx + 2 * k, y, ch, 6 * k, c) // a letter the hand does not know
      cx += wide(ch) * k
    })
    const draw = (w, col) => { g.strokeStyle = col; g.lineWidth = w * k; for (const seg of all) { g.beginPath(); seg.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.stroke() } }
    if (halo) for (const [w, col] of [[4.6, '#fff4ea2e'], [3.6, '#fff4ea66'], [2.7, '#fffaf4ee']]) draw(w, col)
    draw(0.92, hex(c))
  }

  // ---- people ----
  /** Who can be here. hat or hair, skin, coat. A visitor is drawn with less. */
  const CAST = {
    you: { hat: 'cap', cap: 'e9aa39', peak: 'cc7e2e', skin: 'fffaf0', coat: '328989', trim: 'bde2cc', pocket: '2f6264' },
    june: { hair: 'long', hairs: '9f502e', skin: 'ffedd8', coat: 'e2ac36', trim: '477da9' },
    old: { hair: 'grey', hairs: 'e0d4bd', skin: 'fff1e0', coat: '7b6f66', glasses: true },
    driver: { hat: 'peaked', cap: '566d83', skin: 'fffaf0', coat: '4a6a86', badge: true },
    red: { hair: 'short', hairs: '894636', skin: 'fffaf0', coat: 'b5503c' },
    green: { hair: 'short', hairs: '41352b', skin: 'fffaf0', coat: '3f8076' },
    plum: { hair: 'short', hairs: '47312b', skin: 'fff1e0', coat: '7d5a63' },
  }
  const eye = (x, y, w, h, c = K) => a.o(x, y, w, h, c)
  const mouth = (m, x, y) => {
    if (m === 'oh') eye(x, y + 0.6, 1.8, 2.4)
    else if (m === 'smile') a.c([[x - 3.9, y - 0.8], [x - 2.4, y + 2.6], [x + 1.7, y + 2.7], [x + 4, y - 1.6]], null, 1.5)
    else if (m === 'tense') a.c([[x - 3, y + 1.4], [x - 1.6, y - 1], [x + 0.6, y - 1.1], [x + 2.9, y + 1]], null, 1.4)
    else a.c([[x - 2.6, y], [x - 0.5, y + 0.3], [x + 0.8, y], [x + 2.6, y - 0.3]], null, 1.4)
  }
  const head = (who, { mood = 'line', look = [1.6, 0], blink = false }) => {
    a.c([[-17.4, 0], [-17.4, -11.5], [-10, -17.9], [0, -17.6], [10.6, -17.6], [17.7, -11], [17.7, 0], [17.7, 10.5], [10.4, 17.7], [0, 17.5], [-10, 17.6], [-17.8, 10.7], [-17.4, 0]], who.skin, 1.75)
    if (who.hat === 'cap') {
      a.c([[-17.6, -5.8], [-16.9, -15], [-10.3, -22], [-0.2, -22.1], [9.2, -22.5], [15.4, -16], [16.8, -8], [8.9, -9.5], [-7.5, -9.7], [-17.6, -5.8]], who.cap, 1.75)
      a.c([[-17.1, -5.9], [-6.8, -9.9], [4.3, -8.9], [16.5, -8.5], [22, -8.4], [32, -7.2], [29, -4.9], [22, -3.2], [11.3, -7.4], [6, -7], [-3, -7.6], [-12.6, -6.4], [-17.1, -5.9]], who.peak, 1.45)
      a.c([[0, -21.2], [4, -18], [5, -11], [4, -9]], null, 0.65, '997037')
      eye(0, -22.2, 1.6, 1)
    } else if (who.hat === 'peaked') a.p([[-17.2, -3], [-19, -14], [-9, -20], [11, -19], [17, -7], [25, -6], [24, -4], [10, -6], [-5, -5]], who.cap, 1.5)
    else if (who.hair === 'grey') a.p([[-17, 1], [-17, -13], [-8, -19], [11, -16], [16, -9], [12, -10], [5, -13], [0, -8], [-12, -7]], who.hairs, 1.4)
    else if (who.hair === 'long') a.c([[-16.5, 4], [-22.7, -11], [-11, -21], [0, -19.5], [11, -19], [19, -12], [17.5, -1], [14, -4], [10, -6], [7.3, -11.4], [1.8, -5.7], [-6, -3.4], [-12, -4], [-14.3, 0], [-14.4, 3], [-16.5, 4]], who.hairs, 1.6)
    else a.c([[-16, 2], [-24, -12], [-12, -22], [-2, -18], [7, -21], [19, -17], [17, -2], [12, -5], [7, -9], [5, -11], [-3, -7], [-8, -10], [-11, -8], [-13, -5], [-15, -1], [-16, 2]], who.hairs, 1.5)
    const [gx, gy] = look
    for (const i of [-1, 1]) {
      const [x, y] = [gx + 5.7 * i, gy]
      if (who.glasses) a.o(x, y, 5, 5, null, 0.8)
      if (blink) a.l([[x - 2, y], [x + 2, y]], K, 1.2)
      else eye(x, y, 1.75, mood === 'oh' ? 3 : 2.6)
      if (mood === 'tense') a.l([[x - 2.6, y - 4.6 + i * 1.2 + 0.4], [x + 2.6, y - 4.6 - i * 1.2 + 0.4]], K, 1.1)
    }
    mouth(mood, gx, 7.2 + gy * 0.45)
  }
  /** Knee or elbow between two points; side 1 or -1 is the way it bends. */
  const joint = (from, to, l, side) => { const [dx, dy] = [to[0] - from[0], to[1] - from[1]]; const d = max(0.01, hypot(dx, dy)); const h = (side * sqrt(max(0, l * l - (d * d) / 4))) / d; return [from[0] + dx / 2 - dy * h, from[1] + dy / 2 + dx * h] }
  /**
   * Somebody. x, y: the ground under them; z: size, 115 high at 1; d: 1 looks right, -1 left.
   * walk: steps gone (null stands still); lean; tilt in radians; mood: line, oh, smile, tense; look: [x, y]; blink;
   * near, far: a wrist in their own units, from the feet, x forward; held(): what the near hand holds, drawn at that wrist; sink: how deep the knees go.
   */
  const person = (name, x, y, z, { d = 1, walk = null, lean = 0, tilt = 0, mood, look, blink, near, far, held, sink = 0, shade = true } = {}) => {
    const who = CAST[name] ?? name
    const span = 27
    const bob = walk === null ? 0 : 1.7 * Math.abs(sin(walk * PI))
    const hip = -43.7 + sink + 1.7 - bob
    const top = hip - 34
    if (shade) a.shadow(x, y, z * 0.8)
    a.at(x, y, z, 0, () => {
      const foot = (j) => {
        if (walk === null) return [j ? 6 : -6, 0, 0]
        const p = ((walk - j) % 2 + 2) % 2
        if (p < 1.08) return [(0.54 - p) * span, 0, 0]
        const q = (p - 1.08) / 0.92
        return [(-0.54 + 1.08 * e(q, 0.02, 0.98)) * span, -8 * sin(PI * q) ** 1.2, sin(PI * q) * (-0.5 + 0.9 * q)]
      }
      const leg = (j, c) => {
        const [fx, fy, r] = foot(j)
        const A = [j ? 3 : -2.4, hip - 1]
        const C = [fx, fy - 1.7]
        a.l([A, joint(A, C, 22.2, -1), C], c, 3.5)
        a.l([C, [C[0] + 7.6 * cos(r), C[1] + 7.6 * sin(r)]], c, 3.7)
      }
      const swing = walk === null ? 0 : sin((walk + 0.25) * PI)
      const arm = (hand, s, c) => {
        const A = [lean + 4 * s, top + 4]
        const C = hand ?? [lean + 4 * s + 2 + 11 * swing * -s, top + 36]
        a.l([A, joint(A, C, 19, hand && hand[1] < top ? -1 : 1), C], c, 3.6)
        return C
      }
      leg(0, '422d28')
      arm(far, -1, '412d27')
      leg(1, K)
      a.c([[lean - 8.5, top + 0.6], [lean - 3, top - 0.7], [lean + 6, top - 1], [lean + 8.9, top + 0.3], [lean + 9.2, top + 12], [10, hip - 7], [11, hip + 1.2], [6, hip + 1.6], [2, hip + 2.6], [-10.5, hip + 1.2], [-10.2, hip - 5], [lean - 8.6, top + 8], [lean - 8.5, top + 0.6]], who.coat, 1.6)
      if (who.trim) a.l([[lean - 6.5, top + 1], [lean + 1.5, top + 9.5], [lean + 6.5, top + 1]], who.trim, 1.3)
      if (who.pocket) a.b(-5, hip - 11, 10, 7, null, 0.95, who.pocket)
      if (who.badge) a.b(lean, top + 12, 6, 4, 'fff8ee', 0.6)
      if (held) { g.save(); g.translate(...near); held(); g.restore() }
      arm(near, 1, K)
      g.save()
      g.translate(lean + 0.8, top - 15.5)
      g.rotate(tilt)
      head(who, { mood, look, blink })
      g.restore()
    }, d)
  }
  /** A blink every few seconds. n: another number for each person. */
  const blink = (t, n = 1) => (t + n * 1.31) % (3.1 + (n % 3) * 0.6) < 0.13
  return { a, K, clamp, e, mix, keys, pulse, arc, write, across, person, blink, CAST }
})()
