// The harbour, the ship, the bottle, the gull and the winery, and the people of this story. Loaded after motion.js, called once page() is there.
const places = (a) => {
  const { at, grad, path, box, oval, line, clip, rand, cache, gem, crest, tuft, ink, brass, cream, dark, CAST } = a
  const g = a.g
  const { sin, cos, PI, abs, max, min } = Math
  const { mix, clamp, ease } = motion

  // ---- people of ours ----
  Object.assign(CAST, {
    captain: { like: 3 },
    sailor: {
      like: 4,
      row: [66, '#ede4cf', '#b9af98', '#26263a', '#92532a', 0.97, 0.93],
      coat() {
        const shirt = path('M-68 -49L-66 -158Q-64 -206 -28 -210H30Q64 -206 66 -160L68 -49Z', grad(-70, 0, 72, 0, '#b9af98', '#f3ecdc', '#fff9ea', '#efe6d2', '#b9af98'), ink, 1.8)
        clip(shirt, () => { for (let y = -148; y < -50; y += 17) box(-72, y, 144, 8, '#27304c') })
        path('M-56 -200L-64 -132L-22 -118L12 -96L46 -120L68 -134L58 -200Z', '#26365c', ink, 1.8)
        path('M-52 -140L-20 -126L12 -106L44 -128L60 -140', null, '#e9dfc8', 2.4)
        path('M-26 -190L12 -122L48 -190Z', '#f4eddc', ink, 1.3)
        path('M6 -116L20 -116L30 -78L14 -88L2 -76Z', '#b23a30', ink, 1.4)
        path('M-2 -122H26L20 -108H6Z', '#c44a3c', ink, 1.4)
        tuft(shirt, 145, 160, 260, 91, 0.33, -71, -210)
      },
      locks() {
        path('M-70 -40Q-112 -30 -104 14L-92 4L-100 34L-82 22L-74 38L-64 -10Z', '#a4512b', ink, 1.6)
        oval(0, 0, 89, 87, '#cf9468', ink, 1.9)
        path('M-84 -10Q-86 -50 -60 -66L-28 -44Q-50 -30 -58 -4L-66 14Z', '#a4512b', ink, 1.6)
        path('M-86 -44L-92 -92Q-96 -112 -66 -116Q10 -134 84 -112Q104 -106 96 -86L84 -40Z', grad(0, -124, 0, -44, '#fffdf4', '#f7f0df', '#d8cdb6'), ink, 2)
        path('M-90 -78Q0 -96 94 -78', null, '#c9bda2', 2)
        path('M-86 -58Q0 -78 88 -56L84 -34Q0 -56 -82 -34Z', '#232f52', ink, 1.8)
        path('M10 -44Q70 -52 104 -28Q66 -30 14 -34Z', '#1b2442', ink, 1.6)
        for (const [x, y] of [[52, 22], [60, 28], [46, 30], [-8, 24], [-2, 31]]) oval(x, y, 2, 2, '#a5603b')
      },
    },
    carpenter: {
      like: 13,
      row: [74, '#6f4427', '#3f2718', '#30221c', '#6b4023', 1, 1.03],
      coat() {
        const shirt = path('M-70 -49L-70 -158Q-68 -204 -28 -208H30Q66 -204 70 -158L72 -49Z', grad(-72, 0, 74, 0, '#b4a68c', '#e6dabf', '#efe4cb', '#b4a68c'), ink, 1.8)
        const apron = path('M-52 -168H54L58 -112Q74 -100 74 -49H-72Q-74 -100 -56 -112Z', grad(-70, 0, 74, 0, '#5e2c18', '#9a4f2b', '#a75832', '#6a321c'), ink, 1.9)
        path('M-44 -168L-52 -204M46 -168L54 -204', null, '#5e2c18', 9)
        path('M-26 -112H30V-76Q2 -64 -26 -76Z', '#8a4325', '#4d2413', 1.6)
        path('M-22 -106H26', null, '#d3a06a', 1.4)
        for (const x of [-42, 44]) gem(x, -158, 4)
        tuft(shirt, 145, 160, 120, 17, 0.33, -71, -208)
        tuft(apron, 148, 122, 420, 23, 0.33, -72, -170)
      },
      locks() {
        oval(0, 0, 89, 87, '#a9683c', ink, 1.9)
        const beard = path('M-80 14Q-60 48 -22 42Q10 26 36 34Q60 26 82 14Q92 62 62 90Q28 124 -16 112Q-66 98 -80 14Z', '#6b4023', ink, 1.6)
        tuft(beard, 170, 110, 620, 15, 1.3, -84, 10)
        const r = rand(324)
        for (let j = 0; j < 90; j++) { const x = r() * 130 - 66; line(x, 104 - abs(x) * 0.4 - r() * 30, x + r() * 6 - 3, 112 - abs(x) * 0.42 + r() * 6, '#54301a', 0.5 + r() * 1.5) }
        const hat = path('M-90 -22Q-104 -104 -26 -120Q70 -128 88 -26Q0 -58 -90 -22Z', grad(-90, -100, 90, -60, '#7e1f22', '#b53a35', '#a7302d', '#7a1d21'), ink, 2)
        for (let i = -4; i < 5; i++) path(`M${i * 9} -122Q${i * 22} -80 ${i * 20} -36`, null, '#6d191d90', 2)
        tuft(hat, 200, 110, 380, 31, 0.6, -98, -124)
        path('M-93 -16Q0 -62 92 -20L88 -42Q0 -84 -94 -40Z', '#c2453b', ink, 1.9)
        for (let i = -8; i < 9; i++) line(i * 10.5, -38 + abs(i) * 1.8 - 20 + i * i * 0.18, i * 10.8, -38 + i * i * 0.36, '#7a1d21', 1.4)
      },
    },
    official: {
      like: 14,
      row: [58, '#2a4766', '#182b42', '#2a2736', '#57432f', 0.96, 1.02],
      coat() {
        path('M-62 -49L-64 -156Q-60 -200 -24 -206H32Q62 -200 66 -156L64 -49Z', grad(-66, 0, 68, 0, '#182b42', '#2f5273', '#33597b', '#1b3049'), ink, 1.9)
        path('M-24 -200L-34 -90L-20 -49H40L50 -90L46 -200Z', '#b98f4e', ink, 1.6)
        path('M-20 -198L12 -118L44 -198Z', cream, ink, 1.6)
        path('M-8 -150L-24 -164V-138ZM30 -150L48 -164V-138Z', '#9c2f33', ink, 1.6)
        oval(11, -150, 8, 9, '#b23a3a', ink, 1.4)
        path('M-24 -200L-46 -160L-30 -146L-34 -110M46 -200L64 -160L52 -146L52 -110', null, '#101c2e', 3)
        for (const y of [-104, -84, -64]) gem(11, y, 3.6)
        path('M20 -92Q34 -72 48 -90', null, brass, 2.4)
      },
    },
    // the maker of the wine: a tall hat, a grey beard
    vintner: { like: 6, row: [66, '#4a2f55', '#2a1a35', '#3b2d42', '#7d7a80', 0.98, 1.06] },
    clerk: { like: 15, row: [70, '#b88f45', '#7d5c28', '#6b5033', '#984c31', 0.98, 0.96], coat: () => a.base_coat(15), locks: () => a.base_locks(15), under: (m) => { if (m.round) at((m.look || 0) * 14, 0, 1, 0, () => { for (const n of [-1, 1]) oval(26 + n * 21, 5, 20, 20, '#fffaf06a', ink, 2.4); path('M3 2Q5 -2 7 2M45 2Q47 -2 49 2M-15 3L-72 -8', null, ink, 2.2) }) } },
  })

  // ---- the harbour ----
  /** Sky, far shores and water, from -700 to 1980. y0: where the water begins. light: with the lighthouse. deep: how far down the water goes. */
  const HORIZON = 304
  const harbour = (t, { light = false, sky = 0, deep = 720, ship = true } = {}) => {
    const top = -40 - sky
    cache('sky' + light + sky + deep, -340, top, 1960, deep - top + 40, () => {
      box(-340, top, 1960, HORIZON - top + 4, grad(0, top, 0, HORIZON, '#6fabd6', '#a8cde0', '#dbe6e2', '#e3e8df'))
      const hill = (pts, c) => path('M-340 310L' + pts.map((p) => p.join(' ')).join('L') + 'L1620 310Z', c, null)
      hill([[-340, 236], [-200, 190], [-60, 232], [60, 176], [190, 222], [330, 186], [430, 226], [580, 190], [700, 214], [800, 184], [960, 150], [1100, 196], [1240, 172], [1400, 226], [1620, 190]], '#ccd9da')
      hill([[-340, 262], [-120, 238], [80, 262], [260, 236], [470, 268], [660, 250], [820, 222], [1000, 206], [1160, 240], [1330, 226], [1620, 262]], '#bfcfd0')
      // clouds: flat, long
      for (const [x, y, s] of [[80, 34, 1.1], [1090, 46, 1], [560, 14 - sky * 0.4, 0.8]]) path(`M${x - 170 * s} ${y + 16}Q${x - 60 * s} ${y + 10} ${x - 30 * s} ${y - 8 * s}Q${x + 20 * s} ${y - 20 * s} ${x + 70 * s} ${y}Q${x + 120 * s} ${y + 4} ${x + 200 * s} ${y + 16}Z`, '#f2f6f3d8', null)
      // the shores
      const tree = (x, y, s, c) => { oval(x, y - 22 * s, 15 * s, 26 * s, c, '#93a5a066', 1); line(x, y, x, y - 26 * s, '#8c9d97', 1) }
      const house = (x, w, h) => { box(x, 300 - h, w, h, '#ddd7cb', '#a4a69f', 1); path(`M${x - 6} ${300 - h}L${x + w / 2} ${300 - h - w * 0.45}L${x + w + 6} ${300 - h}Z`, '#b99a88', '#96837b', 1); box(x + w * 0.4, 300 - h * 0.6, w * 0.2, h * 0.36, '#a9b3b2') }
      for (const x of [-330, -300, -262, -150]) tree(x, 300, 1.3, '#a8b8b1')
      for (const [x, s] of [[14, 1.2], [40, 1.5], [68, 1.3], [92, 1.6], [116, 1.2], [-20, 1.4]]) tree(x, 302, s, '#a4b4ae')
      house(-90, 54, 40); house(-240, 64, 46)
      path('M-340 304V286H470L500 304Z', '#b3bcb7', '#97a3a0', 1.2)
      for (let x = -330; x < 420; x += 46) path(`M${x} 306V300Q${x + 16} 284 ${x + 32} 300V306Z`, '#8ba3a8', '#8b9a99', 1)
      for (const [x, s] of [[700, 1.9], [726, 1.5], [676, 1.4], [752, 1.1], [1190, 1.4], [1216, 1.7], [1440, 1.5], [1476, 1.8], [1510, 1.3]]) tree(x, 304, s, '#a2b1a9')
      path('M590 322Q650 306 690 300H1620V318Q1200 322 1060 316Q820 318 760 334Q660 336 590 322Z', '#a9b2a8', '#8d9d99', 1.1)
      house(1220, 60, 44); house(1330, 74, 52)
      // a ship in its scaffold, far off
      const pale = '#9aa8a6'
      path('M1010 262Q1090 282 1180 254L1166 300H1030Z', '#b7bfb9', pale, 1.6)
      for (let x = 1020; x < 1190; x += 14) line(x, 252 + abs(x - 1100) * 0.05, x + 2, 306, pale, 1.4)
      for (const y of [270, 286]) line(1004, y, 1196, y - 6, pale, 1.4)
      line(1060, 268, 1060, 206, pale, 2); line(1130, 268, 1130, 220, pale, 2); line(1030, 226, 1160, 220, pale, 1.2)
      if (light) {
        path('M900 326Q960 308 1010 326Z', '#8f9a92', '#7f8d8a', 1.4)
        const tower = path('M934 318L944 214H976L986 318Z', '#eadfce', '#7d6b66', 1.8)
        clip(tower, () => { for (const y of [232, 268, 304]) box(920, y, 80, 18, '#b0604c') })
        box(938, 206, 44, 9, '#7d5147', '#5e4442', 1.4)
        box(947, 184, 26, 22, '#f3dfa6', '#5e4442', 1.6); line(960, 184, 960, 206, '#5e4442', 1.4)
        path('M941 184L960 162L979 184Z', '#a4503f', '#5e4442', 1.6)
      }
      // the water
      box(-340, HORIZON + 4, 1960, deep - HORIZON + 40, grad(0, HORIZON, 0, deep, '#7fb4b8', '#5599a8', '#3f8299', '#2f6c86', '#275e79'))
      path('M560 336Q800 322 1620 330V338Q900 334 560 342Z', '#d9e6df70', null)
      const r = rand(77)
      for (let i = 0; i < 230; i++) {
        const y = HORIZON + 14 + (deep - HORIZON) * r() ** 1.3
        const k = (y - HORIZON) / 400
        const x = -340 + r() * 1960
        box(x, y, (14 + 60 * r()) * (0.4 + k), 1.1 + 1.3 * k, i % 3 ? '#a9d3d52e' : '#1d4f6a30')
      }
    }, 1.5)
    // a few lights on the water that move
    for (let i = 0; i < 26; i++) {
      const y = HORIZON + 24 + (deep - HORIZON - 30) * ((i * 0.381966) % 1)
      const x = -300 + ((i * 271.7 + t * (5 + (i % 4) * 3)) % 1880)
      const k = 0.5 + 0.5 * sin(t * 1.7 + i * 2.1)
      box(x, y, 26 + 22 * k, 1.8, `rgba(205,232,230,${(0.1 + 0.3 * k).toFixed(3)})`)
    }
  }

  // ---- the ship: 0, 0 is the middle of its waterline, 700 long and 590 high ----
  const wood = (p, x, y, w, h, seed) => clip(p, () => {
    for (let k = y + 14; k < y + h; k += 15) line(x, k, x + w, k + 2, '#3a1c1470', 1.5)
    const r = rand(seed)
    for (let i = 0; i < 260; i++) { const [X, Y] = [x + r() * w, y + r() * h]; line(X, Y, X + 8 + r() * 26, Y + 1, i % 3 ? '#34180f55' : '#c98a5838', 0.8 + r()) }
  })
  const port = (x, y, turn = 0) => at(x, y, 1, turn, () => { box(-18, -18, 36, 36, '#7b4a30', ink, 2.4); box(-12, -12, 24, 24, '#2d2024', ink, 1.6); oval(0, 0, 9, 9, '#17131a', '#6a5a58', 2.4) })
  const PORTS = [-236, -114, 32, 148, 262]
  const hull = (loose = 0) => {
    const p = path('M-344 -242H-252L-222 -188H94L122 -222L206 -240L236 -314H338L340 -300Q330 -90 306 -34Q300 0 268 4H-196Q-262 0 -300 -56Q-342 -130 -344 -242Z', grad(0, -300, 0, 6, '#9a5a35', '#8a4a2b', '#77391f', '#4f2418'), ink, 3.4)
    wood(p, -350, -320, 700, 330, 5)
    clip(p, () => {
      box(-350, -52, 700, 70, '#33161355')
      path('M-346 -92Q0 -62 340 -104', null, '#5c2c1a', 15); path('M-346 -92Q0 -62 340 -104', null, '#d49b55', 8)
      path('M-346 -236H-250L-220 -182H96L124 -216L208 -234L238 -308H340', null, '#cf9550', 7)
    })
    // the rail
    for (let x = -238; x < 92; x += 17) line(x, -190, x, -236, '#5a3020', 4.6)
    line(-250, -238, 96, -238, ink, 8); line(-250, -238, 96, -238, '#a5653b', 5)
    // red cloth
    for (const [x, y, w, X, Y] of [[-214, -184, 60, -100, -184], [-96, -184, 60, 24, -184], [28, -184, 50, 104, -186], [118, -212, 40, 208, -232]]) { path(`M${x} ${y}Q${(x + X) / 2} ${max(y, Y) + w} ${X} ${Y}`, null, ink, 17); path(`M${x} ${y}Q${(x + X) / 2} ${max(y, Y) + w} ${X} ${Y}`, null, '#a5312f', 13); path(`M${x} ${y + 3}Q${(x + X) / 2} ${max(y, Y) + w - 4} ${X} ${Y + 3}`, null, '#efdcb6', 4) }
    PORTS.forEach((x, i) => { if (i || !loose) port(x, -110) })
    // the castle at the stern
    box(230, -322, 114, 13, '#7a4426', ink, 2.6)
    for (const x of [246, 278, 310]) { box(x, -290, 26, 38, '#f0cf83', ink, 2.4); line(x + 13, -290, x + 13, -252, ink, 2); line(x, -271, x + 26, -271, ink, 2) }
    crest(272, -192, 1.02, '#e6b354')
    for (const x of [256, 330]) { box(x - 11, -368, 22, 48, '#a2673c', ink, 2.4); box(x - 15, -374, 30, 9, '#d8a457', ink, 2.2); box(x - 14, -350, 28, 7, '#d8a457', ink, 2) }
  }
  const mast = (x, y0, y1, w = 11) => { line(x, y0, x, y1, ink, w + 4); line(x, y0, x, y1, '#7c4528', w) }
  const yard = (x0, x1, y) => { line(x0, y, x1, y, ink, 12); line(x0, y, x1, y, '#8b5030', 8) }
  const cloth = (d, seed) => { const p = path(d, grad(-250, 0, 60, 0, '#c9b78f', '#efe3c3', '#e6d8b4', '#c0ab82'), ink, 2.8); tuft(p, 420, 380, 500, seed, 0.2, -260, -560); return p }
  const flag = (x, y, s, t) => at(x, y, s, 0, () => {
    const q = (k) => 7 * sin(t * 5 - k * 3.2) * k
    path(`M0 0Q40 ${-12 + q(0.4)} 70 ${-2 + q(0.7)}T138 ${-14 + q(1)}L118 ${10 + q(0.9)}L136 ${32 + q(1)}Q100 ${48 + q(0.8)} 70 ${40 + q(0.6)}T0 44Z`, '#b32c2f', ink, 2.6)
    crest(40, 20 + q(0.5) * 0.7, 0.44, '#f0bd5e')
  })
  /** Masts and sails. half: 'fore' the two large sails, 'aft' the small mast. */
  const rig = (t, half) => {
    if (half !== 'aft') {
      line(-340, -250, -262, -214, ink, 9); line(-340, -250, -262, -214, '#7c4528', 6)
      mast(-116, -190, -566)
      for (const x of [-230, 8]) line(-112, -530, x, -240, '#4b332b', 1.8)
      const s = 6 * sin(t * 1.3)
      const big = cloth(`M-286 -384H40Q${22 - s} -300 34 -248Q-120 ${-226 + s * 0.4} -290 -248Q${-262 - s} -320 -286 -384Z`, 3)
      clip(big, () => { for (const x of [-228, -168, -58, -6]) path(`M${x} -384Q${x + 12} -310 ${x - 4} -240`, null, '#a8956f80', 2) })
      crest(-124, -306, 0.95, '#a5312f')
      const small = cloth(`M-236 -520H-8Q${-22 - s} -456 -10 -408Q-120 ${-392 + s * 0.3} -238 -408Q${-218 - s} -460 -236 -520Z`, 9)
      clip(small, () => { for (const x of [-180, -66]) path(`M${x} -520Q${x + 8} -460 ${x - 2} -400`, null, '#a8956f80', 2) })
      yard(-292, 52, -386); yard(-242, 0, -522)
      path('M-154 -540H-78L-86 -520H-146Z', '#8b5030', ink, 2.6)
      line(-116, -540, -116, -584, ink, 5)
      flag(-114, -584, 1, t)
    }
    if (half !== 'fore') {
      line(34, -520, 104, -494, '#4b332b', 1.8)
      mast(108, -212, -494, 9)
      for (const x of [150, 186]) line(110, -470, x, -232, '#4b332b', 2)
      for (const k of [0.3, 0.45, 0.6, 0.75, 0.9]) line(110 + 40 * k, -470 + 238 * k, 110 + 76 * k, -470 + 238 * k, '#4b332b', 1.8)
      const s = 5 * sin(t * 1.3 + 1)
      cloth(`M30 -466L178 -300Q${108 + s} -250 14 -240Q${70 + s} -340 30 -466Z`, 13)
      flag(110, -496, 0.62, t + 0.4)
    }
  }
  /** Where it breaks: from the deck to the keel. */
  const CRACK = [[-18, -190], [-34, -160], [2, -138], [-22, -104], [14, -80], [-14, -44], [6, 8]]
  const FIRST = [[-344, -214], [-312, -196], [-322, -180], [-262, -186], [-270, -168], [-206, -164], [-214, -148], [-164, -146], [-120, -150], [-86, -128], [-50, -136], [-18, -120]]
  const crack = (pts, k, w = 5) => {
    if (k <= 0) return
    const n = (pts.length - 1) * k
    let d = 'M' + pts[0].join(' ')
    for (let i = 1; i < pts.length && i - 1 < n; i++) { const f = min(1, n - i + 1); d += 'L' + [0, 1].map((j) => mix(pts[i - 1][j], pts[i][j], f)).join(' ') }
    path(d, null, '#1c1214', w)
  }
  /**
   * The ship at x, y, `s` its size. first: 0 to 1 the crack at the bow, port: the port that hangs loose (radians), second: 0 to 1 the crack
   * down its middle, apart: 0 to 1 the two halves go their ways and under. crisp: painted finer, for a shot from near by.
   */
  const ship = (t, x, y, s, { first = 0, port: loose = 0, second = 0, apart = 0, crisp = false } = {}) => {
    const all = (half) => {
      const one = () => { rig(t, half); }
      one()
      cache('hull' + (loose ? 1 : 0) + crisp, -360, -390, 720, 410, () => hull(loose), crisp ? 3 : 1.6)
      if (loose) port(PORTS[0] + 6 * loose, -110 + 14 * loose, loose)
      crack(FIRST, first)
      if (first > 0.5) { crack([[-262, -186], [-240, -214], [-226, -240]], first * 2 - 1, 3.6); crack([[-270, -168], [-286, -132], [-268, -108]], first * 2 - 1, 3.6) }
      if (!apart) { crack(CRACK, second, 6); crack([[2, -138], [30, -150], [46, -178]], second * 2 - 1, 4) }
    }
    const bob = 2.4 * sin(t * 1.5) * (1 - apart)
    // what is mirrored in the water
    if (apart < 0.5) {
      g.save(); g.globalAlpha *= 0.13 * (1 - apart * 2)
      for (let i = 0; i < 12; i++) box(x + s * (-300 + 24 * sin(i * 2.3 + t)), y + 10 + i * 9 * s, s * (590 - i * 26), 4.4 * s, i % 2 ? '#3a1c14' : '#e9dcb8')
      g.restore()
    }
    g.save()
    const under = new Path2D(); under.rect(x - 700 * max(1, s), y - 900 * max(1, s), 1500 * max(1, s), 900 * max(1, s))
    g.clip(under)
    if (!apart) at(x, y + bob, s, 0.006 * sin(t * 1.1), () => all())
    else {
      const k = apart
      // the fore half leans on its nose and goes down with its sails up, the stern goes first
      const [turn, down, away] = [0.34 * ease(k, 0.05, 0.7), 640 * ease(k, 0.1, 1) ** 1.25, 18 * k]
      at(x - s * away, y + s * down, s, 0, () => at(-150, 0, 1, turn * 0.7, () => at(150, 0, 1, 0, () => {
        const half = new Path2D(); half.moveTo(-500, -900); half.lineTo(34, -900); half.lineTo(34, -196); for (const [X, Y] of CRACK) half.lineTo(X, Y); half.lineTo(-500, 20)
        g.save(); g.clip(half); all('fore'); g.restore()
      })))
      const [turn2, down2, away2] = [0.3 * ease(k, 0, 0.5), 600 * ease(k, 0.06, 0.72) ** 1.2, 90 * ease(k, 0, 0.6)]
      at(x + s * away2, y + s * down2, s, 0, () => at(170, 0, 1, turn2, () => at(-170, 0, 1, 0, () => {
        const half = new Path2D(); half.moveTo(500, -900); half.lineTo(34, -900); half.lineTo(28, -196); for (const [X, Y] of CRACK) half.lineTo(X, Y); half.lineTo(500, 20)
        g.save(); g.clip(half); all('aft'); g.restore()
      })))
    }
    g.restore()
    // the line where it meets the water
    if (!apart) for (let i = 0; i < 13; i++) box(x + s * (-326 + i * 50 + 6 * sin(t * 2 + i)), y + 2 * sin(t * 1.8 + i), s * 34, 3.4, '#dff0ec')
    else foam(t, x, y, s, apart)
  }
  const foam = (t, x, y, s, k) => {
    const wave = (X, w, h, seed) => {
      if (h < 1.5) return
      const top = []
      for (let i = 0; i <= 12; i++) top.push([X - w + (2 * w * i) / 12, y - h * sin((PI * i) / 12) * (0.55 + 0.45 * abs(sin(i * 1.7 + t * 7 + seed)))])
      path('M' + (X - w) + ' ' + (y + 5) + 'L' + top.map((p) => p.join(' ')).join('L') + 'L' + (X + w) + ' ' + (y + 5) + 'Z', '#eef7f4', '#6fa5b0', 1.8)
      for (let i = 0; i < 7; i++) { const q = (t * 1.6 + i * 0.37 + seed) % 1; oval(X + w * (1.6 * ((i * 0.61 + seed) % 1) - 0.8), y - h * 1.3 * 4 * q * (1 - q) - 4, 3.2 * (1 - q) + 1, 3 * (1 - q) + 1, '#f4fbf8') }
    }
    const f = sin(PI * clamp(k * 1.02)) ** 0.6
    wave(x - 20 * s, 60 * s, 46 * s * f, 0.2)
    wave(x - 250 * s, 110 * s, 60 * s * f * ease(k, 0.1, 0.3), 0.7)
    wave(x + 330 * s, 130 * s, 90 * s * f * ease(k, 0.05, 0.25), 0.4)
  }
  /** What is left of it: its flag on the water, two planks. up: 1 it stands, 0 it is gone. */
  const remains = (t, x, y, up = 1, s = 0.8) => {
    const bob = 2.4 * sin(t * 2.1)
    for (const [dx, dy, w, r] of [[150, 26, 74, 0.05], [104, 4, 34, -0.12]]) at(x + dx + 5 * sin(t + dx), y + dy + bob * 0.5, 1, r + 0.04 * sin(t * 1.6 + dx), () => { path(`M0 0L${w} -5L${w + 9} 4L6 10Z`, '#9c5d34', ink, 2) })
    if (up > 0) {
      const lean = 0.1 + 0.05 * sin(t * 1.7)
      g.save(); const over = new Path2D(); over.rect(x - 200, y - 300, 500, 300 + 2); g.clip(over)
      at(x, y + bob + (1 - up) * 130, s, lean, () => { line(0, 10, 0, -84, ink, 8); line(0, 10, 0, -84, '#7c4528', 5); flag(2, -84, 0.76, t) })
      g.restore()
    }
    const r = 34 + 4 * sin(t * 2.4)
    g.save(); g.globalAlpha *= 0.85
    path(`M${x - r} ${y + 2}Q${x} ${y + 11} ${x + r + 6} ${y + 1}M${x - r * 0.6} ${y + 10}Q${x + 6} ${y + 16} ${x + r * 0.9} ${y + 9}`, null, '#e4f3ef', 2.6)
    g.restore()
  }

  // ---- the bottle: held at its neck, which is 0, 0; it lies to the right ----
  const bottle = (s = 1) => at(0, 0, s, 0, () => {
    box(-34, -10, 18, 20, '#b98a55', ink, 2.6)
    box(-18, -13, 11, 26, '#e0b354', ink, 2.6)
    box(-8, -10, 42, 20, grad(0, -10, 0, 10, '#f2cb6c', '#d29a3c', '#b67e2c'), ink, 2.6)
    path('M34 -11Q50 -12 60 -27Q66 -33 76 -33H164Q176 -33 176 -21V21Q176 33 164 33H76Q66 33 60 27Q50 12 34 11Z', grad(0, -33, 0, 33, '#4f9d62', '#2f7d4a', '#23613b', '#174a2c'), ink, 3)
    path('M66 -24H158', null, '#a8dcae90', 5)
    box(82, -33, 62, 66, '#f4e8cc', ink, 2.6)
    box(87, -28, 52, 56, null, '#c9a35c', 1.6)
    oval(113, 0, 20, 20, '#a82a2c', ink, 2)
    path('M103 9L100 -7L108 -1L113 -10L118 -1L126 -7L123 9Z', '#f0c565', '#7c3a1c', 1.4)
    path('M150 -20V20', null, '#9ad3a270', 4)
  })
  /** The bottle in a hand: give it as `prop` of the arm that holds it. */
  const held = (size) => () => bottle(size)

  // ---- the gull: 0, 0 is where it stands ----
  /** wings: 0 folded, 1 up. fly: it has no legs then. look: its head turns, radians. */
  const gull = (t, x, y, s, { wings = 0, fly = false, look = 0, shut = false } = {}, way = -1) => at(x, y, s * -way, 0, () => {
    if (!fly) for (const n of [-6, 8]) { line(n, 0, n + 1, -22, '#c06a35', 4.6); line(n - 9, 0, n + 4, 0, '#c06a35', 4.4) }
    path('M-34 -34Q-44 -62 -18 -66Q14 -66 40 -52L78 -58L50 -34Q26 -12 -6 -16Q-28 -18 -34 -34Z', '#fbf9f2', ink, 2.6)
    if (wings <= 0) path('M-14 -48Q12 -60 34 -46L62 -44L34 -30Q4 -24 -14 -48Z', '#a9bfca', ink, 2.4)
    at(-24, -54, 1, look, () => {
      path('M-14 8Q-24 -14 -16 -34Q-2 -52 14 -34Q22 -14 16 10Z', '#fbf9f2', null)
      path('M-14 8Q-24 -14 -16 -34Q-2 -52 14 -34Q20 -20 18 -4', null, ink, 2.6)
      path('M-18 -28L-46 -20L-17 -15Z', '#e59a3a', ink, 2.2)
      if (shut) line(-9, -25, 1, -25, ink, 2.8)
      else oval(-4, -26, 3.8, 4, '#15121a')
    })
    if (wings > 0) for (const [n, c] of [[1, '#8fa9b6'], [0, '#b8ccd5']]) at(4 + n * 12, -46, 1, -1.25 * wings + 0.3 - n * 0.22, () => path('M-12 4Q10 -24 48 -22L104 -32L76 -6Q34 16 -6 14Z', c, ink, 2.4))
  }, s)

  // ---- the dock ----
  /** The planks the people stand on, from x -340 to `end`; front: where its edge is. */
  const dock = (end = 648, back = 484, front = 640, far = 512) => {
    cache(`dock${end},${back},${front}`, -340, back - 20, end + 400, front - back + 260, () => {
      for (let x = -300; x < end - 30; x += 134) { const p = box(x, front + 34, 56, 190, grad(x, 0, x + 56, 0, '#7e5836', '#c29a63', '#a67a48', '#6d4a2d'), ink, 2.4); clip(p, () => { for (let y = front + 48; y < front + 220; y += 13) line(x, y, x + 56, y, '#5d3f2799', 3) }) }
      const p = path(`M-340 ${back}H${far}L${end} ${front}H-340Z`, grad(0, back, 0, front, '#94714c', '#a9845a', '#9d774e'), ink, 2.8)
      clip(p, () => {
        for (let i = 1; i < 8; i++) { const y = back + (front - back) * (i / 8) ** 1.25; line(-340, y, end, y, '#5b3f2c', 2.2); line(-340, y + 2, end, y + 2, '#c7a57560', 1.2) }
        const r = rand(8)
        for (let i = 0; i < 300; i++) { const [x, y] = [-340 + r() * (end + 340), back + r() * (front - back)]; line(x, y, x + 10 + 40 * r(), y, i % 2 ? '#5b3f2c50' : '#d9b98740', 1.2) }
        for (let i = 0; i < 40; i++) oval(-330 + r() * (end + 320), back + 8 + r() * (front - back - 14), 2, 1.6, '#4a3223')
      })
      const f = box(-340, front, end + 340, 40, grad(0, front, 0, front + 40, '#6f463c', '#54322d'), ink, 2.8)
      clip(f, () => { for (let i = 0; i < 5; i++) line(-340, front + 8 + i * 8, end, front + 8 + i * 8, '#3a211f66', 1.4) })
      for (let x = -280; x < end - 40; x += 116) { path(`M${x} ${front + 9}Q${x + 58} ${front + 40} ${x + 116} ${front + 9}`, null, ink, 6.4); path(`M${x} ${front + 9}Q${x + 58} ${front + 40} ${x + 116} ${front + 9}`, null, '#c99b56', 4); gem(x, front + 9, 5) }
    }, 1.5)
  }
  /** What the sailor stands on. */
  const crate = (x, y, w, h) => cache(`crate${w}`, x - w / 2, y - h - 4, w + 8, h + 8, () => {
    const p = box(x - w / 2, y - h, w, h, grad(0, y - h, 0, y, '#c08a52', '#9a673a'), ink, 2.6)
    clip(p, () => { for (let k = y - h + 18; k < y; k += 20) line(x - w, k, x + w, k, '#5d3a22', 2) })
    box(x - w / 2, y - h, w, 9, '#d3a066', ink, 2.2)
  })
  const mallet = () => { line(0, 34, 0, -54, ink, 11); line(0, 34, 0, -54, '#a5713f', 7); box(-30, -88, 60, 36, grad(0, -88, 0, -52, '#c79257', '#96622f'), ink, 2.6); for (const x of [-20, 12]) box(x, -88, 7, 36, '#6e4524') }
  const ruler = () => { path('M-8 -6L62 -24L66 -8L10 7L22 62L6 66Z', '#c99a4f', ink, 2.4); for (let i = 0; i < 5; i++) line(14 + i * 10, -11 - i * 2.4, 16 + i * 10, -4 - i * 2.4, ink, 1.4) }
  const puff = (x, y, s, k) => { if (k > 0 && k < 1) path(`M${x} ${y - 26 * s}L${x + 6 * s} ${y - 6 * s}L${x + 26 * s} ${y}L${x + 6 * s} ${y + 6 * s}L${x} ${y + 26 * s}L${x - 6 * s} ${y + 6 * s}L${x - 26 * s} ${y}L${x - 6 * s} ${y - 6 * s}Z`, '#fffdf0', '#7c4a2a', 1.6) }

  // ---- the winery ----
  const sign = (x, y, s, words, turn = 0) => at(x, y, s, turn, () => {
    line(-120, -46, -120, -90, '#4f3426', 5); line(120, -46, 120, -90, '#4f3426', 5)
    box(-184, -50, 368, 100, '#6d4329', ink, 3); box(-174, -41, 348, 82, grad(0, -41, 0, 41, '#ecd4a2', '#d9b578'), ink, 2)
    g.save(); Object.assign(g, { font: '34px Deadpan', textAlign: 'center', textBaseline: 'middle', fillStyle: '#4a2a1c' }); g.fillText(words, 0, 2, 232); g.restore()
    for (const n of [-1, 1]) crest(n * 146, 2, 0.6, '#b98235')
  })
  const beam = (x, y, w, h, seed) => { const p = box(x, y, w, h, grad(x, y, w > h ? x : x + w, w > h ? y + h : y, '#7d553b', '#5f3e2c', '#4a2f24'), ink, 2.6); clip(p, () => { const r = rand(seed); for (let i = 0; i < 40; i++) w > h ? line(x + r() * w, y + r() * h, x + r() * w, y + r() * h * 0.2 + h * 0.4, '#2d1b1530', 1.4) : line(x + r() * w, y + r() * h, x + r() * w, y + r() * h, '#2d1b1518', 1.4) }) }
  const small = (x, y, s) => at(x, y, s, -PI / 2, () => bottle(1))
  /** The room, from x -340 to 1620. floor: where the wall ends. */
  const winery = (floor = 560, sky = 0) => cache('winery' + floor + sky, -340, -40 - sky, 1960, 1400 + sky, () => {
    const top = -40 - sky
    box(-340, top, 1960, floor - top, grad(0, top, 0, floor, '#c6bcab', '#d8d0bd', '#c9bea8'))
    tuft(box(-340, top, 1960, floor - top, '#ffffff00'), 1960, floor - top, 900, 4, 0.3, -340, top)
    for (const x of [-300, 20, 1060]) { // windows
      const p = box(x, 70, 170, 260, '#a9c6cc', ink, 3); clip(p, () => { path(`M${x} 330V250L${x + 50} 210L${x + 90} 250V330Z`, '#b39a80', '#7e6d60', 2); for (let i = -4; i < 9; i++) { line(x + i * 34, 70, x + i * 34 + 130, 330, '#6b6a66', 2.4); line(x + i * 34 + 130, 70, x + i * 34, 330, '#6b6a66', 2.4) } })
      box(x - 9, 61, 188, 278, null, '#6b4630', 11)
    }
    // the shelf with the bottles
    const shelf = (x) => { box(x, 40, 190, floor - 40, '#4f3427', ink, 3); for (const y of [64, 190, 316]) { box(x + 12, y, 166, 112, '#33231f', ink, 2); for (let i = 0; i < 4; i++) small(x + 34 + i * 41, y + 90, 0.44); box(x + 6, y + 108, 178, 12, '#8a5c3b', ink, 2) } }
    shelf(1090); if (sky) shelf(-160)
    beam(-340, top, 1960, 62 + sky * 0.4, 3); beam(180, 0, 40, floor, 5); beam(1036, 0, 40, floor, 6)
    path('M220 150L330 22M1036 150L926 22', null, ink, 34); path('M220 150L330 22M1036 150L926 22', null, '#6b4630', 29)
    // a panelled wall
    box(-340, floor - 96, 1960, 96, '#8a6246', ink, 2.6)
    for (let x = -330; x < 1600; x += 86) box(x, floor - 84, 70, 76, '#7a5339', '#4c3224', 2)
    // the barrel
    at(66, floor - 92, 1, 0, () => { oval(0, 0, 122, 126, '#6b4329', ink, 3); oval(0, 0, 102, 106, grad(0, -100, 0, 100, '#b27a48', '#8a5a33'), ink, 2.6); for (let i = -3; i < 4; i++) line(i * 28, -104 + i * i * 4, i * 28, 104 - i * i * 4, '#5a3823', 2.4); crest(0, 0, 1.1, '#d9a552') })
    box(-340, floor, 1960, 1400, grad(0, floor, 0, floor + 300, '#a59a88', '#867b6d'), ink, 2.6)
    for (let i = 0; i < 9; i++) line(-340, floor + 20 + i * i * 7, 1620, floor + 20 + i * i * 7, '#5f564c70', 2)
  }, 1.3)
  const counter = (y, x0 = -340, x1 = 1620, h = 260) => cache(`counter${y},${x0}`, x0 - 4, y - 4, x1 - x0 + 8, h + 60, () => {
    const p = box(x0, y, x1 - x0, 46, grad(0, y, 0, y + 46, '#8d5a42', '#74452f'), ink, 3)
    clip(p, () => { const r = rand(12); for (let i = 0; i < 200; i++) { const X = x0 + r() * (x1 - x0); line(X, y + r() * 46, X + 60 * r(), y + r() * 46 * 0.1 + 20, '#4a2a1f38', 1.4) } })
    const q = box(x0, y + 46, x1 - x0, h, grad(0, y + 46, 0, y + 46 + h, '#6a4030', '#54302a'), ink, 3)
    clip(q, () => { for (let k = y + 76; k < y + 46 + h; k += 30) line(x0, k, x1, k, '#3b201c', 2.2); const r = rand(6); for (let i = 0; i < 260; i++) { const [X, Y] = [x0 + r() * (x1 - x0), y + 50 + r() * h]; line(X, Y, X + 60 * r(), Y, '#a56e5030', 1.6) } })
  }, 1.3)
  /** The paper with the seal. done: 0 to 1 the stamp is on it. */
  const paper = (x, y, s, done, turn = 0) => at(x, y, s, turn, () => {
    box(-120, -50, 240, 100, '#fbf4e0', ink, 2.8); box(-111, -42, 222, 84, null, '#c9a35c', 1.8)
    at(-74, 26, 0.36, -PI / 2, () => bottle(1))
    for (const k of [-22, -8, 6]) line(-44, k, -8, k, '#a89a86', 3)
    oval(50, 0, 40, 28, null, '#d8c9a6', 2)
    if (done > 0) at(50, 0, mix(1.25, 1, ease(done, 0, 1)), -0.08, () => { oval(0, 0, 36, 34, '#fbf4e0', '#b5322f', 5); path('M-17 1L-4 15L20 -15', null, '#b5322f', 8) })
  })
  const seal = () => { path('M-14 -4Q-22 -34 0 -38Q22 -34 14 -4Z', '#8c3f26', ink, 2.6); box(-8, -6, 16, 26, '#a24c2e', ink, 2.4); path('M-46 34Q-40 18 -14 18H14Q40 18 46 34Z', '#a24c2e', ink, 2.6); box(-48, 34, 96, 13, '#6b2b1d', ink, 2.4) }
  const glass = () => { line(0, 0, 0, 24, '#efe8d8', 3); line(-9, 25, 9, 25, '#efe8d8', 3); path('M-10 -38L-8 -6Q0 4 8 -6L10 -38Z', '#f5e7b2c0', '#6b5d4c', 1.8); path('M-9 -26L-8 -6Q0 4 8 -6L9 -26Z', '#ecc65b', null) }

  // ---- the picture on the dock: everybody at their place, 16:9 and 9:16 ----
  const PLACE = {
    sailor: [216, 404, 0.8, [922, 716, 0.74]],
    carpenter: [150, 536, 0.7, [786, 736, 0.7]],
    official: [281, 628, 0.67, [858, 812, 0.66]],
    captain: [459, 600, 0.87, [420, 768, 1.08]],
  }
  const LABEL = { sailor: 'the sailor', carpenter: 'the carpenter', official: 'the official', captain: 'the captain' }
  const tall = motion.tall()
  /** The Parts of the four, all through a Scene. */
  const crew = () => Object.keys(PLACE).map((id) => ({ id, lane: 'layout', label: LABEL[id], from: 0, ...motion.stand(...PLACE[id]) }))
  /** Where the ship lies in this picture: x, y, size. */
  const BERTH = tall ? [790, 424, 0.56] : [976, 538, 0.725]
  /** The camera's view of all of it. */
  const ALL = tall ? [640, 384] : [640, 360]
  /** Draws water and shores, then `behind` (ship, flag), then the dock and the four. poses: { captain: {...}, ... } */
  const quay = (t, p, { light = false, poses = {}, behind }) => {
    harbour(t, { light, sky: tall ? 320 : 0, deep: tall ? 1100 : 720 })
    behind()
    if (tall) dock(1700, 610, 846, 1700)
    else { dock(); crate(212, 506, 116, 104) }
    const face = tall ? -1 : 1
    motion.person(p.sailor, 'sailor', { hand: [-60, -72], back: [66, -70], blink: motion.blink(t, 2), ...poses.sailor }, face)
    motion.person(p.carpenter, 'carpenter', { back: [70, -74], hand: [-88, -96], bend: 14, prop: mallet, angle: 0.02, propScale: 0.86, blink: motion.blink(t, 3), ...poses.carpenter }, face)
    motion.person(p.official, 'official', { back: [52, -66], hand: [-70, -78], bend: -34, prop: ruler, blink: motion.blink(t, 4), ...poses.official }, face)
    motion.person(p.captain, 'captain', { hand: [-72, -70], grip: 'back', prop: held(0.62), ...poses.captain })
  }
  /** Where the captain's hand with the bottle is, and how the bottle lies: rest, back to the chest, up, on the ship, held out. */
  const ARM = tall
    ? { rest: [[128, -160], 1.05], chest: [[66, -112], 0.3], up: [[124, -296], -1.5], hit: [[122, -292], -0.42], out: [[164, -196], 0] }
    : { rest: [[144, -160], 0.92], chest: [[64, -112], 0.12], up: [[128, -298], -1.5], hit: [[197, -176], -0.1], out: [[164, -209], 0] }

  return { PLACE, BERTH, ALL, ARM, crew, quay, HORIZON, harbour, ship, remains, bottle, held, gull, dock, crate, mallet, ruler, puff, sign, winery, counter, paper, seal, glass, foam }
}
