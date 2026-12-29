// KAPE, the pixel speaker of this Style. A Scene loads it after kc-parts.js and before motion.js. Its pictures are in kape/, one
// pixel of the art to one pixel of the file, and are only ever drawn at a whole number times that size, never smoothed or stretched.
//
//   kape.draw(g, now, { x, y, pix: 3, pose: [[0, 'idle'], [1.2, 'point-up']], say, blink: [2.1], light })
//
// x, y: where the middle between its eyes is. pose: from when it stands how. say: [[from, to, word, 1 when stressed], ...],
// the list the pill shows too: it moves the mouth and nods the head. A face changes from one Frame to the next, as pixels do.
const kape = (() => {
  const here = document.currentScript.src
  /** How far the head of a pose lies from that of 'idle', in art pixels. */
  const POSES = { idle: [-1, 0], present: [-1, 1], 'mug-peek': [-3, -1], facepalm: [-3, 1], phone: [-4, 4], walk: [27, 3], 'walk-b': [35, 0], 'look-far': [1, -6], whoa: [21, 0], magnify: [42, 3], jump: [48, -5], 'empty-wallet': [0, 5], 'look-up': [7, 11], 'thumbs-up': [13, 2], celebrate: [53, 14] }
  const OWN_FACE = ['mug-peek', 'facepalm', 'whoa', 'magnify', 'jump', 'look-up'] // these have their mouth and eyes drawn in
  const [EYE, SHUT, MOUTH] = [[105, 112], [29, 94], [111, 155]] // in 'idle'
  const MOUTHS = ['closed', 'small', 'open', 'wide', 'round', 'fv']
  const art = {}
  const load = (name) => {
    const i = (art[name] = new Image())
    i.src = new URL(`kape/${name}.webp`, here).href
    return i.decode()
  }
  const ready = Promise.all([...Object.keys(POSES), ...MOUTHS.filter((m) => m !== 'closed').map((m) => `mouth-${m}`), 'shut'].map(load))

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
    let all = shapes(w[2])
    const most = Math.max(1, Math.round((w[1] - w[0]) * 14)) // a mouth stays for two Frames
    if (all.length > most) all = all.filter((m) => m !== 'small').slice(0, most)
    return all[Math.min(all.length - 1, Math.floor(((now - w[0] + 0.03) / (w[1] - w[0] + 0.03)) * all.length))] ?? 'open'
  }
  const at = (now, list, none) => list.reduce((last, k) => (now >= k[0] - 1e-6 ? k : last), none ?? list[0])

  const layers = new Map()
  const layer = (name, w, h) => {
    if (!layers.has(name)) layers.set(name, document.createElement('canvas'))
    const c = layers.get(name)
    if (c.width !== w || c.height !== h) (c.width = w), (c.height = h)
    const p = c.getContext('2d')
    p.globalCompositeOperation = 'source-over'
    p.globalAlpha = 1
    p.imageSmoothingEnabled = false
    p.clearRect(0, 0, w, h)
    return p
  }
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
  const draw = (g, now, act) => {
    const { x, y, pix = 3, say = [], blink = [], light } = act
    const st = stand(now, act)
    const [dx, dy] = POSES[st.name]
    const pic = art[st.name]
    const [w, h] = [pic.width, pic.height]
    const p = layer('body', w, h)
    p.drawImage(pic, 0, 0)
    if (!OWN_FACE.includes(st.name)) {
      const how = mouth(now, say)
      const m = art[`mouth-${how}`]
      if (how !== 'closed') p.drawImage(m, MOUTH[0] + dx - (m.width >> 1), MOUTH[1] + dy - (m.height > 4 ? 3 : 1))
      if (blink.some((b) => now >= b && now < b + 0.12)) p.drawImage(art.shut, SHUT[0] + dx, SHUT[1] + dy)
    }
    if (light) {
      const lit = layer('light', w, h)
      const eye = EYE[1] + dy
      const wash = (how, color, from, to, k) => {
        if (k <= 0) return
        const f = lit.createLinearGradient(0, from, 0, to)
        f.addColorStop(0, color)
        f.addColorStop(1, color + '00')
        lit.globalCompositeOperation = how
        lit.globalAlpha = k
        lit.fillStyle = f
        lit.fillRect(0, 0, w, h)
        lit.globalAlpha = 1
      }
      lit.drawImage(p.canvas, 0, 0)
      lit.globalCompositeOperation = 'multiply'
      lit.fillStyle = light.shade
      lit.fillRect(0, 0, w, h)
      for (const [color, k] of light.top) wash('overlay', color, eye - 112, eye + 110, k), wash('soft-light', color, eye - 112, eye + 190, k)
      lit.globalCompositeOperation = 'destination-in'
      lit.drawImage(p.canvas, 0, 0)
      // its edge towards the light: the pixels with nothing above them
      for (const [color, k, ex, ey] of light.edge ?? []) {
        if (k <= 0) continue
        const e = layer('edge', w, h)
        e.drawImage(pic, 0, 0)
        e.globalCompositeOperation = 'destination-out'
        e.drawImage(pic, ex, ey)
        e.globalCompositeOperation = 'source-in'
        e.fillStyle = color
        e.fillRect(0, 0, w, h)
        lit.globalCompositeOperation = 'lighter'
        lit.globalAlpha = k
        lit.drawImage(e.canvas, 0, 0)
        lit.globalAlpha = 1
      }
      lit.globalCompositeOperation = 'source-over'
      p.clearRect(0, 0, w, h)
      p.drawImage(lit.canvas, 0, 0)
    }
    const was = g.imageSmoothingEnabled
    const real = Math.hypot(g.getTransform().a, g.getTransform().b) * pix
    g.imageSmoothingEnabled = real < 1 || Math.abs(real - Math.round(real)) > 0.02
    g.drawImage(p.canvas, x - (EYE[0] + dx) * pix, y - (EYE[1] + dy) * pix + st.y * pix, w * pix, h * pix)
    g.imageSmoothingEnabled = was
  }
  /** Where a spot of the 'idle' picture is in the picture, for things that lie on it or hang from it: [105, 2] is the top of its hair. */
  const where = (now, act, [px, py]) => [act.x + (px - EYE[0]) * (act.pix ?? 3), act.y + (py - EYE[1] + stand(now, act).y) * (act.pix ?? 3)]
  /** Its shadow on what it stands on: the same outline, laid down. x, y: its feet. lean, flat: how the light throws it. */
  const cast = (g, now, act, { lean = 0.7, flat = 0.34, k = 0.4, flip = 1 } = {}) => {
    const { name } = stand(now, act)
    const pic = art[name]
    const key = `cast-${name}`
    if (!layers.has(key)) {
      const p = layer(key, pic.width, pic.height)
      p.drawImage(pic, 0, 0)
      p.globalCompositeOperation = 'source-in'
      p.fillStyle = '#1a0d04'
      p.fillRect(0, 0, pic.width, pic.height)
    }
    const { pix = 3 } = act
    const [dx] = POSES[name]
    g.save()
    g.translate(act.x, act.y)
    g.transform(flip * pix, 0, -lean * pix, flat * pix, 0, 0)
    g.globalAlpha *= k
    g.imageSmoothingEnabled = true
    g.drawImage(layers.get(key), -(EYE[0] + dx), -pic.height)
    g.restore()
  }
  /** How far its soles are under its eyes in a pose, in art pixels. */
  const tall = (name) => art[name].height - EYE[1] - POSES[name][1]
  return { ready, cast, tall, draw, where, stand, POSES }
})()
