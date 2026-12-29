// The build on the laptop: KapeCut's editor with nothing in it, then its Crew of arrows, more and more of them, builds the very film that
// plays next. Clips, small pictures, names, code and log all come from that film (see editor.boot), so there is nothing here to fill in.
//
// Frame 1 is the first, `end` the one the film takes over at. How long it is: any number of Frames from about 200; the Crew then does
// more or less of the same, always at the same speed.
const editor = (() => {
  const { clamp, mix, ss, out3, keys, neon, rings, glow, dust, sheet, wipe } = worlds
  const { hash, canvas } = shapes
  const [W, H] = [1920, 1080]
  const TEAM = ['scenes', 'layout', 'type', 'camera', 'light', 'sound', 'code', 'review']
  const COLOR = ['#958cf0', '#cdbb94', '#ecc94b', '#efe9dc', '#e88a4c', '#7ccf9b', '#a9b6ee', '#6cc0c4']
  const INK = '#12100e'
  const PANEL = '#1b1815'
  const VIEWER = [416, 100.5, 899, 505.5]
  const [X0, X1] = [128, 1455] // the Timeline
  const ROWS = [[816, 37.5], [858, 24], [888, 24], [918, 24], [948, 24]] // scenes, layout, type, camera, light: top and height
  const back = (k) => { k = clamp(k); const c = 1.4; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2 }
  const jerk = (k) => { k = clamp(k); return k * k * k * (k * (k * 6 - 15) + 10) }
  // the beats of the work: arrows arrive and cuts fall on them
  const BEATS = [92, 98, 104, 116, 126, 144, 156, 178, 186, 198, 212, 228, 248, 260, 276, 298, 322, 342, 358, 382, 394, 404, 414, 430, 448, 464, 482, 498, 516, 530, 550, 564, 586, 598, 616, 630, 648, 668, 684, 704, 720, 742, 756, 774, 792]
  // what the viewer shows: from which Frame on, how far into the film (0 to 1), in how many pieces it comes, and from where
  const VIEWS = [[92, 0.025, 3, 0], [122, 0.12, 2, 1], [140, 0.18, 3, 0], [157, 0.29, 2, 2], [178, 0.36, 3, 1], [198, 0.47, 4, 0], [212, 0.555, 3, 2], [232, 0.63, 4, 0], [249, 0.95, 4, 1], [262, 0.365, 2, 0], [277, 0.56, 3, 2], [297, 0.12, 2, 0], [342, 0.025, 3, 1], [357, 0.06, 4, 0], [382, 0.37, 2, 2], [393, 0.055, 3, 0], [405, 0.63, 2, 0], [429, 0.62, 4, 1], [446, 0.47, 3, 0], [481, 0.88, 2, 2], [507, 0.5, 4, 0], [529, 0.68, 2, 1], [549, 0.74, 3, 2], [564, 0.77, 2, 0], [585, 0.78, 4, 1], [612, 0.2, 3, 0], [634, 0.45, 2, 2], [655, 0.66, 4, 0], [678, 0.05, 3, 1], [702, 0.38, 2, 0], [726, 0.56, 3, 2], [748, 0.9, 4, 1], [772, 0.72, 2, 0]]
  const PIECES = { 2: [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]], 3: [[0, 0, 0.36, 1], [0.36, 0, 0.36, 1], [0.72, 0, 0.28, 1]], 4: [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]] }
  const FROM = [[150, 420], [900, 850], [1560, 420]] // the library, the Timeline, the panels on the right

  let film // { name, seconds, pieces: [{ a, b, file, still }], clips: [[lane, text, from, to]], code: [], doors, at: (0 to 1) => what `picture` wants }
  let base
  let END // the Frame the film takes over at
  let LAST // the last Frame of work: then all arrows meet
  let views = []
  let clips = []
  let hands = []
  let log = []
  const x = (s) => X0 + (s / film.seconds) * (X1 - X0)

  /** given: the film as above; picture: the empty editor; end: how many Frames the build has. */
  const boot = (given, picture, end) => {
    film = given
    base = picture
    END = end
    LAST = end - 33
    views = VIEWS.filter(([a]) => a < LAST - 11).map(([a, at, n, from]) => ({ a, at, n, from }))
    const fast = clamp((LAST - 92) / 505, 0.1, 1) // a short build lays its clips sooner
    const big = film.pieces.map((p, i) => ({ lane: 0, text: p.file, a: p.a, b: p.b, still: p.still, land: Math.round(97 + (i / film.pieces.length) * 170 * Math.min(1, fast * 1.4)) }))
    const small = film.clips.map(([lane, text, a, b], i) => ({ lane, text, a, b, land: Math.round(112 + ((a / film.seconds) * 170 + (lane - 1) * 62 + hash((i + 10) * 3.7) * 34) * fast) }))
    clips = [...big, ...small].map((c, i) => ({ ...c, id: i, x: x(c.a) + 2, y: ROWS[c.lane][0], w: Math.max(16, x(c.b) - x(c.a) - 5), h: ROWS[c.lane][1], work: [] }))
    // once it lies there a clip is worked on again and again: slid along and back, trimmed, lifted. Each time starts on a beat.
    clips.forEach((c, i) => {
      let t = c.land + 22 + hash(i) * 30
      while (t < LAST - 11) {
        const beat = BEATS.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a))
        const s = beat + Math.round((hash(i * 5 + t) - 0.5) * 8)
        const d = 14 + Math.round(hash(i + t) * 12)
        if (s > (c.work.at(-1)?.b ?? c.land + 8) + 3 && s + d < LAST + 3) {
          c.work.push({ a: s, b: s + d, how: ['slide', 'trim', 'lift'][Math.floor(hash(i * 7 + s) * 3)], v: (hash(i * 11 + s) - 0.5) * 2 })
          t = s + d + (c.lane ? 26 : 40) * (0.6 + hash(i + s)) * (s < 300 ? 2.2 : s < 430 ? 1.4 : 0.8)
        } else t += 9
      }
    })
    log = clips.map((c) => ({ at: c.land + 3, who: c.lane, text: c.lane ? `${c.text} placed` : `cut ${c.text} at ${c.a.toFixed(2)}s` }))
    film.pieces.forEach((p, i) => log.push({ at: big[i].land + 30, who: 6, text: `${p.file} written` }, { at: big[i].land + 55, who: 7, text: `${p.file} in place` }))
    log.sort((a, b) => a.at - b.at)
    crew()
  }

  // ---- where things are ----
  /** A clip at f: how far from its place, turn, scale, how much of its length shows, how high it is held, how white it is. */
  const clipAt = (c, f) => {
    const from = c.land - 17
    if (f < from) return null
    const o = { x: 0, y: 0, r: 0, s: 1, part: 1, up: 0, white: Math.exp(-Math.max(0, f - c.land) / 6) * (f >= c.land - 1 ? 1 : 0) }
    if (f < c.land + 9) {
      const e = back(jerk((f - from) / 17))
      const [sx, sy] = c.lane ? [c.x + (hash(c.id) - 0.4) * 520, 470 + hash(c.id + 0.2) * 150] : [mix(90, 400, hash(c.id + 0.4)), 620 + hash(c.id) * 60]
      o.x = (sx - c.x) * (1 - e)
      o.y = (sy - c.y) * (1 - e) - Math.sin(clamp((f - from) / 17) * 3.14) * 46
      o.r = (hash(c.id + 0.8) - 0.5) * 0.9 * (1 - e)
      o.s = mix(c.lane ? 0.8 : 1.5, 1, e) * (1 + 0.1 * Math.sin(clamp((f - c.land) / 8) * 3.14))
      o.up = clamp(1 - e)
      o.moves = true
    }
    for (const w of c.work)
      if (f >= w.a && f <= w.b + 6) {
        const k = (f - w.a) / (w.b - w.a)
        const a = jerk(k * 2.6) * (1 - back(jerk((k - 0.55) / 0.45)))
        if (w.how === 'slide') (o.x += w.v * 74 * a), (o.y -= 9 * a), (o.r += w.v * 0.03 * a)
        if (w.how === 'trim') o.part = 1 - (0.25 + 0.4 * Math.abs(w.v)) * a
        if (w.how === 'lift') (o.y -= (22 + 34 * Math.abs(w.v)) * a), (o.x += w.v * 24 * a), (o.r += w.v * 0.16 * a), (o.s *= 1 + 0.12 * a)
        o.up = Math.max(o.up, a)
        o.white = Math.max(o.white, f > w.b ? 0.55 * Math.exp(-(f - w.b) / 5) : 0)
        o.moves = true
      }
    return o
  }
  const cardAt = (v, i, f) => {
    const k = (f - (v.a - 5 + i * 3)) / 15
    if (k <= 0) return null
    const [px, py, w, h] = PIECES[v.n][i]
    const [sx, sy] = FROM[v.from]
    const e = back(jerk(k))
    const seed = v.a * 1.3 + i
    return {
      x: mix(sx + hash(seed) * 260, VIEWER[0] + (px + w / 2) * VIEWER[2], e),
      y: mix(sy + (hash(seed + 1) - 0.5) * 380, VIEWER[1] + (py + h / 2) * VIEWER[3], e) - Math.sin(clamp(k) * 3.14) * 50,
      r: (hash(seed + 2) - 0.5) * 0.8 * (1 - e), s: mix(0.62, 1, e), k, w: w * VIEWER[2], h: h * VIEWER[3], of: [px, py, w, h],
    }
  }
  /** What of the film the viewer has at f, 0 to 1, one after the other: the last one is the newest. Every picture stays for 2 Frames. */
  const shown = (f) => {
    if (f < 87) return []
    if (f >= LAST) return [keys(Math.floor(f), [LAST, 0.9], [LAST + 7, 0.885], [LAST + 11, 0.57], [LAST + 15, 0.39], [LAST + 19, 0.135], [LAST + 25, 0.07], [END, 0.022])]
    let i = 0
    while (views[i + 1] && f >= views[i + 1].a - 5) i++
    const at = (v, g) => Math.min(0.99, v.at + (Math.floor((g - v.a) / 2) * 2 * 0.8) / 978)
    const [v, before] = [views[i], views[i - 1]]
    return f > v.a + 24 || !before ? [at(v, f)] : [at(before, v.a - 5), at(v, f)]
  }
  const needs = (f) => shown(f).map((at) => film.at(at))

  // ---- the Crew ----
  const COUNT = (f) => { const k = Math.min(f, LAST) / LAST; return f < 88 ? 9 : keys(k * 597, [88, 9], [109, 11], [150, 17], [199, 25], [271, 35], [397, 40], [451, 57], [559, 74], [600, 72]) }
  const HOME = [[330, 470], [96, 300], [130, 180], [1400, 210], [150, 560], [1290, 700], [1560, 250], [1590, 640], [245, 262], [1745, 480]]
  const crew = () => {
    const jobs = []
    for (const c of clips) {
      jobs.push({ a: c.land - 17, b: c.land + 3, who: c.lane, at: (t) => { const o = clipAt(c, Math.max(t, c.land - 16.9)); return [c.x + o.x + Math.min(c.w * 0.6, 90), c.y + o.y + c.h * 0.6] } })
      for (const w of c.work) jobs.push({ a: w.a, b: w.b, who: c.lane, at: (t) => { const o = clipAt(c, t); return [c.x + o.x + (w.how === 'trim' ? c.w * o.part : c.w * 0.45), c.y + o.y + c.h * 0.6] } })
    }
    for (const v of views) PIECES[v.n].forEach((_, i) => jobs.push({ a: v.a - 4 + i * 3, b: v.a + 12 + i * 3, who: [0, 3, 1, 7][i], at: (t) => { const c = cardAt(v, i, Math.max(t, v.a - 4.9 + i * 3)); return [c.x + c.w * 0.22 * c.s, c.y + c.h * 0.3 * c.s] } }))
    jobs.sort((a, b) => a.a - b.a)
    hands = Array.from({ length: 76 }, (_, k) => {
      let from = 0
      while (from < END - 10 && COUNT(from) <= k + 0.5) from++
      return { k, who: k % 8, from, home: k < 9 ? HOME[k] : [1250 + (k % 8) * 26, 30], jobs: [], end: from + (k < 9 ? 84 + k * 1.3 : 0), big: k < 8 }
    })
    // a job goes to a free arrow of the same name first, then to any free one
    for (const j of jobs) {
      const free = (h) => h.end + 6 <= j.a && h.from <= j.a - 7
      const h = hands.find((v) => free(v) && v.who === j.who) || hands.find(free)
      if (h) h.jobs.push(j), (h.end = j.b)
    }
    for (const h of hands) {
      const way = []
      let t = Math.max(h.from, h.k < 9 ? 84 + h.k * 1.3 : 0)
      let p = h.home
      let n = 0
      const roam = (until) => {
        while (until - t > 26) {
          const s = h.k * 17.3 + n++ * 5.1
          const where = hash(s)
          const to = where < 0.6 ? [130 + hash(s + 1) * 1290, 800 + hash(s + 2) * 220] : where < 0.76 ? [440 + hash(s + 1) * 850, 130 + hash(s + 2) * 440] : where < 0.9 ? [1510 + hash(s + 1) * 340, 110 + hash(s + 2) * 900] : [40 + hash(s + 1) * 180, 280 + hash(s + 2) * 260]
          const beat = BEATS.find((b) => b > t + 9) ?? t + 14
          const there = Math.min(hash(s + 3) < 0.62 ? beat + (hash(s + 4) - 0.5) * 5 : t + 11 + hash(s + 4) * 9, until - 13)
          const go = Math.max(t, there - (8 + hash(s + 5) * 7))
          if (there - go < 5) break
          way.push({ a: t, b: go, rest: p }, { a: go, b: there, from: p, to, bow: (hash(s + 6) - 0.5) * 0.5 })
          p = to
          t = there + 3 + hash(s + 7) * 6
          way.push({ a: there, b: t, rest: p, tap: there })
        }
      }
      for (const j of h.jobs) {
        if (j.a > LAST + 3) break
        roam(j.a - 9)
        const go = Math.max(t, j.a - 11)
        way.push({ a: t, b: go, rest: p }, { a: go, b: j.a, from: p, to: j.at(j.a), bow: (hash(h.k + j.a) - 0.5) * 0.4 }, { a: j.a, b: j.b, at: j.at })
        t = j.b
        p = j.at(j.b)
      }
      roam(LAST + 7)
      // all of them come together, and are gone in the light
      const meet = [955 + (hash(h.k + 0.3) - 0.5) * 240, 690 + (hash(h.k + 0.6) - 0.5) * 330]
      const a = Math.max(t, LAST + 1 + hash(h.k) * 10)
      way.push({ a: t, b: a, rest: p }, { a, b: a + 13, from: p, to: meet, bow: (hash(h.k + 2) - 0.5) * 0.9 }, { a: a + 13, b: END - 5, rest: meet }, { a: END - 9 + hash(h.k + 1) * 3, b: END, from: meet, to: [950 + (hash(h.k) - 0.5) * 60, 650 + (hash(h.k + 5) - 0.5) * 40], bow: 0 })
      h.way = way
    }
  }
  const handAt = (h, t) => {
    let s = h.way[0]
    for (const q of h.way) if (t >= q.a) s = q; else break
    if (t < s.a) return [h.home[0] + 5 * Math.sin(t * 0.05 + h.k), h.home[1] + 4 * Math.cos(t * 0.043 + h.k * 2)]
    if (s.at) return s.at(Math.min(t, s.b))
    if (s.rest) return [s.rest[0] + 3.5 * Math.sin(t * 0.09 + h.k), s.rest[1] + 3 * Math.cos(t * 0.08 + h.k * 2)]
    const k = clamp((t - s.a) / (s.b - s.a))
    const e = mix(jerk(k), back(jerk(k)), 0.7)
    const [dx, dy, bow] = [s.to[0] - s.from[0], s.to[1] - s.from[1], Math.sin(k * 3.14) * s.bow]
    return [s.from[0] + dx * e - dy * bow, s.from[1] + dy * e + dx * bow]
  }
  const there = (f) => {
    const n = COUNT(f)
    return hands.filter((h) => h.k < n && f >= h.from).map((h) => {
      const [q, r] = [handAt(h, f - 0.6), handAt(h, f + 0.6)]
      const v = [(r[0] - q[0]) / 1.2, (r[1] - q[1]) / 1.2]
      return { h, p: handAt(h, f), v, fast: Math.hypot(...v) }
    })
  }
  const names = new Map()
  const nameTag = (i, k) => {
    const key = `${i} ${k} ${worlds.q}`
    if (!names.has(key)) {
      const c = canvas(110 * k * worlds.q * 1.2, 24 * k * worlds.q * 1.2)
      const g = c.getContext('2d')
      g.scale(k * worlds.q * 1.2, k * worlds.q * 1.2)
      g.font = "600 12.5px 'Reel Mono'"
      const w = g.measureText(TEAM[i]).width + 13
      g.globalAlpha = 0.35
      g.fillStyle = INK
      g.beginPath()
      g.roundRect(0, 1.4, w, 18.5, 5)
      g.fill()
      g.globalAlpha = 1
      g.fillStyle = COLOR[i]
      g.beginPath()
      g.roundRect(0, 0, w, 18, 5)
      g.fill()
      g.fillStyle = INK
      g.textBaseline = 'middle'
      g.fillText(TEAM[i], 6.5, 9.6)
      names.set(key, c)
    }
    return names.get(key)
  }
  const tails = (g, f, list) => {
    for (const { h, p, fast } of list) {
      if (fast < 7) continue
      const line = Array.from({ length: 15 }, (_, i) => handAt(h, f - i * 0.55))
      const e = line[14]
      const w = h.big ? 9 : 6.5
      const c = g.createLinearGradient(...p, ...e)
      c.addColorStop(0, COLOR[h.who])
      c.addColorStop(1, `${COLOR[h.who]}00`)
      const side = (d) => line.map(([px, py], i) => { const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(14, i + 1)]]; const [dx, dy] = [b[0] - a[0], b[1] - a[1]]; const r = (d * w * (1 - i / 14) ** 1.35) / (Math.hypot(dx, dy) || 1); return [px - dy * r, py + dx * r] })
      g.fillStyle = c
      g.beginPath()
      for (const q of [...side(1), ...side(-1).reverse()]) g.lineTo(...q)
      g.globalAlpha = 0.8 * ss(7, 30, fast)
      g.fill()
      g.globalCompositeOperation = 'lighter'
      g.globalAlpha *= 0.5
      g.fill()
      g.globalCompositeOperation = 'source-over'
    }
    g.globalAlpha = 1
  }
  const arrows = (g, f, list) => {
    for (const { h, p, v, fast } of list) {
      const k = h.big ? 1.62 : 1.18
      const color = COLOR[h.who]
      const lag = handAt(h, f - 2.4)
      const size = f - h.from < 8 && h.from > 0 ? ss(0, 8, f - h.from) : 1
      const tap = h.way.find((s) => s.tap && f >= s.tap && f < s.tap + 14)
      if (tap) {
        const e = (f - tap.tap) / 14
        g.globalAlpha = (1 - e) * 0.8
        g.strokeStyle = color
        g.lineWidth = 3 * (1 - e) + 0.6
        g.beginPath()
        g.arc(...p, 4 + 34 * out3(e) * k, 0, 7)
        g.stroke()
        g.globalAlpha = 1
      }
      g.save()
      g.translate(p[0] + (lag[0] - p[0]) * 0.35, p[1] + (lag[1] - p[1]) * 0.35)
      g.scale(size, size)
      g.translate(13 * k, 15 * k)
      g.rotate(clamp(v[0] * 0.011, -0.5, 0.5) + clamp(v[1] * 0.004, -0.2, 0.2))
      g.drawImage(nameTag(h.who, k), 0, 0, 110 * k, 24 * k)
      g.restore()
      const long = clamp(fast / 90, 0, 0.45)
      const way = Math.atan2(v[1], v[0])
      const press = tap ? Math.sin(clamp((f - tap.tap) / 7) * 3.14) * 0.3 : 0
      g.save()
      g.translate(...p)
      g.rotate(way)
      g.scale(1 + long, 1 - long * 0.45)
      g.rotate(clamp(v[0] * 0.006, -0.35, 0.35) - way)
      g.scale(k * size * (1 - press), k * size * (1 - press))
      g.beginPath()
      for (const q of [[0, 0], [0, 17], [4.6, 13], [12, 12.4]]) g.lineTo(...q)
      g.closePath()
      g.fillStyle = worlds.blend(color, '#ffffff', 0.45)
      g.fill()
      g.strokeStyle = INK
      g.lineWidth = 1.4
      g.lineJoin = 'round'
      g.stroke()
      g.restore()
    }
  }

  // ---- drawing ----
  const say = (g, text, px, py, font, color, align = 'left') => { g.font = font; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(text, px, py) }
  const MONO = (px, w = 500) => `${w} ${px}px 'Reel Mono'`
  const SANS = (px, w = 600) => `${w} ${px}px 'Reel Sans'`
  const fitted = (g, text, wide) => { if (g.measureText(text).width <= wide) return text; let n = text.length; while (n > 1 && g.measureText(`${text.slice(0, n)}...`).width > wide) n--; return n > 1 ? `${text.slice(0, n)}...` : '' }
  const box = (g, px, py, w, h, r) => { g.beginPath(); g.roundRect(px, py, w, h, r) }
  const drawClip = (g, c, o) => {
    g.save()
    g.translate(c.x + o.x + c.w / 2, c.y + o.y + c.h / 2)
    g.rotate(o.r)
    g.scale(o.s, o.s)
    const w = c.w * o.part
    if (o.up > 0.05) { g.fillStyle = `rgba(0,0,0,${0.35 * o.up})`; box(g, -c.w / 2 + 4, -c.h / 2 + 12 * o.up, w, c.h, 9); g.fill() }
    box(g, -c.w / 2, -c.h / 2, w, c.h, 6)
    g.fillStyle = COLOR[c.lane]
    g.fill()
    g.save()
    g.clip()
    let at = -c.w / 2 + (c.lane ? 8 : 6)
    if (!c.lane && c.still && c.w > 40) { const pw = Math.min(50, c.w - 12); const s = c.still; const cut = Math.min(s.width, (s.height * pw) / 28); g.drawImage(s, (s.width - cut) / 2, 0, cut, s.height, at, -14, pw, 28); at += pw + 11 }
    g.font = SANS(17)
    const t = fitted(g, c.text, c.w / 2 - at - 6)
    say(g, t, at, 6, SANS(17), INK)
    if (o.white > 0.02) { g.globalAlpha = 0.62 * o.white; g.fillStyle = '#fff'; g.fillRect(-c.w / 2, -c.h / 2, c.w, c.h) }
    g.restore()
    g.restore()
  }
  const keyCap = (g, k, a) => {
    const [mx, my] = [866, 350]
    g.save()
    g.globalAlpha = a
    g.letterSpacing = '2px'
    say(g, 'EMPTY STAGE', mx, my - 38, MONO(15, 600), '#d8cfbe', 'center')
    g.letterSpacing = '0px'
    say(g, 'to replay the build', mx, my + 74, SANS(17, 500), '#d8cfbe', 'center')
    g.translate(mx, my + 14)
    g.scale(k, k)
    g.fillStyle = '#8f8674'
    box(g, -74, -26, 148, 62, 10)
    g.fill()
    g.fillStyle = '#ece4d4'
    box(g, -74, -30, 148, 58, 10)
    g.fill()
    say(g, 'return \u21b5', 0, 6, MONO(21, 600), INK, 'center')
    g.restore()
  }
  const still = (g, f, picture) => {
    g.drawImage(base, 0, 0, W, H)
    say(g, film.name.replace(/[-_]/g, ' '), 654, 37, SANS(20), '#f6f2ea')
    const after = g.measureText(film.name).width
    say(g, '\u00b7 60 fps', 654 + after + 12, 37, MONO(18), '#8d8375')
    say(g, film.name, 28, 114, MONO(16), '#8d8375')
    // the ruler and its marks
    const every = film.seconds > 11 ? 2 : 1
    for (let s = 0; s < film.seconds - 0.4; s += every) { g.fillStyle = '#5a5247'; g.fillRect(x(s) - 1, 741, 1.5, 18); if (s) say(g, `${s}s`, x(s) + 6, 754, MONO(16), '#8d8375') }
    for (const [text, s] of film.marks) { g.fillStyle = '#f6f2ea'; g.fillRect(x(s) + 6, 767, 3, 19); g.beginPath(); g.moveTo(x(s) + 9, 769); g.lineTo(x(s) + 21, 776.5); g.lineTo(x(s) + 9, 784); g.fill(); say(g, text, x(s) + 27, 782, SANS(15), '#f6f2ea') }
    const seen = shown(f)
    const now = seen.length ? seen.at(-1) : 0
    const t = f < 92 ? 0 : now * film.seconds
    const piece = film.pieces.find((p) => t < p.b) ?? film.pieces.at(-1)
    // the viewer
    g.fillStyle = '#000'
    g.fillRect(...VIEWER)
    if (f < 96) keyCap(g, f < 80 ? 1 - (f > 74 ? 0.06 * Math.sin(ss(74, 86, f) * 3.14) : 0) : 1 - 0.3 * ss(80, 92, f), 1 - ss(80, 92, f))
    if (f >= LAST) { const p = picture(film.at(now)); if (p) g.drawImage(p, ...VIEWER); g.fillStyle = `rgba(20,8,2,${0.12 * (0.5 + 0.5 * Math.sin(f * 0.7)) * (1 - ss(END - 13, END - 5, f))})`; g.fillRect(...VIEWER) }
    else if (seen.length) { const v = views.findLast((q) => f >= q.a - 5); const p = picture(film.at(seen[0])); if (p && (seen.length > 1 || f > v.a + 24)) g.drawImage(p, ...VIEWER) }
    // the panels fill as the work goes on
    if (f > 96) {
      const c = COLOR[0]
      g.fillStyle = c
      g.beginPath()
      g.arc(339, 81, 4.5, 0, 7)
      g.fill()
      say(g, piece.file, 353, 86, MONO(17, 600), '#f6f2ea')
      say(g, `${film.pieces.indexOf(piece) + 1} of ${film.pieces.length}`, 1465, 86, MONO(16), '#8d8375', 'right')
      say(g, piece.file, 1561, 86, MONO(16), '#8d8375')
      const lines = log.filter((l) => l.at <= f).slice(-13).reverse()
      const e = lines.length ? 1 - out3((f - lines[0].at) / 8) : 0
      g.save()
      g.beginPath()
      g.rect(1492, 728, 412, 334)
      g.clip()
      lines.forEach((l, i) => {
        const y = 756 + (i - e) * 26.5
        g.globalAlpha = i ? 1 - i * 0.045 : 1 - e
        g.fillStyle = COLOR[l.who]
        g.beginPath()
        g.arc(1509, y - 5, 4.5, 0, 7)
        g.fill()
        say(g, TEAM[l.who], 1524, y, MONO(15, 600), '#d8cfbe')
        g.font = MONO(15)
        say(g, fitted(g, l.text, 292), 1604, y, MONO(15), '#a79c8a')
      })
      g.restore()
      // the curve of the newest clip
      const c2 = clips.filter((q) => q.lane && q.land <= f).sort((a, b) => a.land - b.land).at(-1)
      g.fillStyle = '#12100e'
      box(g, 1502, 453, 391, 84, 6)
      g.fill()
      if (c2) {
        const pop = c2.id % 3
        const y = (k) => (pop === 0 ? out3(k) : pop === 1 ? back(k) : jerk(k))
        g.strokeStyle = COLOR[c2.lane]
        g.lineWidth = 3
        g.beginPath()
        const n = clamp((f - c2.land) / 12)
        for (let i = 0; i <= 40 * n; i++) g.lineTo(1520 + (i / 40) * 355, 524 - y(i / 40) * 54)
        g.stroke()
        const k = ((f - c2.land) % 40) / 40
        g.fillStyle = '#f6f2ea'
        g.beginPath()
        g.arc(1520 + k * 355, 524 - y(k) * 54, 6, 0, 7)
        g.fill()
        g.fillStyle = COLOR[c2.lane]
        g.beginPath()
        g.arc(1508, 557, 4.5, 0, 7)
        g.fill()
        say(g, c2.text, 1521, 563, SANS(18), '#f6f2ea')
        say(g, `${c2.a.toFixed(2)}s to ${c2.b.toFixed(2)}s`, 1893, 563, MONO(16), '#8d8375', 'right')
      }
      // the library
      film.pieces.forEach((p, i) => {
        const e = back((f - clips[i].land + 4) / 10)
        if (f < clips[i].land - 4) return
        const [px, py] = [25.5 + (i % 3) * 70, 300 + Math.floor(i / 3) * 42]
        g.save()
        g.globalAlpha = clamp((f - clips[i].land + 4) / 4)
        g.translate(px + 32, py + 17)
        g.scale(mix(0.6, 1, e), mix(0.6, 1, e))
        box(g, -32, -17, 64, 34, 5)
        g.clip()
        if (p.still) g.drawImage(p.still, -32, -18, 64, 36)
        g.restore()
        if (p === piece) { g.strokeStyle = '#f6f2ea'; g.lineWidth = 3; box(g, px - 1.5, py - 1.5, 67, 37, 6); g.stroke() }
      })
    }
    // the code, written letter by letter
    if (f > 100) {
      const n = clamp((f - 100) / (LAST * 0.55)) * film.code.reduce((s, l) => s + l.length + 2, 0) + 30
      let used = 0
      g.save()
      g.beginPath()
      g.rect(1491, 99, 414, 303)
      g.clip()
      film.code.forEach((l, i) => {
        if (n > used) {
          const y = 118 + i * 19.2
          const text = l.slice(0, clamp(n - used, 0, l.length))
          say(g, String(i + 1).padStart(2), 1506, y, MONO(17), '#6f675c')
          say(g, text, 1539, y, MONO(17), /^\/\//.test(l) ? '#8d8375' : /^(import|export)/.test(l) ? '#f0c56a' : '#e4dccd')
          if (text.length < l.length) { g.fillStyle = '#a9b6ee'; g.fillRect(1541 + g.measureText(text).width, y - 15, 9, 19) }
        }
        used += l.length + 2
      })
      g.restore()
    }
    // the sound grows in behind the scenes
    if (f > 88) {
      const e = clamp((f - 92) / (Math.min(LAST - 40, 252) - 92))
      const [a, w] = [X0, (X1 - 10 - X0) * e]
      g.save()
      g.beginPath()
      g.rect(a, 998, w, 56)
      g.clip()
      g.fillStyle = '#26352c'
      box(g, a, 1001, X1 - 10 - a, 50, 6)
      g.fill()
      g.strokeStyle = '#4f8f69'
      g.lineWidth = 1.5
      g.stroke()
      g.fillStyle = COLOR[5]
      for (let i = 0; i < 240; i++) {
        const beat = Math.exp(-((i * 0.157) % 1) * 3) * (0.45 + 0.55 * Math.abs(Math.sin(i * 0.021 + 0.6)))
        const live = f > 260 ? 1 + 0.5 * Math.max(0, Math.sin(f * 0.21 - i * 0.35)) : 1
        const h = Math.min(20, (2 + 13 * beat) * live)
        g.fillRect(a + 3 + i * 5.46, 1032 - h / 2, 4, h)
      }
      say(g, 'music', a + 12, 1016, MONO(13), '#d8cfbe')
      g.restore()
      if (e < 1) { g.fillStyle = COLOR[5]; g.fillRect(a + w - 3, 1000, 5, 52) }
      const dots = clamp((f - 150) / (LAST * 0.55))
      for (const c of clips) if (c.a / film.seconds < dots) { g.fillStyle = COLOR[c.lane]; g.beginPath(); g.arc(c.x + 8, 983 + (c.lane % 2) * 8, 3.6, 0, 7); g.fill() }
    }
    for (const c of clips) { const o = clipAt(c, f); if (o && !o.moves) drawClip(g, c, o) }
    // the clock and the playhead
    g.fillStyle = PANEL
    g.fillRect(24, 700, 176, 32)
    say(g, `${t.toFixed(2)}s`, 27, 724, MONO(26, 700), '#f6f2ea')
    say(g, `/ ${film.seconds.toFixed(2)}s`, 113, 723, MONO(16), '#8d8375')
    g.fillStyle = '#f6f2ea'
    box(g, x(t) - 7.5, 739, 15, 15, 4)
    g.fill()
    g.fillRect(x(t) - 1.5, 745, 3, 308)
  }
  /** Everything that is on its way at f: drawn a few times inside one Frame, so that it blurs as a camera sees it. */
  const moving = (g, f, p, list) => {
    if (f < LAST && f > 86) {
      const v = views.findLast((q) => f >= q.a - 5)
      if (v && f <= v.a + 25) {
        PIECES[v.n].forEach((_, i) => {
          const c = cardAt(v, i, f)
          if (!c || !p) return
          g.save()
          g.translate(c.x, c.y)
          g.rotate(c.r)
          g.scale(c.s, c.s)
          if (c.k < 1.1) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(-c.w / 2 + 6, -c.h / 2 + 12, c.w, c.h) }
          g.drawImage(p, c.of[0] * p.width, c.of[1] * p.height, c.of[2] * p.width, c.of[3] * p.height, -c.w / 2, -c.h / 2, c.w, c.h)
          const a = 1 - clamp((c.k - 1) / 0.6)
          if (a > 0) { g.globalAlpha = a; g.strokeStyle = COLOR[[0, 3, 1, 7][i]]; g.lineWidth = 4; g.strokeRect(-c.w / 2 + 2, -c.h / 2 + 2, c.w - 4, c.h - 4) }
          g.restore()
        })
      }
    }
    for (const [c, o] of clips.map((c) => [c, clipAt(c, f)]).filter(([, o]) => o?.moves).sort((a, b) => a[1].up - b[1].up)) drawClip(g, c, o)
    arrows(g, f, list)
  }
  /** The editor at f on g. picture(what film.at gave): that moment of the film as an image. n: how many drawings make the Crew's blur. */
  const draw = (g, f, picture, n = 7) => {
    wipe(g)
    still(g, f, picture)
    for (const c of clips.slice(0, film.pieces.length)) { const e = (f - c.land) / 26; if (e > 0 && e < 1) rings(g, c.x + c.w / 2, c.y + c.h / 2 + 20, mix(60, 190, out3(e)), [[1, 0.08, 0.75]], (1 - e) * 0.9) }
    const list = there(f)
    // the four doors as light over the whole screen: what is to come
    const sweep = (i, a, b, s0, s1, w, px = W / 2, py = H / 2) => { if (f < a || f > b || b > LAST) return; const k = (f - a) / (b - a); neon(g, film.doors[i].line, px, py, mix(s0, s1, out3(k)), 0, film.doors[i].color, w, Math.sin(Math.min(1, k * 4) * 1.57) * (1 - k ** 3) * 0.8, { fringe: 7, core: 0.35 }) }
    sweep(0, 262, 306, 120, 1150, 14, W / 2, H / 2 - 60)
    sweep(1, 316, 350, 120, 900, 13)
    sweep(2, 446, 478, 120, 900, 9, W / 2 + 60)
    sweep(0, 476, 506, 80, 700, 11, 866, 330)
    sweep(2, 508, 532, 60, 620, 9, 900, 350)
    sweep(3, 562, 594, 200, 1150, 12)
    for (let a = 630, i = 0; a < LAST; a += 52, i++) sweep(i % 4, a, a + 38, 120, 1100, 12)
    if (f > LAST - 9 && f < LAST + 19) { const e = (f - LAST + 9) / 28; rings(g, W / 2, H / 2, mix(200, 1080, out3(e)), [[1, 0.07, 0.9]], 1 - e ** 2) }
    if (f > 90) dust(g, f, 46, 1200, { a: 0.3 * ss(300, 440, f), size: 4, y0: 0.62 })
    const newest = f > 86 && f < LAST ? picture(film.at(shown(f).at(-1))) : null
    if (f < 86) return moving(g, f, null, list)
    const [blur, b] = sheet('crew')
    const [one, o] = sheet('crew one')
    for (let i = 0; i < n; i++) {
      wipe(o)
      const t = f + (i / (n - 1) - 0.5) * 0.55
      moving(o, t, newest, there(t))
      b.save()
      b.globalCompositeOperation = 'lighter'
      b.globalAlpha = 1 / n
      b.drawImage(one, 0, 0, W, H)
      b.restore()
    }
    tails(g, f, list)
    g.drawImage(blur, 0, 0, W, H)
    const a = ss(END - 18, END, f)
    if (a) glow(g, 950, 650, 420, worlds.rgba(worlds.P.pale, 0.9), 0.55 * a)
  }
  /** When clips land and arrows tap, in Frames, for sound. */
  const beats = () => ({ clips: clips.map((c) => c.land), cuts: views.map((v) => v.a) })
  return { boot, draw, needs, beats }
})()
