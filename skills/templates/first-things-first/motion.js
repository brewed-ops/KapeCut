// The motion helper of this Style. A Scene loads it after kc-parts.js and kape.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. Fonts and pictures are found beside this file.
//
//   motion.speaker(null)                        KAPE speaks, or: motion.speaker(kcVideo('../speaker.mp4')) for a Video file
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 20 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  const FONTS = [['First Heavy', 'anton'], ['First Hand', 'delicious-handrawn']].map(([name, file]) => new FontFace(name, `url("${new URL(`fonts/${file}.woff2`, here).href}")`))
  FONTS.forEach((f) => document.fonts.add(f))
  const fonts = Promise.all(FONTS.map((f) => f.load()))
  const C = { cream: '#ffe6c4', dim: '#8d6a4c', light: '#ffbe2e', water: '#3aa0dc', coffee: '#a4511c', night: '#0c1424', straw: '#e8541c' }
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
    const n = far < 3 * scale ? 1 : Math.round(clamp(far / (5 * scale), 4, 20))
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
  /** Eased 0 to 1 between two moments. */
  const during = (u, from, to) => smooth((u - from) / (to - from))

  const TABLE = 0.693 // how far down the picture the far edge of the table is, of its height

  let cut = false // the speaker's video has a clear ground

  // ---- words ----
  const HEAVY = "'First Heavy'"
  const HAND = "'First Hand'"
  const CAP = 0.863 // how high a capital of the heavy face is, of its size
  const wide = (text, px, font = HEAVY) => {
    main.save()
    main.font = `100px ${font}`
    main.letterSpacing = '0px'
    const w = main.measureText(text).width / 100
    main.restore()
    return w * px
  }
  const fit = (part, font = HEAVY) => Math.min(part.size, part.w / wide(part.text, 1, font))
  /** The line a word of the heavy face stands on: the foot of its box. */
  const foot = (part) => part.y + part.h
  const lift = (g, on = 1) => {
    g.shadowColor = `rgba(6,10,24,${0.62 * on})`
    g.shadowBlur = S * 0.022 * scale
    g.shadowOffsetY = S * 0.006 * scale
  }
  /**
   * One or two heavy words. how: 'rise' comes up from below, dim and then lit, letter after letter; 'slam' falls from above and hits the
   * foot of its box, letter after letter, SLAM s after its start. hits: [[when, how hard], ...] knock the standing letters up. lag: s between two letters.
   * In the last GO s before their end (to, or that of the Scene) they go down behind the table.
   */
  const SLAM = 0.16
  const GO = 0.18
  /** k of the way down by far, cut off by the edge of the table. A plain video has its own table, so there it falls a little and is gone. */
  const down = (g, k, far) => {
    if (live && !cut) return g.translate(0, k * S * 0.12), void (g.globalAlpha *= 1 - k)
    g.beginPath()
    g.rect(-W, -H, W * 3, H + H * TABLE)
    g.clip()
    g.translate(0, k * far)
  }
  const going = (g, u, part, draw) => {
    if (part.to === undefined) return draw()
    const k = into((u - part.to + GO) / GO, 2)
    if (k <= 0) return draw()
    if (k >= 1) return
    g.save()
    down(g, k, H * TABLE - part.y + S * 0.03)
    draw()
    g.restore()
  }
  const big = (g, u, part, act) => u >= part.from && part.on !== false && going(g, u, part, () => stands(g, u, part, act))
  const stands = (g, u, part, { how = 'rise', hits = [], lag = how === 'slam' ? 0.035 : 0.026 } = {}) => {
    const px = fit(part)
    const y = foot(part)
    // first all shadows, then the letters, so that none lies on its neighbour
    for (const top of dry ? [true] : [false, true]) {
      let x = part.x
      ;[...part.text].forEach((char, i) => {
        const w = wide(char, px)
        const s = u - part.from - i * lag
        if (char !== ' ' && s > 0) {
          let [dy, r, sx, sy, k, a] = [0, 0, 1, 1, 1, 1]
          const lean = (hash(i * 3.7 + px) - 0.5) * 2
          if (how === 'slam') {
            const fall = clamp(s / SLAM)
            const after = Math.max(0, s - SLAM)
            dy = -(1 - fall * fall) * H * 0.62
            const q = fall < 1 ? 0 : Math.exp(-after * 13) * Math.cos(after * 34)
            sy = fall < 1 ? 1.12 : 1 - 0.3 * q
            sx = fall < 1 ? 0.95 : 1 + 0.16 * q
            r = lean * (fall < 1 ? 7 : 7 * Math.exp(-after * 8) * Math.cos(after * 24))
          } else {
            const e = part.ease === undefined || part.ease === 'settle' ? spring(s, 330, 23) : enter({ ...part, from: 0 }, s)
            dy = (1 - e) * px * 0.62
            r = (1 - e) * lean * 7
            a = clamp(s / 0.07)
            k = smooth((s - 0.05) / 0.2)
          }
          for (const [at, hard] of hits) {
            const h = u - at - i * 0.012
            if (h > 0) (dy -= Math.abs(Math.exp(-h * 7) * Math.sin(h * 17)) * hard * px), (r += ring(h, 21, 7) * hard * 22 * lean)
          }
          if (dry) mark(g, x, y + dy)
          else
            put(g, x + w / 2, y + dy, r, sx, sy, () => {
              g.font = `${px}px ${HEAVY}`
              g.textAlign = 'center'
              g.globalAlpha *= a
              if (!top) lift(g)
              g.fillStyle = k < 1 ? blend(C.dim, part.color, k) : part.color
              g.fillText(char, 0, 0)
            })
        }
        x += w
      })
    }
  }
  /** Small words by hand, one after the other as they are said. times: when each comes, in Scene time; none: 0.13 apart from the Part's start. */
  const small = (g, u, part, act) => u >= part.from && part.on !== false && going(g, u, part, () => written(g, u, part, act))
  const written = (g, u, part, { times } = {}) => {
    const px = fit(part, HAND)
    const space = wide(' ', px, HAND) * 1.15
    const moved = times ? part.from - times[0] : 0 // a new start by hand moves all of them
    let x = part.x
    part.text.split(' ').forEach((word, i) => {
      const s = u - (times?.[i] !== undefined ? times[i] + moved : part.from + i * 0.13)
      const w = wide(word, px, HAND)
      const e = part.ease === undefined || part.ease === 'calm' ? out(s / 0.26, 3) : s <= 0 ? 0 : enter({ ...part, from: 0 }, s)
      const off = [0.02, -0.05, 0.05, -0.02][i % 4] * px
      const y = part.y + part.h * 0.76 + off + (1 - e) * px * 0.42
      if (s > 0) {
        if (dry) mark(g, x, y)
        else
          put(g, x, y, [-2, 1.4, -1, 2.2][i % 4], 1, 1, () => {
            g.font = `${px}px ${HAND}`
            g.globalAlpha *= clamp(s / 0.1)
            lift(g)
            g.fillStyle = g.strokeStyle = blend('#8b91a3', part.color, smooth(s / 0.24))
            g.lineWidth = px * 0.022
            g.lineJoin = 'round'
            g.strokeText(word, 0, 0)
            g.fillText(word, 0, 0)
          })
      }
      x += w + space
    })
  }

  // ---- numbers and words that hold something ----
  const KINDS = {
    light: { body: C.light, top: '#fff0b0', deep: '#ff9d1c' },
    water: { body: C.water, top: '#c9efff', deep: '#1f78bd' },
    coffee: { body: C.coffee, top: '#eab873', deep: '#74320f' },
  }
  const DRAWN = 0.42
  /**
   * An empty number of glass: its line draws itself in DRAWN s, then it holds light, water or coffee up to level (0 to 1).
   * slosh: how wild the surface is; hits as in big; sink: 0 to 1, how far it is down behind the table;
   * tall: how much higher than wide the letters are drawn, for a last word that has to be large in a narrow place. Gives where its middle, its top and the surface are.
   */
  const vessel = (g, u, part, { kind = 'water', level = 0, slosh = 0, hits = [], sink = 0, tall: high = 1 } = {}) => {
    const px = fit(part)
    const [w, tall] = [wide(part.text, px), px * CAP * high]
    let [y, r] = [foot(part), 0]
    for (const [at, hard] of hits) {
      const h = u - at
      if (h > 0) (y -= Math.abs(Math.exp(-h * 7) * Math.sin(h * 17)) * hard * px), (r += ring(h, 21, 7) * hard * 14)
    }
    const at = { x: part.x + w / 2, left: part.x, w, top: y - tall, foot: y, surface: y - tall * level }
    if (part.to !== undefined) sink = Math.max(sink, into((u - part.to + GO) / GO, 2))
    const drawn = part.ease === undefined || part.ease === 'calm' ? smooth((u - part.from) / DRAWN) : part.enter(DRAWN)
    if (u < part.from || part.on === false || sink >= 1) return at
    if (dry) return mark(g, at.x, y), at
    const c = KINDS[kind]
    const pad = px * 0.12
    const letters = (ctx, how, dx = 0, dy = 0) => {
      ctx.save()
      ctx.translate(dx, tall + dy)
      ctx.scale(1, high)
      ctx[how](part.text, 0, 0)
      ctx.restore()
    }
    const [lw, lh] = [Math.ceil((w + pad * 2) * scale), Math.ceil((tall + pad * 2) * scale)]
    const layer = sheet(`vessel-${lw}-${lh}`, lw, lh)
    const p = layer.getContext('2d')
    p.setTransform(1, 0, 0, 1, 0, 0)
    p.globalCompositeOperation = 'source-over'
    p.clearRect(0, 0, lw, lh)
    p.setTransform(scale, 0, 0, scale, pad * scale, pad * scale)
    p.font = `${px}px ${HEAVY}`
    if (level > 0) {
      const s = tall * (1 - level)
      const wave = (x, lag, more) => s + more + Math.sin(x / (px * 0.12) + u * 7 + lag) * px * (0.008 + 0.035 * slosh) + Math.sin(x / (px * 0.27) - u * 11 + lag) * px * (0.006 + 0.05 * slosh)
      const body = (color, lag, more) => {
        p.fillStyle = color
        p.beginPath()
        p.moveTo(-pad, tall + pad)
        for (let x = -pad; x <= w + pad; x += 6) p.lineTo(x, level >= 1 && kind === 'light' ? -pad : wave(x, lag, more))
        p.lineTo(w + pad, tall + pad)
        p.fill()
      }
      body(c.top, 0.9, -px * 0.018)
      body(c.body, 0, px * 0.026)
      if (kind === 'light') {
        // rays fall through it, from the window's side
        p.fillStyle = c.top
        for (let i = 0; i < 4; i++) {
          const x = ((i * 0.31 + u * 0.05) % 1.24) * (w + tall) - tall * 0.6
          p.beginPath()
          p.moveTo(x, tall)
          p.lineTo(x + tall * 0.62, 0)
          p.lineTo(x + tall * 0.62 + px * (0.05 + 0.04 * (i % 2)), 0)
          p.lineTo(x + px * (0.05 + 0.04 * (i % 2)), tall)
          p.fill()
        }
      } else {
        body(c.deep, 2.4, tall * level * 0.62)
        p.fillStyle = c.top
        for (let i = 0; i < 9; i++) {
          const k = (u * (0.35 + 0.3 * hash(i)) + hash(i + 9)) % 1
          p.globalAlpha = 0.75 * Math.sin(k * Math.PI)
          p.beginPath()
          p.arc(w * hash(i * 2.3) + Math.sin(u * 4 + i) * 3, tall - k * tall * level, px * (0.008 + 0.012 * hash(i + 4)), 0, 7)
          p.fill()
        }
        p.globalAlpha = 1
      }
      // the letters are the glass: what is in them is cut to their shape
      p.fillStyle = '#000'
      p.globalCompositeOperation = 'destination-in'
      letters(p, 'fillText')
      // the shine of the glass
      p.globalCompositeOperation = 'source-atop'
      p.strokeStyle = 'rgba(255,255,255,0.42)'
      p.lineWidth = px * 0.02
      letters(p, 'strokeText', px * 0.028, px * 0.012)
    }
    p.globalCompositeOperation = 'destination-over'
    p.fillStyle = 'rgba(8,13,30,0.5)' // empty glass
    letters(p, 'fillText')
    g.save()
    if (sink > 0) down(g, sink, H * TABLE - part.y + S * 0.03)
    g.translate(at.x, y)
    g.rotate(r * RAD)
    g.translate(-w / 2, -tall)
    lift(g, 0.8)
    if (drawn > 0) g.globalAlpha *= clamp(drawn * 3)
    g.drawImage(layer, -pad, -pad, lw / scale, lh / scale)
    g.shadowColor = 'transparent'
    g.font = `${px}px ${HEAVY}`
    g.strokeStyle = part.color
    g.lineWidth = px * 0.02
    g.lineJoin = 'round'
    g.setLineDash([px * 5.2 * drawn, px * 5.2])
    letters(g, 'strokeText')
    g.restore()
    return at
  }
  /** What is poured: a stream from above the picture to y, from one moment to another. It falls, so its start and its end do too. */
  const pour = (g, u, from, to, x, y, w, kind = 'water') => {
    if (u < from || dry) return
    const top = -S * 0.1
    const drop = (s) => top + 0.5 * S * 9 * Math.max(0, s) ** 2 + S * 2.2 * Math.max(0, s)
    const [a, b] = [Math.min(y, u > to ? drop(u - to) : top), Math.min(y, drop(u - from))]
    if (b - a < 2) return
    const c = KINDS[kind]
    for (const [color, wide, off] of [[c.top, 1, 0], [c.body, 0.78, 0.05], [c.top, 0.14, -0.2]]) {
      g.fillStyle = color
      g.beginPath()
      const edge = (yy, side) => x + off * w + side * (w / 2) * wide * (1 - 0.28 * ((yy - top) / (y - top || 1))) + Math.sin(yy / 47 - u * 34 + side) * w * 0.05
      for (let yy = a; yy < b; yy += 14) g.lineTo(edge(yy, -1), yy)
      g.lineTo(x + off * w, b)
      for (let yy = b; yy > a; yy -= 14) g.lineTo(edge(yy, 1), yy)
      g.fill()
    }
  }
  /** One drop: it hangs from nothing, falls to y and lands at `at`. */
  const drop = (g, u, at, x, y, r, kind = 'coffee') => {
    const s = u - (at - 0.42)
    if (s < 0 || u >= at) return
    const yy = mix(-S * 0.06, y, (s / 0.42) ** 2)
    if (dry) return mark(g, x, yy)
    g.fillStyle = KINDS[kind].body
    g.beginPath()
    g.moveTo(x, yy - r * 2.5)
    g.quadraticCurveTo(x + r * 1.05, yy - r * 0.7, x + r, yy)
    g.arc(x, yy, r, 0, Math.PI)
    g.quadraticCurveTo(x - r * 1.05, yy - r * 0.7, x, yy - r * 2.5)
    g.fill()
    g.fillStyle = KINDS[kind].top
    g.beginPath()
    g.arc(x - r * 0.35, yy, r * 0.22, 0, 7)
    g.fill()
  }
  /** Drops thrown up at a moment from x, y. n: how many; hard: how high. */
  const splash = (g, u, at, x, y, n, hard, kind = 'water') => {
    const s = u - at
    if (s <= 0 || s > 0.95 || dry) return
    for (let i = 0; i < n; i++) {
      const [a, v] = [(-90 + (hash(i * 1.9 + at) - 0.5) * 118) * RAD, S * hard * (0.5 + 0.8 * hash(i * 5.3 + at))]
      const [px, py] = [x + Math.cos(a) * v * s, y + Math.sin(a) * v * s + S * 1.9 * s * s]
      const r = S * (0.004 + 0.0085 * hash(i * 7.7)) * (1 - smooth((s - 0.55) / 0.4))
      g.fillStyle = i % 3 ? KINDS[kind].body : KINDS[kind].top
      g.beginPath()
      g.ellipse(px, py, r, r * (1 + 0.6 * clamp(Math.abs(Math.sin(a) * v + S * 3.8 * s) / S)), 0, 0, 7)
      g.fill()
    }
  }
  /** A paper straw from a to b, over the knee c. k: how much of it is out; gulps: moments at which one goes up it. */
  const straw = (g, u, a, c, b, k, gulps = []) => {
    if (k <= 0 || dry) return
    const n = 90
    const at = (q) => [(1 - q) ** 2 * a[0] + 2 * q * (1 - q) * c[0] + q * q * b[0], (1 - q) ** 2 * a[1] + 2 * q * (1 - q) * c[1] + q * q * b[1]]
    for (const [grow, color] of [[1.45, 'rgba(14,16,30,0.9)'], [1, null]])
      for (let i = 0; i <= n * Math.min(1, k); i++) {
        const q = i / n
        const [x, y] = at(q)
        const fat = gulps.reduce((m, t) => Math.max(m, u > t && u < t + 0.3 ? Math.exp(-(((q - (u - t) / 0.3) / 0.09) ** 2)) : 0), 0)
        g.fillStyle = color ?? (Math.floor(i / 7) % 2 ? C.straw : '#fff3e0')
        g.beginPath()
        g.arc(x, y, S * 0.0098 * (1 + 0.55 * fat) * grow, 0, 7)
        g.fill()
      }
  }

  // ---- the place ----
  const pics = {}
  const picture = (name) => {
    const i = (pics[name] = new Image())
    i.src = new URL(`room/${name}.webp`, here).href
    return i.decode()
  }
  const MUG = { h: 0.3 } // of S
  /** How far the curtain is drawn aside for the cloth that hangs `lag` s behind the hand: [[when, 1 open or 0 shut], ...]. Pulled hard, so it runs past its place and swings back. */
  const curtain = (pulls, before = 0) => (u) =>
    pulls.reduce((was, [at, to]) => {
      const s = u - at
      return s <= 0 ? was : mix(was, to, s < 0.34 ? into(s / 0.34, 2.2) : 1 + 0.045 * ring(s - 0.34, 13, 5))
    }, before)
  const cloth = (g, u, open, lit) => {
    const [half, bunch, reach] = [W * 0.6, W * 0.13, W * 0.05]
    const [pw, ph] = [pics.shut.width, pics.shut.height]
    const n = open(u) === 0 && open(u - 0.3) === 0 ? 1 : 34
    for (const side of [0, 1]) {
      const place = (s, v) => {
        const x = -reach + s * mix(half, bunch, open(v - (1 - s) * 0.1))
        return side ? W - x : x
      }
      // the foot of the cloth comes after its top
      const swing = clamp((place(0.8, u) - place(0.8, u - 0.07)) * -0.0016, -0.16, 0.16)
      g.save()
      g.transform(1, 0, swing, 1, 0, 0)
      for (let i = 0; i < n; i++) {
        const [a, b] = [place(i / n, u), place((i + 1) / n, u)]
        const [x, w] = [Math.min(a, b), Math.abs(b - a) + 1.2]
        const from = side ? pw * (1 - (0.5 * (i + 1)) / n) : (pw * 0.5 * i) / n
        for (const [name, k] of [['shut', 1], ['lit', lit]]) {
          if (k <= 0.004) continue
          g.globalAlpha = k
          g.drawImage(pics[name], from, 0, (pw * 0.5) / n, ph * 0.9, x, -H * 0.03, w, H * 0.86)
        }
        g.globalAlpha = 1
      }
      const edge = place(1, u)
      const dark = g.createLinearGradient(edge, 0, edge + (side ? 1 : -1) * S * 0.05, 0)
      dark.addColorStop(0, `rgba(4,8,14,${0.55 * clamp(open(u) * 4)})`)
      dark.addColorStop(1, 'rgba(4,8,14,0)')
      g.fillStyle = dark
      g.fillRect(side ? edge : edge - S * 0.05, -H * 0.05, S * 0.05, H)
      g.restore()
    }
  }
  const steam = (g, u, x, y, k, size) => {
    if (dry || k <= 0) return
    for (let i = 0; i < 11; i++) {
      const s = (u * 0.36 + i / 11) % 1
      const sway = Math.sin(s * 7 - u * 1.6) * size * 0.13 * s + Math.sin(i * 2.4) * size * 0.05
      shadow(g, x + sway, y - s * size, size * mix(0.13, 0.36, s), size * mix(0.26, 0.42, s), 0.26 * k * Math.sin(Math.PI * s), '255,240,224')
    }
  }
  /** The mug: x, y is its foot, in the picture. jump: how high it is off the table, tilt in degrees; day: 0 to 1; hot: how much it steams. */
  const mug = (g, u, { x, y, jump = 0, tilt = 0, day = 1, hot = 1 }) => {
    if (dry) return mark(g, x, y - jump)
    const p = pics['mug-dawn']
    const h = MUG.h * S
    const w = (h * p.width) / p.height
    const body = w * 0.36 // the middle of the cup, left of the handle
    shadow(g, x + S * 0.012, y - S * 0.006, w * 0.98, S * 0.062, 0.75 / (1 + jump / 30), '8,5,8')
    shadow(g, x + S * 0.1 * day, y + S * 0.012, w * 1.5, S * 0.075, 0.42 * day, '30,12,4')
    put(g, x, y - jump, tilt, 1, 1, () => {
      g.drawImage(p, -body, -h, w, h)
      if (day > 0) (g.globalAlpha *= day), g.drawImage(pics['mug-sun'], -body, -h, w, h)
    })
    steam(g, u, x, y - h * 0.97 - jump, hot * mix(0.75, 1, day), S * 0.24)
  }

  // ---- who speaks ----
  const PLACE = ['day', 'shut', 'lit', 'table-dawn', 'table-sun', 'mug-dawn', 'mug-sun']
  /** cut: true for a video with a clear ground (a .webm with alpha): then the room, the table and the mug of the Style are round the person. */
  const speaker = (video, asked = {}) => {
    live = video
    cut = Boolean(asked.cut)
    return (motion.ready = Promise.all([fonts, video ? video.ready : kape.ready, ...PLACE.map(picture)]))
  }
  /** The light on KAPE: before sunrise it comes through the cloth, by day low from the window at the left. warm: the glow of what is in a number. */
  const light = (day, warm = 0) => {
    const d = Math.round(day * 24) / 24
    const v3 = (a, b) => a.map((v, i) => mix(v, b[i], d))
    return {
      fill: v3([0.6, 0.62, 0.8], [0.74, 0.66, 0.62]),
      lift: v3([0.02, 0.028, 0.05], [0.02, 0.012, 0.01]),
      lamps: [
        { x: -1.5, y: -1.1, z: 0.25, soft: 0.1, color: v3([0.62, 0.95, 1.5], [2.1, 1.42, 0.7]) },
        { x: 1.6, y: -0.8, z: 0.15, soft: 0.1, color: v3([0.35, 0.5, 0.85], [0.5, 0.42, 0.38]) },
        { x: 0.5, y: 1.9, z: 1.2, soft: 0.3, color: v3([0.6, 0.38, 0.22], [0.62, 0.4, 0.24]) },
        { x: -0.6, y: 1.3, z: 1, soft: 0.3, color: [0.95 * warm, 0.56 * warm, 0.12 * warm] },
      ],
    }
  }
  /**
   * The room with the speaker in it. The speaker Part's box is the head and chest in the wide shot (view.pix 4). view: { pix, x, y }: a nearer shot is a
   * cut to pix 5, moved by x, y (parts of S). day(u): 0 before sunrise, 1 morning; open: motion.curtain(...). act as kape.draw takes it.
   * knock: [[when, how hard], ...] what hits the table. cup: as mug takes it, x and y in parts of S and H; null when it is not on the table.
   * push: how much nearer the camera is, 0.06 is a lot; at: the spot it goes to, in parts of W and H. Words left of that spot never leave the picture.
   * front(g, all) draws the words and numbers: over the speaker, the table and the mug. between: before the mug, so that it stands in front.
   */
  const scene = (g, u, part, { view = {}, day = () => 1, open = () => 1, act = {}, knock = [], push = 0, at = [0.72, 0.62], cup = null, warm = 0, between, front }) => {
    const { pix: art = 4, x: vx = 0, y: vy = 0 } = view
    const pix = art * (S / 1080)
    const near = art / 4
    const breath = [Math.sin(u * 0.9) * S * 0.0022, Math.sin(u * 1.27 + 1) * S * 0.0026]
    const eye = [Math.round(part.x + part.w / 2 + vx * S), Math.round(part.y + 112 * pix + vy * S)]
    const lit = day(now)
    const seen = mix(0.26, 1, lit) // of the room: before sunrise one still sees it
    const all = { ...act, pix, x: eye[0], y: eye[1], light: light(lit, warm) }
    const table = H * TABLE
    const bump = knock.reduce((sum, [at, hard]) => sum + ring(u - at, 44, 12) * hard * S, 0)
    const cam = shake(u, knock.map(([at, hard]) => [at, hard * 0.55]))
    camera(g, { x: cam.x + breath[0], y: cam.y + breath[1], r: cam.r * 0.5, zoom: cam.zoom * 1.012 }, () => camera(g, { zoom: 1 + push }, () => {
      const film = () => {
        const f = live.frame
        const [w, h] = [f.videoWidth || f.width, f.videoHeight || f.height]
        const q = Math.max(W / w, H / h) * (part.zoom ?? 1) * mix(1, near, 0.72)
        // a nearer shot grows from the face
        const [cx, cy] = [W / 2 + (part.shiftX ?? 0), H * 0.36 + (part.shiftY ?? 0)]
        const at = [cx - (w * q) / 2, cy - h * q * 0.36, w * q, h * q]
        if (!cut || lit >= 1) return g.drawImage(f, ...at)
        // the night lies on the person, not on the room round them
        const layer = sheet('person')
        const p = layer.getContext('2d')
        p.setTransform(scale, 0, 0, scale, 0, 0)
        for (const [how, draw] of [['copy', 1], ['multiply', 0], ['destination-in', 1]]) {
          p.globalCompositeOperation = how
          p.fillStyle = blend('#7f94bd', '#ffffff', lit)
          if (draw) p.drawImage(f, ...at)
          else p.fillRect(0, 0, W, H)
        }
        g.drawImage(layer, 0, 0, W, H)
      }
      if (dry) (open(u) > 0 && open(u) < 1 && mark(g, open(u) * W * 0.5, 0)), mark(g, eye[0], eye[1] + bump)
      else if (live && !cut) {
        film()
        if (lit < 1) {
          // the night lies on the film itself
          g.save()
          g.globalCompositeOperation = 'multiply'
          g.fillStyle = blend('#6d84b0', '#ffffff', lit)
          g.fillRect(-W, -H, W * 3, H * 3)
          g.restore()
        }
      } else {
        const z = 1.06 * near
        const [bw, bh] = [W * 1.1 * z, H * 1.1 * z]
        g.imageSmoothingQuality = 'high'
        if (open(u) > 0 || open(u - 0.3) > 0) {
          g.drawImage(pics.day, W / 2 - bw / 2 - breath[0] * 3, H * 0.4 - bh * 0.46, bw, bh)
          if (lit < 1) (g.fillStyle = `rgba(12,24,48,${0.5 * (1 - lit)})`), g.fillRect(-W, -H, W * 3, H * 3)
        }
        g.save()
        g.translate(W / 2, 0)
        g.scale(mix(1, near, 0.6), 1)
        g.translate(-W / 2, 0)
        cloth(g, u, open, seen)
        g.restore()
        if (cut) film()
        else {
          shadow(g, eye[0] + S * 0.03, eye[1] + 130 * pix, 330 * pix, 420 * pix, mix(0.5, 0.26, lit), '6,8,16')
          kape.draw(g, now, all)
        }
        // the table, and what stands on it
        const t = pics['table-dawn']
        const [tw, th] = [W * 1.15, (W * 1.15 * t.height) / t.width]
        const ty = table + bump
        shadow(g, W / 2, ty, W * 1.5, S * 0.05, 0.6, '4,5,12')
        g.drawImage(t, W / 2 - tw / 2, ty, tw, th)
        g.globalAlpha = seen
        g.drawImage(pics['table-sun'], W / 2 - tw / 2, ty, tw, th)
        g.globalAlpha = 1
        // the speaker throws a shadow on it by day
        if (lit > 0) shadow(g, eye[0] + S * 0.12, ty + S * 0.05, S * 0.9, S * 0.3, 0.42 * lit, '40,16,6')
        if (!cut) {
          const st = kape.stand(now, all).name
          if (st === 'reach') shadow(g, eye[0] + 118 * pix, eye[1] + 172 * pix, 120 * pix, 22 * pix, 0.6, '6,5,10'), kape.draw(g, now, { ...all, part: [166, 214] })
        }
        if (lit > 0) {
          // the morning in the air: one broad ray from the window, and dust that hangs in it
          g.save()
          g.globalCompositeOperation = 'screen'
          g.save()
          g.translate(-S * 0.1, S * 0.1)
          g.rotate(58 * RAD)
          for (const [from, wide, k] of [[-0.42, 0.62, 0.3], [0.16, 0.24, 0.13]]) {
            const ray = g.createLinearGradient(0, from * S, 0, (from + wide) * S)
            for (let i = 0; i <= 8; i++) ray.addColorStop(i / 8, `rgba(255,186,96,${k * lit * Math.sin((i / 8) * Math.PI) ** 2})`)
            g.fillStyle = ray
            g.fillRect(-S * 0.4, from * S, S * 2.4, wide * S)
          }
          g.restore()
          for (let i = 0; i < 26; i++) {
            const [a, b] = [hash(i * 3.1), hash(i * 4.7)]
            const [mx, my] = [((a + u * 0.012 * (0.5 + b)) % 1) * S * 0.9, ((b + u * 0.02 * (0.4 + a)) % 1) * H * 0.62]
            g.fillStyle = `rgba(255,226,170,${lit * 0.55 * (0.4 + 0.6 * Math.sin(u * 1.4 + i * 2) ** 2)})`
            g.beginPath()
            g.arc(mx, my, S * (0.0012 + 0.002 * hash(i)), 0, 7)
            g.fill()
          }
          g.restore()
        }
        const v = g.createRadialGradient(W / 2, H * 0.44, S * 0.5, W / 2, H * 0.48, H * 0.68)
        v.addColorStop(0, 'rgba(6,9,20,0)')
        v.addColorStop(1, `rgba(6,9,20,${mix(0.5, 0.36, lit)})`)
        g.fillStyle = v
        g.fillRect(-W, -H, W * 3, H * 3)
      }
      between?.(g, all)
      if (cup && (!live || cut)) {
        const hop = knock.reduce((sum, [at, hard]) => sum + (u > at ? Math.abs(Math.exp(-(u - at) * 7) * Math.sin((u - at) * 15)) * hard * S * 4.5 : 0), 0)
        const tilt = knock.reduce((sum, [at, hard]) => sum + ring(u - at, 19, 6) * hard * 420, 0)
        mug(g, u, { hot: 1, ...cup, x: cup.x * S, y: cup.y * H + bump, jump: hop + (cup.jump ?? 0), tilt: tilt + (cup.tilt ?? 0), day: seen })
      }
      front?.(g, all)
    }, [at[0] * W, at[1] * H]))
    return all
  }
  /** Where KAPE's mouth is; of a video: what the Scene says, in parts of W and H. */
  const mouth = (all, own = [0.5, 0.42]) => (live ? [W * own[0], H * own[1]] : [all.x + 6 * all.pix, all.y + 42 * all.pix])
  /** A wave of warm light over all of it, from x, y: up in 0.1 s, gone after 0.6. */
  const burst = (g, u, at, x, y, k = 1) => {
    const s = u - at
    if (dry || s <= 0 || s > 0.8) return
    const a = k * (s < 0.1 ? s / 0.1 : Math.exp(-(s - 0.1) * 6.5))
    g.save()
    g.globalCompositeOperation = 'screen'
    for (const [dx, dy, size, c] of [[0, 0, 2.6, '255,140,40'], [-0.5, -0.5, 1.7, '255,190,90'], [0.45, -0.75, 1.5, '255,96,40'], [0.2, 0.5, 1.6, '255,170,70']]) shadow(g, x + S * dx * (0.4 + s * 2.4), y + S * dy * (0.4 + s * 2.4), S * size * (0.7 + s), S * size * (0.7 + s), 0.95 * a, c)
    g.restore()
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    ready: fonts, page, film, C, RAD, SLAM, GO, DRAWN, clamp, mix, smooth, out, into, hash, spring, ring, blend, during, shake, camera, put, shadow, wide, fit, big, small, vessel, pour, drop, splash, straw, curtain, mug, speaker, light, scene, mouth, burst, still, mark, sheet, TABLE,
    get dry() { return dry }, get now() { return now },
  }
  return motion
})()
