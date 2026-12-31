// What presses on the figure: lines of thought, a bubble, a letter, a stamp, a cage. MIT, see LICENSE.txt.
// Loaded after figure.js.
const things = (() => {
  const { a, hash, mix, clamp, out } = motion
  const [VIOLET, RED, INK] = ['#8a78d8', '#dc2c2a', '#0a0a0a']

  // ---- thoughts ----
  const threads = Array.from({ length: 170 }, (_, i) => {
    const h = (n) => hash(i * 9.7 + n)
    const near = i % 8 === 0
    const [x, y] = [-1500 + 4200 * h(1), -700 + 2400 * h(2)]
    const [l, q] = [h(8) > 0.35 ? 1700 + 1500 * h(3) : 600 + 700 * h(3), (h(4) - 0.5) * (h(8) > 0.35 ? 0.9 : 5)]
    const p = [[x, y]]
    let turn = q
    for (let j = 0; j < 3; j++) {
      const [px, py] = p.at(-1).slice(-2)
      const s = (l / 3) * (0.7 + 0.6 * h(20 + j))
      const bend = (h(30 + j) - 0.5) * (h(8) > 0.35 ? 0.7 : 3)
      p.push([px + s * 0.4 * Math.cos(turn), py + s * 0.4 * Math.sin(turn), px + s * 0.8 * Math.cos(turn + bend * 0.4), py + s * 0.8 * Math.sin(turn + bend * 0.4), px + s * Math.cos(turn + bend), py + s * Math.sin(turn + bend)])
      turn += bend * 1.5
    }
    return { p, near, deep: near ? 1.5 : 0.6 + 0.5 * h(5), w: near ? 20 : 4 + 9 * h(6) ** 2, from: h(7) }
  })
  /** The tangle. x: how far the look has moved over it, zoom, much: 0 to 1 how many are left, free: [x, y, radius] a place they keep away from. */
  const tangle = (t, x, zoom, much, free) => {
    for (const { p, near, deep, w, from } of threads) {
      if (from > much) continue
      a.at(960, 540, zoom, 0, () => a.at(-960 - x * deep, -540 + 12 * Math.sin(t * 0.8 + from * 9), 1, 0, () => {
        if (near) for (const [k, s] of [[1.5, 0.16], [1.2, 0.3], [0.8, 0.5]]) a.see(s, () => a.l(p, w * k * 1.4, VIOLET))
        else { a.see(0.18, () => a.l(p, w + 9, VIOLET)); a.l(p, w, VIOLET) }
      }))
    }
    if (free) a.o(...free, free[2], '#000')
  }
  /** A thought: a white circle with a violet rim and three small ones that lead away. inside(): what is thought. */
  const bubble = (x, y, r, inside, d = 1) => {
    for (const [k, w] of [[1.1, 0.1], [1.05, 0.2]]) a.see(w, () => a.o(x, y, r * k, r * k, VIOLET))
    const s = new Path2D()
    s.arc(x, y, r, 0, 7)
    a.draw(s, '#fff', 14 * Math.sqrt(r / 370), VIOLET)
    a.clip(s, () => a.at(x, y, r / 370, 0, inside))
    for (const [dx, dy, q] of [[376, -278, 52], [496, -276, 33], [576, -246, 18]]) a.o(x + (d * dx * r) / 370, y + (dy * r) / 370, (q * r) / 370, (q * r) / 370, '#fff', 9 * Math.sqrt(r / 370), VIOLET)
  }
  const CRACKS = [[[-30, 0], [-90, 26], [-130, 20], [-190, 56], [-236, 48]], [[20, 6], [70, 34], [60, 66], [120, 90], [140, 150]], [[-10, 10], [-50, 50], [-36, 90], [-84, 130]], [[30, -4], [100, -10], [150, 14], [230, 2], [300, 22]], [[10, 12], [10, 60], [34, 96], [26, 140]], [[-40, -6], [-120, -14], [-170, 0], [-260, -22], [-330, -6]], [[60, -14], [120, -36], [200, -40], [250, -66]], [[-60, -12], [-130, -40], [-200, -50]]]
  /** The floor breaks: k 0 to 1. */
  const cracks = (x, y, k) => {
    CRACKS.forEach((c, i) => {
      const far = clamp(k * 1.5 - i * 0.06) * (c.length - 1)
      const p = c.slice(0, Math.floor(far) + 1)
      if (far < c.length - 1 && far > 0) p.push(mix(c[Math.floor(far)], c[Math.floor(far) + 1], far % 1))
      if (p.length < 2) return
      p.forEach((q, j) => { if (j) a.l([[x + p[j - 1][0], y + p[j - 1][1]], [x + q[0], y + q[1]]], Math.max(3, 17 - j * 4.4), j < 2 ? '#3d3d3d' : '#555') })
    })
  }
  const stones = (x, y, t) => {
    if (t < 0 || t > 0.9) return
    for (let i = 0; i < 26; i++) {
      const [v, q, z] = [180 + 420 * hash(i), -Math.PI * (0.1 + 0.8 * hash(i + 40)), 5 + 15 * hash(i + 80)]
      a.at(x + v * Math.cos(q) * t, y + v * 1.3 * Math.sin(q) * t + 900 * t * t, 1, i + t * 8, () => a.f([[-z, -z * 0.6], [z * 0.7, -z], [z, z * 0.4], [-z * 0.3, z * 0.8]], i % 3 ? '#4a4a4a' : '#8a8a8a'))
    }
  }

  // ---- what comes in the post ----
  const letter = (x, y) => a.at(x, y, 1, 0, () => {
    a.b(-246, -156, 492, 312, '#dcdcdc', 5, INK, 3)
    a.f([[-246, 156], [-36, -8], [36, -8], [246, 156]], '#d0d0d0', 4, INK)
    a.f([[-244, -154], [244, -154], [30, 22], [0, 40, -30, 22]], '#f6f6f6', 4, INK)
  })
  /** One rough stroke of a cross, k 0 to 1. */
  const slash = (x1, y1, x2, y2, k, w = 62) => {
    if (k <= 0) return
    const n = 7
    for (let i = 0; i < n; i++) {
      const o = (i / (n - 1) - 0.5) * w * 0.82
      const l = Math.hypot(x2 - x1, y2 - y1)
      const [nx, ny, dx, dy] = [-(y2 - y1) / l, (x2 - x1) / l, (x2 - x1) / l, (y2 - y1) / l]
      const [s, z] = [(hash(i + x1) - 0.5) * 44, (hash(i + x2) - 0.5) * 44]
      const far = l * k + z * k
      a.l([[x1 + nx * o + dx * s, y1 + ny * o + dy * s], [x1 + nx * o + dx * far, y1 + ny * o + dy * far]], w / n + 7, i % 3 ? RED : '#d02422')
    }
  }
  const cross = (x, y, k, w = 170, h = 184) => { slash(x - w, y - h, x + w, y + h, clamp(k * 2)); slash(x + w, y - h, x - w, y + h, clamp(k * 2 - 1)) }
  const pages = () => {
    a.f([[1610, 846], [1636, 884], [1990, 730], [1990, 640], [1600, 700]], '#b9b9b9', 5, INK)
    a.f([[1262, 580], [1592, 434], [1990, 660], [1566, 860]], '#f8f8f8', 5, INK)
    for (let i = 0; i < 9; i++) for (const [f, z] of hash(i) > 0.5 ? [[0.06, 0.88]] : [[0.06, 0.4 + 0.2 * hash(i + 3)], [0.66, 0.92]]) {
      const [p, q] = [mix([1330, 584], [1590, 806], i / 9), mix([1590, 470], [1900, 668], i / 9)]
      a.l([mix(p, q, f), mix(p, q, z)], 6, '#8f8f8f')
    }
  }
  /** A red fist with a stamp. y: 0 is up, 1 is on the paper. */
  const stamp = (k) => a.at(1602, 340 + 182 * k, 1, 0.06 * (1 - k), () => {
    // the stamp
    a.f([[-156, 0], [-154, 56], [0, 104, 148, 58], [150, 0]], '#2a2a2c', 6, INK)
    for (let i = 0; i < 13; i++) a.l([[-140 + i * 23, 66 + 14 * Math.sin((i / 12) * Math.PI)], [-134 + i * 23, 80 + 14 * Math.sin((i / 12) * Math.PI)]], 9, '#4a4a4e')
    a.o(0, 0, 153, 47, '#47474b', 6, INK)
    a.f([[-34, -8], [-26, -120], [-34, -290], [64, -290], [54, -120], [54, -4], [10, 12, -34, -8]], '#6d3327', 6, INK)
    a.l([[-6, -20], [2, -130], [-4, -280]], 12, '#8a4a38')
    // the fist
    a.f([[60, -238], [150, -268, 212, -196], [420, -130], [420, 40], [220, 10], [120, 24, 60, -44]], '#e2312f', 6, INK)
    a.f([[40, -52], [120, 14, 220, 10], [420, 40], [420, 4], [210, -36], [110, -46, 74, -96]], '#b51f22')
    for (let i = 0; i < 4; i++) a.b(-92 + 6 * i, -262 + 58 * i, 128 - 6 * i, 56, '#e2312f', 6, INK, 26)
    for (let i = 0; i < 4; i++) a.l([[-72 + 6 * i, -248 + 58 * i], [-30 + 6 * i, -252 + 58 * i]], 6, '#ff6a60')
    a.f([[36, -86], [24, -190, 96, -236], [170, -250, 190, -196], [150, -150, 116, -150], [98, -110, 80, -74], [52, -56, 36, -86]], '#e2312f', 6, INK)
  })

  // ---- the cage ----
  const [CX, CY] = [960, 536]
  /** shut 0 to 1: its two halves come together; press 0 to 1: it is drawn in; burst 0 to 1: it breaks open. layer: 'back' or 'front' of the figure. */
  const cage = (shut, press, burst, layer) => {
    const move = (x, y) => {
      const mid = Math.exp(-(((y - CY) / 230) ** 2))
      const [dx, dy] = [x - CX, y - CY]
      const k = (1 - 0.68 * press * mid * Math.exp(-((dx / 420) ** 2))) * (1 + burst * (0.75 + 1.3 * mid))
      return [CX + dx * k, CY + dy * (1 + 0.2 * press + 1.1 * burst)]
    }
    const bar = (x1, y1, x2, y2, w, c, n = 6) => {
      const side = (x1 + x2) / 2 < CX ? -1 : 1
      const off = side * 900 * (1 - shut)
      const p = Array.from({ length: n + 1 }, (_, i) => { const q = move(...mix([x1, y1], [x2, y2], i / n)); return [q[0] + off, q[1]] })
      a.l(p, w * (1 + burst * 0.8) + 5, '#5d0f10')
      a.l(p, w * (1 + burst * 0.8), c)
      if (w > 13) a.at(-w * 0.2, -w * 0.12, 1, 0, () => a.l(p, w * 0.22, '#e2504a'))
    }
    const across = (y, w, c, x1, x2) => { bar(x1, y, CX - 1, y, w, c, 5); bar(x2, y, CX + 1, y, w, c, 5) }
    if (layer === 'back') {
      if (burst < 0.3) for (let i = 0; i < 9; i++) bar(690 + i * 67, 268, 690 + i * 67, 830, 9, '#7a1618')
      if (burst < 0.3) for (const y of [268, 388, 700, 830]) across(y, 10, '#7a1618', 660, 1260)
      for (const d of [-1, 1]) {
        for (let i = 1; i < 5; i++) { const q = i / 5; bar(CX + d * (490 - 200 * q), 150 + 120 * q, CX + d * (490 - 200 * q), 930 - 100 * q, 14 - 5 * q, '#8e1b1d') }
        for (const [y, z] of [[140, 268], [300, 388], [780, 700], [940, 830]]) bar(CX + d * 496, y, CX + d * 296, z, 14, '#8e1b1d')
      }
      return
    }
    for (let i = 0; i < 11; i++) if (burst < 0.3 || i < 3 || i > 7) bar(472 + i * 97.6, 136, 472 + i * 97.6, 944, 20, '#c3292b')
    for (const [y, w] of [[136, 26], [300, 22], [780, 22], [944, 28]]) if (burst < 0.3) across(y, w, '#cc2d2e', 454, 1466)
    if (burst < 0.3) {
      for (const [x1, y1, x2, y2] of [[796, 176, 796, 914], [1130, 176, 1130, 914], [796, 176, 1130, 176], [796, 914, 1130, 914]]) bar(x1, y1, x2, y2, 15, '#d23031')
      const [lx, ly] = move(808, 554)
      a.at(lx - 900 * (1 - shut), ly, [1 - 0.35 * press, 1], 0, () => {
        a.b(-76, -82, 152, 164, '#c3292b', 6, '#5d0f10', 6)
        a.b(-66, -72, 132, 12, '#dc4a45')
        for (const [x, y] of [[-60, -64], [60, -64], [-60, 64], [60, 64]]) a.o(x, y, 6, 6, '#7a1618')
        a.o(16, -14, 17, 19, INK)
        a.f([[8, 0], [24, 0], [32, 46], [0, 46]], INK)
      })
    } else for (let i = 0; i < 34; i++) {
      // broken bars that fly out past us
      const q = i * 2.4 + 0.2
      const [r, l] = [(330 + 480 * out(burst, 0.1, 1.2)) * (0.75 + 0.8 * (i / 34)), 180 + 520 * (i / 34) * (0.6 + hash(i + 9))]
      a.at(CX + r * Math.cos(q) * 1.25, CY + r * Math.sin(q) * 0.8, 1, q + 0.8 * hash(i + 4) + burst, () => { a.l([[-l / 2, 0], [0, 30 * hash(i)], [l / 2, 0]], 14 + i, '#5d0f10'); a.l([[-l / 2, 0], [0, 30 * hash(i)], [l / 2, 0]], 9 + i, i % 2 ? '#c3292b' : '#a82224') })
    }
  }
  const sweat = (x, y, t) => { for (let i = 0; i < 6; i++) { const q = -Math.PI * (0.12 + 0.15 * i); const r = 106 + 8 * Math.sin(t * 16 + i * 2); a.l([[x + r * Math.cos(q), y + r * Math.sin(q)], [x + (r + 16) * Math.cos(q), y + (r + 16) * Math.sin(q)]], 5, '#fff') } }
  return { VIOLET, RED, tangle, bubble, cracks, stones, letter, slash, cross, pages, stamp, cage, sweat }
})()
