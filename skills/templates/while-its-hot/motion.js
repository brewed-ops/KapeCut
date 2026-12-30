// The motion helper of this Style. A Scene loads it after kc-parts.js and kape.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. Fonts and the place are found beside this file.
//
//   motion.speaker(null)                        KAPE speaks, or: motion.speaker(kcVideo('../speaker.mp4')) for a Video file
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 16 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  const face = (name, file, weight, style = 'normal') => {
    const f = new FontFace(name, `url("${new URL(`fonts/${file}`, here).href}")`, { weight, style })
    document.fonts.add(f)
    return f.load()
  }
  const fonts = Promise.all([face('Hot Sans', 'sora.woff2', '100 800'), face('Hot Serif', 'bodoni-moda.woff2', '400 700'), face('Hot Serif', 'bodoni-moda-italic.woff2', '400 700', 'italic')])
  const C = { ink: '#fffaf2', hot: '#ff8a1f', warm: '#ff5a1c', cool: '#c23c8c', cold: '#4a63c8', off: '#2a2f3b', paper: '#f6f1e6', dark: '#14151c' }
  const RAD = Math.PI / 180

  // ---- numbers ----
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k))
  const out = (k, n = 4) => 1 - (1 - clamp(k)) ** n
  const into = (k, n = 3) => clamp(k) ** n
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))
  /** A spring s seconds after it was let go: 0 to 1, past it and back. k: how stiff, d: how soon it is still. */
  const spring = (s, k = 420, d = 17) => {
    if (s <= 0) return 0
    const w = Math.sqrt(k)
    const z = Math.min(0.999, d / (2 * w))
    const wd = w * Math.sqrt(1 - z * z)
    return 1 - Math.exp(-z * w * s) * (Math.cos(wd * s) + ((z * w) / wd) * Math.sin(wd * s))
  }
  /** The way in of a Part, u: a moment. The Style's own spring for 'pop' (or the stiffness given), KapeCut's curve for an ease the user picked. */
  const enter = (part, u, own = 'pop', k, d) => {
    const s = u - part.from
    if (s <= 0) return 0
    if (part.ease === undefined || part.ease === own) return spring(s, k, d)
    return s >= 0.5 ? 1 : (kcParts.EASES[part.ease] ?? kcParts.EASES.calm)(s / 0.5)
  }
  /** A knock s seconds ago: up at once, then swinging out. */
  const ring = (s, speed = 26, dies = 9) => (s <= 0 ? 0 : Math.exp(-dies * s) * Math.sin(speed * s))
  const blend = (a, b, k) => {
    const n = (c) => (c.length === 4 ? [...c.slice(1)].map((v) => parseInt(v + v, 16)) : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
    const [p, q] = [n(a), n(b)]
    return '#' + p.map((v, i) => Math.round(mix(v, q[i], clamp(k))).toString(16).padStart(2, '0')).join('')
  }

  // ---- the page and the camera ----
  let main, W, H, S, scale
  const sheets = new Map()
  /** A canvas of the picture's size, kept by name. */
  const sheet = (name, w = main.canvas.width, h = main.canvas.height) => {
    if (!sheets.has(name)) sheets.set(name, Object.assign(document.createElement('canvas'), { width: w, height: h }))
    return sheets.get(name)
  }
  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    S = Math.min(W, H)
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    main = c.getContext('2d')
    return { g: main, W, H, S }
  }
  let live = null // the speaker's Video file, when there is one
  let dry = false
  let now = 0 // the Frame's own time: what changes from one Frame to the next (a pose, a mouth) goes by it, so it never blurs
  let marks = []
  /** Every move says where it is: film compares two moments to know how fast the picture moves. */
  const mark = (g, x, y) => {
    const m = g.getTransform()
    marks.push([m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f])
  }
  const SHUTTER = 0.024 // s that a Frame is open
  const film = (draw) => (t, parts) => {
    if (live) return live.frameAt(Math.max(0, t + (parts.speaker?.startAt ?? 0))).then((frame) => ((live.frame = frame), paintFrame(draw, t, parts)))
    paintFrame(draw, t, parts)
  }
  const paintFrame = (draw, t, parts) => {
    now = t
    const at = (u) => {
      dry = true
      marks = []
      main.setTransform(scale, 0, 0, scale, 0, 0)
      draw(main, u, parts)
      dry = false
      return marks
    }
    const [ends, before] = [at(t), at(Math.max(0, t - SHUTTER))]
    const [w, h] = [main.canvas.width, main.canvas.height]
    const near = ([x, y]) => x > -w * 0.4 && x < w * 1.4 && y > -h * 0.3 && y < h * 1.3
    let far = 0
    if (ends.length === before.length) ends.forEach((p, i) => (near(p) || near(before[i])) && (far = Math.max(far, Math.hypot(p[0] - before[i][0], p[1] - before[i][1]))))
    const n = far < 3 * scale ? 1 : Math.round(clamp(far / (5 * scale), 4, 16))
    const one = (ctx, u) => {
      ctx.save()
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      ctx.clearRect(0, 0, W, H)
      draw(ctx, u, parts)
      ctx.restore()
    }
    main.setTransform(1, 0, 0, 1, 0, 0)
    if (n === 1) one(main, t)
    else {
      const layer = sheet('layer').getContext('2d')
      main.clearRect(0, 0, w, h)
      for (let i = 0; i < n; i++) {
        one(layer, Math.max(0, t - (SHUTTER * (n - 1 - i)) / n))
        main.globalAlpha = 1 / (i + 1)
        main.drawImage(layer.canvas, 0, 0)
      }
      main.globalAlpha = 1
    }
    grain(t)
  }
  /** A fine grain over all of it: it keeps the soft grounds free of bands. */
  const grain = (t) => {
    if (!sheets.has('grain')) {
      const c = sheet('grain', 256, 256)
      const ctx = c.getContext('2d')
      const px = ctx.createImageData(256, 256)
      for (let i = 0; i < 65536; i++) {
        const v = hash(i * 0.731) < 0.5 ? 0 : 255
        px.data.set([v, v, v, 1 + hash(i * 1.37) * 5], i * 4)
      }
      ctx.putImageData(px, 0, 0)
    }
    const f = Math.floor(t * 30 + 0.5)
    main.save()
    main.setTransform(1, 0, 0, 1, -Math.floor(hash(f) * 256), -Math.floor(hash(f + 0.5) * 256))
    main.fillStyle = main.createPattern(sheets.get('grain'), 'repeat')
    main.fillRect(0, 0, main.canvas.width + 256, main.canvas.height + 256)
    main.restore()
  }
  /** What the hits do to the camera: [[when, how hard, from which side in degrees], ...]. */
  const shake = (u, hits) => {
    const cam = { x: 0, y: 0, r: 0, zoom: 1 }
    for (const [at, hard, side = 90] of hits) {
      const k = ring(u - at, 58, 10) * hard * S
      cam.x += Math.cos(side * RAD) * k
      cam.y += Math.sin(side * RAD) * k
      cam.r += (ring(u - at, 41, 9) * hard * 22 * (hash(at) < 0.5 ? -1 : 1)) || 0
      cam.zoom += Math.abs(ring(u - at, 9, 7)) * hard * 0.9
    }
    return cam
  }
  const camera = (g, { x = 0, y = 0, r = 0, zoom = 1 }, draw, [cx, cy] = [W / 2, H / 2]) => {
    g.save()
    g.translate(cx + x, cy + y)
    g.rotate(r * RAD)
    g.scale(zoom, zoom)
    g.translate(-cx, -cy)
    draw()
    g.restore()
  }
  const put = (g, x, y, r, sx, sy, draw) => {
    g.save()
    g.translate(x, y)
    if (r) g.rotate(r * RAD)
    g.scale(sx, sy)
    draw()
    g.restore()
  }

  /** A soft shadow or a soft light: w wide, h high, k strong. */
  const shadow = (g, x, y, w, h, k, color = '6,7,10') => {
    if (dry || k <= 0) return
    put(g, x, y, 0, w / 2, h / 2, () => {
      const soft = g.createRadialGradient(0, 0, 0, 0, 0, 1)
      for (const [at, a] of [[0, 1], [0.35, 0.72], [0.65, 0.28], [0.85, 0.07], [1, 0]]) soft.addColorStop(at, `rgba(${color},${a * k})`)
      g.fillStyle = soft
      g.fillRect(-1, -1, 2, 2)
    })
  }

  // ---- words: a wide sans, and a high-contrast serif for the word that matters, written *so* ----
  const setFont = (g, px, serif, weight = 700) => {
    g.font = serif ? `italic 500 ${px * 1.12}px 'Hot Serif'` : `${weight} ${px}px 'Hot Sans'`
    g.letterSpacing = `${(serif ? -0.035 : -0.05) * px}px`
  }
  /** A line as its words: [{ text, serif, x, w }], and how wide it is, at size 1. */
  const lines = new Map()
  const setLine = (line, weight = 700) => {
    const key = `${weight}|${line}`
    if (!lines.has(key)) {
      let x = 0
      const words = []
      main.save()
      for (const raw of line.split(' ')) {
        const serif = raw.startsWith('*')
        const word = raw.replaceAll('*', '')
        setFont(main, 100, serif, weight)
        const w = main.measureText(word).width / 100
        words.push({ text: word, serif, x, w })
        x += w + 0.25
      }
      main.restore()
      lines.set(key, { words, w: Math.max(0.01, x - 0.25) })
    }
    return lines.get(key)
  }
  const word = (g, w, x, y, px, color, weight = 700) => {
    setFont(g, px, w.serif, weight)
    g.fillStyle = color
    g.fillText(w.text, x, y)
  }
  /**
   * Words woven into the place. Behind the speaker (in 'between') they come out from behind the body, before it (in 'front') they come from
   * the camera and land. gone: the moment they leave the way they came. at: 0 left, 0.5 middle, 1 right.
   */
  const weave = (g, u, part, { near = false, at = 0.5, weight = 700, gone = Infinity, color = part.color, dim = 1 } = {}) => {
    if (u < part.from || u > part.to) return
    const line = setLine(part.text, weight)
    const px = Math.min(part.size, part.w / line.w)
    const x0 = part.x + (part.w - line.w * px) * at
    const y = part.y + part.h * 0.76
    line.words.forEach((one, i) => {
      const s = u - part.from - i * 0.09
      if (s <= 0) return
      const k = part.ease === undefined || part.ease === 'pop' ? spring(s, near ? 340 : 230, near ? 25 : 22) : enter({ ...part, from: part.from + i * 0.09 }, u)
      const leave = into((u - gone - i * 0.03) / 0.22, 2)
      const [mx, my] = [x0 + (one.x + one.w / 2) * px, y]
      const from = near ? [mx + (mx - W / 2) * 0.5, my + S * 0.1] : [mix(W / 2, mx, 0.25), my + S * 0.05]
      const big = (near ? mix(1.75, 1, k) : mix(0.72, 1, k)) * (near ? 1 + leave * 0.8 : 1 - leave * 0.3)
      const [x, yy] = [mix(from[0], mx, k) + (near ? 0 : (W / 2 - mx) * leave * 0.7), mix(from[1], my, k)]
      if (dry) return mark(g, x, yy), mark(g, x + one.w * px * 0.5 * big, yy)
      put(g, x, yy, 0, big, big, () => {
        g.globalAlpha = clamp(smooth(s / 0.1) * (1 - leave)) * dim
        g.shadowColor = near ? 'rgba(8,6,16,.55)' : 'rgba(8,6,16,.35)'
        g.shadowBlur = S * (near ? 0.03 : 0.045) * scale
        g.shadowOffsetY = S * (near ? 0.012 : 0) * scale
        word(g, one, (-one.w * px) / 2, 0, px, color, weight)
      })
    })
  }
  /** The word being said: cut in on the Frame, never blurred. say: [[from, to, word, stressed], ...]. */
  const caption = (g, u, part, say) => {
    if (u < part.from || u > part.to || dry) return
    const one = say.filter(([a]) => now >= a - 0.02).at(-1)
    if (!one || now > one[1] + 0.34) return
    const line = setLine(one[2], 600)
    const px = Math.min(part.size, part.w / line.w) * (0.92 + 0.08 * spring(now - one[0] + 0.02, 700, 30))
    g.save()
    g.shadowColor = 'rgba(6,5,12,.85)'
    g.shadowBlur = S * 0.02 * scale
    for (let n = 0; n < 2; n++) for (const w of line.words) word(g, w, part.x + part.w / 2 + (w.x - line.w / 2) * px, part.y + part.h / 2 + px * 0.34, px, part.color, 600)
    g.restore()
  }

  // ---- the number: how hot the coffee is. It is the lamp of the place: what it loses, the whole picture loses ----
  // degrees, the light it throws, its own face, how strongly it burns
  const HEAT = [[20, '#33406a', '#39415a', 0], [27, '#3a53c0', '#7d8cc4', 0.16], [40, '#6a4ee0', '#c3b4ff', 0.45], [52, '#d23a8e', '#ffc4dc', 0.62], [66, '#ff4a26', '#ffdcc2', 0.85], [92, '#ff8420', '#fff3dc', 1]]
  /** The light at so many degrees: { glow, face, k }. */
  const heat = (deg) => {
    const i = Math.max(1, HEAT.findIndex(([d]) => d >= deg) < 0 ? HEAT.length - 1 : HEAT.findIndex(([d]) => d >= deg))
    const [a, b] = [HEAT[i - 1], HEAT[i]]
    const q = clamp((deg - a[0]) / (b[0] - a[0]))
    return { glow: blend(a[1], b[1], q), face: blend(a[2], b[2], q), k: mix(a[3], b[3], q) }
  }
  let halo = null
  /** The light around the number: wide blurs are slow, so it is made once for each number and colour, not for each moment inside a Frame. */
  const aura = (text, part, glow) => {
    const key = [text, part.size, part.w, glow].join('|')
    if (halo?.key === key) return halo
    const [edge, up] = [S * 0.34, S * 0.34 + part.size * 0.8]
    const c = halo?.c ?? document.createElement('canvas')
    c.width = Math.ceil((part.w + edge * 2) * scale)
    c.height = Math.ceil((up + S * 0.34) * scale)
    const g = c.getContext('2d')
    g.scale(scale, scale)
    g.font = `800 ${part.size}px 'Hot Sans'`
    g.letterSpacing = `${-0.07 * part.size}px`
    g.globalCompositeOperation = 'lighter'
    g.fillStyle = g.shadowColor = glow
    for (const [soft, a] of [[0.2, 0.55], [0.09, 0.6], [0.03, 0.7]]) {
      g.shadowBlur = S * soft * scale
      g.globalAlpha = a
      g.fillText(text, edge, up, part.w)
    }
    return (halo = { key, c, edge, up })
  }
  const rgb = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 1.4)
  /**
   * The number itself, hung from two wires. deg: what it shows; on: 0 to 1, how much of its light is on; swing: degrees.
   * The words of the Part stay, only its first number runs.
   */
  const number = (g, u, part, deg, { on = 1, swing = 0, dx = 0, dy = 0 } = {}) => {
    if (u < part.from || u > part.to) return
    const text = part.text.replace(/\d+/, Math.round(deg))
    const [cx, base] = [part.x + part.w / 2 + dx, part.y + part.h * 0.88 + dy]
    if (dry) return mark(g, cx + swing * S * 0.02, base)
    const { glow, face, k } = heat(deg)
    const b = k * on
    g.save()
    g.translate(cx, part.y + dy - S * 0.9)
    g.rotate(swing * RAD)
    g.translate(-cx, -(part.y + dy - S * 0.9))
    g.font = `800 ${part.size}px 'Hot Sans'`
    g.letterSpacing = `${-0.07 * part.size}px`
    const w = Math.min(part.w, g.measureText(text).width)
    const x = cx - w / 2
    g.strokeStyle = 'rgba(10,10,16,.9)'
    g.lineWidth = S * 0.0035
    for (const q of [0.22, 0.6]) {
      g.beginPath()
      g.moveTo(x + w * q, part.y + dy - S)
      g.lineTo(x + w * q, base - part.size * 0.62)
      g.stroke()
    }
    // its dark body, a little deep, then the lit face
    g.fillStyle = blend('#12131a', glow, 0.35 * b)
    for (let i = 5; i > 0; i--) g.fillText(text, x + i * S * 0.0016, base + i * S * 0.0022, part.w)
    if (b > 0.02) {
      const { c, edge, up } = aura(text, part, glow)
      g.save()
      g.globalCompositeOperation = 'lighter'
      g.globalAlpha = b
      g.drawImage(c, x - edge, base - up, c.width / scale, c.height / scale)
      g.restore()
    }
    // the edge first and the face over it: the shapes of a figure overlap, and their edges are not to be seen inside
    g.strokeStyle = blend('#56607a', glow, clamp(b * 2))
    g.lineWidth = S * 0.009
    g.lineJoin = 'round'
    g.strokeText(text, x, base, part.w)
    g.fillStyle = blend(C.off, face, clamp(b * 1.5 + 0.02))
    g.fillText(text, x, base, part.w)
    g.restore()
  }

  // ---- a figure of this film's own, in KAPE's place ----
  let own = null
  const layers = {}
  const layer = (name, w, h) => {
    const c = (layers[name] ??= document.createElement('canvas'))
    if (c.width !== w || c.height !== h) (c.width = w), (c.height = h)
    const p = c.getContext('2d')
    p.setTransform(1, 0, 0, 1, 0, 0)
    p.globalCompositeOperation = 'source-over'
    p.globalAlpha = 1
    p.clearRect(0, 0, w, h)
    return p
  }
  let drawn = ''
  /** Who is in the picture: KAPE, or the figure given to motion.yours, with the light of the place laid on it. all: as kape.draw takes it. */
  const someone = (g, u, all) => {
    if (!own) return kape.draw(g, u, all)
    const { x, y, pix, light = {}, blink = [] } = all
    const [since, pose] = all.pose.reduce((last, k) => (u >= k[0] - 1e-6 ? k : last), all.pose[0])
    const m = g.getTransform()
    const q = Math.ceil(clamp(Math.hypot(m.a, m.b) * pix, 0.5, 4) * 2) / 2
    const [w, h] = [600 * q, 720 * q]
    const key = JSON.stringify([u, pose, q, light], (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v))
    if (key !== drawn) {
      drawn = key
      const p = layer('own', w, h)
      p.setTransform(q, 0, 0, q, 300 * q, 300 * q)
      p.lineJoin = p.lineCap = 'round'
      p.save()
      own(p, { pose, since: u - since, now: u, blink: blink.some((b) => u >= b && u < b + 0.12) })
      p.restore()
      const map = layer('map', w, h)
      const css = (c, k = 1) => `rgb(${c.map((v) => Math.round(255 * clamp(v * k))).join(',')})`
      map.fillStyle = css(light.fill, 1.1)
      map.fillRect(0, 0, w, h)
      map.globalCompositeOperation = 'lighter'
      const behind = []
      for (const l of light.lamps) {
        const bright = Math.max(...l.color)
        if (bright < 0.02) continue
        if (l.z < 0) { behind.push(l); continue }
        const [cx, cy, far] = [(300 + l.x * 100) * q, (300 + l.y * 100) * q, 620 * q]
        const f = map.createRadialGradient(cx, cy, 0, cx, cy, far)
        for (let i = 0; i <= 12; i++) f.addColorStop(i / 12, css(l.color, (0.5 * Math.min(3, 1 / Math.max(0.12, (6.2 * i / 12) ** 2 + l.z * l.z))) * (1 - i / 12)))
        map.fillStyle = f
        map.fillRect(0, 0, w, h)
      }
      const lit = layer('lit', w, h)
      lit.drawImage(layers.own, 0, 0)
      lit.globalCompositeOperation = 'multiply'
      lit.drawImage(layers.map, 0, 0)
      lit.globalCompositeOperation = 'destination-in'
      lit.drawImage(layers.own, 0, 0)
      // the side of it that looks to a light: what is left when its own shape, a little further from the light, is taken away
      const rim = (color, k, dx, dy) => {
        if (k <= 0.01) return
        const e = layer('rim', w, h)
        e.drawImage(layers.own, 0, 0)
        e.globalCompositeOperation = 'destination-out'
        e.drawImage(layers.own, dx * q, dy * q)
        e.globalCompositeOperation = 'source-in'
        e.fillStyle = color
        e.fillRect(0, 0, w, h)
        lit.globalCompositeOperation = 'lighter'
        lit.globalAlpha = Math.min(1, k)
        lit.drawImage(layers.rim, 0, 0)
        lit.globalAlpha = 1
      }
      for (const l of behind) {
        const [bright, far] = [Math.max(...l.color), Math.hypot(l.x, l.y) || 1]
        rim(css(l.color, 1 / bright), 0.5 * Math.min(1.5, bright / Math.max(0.5, far * far + l.z * l.z)), (-3.5 * l.x) / far, (-3.5 * l.y) / far)
      }
    }
    const s = u - since
    const hop = 0.9 * Math.sin(u * 2.2) - (since < 0 || s > 0.5 ? 0 : 7 * Math.exp(-s * 13) * Math.cos(s * 26))
    g.drawImage(layers.lit, x - 300 * pix, y + (hop - 300) * pix, 600 * pix, 720 * pix)
  }
  let shots = null
  /**
   * What this film brings instead of KAPE and the photos of the cup. Call it after motion.speaker(null), in every Scene, with the same functions.
   * figure(g, { pose, since, now, blink }): draws the one this film is about. The middle between its eyes is at 0, 0,
   * the top of its head at -112, its soles at 270 (214 when it sits), its body 95 to each side; it has 300 to each side and above it. pose: the name the Scene gives
   * for this moment, since: for how many seconds. Give it plain colours in full light: the light of the place is laid on it here.
   * shots(g, n): photo n, 0 to 11, drawn from corner to corner of a box of 400 x 500.
   */
  const yours = (mine) => { own = mine.figure ?? own; shots = mine.shots ?? shots }

  // ---- the place ----
  const pics = {}
  const picture = (name) => {
    const i = (pics[name] = new Image())
    i.src = new URL(`place/${name}.webp`, here).href
    return i.decode()
  }
  const PLACE = ['a', 'a-glow', 'b', 'b-glow', 'cup', 'cup-glow', 'bare', 'bare-glow', 'shots']
  /** cut: true for a video with a clear ground (a .webm with alpha): then the place, the number and the words lie behind the person. */
  let cut = false
  const speaker = (video, asked = {}) => {
    live = video
    cut = Boolean(asked.cut)
    return (motion.ready = Promise.all([fonts, video ? video.ready : kape.ready, ...PLACE.map(picture)]))
  }
  const tinted = {}
  /** The picture of a view with only the number's light on, in the colour the number has now. */
  const tint = (name, color) => {
    const pic = pics[name]
    const one = (tinted[name] ??= { c: Object.assign(document.createElement('canvas'), { width: pic.width, height: pic.height }), color: '' })
    if (one.color !== color) {
      const g = one.c.getContext('2d')
      g.globalCompositeOperation = 'copy'
      g.drawImage(pic, 0, 0)
      g.globalCompositeOperation = 'multiply'
      g.fillStyle = color
      g.fillRect(0, 0, pic.width, pic.height)
      g.globalCompositeOperation = 'destination-in'
      g.drawImage(pic, 0, 0)
      one.color = color
    }
    return one.c
  }
  /** How bright the clicks (their moments in Scene time) are now, for `flash` of the scene: up in 0.05, down in about 0.4. */
  const click = (times) => Math.max(0, ...times.map((t) => (now < t - 1e-6 ? 0 : now < t + 0.05 ? 0.4 + 12 * (now - t) : Math.exp(-(now - t - 0.05) * 8))))
  /** The light on the speaker: evening from above, the number behind the head, what the floor and the air give back of it, and a camera flash. */
  const evening = ({ deg, on = 1, flash = 0, at = [0, -1.3], cosy = 0 }) => {
    const { glow, k } = heat(deg)
    const c = rgb(glow)
    const by = (v) => c.map((n) => n * v * k * on)
    return {
      fill: [mix(0.27, 0.42, cosy), mix(0.29, 0.36, cosy), mix(0.43, 0.36, cosy)],
      lift: [0.02, 0.02, 0.034],
      lamps: [
        { x: -1.4, y: -1.3, z: 0.9, soft: 0.2, color: [mix(0.5, 1.0, cosy), mix(0.6, 0.72, cosy), mix(1.0, 0.5, cosy)].map((v) => v * mix(2.4, 1, clamp(k * on * 2))) },
        { x: 1.5, y: -0.5, z: 0.7, soft: 0.15, color: [0.5, 0.34, 0.26] },
        { x: at[0], y: at[1], z: -0.3, soft: 0.12, color: by(3.2) },
        { x: at[0] + 0.7, y: at[1] + 0.35, z: 0.65, soft: 0.25, color: by(1.1) },
        { x: 0, y: 4.6, z: 1.6, soft: 0.3, color: by(2.2) },
        ...(flash > 0.01 ? [{ x: -0.7, y: 0.2, z: 1, soft: 0.2, color: [1.5 * flash, 1.6 * flash, 1.7 * flash] }] : []),
      ],
    }
  }
  /** Steam over the cup at x, y: k how much of it. */
  const steam = (g, u, x, y, k, size) => {
    if (dry || k <= 0) return
    for (let i = 0; i < 9; i++) {
      const s = (u * 0.42 + i / 9) % 1
      const sway = Math.sin(u * 1.3 + i * 2.1 + s * 5) * size * 0.16 * s
      shadow(g, x + sway, y - s * size, size * mix(0.16, 0.5, s), size * mix(0.3, 0.6, s), 0.2 * k * Math.sin(Math.PI * s) , '255,238,220')
    }
  }
  /**
   * The place with the speaker in it. eye: [x, y] of the eyes; pix: screen pixels of 1080 to one of KAPE's; pan: how far the camera has gone
   * to the side, near things go further than far ones; deg, on: the number; place: 'a' the terrace, 'b' the sofa; table: 'cup', 'bare' or none;
   * hot: how much steam. thing(g): your own thing on the table 'bare', where the cup would stand: its foot at 0, 0, 100 wide. far draws behind all, between behind the speaker, front before it.
   */
  const scene = (g, u, part, { eye, pix: art = 3, pan = 0, deg = 92, on = 1, flash = 0, place = 'a', table = null, tableAt = [0, 0, 1], hot = 0, thing, act = {}, between, front, over, lampAt, cosy = 0 }) => {
    const pix = art * (S / 1080)
    const all = { ...act, pix, x: Math.round(eye[0]), y: Math.round(eye[1]), light: evening({ deg, on, flash, at: lampAt, cosy }) }
    const side = (depth) => pan * depth // of the picture: what lies deeper goes less
    if (dry) {
      mark(g, eye[0] + pan, eye[1])
      between?.(g, all)
      front?.(g, all)
      over?.(g, all)
      return all
    }
    const { glow, k } = heat(deg)
    // the photograph was made for a speaker of 2.44 pixels an art pixel, the eyes at half its width and 0.51 of its height
    const zoom = art / (place === 'b' ? 3.3 : 2.44)
    const lay = (name, depth, [ax, ay, more] = [0, 0, 1]) => {
      // the table was photographed half as wide again, so that it is whole at every place
      const [w, h] = [S * zoom * more * (name === table ? 1.5 : 1), ((S * 16) / 9) * zoom * more]
      const at = [eye[0] - w / 2 + side(depth) + ax * S, eye[1] - h * (place === 'b' ? 0.5 : 0.51) + ay * S, w, h]
      g.drawImage(pics[name], ...at)
      if (k * on > 0.01) {
        g.save()
        g.globalCompositeOperation = 'lighter'
        g.globalAlpha = Math.min(1, k * on) * (place === 'b' && name === 'b' ? 0.42 : 0.85)
        g.drawImage(tint(`${name}-glow`, glow), ...at)
        g.restore()
      }
      return at
    }
    g.imageSmoothingQuality = 'medium'
    const film = () => {
      const f = live.frame
      const [w, h] = [f.videoWidth || f.width, f.videoHeight || f.height]
      const q = Math.max(W / w, H / h) * (part.zoom ?? 1)
      g.drawImage(f, W / 2 - (w * q) / 2 + (part.shiftX ?? 0), H / 2 - (h * q) / 2 + (part.shiftY ?? 0), w * q, h * q)
    }
    if (live && !cut) film()
    else lay(place, -0.55)
    between?.(g, all)
    if (live && cut) film()
    if (!live) {
      if (place === 'a') shadow(g, eye[0], eye[1] + 266 * pix, 260 * pix, 44 * pix, 0.8), shadow(g, eye[0], eye[1] + 292 * pix, 200 * pix, 90 * pix, 0.55)
      else shadow(g, eye[0], eye[1] + 176 * pix, 330 * pix, 90 * pix, 0.6)
      someone(g, now, all)
    }
    if (table) {
      const at = lay(table, 0.5, tableAt)
      if (thing) put(g, at[0] + at[2] * 0.705, at[1] + at[3] * 0.677, 0, (at[2] * 0.075) / 100, (at[2] * 0.075) / 100, () => thing(g))
      if (table === 'cup') steam(g, u, at[0] + at[2] * 0.705, at[1] + at[3] * 0.612, hot, S * 0.12 * zoom * tableAt[2])
    }
    // dark at the edges, as a lens draws them; the number keeps the middle open
    const v = g.createRadialGradient(W / 2, H * 0.45, S * 0.45, W / 2, H * 0.5, H * 0.72)
    v.addColorStop(0, 'rgba(6,6,16,0)')
    v.addColorStop(1, `rgba(6,6,16,${mix(0.62, 0.4, k * on)})`)
    g.fillStyle = v
    g.fillRect(-W, -H, W * 3, H * 3)
    front?.(g, all)
    over?.(g, all)
    if (flash > 0.01 && !dry) {
      // it lights who stands near the phone; the sky and the ground hardly get any, so the picture as a whole never jumps to white
      g.save()
      g.globalCompositeOperation = 'lighter'
      g.translate(eye[0] - S * 0.12, eye[1] + S * 0.12)
      const f = g.createRadialGradient(0, 0, 0, 0, 0, S * 0.62)
      f.addColorStop(0, `rgba(255,246,232,${0.26 * flash})`)
      f.addColorStop(0.45, `rgba(255,246,232,${0.12 * flash})`)
      f.addColorStop(1, 'rgba(255,246,232,0)')
      g.fillStyle = f
      g.fillRect(-S, -S, S * 2, S * 2)
      g.restore()
    }
    return all
  }

  // ---- the wall of pictures: prints that hang in the air around the speaker, on the inside of a wide curve ----
  /** Where print n hangs: { x, y, z, turn }. In rows of five, from the sides to the middle, so the speaker is walled in. */
  const ORDER = [0, 4, 9, 5, 14, 10, 1, 3, 19, 15, 6, 8, 11, 13, 2, 16, 18, 7, 12, 17]
  const hung = (n) => {
    const slot = ORDER[n % 20]
    const [col, row] = [(slot % 5) - 2, Math.floor(slot / 5)]
    const a = col * 0.3
    return { x: Math.sin(a) * 1.02 * S * 1.02, y: S * (0.2 + row * 0.415 + (hash(n) - 0.5) * 0.03), z: 1 - (1 - Math.cos(a)) * 0.55, turn: -a, lean: (hash(n + 40) - 0.5) * 7 }
  }
  const PAPER = 420 // pixels: how wide a print is made
  const papers = []
  /** Print n with its frame and its shadow, 50 pixels of room around it, made once. */
  const paper = (n) => {
    if (papers[n]) return papers[n]
    const [w, h] = [PAPER, PAPER * 1.25]
    const c = Object.assign(document.createElement('canvas'), { width: w + 100, height: h + 100 })
    const g = c.getContext('2d')
    g.shadowColor = 'rgba(5,4,12,.6)'
    g.shadowBlur = 36
    g.shadowOffsetY = 14
    g.fillStyle = C.paper
    g.fillRect(50, 50, w, h)
    g.shadowColor = 'transparent'
    const [m, sw, sh] = [w * 0.045, pics.shots.width / 4, pics.shots.height / 3]
    if (shots) {
      g.save()
      g.beginPath()
      g.rect(50 + m, 50 + m, w - m * 2, h - m * 2.8)
      g.clip()
      g.translate(50 + m, 50 + m)
      g.scale((w - m * 2) / 400, (h - m * 2.8) / 500)
      shots(g, n)
      g.restore()
    } else g.drawImage(pics.shots, (n % 4) * sw + 1, Math.floor(n / 4) * sh + 1, sw - 2, sh - 2, 50 + m, 50 + m, w - m * 2, h - m * 2.8)
    return (papers[n] = c)
  }
  /** Picture n of the sheet as a print in a white frame, w wide, lit by the number. wide: how much of its width is seen, as it turns. */
  const print = (g, n, x, y, w, { lean = 0, wide = 1, skew = 0, deg = 92, on = 1, dim = 1 } = {}) => {
    if (dry) return mark(g, x, y)
    const h = w * 1.25
    const { glow, k } = heat(deg)
    g.save()
    g.translate(x, y)
    g.rotate(lean * RAD)
    g.transform(wide, skew, 0, 1, 0, 0)
    const q = w / PAPER
    g.drawImage(paper(n % 12), (-PAPER / 2 - 50) * q, (-PAPER * 0.625 - 50) * q, (PAPER + 100) * q, (PAPER * 1.25 + 100) * q)
    // the light of the place falls on it too
    g.globalCompositeOperation = 'multiply'
    g.fillStyle = blend('#5a6390', blend('#ffffff', glow, 0.45), clamp(k * on * 1.1 + 0.12) * dim)
    g.fillRect(-w / 2 - 1, -h / 2 - 1, w + 2, h + 2)
    g.restore()
  }
  /** Print n of the wall. shot: when it was taken (it flies from the phone to its place); drop: when it falls; from: [x, y] of the phone. */
  const hang = (g, u, n, { shot = -9, drop = Infinity, from = [W * 0.3, H * 0.5], pan = 0, deg, on, dim }) => {
    if (u < shot) return
    const { x, y, z, turn, lean } = hung(n)
    const s = u - shot
    const k = s > 1.2 ? 1 : spring(s, 90, 15)
    const [tx, ty] = [W / 2 + x + pan * -0.15, y]
    let [px, py] = [mix(from[0], tx, k), mix(from[1], ty, k) - S * 0.16 * Math.sin(Math.PI * clamp(k)) ]
    let [tilt, big] = [mix(-40 + 80 * hash(n), lean, k), mix(0.35, 1, k) / z]
    const f = u - drop
    if (f > 0) {
      // first one corner lets go, then it falls, turning, some of them past the camera
      const loose = Math.min(f, 0.16)
      tilt += (hash(n + 7) < 0.5 ? -1 : 1) * (loose * 95 + Math.max(0, f - 0.16) * (60 + 170 * hash(n + 9)))
      const fall = Math.max(0, f - 0.1)
      py += S * 2.6 * fall * fall
      px += S * (hash(n + 3) - 0.5) * 0.5 * fall
      big *= 1 + (n % 4 === 1 ? 1.5 : 0.25) * fall
      if (py > H + S * 0.6 * big) return
    }
    const flutter = f > 0.1 ? Math.cos((f - 0.1) * (5 + 6 * hash(n + 5))) : 1
    print(g, n, px, py, S * 0.33 * big, { lean: tilt, wide: Math.cos(turn) * mix(1, 0.35 + 0.65 * Math.abs(flutter), f > 0.1 ? 1 : 0), skew: Math.sin(turn) * 0.16 * k, deg, on, dim })
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    ready: fonts, page, film, C, RAD, HEAT, heat, clamp, mix, smooth, out, into, hash, spring, enter, ring, blend, shake, camera, put, shadow, setLine, word, weave, caption, number, steam, print, hang, click, scene, speaker, yours, still, mark, sheet,
    get dry() { return dry },
    get now() { return now },
  }
  return motion
})()
