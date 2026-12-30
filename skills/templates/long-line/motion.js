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
  const fonts = Promise.all([face('Line Sans', 'funnel-display.woff2', '300 800'), face('Line Serif', 'newsreader-italic.woff2', '300 600', 'italic')])
  const C = { board: '#08080a', ink: '#ffffff', grey: '#8a8d93', line: '#ff1f2d', deep: '#8f0512', count: '#f4e409', paper: '#f7f5ef', dark: '#101114' }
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

  // ---- words: a round, wide sans, and one word in a light italic serif, written *so* ----
  const setFont = (g, px, serif, weight = 700) => {
    g.font = serif ? `italic 400 ${px * 1.1}px 'Line Serif'` : `${weight} ${px}px 'Line Sans'`
    g.letterSpacing = `${(serif ? -0.03 : -0.028) * px}px`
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
        x += w + 0.24
      }
      main.restore()
      lines.set(key, { words, w: Math.max(0.01, x - 0.24) })
    }
    return lines.get(key)
  }
  const fit = (part, weight) => Math.min(part.size, part.w / setLine(part.text, weight).w)
  const word = (g, w, x, y, px, color, weight = 700) => {
    if (dry) return mark(g, x, y)
    setFont(g, px, w.serif, weight)
    g.fillStyle = color
    g.fillText(w.text, x, y)
  }
  /** A line of words that rises from behind its own lower edge, word after word, 0.07 s apart. at: 0 left, 0.5 middle. */
  const title = (g, u, part, { at = 0, weight = 700, shade = 0 } = {}) => {
    if (u < part.from || u > part.to) return
    const px = fit(part, weight)
    const { words, w } = setLine(part.text, weight)
    const x0 = part.x + (part.w - w * px) * at
    g.save()
    if (!dry) {
      g.beginPath()
      g.rect(part.x - S * 0.05, part.y - S * 0.06, part.w + S * 0.1, part.h + S * 0.075)
      if (u - part.from < 0.7) g.clip()
      if (shade) (g.shadowColor = `rgba(0,0,0,${shade})`), (g.shadowBlur = S * 0.03 * scale)
    }
    words.forEach((one, i) => {
      const s = u - part.from - i * 0.07
      const k = part.ease === undefined || part.ease === 'pop' ? spring(s, 260, 24) : enter({ ...part, from: part.from + i * 0.07 }, u)
      if (s > 0) word(g, one, x0 + one.x * px, part.y + part.h * 0.78 + part.h * 1.1 * (1 - k), px, part.color, weight)
    })
    g.restore()
  }
  /** One word that is swapped for the next, as on a drum: list of Parts, each there from its own from. All share the place of the first. */
  const drum = (g, u, list) => {
    list.forEach((part, i) => {
      const next = list[i + 1]
      const gone = next && u >= next.from ? spring(u - next.from, 210, 20) : 0
      const k = i ? spring(u - part.from, 210, 20) : 1
      if (u < part.from || gone > 0.985) return
      const px = fit(part)
      if (dry) return mark(g, part.x, part.y + (1 - k - gone) * part.h)
      g.save()
      g.beginPath()
      g.rect(part.x - S * 0.05, part.y - S * 0.012, part.w + S * 0.1, part.h * 1.18)
      g.clip()
      setLine(part.text).words.forEach((one) => word(g, one, part.x + one.x * px, part.y + part.h * 0.78 + part.h * 1.2 * (1 - k - gone), px, part.color))
      g.restore()
    })
  }
  /** The word being said: one or two at a time, cut in on the Frame. say: [[from, to, word, stressed], ...]. */
  const caption = (g, u, part, say) => {
    if (u < part.from || u > part.to || dry) return
    const one = say.filter(([a]) => now >= a - 0.02).at(-1) // by the Frame, not the moment: a cut has no blur
    if (!one || now > one[1] + 0.34) return
    const s = Math.max(0, u - one[0] + 0.02)
    const line = setLine(one[2], 700)
    const px = Math.min(part.size, part.w / line.w) * (0.92 + 0.08 * spring(s, 700, 30))
    g.save()
    g.shadowColor = 'rgba(0,0,0,.8)'
    g.shadowBlur = S * 0.022 * scale
    for (let n = 0; n < 2; n++) for (const w of line.words) word(g, w, part.x + part.w / 2 + (w.x - line.w / 2) * px, part.y + part.h / 2 + px * 0.34, px, part.color, 700)
    g.restore()
  }
  /** A white label with a corner that points at a spot: at the end of a short line, [dx, dy] away from it. */
  const tag = (g, u, part, [x, y], [dx, dy] = [0.06, -0.06], { fill = C.paper, gone = Infinity, live = null } = {}) => {
    const k = enter(part, u, 'pop', 420, 20) * (1 - smooth((u - gone) / 0.12))
    if (u < part.from || k <= 0.01) return
    // live: (t) => the number at Frame time t, stands in for the one in the text until that is reached. By the Frame, so digits never blur into each other
    const words = live === null ? part.text : part.text.replace(/\d+/, (n) => Math.min(Number(n), Math.round(live(now))))
    const line = setLine(words, 700)
    const px = part.size
    const [w, h] = [line.w * px + px * 0.9, px * 1.62]
    const [tx, ty] = [x + dx * S * k, y + dy * S * k]
    if (dry) return mark(g, tx, ty)
    g.strokeStyle = fill
    g.lineWidth = S * 0.0028
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(tx, ty)
    g.stroke()
    const side = dx < 0 ? -1 : 1
    put(g, tx, ty, 0, k, k, () => {
      const x0 = side > 0 ? -px * 0.4 : -w + px * 0.4
      g.save()
      g.shadowColor = 'rgba(0,0,0,.5)'
      g.shadowBlur = S * 0.02 * scale
      g.fillStyle = fill
      g.fillRect(x0, -h / 2, w, h)
      g.restore()
      for (const one of line.words) word(g, one, x0 + px * 0.45 + one.x * px, px * 0.34, px, part.color, 700)
    })
  }

  // ---- the line: one long cord of light, the same from the first Scene to the last ----
  // [day, how many], joined without a bump that is not in the numbers. Put your own here; the day of the fall is DOWN.
  const DATA = [[0, 0], [1, 2], [3, 4], [5, 9], [7.5, 9.5], [11, 17], [13.5, 21], [17, 33], [20, 41], [21.6, 41], [23, 0], [26, 4], [30, 9], [38, 22], [46, 30], [55, 26], [70, 45], [90, 58], [110, 49], [140, 72], [165, 64], [190, 88], [215, 78], [240, 104], [270, 94], [300, 118], [330, 110], [365, 131], [500, 190], [640, 158], [800, 250], [980, 302], [1150, 258], [1400, 380], [1650, 432], [1850, 388], [2100, 520], [2350, 592], [2600, 545], [2900, 690], [3200, 782], [3400, 738], [3650, 912]]
  const DOWN = 23
  const slopes = (() => {
    const n = DATA.length
    const d = DATA.slice(1).map((p, i) => (p[1] - DATA[i][1]) / (p[0] - DATA[i][0]))
    return DATA.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])))
  })()
  const value = (day) => {
    const i = Math.max(0, Math.min(DATA.length - 2, DATA.findIndex(([d]) => d > day) - 1 + (day >= DATA.at(-1)[0] ? DATA.length : 0)))
    const [[a, p], [b, q]] = [DATA[i], DATA[i + 1]]
    const s = clamp((day - a) / (b - a))
    const h = b - a
    return p * (1 + 2 * s) * (1 - s) ** 2 + slopes[i] * h * s * (1 - s) ** 2 + q * s * s * (3 - 2 * s) + slopes[i + 1] * h * s * s * (s - 1)
  }
  /** Where a day and a number lie on the chart. view: { x, y, w, h, days, most }: its lower left corner, how many days wide it is and how many high. */
  const spot = (view, day, n = value(day)) => [view.x + (view.w * day) / view.days, view.y - (view.h * n) / view.most]
  /** The points of the line from day a to day b, with every corner of the numbers among them. */
  const trace = (view, a, b, wave = null) => {
    const n = Math.max(2, Math.ceil(((b - a) / view.days) * 260))
    // the first weeks are drawn finely even when ten years are in view: the camera goes there
    const early = Array.from({ length: 120 }, (_, i) => i / 2)
    const days = [...Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n), ...early.filter((d) => d > a && d < b), ...DATA.map(([d]) => d).filter((d) => d > a && d < b)].sort((p, q) => p - q)
    return days.map((d) => {
      const [x, y] = spot(view, d)
      return wave ? [x, y + wave(clamp(d / view.days))] : [x, y]
    })
  }
  /** The cord itself, through points: a deep red, a bright core and the light it throws. thick: 1 for the chart; k: how strongly it shines. */
  const cord = (g, points, { thick = 1, k = 1, color = C.line } = {}) => {
    if (points.length < 2) return
    if (dry) return points.forEach((p, i) => i % 24 === 0 && mark(g, ...p)), mark(g, ...points.at(-1))
    g.save()
    g.lineJoin = g.lineCap = 'round'
    g.beginPath()
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    g.globalCompositeOperation = 'lighter'
    for (const [w, a] of [[0.13, 0.028], [0.085, 0.05], [0.05, 0.085], [0.028, 0.15]]) {
      g.strokeStyle = color
      g.globalAlpha = a * k
      g.lineWidth = S * w * thick
      g.stroke()
    }
    g.globalCompositeOperation = 'source-over'
    g.globalAlpha = 1
    // round, not flat: from a deep edge to a bright middle in small steps
    for (const [w, c] of [[0.0125, blend(C.deep, color, 0.35 + 0.45 * k)], [0.0104, blend(C.deep, color, 0.35 + 0.65 * k)], [0.0078, blend(color, '#ffffff', 0.12 * k)], [0.0054, blend(color, '#ffffff', 0.28 * k)], [0.003, blend(color, '#ffffff', 0.5 * k)]]) {
      g.strokeStyle = c
      g.lineWidth = S * w * thick
      g.stroke()
    }
    g.restore()
  }
  /** What lies under the line, filled with its light: from the first day to share k of the way. strong: 0 to 1. */
  const under = (g, points, view, k, strong, color = C.line) => {
    if (dry || k <= 0 || strong <= 0 || points.length < 2) return
    const end = points[0][0] + (points.at(-1)[0] - points[0][0]) * clamp(k)
    g.save()
    g.beginPath()
    g.rect(points[0][0], view.y - view.h * 1.3, end - points[0][0], view.h * 1.3)
    g.clip()
    g.beginPath()
    g.moveTo(points[0][0], view.y)
    for (const [x, y] of points) g.lineTo(x, y)
    g.lineTo(points.at(-1)[0], view.y)
    g.closePath()
    const f = g.createLinearGradient(0, view.y - view.h, 0, view.y)
    f.addColorStop(0, color)
    f.addColorStop(1, blend('#000000', color, 0.32))
    g.globalAlpha = 0.8 * strong
    g.fillStyle = f
    g.fill()
    g.restore()
  }
  /** What was hoped for: a dashed grey line from nothing to PLAN on day 30. k: how much of it is drawn, strong: 0 to 1. */
  const PLAN = 34
  const plan = (g, view, k, strong = 1) => {
    if (dry || k <= 0 || strong <= 0) return
    const [[x0, y0], [x1, y1]] = [spot(view, 0, 0), spot(view, 30, PLAN)]
    g.save()
    g.globalAlpha = 0.75 * strong
    g.strokeStyle = C.grey
    g.lineWidth = S * 0.0055
    g.setLineDash([S * 0.02, S * 0.016])
    g.beginPath()
    g.moveTo(x0, y0)
    g.lineTo(mix(x0, x1, k), mix(y0, y1, k))
    g.stroke()
    g.restore()
  }
  const dot = (g, [x, y], r, k = 1) => {
    if (dry || k <= 0) return
    shadow(g, x, y, r * 9, r * 9, 0.28 * k, '255,90,90')
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.arc(x, y, r * k, 0, 7)
    g.fill()
  }
  /** A cord that hangs between two spots: sag is how far its middle hangs down, wave swings it to the side. */
  const hang = ([ax, ay], [bx, by], sag, wave = 0) => Array.from({ length: 41 }, (_, i) => {
    const q = i / 40
    const bow = Math.sin(q * Math.PI)
    return [ax + (bx - ax) * q + wave * bow, ay + (by - ay) * q + sag * 4 * q * (1 - q)]
  })
  /** The two axes: they grow from the corner over 0.45 s, as measured, and fade towards their ends. */
  const axes = (g, view, k, thin = 1, low = 1) => {
    if (dry || k <= 0) return
    const [x, y] = [view.x, view.y]
    for (const [dx, dy] of [[0, -view.h * 1.12 * k], [view.w * 1.04 * k, 0]]) {
      const f = g.createLinearGradient(x, y, x + dx, y + dy)
      f.addColorStop(0, `rgba(255,255,255,${low})`)
      f.addColorStop(0.75, `rgba(255,255,255,${0.8 * low})`)
      f.addColorStop(1, 'rgba(255,255,255,0)')
      g.strokeStyle = f
      g.lineWidth = S * 0.0034 * thin
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + dx, y + dy)
      g.stroke()
    }
  }
  /** The time that has gone by, in yellow under the axis, a gap after each unit (a week, a month, a year). */
  const count = (g, part, view, day, unit) => {
    if (dry || day <= 0) return
    g.fillStyle = part.color
    const n = Math.ceil(day / unit)
    if (n > 60) return
    for (let i = 0; i < n; i++) {
      const x0 = view.x + (view.w * i * unit) / view.days
      const x1 = view.x + (view.w * Math.min(day, (i + 1) * unit)) / view.days - S * 0.003
      if (x1 > x0) g.fillRect(x0, part.y, x1 - x0, part.h)
    }
  }
  /** The black board, down to low. */
  const board = (g, low) => {
    if (dry) return mark(g, 0, low)
    g.save()
    g.shadowColor = 'rgba(0,0,0,.7)'
    g.shadowBlur = S * 0.06 * scale
    g.shadowOffsetY = S * 0.02 * scale
    g.fillStyle = C.board
    g.fillRect(-W * 0.3, -H * 0.3, W * 1.6, low + H * 0.3)
    g.restore()
    g.fillStyle = 'rgba(255,255,255,.05)'
    for (let i = 0; i <= 12; i++) g.fillRect(-W * 0.3, low - S * 0.02 - i * S * 0.1, W * 1.6, S * 0.0012)
    g.fillStyle = 'rgba(255,255,255,.16)'
    g.fillRect(-W * 0.3, low - S * 0.002, W * 1.6, S * 0.002)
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
  /**
   * Call it after motion.speaker(null), in every Scene, with the same function.
   * figure(g, { pose, since, now, blink }): draws the one this film is about. The middle between its eyes is at 0, 0,
   * the top of its head at -112, its soles at 270, its body 95 to each side; it has 300 to each side and above it. pose: the name the Scene gives
   * for this moment, since: for how many seconds. Give it plain colours in full light: the light of the place is laid on it here.
   * In the pose 'pull' its fist holds the line, at 95, -50.
   */
  const yours = ({ figure }) => { own = figure }

  // ---- the place and who speaks in it ----
  const pics = {}
  const picture = (name) => {
    const i = (pics[name] = new Image())
    i.src = new URL(`place/${name}.webp`, here).href
    return i.decode()
  }
  const speaker = (video) => {
    live = video
    return (motion.ready = Promise.all([fonts, video ? video.ready : kape.ready, ...['rain', 'sun'].map(picture)]))
  }
  /** The light on the speaker. sun: 0 a dark, wet day, 1 morning sun from the right; glow: [x, y, how strong], the end of the line near the face. */
  const daylight = ({ sun = 1, glow = null } = {}) => {
    const by = (a, b) => a.map((v, i) => mix(v, b[i], sun))
    return {
      fill: by([0.2, 0.24, 0.31], [0.5, 0.5, 0.54]),
      lift: by([0.012, 0.018, 0.027], [0.03, 0.027, 0.024]),
      lamps: [
        { x: 0.2, y: -1.6, z: 0.8, soft: 0.2, color: by([0.72, 0.95, 1.2], [0.7, 0.78, 0.9]) },
        // the lamps of the wet street, then the sun: one goes out while the other comes up
        { x: -1.5, y: -0.3, z: 0.35, soft: 0.1, color: by([1.9, 1.15, 0.55], [0, 0, 0]) },
        { x: 1.4, y: -0.4, z: -0.45, soft: 0, color: by([1.3, 0.95, 0.6], [0, 0, 0]) },
        { x: 1.45, y: -0.75, z: 0.75, soft: 0.1, color: by([0, 0, 0], [1.8, 1.48, 1.08]) },
        { x: -1.3, y: -0.4, z: -0.45, soft: 0, color: by([0, 0, 0], [0.5, 0.75, 1.05]) },
        ...(glow ? [{ x: glow[0], y: glow[1], z: 0.5, soft: 0.1, color: [0.95, 0.07, 0.09].map((v) => v * glow[2]) }] : []),
      ],
    }
  }
  /** Rain: k how hard. Far drops are thin and slow, near ones long. It is drawn behind and in front of the speaker (near). */
  const rain = (g, u, k, near, top = 0) => {
    if (dry || k <= 0) return
    g.save()
    g.lineCap = 'round'
    const n = near ? 46 : 150
    for (let i = 0; i < n * k; i++) {
      const a = i * 7.31 + (near ? 500 : 0)
      const speed = near ? mix(3.4, 4.6, hash(a)) : mix(1.9, 2.8, hash(a))
      const long = S * speed * 0.017
      const y = ((hash(a + 1) * 3 + u * speed) % 2.3) * S * 0.95 - S * 0.15 + top
      const x = W * (hash(a + 2 + Math.floor(hash(a + 1) * 3 + u * speed)) * 1.3 - 0.1) - (y - top) * 0.1
      g.strokeStyle = near ? `rgba(214,228,240,${0.2 + 0.18 * hash(a + 3)})` : `rgba(190,208,224,${0.13 + 0.14 * hash(a + 3)})`
      g.lineWidth = S * (near ? 0.0032 : 0.0017)
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x - long * 0.1, y + long)
      g.stroke()
    }
    g.restore()
  }
  /**
   * The place, from high down, with the speaker in it. eye: [x, y] of the eyes; z: how large the place is; sun, wet: 0 to 1; act: as kape.draw
   * takes it; between: drawn behind the speaker, front: before it. Returns what kape.where needs, so that a thing can be held.
   */
  const scene = (g, u, part, { high = 0, eye, z = 1.5, spot: [sx, sy] = [0.5, 0.42], sun = 1, wet = 0, glow = null, act = {}, deep = 0, between, front }) => {
    const pix = (act.pix ?? 4) * (S / 1080)
    const snap = (v) => Math.round(v / pix) * pix
    const all = { ...act, pix, x: snap(eye[0]), y: snap(eye[1]), light: daylight({ sun, glow: glow && [(glow[0] - eye[0]) / (100 * pix), (glow[1] - eye[1]) / (100 * pix), glow[2]] }) }
    if (dry) {
      mark(g, ...eye)
      between?.(g, all)
      front?.(g, all)
      return all
    }
    g.save()
    g.beginPath()
    g.rect(-W, high, W * 3, H * 2)
    g.clip()
    if (live) {
      const f = live.frame
      const [w, h] = [f.videoWidth || f.width, f.videoHeight || f.height]
      const q = Math.max(W / w, (H - high) / h) * (part.zoom ?? 1)
      g.drawImage(f, W / 2 - (w * q) / 2 + (part.shiftX ?? 0), high + (H - high) / 2 - (h * q) / 2 + (part.shiftY ?? 0), w * q, h * q)
    } else {
      const k = (z * S) / 864
      g.imageSmoothingQuality = 'medium'
      const at = [eye[0] - 864 * k * sx, eye[1] - 1536 * k * sy, 864 * k, 1536 * k]
      if (sun < 1) g.drawImage(pics.rain, ...at)
      if (sun > 0) (g.globalAlpha = sun), g.drawImage(pics.sun, ...at), (g.globalAlpha = 1)
      if (sun > 0) shadow(g, W * 1.02, high + S * 0.1, S * 1.5, S * 1.3, 0.34 * sun, '255,214,150')
      if (deep > 0) {
        // a deeper sky, so that white words read on it
        const f = g.createLinearGradient(0, high, 0, high + H * 0.62)
        f.addColorStop(0, blend('#ffffff', '#4a7fb0', deep))
        f.addColorStop(0.65, blend('#ffffff', '#7f97ad', deep))
        f.addColorStop(1, '#ffffff')
        g.globalCompositeOperation = 'multiply'
        g.fillStyle = f
        g.fillRect(-W, Math.max(high, -S * 0.4), W * 3, H * 0.62 + S * 0.4)
        g.globalCompositeOperation = 'source-over'
      }
      rain(g, u, wet, false, high)
      shadow(g, eye[0] - S * 0.05 * (sun * 2 - 1), eye[1] + 170 * pix, 330 * pix, 420 * pix, mix(0.6, 0.34, sun), mix(5, 40, sun) + ',' + mix(8, 24, sun) + ',' + mix(12, 16, sun))
    }
    g.restore()
    between?.(g, all)
    if (!live) someone(g, now, all) // the head may stand in front of the board
    front?.(g, all)
    rain(g, u, wet, true, high)
    return all
  }
  /** Where the hand is that holds the line, in the pose 'pull'. */
  const HAND = [189, 82]

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    ready: fonts, page, film, C, RAD, DATA, DOWN, HAND, clamp, mix, smooth, out, into, hash, spring, enter, ring, blend, shake, camera, put, shadow, setLine, fit, word, title, drum, caption, tag, value, spot, trace, cord, under, plan, PLAN, dot, hang, axes, count, board, scene, speaker, yours, still, mark, sheet,
    get dry() { return dry },
  }
  return motion
})()
