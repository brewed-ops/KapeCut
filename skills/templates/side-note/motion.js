// The motion helper of this Style: the page in two halves, words that light up, the one who explains, headlines.
// Loaded after figure.js. Everything comes from t alone.
//
// 16:9 is 1280x720: the stage on the left up to x 800, words and the explaining one on the right.
// 9:16 is 720x1280: the headline, the stage under it, then the words and the explaining one below.
const motion = (() => {
  const { a, INK, WHITE, RED, clamp, out, pop, guide } = figure
  const here = (file) => `url("${new URL(`fonts/${file}`, document.currentScript.src).href}")`
  const faces = [new FontFace('Side Note Big', here('anton.woff2')), new FontFace('Side Note', here('instrument-sans.woff2'))]
  for (const f of faces) document.fonts.add(f)
  let g, u, W, H, scale, tall
  const SHIFT = [-54, 62] // where the stage stands in 9:16

  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    tall = H > W
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    g = c.getContext('2d')
    g.lineCap = g.lineJoin = 'round'
    a.use(g)
    u = W / (tall ? 720 : 1280)
    /** The renderAt of a Scene: draw(t, parts) paints the stage; words, headlines and the guide come from their Parts. */
    const film = (draw) => (t, parts) => {
      const all = Object.values(parts)
      g.setTransform(scale * u, 0, 0, scale * u, 0, 0)
      g.globalAlpha = 1
      g.fillStyle = '#ebe7e1'
      g.fillRect(0, 0, 1280, 1280)
      g.save()
      if (!tall) { g.beginPath(); g.rect(0, 0, 800, 720); g.clip() }
      // the stage goes where its box was put
      const now = all.findLast((q) => q.lane === 'layout' && q.on && q.id !== 'guide')
      if (now) {
        const home = stage()
        const k = now.w / home.w
        g.translate((now.x - home.x * k) / u, (now.y - home.y * k) / u)
        g.scale(k, k)
      }
      if (tall) g.translate(...SHIFT)
      draw(t, parts)
      g.restore()
      for (const q of all) if (q.lane === 'type' && q.on && !q.words) headline(q, t)
      for (const q of all) if (q.lane === 'light' && q.on) stroke(q, t)
      for (const q of all) if (q.words && q.on) words(q, t)
      if (parts.guide?.on) speak(parts.guide, all, t)
    }
    return { a, g, tall, film }
  }
  const box = (x, y, w, h) => ({ x: x * u, y: y * u, w: w * u, h: h * u })
  const inU = (p) => [p.x / u, p.y / u, p.w / u, p.h / u]

  // ---- headlines: the top of the capitals is the top of the box ----
  /** x, y, size as 16:9 has them; 9:16 puts them 76 lower. */
  const head = (y, size, w = 520) => ({ ...box(tall ? 60 : 76, y + (tall ? 76 : 0), w, size * 0.87), size: size * u })
  const headline = (p, t) => {
    const [x, y, w] = inU(p)
    let size = p.size / u
    g.font = `400 ${size}px "Side Note Big"`
    const wide = g.measureText(p.text).width
    if (wide > w) size *= w / wide
    const k = p.from === 0 && !p.pop ? 1 : pop(t, p.from, p.from + 0.3)
    a.at(x, y + size * 0.86, [k, k], 0, () => {
      g.font = `400 ${size}px "Side Note Big"`
      Object.assign(g, { textAlign: 'left', textBaseline: 'alphabetic', fillStyle: p.color })
      g.fillText(p.text, 0, 0)
    })
  }
  /** A red stroke, drawn from left to right: under a word, or through it. The box is the way it goes, down to the right, or with up: true up to the right. */
  const line = (x, y, w, h) => box(x - (tall ? 16 : 0), y + (tall ? 76 : 0), w, h)
  const stroke = (p, t) => {
    let [x, y, w, h] = inU(p)
    if (p.up) [y, h] = [y + h, -h]
    const k = out(t, p.from, p.from + (p.takes ?? 0.5))
    if (k > 0) a.l([[x, y], [x + w * 0.5 * k, y + h * 0.5 * k + (p.bend ?? 0) * k, x + w * k, y + h * k]], p.wide ?? 6, p.color)
  }

  // ---- words ----
  /** Where the words stand. Two or three lines; `words` holds when each word is heard, `hit` the one in the red box. */
  const said = (lines = 2) => ({ ...(tall ? box(44, 792, 330, 55 * lines) : box(846, (lines > 2 ? 140 : 160) - 28, 400, 55 * lines)), size: 40 * u, color: INK })
  const spread = (p) => {
    const list = p.text.split(/\s+/)
    const at = Array.isArray(p.words) ? p.words : []
    return list.map((_, i) => at.length === list.length ? at[i] : p.from + 0.05 + ((p.to - p.from) * 0.75 * i) / list.length) // other words than before: evenly
  }
  const words = (p, t) => {
    const [x, y, w] = inU(p)
    const at = spread(p)
    let size = p.size / u
    const font = () => (g.font = `700 ${size}px "Side Note"`)
    font()
    const lines = p.text.split('\n').map((l) => l.split(' '))
    const wide = Math.max(...lines.map((l) => g.measureText(l.join(' ')).width))
    if (wide > w) { size *= w / wide; font() }
    Object.assign(g, { textAlign: 'left', textBaseline: 'alphabetic' })
    const gap = g.measureText(' ').width
    let i = 0
    lines.forEach((l, row) => {
      let cx = x
      const base = y + 28 * (size / 40) + row * 55 * (size / 40) + size * 0.34
      for (const word of l) {
        const k = clamp((t - at[i++]) / 0.16)
        const wd = g.measureText(word).width
        const hit = p.hit && word.replace(/[.,!?']/g, '') === p.hit
        if (hit && k > 0) {
          const s = 0.8 + 0.2 * pop(k, 0, 1)
          a.at(cx + 9 + wd / 2, base - size * 0.34, [s, s], 0, () => { g.fillStyle = RED; g.beginPath(); g.roundRect(-wd / 2 - 9, -size * 0.63, wd + 18, size * 1.24, 3); g.fill() })
        }
        g.fillStyle = hit ? WHITE : p.color
        g.globalAlpha = hit ? Math.min(1, 2 * k) : k * (0.35 + 0.65 * k)
        g.fillText(word, cx + (hit ? 9 : 0), base)
        g.globalAlpha = 1
        cx += wd + gap + (hit ? 19 : 0)
      }
    })
  }

  // ---- the one who explains ----
  /** The box of the stage. */
  const stage = () => (tall ? box(20, 340, 680, 390) : box(76, 220, 700, 450))
  /** The box of the guide. hands: [[from, to, 'left' | 'right' | 'both', 'open' | 'point' | 'fist'], ...], brow and look as in figure.guide. */
  const talker = () => (tall ? box(430, 850, 260, 260) : box(954, 384, 260, 260))
  const MOUTH = [1, 2, 1, 3, 2]
  const speak = (p, all, t) => {
    const [x, y, w, h] = inU(p)
    const k = w / 260
    // the mouth opens with each word and shuts after it
    let mouth = 0
    let nod = 0
    for (const q of all) if (q.words && q.on) spread(q).forEach((at, i) => {
      const len = 0.17 + 0.012 * q.text.split(/\s+/)[i].length
      if (t >= at - 0.03 && t < at + len) mouth = MOUTH[(i * 3 + Math.floor((t - at + 0.03) / 0.1)) % 5]
      if (q.hit && q.text.split(/\s+/)[i].replace(/[.,!?']/g, '') === q.hit) nod += 7 * Math.sin(Math.PI * clamp((t - at) / 0.3))
    })
    const hands = {}
    for (const [from, to, side, hand] of p.hands ?? []) {
      const q = Math.min(pop(t, from, from + 0.22), 1 - out(t, to - 0.16, to))
      if (t < from || t > to || q <= 0.02) continue
      for (const s of side === 'both' ? ['left', 'right'] : [side]) {
        const i = s === 'left' ? -1 : 1
        hands[s] = { to: [i * (60 + 46 * q), 96 - 70 * q + 4 * Math.sin(t * 9)], hand, r: hand === 'point' ? 0 : i * 0.1 }
      }
    }
    guide(x + w / 2 + 8 * k, y + h - 8 * k, k, { floor: (tall ? 1300 : 740) - y - h, mouth, nod, brow: p.brow ?? 0.5, look: p.look ?? [-0.5, 0.1], tilt: 0.025 * Math.sin(t * 1.7) + (p.lean ?? 0), blink: (t + 0.7) % 2.9 < 0.12, ...hands })
  }
  const warm = () => window.renderAt?.(0)
  return { page, box, head, line, said, stage, talker, tall: () => tall, ready: Promise.all(faces.map((f) => f.load())).then(warm) }
})()
