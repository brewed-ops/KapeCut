// The motion helper of this Style. A Scene loads it after kc-parts.js and kape.js, before its own script. Every move takes
// its words, place, size, colour and times from the Parts it is given, so what the user changes by hand shows. The font is found beside this file.
//
//   motion.speaker(null)                        KAPE speaks, or: motion.speaker(kcVideo('../speaker.mp4')) for a Video file
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// film draws a Frame as a camera sees it: when something moves fast, the drawing runs up to 18 times inside the Frame and
// the results are averaged. So a Scene works from u, the moment it is given, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Rule Sans', `url("${new URL('fonts/geist-latin.woff2', here).href}")`, { weight: '100 900' })
  document.fonts.add(face)
  const C = { warm: '#b9ab9b', dark: '#1d2024', ink: '#121316', paper: '#fbfaf6', grey: '#8f8c86', line: '#e4e1d8', accent: '#f4581c', white: '#ffffff' }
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
    const n = far < 3 * scale ? 1 : Math.round(clamp(far / (8 * scale), 3, 18))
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

  // ---- the room ----
  /** The wall behind the speaker: a lamp from the upper left, or nearly dark. on: 1 lit, 0 dark. */
  const wall = (g, u, part, on = 1) => {
    if (dry || u < part.from) return
    const lit = part.color
    const k = g.createRadialGradient(W * 0.36, H * 0.42, 0, W * 0.5, H * 0.55, H * 0.72)
    const at = (warm, dark) => blend(dark, warm, on)
    k.addColorStop(0, at(blend(lit, '#ffffff', 0.2), '#30343a'))
    k.addColorStop(0.45, at(lit, C.dark))
    k.addColorStop(1, at(blend(lit, '#2a1c10', 0.42), '#07080a'))
    g.fillStyle = k
    g.fillRect(-W, -H, W * 3, H * 3)
    // the top goes quiet, so the title reads
    const top = g.createLinearGradient(0, 0, 0, H * 0.36)
    top.addColorStop(0, `rgba(6,7,9,${mix(0.8, 0.3, on)})`)
    top.addColorStop(1, 'rgba(6,7,9,0)')
    g.fillStyle = top
    g.fillRect(-W, -H, W * 3, H * 1.4)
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
  const TIGHT = -0.035
  const setFont = (g, px, weight = 600) => ((g.font = `${weight} ${px}px 'Rule Sans'`), (g.letterSpacing = `${TIGHT * px}px`))
  const wide = (text, px, weight = 600) => {
    main.save()
    setFont(main, 100, weight)
    const w = main.measureText(text).width / 100 - TIGHT
    main.restore()
    return w * px
  }
  /** The size that fits a line in its box. */
  const fit = (part, weight = 600) => Math.min(part.size, part.w / wide(part.text, 1, weight))
  const LOW = 0.78 // the baseline, down the box of a line
  const text = (g, words, x, y, px, color, weight = 600, align = 'left') => {
    if (dry) return mark(g, x, y)
    setFont(g, px, weight)
    g.fillStyle = color
    g.textAlign = align
    g.fillText(words, x, y)
    g.textAlign = 'left'
  }
  /** Where each letter of a line stands: [{ char, x, w }], from its left edge. */
  const letters = (words, px, weight = 600) => [...words].map((char, i) => ({ char, x: i ? wide(words.slice(0, i), px, weight) + TIGHT * px : 0, w: wide(char, px, weight) }))

  // ---- slips of paper: anything drawn once and then moved as one picture ----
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

  // ---- the head line: a number, a title, how far we are ----
  /** The number pops, the title comes up from behind its own lower edge. */
  const head = (g, u, number, title, far, hits = []) => {
    const jolt = (i) => hits.reduce((sum, [at, hard]) => sum + hard * ring(u - at - i * 0.011, 30, 9), 0) * S * 0.03
    if (number && u >= number.from) {
      const k = enter(number, u, 'pop', 520, 20)
      const r = number.w / 2
      put(g, number.x + r, number.y + number.h / 2 - jolt(-2), (1 - k) * -80, k, k, () => {
        if (dry) return mark(g, r, 0)
        g.fillStyle = number.color
        g.beginPath()
        g.arc(0, 0, r, 0, 7)
        g.fill()
        text(g, number.text, 0, number.size * 0.35, number.size, C.ink, 700, 'center')
      })
    }
    if (title && u >= title.from) {
      const px = fit(title)
      g.save()
      g.beginPath()
      g.rect(title.x - S * 0.01, title.y - S * 0.05, title.w + S * 0.02, title.h + S * 0.052)
      g.clip()
      letters(title.text, px).forEach((l, i) => {
        const s = u - title.from - i * 0.012
        const k = title.ease === undefined || title.ease === 'pop' ? spring(s, 300, 24) : enter({ ...title, from: title.from + i * 0.012 }, u)
        put(g, title.x + l.x, title.y + title.h * LOW + title.h * 1.15 * (1 - k) - Math.max(jolt(i), -S * 0.004), 7 * (1 - Math.min(1, k)), 1, 1, () => text(g, l.char, 0, 0, px, title.color))
      })
      g.restore()
    }
    if (far && !dry) {
      const [now, all, x, y] = far
      for (let i = 0; i < all; i++) {
        const k = i < now - 1 ? 1 : i === now - 1 ? smooth((u - number.from - 0.1) / 0.25) : 0
        const w = S * 0.03
        const x0 = x - (all - i) * (w + S * 0.009)
        g.fillStyle = 'rgba(255,255,255,.28)'
        g.fillRect(x0, y, w, S * 0.0065)
        g.fillStyle = '#ffffff'
        g.fillRect(x0, y, w * k, S * 0.0065)
      }
    }
  }

  // ---- the voice: a pill with the words as they are said ----
  /** say: [[from, to, word], ...], the same list that moves the mouth. A few words at a time; the next one comes in grey. */
  const phrases = (say) => {
    const all = []
    for (const w of say) {
      const last = all.at(-1)
      if (!last || /[.,?!:]$/.test(last.at(-1)[2]) || w[0] - last.at(-1)[1] > 0.5) all.push([w])
      else last.push(w)
    }
    return all
  }
  const voice = (g, u, part, say, gone = Infinity) => {
    if (u < part.from) return
    const all = phrases(say)
    const px = part.size
    const space = wide('a a', px) - 2 * wide('a', px)
    const width = (words) => words.reduce((sum, w, i) => sum + wide(w[2], px) + (i ? space : 0), 0)
    // the pill's width follows the words, on a spring
    let w = 0
    let was = 0
    for (const words of all) words.forEach((one, i) => {
      const next = width(words.slice(0, i + 1))
      w += (next - was) * spring(u - one[0] + 0.12, 380, 27)
      was = next
    })
    const talks = say.reduce((k, [a, b]) => Math.max(k, clamp((u - a + 0.05) / 0.06) * clamp((b + 0.08 - u) / 0.1)), 0)
    const shut = smooth((u - gone) / 0.16)
    const full = (part.h + S * 0.018 + w + S * 0.105) * (1 - shut) + part.h * shut
    const [h, cx, cy] = [part.h, part.x + part.w / 2, part.y + part.h / 2]
    const pop = enter(part, u, 'pop', 460, 21) * (1 - into((u - gone - 0.12) / 0.16, 2))
    if (pop <= 0.01) return
    put(g, cx, cy, 0, pop, pop, () => {
      const x0 = -full / 2
      if (dry) return mark(g, x0, 0)
      g.save()
      g.shadowColor = 'rgba(0,0,0,.32)'
      g.shadowBlur = S * 0.03 * scale
      g.shadowOffsetY = S * 0.012 * scale
      g.fillStyle = part.fill ?? '#ffffff'
      g.beginPath()
      g.roundRect(x0, -h / 2, full, h, h / 2)
      g.fill()
      g.restore()
      g.beginPath()
      g.roundRect(x0, -h / 2, full, h, h / 2)
      g.clip()
      g.fillStyle = part.color
      g.beginPath()
      g.arc(x0 + h / 2, 0, h * 0.37, 0, 7)
      g.fill()
      // a microphone, drawn in lines
      const m = h * 0.012
      g.fillStyle = g.strokeStyle = '#ffffff'
      g.lineWidth = m * 3.2
      g.lineCap = 'round'
      g.beginPath()
      g.roundRect(x0 + h / 2 - m * 4.4, -m * 14, m * 8.8, m * 17, m * 4.4)
      g.fill()
      g.beginPath()
      g.arc(x0 + h / 2, -m * 1.5, m * 9, 0.25, Math.PI - 0.25)
      g.moveTo(x0 + h / 2, m * 8)
      g.lineTo(x0 + h / 2, m * 13)
      g.stroke()
      g.globalAlpha *= 1 - shut
      all.forEach((words, n) => {
        const on = words[0][0] - 0.12
        const off = all[n + 1] ? all[n + 1][0][0] - 0.12 : Infinity
        if (u < on || u > off + 0.2) return
        let x = x0 + h + S * 0.004
        const y = h * 0.17 + h * (1 - spring(u - on, 420, 30)) - h * 1.1 * into((u - off) / 0.13, 2)
        for (const [a, , one] of words) {
          const k = smooth((u - a + 0.12) / 0.12)
          if (k > 0) (g.globalAlpha = (1 - shut) * k), text(g, one, x, y, px, blend('#a9a7a2', part.color, clamp((u - a) / 0.1)))
          x += wide(one, px) + space
        }
      })
      g.globalAlpha = 1 - shut
      for (let i = 0; i < 5; i++) {
        const beat = 0.35 + 0.65 * Math.abs(Math.sin(u * (13 + i * 3.1) + i * 1.9))
        const tall = h * (0.075 + 0.4 * talks * beat * [0.6, 0.9, 1, 0.8, 0.55][i])
        g.fillStyle = part.color
        g.beginPath()
        g.roundRect(x0 + full - S * 0.085 + i * S * 0.0115, -tall / 2, S * 0.0058, tall, S * 0.003)
        g.fill()
      }
    })
  }

  // ---- the card on top, and what lies in it ----
  /**
   * The card moved as one stiff board (at: { x, y, r, z, turn }), with whatever inner draws cut off at its edge. turn: degrees about
   * its upright middle, seen in perspective; what lies in front of the card can ask motion.lean(turn, how far in front) for its shift.
   */
  const lean = (turn, near) => Math.sin(turn * RAD) * near
  const board = (g, card, at, inner, over) => {
    const { x = 0, y = 0, r = 0, z = 1, turn = 0 } = at
    const [cx, cy] = [card.x + card.w / 2, card.y + card.h / 2]
    const round = card.round ?? S * 0.034
    const face = (to) => {
      to.save()
      to.beginPath()
      to.roundRect(card.x, card.y, card.w, card.h, round)
      to.clip()
      to.fillStyle = card.color
      to.fillRect(card.x, card.y, card.w, card.h)
      inner(to)
      // light comes from the side it turns to
      if (Math.abs(turn) > 0.05) {
        const f = to.createLinearGradient(card.x, 0, card.x + card.w, 0)
        const k = clamp(Math.abs(turn) / 30) * 0.5
        f.addColorStop(turn > 0 ? 0 : 1, `rgba(255,255,255,${k * 0.6})`)
        f.addColorStop(0.5, 'rgba(255,255,255,0)')
        f.addColorStop(turn > 0 ? 1 : 0, `rgba(0,0,0,${k})`)
        to.fillStyle = f
        to.fillRect(card.x, card.y, card.w, card.h)
      }
      to.restore()
    }
    put(g, cx + x, cy + y, r, z, z, () => {
      g.translate(-cx, -cy)
      if (dry) {
        mark(g, card.x + S * 0.4 * Math.sin(turn * RAD), card.y)
        mark(g, card.x + card.w, card.y + card.h)
        inner(g)
      } else {
        g.save()
        g.shadowColor = 'rgba(0,0,0,.46)'
        g.shadowBlur = S * 0.055 * scale
        g.shadowOffsetX = -S * 0.02 * Math.sin(turn * RAD) * 6 * scale
        g.shadowOffsetY = S * 0.026 * scale
        g.fillStyle = card.color
        const w = card.w * Math.cos(turn * RAD) - 4
        g.beginPath()
        g.roundRect(cx - w / 2, card.y + 2, w, card.h - 4, round)
        g.fill()
        g.restore()
        if (Math.abs(turn) < 0.05) face(g)
        else {
          const page = sheet('board').getContext('2d')
          page.setTransform(1, 0, 0, 1, 0, 0)
          page.clearRect(0, 0, page.canvas.width, page.canvas.height)
          page.setTransform(scale, 0, 0, scale, 0, 0)
          face(page)
          // upright strips, each as tall as it is near
          const [far, n] = [S * 2.6, 72]
          const seen = (a) => {
            const deep = a * Math.sin(turn * RAD)
            const k = far / (far + deep)
            return [a * Math.cos(turn * RAD) * k, k]
          }
          for (let i = 0; i < n; i++) {
            const [a, b] = [(i / n - 0.5) * card.w, ((i + 1) / n - 0.5) * card.w]
            const [[xa, ka], [xb, kb]] = [seen(a), seen(b)]
            const k = (ka + kb) / 2
            g.drawImage(page.canvas, (cx + a) * scale, card.y * scale, (b - a) * scale, card.h * scale, cx + xa, cy - (card.h * k) / 2, xb - xa + 0.7, card.h * k)
          }
        }
      }
      over?.(g)
    })
  }
  /** One row of the bad list: loud, and louder than the one above. part: { text, tag, fill, x, y, w, h, size }. at: { x, y, r, bend }. */
  const row = (g, part, at = {}, o = 1) => {
    const { x = 0, y = 0, r = 0, sx = 1, sy = 1 } = at
    if (o <= 0) return
    const px = Math.min(part.size, (part.w * 0.62) / wide(part.text, 1))
    const pic = slip(`row${part.text}${part.tag}${part.size}`, part.w, part.h, (c, w, h) => {
      c.fillStyle = 'rgba(0,0,0,.14)'
      c.fillRect(0, h - S * 0.006, w, S * 0.006)
      c.strokeStyle = 'rgba(18,19,22,.85)'
      c.lineWidth = S * 0.004
      c.strokeRect(S * 0.022, h / 2 - S * 0.016, S * 0.032, S * 0.032)
      c.fillStyle = part.color
      setFont(c, px, 700)
      c.fillText(part.text, S * 0.075, h / 2 + px * 0.35)
      if (part.tag) {
        const t = S * 0.029
        setFont(c, t, 800)
        const tw = c.measureText(part.tag).width + S * 0.036
        c.fillStyle = part.tagFill ?? C.ink
        c.beginPath()
        c.roundRect(w - tw - S * 0.02, h / 2 - S * 0.0245, tw, S * 0.049, S * 0.0245)
        c.fill()
        c.fillStyle = '#ffffff'
        c.fillText(part.tag, w - tw - S * 0.002, h / 2 + t * 0.36)
      }
    }, { color: part.fill, round: 0.016, dark: at.free ? 0.35 : 0 })
    g.save()
    g.globalAlpha *= clamp(o)
    put(g, part.x + part.w / 2 + x, part.y + part.h / 2 + y, r, sx, sy, () => pic(g))
    g.restore()
  }
  /** A blind that comes down over the card from a roll at its top: down 0 to 1; flap: how it swings (degrees). paint draws what is printed on it. */
  const blind = (g, card, down, paint, key, flap = 0) => {
    const long = card.h * down
    const print = sheet(`blind-${key}`)
    if (!print.done && !dry) {
      const p = print.getContext('2d')
      p.setTransform(scale, 0, 0, scale, 0, 0)
      p.fillStyle = C.paper
      p.fillRect(card.x, card.y, card.w, card.h)
      paint(p)
      print.done = true
    }
    if (dry) return mark(g, card.x, card.y + long)
    if (long > 1) {
      g.save()
      g.beginPath()
      g.rect(card.x - S * 0.01, card.y, card.w + S * 0.02, long + S * 0.05)
      g.clip()
      const n = 24
      // it is cloth: in slices, each a little further along the swing
      for (let i = 0; i < n; i++) {
        const y = (i / n) * long
        const part = long / n
        const sway = Math.sin((i / n) * 3 + flap) * flap * S * 0.002 * (i / n)
        g.drawImage(print, card.x * scale, (card.y + card.h - long + y) * scale, card.w * scale, part * scale + 1, card.x + sway, card.y + y, card.w, part + 1)
      }
      const fold = g.createLinearGradient(0, card.y, 0, card.y + S * 0.09)
      fold.addColorStop(0, 'rgba(20,16,10,.34)')
      fold.addColorStop(1, 'rgba(20,16,10,0)')
      g.fillStyle = fold
      g.fillRect(card.x, card.y, card.w, S * 0.09)
      // the bar at its end
      const y = card.y + long
      const under = g.createLinearGradient(0, y, 0, y + S * 0.045)
      under.addColorStop(0, 'rgba(20,16,10,.4)')
      under.addColorStop(1, 'rgba(20,16,10,0)')
      g.fillStyle = under
      g.fillRect(card.x, y, card.w, S * 0.045)
      g.fillStyle = C.ink
      g.fillRect(card.x, y - S * 0.013, card.w, S * 0.013)
      g.restore()
    }
    // the roll
    g.fillStyle = C.ink
    g.beginPath()
    g.roundRect(card.x - S * 0.012, card.y - S * 0.014, card.w + S * 0.024, S * mix(0.034, 0.026, down), S * 0.015)
    g.fill()
  }

  // ---- the object the rules work on: one thing, in pieces that share one camera ----
  // Each piece is a picture of the same size of stage (750 x 750), kept as what is in it and where that lies: [x, y, w, h].
  const PIECES = { day: [70.56, 128.33, 616.67, 541.67], night: [70.56, 128.33, 616.67, 541.67], off: [70.56, 128.33, 616.67, 541.67], base: [70.56, 464.44, 616.67, 205.56], front: [100.56, 336.67, 542.78, 277.78], room: [140.0, 304.44, 450.56, 290.0], awning: [222.78, 334.44, 408.89, 130.56], roof: [106.67, 189.44, 522.22, 214.44], cup: [386.11, 128.33, 142.22, 127.22], 'guest-a': [325.0, 415.56, 277.78, 191.11], 'guest-b': [325.0, 415.56, 276.67, 190.56] }
  const GROUND = [380, 640] // the middle of its foot on that stage
  const art = {}
  const greys = {}
  const loadArt = () => Promise.all(Object.keys(PIECES).map((name) => ((art[name] = new Image()), (art[name].src = new URL(`shop/${name}.webp`, here).href), art[name].decode())))
  /** Draws pieces, the lowest first. to: { x, y, z } where the foot stands and how large a stage pixel is. each(name): { x, y, r, grey, o, glow } or null. */
  const shop = (g, to, names, each = () => ({})) => {
    for (const name of names) {
      const a = each(name)
      if (!a || a.o <= 0) continue
      const { x = 0, y = 0, r = 0, grey = 0, o = 1 } = a
      const [px, py, w, h] = PIECES[name]
      put(g, to.x + (px + w / 2 - GROUND[0] + x) * to.z, to.y + (py + h / 2 - GROUND[1] + y) * to.z, r, to.z, to.z, () => {
        if (dry) return mark(g, -w / 2, -h / 2), mark(g, w / 2, h / 2)
        g.globalAlpha *= clamp(o)
        g.imageSmoothingQuality = 'medium'
        g.drawImage(art[name], -w / 2, -h / 2, w, h)
        if (grey > 0) {
          if (!greys[name]) {
            const c = Object.assign(document.createElement('canvas'), { width: art[name].width, height: art[name].height })
            const p = c.getContext('2d')
            p.filter = 'grayscale(1) contrast(.55) brightness(1.28)'
            p.drawImage(art[name], 0, 0)
            greys[name] = c
          }
          g.globalAlpha *= clamp(grey)
          g.drawImage(greys[name], -w / 2, -h / 2, w, h)
        }
      })
    }
  }
  /** Steam from a spot: soft, slow, never the same twice. */
  const steam = (g, x, y, size, u, k = 1) => {
    if (dry || k <= 0) return
    for (let i = 0; i < 9; i++) {
      const life = (u * 0.42 + i / 9) % 1
      const n = Math.floor(u * 0.42 + i / 9) * 9 + i
      const px = x + size * (0.16 * (hash(n) - 0.5) + 0.2 * Math.sin(life * 5 + hash(n + 3) * 6) * life)
      shadow(g, px, y - size * 1.05 * life, size * (0.2 + 0.42 * life), size * (0.24 + 0.46 * life), 0.34 * k * Math.sin(life * Math.PI) ** 1.3, '255,240,222')
    }
  }
  /** The evening behind it, as large as the picture. low: where the ground begins; lit 0 to 1: how much light falls on the ground; pool: where. */
  const dusk = (g, u, { low, lit = 0, pool = [W / 2, 1], slide = 0 }) => {
    if (dry) return
    const sky = g.createLinearGradient(0, low - S * 1.05, 0, low)
    for (const [at, c] of [[0, '#0d1026'], [0.4, '#1d1b42'], [0.66, '#4b2c56'], [0.86, '#a4484a'], [1, '#ee8a4c']]) sky.addColorStop(at, c)
    g.fillStyle = sky
    g.fillRect(-W, -H, W * 3, low + H)
    for (let i = 0; i < 90; i++) {
      const y = low - S * (0.34 + 1.05 * hash(i * 3.1))
      const k = (0.35 + 0.65 * Math.abs(Math.sin(u * (0.6 + hash(i)) + i))) * clamp((low - S * 0.28 - y) / (S * 0.4))
      const d = S / 360 * (hash(i * 7.7) < 0.12 ? 2 : 1)
      g.fillStyle = `rgba(255,240,214,${0.8 * k})`
      g.fillRect(Math.round((hash(i * 1.7) * W * 1.2 - W * 0.1 + slide * 0.2) / d) * d, Math.round(y / d) * d, d, d)
    }
    // a town, far out of focus: roofs and trees, and its lamps as discs
    if (!sheets.has('town')) {
      const c = sheet('town', 1500, 420)
      const p = c.getContext('2d')
      for (const [k, color, soft, base] of [[0, '#6b3850', 9, 150], [1, '#2d1c3c', 6, 210]]) {
        const raw = document.createElement('canvas')
        ;[raw.width, raw.height] = [1500, 420]
        const q = raw.getContext('2d')
        q.fillStyle = color
        q.fillRect(0, base + 90, 1500, 420)
        for (let x = -40, i = 0; x < 1540; i++) {
          const w = 60 + 90 * hash(i * 2.3 + k * 50)
          const h = 40 + 110 * hash(i * 5.1 + k * 9)
          const y = base + 100 - h
          q.beginPath()
          if (hash(i * 9.7 + k) < 0.42) q.ellipse(x + w / 2, y + h * 0.4, w * 0.46, h * 0.62, 0, 0, 7)
          else q.rect(x, y, w, h + 40), q.moveTo(x - 8, y + 1), q.lineTo(x + w / 2, y - 34 - 30 * hash(i)), q.lineTo(x + w + 8, y + 1)
          q.fill()
          x += w * 0.86
        }
        p.filter = `blur(${soft}px)`
        p.drawImage(raw, 0, 0)
        p.filter = 'none'
      }
      for (let i = 0; i < 46; i++) {
        const [x, y, r] = [hash(i * 4.3) * 1500, 175 + 130 * hash(i * 8.9), 5 + 15 * hash(i * 2.9) ** 2]
        const c2 = ['255,190,110', '255,150,84', '255,222,170'][i % 3]
        p.fillStyle = `rgba(${c2},${0.2 + 0.3 * hash(i * 6.1)})`
        p.beginPath()
        p.arc(x, y, r, 0, 7)
        p.fill()
        p.strokeStyle = `rgba(${c2},.35)`
        p.lineWidth = 1.2
        p.stroke()
      }
    }
    g.drawImage(sheets.get('town'), -S * 0.16 + slide * 0.5, low - S * 0.27, S * 1.32, S * 0.37)
    const floor = g.createLinearGradient(0, low, 0, low + S * 0.9)
    for (const [at, c] of [[0, '#2b1b33'], [0.16, '#1c1528'], [1, '#0a0910']]) floor.addColorStop(at, c)
    g.fillStyle = floor
    g.fillRect(-W, low, W * 3, H * 2)
    if (lit > 0) {
      shadow(g, pool[0], low + S * 0.13 * pool[1], S * 1.5 * pool[1], S * 0.42 * pool[1], 0.42 * lit, '255,150,72')
      shadow(g, pool[0] - S * 0.05 * pool[1], low - S * 0.2 * pool[1], S * 1.5 * pool[1], S * 1.0 * pool[1], 0.2 * lit, '255,140,70')
    }
  }

  // ---- who speaks ----
  const speaker = (video) => {
    live = video
    return (motion.ready = Promise.all([face.load(), video ? video.ready : kape.ready, loadArt()]))
  }
  /** Light on the speaker. on: the room is lit; card: how much comes from the card above; warm: how much from its windows. */
  const lights = ({ on = 0, card = 1, warm = 0 } = {}) =>
    on ? { shade: '#fff8ee', top: [['#ffe2b4', 0.3]], edge: [['#8a5a34', 0.55, 1, 1]] } : { shade: blend(blend('#6f7590', '#aab0c6', card), '#dcb59c', warm * 0.8), top: [['#fff0dc', 0.42 * card], ['#ffa25c', 0.3 * warm]], edge: [['#8fa4d8', 0.34, -1, 1], [warm > 0 ? '#ff9a4a' : '#cfd6ea', 0.3 * card + 0.75 * warm, 0, 1]] }
  /**
   * The speaker in its Part: KAPE, chest up, or the Video file, cut to the same place. act: as kape.draw takes it, plus move(u):
   * { x, y } in the picture's pixels, and close: 1 for the near view (a Video file grows by a third, KAPE by one whole step).
   */
  const speaks = (g, u, part, act, light = {}) => {
    if (u < part.from) return null
    const move = act.move?.(u) ?? {}
    const [cx, high] = [part.x + part.w / 2 + (move.x ?? 0), part.y + (move.y ?? 0)]
    if (live) {
      if (dry) return mark(g, cx, high)
      const f = live.frame
      const [w, h] = [f.videoWidth || f.width, f.videoHeight || f.height]
      const z = Math.max((part.w * 1.66) / w, (H - part.y + S * 0.1) / h) * (part.zoom ?? 1) * (act.close ? 1.33 : 1)
      const top = part.y - S * 0.1
      const layer = sheet('person')
      const p = layer.getContext('2d')
      p.setTransform(1, 0, 0, 1, 0, 0)
      p.clearRect(0, 0, layer.width, layer.height)
      p.setTransform(scale, 0, 0, scale, 0, 0)
      p.drawImage(f, part.x + part.w / 2 - (w * z) / 2 + (part.shiftX ?? 0), top + (part.shiftY ?? 0), w * z, h * z)
      if (light.warm > 0) shadow(p, part.x + part.w / 2, part.y, S * 1.5, S * 1.3, 0.5 * light.warm, '255,130,50')
      // its upper edge melts into the wall
      const melt = p.createLinearGradient(0, top, 0, top + S * 0.2)
      melt.addColorStop(0, 'rgba(0,0,0,0)')
      melt.addColorStop(1, '#000')
      p.globalCompositeOperation = 'destination-in'
      p.fillStyle = melt
      p.fillRect(0, 0, W, H)
      p.globalCompositeOperation = 'source-over'
      g.drawImage(layer, 0, 0, W, H)
      return null
    }
    const pix = (part.pix ?? 3) * (S / 1080) + (act.close ? S / 1080 : 0)
    // at rest it stands on whole art pixels
    const snap = (v) => Math.round(v / pix) * pix
    const all = { ...act, pix, x: snap(cx), y: snap(high + 112 * pix), light: lights(light) }
    if (dry) return mark(g, cx, high), all
    if (!act.free) shadow(g, cx + S * 0.05, high + part.h * 0.5, part.w * 1.9, part.h * 1.5, light.on ? 0.3 : 0.5, '6,6,9')
    kape.draw(g, now, all)
    return all
  }
  /** The cord of the lamp, behind the card. pull: how far it is drawn down; held: a pose has its end in hand. */
  const cord = (g, x, y, pull, on, held) => {
    if (dry) return
    const d = S / 360
    g.fillStyle = on ? '#0c0a0a' : '#3a3e48'
    g.fillRect(x - d * 1.5, -S * 0.1, d * 3, y + pull + S * 0.1)
    if (held) return
    g.fillStyle = '#0c0a0a'
    g.fillRect(x - d * 5, y + pull - d * 3, d * 10, d * 6)
    g.fillRect(x - d * 3, y + pull - d * 5, d * 6, d * 10)
    g.fillStyle = C.accent
    g.fillRect(x - d * 4, y + pull - d * 2, d * 8, d * 4)
    g.fillRect(x - d * 2, y + pull - d * 4, d * 4, d * 8)
    g.fillStyle = '#ffb07a'
    g.fillRect(x - d * 2, y + pull - d * 2, d * 2, d * 2)
  }
  /** The microphone, in front of the speaker at the lower left. */
  const mic = (g, x, y) => {
    if (live) return // a person brings their own
    const d = S / 360
    if (dry) return mark(g, x, y)
    kape.mic(g, Math.round(x / d) * d, Math.round(y / d) * d, d)
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  const motion = {
    ready: face.load(), page, film, C, RAD, clamp, mix, smooth, out, into, hash, spring, enter, ring, blend, shake, camera, put, wall, shadow, text, wide, fit, letters, slip, head, voice, board, lean, row, blind, shop, steam, dusk, speaker, speaks, cord, mic, still, mark, sheet, PIECES,
    get dry() { return dry },
  }
  return motion
})()
