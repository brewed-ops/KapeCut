// The motion helper of this Style: a warm drawn room, a soft white figure without a face, and short words with one coloured part. Carried over
// from the life philosophy look of Stickman Video Director (MIT, see LICENSE.txt), as Parts of a KapeCut Scene. A Scene loads kc-parts.js,
// then this file.
//
// All places are on a stage: 960 by 540 in 16:9, 540 by 960 in 9:16, 640 by 640 in 1:1. at() turns them into the pixels of a Part.
//
//   const { at } = motion.page()
//   window.renderAt = kcParts([{ id: 'told', lane: 'type', draw: 'told', text: 'Just *one more.*', from: 0, ...at(...), color: motion.WHITE, accent: motion.GOLD }], motion.draw)
//
// motion.draw draws every Part by its `draw`, in the order of the list. Everything comes from t alone.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Life Words', `url("${new URL('fonts/poppins-bold.woff2', here).href}")`, { weight: '700' })
  document.fonts.add(face)
  const INK = '#574735'
  const CORE = '#f7f7f4' // the figure
  const WHITE = '#f7f7f4'
  const GOLD = '#f2c35e'
  const RED = '#ef8267'
  const GREEN = '#91d5b4'
  const COLD = '#8cb9d1'

  // ---- numbers ----
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k))
  /** Goes off quickly and stops firmly. */
  const fast = (k) => ((k = clamp(k)), k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2)
  const between = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k)]
  const RAD = Math.PI / 180

  // ---- the page ----
  let g, W, H, U, scale, shape, layer
  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    g = c.getContext('2d')
    layer = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height })
    shape = H > W * 1.2 ? 'tall' : W > H * 1.2 ? 'wide' : 'square'
    U = W / { wide: 960, tall: 540, square: 640 }[shape] // pixels of the film to one of the stage
    /** The box of a Part from three places on the stage, one for each format: [x, y, w, h], and the size of the letters for words. */
    const at = (wide, tall, square) => {
      const [x, y, w, h, size] = { wide, tall, square }[shape]
      return { x: x * U, y: y * U, w: w * U, h: h * U, ...(size && { size: size * U }) }
    }
    /** A way through boxes: go([[0.2, a], [1.6, b]]), in seconds after the Part's own from. */
    const go = (stops) => Object.fromEntries(['x', 'y', 'w', 'h'].map((v) => [v, { points: stops.map(([s, box], i) => (i ? [s, box[v], 'smooth'] : [s, box[v]])) }]))
    /** What one sees, for the Part `view`: all of the stage, or `near` times as large around a place. */
    const near = (by, x, y) => ({ x: (x * U) * (1 - 1 / by), y: (y * U) * (1 - 1 / by), w: W / by, h: H / by })
    return { at, go, near, shape, wide: shape === 'wide', tall: shape === 'tall' }
  }

  // ---- drawing: shapes from the letters M, L, C, Q and Z, flat colour, thin brown outline ----
  /** Paints on `c` with its own zoom, 0, 0 at x, y of the stage. */
  const painter = (c, x = 0, y = 0, zoom = 1) => {
    const inside = (f) => {
      c.save()
      c.translate(x, y)
      c.scale(zoom, zoom)
      f()
      c.restore()
    }
    const finish = (fill, stroke, width = 1, a = 1) => {
      if (fill) Object.assign(c, { globalAlpha: a, fillStyle: fill }), c.fill()
      if (stroke) Object.assign(c, { globalAlpha: a, strokeStyle: stroke, lineWidth: width, lineJoin: 'round' }), c.stroke()
    }
    const p = {
      line: (pts, color, width = 1, a = 1, round) => inside(() => {
        c.beginPath()
        pts.forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q)))
        c.lineCap = round ? 'round' : 'butt'
        finish(null, color, width, a)
      }),
      poly: (pts, fill, stroke, width, a) => inside(() => {
        c.beginPath()
        pts.forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q)))
        c.closePath()
        finish(fill, stroke, width, a)
      }),
      /** Corner to corner: x, y, x, y. */
      rect: ([a, b, d, e], fill, stroke, width, r = 0, alpha) => inside(() => {
        c.beginPath()
        if (r) c.roundRect(a, b, d - a, e - b, r)
        else c.rect(a, b, d - a, e - b)
        finish(fill, stroke, width, alpha)
      }),
      oval: ([a, b, d, e], fill, stroke, width, alpha) => inside(() => {
        c.beginPath()
        c.ellipse((a + d) / 2, (b + e) / 2, Math.abs(d - a) / 2, Math.abs(e - b) / 2, 0, 0, 7)
        finish(fill, stroke, width, alpha)
      }),
      /** 'M 1 2 C 3 4 5 6 7 8 L 9 9' */
      path: (way, { fill, stroke, width, a } = {}) => inside(() => {
        c.beginPath()
        for (const [, letter, rest] of way.matchAll(/([MLCQZ])([^MLCQZ]*)/g)) {
          const n = rest.trim().split(/[\s,]+/).filter(Boolean).map(Number)
          const [name, count] = { M: ['moveTo', 2], L: ['lineTo', 2], C: ['bezierCurveTo', 6], Q: ['quadraticCurveTo', 4], Z: ['closePath', 0] }[letter]
          if (!count) c[name]()
          for (let i = 0; count && i < n.length; i += count) c[name](...n.slice(i, i + count))
        }
        c.lineCap = 'round'
        finish(fill, stroke, width, a)
      }),
      /** What f draws only shows in a box. */
      within: ([a, b, d, e], f) => {
        c.save()
        c.beginPath()
        c.rect(x + a * zoom, y + b * zoom, (d - a) * zoom, (e - b) * zoom)
        c.clip()
        f()
        c.restore()
      },
      glow: (gx, gy, r, color, strong) => inside(() => {
        const light = c.createRadialGradient(gx, gy, 0, gx, gy, r)
        for (let i = 0; i <= 8; i++) light.addColorStop(i / 8, color + Math.round(255 * strong * Math.exp(-((i / 8) ** 2) * 4.5) * (i === 8 ? 0 : 1)).toString(16).padStart(2, '0'))
        Object.assign(c, { globalAlpha: 1, fillStyle: light })
        c.fillRect(gx - r, gy - r, 2 * r, 2 * r)
      }),
    }
    return p
  }
  /** A limb: thick through its joints, thinner to its end, the joints round. */
  const limb = (p, pts, radii, round = 0.12) => {
    const all = [[pts[0], radii[0]]]
    for (let i = 1; i < pts.length - 1; i++) {
      const [a, b, d] = [pts[i - 1], pts[i], pts[i + 1]]
      const [start, end] = [between(b, a, round), between(b, d, round)]
      const [r0, r1] = [mix(radii[i], radii[i - 1], round), mix(radii[i], radii[i + 1], round)]
      for (let j = 0; j < 10; j++) {
        const u = j / 9
        all.push([[0, 1].map((k) => (1 - u) ** 2 * start[k] + 2 * u * (1 - u) * b[k] + u * u * end[k]), mix(r0, r1, u)])
      }
    }
    all.push([pts.at(-1), radii.at(-1)])
    const [left, right] = [[], []]
    all.forEach(([[x, y], r], i) => {
      const [a, b] = [all[Math.max(0, i - 1)][0], all[Math.min(i + 1, all.length - 1)][0]]
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const [nx, ny] = [-(b[1] - a[1]) / d, (b[0] - a[0]) / d]
      left.push([x + nx * r, y + ny * r])
      right.push([x - nx * r, y - ny * r])
    })
    p.poly([...left, ...right.reverse()], CORE)
    for (const [[x, y], r] of [all[0], all.at(-1)]) p.oval([x - r, y - r, x + r, y + r], CORE)
  }
  /** The elbow or knee between two ends, for bones of a and b. bend: 1 or -1. */
  const joint = (from, to, a, b, bend = 1) => {
    let [dx, dy] = [to[0] - from[0], to[1] - from[1]]
    const q = Math.min(1, (a + b - 0.02) / (Math.hypot(dx, dy) || 1))
    ;[dx, dy] = [dx * q, dy * q]
    const d = Math.max(0.001, Math.hypot(dx, dy))
    const along = (a * a - b * b + d * d) / (2 * d)
    const h = Math.sqrt(Math.max(0, a * a - along * along))
    return [from[0] + (along * dx) / d - (bend * h * dy) / d, from[1] + (along * dy) / d + (bend * h * dx) / d]
  }

  // ---- the room ----
  const room = () => {
    const p = painter(g)
    const [wide, high] = [W / U, H / U]
    const drop = shape === 'square' ? 95 : 0
    const tall = shape === 'tall'
    const floor = tall ? 778 : 443 + drop
    p.rect([0, 0, wide, high], '#ead4a7')
    for (let x = -8; x < wide; x += 33) p.rect([x, 0, x + 12, floor], '#d5b579', null, 0, 0, 0.22), p.line([[x + 15, 0], [x + 15, floor]], '#f9e8c2', 1, 0.5)
    const [first, step] = tall ? [48, 78] : [28, 65]
    for (let y = first, j = 0; y < floor - 40; y += step, j++) for (let x = 20 + (j % 2) * 38; x < wide; x += 77) for (const [dx, dy] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) p.oval([x + dx - 1.7, y + dy - 1.7, x + dx + 1.7, y + dy + 1.7], '#bc9471', null, 0, 0.21)
    if (tall) {
      p.rect([0, 674, wide, 774], '#b89564')
      for (let x = 8; x < wide; x += 54) p.rect([x, 687, x + 37, 757], '#b28c5a', '#9d7c53', 0.8), p.line([[x + 2, 689], [x + 35, 689]], '#cfad78', 0.8)
      p.rect([-2, 671, wide + 2, 682], '#d0ad79', INK, 0.8)
      p.rect([-2, 765, wide + 2, 777], '#8d6b47', INK, 1.2)
      p.rect([0, 778, wide, high], '#a87b50')
      for (const y of [801, 837, 879, 927]) p.line([[0, y], [wide, y]], '#7e5d40', 1, 0.65), p.line([[0, y + 2], [wide, y + 2]], '#d4a46b', 1, 0.33)
      for (let x = -100; x < 700; x += 90) p.line([[270 + (x - 270) * 0.65, 778], [x, high]], '#86613f', 0.9, 0.5)
      for (const [x, y] of [[41, 825], [153, 900], [373, 850], [455, 939], [311, 915]]) p.path(`M ${x - 18} ${y} C ${x - 5} ${y - 3} ${x + 9} ${y + 2} ${x + 24} ${y - 1}`, { stroke: '#d2a369', width: 0.8, a: 0.4 })
    } else {
      p.rect([0, 385 + drop, wide, 440 + drop], '#b89564')
      for (let x = 10; x < wide; x += 65) p.rect([x, 397 + drop, x + 48, 433 + drop], '#b28c5a', '#9d7c53', 0.8)
      p.rect([-2, 383 + drop, wide + 2, 391 + drop], '#d0ad79', INK, 0.8)
      p.rect([-2, 436 + drop, wide + 2, 443 + drop], '#8d6b47', INK, 1)
      p.rect([0, floor, wide, high], '#a87b50')
      for (const y of [464, 496, 526]) p.line([[0, y + drop], [wide, y + drop]], '#7e5d40', 0.8, 0.6)
      for (let x = -100; x < wide + 140; x += 85) p.line([[wide / 2 + (x - wide / 2) * 0.65, floor], [x, high]], '#86613f', 0.8, 0.5)
    }
  }
  /** The night behind the glass. */
  const night = (p) => {
    for (let y = 314; y < 502; y += 2) {
      const k = (y - 314) / 187
      p.rect([325, y, 475, y + 2.5], `rgb(${[[14, 50], [23, 65], [36, 76]].map(([a, b]) => Math.round(mix(a, b, k)))})`)
    }
    p.glow(441, 346, 28, '#b9ced5', 0.17)
    p.oval([435, 340, 447, 352], '#d6ddd3')
    p.oval([438, 342, 440, 344], '#a5b6bb', null, 0, 0.35)
    for (const [x, y] of [[340, 336], [372, 351], [417, 326], [465, 374], [355, 374]]) p.oval([x - 0.45, y - 0.45, x + 0.45, y + 0.45], '#bdcbd0', null, 0, 0.55)
    p.path('M 325 368 C 348 360 362 373 383 366 C 400 362 410 364 425 361 C 408 368 397 367 382 371 C 361 376 346 366 325 372', { fill: '#728596', a: 0.09 })
    p.path('M 420 379 C 439 373 456 385 475 378 L 475 383 C 456 389 438 379 420 383', { fill: '#728596', a: 0.08 })
    p.path('M 325 424 C 347 409 359 418 379 409 C 403 399 415 411 435 405 C 450 401 462 410 475 404 L 475 501 L 325 501', { fill: '#344550' })
    for (const [x, y, w, h] of [[329, 419, 12, 29], [348, 407, 16, 43], [370, 416, 11, 34], [389, 409, 19, 40], [413, 401, 12, 50], [431, 411, 15, 40], [453, 414, 18, 39]]) {
      p.rect([x, y, x + w, y + h], '#293945')
      p.poly([[x - 1, y], [x + w * 0.53, y - 5], [x + w + 1, y]], '#24333e')
      for (const [dx, dy] of [[3, 8], [w - 5, 20]]) p.rect([x + dx, y + dy, x + dx + 1.7, y + dy + 2.5], '#c5b282', null, 0, 0, 0.48)
    }
    p.poly([[405, 444], [413, 444], [437, 501], [369, 501]], '#34434b')
    p.poly([[409, 446], [410, 446], [410, 501], [400, 501]], '#6a6f67', null, 0, 0.28)
    p.poly([[327, 445], [350, 432], [375, 446], [375, 501], [327, 501]], '#1c292f')
    p.poly([[325, 446], [350, 427], [379, 444], [374, 449], [350, 434], [329, 450]], '#101a22')
    p.poly([[372, 451], [391, 439], [405, 449], [405, 501], [372, 501]], '#22313a')
    p.poly([[368, 451], [391, 435], [409, 448], [405, 453], [391, 441], [373, 455]], '#131f29')
    for (const [x, y, c] of [[340, 453, '#ddb67c'], [359, 455, '#aa9b75'], [382, 457, '#d8bc87'], [395, 474, '#b49d72'], [342, 480, '#bba578']]) {
      p.glow(x + 2, y + 3, 8, c, 0.12)
      p.rect([x, y, x + 4, y + 7], c)
      p.line([[x + 2, y], [x + 2, y + 7]], '#413d32', 0.5)
    }
    p.poly([[437, 432], [459, 414], [475, 424], [475, 501], [437, 501]], '#10191e')
    p.poly([[432, 432], [459, 408], [475, 419], [475, 428], [459, 416], [439, 437]], '#080f16')
    p.poly([[459, 416], [475, 428], [475, 501], [459, 501]], '#0b131a')
    p.rect([446, 446, 455, 458], '#b28a57')
    p.rect([447, 447, 454, 457], '#dfb77b')
    p.line([[450.5, 447], [450.5, 457]], '#3d3930', 0.8)
    p.line([[447, 452], [454, 452]], '#3d3930', 0.7)
    p.rect([447, 474, 454, 485], '#1b292f')
    p.path('M 331 501 C 335 468 332 441 338 414 L 340 413 C 338 447 341 475 338 501', { fill: '#0a141a' })
    for (const pts of [[[337, 455], [326, 438], [325, 429]], [[337, 439], [349, 421], [352, 419]], [[335, 469], [325, 454]], [[338, 429], [331, 416]]]) p.line(pts, '#0a141a', 1.9, 1, true)
    for (const [x, y, rx, ry] of [[327, 416, 13, 14], [341, 409, 12, 13], [352, 416, 10, 12], [329, 434, 12, 13], [345, 428, 12, 13], [327, 450, 8, 14]]) p.oval([x - rx, y - ry, x + rx, y + ry], '#101f24')
    p.poly([[326, 315], [339, 315], [326, 380]], '#a4bbc5', null, 0, 0.045)
    p.line([[328, 321], [350, 321]], '#a4bbc5', 0.65, 0.16)
  }
  /** The window with its curtains. */
  const windowOf = (p) => {
    p.rect([315, 305, 496, 523], '#322923', null, 0, 2, 0.27)
    p.rect([312, 301, 488, 516], '#5d4936', '#282723', 1.5, 2)
    p.rect([317, 306, 483, 510], '#1c2426', '#282723', 1)
    p.rect([320, 309, 480, 507], '#c1ad84', '#262c2b', 1)
    p.rect([323, 312, 477, 504], '#111c24')
    p.within([325, 314, 475, 501], () => night(p))
    p.rect([397, 314, 404, 502], '#161e23')
    p.rect([397, 314, 401, 502], '#c5ba9a', '#594f3e', 0.6)
    p.line([[398, 315], [398, 500]], '#f0d6a2', 0.8, 0.65)
    p.rect([325, 399, 475, 407], '#111a20')
    p.rect([325, 399, 475, 403], '#c3b797', '#594f3e', 0.65)
    p.line([[326, 400], [474, 400]], '#e4cea5', 0.7, 0.65)
    p.rect([308, 515, 493, 523], '#352d26', null, 0, 0, 0.6)
    p.rect([310, 506, 491, 516], '#ccb389', '#342f28', 1.2, 1)
    p.line([[313, 507], [489, 507]], '#f2dba8', 1.2)
    p.line([[303, 295], [496, 295]], '#785a3e', 3, 1, true)
    for (const x of [303, 496]) p.oval([x - 3, 292, x + 3, 298], '#866348')
    p.path('M 307 300 L 335 300 C 332 343 333 378 321 409 L 328 508 L 302 513 L 304 300 Z', { fill: '#a56452', stroke: '#49362e', width: 1.1 })
    p.path('M 469 300 L 492 300 L 497 512 L 472 508 L 480 407 C 467 376 473 336 469 300 Z', { fill: '#955541', stroke: '#49332c', width: 1.1 })
    p.path('M 327 301 L 335 300 C 332 343 333 378 321 409 L 328 508 L 318 509 L 315 410 C 326 372 325 335 327 301', { fill: '#5c3831', a: 0.58 })
    p.path('M 469 301 L 477 301 C 480 340 474 379 485 408 L 480 509 L 472 508 L 480 407 C 467 376 473 336 469 301', { fill: '#4d302c', a: 0.63 })
    for (const x of [309, 316, 324]) p.path(`M ${x} 304 C ${x - 1} 346 ${x + 2} 380 ${x - 3} 410`, { stroke: '#df9672', width: 0.8, a: 0.42 })
    for (const x of [478, 485, 490]) p.path(`M ${x} 304 C ${x - 3} 345 ${x} 379 ${x + 2} 409`, { stroke: '#d58b65', width: 0.8, a: 0.4 })
    p.line([[303, 410], [322, 407]], '#dfb37b', 3)
    p.line([[478, 407], [496, 411]], '#dfb37b', 3)
  }
  const plant = (p) => {
    p.oval([29, 818, 105, 833], '#172021', null, 0, 0.32)
    for (const [x, y, dx] of [[65, 757, -19], [62, 737, 21], [60, 779, -26], [64, 707, 11], [64, 770, 27]]) {
      p.line([[65, 811], [x, y]], '#263a2d', 1.6)
      p.path(`M ${x} ${y + 10} C ${x + dx * 1.5} ${y + 2} ${x + dx * 1.3} ${y - 19} ${x + dx} ${y - 23} C ${x} ${y - 20} ${x - 3} ${y - 3} ${x} ${y + 10}`, { fill: '#344b36', stroke: '#1c2d25', width: 0.7 })
      p.path(`M ${x} ${y + 4} L ${x + dx * 0.65} ${y - 12}`, { stroke: '#79845a', width: 0.7, a: 0.4 })
    }
    p.poly([[45, 794], [84, 794], [78, 824], [51, 824]], '#875238', '#342e26', 1)
    p.poly([[69, 799], [84, 799], [78, 824], [66, 824]], '#4e392d', null, 0, 0.62)
    p.rect([42, 792, 87, 799], '#ac7551', '#3d3329', 1, 2)
  }
  const picture = (p) => {
    p.rect([54, 315, 151, 397], '#9c7248', INK, 1.5)
    p.rect([60, 321, 145, 391], '#f0e1bb', INK, 0.7)
    p.rect([66, 327, 139, 385], '#b1c7bc')
    p.oval([116, 336, 129, 349], '#e8c478')
    p.path('M 66 368 C 89 351 112 362 139 368 L 139 385 L 66 385 Z', { fill: '#84976c' })
    p.path('M 66 379 C 94 367 118 376 139 374 L 139 385 L 66 385 Z', { fill: '#6f855c' })
  }
  const sideboard = (p) => {
    p.oval([775, 474, 932, 488], '#624e39', null, 0, 0.16)
    p.rect([786, 411, 920, 480], '#a47b4f', INK, 1.3, 2)
    p.rect([780, 402, 925, 414], '#c19a65', INK, 1, 1)
    for (const x of [794, 855]) p.rect([x, 422, x + 54, 474], '#b18958', INK, 0.7), p.oval([x + 41, 446, x + 44, 449], '#e8c99b')
    p.path('M 848 401 C 839 386 842 378 850 374 L 851 364 L 863 364 L 864 374 C 874 387 868 397 862 401 Z', { fill: '#c1c29b', stroke: INK, width: 0.9 })
    for (const [x, y] of [[845, 344], [861, 337], [874, 350]]) {
      p.line([[857, 369], [x, y]], '#6c7a51', 1)
      for (let a = 0; a < 360; a += 72) {
        const [dx, dy] = [3.8 * Math.cos(a * RAD), 3.8 * Math.sin(a * RAD)]
        p.oval([x + dx - 3, y + dy - 3, x + dx + 3, y + dy + 3], '#dcae6c', INK, 0.3)
      }
      p.oval([x - 1.4, y - 1.4, x + 1.4, y + 1.4], '#876e44')
    }
  }
  const lamp = (p) => {
    p.glow(485, 258, 180, '#fff2bc', 0.1)
    p.line([[485, -400], [485, 160]], '#605748', 1.5)
    p.poly([[466, 160], [504, 160], [519, 190], [450, 190]], '#bd9e65', INK, 1.2)
    p.oval([450, 185, 519, 195], '#f4dda0', INK, 0.9)
    p.oval([466, 188, 503, 193], '#fff1bb')
  }

  // ---- what the swipes do: time goes by, dinner gets cold ----
  /** swipes: [[from, to, minutes it is then, degrees it has then], ...], earlier ones before 0. */
  const stateOf = (swipes = [], t) => {
    const s = { minutes: 0, degrees: 72, cards: 0 }
    let [m, d] = [0, 72]
    swipes.forEach(([from, to, minutes, degrees], i) => {
      const k = fast((t - from) / (to - from))
      s.minutes += (minutes - m) * k
      s.degrees += (degrees - d) * k
      s.cards += (i < 2 ? 1 : i) * k
      ;[m, d] = [minutes, degrees]
    })
    return { ...s, heat: clamp((s.degrees - 28) / 44) }
  }
  /** A short beat at a moment: up in 0.08 s, gone after `long`. */
  const hit = (t, at, long = 0.44) => (t - at < -0.08 || t - at > long ? 0 : smooth((t - at + 0.08) / 0.08) * (1 - smooth(Math.max(t - at, 0) / long)))

  // ---- the one at the table ----
  const onPhone = (s, a, b) => {
    const x = a * Math.cos(Math.PI * s.flip)
    const q = s.angle * RAD
    return [s.phone[0] + x * Math.cos(q) - b * Math.sin(q), s.phone[1] + (x * Math.sin(q) + b * Math.cos(q)) * s.flat]
  }
  /** What the hands do from the moment the phone goes down (u from 0.82) to the bowl in both hands (3.85). */
  const putDown = (u, t) => {
    const [lower, reach, lift] = [smooth((u - 0.82) / 0.83), smooth((u - 1.96) / 0.74), smooth((u - 2.88) / 0.97)]
    const hip = [190, 708]
    const angle = mix(mix(-86, -64, reach), -77.5, lift) + 0.2 * Math.sin(t * 2.5)
    const shoulder = [hip[0] + 102 * Math.cos(angle * RAD), hip[1] + 102 * Math.sin(angle * RAD)]
    const up = (angle - 8 - 6 * reach * (1 - lift)) * RAD
    const head = [shoulder[0] + 44 * Math.cos(up), shoulder[1] + 44 * Math.sin(up)]
    const bowl = between([312, 623], [287, 600], lift)
    const s = { phone: between([270, 573], [266, 641.2], lower), angle: mix(7, 90, lower), flat: mix(1, 0.29, lower), flip: lower, down: u >= 1.65 }
    let hand = between(between(onPhone(s, -5.5, 16), [266, 615], smooth((u - 1.73) / 0.23)), [285, 637], reach)
    let far = between([279, 620], [339, 637], reach)
    if (u >= 2.7) [hand, far] = [[bowl[0] - 27, bowl[1] + 14], [bowl[0] + 27, bowl[1] + 14]]
    return { ...s, hip, shoulder, head, hand, far, bowl, lift }
  }
  /**
   * The pose at t. swipes: as above. glance: when they look at the bowl. notice: when they touch it. down: when they put the phone away;
   * 2.7 s later the bowl is in both hands. An earlier moment is before 0.
   */
  const poseOf = (t, { swipes = [], glance = 99, notice = 99, down = 99 }) => {
    let s
    if (t >= down) {
      const knots = [[0, 0.82], [0.64, 1.65], [0.9, 1.96], [1.58, 2.7], [1.78, 2.88], [2.68, 3.85], [6.4, 4.8]]
      const i = Math.max(1, knots.findIndex(([at]) => t - down <= at))
      const [[a, x], [b, y]] = t - down > 6.4 ? knots.slice(-2) : [knots[i - 1], knots[i]]
      s = putDown(mix(x, y, clamp((t - down - a) / (b - a))), t)
    } else {
      s = putDown(0, t)
      const sees = smooth((t - notice) / 0.3) * (1 - smooth((t - notice - 0.6) / 0.4))
      const looks = smooth((t - glance) / 0.2) * (1 - smooth((t - glance - 0.38) / 0.4))
      const nod = swipes.reduce((sum, [a, b]) => sum + Math.sin(Math.PI * fast((t - a) / (b - a))) * 0.9, 0)
      const lean = 9 * clamp(stateOf(swipes, t).cards / 7) * (1 - smooth((t - notice - 0.05) / 0.95))
      const angle = -86 + 0.2 * Math.sin(t * 2.5) + lean + 14 * sees + 4 * looks + 2.3 * nod
      s.shoulder = [190 + 102 * Math.cos(angle * RAD), 708 + 102 * Math.sin(angle * RAD)]
      s.head = [s.shoulder[0] + 44 * Math.cos((angle - 8) * RAD), s.shoulder[1] + 44 * Math.sin((angle - 8) * RAD)]
      s.phone = [270 + 31 * sees, 573 + 2 * nod + 8 * sees]
      s.angle = 7 - 4 * nod
      s.hand = onPhone(s, -5.5, 16)
      // the free hand comes up before a swipe and goes back to the table after the last one near it
      const up = Math.max(0, ...swipes.map(([a, b]) => smooth((t - a + 0.38) / 0.3) * (1 - smooth((t - b - 0.09) / 0.42))), ...swipes.slice(1).map(([a], i) => (a - swipes[i][1] < 2 && t > swipes[i][1] && t < a ? 1 : 0)))
      let tip = [-0.5, 9]
      for (const [a, b] of swipes) {
        if (t >= a && t <= b) tip = [-0.5, 9 - 20 * fast((t - a) / (b - a))]
        else if (t > b && t <= b + 0.34) tip = [-0.5 + 4 * Math.sin(Math.PI * smooth((t - b) / 0.34)), mix(-11, 9, smooth((t - b) / 0.34))]
      }
      s.tip = onPhone(s, ...tip)
      s.far = between(between(between([279, 620], s.tip, up), [280, 630], looks * 0.65), [280, 630], smooth((t - notice - 0.03) / 0.24) * (1 - smooth((t - notice - 0.52) / 0.42)))
      s.touches = up > 0.95 && swipes.some(([a, b]) => t >= a && t <= b)
    }
    s.farShoulder = [s.shoulder[0] - 3, s.shoulder[1] + 2]
    s.elbow = joint(s.shoulder, s.hand, 52, 58)
    s.farElbow = joint(s.farShoulder, s.far, 52, 58)
    return { ...s, ...stateOf(swipes, t), t }
  }
  const chair = (p) => {
    p.oval([140, 793, 273, 814], '#644f35', null, 0, 0.17)
    p.poly([[148, 620], [171, 616], [179, 722], [153, 727]], '#78836a', INK, 1.3)
    for (const x of [155, 163]) p.line([[x, 626], [x + 5, 713]], '#58694e', 0.9)
    p.poly([[153, 720], [246, 718], [255, 728], [158, 734]], '#84916f', INK, 1.25)
    p.poly([[157, 734], [166, 734], [161, 804], [153, 804]], '#726c50', INK, 1.2)
    p.poly([[244, 731], [253, 731], [258, 806], [250, 806]], '#726c50', INK, 1.2)
  }
  const table = (p, c) => {
    c.save()
    c.filter = `blur(${2.4 * U * scale}px)`
    p.oval([230, 829, 520, 863], '#12191b', null, 0, 0.3)
    c.restore()
    for (const [x, y] of [[276, 828], [480, 847]]) p.poly([[x, 655], [x + 12, 655], [x + 8, y], [x + 1, y]], '#51422f', '#252924', 1.3), p.line([[x + 3, 666], [x + 4, y - 5]], '#b78c59', 0.9, 0.7)
    p.poly([[236, 644], [509, 644], [503, 670], [240, 670]], '#715033', '#342c24', 1.2)
    p.poly([[242, 661], [504, 657], [503, 670], [243, 670]], '#352e25', null, 0, 0.66)
    p.poly([[236, 629], [484, 625], [511, 649], [240, 653]], '#cda36a', INK, 1.3)
    p.line([[243, 647], [502, 644]], '#e2bd82', 0.8, 0.65)
    for (const [x, y] of [[284, 638], [395, 631], [464, 643]]) p.path(`M ${x - 15} ${y} C ${x} ${y - 2} ${x + 9} ${y + 2} ${x + 24} ${y}`, { stroke: '#ab8151', width: 0.75, a: 0.55 })
    p.line([[241, 654], [505, 650]], '#ecc18a', 1, 0.5)
    p.oval([264, 634, 362, 651], '#876542', null, 0, 0.15)
    p.oval([266, 631, 359, 647], '#e4ddbf', INK, 0.9)
    p.oval([274, 633, 352, 644], '#f4ebd1', '#b6a68b', 0.6)
    p.poly([[385, 636], [414, 634], [424, 648], [394, 651]], '#e8dfbb', INK, 0.65)
    for (const x of [393, 402]) p.line([[x, 639], [x + 5, 647]], '#9f775a', 0.6, 0.5)
    p.line([[397, 636], [405, 647]], '#9b9b87', 1.7, 1, true)
    p.oval([394, 633, 399, 639], '#c2c1a4', INK, 0.5)
    p.line([[411, 635], [419, 646]], '#9b9b87', 1.5, 1, true)
    p.oval([428, 635, 480, 649], '#e9dfbd', INK, 0.7)
    p.path('M 436 642 C 435 628 451 624 464 631 C 472 636 469 643 465 644 L 437 645 Z', { fill: '#bd8652', stroke: INK, width: 0.8 })
    for (const x of [444, 454, 462]) p.line([[x, 632], [x - 3, 639]], '#e0b17a', 1.4, 1, true)
    p.poly([[452, 594], [475, 594], [472, 632], [455, 632]], '#d4d9c4', INK, 0.8, 0.8)
    p.poly([[456, 614], [472, 614], [470, 629], [458, 629]], '#9db7b2', null, 0, 0.8)
    p.line([[456, 597], [458, 609]], '#faf0ce', 1.6, 0.8)
    p.oval([452, 590, 475, 596], '#e4dfbf', INK, 0.65, 0.85)
  }
  /** The whole figure as one white shape, so that its soft edge has no seams. */
  const figure = (p, s) => {
    limb(p, [s.farShoulder, s.farElbow, s.far], [7.1, 7.1, 6.3])
    limb(p, [s.hip, [228, 708], [228, 788]], [10.1, 8.5, 7.6])
    limb(p, [s.hip, [248, 710], [248, 792]], [10.8, 9.1, 8])
    for (const [x, y] of [[228, 788], [248, 792]]) p.path(`M ${x - 7} ${y - 3} Q ${x + 3} ${y - 3} ${x + 7} ${y} Q ${x + 17} ${y + 1} ${x + 18} ${y + 7} Q ${x + 18} ${y + 9} ${x + 14} ${y + 9} L ${x - 7} ${y + 9} Q ${x - 11} ${y + 5} ${x - 7} ${y - 3}`, { fill: CORE })
    limb(p, [between(s.head, s.shoulder, 0.73), s.shoulder, s.hip], [8.8, 10.5, 10.8], 0.18)
    limb(p, [s.shoulder, s.elbow, s.hand], [7.8, 7.5, 6.7])
    const tilt = mix(3, -2, s.lift) * RAD
    const on = (a, b) => [s.head[0] + a * Math.cos(tilt) - b * Math.sin(tilt), s.head[1] + a * Math.sin(tilt) + b * Math.cos(tilt)]
    // a head that is not quite round, with a small bump at its side
    p.poly(Array.from({ length: 72 }, (_, i) => ((i *= Math.PI / 36), ((r) => on(Math.cos(i) * r, Math.sin(i) * r * 0.96))(33.5 * (1 + 0.016 * Math.sin(3 * i) + 0.012 * Math.cos(5 * i))))), CORE)
    const [x, y] = on(-33.5 * 0.92, 33.5 * 0.28)
    p.oval([x - 3.5, y - 4.5, x + 3.5, y + 4.5], CORE)
  }
  /** Lays what `paint` draws on the picture in one piece, with a warm soft light around it. */
  const inOne = (paint) => {
    const c = layer.getContext('2d')
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, layer.width, layer.height)
    const now = g.getTransform()
    c.setTransform(now)
    paint(c)
    g.save()
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.globalAlpha = 1
    const one = Math.abs(now.a) // pixels to one of the stage
    for (const [soft, strong] of [[9, 0.16], [3.5, 0.3]]) {
      Object.assign(g, { shadowColor: `rgba(255,248,229,${strong})`, shadowBlur: 2 * soft * one })
      g.drawImage(layer, 0, 0)
    }
    g.restore()
  }
  const phone = (p, s) => {
    const on = (pts) => pts.map((q) => onPhone(s, ...q))
    const body = [[7, -18, -90], [7, 18, 0], [-7, 18, 90], [-7, -18, 180]].flatMap(([x, y, a]) => Array.from({ length: 7 }, (_, i) => [x + 4 * Math.cos((a + i * 15) * RAD), y + 4 * Math.sin((a + i * 15) * RAD)]))
    if (s.down) p.oval([241, 641, 292, 647], '#715636', null, 0, 0.22)
    p.poly(on(body), s.flip > 0.5 ? '#343b39' : '#202c32', '#28302c', 1.05)
    const box = ([a, b, c, d], color) => p.poly(on([[a, b], [c, b], [c, d], [a, d]]), color)
    if (s.flip > 0.51) return box([-8, -17, -3, -12], '#202a2b'), box([-6.5, -15.5, -4.7, -13.7], '#7d8d84')
    if (s.flip >= 0.49) return
    box([-7, -16, 7, 14], '#213544')
    const way = s.cards * 15
    for (let i = Math.floor(s.cards) - 1; i < s.cards + 3; i++) {
      const y = -14 + i * 15 - way
      const [low, high] = [Math.max(-14, y), Math.min(13, y + 13)]
      if (high <= low) continue
      box([-6, low, 6, high], ['#b8d2d7', '#b68d73', '#8eb1aa', '#c8b989'][((i % 4) + 4) % 4])
      for (const [dy, w] of [[8, 9], [10, 6]]) if (y + dy >= -14 && y + dy + 1 <= 13) box([-4.5, y + dy, -4.5 + w, y + dy + 1], '#e9eee8')
    }
    if (s.touches) p.oval([s.tip[0] - 2.2, s.tip[1] - 2.2, s.tip[0] + 2.2, s.tip[1] + 2.2], WHITE)
  }
  const bowl = (p, s) => {
    const [x, y] = s.bowl
    if (s.lift < 1) p.oval([x - 32, y + 20, x + 32, y + 25], '#6d5739', null, 0, 0.13 * (1 - s.lift))
    p.path(`M ${x - 35} ${y} C ${x - 31} ${y + 14} ${x - 25} ${y + 22} ${x - 12} ${y + 24} L ${x + 13} ${y + 24} C ${x + 26} ${y + 21} ${x + 31} ${y + 14} ${x + 35} ${y}`, { fill: '#b6c1a1', stroke: INK, width: 0.95 })
    p.path(`M ${x - 29} ${y + 7} C ${x - 24} ${y + 17} ${x - 19} ${y + 20} ${x - 10} ${y + 21}`, { stroke: '#dbe1c0', width: 2, a: 0.65 })
    p.oval([x - 35, y - 8, x + 35, y + 8], '#dce1bd', INK, 1)
    p.oval([x - 29, y - 4.5, x + 29, y + 5], '#bf864b', '#9a784b', 0.65)
    for (const [dx, dy] of [[-15, -1], [4, 1], [17, 0], [-3, -2]]) p.oval([x + dx - 2, y + dy - 1, x + dx + 2, y + dy + 1], '#d7b272')
    for (const [dx, dy] of [[-9, 1], [10, -1], [20, 2]]) p.line([[x + dx - 2, y + dy], [x + dx + 2, y + dy + 1]], '#658354', 1.4, 1, true)
    if (s.heat > 0.01) [-12, 9].forEach((dx, i) => {
      const phase = (s.t + 9) * 2.1 + i * 1.3
      const sway = 2.2 * Math.sin(phase)
      p.path(`M ${x + dx} ${y - 11} C ${x + dx - 5 + sway} ${y - 20} ${x + dx + 8 + sway} ${y - 29} ${x + dx + 1} ${y - 39} C ${x + dx - 6} ${y - 46} ${x + dx + 2} ${y - 52} ${x + dx + 4} ${y - 57}`, { stroke: '#f9efcf', width: 1.6, a: (0.38 + 0.08 * Math.sin(phase)) * s.heat })
    })
  }
  /** Small strokes where something moves or touches. */
  const marks = (p, s, { swipes = [], notice = 99, down = 99 }) => {
    swipes.forEach(([a, b], i) => {
      const strong = hit(s.t, mix(a, b, 0.5), 0.35)
      if (!strong || s.flip > 0.4) return
      const drift = 5 * smooth((s.t - mix(a, b, 0.5) + 0.08) / 0.43)
      for (const [dx, dy] of [[16, 0], [22, 5]]) {
        const [q, r, u] = [onPhone(s, dx, -4 - drift + dy), onPhone(s, dx + 3, -11 - drift + dy), onPhone(s, dx + 2, -17 - drift + dy)]
        p.path(`M ${q.join(' ')} Q ${r.join(' ')} ${u.join(' ')}`, { stroke: i ? '#edc97b' : '#e9e6cf', width: 1.15, a: 0.65 * strong })
      }
    })
    const [felt, put] = [hit(s.t, notice + 0.27, 0.5), hit(s.t, down + 0.64, 0.25)]
    const [x, y] = s.bowl
    for (const sign of [-1, 1]) {
      if (felt) p.path(`M ${x + sign * 38} ${y + 3} Q ${x + sign * 46} ${y + 8} ${x + sign * 42} ${y + 18}`, { stroke: COLD, width: 1.4, a: 0.65 * felt })
      if (put) p.line([[s.phone[0] + sign * 29, s.phone[1] - 1], [s.phone[0] + sign * 35, s.phone[1] - 4]], '#e6d8b5', 1.25, 0.75 * put, true)
    }
  }

  // ---- words ----
  /** 'Just *one more.*' in pieces: those between stars have the accent. */
  const piecesOf = (row) => row.split('*').map((text, i) => ({ text, lit: i % 2 === 1 })).filter((v) => v.text)
  const font = (size) => `700 ${size}px 'Life Words'`
  const told = (t, p) => {
    const [w, h] = [p.w / U, p.h / U]
    const rows = p.text.split('\n').map(piecesOf)
    let size = p.size / U
    const wideOf = (row) => row.reduce((sum, v) => sum + g.measureText(v.text).width, 0)
    for (; size > 6; size *= 0.97) {
      g.font = font(size)
      if (rows.every((row) => wideOf(row) <= w)) break
    }
    const s = t - p.from
    const [enter, gone] = [p.stands ? 1 : smooth(s / 0.055), smooth((t - (p.to - (p.fades ?? 0.065))) / (p.fades ?? 0.065))]
    // it comes 2 percent too large and settles, and beats with what happens
    const beat = (p.beats ?? []).reduce((most, at) => Math.max(most, hit(t, at, 0.32)), 0)
    const large = (s < 0.08 && !p.stands ? mix(0.965, 1.022, smooth(s / 0.08)) : p.stands ? 1 : mix(1.022, 1, smooth((s - 0.08) / 0.11))) + 0.022 * beat
    const line = size * 1.17
    const one = Math.abs(g.getTransform().a) * large
    rows.forEach((row, i) => {
      g.save()
      g.translate(p.x / U + w / 2, p.y / U + h / 2 + (i - (rows.length - 1) / 2) * line + 2 * (1 - enter))
      g.scale(large, large)
      Object.assign(g, { font: font(size), textAlign: 'left', textBaseline: 'alphabetic', lineJoin: 'round' })
      const base = size * 0.36
      for (const layer of ['shade', 'light', 'ink']) {
        let x = -wideOf(row) / 2
        for (const v of row) {
          const color = v.lit ? p.accent : p.color
          g.globalAlpha = enter * (1 - gone) * (p.opacity ?? 1)
          if (layer === 'shade') Object.assign(g, { shadowColor: 'rgba(0,0,0,.72)', shadowBlur: size * 0.09 * one, shadowOffsetX: size * 0.018 * one, shadowOffsetY: size * 0.045 * one, fillStyle: color }), g.fillText(v.text, x, base)
          if (layer === 'light' && v.lit) Object.assign(g, { shadowColor: color, shadowBlur: size * 0.34 * one, shadowOffsetX: 0, shadowOffsetY: 0, fillStyle: color }), (g.globalAlpha *= 0.4), g.fillText(v.text, x, base)
          if (layer === 'ink') Object.assign(g, { shadowColor: 'transparent', strokeStyle: 'rgba(7,9,14,.96)', lineWidth: size * 0.04, fillStyle: color }), g.strokeText(v.text, x, base), g.fillText(v.text, x, base)
          x += g.measureText(v.text).width
        }
      }
      g.restore()
    })
  }

  // ---- what a Part can be ----
  /** A thing drawn on 0, 0 of its own plane, whose box there is x, y, w. */
  const thing = ([x, y, w], make) => (t, p) => {
    const zoom = p.w / U / w
    make(painter(g, p.x / U - x * zoom, p.y / U - y * zoom, zoom), t, p)
  }
  const KINDS = {
    room,
    window: thing([302, 292, 195], windowOf),
    picture: thing([54, 315, 97], picture),
    plant: thing([29, 684, 76], plant),
    sideboard: thing([780, 330, 145], sideboard),
    lamp: thing([450, 160, 69], lamp),
    /** A clock on the wall. `hour`: what it is at the start; `swipes` as at the table; each one is marked at its side. */
    clock: thing([72, 428, 55], (p, t, part) => {
      p.oval([72, 428, 127, 483], '#92724f', INK, 1.2)
      p.oval([77, 433, 122, 478], '#f3e8cb', INK, 0.8)
      for (let a = 0; a < 360; a += 30) {
        const [x, y] = [99.5 + 18 * Math.sin(a * RAD), 455.5 - 18 * Math.cos(a * RAD)]
        p.oval([x - 0.65, y - 0.65, x + 0.65, y + 0.65], '#74674f')
      }
      const { minutes } = stateOf(part.swipes, t)
      for (const [angle, long, width] of [[minutes * 6, 17, 1.05], [((part.hour ?? 19) + minutes / 60) * 30, 11, 1.7]]) p.line([[99.5, 455.5], [99.5 + long * Math.sin(angle * RAD), 455.5 - long * Math.cos(angle * RAD)]], '#3b372e', width, 1, true)
      for (const [a, b, m] of part.swipes ?? []) {
        const strong = m ? hit(t, mix(a, b, 0.5), 0.35) : 0
        if (!strong) continue
        const r = 32 + 8 * smooth((t - mix(a, b, 0.5) + 0.08) / 0.43)
        p.line(Array.from({ length: 17 }, (_, i) => ((i = (205 + i * 8.3) * RAD), [99.5 + r * Math.cos(i), 455.5 + r * Math.sin(i)])), '#8a6a35', 1.2, 0.6 * strong)
      }
    }),
    /** The light of the room: darker at its sides, on the floor and under the ceiling, not behind the glass. */
    shade: (t, p, parts) => {
      const [w, h] = [W / U, H / U]
      g.save()
      g.beginPath()
      g.rect(0, 0, w, h)
      if (parts.window) {
        const zoom = parts.window.w / U / 195
        g.rect(parts.window.x / U + 23 * zoom, parts.window.y / U + 22 * zoom, 150 * zoom, 187 * zoom)
      }
      g.clip('evenodd')
      const strong = shape === 'tall' ? { all: 0.06, side: 0.16, low: 0.19, from: 0.66 } : { all: 0.025, side: 0.075, low: 0.06, from: 0.7 }
      const paint = (light, stops) => {
        for (const [at, a] of stops) light.addColorStop(at, `rgba(${shape === 'tall' ? '22,29,33' : '45,39,29'},${a})`)
        g.fillStyle = light
        g.fillRect(0, 0, w, h)
      }
      g.globalAlpha = p.opacity ?? 1
      paint(g.createLinearGradient(0, 0, w, 0), Array.from({ length: 13 }, (_, i) => [i / 12, strong.all + strong.side * Math.abs(i / 6 - 1) ** 1.7]))
      paint(g.createLinearGradient(0, h * strong.from, 0, h), [[0, 0], [1, strong.low]])
      g.restore()
    },
    /** The figure at the table with its chair, phone and dinner. `swipes`, `glance`, `notice`, `down`: when it does what, see poseOf. */
    dinner: thing([140, 530, 375], (p, t, part) => {
      const s = poseOf(t, part)
      chair(p)
      table(p, g)
      const zoom = part.w / U / 375
      const [x, y] = [part.x / U - 140 * zoom, part.y / U - 530 * zoom]
      inOne((c) => figure(painter(c, x, y, zoom), s))
      phone(p, s)
      bowl(p, s)
      marks(p, s, part)
    }),
    /** A soft dark band at the top, for the words: it does not come nearer with the room. */
    top: (t, p) => {
      const light = g.createLinearGradient(0, p.y / U, 0, (p.y + p.h) / U)
      for (let i = 0; i <= 6; i++) light.addColorStop(i / 6, `rgba(45,39,29,${(0.36 * (1 - i / 6) ** 1.15).toFixed(3)})`)
      Object.assign(g, { globalAlpha: p.opacity ?? 1, fillStyle: light })
      g.fillRect(p.x / U, p.y / U, p.w / U, p.h / U)
    },
    told,
    /** The time and how warm it is, from the swipes. `hour` at the start, `unit`. */
    facts: (t, p) => {
      const s = stateOf(p.swipes, t)
      const zoom = p.w / U / 242
      const q = painter(g, p.x / U, p.y / U, zoom)
      const a = 1 - (p.fades ? smooth((t - p.to + p.fades) / p.fades) : 0)
      const color = s.degrees >= 52 ? GOLD : s.degrees >= 32 ? '#e89c6e' : COLD
      q.rect([0, 0, 242, 41], '#111d26', '#59636a', 0.7, 7, 0.92 * a)
      for (const [b, c, m] of p.swipes) {
        const beat = m ? hit(t, mix(b, c, 0.5), 0.42) : 0
        if (beat) q.rect([0, 0, 242, 41], null, s.degrees < 32 ? COLD : '#edc97b', 1.1, 7, 0.75 * beat * a)
      }
      q.line([[120, 7], [120, 33]], '#53616a', 0.7, 0.65 * a)
      const minutes = Math.floor(s.minutes + 1e-5)
      g.save()
      Object.assign(g, { font: font(p.size / U), textAlign: 'center', textBaseline: 'alphabetic', globalAlpha: a })
      const base = p.y / U + 18 * zoom + (p.size / U) * 0.35
      g.fillStyle = WHITE
      g.fillText(`${(p.hour ?? 19) + Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`, p.x / U + 60 * zoom, base)
      g.fillStyle = color
      g.fillText(`${Math.round(s.degrees)}${p.unit ?? '°C'}`, p.x / U + 180 * zoom, base)
      g.restore()
      q.line([[137, 35], [224, 35]], '#344652', 2, a)
      if (s.heat > 0.001) q.line([[137, 35], [137 + 87 * s.heat, 35]], color, 2, a)
    },
  }
  const STILL = ['told', 'facts', 'top'] // these do not come nearer
  const draw = (t, parts) => {
    const all = Object.values(parts)
    const view = all.find((p) => p.draw === 'view')
    for (const p of all) {
      if (!p.on || !KINDS[p.draw]) continue
      g.setTransform(scale * U, 0, 0, scale * U, 0, 0)
      g.save()
      g.globalAlpha = 1
      if (view && !STILL.includes(p.draw)) g.scale(W / view.w, W / view.w), g.translate(-view.x / U, -view.y / U)
      KINDS[p.draw](t, p, parts)
      g.restore()
    }
  }
  /** Shows ?t= when the page is opened by itself. */
  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)))
  }
  return { page, draw, still, WHITE, GOLD, RED, GREEN, COLD, ready: face.load() }
})()
