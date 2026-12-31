// The station: a hall, a platform, pillars, a train, and what is behind the train. MIT, see LICENSE.txt.
// Loaded after figure.js. The look goes along with the walker: scroll says how far it has come.
const station = (() => {
  const { a, hash, poly, once } = motion
  const INK = '#1f2c44'
  const each = (scroll, step, from, to, draw) => { for (let i = Math.floor((scroll + from) / step); i <= Math.ceil((scroll + to) / step); i++) draw(i * step - scroll, i) }

  const hall = (scroll) => {
    a.b(-800, -1200, 3600, 1600, a.grad(0, -700, 0, 260, '#567b7c', '#6a8f8d', '#7ba09b'))
    a.f([[-800, 210], [300, 150, 900, 260], [1500, 180, 2800, 230], [2800, 420], [-800, 420]], '#71968f55')
    each(scroll * 0.6, 560, -500, 2500, (x, i) => {
      const s = i % 2 ? 1 : -1
      a.l([[x, 122], [x + 40 * s, -20, x + 250 * s, -90]], 3, INK)
      a.l([[x + 26 * s, 122], [x + 66 * s, 0, x + 262 * s, -66]], 3, INK)
      a.l([[x + 250 * s, -90], [x + 700 * s, -280]], 3, INK)
      a.l([[x + 160, 122], [x + 156, -700]], 2.4, '#33515a')
      a.l([[x + 210, 122], [x + 214, -700]], 2.4, '#33515a')
    })
    // beams far up, only 9:16 sees them
    for (const y of [-300, -620]) { a.b(-800, y, 3600, 30, '#5b8082', 3.4, INK); each(scroll * 0.5, 700, -500, 2400, (x) => { a.b(x, y + 24, 230, 13, '#efeccb', 3, INK, 4); a.see(0.2, () => a.f([[x, y + 37], [x + 230, y + 37], [x + 330, y + 250], [x - 100, y + 250]], '#efeccb')) }) }
    each(scroll * 0.75, 340, -300, 2200, (x) => { a.b(x, 146, 44, 96, '#5c7c86', 3.4, INK); a.b(x - 8, 146, 60, 30, '#54737f', 3.4, INK) })
    a.b(-800, 120, 3600, 27, '#5e8385', 3.4, INK)
    each(scroll * 0.75, 830, -500, 2200, (x) => a.b(x, 140, 210, 13, '#f1edcf', 3, INK, 5))
  }
  /** The other platform, in warm light: only there when the train is gone. */
  const beyond = (scroll) => {
    a.b(-800, 236, 3600, 520, a.grad(-100, 0, 1500, 0, '#e0cf9e', '#dfd2a6', '#c5c6a2', '#9db5a4'))
    a.f([[-800, 236], [1500, 236], [900, 330, -800, 300]], '#cfc296')
    each(scroll * 0.8, 230, -300, 2200, (x, i) => a.b(x + 90 * hash(i), 330 + 190 * hash(i + 5), 56, 18, null, 2.6, '#8a8463'))
    each(scroll * 0.8, 470, -500, 2200, (x, i) => {
      a.b(x, 170, 44, 440, a.grad(x, 0, x + 44, 0, '#94876d', '#7f7762'), 3.4, '#4b4a48')
      a.b(x - 10, 596, 64, 20, '#8a7f67', 3.4, '#4b4a48')
      if (i % 2) { a.b(x + 130, 500, 200, 62, '#8d8a70', 3.4, '#4b4a48', 4); a.l([[x + 130, 536], [x + 330, 536]], 3, '#4b4a48'); for (const u of [150, 306]) a.l([[x + u, 562], [x + u, 606]], 7, '#4b4a48') }
      else { a.b(x + 140, 320, 150, 170, '#a3b2a0', 4, '#4b4a48', 3); a.l([[x + 170, 470], [x + 230, 340]], 5, '#c6cdb7'); a.b(x + 100, 200, 260, 74, '#75877f', 4, '#4b4a48', 3); a.b(x + 122, 218, 38, 38, null, 6, '#d5d8c3'); for (const [v, w] of [[222, 150], [246, 104]]) a.l([[x + 184, v], [x + 184 + w, v]], 7, '#d5d8c3') }
    })
    a.b(-800, 612, 3600, 60, '#b9b592', 3.4, '#4b4a48')
    a.b(-800, 640, 3600, 32, '#a3a588')
    a.b(-800, 672, 3600, 90, a.grad(-100, 0, 1500, 0, '#5b5a52', '#4a5557', '#33484f'))
    a.l([[-800, 724], [2800, 724]], 5, '#2c3a43')
  }

  const pane = (x, y, w, h, bar) => {
    const s = new Path2D()
    s.roundRect(x, y, w, h, 14)
    a.draw(s, '#8fc4c0')
    a.clip(s, () => { for (const [u, v] of [[0.18, 0.16], [0.5, 0.07]]) a.f([[x + w * u + 60, y], [x + w * (u + v) + 60, y], [x + w * (u + v) - 40, y + h], [x + w * u - 40, y + h]], '#b5dcd6'); a.b(x, y, w, 12, '#6fa8a6') })
    a.draw(s, null, 5, '#2d5f66')
    if (bar) a.l([[x, y + 46], [x + w, y + 46]], 5, '#2d5f66')
  }
  const door = (x) => {
    a.b(x, 324, 278, 340, '#417f81', 4, '#24505a', 18)
    a.b(x + 12, 336, 122, 326, '#4a8d8c', 4, '#24505a', 12)
    a.b(x + 144, 336, 122, 326, '#4a8d8c', 4, '#24505a', 12)
    pane(x + 26, 352, 94, 146)
    pane(x + 158, 352, 94, 146)
  }
  const LONG = 2060
  /** One car, its left end at 0. nose: with a driver's front on the left. */
  const car = (nose) => {
    a.b(30, 690, LONG - 60, 52, '#16223a')
    for (const x of [230, 420, 1560, 1750]) { a.o(x, 742, 46, 40, '#24344c', 4, '#0f1930'); a.o(x, 742, 18, 16, '#3c5066') }
    for (const x of [640, 980, 1240]) a.b(x, 700, 190, 40, '#22344b', 3.4, '#0f1930')
    a.b(280, 212, 420, 34, '#3f7f82', 4, INK, 8)
    a.b(1300, 212, 300, 34, '#3f7f82', 4, INK, 8)
    const s = nose ? poly([[LONG - 14, 240], [LONG - 4, 700], [16, 700], [-10, 560], [6, 420, 46, 300], [70, 240, 130, 240]]) : poly([[34, 240], [LONG - 34, 240], [LONG - 4, 250, LONG - 4, 290], [LONG - 4, 700], [4, 700], [4, 290], [4, 250, 34, 240]])
    a.draw(s, a.grad(0, 240, 0, 700, '#569c9a', '#478a8a', '#3f7e81'))
    a.clip(s, () => {
      a.b(-20, 236, LONG + 40, 84, '#5ba19e')
      a.l([[-20, 322], [LONG + 20, 322]], 4, '#2b5e66')
      for (let i = 0; i < 26; i++) { const [x, y] = [LONG * hash(i), 330 + 350 * hash(i + 60)]; a.l([[x, y + 14], [x + 16, y]], 6, '#3a7679') }
      a.b(-20, 676, LONG + 40, 30, '#2f6a70')
    })
    if (nose) {
      a.f([[34, 540], [18, 540], [36, 380, 74, 300], [116, 300], [92, 400, 88, 540]], '#9bccc8', 5, '#24505a')
      a.b(146, 336, 116, 326, '#4a8d8c', 4, '#24505a', 12)
      pane(160, 352, 88, 146)
      a.o(26, 586, 13, 28, '#f0dca0', 4, INK)
      a.f([[-44, 660], [10, 672], [10, 716], [-34, 726]], '#33475c', 4, INK)
    } else pane(56, 352, 150, 146)
    for (const [x, w, b] of [[590, 230, 0], [860, 220, 1], [1420, 230, 1], [1690, 100, 0]]) pane(x, 352, w, 146, b)
    door(nose ? 292 : 256)
    door(1116)
    if (!nose) pane(1830, 352, 160, 146)
    a.draw(s, null, 6, INK)
  }
  /** The train: x is its left end on the picture. */
  const train = (x, cars = 3, nose = true) => {
    for (let i = 0; i < cars; i++) {
      const u = x + i * (LONG + 60)
      if (u > 2700 || u + LONG < -800) continue
      if (i) a.b(u - 70, 304, 84, 392, '#1c2a41')
      const n = nose && !i
      a.at(u, 0, 1, 0, () => once(n ? 'nose' : 'car', -60, 200, LONG + 80, 600, () => car(n)))
    }
  }
  const floor = (scroll, warm) => {
    a.b(-800, 740, 3600, 1000, a.grad(0, 740, 0, 1300, '#86a8a3', '#90b2ac', '#7fa19d'))
    a.see(warm, () => a.b(-800, 740, 3600, 700, a.ball(150, 760, 1100, '#e3cf95cc', '#e3cf9500')))
    each(scroll, 430, -900, 2900, (x) => a.l([[x, 742], [900 + (x - 900) * 3.1, 1500]], 3, '#4f7377'))
    a.l([[-800, 742], [2800, 742]], 4, INK)
    a.l([[-800, 770], [2800, 770]], 3, '#54777a')
    a.b(-800, 778, 3600, 9, '#c4bd8c')
    a.f([[-800, 1030], [2800, 1044], [2800, 1800], [-800, 1800]], '#6e929466')
    each(scroll, 170, -600, 2400, (x, i) => { const y = 830 + 170 * hash(i); const u = 900 + (x - 900) * (1 + (y - 742) / 360); for (const j of [0, 12]) a.l([[u + j, y + 10], [u + j + 14, y]], 3, '#5b8083') })
  }
  /** Pillars between us and the train, with their shadows. */
  const pillars = (scroll, step = 1500) => each(scroll, step, -400, 2300, (x) => {
    a.f([[x + 4, 800], [x + 118, 800], [x + 500, 1010], [x + 330, 1030]], '#5f8589aa')
    a.b(x, -1200, 112, 1990, a.grad(x, 0, x + 112, 0, '#454c70', '#363c60', '#262b4c'), 4.4, '#171b36')
    a.l([[x + 82, -1200], [x + 82, 776]], 3, '#20254a')
    a.f([[x - 2, 770], [x + 114, 770], [x + 126, 796], [x + 126, 832], [x - 14, 832], [x - 14, 796]], '#31375a', 4.4, '#171b36')
  })
  /** A black pillar close to us that wipes the picture. x: its left side. */
  const close = (x) => { if (x < 2600 && x > -1200) { a.b(x, -1200, 336, 3400, '#121230'); a.b(x + 10, -1200, 26, 3400, '#1c1d40') } }
  return { hall, beyond, train, floor, pillars, close, LONG }
})()
