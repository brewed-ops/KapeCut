// KAPE, the pixel speaker of this Style. A Scene loads it after kc-parts.js and before motion.js. Its pictures are in kape/, one
// pixel of the art to one pixel of the file, and are only ever drawn at a whole number times that size, never smoothed or stretched.
//
//   kape.draw(g, now, { x, y, pix: 4, pose: [[0, 'hips'], [1.2, 'finger-wag']], say, blink: [2.1], light })
//
// x, y: where the middle between its eyes is. pose: from when it stands how. say: [[from, to, word, 1 when stressed], ...],
// the list the captions show too: it moves the mouth and nods the head. A face changes from one Frame to the next, as pixels do.
//
// light: { fill: [r, g, b], lift: [r, g, b], lamps: [{ x, y, z, color: [r, g, b] }, ...] }, 1 is the colour as painted. The art is
// flat, so each picture is given a round form when it is loaded (from its own outlines), and every lamp of the place falls on that form. x, y, z:
// where the light comes from, seen from the speaker: right, down, towards the camera. lift: the haze of the room in its darkest parts.
const kape = (() => {
  const here = document.currentScript.src
  /** How far the head of a pose lies from that of 'idle', in art pixels. */
  const POSES = { hips: [14, 1], 'finger-wag': [2, -4], 'arms-crossed': [-1, -2], facepalm: [0, -2], whoa: [22, -1], whisper: [44, 0], 'look-far': [2, -4], 'look-up': [9, -8], think: [2, 0], 'bust-surprised': [35, 1], 'bust-welcome': [55, 3], 'bust-think': [8, -2], 'mug-peek': [-3, -1], 'thumbs-up': [13, 2], celebrate: [55, 15] }
  const OWN_FACE = ['facepalm', 'whoa', 'whisper', 'look-far', 'look-up', 'think', 'bust-surprised', 'bust-think', 'mug-peek', 'celebrate'] // these have their mouth and eyes drawn in
  const [EYE, SHUT, MOUTH] = [[105, 112], [29, 94], [111, 155]] // in 'idle'
  const MOUTHS = ['closed', 'small', 'open', 'wide', 'round', 'fv']
  const art = {}
  const forms = {}
  const load = (name) => {
    const i = (art[name] = new Image())
    i.src = new URL(`kape/${name}.webp`, here).href
    return i.decode()
  }
  const ready = Promise.all([...Object.keys(POSES), ...MOUTHS.map((m) => `mouth-${m}`), 'shut'].map(load)).then(() => Object.keys(POSES).forEach((n) => (forms[n] = form(art[n]))))

  /** The way each pixel faces: as if every shape inside an outline were a cushion, on a body that is round as a whole. */
  const form = (pic) => {
    const [w, h] = [pic.width, pic.height]
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
    const p = c.getContext('2d', { willReadFrequently: true })
    p.drawImage(pic, 0, 0)
    const d = p.getImageData(0, 0, w, h).data
    const far = (edge, most) => {
      const f = new Float32Array(w * h).fill(most)
      for (let i = 0; i < w * h; i++) if (edge(i)) f[i] = 0
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x
        if (!x || !y || x === w - 1) f[i] = Math.min(f[i], 1)
        else f[i] = Math.min(f[i], f[i - 1] + 1, f[i - w] + 1, f[i - w - 1] + 1.41, f[i - w + 1] + 1.41)
      }
      for (let y = h - 2; y >= 0; y--) for (let x = w - 2; x > 0; x--) {
        const i = y * w + x
        f[i] = Math.min(f[i], f[i + 1] + 1, f[i + w] + 1, f[i + w + 1] + 1.41, f[i + w - 1] + 1.41)
      }
      return f
    }
    const all = far((i) => d[i * 4 + 3] < 128, 46)
    const each = far((i) => d[i * 4 + 3] < 128 || d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2] < 96, 15)
    let high = new Float32Array(w * h)
    for (let i = 0; i < w * h; i++) high[i] = 46 * Math.sqrt(1 - (1 - all[i] / 46) ** 2) * 0.8 + 15 * Math.sqrt(1 - (1 - each[i] / 15) ** 2) * 0.42
    for (let n = 0; n < 12; n++) {
      const soft = high.slice()
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x
        soft[i] = (high[i] * 4 + (high[i - 1] + high[i + 1] + high[i - w] + high[i + w]) * 2 + high[i - w - 1] + high[i - w + 1] + high[i + w - 1] + high[i + w + 1]) / 16
      }
      high = soft
    }
    const n = new Float32Array(w * h * 3)
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      if (d[i * 4 + 3] < 128) continue
      const [a, b] = [(high[i - 1] - high[i + 1]) * 0.62, (high[i - w] - high[i + w]) * 0.62]
      const l = Math.hypot(a, b, 1)
      n.set([a / l, b / l, 1 / l], i * 3)
    }
    return n
  }

  /** The mouths of a word, from its letters. */
  const shapes = (word) => {
    const all = []
    for (const c of word.toLowerCase().replace(/[^a-z]/g, '')) {
      const m = 'a'.includes(c) ? 'open' : 'eiy'.includes(c) ? 'wide' : 'ouwq'.includes(c) ? 'round' : 'fv'.includes(c) ? 'fv' : 'mbp'.includes(c) ? 'closed' : 'small'
      if (all.at(-1) !== m) all.push(m)
    }
    return all.length ? all : ['small']
  }
  const mouth = (now, say) => {
    const w = say.find(([a, b]) => now >= a - 0.03 && now < b)
    if (!w) return 'closed'
    const all = shapes(w[2])
    return all[Math.min(all.length - 1, Math.floor(((now - w[0] + 0.03) / (w[1] - w[0] + 0.03)) * all.length))] ?? 'open'
  }
  const at = (now, list) => list.reduce((last, k) => (now >= k[0] - 1e-6 ? k : last), list[0])

  /** How it stands at a moment: the pose, and by how many art pixels it is off its place (a hop at each new pose, a nod, its breath). */
  const stand = (now, { pose, say = [] }) => {
    const [since, name] = at(now, pose)
    const s = now - since
    let y = since < 0 || s > 0.5 ? 0 : s < 0.034 ? 3 : -7 * Math.exp(-s * 13) * Math.cos(s * 26)
    for (const [a, , , hard] of say) {
      const k = (now - a + 0.05) / 0.24
      if (hard && k > 0 && k < 1) y += 3 * Math.sin(k * Math.PI)
    }
    return { name, y: Math.round(y + 0.9 * Math.sin(now * 2.2)) }
  }

  // KAPE is in the picture twelve times, each time another way: the last thirty are kept
  const kept = Array.from({ length: 30 }, () => ({ lit: document.createElement('canvas'), last: '', used: 0 })).map((k) => ({ ...k, paint: k.lit.getContext('2d', { willReadFrequently: true }) }))
  let lit = kept[0].lit
  let clock = 0
  /** The picture of a pose with its face and its light, made anew only when one of them changes. */
  const figure = (name, face, shut, { fill, lift = [0, 0, 0], lamps = [] }) => {
    const key = [name, face, shut, ...fill, ...lift, ...lamps.flatMap((l) => [l.x, l.y, l.z, l.soft ?? 0, ...l.color])].map((v) => (typeof v === 'number' ? v.toFixed(3) : v)).join('|')
    const pic = art[name]
    const [w, h] = [pic.width, pic.height]
    const same = kept.find((k) => k.last === key)
    const keep = same ?? kept.reduce((a, b) => (b.used < a.used ? b : a))
    keep.used = ++clock
    lit = keep.lit
    if (same) return [w, h]
    keep.last = key
    const paint = keep.paint
    if (lit.width !== w || lit.height !== h) (lit.width = w), (lit.height = h)
    paint.clearRect(0, 0, w, h)
    paint.drawImage(pic, 0, 0)
    const [dx, dy] = POSES[name]
    if (face) {
      const m = art[`mouth-${face}`]
      paint.drawImage(m, MOUTH[0] + dx - (m.width >> 1), MOUTH[1] + dy - (m.height > 4 ? 3 : 1))
      if (shut) paint.drawImage(art.shut, SHUT[0] + dx, SHUT[1] + dy)
    }
    const image = paint.getImageData(0, 0, w, h)
    const [d, n] = [image.data, forms[name]]
    // lamps are kept as if the figure were 100 art pixels from head to belly: near ones fall off along it
    const all = lamps.filter((l) => l.color[0] + l.color[1] + l.color[2] > 0.004)
    const [ex, ey] = [EYE[0] + dx, EYE[1] + dy]
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const o = i * 4
      if (d[o + 3] < 8) continue
      let [r, g, b] = fill
      for (const { x: lx, y: ly, z: lz, color, soft = 0.25 } of all) {
        const [vx, vy, vz] = [lx - (x - ex) / 100, ly - (y - ey) / 100, lz]
        const near = 1 / Math.max(0.12, vx * vx + vy * vy + vz * vz)
        const k = Math.max(0, ((n[i * 3] * vx + n[i * 3 + 1] * vy + n[i * 3 + 2] * vz) * Math.sqrt(near) + soft) / (1 + soft)) * Math.min(near, 3)
        r += color[0] * k
        g += color[1] * k
        b += color[2] * k
      }
      // the light falls in steps, as it is painted in pixels
      const step = 1 + (((Math.round((r + g + b) * 5 + ((x + y) % 2) * 0.35) / 5) - (r + g + b)) / Math.max(0.2, r + g + b)) * 0.8
      r *= step
      g *= step
      b *= step
      // bright light rolls off as on film, it never clips
      const roll = (v) => (v < 0.72 ? v : 0.72 + 0.28 * (1 - Math.exp(-(v - 0.72) / 0.28)))
      d[o] = 255 * roll(((d[o] / 255) ** 1.12) * r + lift[0])
      d[o + 1] = 255 * roll(((d[o + 1] / 255) ** 1.12) * g + lift[1])
      d[o + 2] = 255 * roll(((d[o + 2] / 255) ** 1.12) * b + lift[2])
    }
    paint.putImageData(image, 0, 0)
    return [w, h]
  }
  const draw = (g, now, act) => {
    const { x, y, pix = 3, say = [], blink = [], light = { fill: [1, 1, 1] } } = act
    const st = stand(now, act)
    const [dx, dy] = POSES[st.name]
    const own = OWN_FACE.includes(st.name)
    const [w, h] = figure(st.name, own ? null : mouth(now, say), !own && blink.some((b) => now >= b && now < b + 0.12), light)
    const was = g.imageSmoothingEnabled
    const real = Math.hypot(g.getTransform().a, g.getTransform().b) * pix
    g.imageSmoothingEnabled = real < 1 || Math.abs(real - Math.round(real)) > 0.02
    const [cx, cy] = act.part ?? [0, 0] // from this column and row of the art on
    if (cx < w && cy < h) g.drawImage(lit, cx, cy, w - cx, h - cy, x - (EYE[0] + dx - cx) * pix, y - (EYE[1] + dy - cy) * pix + st.y * pix, (w - cx) * pix, (h - cy) * pix)
    g.imageSmoothingEnabled = was
  }
  /** Where a spot of a pose's picture is in the picture now, for things that lie on it or come from it: [111, 155] of a pose, moved by its POSES, is its mouth. */
  const where = (now, act, [px, py]) => {
    const st = stand(now, act)
    const [dx, dy] = POSES[st.name]
    return [act.x + (px - EYE[0] - dx) * (act.pix ?? 3), act.y + (py - EYE[1] - dy + st.y) * (act.pix ?? 3)]
  }
  return { ready, draw, where, stand, POSES }
})()
