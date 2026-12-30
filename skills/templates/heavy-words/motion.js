// The motion helper of this Style. A Scene loads it after kc-parts.js and wispy.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. The font is found beside this file.
//
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 16 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Heavy Sans', `url("${new URL('fonts/host-grotesk.woff2', here).href}")`, { weight: '300 800' })
  document.fonts.add(face)
  const C = { paper: '#f6f4ee', shade: '#e3e0d6', ink: '#0b0d18', faded: '#c9c6ba', blue: '#2b3cf6', deep: '#040819', white: '#f7f7fc' }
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
    return `rgb(${p.map((v, i) => Math.round(mix(v, q[i], clamp(k)))).join(',')})`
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
  let dry = false
  let marks = []
  /** Every move says where it is: film compares two moments to know how fast the picture moves. */
  const mark = (g, x, y) => {
    const m = g.getTransform()
    marks.push([m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f])
  }
  const SHUTTER = 0.024 // s that a Frame is open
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
    const n = far < 3 * scale ? 1 : Math.round(clamp(far / (8 * scale), 3, 18))
    const one = (ctx, u) => {
      ctx.save()
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      ctx.clearRect(0, 0, W, H)
      gloss = floor = null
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
    if (floor) shine(floor)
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
  /** A floor that shines: what stands above y is seen in it, upside down, and goes out over `long`. m: the camera's matrix, whose places y and long are in. Once a Frame, over the finished picture. */
  const shine = ({ m, y, long, k }) => {
    const g = main
    const c = sheet('shine', Math.ceil(main.canvas.width / 3), Math.ceil(main.canvas.height / 3))
    const s = c.getContext('2d')
    const small = new DOMMatrix([c.width / main.canvas.width, 0, 0, c.height / main.canvas.height, 0, 0])
    s.globalCompositeOperation = 'copy'
    s.setTransform(small.multiply(m).multiply(new DOMMatrix([1, 0, 0, -1, 0, 2 * y])).multiply(m.inverse()))
    s.drawImage(g.canvas, 0, 0)
    s.globalCompositeOperation = 'destination-in'
    s.setTransform(small.multiply(m))
    const f = s.createLinearGradient(0, y, 0, y + long)
    f.addColorStop(0, `rgba(0,0,0,${k})`)
    f.addColorStop(1, 'rgba(0,0,0,0)')
    s.fillStyle = f
    s.fillRect(-9 * S, y, 18 * S, 9 * S)
    g.save()
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.imageSmoothingQuality = 'medium'
    g.drawImage(c, 0, 0, main.canvas.width, main.canvas.height)
    g.restore()
  }
  let gloss = null // set by a paper with `full`: { g, y }, until the camera has drawn what stands on it
  let floor = null // the shining floor of this Frame, drawn by film
  const camera = (g, { x = 0, y = 0, r = 0, zoom = 1 }, draw, [cx, cy] = [W / 2, H / 2]) => {
    g.save()
    g.translate(cx + x, cy + y)
    g.rotate(r * RAD)
    g.scale(zoom, zoom)
    g.translate(-cx, -cy)
    draw()
    if (!dry && gloss?.g === g) (floor = { m: g.getTransform(), y: gloss.y, long: S * 0.6, k: 0.26 }), (gloss = null)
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

  // ---- grounds ----
  /** Paper in one light from above. `full: true` on its Part, and `floor`, where things stand: the floor shines down to the lower edge. */
  const paper = (g, u, part) => {
    if (dry || u < part.from) return
    if (part.full) gloss = { g, y: part.floor ?? H / 2 + S * 0.28 }
    const k = g.createLinearGradient(0, 0, 0, H)
    k.addColorStop(0, blend(part.color, '#ffffff', 0.35))
    k.addColorStop(0.55, part.color)
    k.addColorStop(1, blend(part.color, C.ink, 0.1))
    g.fillStyle = k
    g.fillRect(-W, -H, W * 3, H * 3)
  }
  /** A soft shadow on the ground, w wide, k dark. */
  const shadow = (g, x, y, w, h, k, color = '11,13,24') => {
    if (dry || k <= 0) return
    put(g, x, y, 0, w / 2, h / 2, () => {
      const soft = g.createRadialGradient(0, 0, 0, 0, 0, 1)
      for (const [at, a] of [[0, 1], [0.35, 0.72], [0.65, 0.28], [0.85, 0.07], [1, 0]]) soft.addColorStop(at, `rgba(${color},${a * k})`)
      g.fillStyle = soft
      g.fillRect(-1, -1, 2, 2)
    })
  }

  // ---- words ----
  const setFont = (g, px, weight = 600) => (g.font = `${weight} ${px}px 'Heavy Sans'`)
  const TIGHT = -0.045 // between letters, in parts of the size
  const laid = new Map()
  /** The letters of a line: where each stands from its left edge, its width and height; the size that fits its box. */
  const lay = (part, weight = 600) => {
    const key = [part.text, part.size, part.w, weight].join('|')
    if (laid.has(key)) return laid.get(key)
    main.save()
    setFont(main, 100, weight)
    const all = [...part.text]
    const x = (n) => main.measureText(all.slice(0, n).join('')).width / 100 + TIGHT * n
    const wide = Math.max(0.01, x(all.length) - TIGHT)
    const size = Math.min(part.size, part.w / wide)
    const letters = all.map((char, i) => {
      const m = main.measureText(char)
      return { char, x: x(i) * size, w: (m.width / 100) * size, top: (m.actualBoundingBoxAscent / 100) * size }
    })
    main.restore()
    if (laid.size > 200) laid.clear()
    laid.set(key, { size, letters, wide: wide * size })
    return laid.get(key)
  }
  const LOW = 0.8 // the baseline, down the box of a line
  /** One line, letter by letter. how(letter, i, middle): { x, y, r, sx, sy, o } of each, about its own foot. */
  const word = (g, u, part, how = () => ({}), color = part.color, weight = 600) => {
    if (u < part.from || u >= part.to) return
    const { size, letters } = lay(part, weight)
    const base = part.y + part.h * LOW
    setFont(g, size, weight)
    g.fillStyle = color
    letters.forEach((l, i) => {
      const at = part.x + l.x + l.w / 2
      const { x = 0, y = 0, r = 0, sx = 1, sy = 1, o = 1 } = how(l, i, at) ?? {}
      if (dry) return mark(g, at + x, base + y - l.top * sy)
      if (l.char === ' ' || o <= 0 || sx <= 0 || sy <= 0) return
      put(g, at + x, base + y, r, sx, sy, () => {
        g.globalAlpha *= clamp(o)
        g.fillText(l.char, -l.w / 2, 0)
      })
    })
  }
  /** How high each letter of a stamped word stands: it is pressed out from under a foot at hitX, the near letters first. dents: [[when, x, how deep]]. */
  const stamped = (part, u, hitX, dents = []) => (l, i, at) => {
    const late = (Math.abs(at - hitX) / S) * 0.09
    let sy = 0.05 + 0.95 * enter({ ...part, from: part.from + late }, u, 'pop', 620, 19)
    let r = ((at - hitX) / S) * 16 * ring(u - part.from - late, 17, 8)
    for (const [when, x, deep] of dents) {
      const far = Math.abs(at - x) / S
      const k = ring(u - when - far * 0.12, 24, 8) * deep * Math.exp(-((far / 0.32) ** 2))
      sy -= k * 0.5
      r += k * 9 * Math.sign(at - x)
    }
    return { sy: Math.max(0.03, sy), sx: 1 + (1 - Math.min(1.3, sy)) * 0.1, r }
  }
  /** The top of a word at x, for whoever stands on it. */
  const topOf = (part, u, x, how) => {
    const { letters } = lay(part)
    const near = letters.reduce((a, l) => (l.char !== ' ' && Math.abs(part.x + l.x + l.w / 2 - x) < Math.abs(part.x + a.x + a.w / 2 - x) ? l : a), letters[0])
    return part.y + part.h * LOW - near.top * (how?.(near, 0, part.x + near.x + near.w / 2).sy ?? 1)
  }

  /** A word that falls out of the picture's top and lands `fall` s later: every letter lands by itself, left to right or the other way. */
  const dropped = (part, u, fall = 0.17, other = false) => (l, i, at) => {
    const n = lay(part).letters.length
    const late = (other ? n - 1 - i : i) * 0.013
    const s = u - part.from - late
    const p = clamp(s / fall)
    const k = ring(s - fall, 25, 10)
    return { y: -(H * 0.62) * (1 - p * p), sy: 1 - k * 0.42 + (p < 1 ? 0.18 : 0), sx: 1 + k * 0.22, r: ring(s - fall, 19, 9) * (hash(i + part.from) - 0.5) * 16 }
  }

  // ---- slips of paper: small cards with a line or two on them ----
  /** A card as a picture, made once: { w, h, draw } in the picture's pixels. rows: [[text, size, weight, colour], ...]. */
  const slips = new Map()
  const slip = (key, w, h, paint, { color = '#ffffff', round = 0.03, dark = 0.2, soft = 0 } = {}) => {
    const name = [key, w, h, color, soft].join('|')
    if (!slips.has(name)) {
      const [pad, sharp] = [S * 0.05, scale * 1.5]
      const c = Object.assign(document.createElement('canvas'), { width: Math.ceil((w + pad * 2) * sharp), height: Math.ceil((h + pad * 2) * sharp) })
      const g = c.getContext('2d')
      g.scale(sharp, sharp)
      g.translate(pad, pad)
      g.fillStyle = color
      g.beginPath()
      g.roundRect(0, 0, w, h, S * round)
      g.save()
      g.shadowColor = `rgba(16,18,40,${dark})`
      g.shadowBlur = S * 0.03 * sharp
      g.shadowOffsetY = S * 0.011 * sharp
      g.fill()
      g.restore()
      g.save()
      g.clip()
      paint(g, w, h)
      g.restore()
      if (soft) {
        // out of focus: the same picture through a wide lens, once
        const from = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height })
        from.getContext('2d').drawImage(c, 0, 0)
        g.setTransform(1, 0, 0, 1, 0, 0)
        g.clearRect(0, 0, c.width, c.height)
        g.filter = `blur(${soft * S * sharp}px)`
        g.drawImage(from, 0, 0)
        g.filter = 'none'
      }
      if (slips.size > 120) slips.clear()
      slips.set(name, { c, pad, sharp, w, h })
    }
    const { c, pad, sharp } = slips.get(name)
    return (g) => (dry ? (mark(g, -w / 2, -h / 2), mark(g, w / 2, h / 2)) : g.drawImage(c, -w / 2 - pad, -h / 2 - pad, c.width / sharp, c.height / sharp))
  }

  /** One of the small notes that want something: a tile, what it says, a grey line under it. */
  const note = (text, i, soft = 0) => {
    const [title, more] = text.split('|')
    const [w, h] = [S * 0.56, S * 0.15]
    const card = slip(text, w, h, (g) => {
      g.fillStyle = [C.ink, '#d9d5c8', C.blue, '#8d8a80'][i % 4]
      g.beginPath()
      g.roundRect(S * 0.026, S * 0.03, S * 0.09, S * 0.09, S * 0.024)
      g.fill()
      g.fillStyle = i % 4 === 1 ? C.ink : '#ffffff'
      setFont(g, S * 0.056, 700)
      g.textAlign = 'center'
      g.fillText(title[0], S * 0.071, S * 0.094)
      g.textAlign = 'left'
      g.letterSpacing = `${-0.001 * S}px`
      g.fillStyle = C.ink
      setFont(g, S * 0.043, 650)
      g.fillText(title, S * 0.138, S * 0.068)
      g.fillStyle = '#77747c'
      setFont(g, S * 0.033, 450)
      g.fillText(more ?? '', S * 0.138, S * 0.113)
    }, { round: 0.034, dark: 0.26, soft })
    return card
  }

  // ---- the ground that breaks ----
  const pieces = new Map()
  /** The picture in splinters around a point: rings and rays, bent, each a triangle or a slab. */
  const splinters = (cx, cy, seed = 5) => {
    const key = [cx, cy, seed].join()
    if (pieces.has(key)) return pieces.get(key)
    const rings = [0, 0.09, 0.22, 0.42, 0.7, 1.05, 1.5, 2.1].map((r) => r * S)
    const rays = 13
    const at = (i, j) => {
      const n = ((j % rays) + rays) % rays
      const a = ((n + (hash(n * 3.1 + seed) - 0.5) * 0.62 + (hash(i * 7.7 + n * 2.3 + seed) - 0.5) * 0.36) / rays) * Math.PI * 2 + (j >= rays ? Math.PI * 2 : 0)
      const r = rings[i] * (1 + (hash(i * 5.3 + n * 1.7 + seed) - 0.5) * 0.34)
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]
    }
    const all = []
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < rays; j++) {
        const [a, b, c, d] = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]
        for (const p of i === 0 ? [[a, c, d]] : hash(i * 11 + j * 3 + seed) < 0.45 ? [[a, b, c, d]] : hash(i + j * 13) < 0.5 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]) {
          const mid = [0, 1].map((k) => p.reduce((sum, q) => sum + q[k], 0) / p.length)
          const n = all.length
          all.push({ p, mid, far: Math.hypot(mid[0] - cx, mid[1] - cy) / S, a: Math.atan2(mid[1] - cy, mid[0] - cx), h: [hash(n + 0.1), hash(n + 0.2), hash(n + 0.3), hash(n + 0.4)] })
        }
      }
    }
    pieces.set(key, all)
    return all
  }
  /** What was on the ground when it broke, painted once per set of values. */
  const shot = (name, key, paint) => {
    const c = sheet(name)
    if (c.key !== key) {
      c.key = key
      const g = c.getContext('2d')
      g.setTransform(scale, 0, 0, scale, 0, 0)
      g.clearRect(0, 0, W, H)
      const was = dry
      dry = false
      paint(g)
      dry = was
    }
    return c
  }
  /** The splinters s "seconds" after the break: s runs as the Scene wants, so the break can hang in the air. */
  const shatter = (g, s, picture, cx, cy, { front = null } = {}) => {
    const all = splinters(cx, cy)
    for (const { p, mid, far, a, h } of all) {
      const near = (h[0] * 1.15 - 0.25) * (mid[1] > cy ? 0.62 : 1) // how much of its way is to us
      if (front !== null && near > 0.45 !== front) continue
      const go = Math.max(0, s - far * 0.035)
      const speed = (1.5 - Math.min(1.1, far * 0.62)) * (0.75 + h[1] * 0.6)
      const way = 1 - Math.exp(-go * 2.6)
      const x = mid[0] + Math.sign(mid[0] - cx) * Math.max(0, near) * go * go * S * 0.9 + Math.cos(a) * speed * way * S * 0.72 + (mid[0] - cx) * 0.012 * Math.min(1, s * 90)
      const y = mid[1] + Math.sin(a) * speed * way * S * 0.72 - go * go * S * 0.9 - go * S * 0.25 + (mid[1] - cy) * 0.012 * Math.min(1, s * 90)
      const size = 1 / Math.max(0.24, 1 - near * Math.min(1, go * 1.05))
      const [tx, ty, spin] = [(h[2] - 0.5) * 9 * go, (h[3] - 0.5) * 9 * go, (h[1] - 0.5) * 3.4 * go]
      if (y < -H * 0.5 || Math.abs(x - W / 2) > W * 1.4) continue
      if (dry) {
        if (h[1] < 0.25) mark(g, x, y)
        continue
      }
      g.save()
      g.translate(x, y)
      g.rotate(spin)
      g.transform(Math.cos(ty) * size, 0, Math.sin(tx) * Math.sin(ty) * size, Math.cos(tx) * size, 0, 0)
      g.translate(-mid[0], -mid[1])
      const line = new Path2D()
      p.forEach((q, i) => (i ? line.lineTo(...q) : line.moveTo(...q)))
      line.closePath()
      const back = Math.cos(tx) * Math.cos(ty) < 0
      const lit = Math.abs(Math.cos(tx + 0.5) * Math.cos(ty - 0.4))
      if (go > 0.01) {
        g.save()
        g.translate(S * 0.006, S * 0.01)
        g.fillStyle = '#8f93c4'
        g.fill(line)
        g.restore()
      }
      if (back) g.fillStyle = '#d5d6ea'
      else (g.fillStyle = g.createPattern(picture, 'no-repeat')), g.fillStyle.setTransform(new DOMMatrix([1 / scale, 0, 0, 1 / scale, 0, 0]))
      g.fill(line)
      g.fillStyle = `rgba(18,28,140,${clamp((1 - lit) * 0.42 + clamp(go * 0.9) * 0.4, 0, 0.82)})`
      if (go > 0.004) g.fill(line)
      // the edge that catches the light
      g.lineWidth = S * 0.0022
      g.strokeStyle = `rgba(255,255,255,${0.75 * clamp(1 - go * 0.9)})`
      if (s > 0) g.stroke(line)
      g.restore()
    }
  }
  /** Splinters that still hang in the dark long after the break, s seconds ago, near and far, slowly falling behind. */
  const drift = (g, s, k = 1, front = false) => {
    if (dry) return
    for (let i = 0; i < 16; i++) {
      const z = 0.25 + hash(i * 3.1) * 1.5
      if (z > 1.15 !== front) continue
      const x = W * (hash(i * 7.7) * 1.3 - 0.15) + Math.sin(s * 0.4 + i) * S * 0.02
      const high = H * 1.3
      const y = ((((hash(i * 1.9) * high - s * S * 0.075 * z) % high) + high) % high) - H * 0.15
      // the middle belongs to the words
      const side = clamp((Math.abs(x / W - 0.5) - 0.3) / 0.16)
      const r = S * 0.032 * z * (0.6 + hash(i * 4.3))
      const p = slip(`bit${i}`, r * 2, r * 2, (c) => {
        c.clearRect(-r, -r, r * 4, r * 4)
        c.beginPath()
        for (let j = 0; j < 3 + (i % 2); j++) {
          const a = ((j + 0.75 * hash(i * 5 + j)) / (3 + (i % 2))) * Math.PI * 2
          c.lineTo(r + Math.cos(a) * r * 0.95, r + Math.sin(a) * r * 0.95)
        }
        c.closePath()
        c.fillStyle = blend('#c9cdf4', C.deep, z < 0.7 ? 0.62 : 0.3)
        c.fill()
      }, { color: 'rgba(0,0,0,0)', dark: 0, soft: Math.abs(z - 0.8) * 0.006 })
      g.save()
      g.globalAlpha *= k * mix(0.12, 0.8, side)
      put(g, x, y, hash(i) * 360 + s * 26 * (hash(i * 2) - 0.5), 0.3 + 0.7 * Math.abs(Math.cos(s * 0.7 + i)), 1, () => p(g))
      g.restore()
    }
  }
  /** The deep ground: night with one light in it at x, y. open: how much light still falls through the hole above. */
  const deep = (g, u, part, x = W / 2, y = H * 0.4, open = 0) => {
    if (dry || u < part.from) return
    g.fillStyle = C.deep
    g.fillRect(-W, -H, W * 3, H * 3)
    const glow = (cx, cy, r, color, k) => {
      const soft = g.createRadialGradient(cx, cy, 0, cx, cy, r)
      for (const [at, a] of [[0, 1], [0.25, 0.72], [0.5, 0.36], [0.75, 0.1], [1, 0]]) soft.addColorStop(at, color.replace('A', a * k))
      g.fillStyle = soft
      g.fillRect(-W, -H, W * 3, H * 3)
    }
    const [r, v, b] = [1, 3, 5].map((i) => parseInt(part.color.slice(i, i + 2), 16))
    glow(x, y, S * 1.05, `rgba(${r},${v},${b},A)`, 0.62)
    if (open > 0) glow(W / 2, -H * 0.02, S * 1.25, 'rgba(150,164,255,A)', open * 0.75)
  }

  /** Numbers that turn on rollers: text is '25:00' at rest; value(place, u) gives each roller's own number, in full turns of ten. */
  const rollers = (g, u, part, places, color = part.color) => {
    const { size, letters } = lay(part)
    const wide = Math.max(...letters.filter((l) => /\d/.test(l.char)).map((l) => l.w))
    const row = size * 0.98
    const base = part.y + part.h * LOW
    let x = part.x
    let n = 0
    setFont(g, size)
    g.fillStyle = color
    for (const l of letters) {
      const digit = /\d/.test(l.char)
      const w = digit ? wide * 0.94 : l.w * 0.94
      if (!digit) dry || g.fillText(l.char, x, base - size * 0.05)
      else {
        const v = places[n++]
        if (dry) mark(g, x, base + v * row)
        else {
          g.save()
          g.beginPath()
          g.rect(x - size * 0.03, base - size * 0.8, w + size * 0.06, size * 0.9)
          g.clip()
          const low = Math.floor(v)
          for (const d of [low, low + 1]) {
            const c = String(((d % 10) + 10) % 10)
            g.fillText(c, x + (w - g.measureText(c).width) / 2, base + (v - d) * row)
          }
          g.restore()
        }
      }
      x += w
    }
    return x
  }

  // ---- the actor: a way of hops ----
  /**
   * stops: [{ at, x, y, air, up, spin, hard }]: it lands at `at` on x, y (y may be a function of the moment, for a thing that gives way),
   * after `air` s in the air, `up` px over the straight line, `spin` turns; hard: how much the landing squashes it. Gives its feet at u:
   * { x, y, r, sx, sy, air }. It crouches before each jump, stretches with its speed and lands two Frames before it is lowest.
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
  // ---- an actor of this film's own, in Wispy's place ----
  const mine = {}
  const coat = (name, n) => {
    const c = sheet(name, n, n)
    if (c.width !== n) c.width = c.height = n
    const p = c.getContext('2d')
    p.setTransform(1, 0, 0, 1, 0, 0)
    p.globalCompositeOperation = 'source-over'
    p.globalAlpha = 1
    p.clearRect(0, 0, n, n)
    return p
  }
  /** Wispy, or the actor given to motion.yours, in the same box, with the same hops, lean and squash and the same light on it. */
  const player = (g, u, part, act) => {
    if (!mine.actor) return wispy.draw(g, u, part, act)
    const at = wispy.where(u, part, act)
    const [o, x, y] = [[0, 0], [1, 0], [0, 1]].map(at.out)
    const [a, b, c, d] = [x[0] - o[0], x[1] - o[1], y[0] - o[0], y[1] - o[1]]
    const back = ([X, Y]) => ((X -= o[0]), (Y -= o[1]), [(d * X - c * Y) / (a * d - b * c), (a * Y - b * X) / (a * d - b * c)])
    const now = (list, value) => {
      const i = Math.max(0, list.findLastIndex((k) => u >= k[0]))
      return mix(value(list[Math.max(0, i - 1)]), value(list[i]), i ? smooth((u - list[i][0]) / 0.16) : 1)
    }
    const poses = Array.isArray(act.pose) ? act.pose : [[-9, act.pose ?? 'idle']]
    const [since, pose] = poses.findLast((k) => u >= k[0]) ?? poses[0]
    const looks = act.look ?? [[-9, 0, 0]]
    const m = g.getTransform()
    const n = 100 * Math.ceil(clamp(4.8 * Math.hypot(a, b) * Math.hypot(m.a, m.b), 2, 19))
    const p = coat('actor', n)
    p.scale(n / 480, n / 480)
    p.translate(140, 190)
    p.lineJoin = p.lineCap = 'round'
    const hands = { L: back(at.paws.L), R: back(at.paws.R) }
    p.save()
    for (const side of ['L', 'R']) if (act.hold?.[side]) p.save(), p.translate(...hands[side]), act.hold[side](p), p.restore()
    mine.actor(p, { pose, since: u - since, now: u, look: [now(looks, (k) => k[1]), now(looks, (k) => k[2])], blink: (act.blink ?? []).some((v) => u >= v && u < v + 0.12) || (u + (act.seed ?? 0) * 0.7) % 3.1 < 0.11, hands })
    p.restore()
    // the light of the place, and the shade on its other side
    const lay = (color, k, lx, ly) => {
      if (!(k > 0.01)) return
      const f = p.createRadialGradient(100 + lx * 75, 104 + ly * 85, 6, 100 + lx * 75, 104 + ly * 85, 170)
      f.addColorStop(0, color)
      f.addColorStop(1, color + '00')
      p.globalAlpha = clamp(k)
      p.fillStyle = f
      p.fillRect(-140, -190, 480, 480)
    }
    const { light, shade = 0 } = act
    p.globalCompositeOperation = 'source-atop'
    if (light) lay('#1c1630', shade * 0.75, -(light.x ?? 0), -(light.y ?? 1) * 0.6), lay(light.color, (light.k ?? 0.3) * 0.5, light.x ?? 0, light.y ?? 1)
    g.save()
    g.globalAlpha *= part.opacity ?? 1
    g.transform(a, b, c, d, ...o)
    g.drawImage(p.canvas, -140, -190, 480, 480)
    g.restore()
    return at
  }
  /**
   * What this film brings instead of Wispy. Call it once in every Scene, right after motion.page(), with the same things.
   * actor(g, { pose, since, now, look, blink, hands }): draws it in a box 200 wide and 186 high, its soles in the middle of the lower
   * edge (100, 186), its body from 38 to 162, its eyes at (70, 64) and (130, 64). pose: the name the Scene gives for this moment, look:
   * [x, y], where it looks, -1 to 1. hands: { L: [x, y], R: [x, y] }, where its hands are now: lead both arms there. The film moves,
   * leans, squashes and lights it.
   * arm: [line, skin], the colours of the one arm that comes up out of the heap.
   */
  const yours = (all) => Object.assign(mine, all)

  /** The actor from the feet that hops (or a Scene) gives, moved along when the user drags its Part (home: where the Scene has it). */
  const ghost = (g, u, part, feet, act = {}, home = part) => {
    if (u < part.from || u >= part.to) return null
    const [X, Y] = [part.x + part.w / 2, part.y + part.h]
    const [dx, dy] = [part.x - (home.homeX ?? part.x), part.y - (home.homeY ?? part.y)]
    const move = (v) => {
      const f = feet(v)
      const z = f.z ?? 1
      return { x: f.x + dx - X, y: f.y + dy - Y, r: f.r ?? 0, sx: (f.sx ?? 1) * z, sy: (f.sy ?? 1) * z }
    }
    const all = { float: 0, ...act, move }
    const at = wispy.where(u, part, all)
    if (dry) {
      mark(g, ...at.feet)
      mark(g, ...at.head)
      mark(g, ...at.paws.L)
      mark(g, ...at.paws.R)
      return at
    }
    return player(g, u, part, all)
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  return {
    ready: face.load(), page, film, C, RAD, clamp, mix, smooth, out, into, hash, spring, enter, ring, blend, shake, camera, put, paper, shadow, word, stamped, dropped, topOf, slip, note, shot, shatter, drift, deep, rollers, lay, setFont, hops, ghost, yours, still, mark, sheet,
    get dry() { return dry },
    get arm() { return mine.arm ?? [wispy.INK.line, wispy.INK.sheet] },
  }
})()
