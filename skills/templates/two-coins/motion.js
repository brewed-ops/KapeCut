// The motion helper of this Style: a small story about how people decide, at a counter, in the light of a window. Carried over from
// the mind games look of Stickman Video Director (MIT, see LICENSE.txt), as Parts of a KapeCut Scene. A Scene loads kc-parts.js,
// cast.js, then this file.
//
// All places are on a stage: 960 by 540 in 16:9, 540 by 960 in 9:16, 720 by 720 in 1:1. at() turns them into the pixels of a Part.
//
//   const { at } = motion.page()
//   window.renderAt = kcParts([{ id: 'nico', lane: 'layout', draw: 'person', label: 'Nico', from: 0, ...at([...], [...], [...]) }], motion.draw)
//
// motion.draw draws every Part by its `draw`, in the order of the list. Everything comes from t alone.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Two Coins', `url("${new URL('fonts/poppins-bold.woff2', here).href}")`, { weight: '700' })
  document.fonts.add(face)
  const { studio, actor, K: INK, sin, cos, abs, mix, clamp, ease, noise } = castOf
  const CREAM = '#fff3d9'
  const GOLD = '#ffcc61'

  /** The value of [[second, value], ...] at s: words and yes or no change at once, numbers go smoothly from one to the next. */
  const course = (list, s, none) => {
    if (!Array.isArray(list)) return list ?? none
    const next = list.findIndex(([at]) => at > s)
    if (next === 0) return list[0][1]
    if (next < 0) return list.at(-1)[1]
    const [[a, v], [b, w]] = [list[next - 1], list[next]]
    return typeof v === 'number' ? mix(v, w, ease(a, b, s)) : v
  }

  let d, g, W, H, w, h, K, S, shape
  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    const scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    shape = H > W * 1.2 ? 'tall' : W > H * 1.2 ? 'wide' : 'square'
    K = W / { wide: 960, tall: 540, square: 720 }[shape] // pixels of the film to one of the stage
    ;[w, h] = [W / K, H / K]
    S = K * scale
    d = studio(c, S)
    g = d.g
    /** The box of a Part from three places on the stage, one for each format: [x, y, w, h], and the size of the letters for words. */
    const at = (wide, tall, square) => {
      const [x, y, w, h, size] = { wide, tall, square }[shape]
      return { x: x * K, y: y * K, w: w * K, h: h * K, ...(size && { size: size * K }) }
    }
    /** One of three values, for each format. */
    const pick = (wide, tall, square) => ({ wide, tall, square })[shape]
    const all = () => at([0, 0, 960, 540], [0, 0, 540, 960], [0, 0, 720, 720])
    /** Where the told words stand: at the foot, in 9:16 above the picture, clear of what an app lays over it. */
    const told = () => at([130, 466, 700, 44, 27], [66, 150, 408, 84, 33], [60, 640, 600, 50, 31])
    return { at, pick, all, told, shape }
  }
  const box = (p) => [p.x / K, p.y / K, p.w / K, p.h / K]

  // ---- the figure ----
  /** How far the hand is out at s: it goes to its `grip` for each of `drops` (the second something falls from it) and comes back. */
  const outAt = (p, s) => {
    const drop = (p.drops ?? []).find((end) => s > end - 0.73 && s < end + 0.44)
    return Math.max(drop === undefined ? 0 : ease(drop - 0.7, drop - 0.36, s) * (1 - ease(drop - 0.22, drop + 0.41, s)), course(p.reach, s, 0))
  }
  /** Where a figure is: the middle of its head, its size, its right hand, all on the stage. */
  const placeOf = (t, p) => {
    const [x, y, wide] = box(p)
    const s = wide / 120
    const cx = x + wide / 2 + (p.sways ?? 0) * sin(1.7 * t)
    const cy = y + 60 * s + 2.8 * s * sin(3 * t) * (p.calm ?? 1)
    const k = outAt(p, t - p.from)
    const [tx, ty] = p.grip ?? [cx + 110 * s, cy + 70 * s]
    return { x: cx, y: cy, s, hand: [mix(cx + 47 * s, tx, k), mix(cy + 105 * s, ty, k)] }
  }
  const person = (t, p) => {
    const s = t - p.from
    const o = placeOf(t, p)
    const arm = p.arm ? course(p.arm, s) : null
    actor(d, {
      x: o.x, y: o.y, s: o.s, cel: true, frontArm: 'R', armL: p.back ? null : [-49, 142, -14],
      armR: p.back ? null : arm ?? [(o.hand[0] - o.x) / o.s, (o.hand[1] - o.y) / o.s, 11, 1],
      turn: course(p.turn, s, 0.39), down: course(p.down, s, 0.42), gaze: course(p.gaze, s, 0.52),
      tilt: 0.06 * sin(t * 3) * (p.calm ?? 1) + course(p.tilt, s, 0),
      brow: course(p.brow, s, 0.19), lid: course(p.lid, s, 0), mouth: course(p.mouth, s, 'smile'),
      blink: Math.max(0, cos((t + (p.own ?? 0.3)) * 2.72)) ** 95,
      style: p.hairstyle ?? 'part', skin: p.skin ?? '#ffd7b2', hair: p.hair ?? '#423025', cloth: p.color ?? '#bd7f33', outfit: p.outfit ?? 'tee',
      glasses: p.glasses, rear: p.back, legs: p.legs, step: p.walks ? sin(t * 7) * 0.5 : 0, trim: p.trim, tie: p.tie, moustache: p.moustache,
    })
  }

  // ---- things ----
  const coin = (x, y, k) => d.at(x, y, 0, 1, () => {
    d.O(0, 0, 25, 4 + 14 * k, '#b5742b', '#573320', 2)
    d.O(-1, -4, 25, 4 + 14 * k, GOLD, '#74451d', 1.6)
    d.L([-12, -5, 11, -6], '#fff4bf', 2)
    d.glow(-8, -9, 22, '#ffe6996e')
  })
  const SPOTS = [[-33, -12], [29, -14], [-1, -25], [-30, -34], [27, -37], [0, -47]] // where the coins lie in the jar

  const KINDS = {
    wall: (t, p) => {
      const [x, y, w, h] = box(p)
      d.R(x - 60, y - 60, w + 120, h + 120, d.grad(0, y, 0, y + h, '#221d22', '#925741', '#161319'), null)
    },
    /** A tall window with houses outside. `day`: 0 for the morning to 1 for noon. Figures with `outside: true` walk behind it. */
    window: (t, p, parts) => {
      const [x, y, w, h] = box(p)
      const day = course(p.day, t - p.from, 0)
      const blue = d.g.createLinearGradient(0, y, 0, y + h)
      blue.addColorStop(0, tone('#4a6a82', '#799fa8', day))
      blue.addColorStop(1, '#ffde94')
      d.clip(x, y, w, h, () => {
        d.R(x, y, w, h, blue, null)
        const n = Math.ceil(w / 43) + 1
        for (let i = 0; i < n; i++) {
          const [a, b] = [x - 40 + i * 43, y + h * 0.4 + noise(i) * h * 0.31]
          d.R(a, b, 43, h, tone('#a37e60', '#e5aa6c', day), null)
          for (let j = 0; j < 9; j++) d.R(a + 8, b + j * 30 + 8, 19, 15, '#6e5046a0', null)
        }
        for (const q of Object.values(parts)) if (q.on && q.outside) d.fade(0.92, () => person(t, q))
        if (Object.values(parts).some((q) => q.on && q.outside)) d.R(x, y, w, h, '#6b5a5a55', null)
        const bars = Math.round(w / 137)
        for (let i = 1; i < bars; i++) d.R(x + (i * w) / bars - 6, y - 10, 12, h + 20, '#2f2227', null)
        d.R(x, y + h * 0.27, w, 13, '#40272a', null)
      })
      d.R(x, y, w, h, null, '#452b29', 12)
      d.glow(x + w * 0.46, y + h * 0.4, w * 0.9, '#ffd78868')
    },
    /** A dark board with a word in chalk and lines nobody has to read. */
    board: (t, p) => {
      const [x, y, w, h] = box(p)
      const k = w / 246
      d.at(x, y, 0, k, () => {
        d.R(0, 0, 246, h / k, '#273632', '#c3875d', 6, 7)
        d.txt(p.text, 120, 52, 31, '#f7d69f')
        for (let j = 0; j < Math.floor((h / k - 100) / 32); j++) {
          const b = 105 + j * 32
          d.L([30, b, 78 + noise(j) * 48, b], '#e8d59c', 4)
          d.L([180, b, 206, b], '#e8d59c', 4)
        }
      })
    },
    person: (t, p) => {
      if (!p.outside) person(t, p)
    },
    /** The counter: the upper side of its box is its edge. It hides the foot of who stands behind it. */
    counter: (t, p) => {
      const [x, y, w, h] = box(p)
      d.R(x - 60, y, w + 120, h + 80, d.grad(0, y, 0, y + Math.max(h, 190), '#eda96b', '#7e4437', '#291b23'), null)
      for (let j = 0; j < 18; j++) d.L([x + noise(j) * w * 0.9 - w * 0.25, y + 3 + j * 7, x + noise(j) * w * 0.9 + w * 0.27, y + 3 + j * 7], '#5e30293d', 2)
      d.glow(x + (p.light ?? w * 0.6), y + 39, w * 0.38, '#ffca696e', 0.36)
    },
    /** A cup of coffee on its saucer, 198 wide. */
    cup: (t, p) => {
      const [x, y, w] = box(p)
      const k = w / 198
      d.at(x + w / 2, y + 48 * k, 0, k, () => {
        d.O(0, 54, 99, 18, '#44232466', null), d.O(0, 45, 88, 14, '#eacaa0')
        d.O(56, -1, 29, 29, '#fff4d9'), d.O(56, -1, 15, 14, '#9c5f3d')
        d.P('M-56 -35 Q-54 43 -26 45 H26 Q56 42 56 -35Z', d.grad(-52, 0, 50, 0, '#edc094', '#fff9da', '#b97d53'))
        d.O(0, -35, 56, 13, '#ffeaca'), d.O(0, -32, 50, 9, '#613320')
        for (let j = 0; j < 3; j++) {
          const e = (t * 0.48 + j / 3) % 1
          d.fade(0.44 * (1 - e) * Math.min(1, e * 5), () => d.P(`M-10 ${-60 - 89 * e} q28 -19 6 -39 t-2 -29`, null, '#fff9d5', 3))
        }
      })
    },
    /** A glass jar, 158 wide. `coins`: [[second it lands, id of who drops it], ...], seconds before 0 for what is in it already.
     *  `lands`: the second the jar itself is put down. */
    jar: (t, p, parts) => {
      const [x, y, w, h] = box(p)
      const k = w / 158
      const s = t - p.from
      const [cx, cy] = [x + w / 2, y + h - 16 * k]
      const up = p.lands ? 46 * (1 - ease(p.lands - 0.4, p.lands, s)) : 0
      const at = (f) => d.at(cx, cy - up, 0, k, f)
      d.at(cx, cy, 0, k, () => d.O(0, 11, 111, 19, up > 1 ? '#30172340' : '#30172370', null))
      at(() => {
        d.R(-79, -111, 158, 127, '#e8ffff36', '#382525', 2, 18)
        d.O(0, 1, 72, 11, '#63351840', '#55382e', 2)
        d.O(0, -112, 76, 10, '#47212b60', '#ffe7ad', 3)
      })
      for (const [i, [end, who]] of (p.coins ?? []).entries()) {
        if (s < end - 0.59) continue
        const f = ease(end - 0.28, end, s)
        const [a, b] = [cx + SPOTS[i % 6][0] * k, cy + SPOTS[i % 6][1] * k]
        const hand = parts[who]?.on ? placeOf(t, parts[who]).hand : [a, b]
        const hop = s > end ? abs(sin((s - end) * 23)) * 14 * Math.exp(-11 * (s - end)) : 0
        d.at(mix(hand[0], a, f), mix(hand[1], b, f) - hop, 0, k, () => coin(0, 0, f < 1 ? 0.68 : 0.13))
      }
      at(() => {
        d.txt(p.text, 0, -42, 25, '#fff3c8')
        d.R(-74, -103, 148, 114, d.grad(-76, 0, 72, 0, '#fff8de62', '#fffffa06', '#fffeee21'), null, 0, 12)
        d.L([-67, -89, -67, -30], '#fff5dca0', 5)
        d.L([64, -69, 64, -24], '#fff0dd8a', 2)
      })
    },
    /** Words: rows cut by meaning, a soft dark edge. */
    told: (t, p) => {
      const [x, y, w, h] = box(p)
      let size = p.size / K
      let rows
      for (; ; size *= 0.96) {
        g.font = `700 ${size}px 'Two Coins'`
        const wide = (row) => g.measureText(row).width
        rows = p.text.split('\n')
        if (shape !== 'tall') rows = [rows.join(' ')]
        rows = rows.flatMap((given) => {
          const rows = ['']
          for (const word of given.split(/\s+/).filter(Boolean)) {
            const longer = rows.at(-1) ? `${rows.at(-1)} ${word}` : word
            if (rows.at(-1) && wide(longer) > w) rows.push(word)
            else rows[rows.length - 1] = longer
          }
          return rows
        })
        if (size < 8 || (rows.length * size * 1.25 <= h * 1.05 && rows.every((r) => wide(r) <= w))) break
      }
      Object.assign(g, { textAlign: 'center', textBaseline: 'alphabetic', lineJoin: 'round' })
      rows.forEach((row, i) => {
        const b = y + (h - rows.length * size * 1.25) / 2 + size * (0.96 + i * 1.25)
        g.strokeStyle = '#1a1018'
        g.lineWidth = size * 0.17
        g.strokeText(row, x + w / 2, b)
        g.fillStyle = p.color
        g.fillText(row, x + w / 2, b)
      })
    },
    /** Darker corners. */
    shade: () => d.R(0, 0, w, h, d.spot(w * 0.5, h * 0.45, Math.hypot(w, h) * 0.56, '#10091c00', '#13091a0c', '#15091c9e'), null),
  }
  const tone = (a, b, k) => {
    const [x, y] = [a, b].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
    return `#${x.map((v, i) => Math.round(mix(v, y[i], k)).toString(16).padStart(2, '0')).join('')}`
  }

  // ---- the picture ----
  const draw = (t, parts) => {
    d.begin()
    g.fillStyle = '#21141c'
    g.fillRect(0, 0, w, h)
    // what one sees: `shots` of the Part `view`: [[second, times larger, x, y], ...], cut hard; it comes a little nearer all the time
    const view = Object.values(parts).find((p) => p.on && p.draw === 'view')
    const near = () => {
      if (!view) return
      const s = t - view.from
      const [from, z, x, y] = view.shots.filter(([a]) => a <= s).at(-1) ?? view.shots[0]
      const k = z * (1 + 0.016 * Math.min(2.5, s - from))
      g.translate(w / 2, h / 2), g.scale(k, k)
      // never past the edge of the room
      const [a, b] = [w / 2 / k, h / 2 / k]
      g.translate(-clamp((x - a) / Math.max(1e-6, w - 2 * a)) * (w - 2 * a) - a, -clamp((y - b) / Math.max(1e-6, h - 2 * b)) * (h - 2 * b) - b)
    }
    for (const p of Object.values(parts)) {
      if (!p.on || !KINDS[p.draw]) continue
      g.save()
      if (p.draw !== 'told' && p.draw !== 'shade') near()
      g.globalAlpha = p.opacity ?? 1
      KINDS[p.draw](t, p, parts)
      g.restore()
    }
  }
  /** Shows ?t= when the page is opened by itself. */
  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)))
  }
  return { page, draw, still, INK, CREAM, GOLD, ready: face.load() }
})()
