// The motion helper of this Style: planes at different depths, one camera through all of them, the figure's pose, lamp light, paper grain, captions.
// Loaded after figure.js. Everything comes from t alone.
//
// The stage: 1600x900 for 16:9, x 0 to 1600, y 0 to 900. 9:16 sees x 350 to 1250 and y -350 to 1250 of the same place.
const night = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Night Shift', `url("${new URL('fonts/archivo.woff2', here).href}")`, { weight: '100 900' })
  document.fonts.add(face)
  const { sin, cos, hypot, abs, PI, max, min } = Math

  /**
   * A row of moments [[t, a, b, ...], ...]: the numbers at t, soft at every moment. flow: the first two numbers go through a moment without stopping there.
   */
  const read = (rows, t, flow = false) => {
    const end = rows.findIndex((r) => r[0] > t)
    if (end <= 0) return rows[end === 0 ? 0 : rows.length - 1].slice(1)
    const [a, b] = [rows[end - 1], rows[end]]
    const u = (t - a[0]) / (b[0] - a[0])
    const tangent = (k, i) => {
      if (k <= 0 || k === rows.length - 1) return 0
      const [p, q, r] = [rows[k - 1], rows[k], rows[k + 1]]
      const l = (q[i] - p[i]) / (q[0] - p[0])
      const h = (r[i] - q[i]) / (r[0] - q[0])
      return l * h > 0 ? (2 * l * h) / (l + h) : 0
    }
    return b.slice(1).map((v, i) => {
      const base = a[i + 1] + (v - a[i + 1]) * u * u * (3 - 2 * u)
      return !flow || i > 1 ? base : base + u * (1 - u) * (b[0] - a[0]) * ((1 - u) * tangent(end - 1, i + 1) - u * tangent(end, i + 1))
    })
  }

  // ---- the pictures ----
  /** art/: name, width and height on the stage, and how much sharper it is kept than the stage. */
  const ART = {
    city: [3200, 940, 0.8], tunnel: [6200, 900, 0.8], carriage: [1660, 980, 2.4], blind: [621, 541, 2.4], visitor: [400, 798, 1.6], eyes: [400, 798, 2],
    newvisitor: [400, 798, 1.6], seat0: [450, 462, 1.6], lantern: [100, 140, 3.4], switch: [51, 115, 2.4], shadow: [340, 49, 1],
  }
  const art = {}
  const load = (...names) =>
    Promise.all([
      face.load(),
      ...names.map(async (name) => {
        const [w, h, k] = ART[name]
        const img = new Image()
        img.src = new URL(`art/${name}.svg`, here).href
        await img.decode()
        // painted once, so that no Frame has to draw thousands of strokes again
        const c = Object.assign(document.createElement('canvas'), { width: Math.round(w * k), height: Math.round(h * k) })
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
        art[name] = c
      }),
    ])

  // ---- the page ----
  let g, W, H, S, tall, scale
  let grain, vignette
  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    S = min(W, H) / 1080
    tall = H > W
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    g = c.getContext('2d')
    g.imageSmoothingQuality = 'high'
    // the tooth of the paper: it stays where it is when the camera moves
    grain = Object.assign(document.createElement('canvas'), { width: tall ? 720 : 1280, height: tall ? 1280 : 720 })
    const q = grain.getContext('2d')
    const img = q.createImageData(grain.width, grain.height)
    let r = 1904
    for (let i = 0; i < img.data.length; i += 4) {
      r = (r * 16807) % 2147483647
      img.data[i] = img.data[i + 1] = img.data[i + 2] = r % 231
      img.data[i + 3] = 245
    }
    q.putImageData(img, 0, 0)
    vignette = g.createRadialGradient(W / 2, H / 2, 380 * S, W / 2, H / 2, 1150 * S * (tall ? 1.15 : 1))
    vignette.addColorStop(0, '#120d2400')
    vignette.addColorStop(1, '#0a0f2799')
    return { g, tall }
  }

  // ---- boxes: a Part's box is where it stands on the stage, camera left out ----
  const [X0, Y0, K] = [() => (tall ? 350 : 0), () => (tall ? -350 : 0), () => 1.2 * S]
  const box = (x, y, w, h) => ({ x: (x - w / 2 - X0()) * K(), y: (y - h - Y0()) * K(), w: w * K(), h: h * K() })
  /** The box of somebody with their feet at x, y. */
  const stand = (x, y = 824, size = 1) => box(x, y, 190 * size, 630 * size)
  const foot = (part) => [(part.x + part.w / 2) / K() + X0(), (part.y + part.h) / K() + Y0()]

  // ---- the camera ----
  /** The last camera Part that is on: from see and zoom to go.see and go.zoom, in a straight slow move. narrow: the same for 9:16. */
  const shot = (t, parts) => {
    const p = Object.values(parts).filter((q) => q.lane === 'camera' && q.on).at(-1)
    if (!p) return [800, 450, 1.08]
    const { see, zoom, go = {} } = { ...p, ...(tall ? p.narrow : null) }
    const [a, b] = [[...see, zoom], [...(go.see ?? see), go.zoom ?? zoom]]
    return read([[p.from, ...a], [Math.min(p.to, window.TOTAL), ...b]], t)
  }
  /** Draws on a plane: depth 0 stands still like the sky, 1 is where the people are, over 1 is in front of the lens. */
  const plane = ([X, Y, z], depth, draw) => {
    g.save()
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.translate(W / 2, H / 2)
    const k = 1.2 * S * (1 + depth * (z - 1))
    g.scale(k, k)
    g.translate(-800 - (X - 800) * depth, -450 - (Y - 450) * depth)
    draw(g)
    g.restore()
  }
  /** A picture on its plane. at: its top left; clip: [x, y, w, h] a window it is seen through; alpha. */
  const put = (name, x, y, { alpha = 1, clip, w = ART[name][0], h = ART[name][1] } = {}) => {
    if (alpha <= 0) return
    g.save()
    if (clip) {
      g.beginPath()
      g.rect(...clip)
      g.clip()
    }
    g.globalAlpha = alpha
    g.drawImage(art[name], x, y, w, h)
    g.restore()
  }

  // ---- somebody ----
  /**
   * Their pose at t. act: { move: [[t, x, y, lean, dip]] beside the Part's place, eyes: [[t, x, y, turn of the head]], near, far: [[t, x, y]] the wrists
   * from the feet, mood: [[t, name]], blink: [t], walk: [[t, 0 or 1]], air: [[t, light on the edge, wind]] }. hold: { near: [x, y] } a wrist that is on a thing.
   */
  const pose = (part, look, act, t, hold = {}) => {
    const a = figure.actor({ ...look, ...act, id: part.id })
    const at = (rows) => read(rows, t)
    const [px, py] = foot(part)
    const [mx, my, lean, dip] = at(a.move ?? [[0, 0, 0, 0, 0]])
    const [x, y, s, f] = [px + mx, py + my, part.h / K() / 630, a.face]
    let way = 0
    const moves = a.move ?? []
    for (let i = 1; i < moves.length && t >= moves[i - 1][0]; i++) way += abs((t < moves[i][0] ? mx : moves[i][1]) - moves[i - 1][1]) / s
    const phase = (way * PI) / 125
    const gait = at(a.walk)[0]
    const bob = dip - 12 * gait * sin(phase) ** 2
    const arms = ['far', 'near'].map((k) => (hold[k] ? { hand: [(hold[k][0] - x) / (s * f), (hold[k][1] - y) / s], target: true } : { hand: [0, 0], target: null }))
    const [gx, gy, angle] = at(a.eyes)
    const o = { a, x, y, s, f, gait, phase, bob, hip: [0, 0], chest: [lean, 0], head: [0, 0], arms, gx, gy, angle, mood: (a.mood.findLast((m) => m[0] <= t) ?? a.mood[0])[1], blink: (a.blink ?? []).some((b) => t >= b && t < b + 0.105) }
    a.mood = a.mood[0][0] <= t ? a.mood : [[t, a.mood[0][1]]]
    return figure.fit(o, t, at)
  }
  /** pass 'body', then what they hold, then 'front': the near arm. */
  const person = (o, t, pass) => figure.draw(g, o, t, pass)

  // ---- a lamp in a hand ----
  /** rows: [[t, x, y, turn, light]] beside the Part's place. Gives the place, for the hand and for the light. */
  const lamp = (part, rows, t) => {
    const [x, y, r, light] = read(rows, t, true)
    const [px, py] = [(part.x + part.w / 2) / K() + X0(), (part.y + part.h / 2) / K() + Y0()]
    const at = [px + x, py + y]
    return { at, r, light, grip: [at[0] + 59 * sin(r), at[1] - 59 * cos(r)] }
  }
  const lampArt = (l) => {
    g.save()
    g.translate(...l.at)
    g.rotate(l.r)
    g.drawImage(art.lantern, -50, -70, 100, 140)
    g.restore()
  }
  /** The only warm light there is. */
  const glow = ([x, y], size, light, color = '#ffb645') => {
    if (light <= 0) return
    g.save()
    g.globalCompositeOperation = 'screen'
    g.globalAlpha = min(1, light)
    const c = g.createRadialGradient(x, y, 0, x, y, size)
    for (const [at, a] of [[0, 'fe'], [0.055, 'de'], [0.18, '73'], [0.5, '26'], [1, '00']]) c.addColorStop(at, color + a)
    g.fillStyle = c
    g.fillRect(x - size, y - size, size * 2, size * 2)
    g.restore()
  }

  // ---- the end of every Frame ----
  const start = (sky) => {
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.globalAlpha = 1
    g.globalCompositeOperation = 'source-over'
    g.fillStyle = sky
    g.fillRect(0, 0, W, H)
  }
  const finish = (parts) => {
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.fillStyle = vignette
    g.fillRect(0, 0, W, H)
    g.save()
    g.globalAlpha = 0.146
    g.globalCompositeOperation = 'overlay'
    g.drawImage(grain, 0, 0, W, H)
    g.restore()
    for (const p of Object.values(parts)) if (p.lane === 'type' && p.on) caption(p)
  }

  /** Where a caption stands: one line in the middle, low; 9:16 has it higher, free of every app's buttons. */
  const told = () => (tall ? { x: 60 * S, y: 1560 * S, w: 960 * S, h: 90 * S, size: 60 * S } : { x: 240 * S, y: 944 * S, w: 1440 * S, h: 76 * S, size: 52 * S })
  const caption = (p) => {
    g.save()
    Object.assign(g, { textAlign: 'center', textBaseline: 'middle', lineJoin: 'round' })
    let size = p.size
    g.font = `640 ${size}px "Night Shift"`
    const lines = p.text.split('\n')
    const wide = max(...lines.map((l) => g.measureText(l).width))
    if (wide > p.w) g.font = `640 ${(size *= p.w / wide)}px "Night Shift"` // longer words: smaller, never cut off
    lines.forEach((l, i) => {
      const [x, y] = [p.x + p.w / 2, p.y + p.h / 2 + (i - (lines.length - 1) / 2) * size * 1.2]
      g.strokeStyle = '#0a0c18e0'
      g.lineWidth = size * 0.13
      g.strokeText(l, x, y)
      g.fillStyle = p.color
      g.fillText(l, x, y)
    })
    g.restore()
  }
  /** A small shake of the lens after a blow, `s` seconds ago. */
  const shake = (s, by = 5) => (s < 0 || s > 0.5 ? [0, 0] : [by * sin(s * 70) * (1 - s / 0.5) ** 2, by * cos(s * 57) * (1 - s / 0.5) ** 2])

  return { read, load, page, box, stand, foot, shot, plane, put, pose, person, lamp, lampArt, glow, start, finish, told, shake, art, ART, hypot }
})()
