// The motion helper of this Style. A Scene loads it after kc-parts.js and kape.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. Fonts and pictures are found beside this file.
//
//   motion.speaker(null)                        KAPE speaks, or: motion.speaker(kcVideo('../speaker.mp4')) for a Video file
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 14 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  const FACE = 'Closer'
  const font = new FontFace(FACE, `url("${new URL('fonts/bricolage.woff2', here).href}")`, { weight: '200 800', stretch: '75% 100%' })
  document.fonts.add(font)
  const fonts = font.load()
  const C = { cream: '#fff1d6' }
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
    const n = far < 3 * scale ? 1 : Math.round(clamp(far / (5 * scale), 4, 14))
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

  // ---- the places, each inside the one before ----
  // hole: where the next place is seen: its middle (of W and H), how wide it is (of W; it is as high as the picture is to its width) and how it leans, in degrees.
  // top: how round its upper end is. The last one looks into the first again.
  const v3 = (...v) => v
  const PLACES = [
    {
      name: 'train', hole: { x: 0.72, y: 0.665, w: 0.2, r: -5 }, gloss: 0.1, tint: '#ffe0c8',
      light: { fill: v3(0.62, 0.54, 0.6), lift: v3(0.02, 0.01, 0.02), lamps: [{ x: -1.2, y: -1.3, z: 0.6, soft: 0.2, color: v3(1.5, 0.95, 0.52) }, { x: 1.5, y: -0.6, z: 0.4, soft: 0.2, color: v3(0.75, 0.5, 0.75) }] },
    },
    {
      name: 'harbour', hole: { x: 0.84, y: 0.27, w: 0.17, r: 0 }, gloss: 0.16, tint: '#ffe6cc',
      light: { fill: v3(0.76, 0.68, 0.66), lift: v3(0.02, 0.012, 0.01), lamps: [{ x: -1.6, y: -0.8, z: 0.7, soft: 0.2, color: v3(1.7, 1.2, 0.72) }, { x: 1.5, y: -0.3, z: 0.4, soft: 0.2, color: v3(0.45, 0.6, 0.75) }] },
    },
    {
      name: 'lantern', hole: { x: 0.73, y: 0.672, w: 0.265, r: 0 }, bell: true, gloss: 0.12, tint: '#c4cdf2',
      light: { fill: v3(0.46, 0.5, 0.72), lift: v3(0.01, 0.014, 0.035), lamps: [{ x: 0.9, y: -1.6, z: -0.1, soft: 0.1, color: v3(2.1, 1.3, 0.55) }, { x: 1.4, y: 0.6, z: 0.8, soft: 0.2, color: v3(1.05, 0.66, 0.32) }, { x: -1.6, y: 0, z: 0.3, soft: 0.1, color: v3(0.35, 0.5, 0.95) }] },
    },
    {
      name: 'village', hole: { x: 0.66, y: 0.74, w: 0.13, r: 0 }, gloss: 0.08, tint: '#dde4ff',
      light: { fill: v3(0.66, 0.7, 0.9), lift: v3(0.02, 0.024, 0.05), lamps: [{ x: -1.5, y: -1.2, z: 0.6, soft: 0.2, color: v3(0.95, 1.1, 1.45) }, { x: 1.3, y: 1, z: 0.6, soft: 0.2, color: v3(0.55, 0.34, 0.2) }] },
    },
  ]
  const BLEED = 1.25 // the pictures are wider and higher than the Frame by this
  /**
   * The way into the next place: k 0 is this place, 1 the next one, filling the Frame. Each step of k comes nearer by the same factor, so
   * it looks like one steady move, and the picture turns with the hole. Gives a function that sets the canvas; strong above 1 is for what stands nearer to the camera.
   */
  const way = (n, k) => {
    const { x, y, w, r } = PLACES[n].hole
    const [s, turn] = [1 / w, -r * RAD]
    // the one point that stays where it is: F = T(F), where T takes the hole to the Frame
    const [ar, ai] = [s * Math.cos(turn), s * Math.sin(turn)]
    const [hx, hy] = [x * W, y * H]
    const [bx, by] = [W / 2 - (ar * hx - ai * hy), H / 2 - (ai * hx + ar * hy)]
    const [cr, ci] = [1 - ar, -ai]
    const d = cr * cr + ci * ci
    const F = [(bx * cr + by * ci) / d, (by * cr - bx * ci) / d]
    return (g, strong = 1) => {
      const q = s ** (k * strong)
      g.translate(F[0], F[1])
      g.rotate(turn * k)
      g.scale(q, q)
      g.translate(-F[0], -F[1])
    }
  }
  const hole = (g, p) => {
    const { x, y, w, r } = p.hole
    g.translate(x * W, y * H)
    g.rotate(r * RAD)
    g.scale(w, w)
    g.translate(-W / 2, -H / 2)
  }
  const mouthOf = (p) => {
    // the edge of the hole, in the coordinates of what is seen in it
    const path = new Path2D()
    if (p.bell) {
      const [a, b] = [-W * 0.13, W * 1.13]
      path.moveTo(a, H * 1.0)
      path.lineTo(a, H * 0.16)
      path.bezierCurveTo(a, -H * 0.17, b, -H * 0.17, b, H * 0.16)
      path.lineTo(b, H * 1.0)
      path.closePath()
    } else path.rect(-1, -1, W + 2, H + 2)
    return path
  }
  const pics = {}
  const picture = (name) => {
    const i = (pics[name] = new Image())
    i.src = new URL(`room/${name}.webp`, here).href
    return i.decode()
  }
  let cut = false
  /** cut: true for a video with a clear ground (a .webm with alpha): then the person is in every place. A plain one keeps its own room, and the places' front stands before it. */
  const speaker = (video, asked = {}) => {
    live = video
    cut = Boolean(asked.cut)
    return (motion.ready = Promise.all([fonts, video ? video.ready : kape.ready, ...PLACES.flatMap(({ name }) => [picture(name), picture(`${name}-front`)])]))
  }
  /**
   * One place and all that is inside it. part: the speaker's box in the first of them (head and chest with 4 screen pixels to one of the art).
   * acts[n]: what the speaker does in place n, as kape.draw takes it, and extra(g): what else is there. big: how large it is on the screen now.
   */
  const place = (g, u, n, part, acts, big = 1, deep = 0) => {
    const p = PLACES[n % 4]
    const act = acts[n % 4] ?? {}
    const pix = 4 * (S / 1080)
    const all = (name) => g.drawImage(pics[name], (W * (1 - BLEED)) / 2, (H * (1 - BLEED)) / 2, W * BLEED, H * BLEED)
    g.imageSmoothingEnabled = true
    g.imageSmoothingQuality = big < 0.5 ? 'medium' : 'high'
    const film = () => {
      const f = live.frame
      const [w, h] = [f.videoWidth || f.width, f.videoHeight || f.height]
      const q = Math.max(W / w, H / h) * (part.zoom ?? 1)
      const [x, y] = [W / 2 + (part.shiftX ?? 0) - (cut ? W * 0.1 : 0), H * 0.4 + (part.shiftY ?? 0)]
      g.drawImage(f, x - (w * q) / 2, y - h * q * 0.4, w * q, h * q)
    }
    if (live && !cut) {
      film()
      g.save()
      g.globalCompositeOperation = 'multiply'
      g.fillStyle = p.tint
      g.fillRect(0, 0, W, H)
      g.restore()
    } else {
      all(p.name)
      act.behind?.(g)
      const eye = [Math.round(part.x + part.w / 2), Math.round(part.y + 112 * pix)]
      shadow(g, eye[0] + S * 0.04, eye[1] + S * 0.2, S * 1.1, S * 1.4, 0.36, '8,6,20')
      if (live) film()
      else kape.draw(g, now, { pose: [[0, 'hips']], ...act, pix, x: eye[0], y: eye[1], light: p.light })
    }
    all(`${p.name}-front`)
    act.front?.(g, big)
    // what is seen in the hole
    g.save()
    hole(g, p)
    const edge = mouthOf(p)
    const size = big * p.hole.w
    g.save()
    g.clip(edge)
    if (size * W * scale > 5 && deep < 3) place(g, u, n + 1, part, acts, size, deep + 1)
    else (g.fillStyle = '#8a6a6a'), g.fillRect(-W, -H, W * 3, H * 3)
    // its edge throws a shadow into it, which is gone when one is inside; and there is glass before it
    const near = clamp((0.92 - size) / 0.5)
    if (near > 0) {
      g.globalAlpha *= near
      const dark = g.createLinearGradient(0, 0, W * 0.16, W * 0.12)
      dark.addColorStop(0, 'rgba(10,6,14,0.5)')
      dark.addColorStop(1, 'rgba(10,6,14,0)')
      g.fillStyle = dark
      g.fillRect(-W, -H, W * 3, H * 3)
      g.fillStyle = `rgba(255,255,255,${p.gloss})`
      g.beginPath()
      g.moveTo(W * 0.62, -H * 0.2)
      g.lineTo(W * 0.9, -H * 0.2)
      g.lineTo(W * 0.3, H * 1.1)
      g.lineTo(-W * 0.02, H * 1.1)
      g.fill()
    }
    g.restore()
    if (p.bell && near > 0) {
      g.globalAlpha *= near
      g.lineWidth = W * 0.035
      g.strokeStyle = 'rgba(214,230,255,0.42)'
      g.stroke(edge)
      g.lineWidth = W * 0.012
      g.strokeStyle = 'rgba(255,255,255,0.75)'
      g.beginPath()
      g.moveTo(-W * 0.04, H * 0.72)
      g.lineTo(-W * 0.04, H * 0.2)
      g.quadraticCurveTo(-W * 0.03, H * 0.02, W * 0.16, -H * 0.03)
      g.stroke()
      g.fillStyle = 'rgba(224,236,255,0.8)'
      g.beginPath()
      g.arc(W * 0.5, -H * 0.115, W * 0.07, 0, 7)
      g.fill()
    }
    g.restore()
  }
  /** Everything: from place n, k of the way into the next. pushes: [[when, how much], ...] small steps nearer on a stressed word. words(g): what is written here; dive: k without the small steps, which leave the words where they are. */
  const scene = (g, u, n, k, part, { acts = [], hits = [], words, dive = k } = {}) => {
    const cam = shake(u, hits)
    const breath = [Math.sin(u * 0.8) * S * 0.0025, Math.sin(u * 1.1 + 1) * S * 0.0025]
    camera(g, { x: cam.x + breath[0] * (1 - k), y: cam.y + breath[1] * (1 - k), r: cam.r * 0.4, zoom: cam.zoom * 1.008 }, () => {
      const go = way(n % 4, k)
      g.save()
      go(g)
      if (dry) {
        // how fast it comes: the corners of this place, and of the next
        mark(g, W * 0.2, H * 0.3)
        g.save()
        hole(g, PLACES[n % 4])
        for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) mark(g, x, y)
        g.restore()
      } else place(g, u, n, part, acts, (1 / PLACES[n % 4].hole.w) ** k)
      g.restore()
      if (words) {
        // the words stand nearer to the camera: they fly by first
        g.save()
        way(n % 4, dive)(g, 1.5)
        words(g)
        g.restore()
      }
    })
    if (dry) return
    const v = g.createRadialGradient(W / 2, H * 0.45, S * 0.55, W / 2, H * 0.47, H * 0.66)
    v.addColorStop(0, 'rgba(10,6,18,0)')
    v.addColorStop(1, 'rgba(10,6,18,0.5)')
    g.fillStyle = v
    g.fillRect(-W, -H, W * 3, H * 3)
  }
  /** How far the way is, from small steps on stressed words ([[when, how much], ...]) and one dive. The dive starts slowly, rushes, and comes to rest in the next place. */
  const steps = (u, pushes, from = Infinity, to = Infinity) => {
    const small = pushes.reduce((sum, [at, much]) => sum + much * clamp(spring(u - at, 300, 24), 0, 1.1), 0)
    if (u <= from) return small
    const q = clamp((u - from) / (to - from))
    const e = q < 0.62 ? 0.5 * (q / 0.62) ** 2.6 : 1 - 0.5 * ((1 - q) / 0.38) ** 2.6 * 1
    return mix(small, 1, e)
  }

  // ---- words ----
  const wide = (text, px) => {
    main.save()
    main.font = `800 100px '${FACE}'`
    main.letterSpacing = '-3px'
    const w = main.measureText(text).width / 100
    main.restore()
    return w * px
  }
  /** Words as they are said, each a step nearer when it comes. times: when each comes, in Scene time; none: 0.2 apart. */
  const say = (g, u, part, { times } = {}) => {
    if (u < part.from || part.on === false || (part.to !== undefined && u >= part.to)) return
    const px = Math.min(part.size, part.w / wide(part.text, 1))
    let x = part.x
    part.text.split(' ').forEach((word, i) => {
      const s = u - (times?.[i] !== undefined ? times[i] + part.from - times[0] : part.from + i * 0.2)
      const w = wide(word, px)
      if (s > 0) {
        const e = part.ease === undefined || part.ease === 'pop' ? spring(s, 420, 25) : enter({ ...part, from: 0 }, s)
        const y = part.y + part.h * 0.8
        if (dry) mark(g, x, y)
        else
          put(g, x + w / 2, y - px * 0.3, 0, mix(0.72, 1, e), mix(0.72, 1, e), () => {
            g.globalAlpha *= clamp(s / 0.07)
            g.font = `800 ${px}px '${FACE}'`
            g.letterSpacing = `${-px * 0.03}px`
            g.textAlign = 'center'
            g.shadowColor = 'rgba(16,6,20,0.6)'
            g.shadowBlur = S * 0.03 * scale
            g.shadowOffsetY = S * 0.006 * scale
            g.fillStyle = part.color
            g.fillText(word, 0, px * 0.3)
          })
      }
      x += w + px * 0.24
    })
  }
  /** Snow, or lights that go by outside: small round spots. big: how large the place is on the screen, so that a flake that comes near stays a flake. */
  const snow = (g, u, big = 1, n = 46) => {
    if (dry) return
    for (let i = 0; i < n; i++) {
      const [a, b, c] = [hash(i * 3.1), hash(i * 4.7), hash(i * 8.9)]
      const y = ((b + u * (0.03 + 0.05 * c)) % 1.1) * H - H * 0.05
      const x = (((a + 0.03 * Math.sin(u * (0.6 + b) + i)) % 1) + 1) % 1
      g.fillStyle = `rgba(255,255,255,${0.35 + 0.55 * c})`
      g.beginPath()
      g.arc(x * W, y, (S * (0.003 + 0.006 * c * c)) / Math.max(1, big) ** 0.7, 0, 7)
      g.fill()
    }
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    ready: fonts, page, film, C, RAD, PLACES, clamp, mix, smooth, out, into, hash, spring, knock: ring, during, shake, camera, put, shadow, wide, way, hole, place, scene, steps, say, snow, speaker, still, mark, sheet,
    get dry() { return dry }, get now() { return now },
  }
  return motion
})()
