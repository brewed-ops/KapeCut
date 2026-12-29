// The motion helper of this Style. A Scene loads it after kc-parts.js and wispy.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. The font is found beside this file.
//
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 32 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Dot Sans', `url("${new URL('fonts/figtree.woff2', here).href}")`, { weight: '300 900' })
  document.fonts.add(face)
  const C = { paper: '#dddbde', ink: '#0c0f0d', faded: '#a9a7ab', dot: '#6fd644', night: '#050806', pale: '#eef3ea' }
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
  /** A knock s seconds ago: up at once, then swinging out. */
  const ring = (s, speed = 26, dies = 9) => (s <= 0 ? 0 : Math.exp(-dies * s) * Math.sin(speed * s))
  /** The value at u of [[t, value], ...], each reached softly. */
  const keys = (list, u) => {
    let i = 0
    while (i < list.length - 1 && u >= list[i + 1][0]) i++
    if (i === list.length - 1 || u <= list[0][0]) return list[u <= list[0][0] ? 0 : i][1]
    return mix(list[i][1], list[i + 1][1], smooth((u - list[i][0]) / (list[i + 1][0] - list[i][0])))
  }
  const rgb = (c) => (c[0] === '#' ? (c.length === 4 ? [...c.slice(1)].map((v) => parseInt(v + v, 16)) : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))) : c.match(/[\d.]+/g).slice(0, 3).map(Number))
  const blend = (a, b, k) => {
    const [p, q] = [rgb(a), rgb(b)]
    return `rgb(${p.map((v, i) => Math.round(mix(v, q[i], clamp(k)))).join(',')})`
  }
  const clear = (c, a) => `rgba(${rgb(c).join(',')},${a})`

  // ---- the page and the camera ----
  let main, W, H, S, scale
  const sheets = new Map()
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
  let dry = false
  let marks = []
  /** Every move says where it is: film compares two moments to know how fast the picture moves. */
  const mark = (g, x, y) => {
    const m = g.getTransform()
    marks.push([m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f])
  }
  const SHUTTER = 0.02 // s that a Frame is open
  const film = (draw) => (t, parts) => {
    const at = (u) => {
      dry = true
      marks = []
      main.setTransform(scale, 0, 0, scale, 0, 0)
      draw(main, u, parts)
      dry = false
      return marks
    }
    const [now, before] = [at(t), at(Math.max(0, t - SHUTTER))]
    const [w, h] = [main.canvas.width, main.canvas.height]
    const near = ([x, y]) => x > -w * 0.4 && x < w * 1.4 && y > -h * 0.3 && y < h * 1.3
    let far = 0
    if (now.length === before.length) now.forEach((p, i) => (near(p) || near(before[i])) && (far = Math.max(far, Math.hypot(p[0] - before[i][0], p[1] - before[i][1]))))
    const n = far < 3 * scale ? 1 : Math.round(clamp(far / (4 * scale), 3, 32))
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
  /** Looks at x, y from zoom away, with the knocks of hits: [[when, how hard, from which side in degrees], ...]. */
  const camera = (g, u, { x = W / 2, y = H / 2, zoom = 1, r = 0, hits = [] }, draw) => {
    let [kx, ky] = [0, 0]
    for (const [at, hard, side = 90] of hits) {
      const k = ring(u - at, 58, 10) * hard * S
      kx += Math.cos(side * RAD) * k
      ky += Math.sin(side * RAD) * k
    }
    g.save()
    g.translate(W / 2 + kx, H / 2 + ky)
    g.rotate(r * RAD)
    g.scale(zoom, zoom)
    g.translate(-x, -y)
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

  // ---- grounds and light ----
  /** The empty page: a soft light in its middle, a little darker to the edges. */
  const paper = (g, part) => {
    if (dry) return
    const far = Math.hypot(W, H) * 0.56
    const k = g.createRadialGradient(W / 2, H * 0.47, 0, W / 2, H * 0.47, far)
    k.addColorStop(0, blend(part.color, '#ffffff', 0.26))
    k.addColorStop(0.5, part.color)
    k.addColorStop(1, blend(part.color, C.ink, 0.09))
    g.fillStyle = k
    g.fillRect(-W, -H, W * 3, H * 3)
  }
  /** A soft round of colour, r wide around x, y. */
  const soft = (g, x, y, rx, ry, color, k) => {
    if (dry || k <= 0) return
    put(g, x, y, 0, rx, ry, () => {
      const f = g.createRadialGradient(0, 0, 0, 0, 0, 1)
      for (const [at, a] of [[0, 1], [0.12, 0.86], [0.3, 0.55], [0.5, 0.26], [0.72, 0.08], [0.88, 0.015], [1, 0]]) f.addColorStop(at, clear(color, a * k))
      g.fillStyle = f
      g.fillRect(-1, -1, 2, 2)
    })
  }
  const shadow = (g, x, y, w, h, k) => soft(g, x, y, w / 2, h / 2, C.ink, k)
  /** Draws what is only seen as far as a light reaches it: lights [{ x, y, r, k }], dim: how much is seen without any. after: drawn on top, not dimmed. */
  const lit = (g, lights, dim, draw, { color = C.night, after } = {}) => {
    if (dry) return draw(g)
    const c = sheet('lit')
    const ctx = c.getContext('2d')
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, c.width, c.height)
    ctx.setTransform(g.getTransform())
    draw(ctx)
    ctx.restore()
    const veil = sheet('veil')
    const v = veil.getContext('2d')
    v.save()
    v.setTransform(1, 0, 0, 1, 0, 0)
    v.globalCompositeOperation = 'source-over'
    v.clearRect(0, 0, veil.width, veil.height)
    v.fillStyle = clear(color, 1 - dim)
    v.fillRect(0, 0, veil.width, veil.height)
    v.setTransform(g.getTransform())
    v.globalCompositeOperation = 'destination-out'
    for (const l of lights) soft(v, l.x, l.y, l.r, l.r, '#000000', clamp(l.k))
    for (const l of lights) if (l.k > 0) soft(v, l.x, l.y, l.r * 0.6, l.r * 0.6, '#000000', clamp(l.k))
    v.restore()
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'source-atop'
    ctx.drawImage(veil, 0, 0)
    ctx.restore()
    if (after) {
      ctx.save()
      ctx.setTransform(g.getTransform())
      after(ctx)
      ctx.restore()
    }
    g.save()
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.drawImage(c, 0, 0)
    g.restore()
  }

  // ---- words ----
  const TIGHT = -0.035 // between letters, in parts of the size
  const setFont = (g, px, weight = 700) => (g.font = `${weight} ${px}px 'Dot Sans'`)
  const laid = new Map()
  const LOW = 0.78 // the baseline, down the box of a line
  /** The words and letters of a Part's line: { size, wide, base, words: [{ text, x, w, mid, top, letters }], letters }. align: 'left' or 'middle' of its box. */
  const lay = (part, align = 'left', text = part.text, weight = 700) => {
    const key = [text, part.size, part.w, part.x, part.y, part.h, align, weight].join('|')
    if (laid.has(key)) return laid.get(key)
    main.save()
    setFont(main, 100, weight)
    const all = [...text]
    const at = (n) => main.measureText(all.slice(0, n).join('')).width / 100 + TIGHT * n
    const full = Math.max(0.01, at(all.length) - TIGHT)
    const size = Math.min(part.size, part.w / full)
    const left = part.x + (align === 'middle' ? (part.w - full * size) / 2 : 0)
    const base = part.y + part.h * LOW
    const letters = all.map((char, i) => {
      const m = main.measureText(char)
      const w = (m.width / 100) * size
      return { char, i, x: left + at(i) * size, w, mid: left + at(i) * size + w / 2, top: base - (m.actualBoundingBoxAscent / 100) * size }
    })
    main.restore()
    const words = []
    letters.forEach((l, i) => {
      if (l.char === ' ') return
      if (!words.length || letters[i - 1].char === ' ') words.push({ i: words.length, letters: [] })
      words.at(-1).letters.push(l)
    })
    for (const w of words) {
      const [a, b] = [w.letters[0], w.letters.at(-1)]
      Object.assign(w, { x: a.x, w: b.x + b.w - a.x, mid: (a.x + b.x + b.w) / 2, top: Math.min(...w.letters.map((l) => l.top)) })
    }
    if (laid.size > 200) laid.clear()
    const made = { size, base, weight, wide: full * size, left, right: left + full * size, letters, words }
    laid.set(key, made)
    return made
  }
  /** Letters one by one. how(letter): { x, y, r, sx, sy, o, color, blur } about its own foot; nothing given: at rest. */
  const word = (g, line, list, color, how = () => null) => {
    setFont(g, line.size, line.weight)
    for (const l of list) {
      const { x = 0, y = 0, r = 0, sx = 1, sy = 1, o = 1, color: own, blur = 0 } = how(l) ?? {}
      if (dry) {
        mark(g, l.mid + x, line.base + y)
        continue
      }
      if (l.char === ' ' || o <= 0.004 || sx <= 0 || sy <= 0) continue
      g.fillStyle = own ?? color
      put(g, l.mid + x, line.base + y, r, sx, sy, () => {
        g.globalAlpha *= clamp(o)
        if (blur < 0.4) return g.fillText(l.char, -l.w / 2, 0)
        // out of focus: only the shadow of the letter, which stands far outside
        const m = g.getTransform()
        const far = 6000
        g.shadowColor = own ?? color
        g.shadowBlur = blur * 2
        g.shadowOffsetX = far
        g.setTransform(m.a, m.b, m.c, m.d, m.e - far, m.f)
        g.fillText(l.char, -l.w / 2, 0)
      })
    }
  }
  /**
   * A word that the dot calls up, s seconds ago: from 0.45 of its size below, out of a blur, in the dot's colour that turns to ink.
   * Gives what `word` needs. enter: 0 to 1, the way in.
   */
  const called = (part, line, s, tint = C.dot) => {
    if (s <= 0) return { y: 0, o: 0 }
    const own = part.ease === undefined || part.ease === 'calm'
    const k = own ? out(s / 0.42, 4) : s >= 0.42 ? 1 : kcParts.EASES[part.ease](s / 0.42)
    const zoom = main.getTransform().a
    return { y: (1 - k) * line.size * 0.45, o: smooth(s / 0.14), blur: line.size * 0.11 * (1 - out(s / 0.24, 2)) * zoom, color: blend(tint, part.color, smooth((s - 0.07) / 0.26)) }
  }
  /** The same way out, s seconds ago: up, thinner, into a blur. */
  const sent = (line, s) => {
    const k = smooth(s / 0.2)
    return { y: -k * line.size * 0.22, o: 1 - k, blur: line.size * 0.1 * k * main.getTransform().a }
  }

  // ---- the dot ----
  /**
   * A way of hops, each a clean throw: stops [{ at, x, y, up, from }]: it touches x, y at `at`, thrown `up` px over the straight line from the stop
   * before (it left there at `from`, or at once). y may be a function of the moment. Gives { x, y, sx, sy, r, air }.
   */
  const throws = (stops, u) => {
    const Y = (s, v) => (typeof s.y === 'function' ? s.y(v) : s.y)
    let i = 0
    while (i < stops.length - 1 && u >= stops[i + 1].at) i++
    const [here, next] = [stops[i], stops[i + 1]]
    const left = next ? (next.from ?? here.at) : Infinity
    if (u < left) {
      const k = ring(u - here.at, 30, 11) * (here.hard ?? 0.45)
      const crouch = next && next.from ? smooth((u - left + 0.12) / 0.1) * 0.3 : 0
      return { x: here.x, y: Y(here, u), sx: 1 + (k + crouch) * 0.7, sy: 1 - k - crouch, r: 0, air: 0 }
    }
    const p = clamp((u - left) / (next.at - left))
    const way = (q) => [mix(here.x, next.x, q), mix(Y(here, left), Y(next, next.at), q) - (next.up ?? 0) * 4 * q * (1 - q)]
    const [[x, y], [x2, y2]] = [way(p), way(Math.min(1, p + 0.03))]
    const fast = Math.hypot(x2 - x, y2 - y) / (0.03 * (next.at - left)) / S
    const k = clamp(fast * 0.05, 0, 0.35)
    return { x, y, sx: 1 + k, sy: 1 - k * 0.55, r: p < 0.97 ? Math.atan2(y2 - y, x2 - x) / RAD : 0, air: Math.sin(Math.PI * p) }
  }
  /** The dot: round, stretched along its way; it stands on x, y with its lower edge. */
  const dot = (g, d, r, color, k = 1) => {
    if (dry) return mark(g, d.x, d.y)
    if (k <= 0) return
    // turned when it flies, flat on its foot when it lands
    put(g, d.x, d.y - r * k * (d.r ? 1 : d.sy ?? 1), d.r ?? 0, d.sx ?? 1, d.sy ?? 1, () => {
      g.fillStyle = color
      g.beginPath()
      g.arc(0, 0, r * k, 0, 7)
      g.fill()
    })
  }
  /** Twelve short strokes that fly off a dot when it says "here", s seconds ago. */
  const tick = (g, x, y, r, s, color) => {
    if (dry || s <= 0 || s > 0.5) return
    const k = out(s / 0.42, 3)
    g.save()
    g.strokeStyle = color
    g.lineCap = 'round'
    g.lineWidth = r * 0.26 * (1 - k * 0.6)
    g.globalAlpha *= 1 - smooth((s - 0.22) / 0.24)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const [p, q] = [r * mix(1.3, 5.6, k), r * mix(1.7, 5.6 + 0.9 * (1 - k), k)]
      g.beginPath()
      g.moveTo(x + Math.cos(a) * p, y + Math.sin(a) * p)
      g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q)
      g.stroke()
    }
    g.restore()
  }

  // ---- the list on a drum ----
  /** Where row a (in degrees from the front, below is more) of a drum of radius R stands: { y, sy, near } about its middle. */
  const drum = (a, R) => ({ y: R * Math.sin(a * RAD), sy: Math.cos(a * RAD), near: 1 / (1 + (1 - Math.cos(a * RAD)) * 0.34) })

  // ---- the actor: a way of hops ----
  /**
   * stops: [{ at, x, y, air, up, spin, hard }]: it lands at `at` on x, y (y may be a function of the moment, for a thing that gives way),
   * after `air` s in the air, `up` px over the straight line, `spin` turns; hard: how much the landing squashes it. Gives its feet at u:
   * { x, y, r, sx, sy, air }. It crouches before each jump and stretches with its speed.
   */
  const hops = (stops, u) => {
    const y = (stop, at) => (typeof stop.y === 'function' ? stop.y(at) : stop.y)
    let i = 0
    while (i < stops.length - 1 && u >= stops[i + 1].at - (stops[i + 1].air ?? 0.26)) i++
    const [here, next] = [stops[i], stops[i + 1]]
    const air = here.air ?? 0.26
    if (u < here.at && i > 0) {
      const p = clamp((u - here.at + air) / air)
      const from = stops[i - 1]
      const [y0, y1] = [y(from, here.at - air), y(here, here.at)]
      const up = here.up ?? S * 0.16
      const way = (q) => mix(y0, y1, q) - up * 4 * q * (1 - q)
      const speed = (way(Math.min(1, p + 0.04)) - way(Math.max(0, p - 0.04))) / (0.08 * air) / S
      const k = clamp(Math.abs(speed) * 0.045, 0, 0.3)
      return { x: mix(from.x, here.x, p), y: way(p), r: 360 * (here.spin ?? 0) * smooth(p) + ((here.x - from.x) / S) * 26 * Math.sin(Math.PI * p), sx: 1 - k * 0.6, sy: 1 + k, air: Math.sin(Math.PI * p) }
    }
    const landed = ring(u - here.at, 25, 9) * (here.hard ?? 0.4)
    const off = next ? next.at - (next.air ?? 0.26) : Infinity
    const crouch = next ? smooth((u - off + 0.15) / 0.11) * (next.crouch ?? 0.24) : 0
    const down = landed + crouch
    return { x: here.x, y: y(here, u), r: 0, sx: 1 + down * 0.7, sy: Math.max(0.3, 1 - down), air: 0 }
  }
  /** The feet of an actor, moved along when the user drags its Part away from where the Scene has it (homeX, homeY). */
  const dragged = (part, feet) => {
    const [dx, dy] = [part.x - (part.homeX ?? part.x), part.y - (part.homeY ?? part.y)]
    return (v) => {
      const f = feet(v)
      return { ...f, x: f.x + dx, y: f.y + dy }
    }
  }
  /** The actor on the feet a Scene gives (a function of the moment; z: how much larger than its Part). Gives where its head and paws are. */
  const ghost = (g, u, own, feet, act = {}) => {
    if (u < own.from || u >= own.to) return null
    const [X, Y, z] = [own.x + own.w / 2, own.y + own.h, feet(u).z ?? 1]
    const part = { ...own, x: X - (own.w * z) / 2, y: Y - own.h * z, w: own.w * z, h: own.h * z }
    const move = (v) => {
      const f = feet(v)
      return { x: f.x - X, y: f.y - Y, r: f.r ?? 0, sx: f.sx ?? 1, sy: f.sy ?? 1 }
    }
    const all = { float: 0, ...act, move }
    const at = wispy.where(u, part, all)
    if (dry) {
      for (const p of [at.feet, at.head, at.paws.L, at.paws.R]) mark(g, ...p)
      return at
    }
    return wispy.draw(g, u, part, all)
  }
  /** A light inside the actor's sheet: drawn over it, only where it is. at: the places `ghost` gave; k: how bright. */
  const lantern = (g, at, color, k) => {
    if (dry || k <= 0) return
    const [x, y] = at.out([100, 132])
    const r = 100 * at.s
    g.save()
    g.globalCompositeOperation = 'source-atop'
    soft(g, x, y, r * 1.7, r * 1.9, color, 0.8 * k)
    soft(g, x, y + r * 0.1, r * 0.75, r * 0.7, '#fbffe9', 0.95 * k)
    g.restore()
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  return {
    ready: face.load(), page, film, C, RAD, clamp, mix, smooth, out, into, hash, spring, ring, keys, blend, clear, camera, put, paper, soft, shadow, lit, lay, word, called, sent, throws, dot, tick, drum, hops, dragged, ghost, lantern, still, mark, setFont,
    get dry() { return dry },
  }
})()
