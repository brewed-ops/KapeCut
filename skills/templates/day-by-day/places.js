// The places and things of this story: the aquarium, the doors, the control room, the causeway, clocks, pipes, a gauge. Loaded after motion.js.
const places = () => {
  const { a, K, e, arc, mix, clamp } = pen
  const { sin, cos, PI, abs, max } = Math
  const tall = motion.tall()

  const bolt = (x, y, r) => { a.o(x, y, r, r, 'c2a369', 0.9); a.l([[x - r * 0.5, y + r * 0.4], [x + r * 0.5, y - r * 0.4]], K, 0.6) }
  const plank = (y, dark) => {
    a.grad(dark ? '8d6652' : 'b98f5f', dark ? '6d4c40' : '8b6240', -60, y, 600, 420 - y)
    a.l([[-60, y], [540, y]], K, 1.5)
    for (let i = 0; i < 9; i++) a.l([[-60, y + 17 + i * 25], [540, y + 18 + i * 25]], dark ? '5a4038' : '85603f', 0.8)
  }
  const clock = (x, y, r, minutes, seconds) => {
    a.o(x + r * 0.03, y + r * 0.08, r, r, '2017124c')
    a.o(x, y, r, r, 'a05c3e', 2.2)
    a.o(x, y, r * 0.87, r * 0.87, 'ffefcf', 1.7)
    for (let i = 0; i < 12; i++) { const h = (i * PI) / 6; a.l([[x + r * 0.7 * sin(h), y - r * 0.7 * cos(h)], [x + r * 0.79 * sin(h), y - r * 0.79 * cos(h)]], K, r * 0.06) }
    for (const [h, l, w, c] of [[(minutes / 60) * (PI / 6), 0.46, 0.1, K], [(minutes * PI) / 30, 0.65, 0.07, K], [(seconds * PI) / 30, 0.71, 0.034, 'c3452a']]) a.l([[x - r * 0.06 * sin(h), y + r * 0.06 * cos(h)], [x + r * l * sin(h), y - r * l * cos(h)]], c, r * w)
    a.o(x, y, r * 0.08, r * 0.08, K)
  }

  // ---- the aquarium ----
  const kelp = (x, y, z, t, c) => { for (const j of [-1, 0, 1]) { const h = (38 - abs(j) * 9) * z; const k = sin(t * 1.6 + x * 0.06 + j) * 3.5 * z; a.p([[x + j * 4 * z, y], [x + (j * 8 - 3) * z - k * 0.48, y - h * 0.45], [x + j * 8 * z + k, y - h], [x + (j * 8 + 3) * z - k * 0.48, y - h * 0.43], [x + (j * 4 + 1) * z, y]], c, 0) } }
  const fish = (x, y, z, t, d, c, fin = true) => a.at(x, y, z, 0.09 * sin(t * 2 + x), () => {
    const w = sin(t * 8)
    a.p([[-6, -1], [-14, -6 - 1.1 * w], [-13, 5 + 0.8 * w], [-6, 1]], c, 0.8)
    a.c([[-9, 0], [-7, -6], [3, -8], [8, -4], [12, 0], [8, 5], [2, 5], [-4, 6], [-7, 3], [-9, 0]], c, 0.9)
    if (fin) { a.l([[-1, -5], [-3, -1], [-2, 4]], 'ffe7b2', 2.2); a.p([[0, 0], [-4, 3 + w], [2, 1]], 'c1683b', 0.6) }
    a.o(6, -1, 1.1, 1.2, K)
  }, d)
  const jelly = (x, y, z, t, c) => a.at(x, y, z, 0.05 * sin(t * 2.7), () => {
    for (let j = -2; j < 3; j++) { const w = sin(t * 3.6 + j * 0.6) * 3; a.c([[j * 4, -2], [j * 4 + w, 6], [j * 6 - w, 11], [j * 4 + w, 18]], null, 1, c) }
    a.c([[-12, 0], [-12, -16], [12, -16], [12, 0], [9, -2], [5, -1], [2, 1], [-1, -2], [-4, -1], [-7, 1], [-8, 0], [-10, -1], [-12, 0]], c, 0.9, '9b7878')
  })
  const shark = (x, y, z, t, c, b) => a.at(x, y, z, -0.04 * cos(t * 2.2), () => {
    const w = sin(5.4 * t)
    a.c([[-48, 0], [-18, -6], [-10, -15], [18, -13], [42, -13], [62, -5], [55, 0], [48, 7], [25, 12], [10, 12], [-9, 11], [-22, 4], [-48, 4], [-50, 4], [-50, 1], [-48, 0]], c, 1.1, b)
    a.p([[-48, -1], [-67, -19 - w * 3], [-58, 2 + w], [-64, 14 + w * 2], [-46, 4]], c, 1, b)
    a.p([[-15, -9], [-9, -27], [8, -11]], c, 1, b)
    a.p([[6, 5], [-12, 22 + 3 * w], [21, 6]], c, 1, b)
    for (let j = 0; j < 3; j++) a.l([[22 + j * 3, -4], [20 + j * 3, 3]], b, 0.9)
    a.o(39, -4, 1.3, 1.2, b)
    a.l([[37, 3], [48, 3], [51, 2]], b, 0.8)
  })
  /** The big tank with its floor. night: after closing. */
  const tank = (t, night = false) => {
    const f = t * 30
    const B = 141
    a.grad(night ? '315363' : '8ec8c4', night ? '3f6470' : '3c7480', -60, 0, 600, B)
    for (let j = 0; j < 7; j++) { const x = -65 + 102 * j + 6 * sin(0.84 * t + j); a.p([[x, -25], [x + 21, -25], [x - 3, B * 0.46], [x - 36, B * 0.8]], night ? '3c6071' : '91c9c4', 0); a.l([[x + 38, 0], [x + 11, B * 0.72]], night ? '466a75' : 'a1d0c9', 1.3) }
    for (let j = 0; j < 11; j++) kelp(-28 + 54 * j, B - 1, 0.92 + abs(sin(j * 4)) * 1.72, t, night ? '325965' : '4f8b87')
    for (let j = 0; j < 10; j++) fish((((642 - j * 48 - 0.61 * f) % 654) + 654) % 654 - 72, 49 + 22 * sin(1.7 * j) + 6 * sin(1.3 * t + 2.2 * j), 0.42 + 0.07 * (j % 3), t + j, -1, night ? '59858b' : '679997', false)
    shark(((0.76 * f + 137) % 774) - 139, 81 + 17 * sin(0.54 * t), 0.95, t, night ? '365b68' : '487580', '32535b')
    for (let j = 0; j < 4; j++) jelly(39 + 155 * j - (j > 2 ? 60 : 0) + 10 * sin(t * 0.8 + j), 62 + 11 * sin(t * 1.7 + j) + 22 * (j % 2), 0.59 + 0.28 * (j % 2), t + j, j % 2 ? 'd7b89d' : 'c2a1a8')
    for (let j = 0; j < 6; j++) fish(((1.033 * f + 101 * j) % 624) - 73, 88 + 22 * cos(j * 17.41 + 1.1 * t), 0.86 + 0.19 * (j % 2), t + j, 1, ['d6894a', 'e3b76a', 'c36343'][j % 3])
    for (let j = 0; j < 6; j++) for (let k = 0; k < 5; k++) { const y = B - ((f * (0.65 + 0.047 * j) + 31 * k + 18 * j) % B); const r = 0.94 + 1.17 * abs(sin(0.4 * k)); a.o(j * 96 + 18 + 4 * sin(y * 0.16 + 3 * j), y, r, r, null, 0.65, night ? '98c4c4' : 'd1e9dd') }
    for (let i = 0; i < 13; i++) { a.o(i * 43 - 14, B - 2, 31, 6 + abs(sin(i * 2.3)) * 10, night ? '32545a' : '436d6b'); if (i % 3) kelp(i * 43 - 17, B, 1.13 + 0.42 * cos(6.7 * i), t, night ? '407365' : '639580') }
    for (let j = -1; j < 5; j++) { const x = 5 + 137 * j; a.b(x, 0, 6, B, '334f55', 0.9, '26343a'); for (const [p, q] of [[[25, 33], [13, 58]], [[20, 56], [16, 65]]]) a.l([[x + p[0], p[1]], [x + q[0], q[1]]], night ? '70999e' : 'c5ddd1', 1.4) }
    a.b(-65, B, 609, 26, night ? '465e5d' : '587572', 1.3, '263d3c')
    a.b(-65, B, 609, 6, night ? '7d8d80' : '9caa99', 1, '354e4d')
    floor(166, night)
    for (const x of [14, 400]) { a.b(x, 149, 61, 12, '324749', 0.8, '132721'); for (let j = 0; j < 3; j++) a.l([[x + 5, 152 + 3 * j], [x + 36 + (j % 2) * 9, 152 + 3 * j]], 'c9c3a4', 0.6) }
    ceiling(night)
  }
  const floor = (y, night) => {
    a.grad(night ? '9a998c' : 'cdb797', night ? '7a7c74' : 'a98f70', -60, y, 600, 400 - y)
    a.l([[-60, y], [540, y]], '6b574a', 1)
    const c = night ? '686860' : '93816e'
    for (let j = -7; j < 8; j++) { const x = 240 + j * 65; a.l([[x, y], [x + (x - 235) * 1.9, 400]], c, 0.65) }
    for (const j of [15, 36, 62, 98, 141, 197]) a.l([[-60, y + j], [540, y + j]], c, 0.7)
  }
  const ceiling = (night) => {
    a.grad(night ? '4d575a' : '8f9a8c', night ? '5b6668' : 'a9b0a0', -60, -120, 600, 128)
    a.l([[-60, 8], [540, 8]], '3d4a48', 1.4)
    for (const [y, w, h] of [[1, 74, 5], [-22, 60, 5], [-46, 50, 4], [-68, 42, 4], [-88, 36, 3]]) for (let x = -4; x < 5; x++) a.b(240 + (x - 0.18) * w * 1.56 - w * 0.2, y, w, h, night ? 'b7ac93' : 'fff4cf', 0.8, '5c534d')
  }
  /** Red light of an alarm, over everything drawn so far. */
  const alarm = (t) => { for (const x of [140, 392]) a.glow(x, 6, 92, 'd2502c', 0.3 + 0.12 * sin(t * 6)) }
  /** Water in front, its edge at y. */
  const water = (y, t) => {
    const top = Array.from({ length: 41 }, (_, i) => [-60 + i * 15, y + 1.8 * sin(i * 0.9 + t * 3) + sin(i * 2.1 - t * 2)])
    a.p([...top, [540, 420], [-60, 420]], '3d6c80ec', 0)
    a.l(top, 'c4e6dd', 2)
    for (let j = 0; j < 40; j++) { const x = -50 + ((97 * j) % 580) + 5 * sin(t * 1.8 + j); const v = y + 10 + ((j * 47) % 200); a.l([[x, v], [x + 9, v + 0.7], [x + 21, v - 0.3]], '6b9ba8', 0.8) }
  }

  // ---- the doors ----
  /** gap: how far they stand open, 0 to 1. Draw what is behind them first. */
  const doors = (gap) => {
    const w = (tall ? 118 : 168) * gap
    for (const d of [-1, 1]) {
      a.at(240, 0, 1, 0, () => {
        a.p([[w, -130], [310, -130], [310, 400], [w, 400]], 'ab7f52', 1.9)
        for (const x of [w + 42, w + 92, w + 142, w + 196]) a.l([[x, -130], [x, 400]], '7d5a3b', 1)
        for (let i = 0; i < 12; i++) a.l([[w + 6 + ((i * 53) % 150), -90 + i * 40], [w + 22 + ((i * 53) % 150), -89 + i * 40]], '8d6743', 0.8)
        a.b(w + 26, 71, 11, 50, 'eed9a6', 1.5)
      }, d)
    }
    a.b(-60, 198, 600, 14, '4e3a34', 1.7)
    a.b(-60, -140, 600, 162, '4e3429', 1.8)
    for (let j = 0; j < 5; j++) a.l([[-60, -110 + j * 26], [540, -109 + j * 26]], '3a261f', 0.9)
  }

  // ---- a switch on the wall ----
  /** down: 0 to 1, how far the button is pressed. */
  const lock = (down) => {
    a.grad('8d8c79', '6f7269', -60, -120, 600, 520)
    for (const x of [20, 470]) a.l([[x, -120], [x, 400]], '5d5a4c', 1)
    a.b(tall ? 116 : 52, -48, tall ? 250 : 374, 346, 'a7a48d', 2.2)
    for (const x of tall ? [128, 353] : [70, 408]) for (const y of [21, 195]) bolt(x, y, 5)
    a.b(tall ? 138 : 95, 16, tall ? 204 : 290, 174, '5c7272', 1.7)
    a.b(tall ? 148 : 115, 28, tall ? 184 : 250, 37, '223d36', 1.3)
    a.sign(240, 46.5, 'CLOSED', 17, down > 0.6 ? 'e9d796' : 'd9ddb8')
    a.b(178, 134, 126, 32, '6f4a38', 1.9)
    a.b(185, 122 + 14 * down, 112, 26, '8f5038', 1.4)
    a.c([[187, 114 + 14 * down], [187, 80 + 14 * down], [295, 80 + 14 * down], [295, 114 + 14 * down], [295, 146 + 14 * down], [187, 146 + 14 * down], [187, 114 + 14 * down]], down > 0.6 ? '88ae70' : 'dd5535', 2.2)
    a.l([[208, 107 + 14 * down], [222, 98 + 14 * down], [243, 95 + 14 * down]], 'ffd5a4', 2.6)
    ;[96, 118, 140].forEach((y, i) => a.o(tall ? 326 : 349, y, 7, 7, i === 0 && down > 0.6 ? 'dd5535' : i === 2 && down <= 0.6 ? '9cc07a' : '33443f', 1.4))
  }
  /** A big arm from the left to a hand. */
  const arm = ([x, y], [u, v] = [30, 138]) => { a.l([[-40, y + 90], [u, v], [x, y]], K, 12); a.o(x, y, 6.6, 6.6, K) }

  /** A large screen. words: null while it is dark. */
  const screen = (t, words) => {
    a.at(240, 110, tall ? 0.7 : 1, 0, () => {
      a.b(-184, -98, 369, 200, '505957', 2.6)
      a.b(-172, -87, 344, 171, '243e40', 1.8)
      for (let j = 0; j < 22; j++) a.l([[-169, -80 + j * 7.4], [169, -80 + j * 7.4]], '304944', 0.8)
      for (let i = 0; i < 4; i++) a.o(123 + i * 13, 93, 3.2, 3.2, i === 3 && (t * 1.4) % 1 < 0.5 ? 'e19650' : 'a1b894', 0.8)
      if (words) a.sign(0, -8, words, 26, 'ffcd77', 311)
    })
  }
  /** The way out: two posts and a sign. */
  const exit = (words) => {
    for (const x of tall ? [104, 338] : [14, 428]) { a.b(x, -130, 38, 460, '9b7450', 1.8); a.l([[x + 9, -130], [x + 9, 330]], 'c49463', 5); for (const y of [40, 160]) bolt(x + 26, y, 3.4) }
    a.b(136, 4, 210, 38, '39564c', 1.9)
    a.sign(241, 23, words, 17, 'e9e2bd')
  }

  // ---- the causeway at night ----
  /** level: the water's edge; beam: 0 to 1 how much of the light we see. */
  const causeway = (t, level, beam) => {
    a.grad('2f3a58', '56687c', -60, -120, 600, 300)
    for (let j = 0; j < 7; j++) { const x = ((134 * j + t * 8 + 40) % 644) - 75; const y = [22, 39, 14, 48, -30, -62, -48][j]; for (const [p, q, w, h] of [[-13, 1, 22, 3.6], [5, 0, 37, 5.4], [-2, -3, 15, 6.3], [27, 1, 21, 3.1]]) a.o(x + p, y + q, w, h, '7f8ea0', 0) }
    a.grad('3f6379', '466c79', -60, 98, 600, 60)
    const lx = 256
    if (beam > 0) a.p([[lx + 10, 37], [lx + 14 + 156 * beam, 20], [lx + 14 + 156 * beam, 56], [lx + 10, 47]], 'f0d48e', 0.8, 'c7a76a')
    a.p([[lx - 18, 110], [lx - 12, 53], [lx + 12, 53], [lx + 18, 110]], 'ebe1c9', 1.6)
    for (const [p, q, y] of [[17, 16, 98], [14.6, 13.4, 74]]) a.p([[lx - p, y], [lx - q, y - 12], [lx + q, y - 12], [lx + p, y]], 'b4513d', 1)
    a.b(lx - 13, 34, 26, 18, 'ffd98a', 1.6)
    for (const d of [-4, 5]) a.l([[lx + d, 34], [lx + d, 52]], K, 1.4)
    a.p([[lx - 17, 34], [lx, 21], [lx + 17, 34]], '9c5036', 1.5)
    a.glow(lx, 42, 40, 'ffb75c', 0.35)
    // the bridge
    for (const x of [90, 154, 240, 324, 390]) a.b(x - 13, 176, 26, 70, 'a07650', 1.5)
    a.b(-20, 163, 520, 17, 'a5623f', 1.7)
    for (let x = -10; x < 500; x += 24) a.l([[x, 164], [x + 3, 179]], '7c4430', 1)
    for (const x of [90, 154, 240, 324, 390]) { a.b(x - 5, 142, 10, 22, '7c5238', 1.3); a.l([[x + 5, 145], [x + 42, 155], [x + 80, 145]], '3d2c2a', 1.8) }
    for (const [x, d, words, c, roof] of tall ? [[150, -1, 'SOUTH', '3d7f80', '2c5356'], [330, 1, 'NORTH', 'b7573a', '7c3a2e']] : [[33, -1, 'SOUTH', '3d7f80', '2c5356'], [447, 1, 'NORTH', 'b7573a', '7c3a2e']]) {
      const w = tall ? 45 : 53
      a.b(x - w, 62, w * 2, 140, c, 1.9)
      a.b(x - w - 6, 54, w * 2 + 12, 13, roof, 1.7)
      a.b(x - w + 5, 74, w * 2 - 10, 24, '27473f', 1.3)
      a.sign(x, 86, words, 11.5, 'f4eed2', w * 2 - 18)
      for (let i = 0; i < 3; i++) { const lit = d > 0 ? i > 0 : i === 2; a.b(x - w + 9 + i * (w * 0.62), 111, w * 0.5, 44, lit ? 'f3cd7a' : '34526a', 1.4); if (!lit) a.l([[x - w + 13 + i * w * 0.62, 146], [x - w + 21 + i * w * 0.62, 120]], '86a5b4', 1.4) }
    }
    water(level, t)
    for (let i = 0; i < 60; i++) { const q = 1 + (i % 6) * 0.073; const x = ((((71 * i * 1.31 - t * 69 * q) % 600) + 600) % 600) - 60; const y = ((i * 91.35 + t * 219 * q) % 520) - 120; a.l([[x + 2.3, y - 7], [x, y]], 'b0c9d0', 0.6) }
    for (let j = 0; j < 4; j++) { const x = 500 - ((j * 173 + t * 150) % 640); a.l([[x + 60, 100 + j * 23], [x + 33, 101 + j * 23], [x, 102 + j * 23]], 'dfe9dc', 0.8) }
  }

  // ---- the control room ----
  /** pipes: where a pipe with a wheel comes down. */
  const controls = (t, pipes = [], near = tall ? 1.2 : 1.42) => a.at(240 - 240 * near, 96 - 96 * near, near, 0, () => room(t, pipes.map((x) => 240 + (x - 240) / near)))
  const room = (t, pipes) => {
    a.grad('566064', '6b7678', -80, -130, 640, 300)
    for (let x = -70; x < 540; x += 118) a.b(x, 13, 73, 6, 'b7ac93', 0.9, '4a4540')
    for (let y = -80; y < 0; y += 30) a.l([[-80, y], [560, y]], '4b5558', 0.9)
    floor(163, true)
    for (let j = -1; j < 7; j++) {
      const x = j * 76 - 24
      a.b(x, 29, 71, 136, '536565', 1.2, '2e2a26')
      a.b(x + 6, 38, 58, 39, '26413b', 1.4, '1c211f')
      const c = 'abce9b'
      a.l([[x + 9, 58], [x + 22, 58], [x + 27, 59], [x + 32, 51 + 4 * sin(5.4 * t)], [x + 34, 66], [x + 39, 56], [x + 46, 58], [x + 59, 58]], c, 1.4)
      for (let k = 0; k < 4; k++) {
        a.o(x + 12 + k * 15, 88, 3.8, 3.8, (j + 1 + k + Math.floor(t * 2.5)) % 5 === 1 ? 'd65b3e' : '97b773', 1, '3a352f')
        const y = 103 + 9 * k
        a.l([[x + 11, y], [x + 42, y]], '39423f', 2.5)
        a.b(x + 11 + ((k * 17 + (j + 1) * 99) % 30), y - 2, 4, 4, 'c6b88c', 0.8)
      }
      for (let k = 0; k < 5; k++) a.l([[x + 9, 140 + k * 4], [x + 62, 140 + k * 4]], '3c4542', 1.2)
    }
    for (const x of pipes) {
      const line = [[x, -140], [x, 70], [x + 16, 81], [x + 16, 173]]
      a.l(line, '2f2925', 20)
      a.l(line, '977b5a', 17)
      a.l([[x - 5, -140], [x - 5, 67]], 'b59f78', 3)
      a.o(x, 64, 17, 17, null, 10)
      a.o(x, 64, 17, 17, null, 7, 'c6583a')
      for (let j = 0; j < 4; j++) { const h = (j * PI) / 2 + 0.4; a.l([[x, 64], [x + 15 * cos(h), 64 + 15 * sin(h)]], K, 2.8) }
      a.o(x, 64, 6, 6, '6b574a', 1.4)
    }
  }
  const metal = () => {
    a.grad('445c60', '6f7669', -80, -130, 640, 540)
    for (let j = -1; j < 9; j++) { const x = -41 + 72 * j; a.l([[x, -130], [x, 400]], '3d4038', 1.2); a.l([[x + 2, -130], [x + 2, 400]], '827964', 1.2); for (const y of [-70, 33, 166, 245, 330]) a.o(x + 9, y, 2.6, 2.6, '94836d', 0.7) }
  }
  /** A pipe that somebody knocks on. knocks: the seconds; from now on each one rings for half a second. */
  const pipe = (t, knocks) => {
    metal()
    a.b(196, -140, 88, 560, '8a5f42', 2.3)
    a.b(207, -140, 25, 560, 'b8905f', 0)
    for (const y of [-52, 55, 172, 290]) { a.b(184, y - 13, 112, 27, '906b49', 2); for (const x of [195, 239, 284]) a.o(x, y, 5.8, 5.8, 'c2a369', 1) }
    for (let i = 0; i < 3; i++) a.l([[250 + i * 8, 90 + i * 3], [259 + i * 8, 99 + i * 3]], '674127', 1.2)
    for (const at of knocks) {
      const s = (t - at) / 0.55
      if (s <= 0 || s >= 1) continue
      for (const d of [0, PI]) for (const [r, w] of [[54, 2.4], [74, 1.4]]) a.l(arc(240, 114, r + 16 * s, r + 16 * s, d - 0.46, d + 0.46), 'fff9ed', w * (1 - s) + 0.1)
    }
  }
  /** A gauge from 0 to 100. */
  const gauge = (t, value, words) => {
    metal()
    const [x, y] = [240, 108]
    for (const d of [-1, 1]) {
      const l = tall ? [[x + 73 * d, y], [x + 104 * d, y], [x + 116 * d, y - 28], [x + 116 * d, -140]] : [[x + 73 * d, y], [x + 145 * d, y], [x + 167 * d, y - 28], [x + 167 * d, -140]]
      a.l(l, '342d23', 21)
      a.l(l, '97754d', 17.5)
      const px = l[3][0]
      a.b(px - 13, 46, 26, 11, '866542', 1.3)
      for (const j of [-9, 9]) a.o(px + j, 51, 1.6, 1.6, 'e5b84f', 0.5)
    }
    a.o(x + 2, y + 5, 86, 86, '3c3d33', 2.2)
    a.o(x, y, 87, 87, '89664b', 1.8)
    a.o(x, y, 81, 81, 'ddd2ac', 1.6)
    a.o(x, y, 76, 76, 'f8edcc', 1.5)
    const vec = (n, r) => { const h = ((1.21 * n) / 100 + 0.893) * PI; return [x + cos(h) * r, y + sin(h) * r] }
    for (const [p, q, c] of [[0, 20, 'c5543f'], [20, 50, 'e1a547'], [50, 100, '71a176']]) a.l(Array.from({ length: 11 }, (_, i) => vec(p + ((q - p) * i) / 10, 69)), c, 5.7)
    for (let j = 0; j < 21; j++) a.l([vec(j * 5, 67), vec(j * 5, 56 + 6 * (j % 2))], K, j % 2 ? 1.3 : 2)
    a.sign(x, 75, words, 13, K, 89)
    a.sign(x, 146, `${Math.round(value)}%`, 16, value < 23 ? 'ac4a35' : '374e46', 83)
    const now = value + 0.68 * sin(t * 11) + 0.51 * sin(t * 16)
    a.l([vec(now, -12), vec(now, 59)], K, 4.6)
    a.l([vec(now, -13), vec(now, 59)], 'b84831', 2.5)
    a.o(x, y, 6.2, 6.2, '886840', 1.3)
    a.l([[185, 70], [180, 80], [178, 93]], 'fffef3', 2.7)
  }

  // ---- two cards ----
  const cards = [[131, 114, 'A', '3f6b63'], [350, 114, 'B', 'a84932']]
  /** things: two drawings round 0, 0, about 30 high. picked: 0 or 1, by: how sure, 0 to 1. */
  const choice = (t, things, picked = -1, by = 0) => {
    a.grad('5f7075', '6f7d7c', -60, -130, 600, 200)
    plank(tall ? -72 : 31, true)
    things.forEach((draw, i) => {
      const [x, y, s, c] = cards[i]
      a.at(...(tall ? [240, 36 + i * 156] : [x, y]), (tall ? 0.9 : 1) + (picked === i ? 0.05 * by : 0), 0, () => {
        a.p([[-79, -73], [83, -77], [81, 82], [-82, 87]], '2017123c', 0)
        a.p([[-82, -76], [80, -80], [78, 79], [-85, 84]], 'e6cfa0', 1.7)
        a.o(-61, -57, 13, 13, c, 1.4)
        a.sign(-61, -57, s, 11.5)
        a.o(3, 50, 36, 6, '20171244')
        a.at(0, -2, 2.9, 0.043 * sin(1.2 * t + i), draw)
      })
    })
    a.sign(240, tall ? 113 : 106, '?', 22, 'e9aa39')
  }
  const key = () => {
    a.l([[-6, -3], [11, 7]], K, 4.4); a.l([[-6, -3], [11, 7]], 'e9aa39', 2.5)
    for (const j of [4, 8]) { a.l([[j, j * 0.57], [j - 2, j * 0.57 + 3.4]], K, 3.1); a.l([[j, j * 0.57], [j - 2, j * 0.57 + 3.4]], 'e9aa39', 1.6) }
    a.o(-7, -4, 5.9, 5.9, 'f3b742', 1); a.o(-7, -4, 2.9, 2.9, '725d47', 0.8)
  }
  const hammer = () => {
    a.l([[0, -8], [0, 14]], K, 5.4); a.l([[0, -8], [0, 14]], 'd39841', 3.3)
    a.p([[-13, -15], [9, -15], [9, -5], [-13, -5]], '56717a', 1.2)
    a.p([[-14, -16], [-9, -16], [-9, -4], [-14, -4]], '7d97a0', 1.1)
  }
  /** Hangs from a hand at 0, 0. */
  const bucket = () => a.at(0, 15, 0.95, 0, () => {
    a.l([[-11, -7], [-5, -16], [6, -16], [11, -7]], K, 2)
    a.p([[-13, -9], [-9, 13], [9, 13], [13, -9]], 'd5562f', 1.4)
    a.l([[-10, 6], [10, 6]], 'e9aa39', 2.2)
    a.o(0, -9, 13, 3.4, '94c2c3', 1.1)
  })
  return { clock, plank, tank, water, alarm, doors, lock, arm, screen, exit, causeway, controls, pipe, gauge, choice, key, hammer, bucket, floor, metal, clamp, mix, max, e }
}
