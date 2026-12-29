// The dark room: a wall with coloured light and a lamp, a laptop, somebody's hand, a cat behind the lid. It is held by hand, as a phone
// holds it: how the laptop drifts comes from moves.js. All of it is one pass on the graphics card, in the units of a 1080 x 1920 picture.
const room = (() => {
  const T = THREE
  const { clamp, mix, ss, keys, rgba, blend } = worlds
  const { canvas, hash } = shapes
  const LAMP = [715, 256, 190.6, -22.6] // where the lamp is on the painted wall: x, y, width, turn
  const WALL = { x: -900, y: -420, w: 2900, h: 1700 } // what the painted wall covers
  let R, quad, cam, mat, small, near, far

  // ---- pictures drawn once ----
  /** The wall with its light, the lamp and its pole. colors: wall, light (3, from the outside in), lamp. */
  const paintWall = ({ wall, light, lamp }) => {
    const c = canvas(WALL.w / 1.5, WALL.h / 1.5)
    const g = c.getContext('2d')
    g.scale(1 / 1.5, 1 / 1.5)
    g.translate(-WALL.x, -WALL.y)
    // light on the wall: a band that is widest at the pole's foot
    const small = canvas(WALL.w / 10, WALL.h / 10)
    const s = small.getContext('2d')
    const px = s.createImageData(small.width, small.height)
    const [dark, warm] = [blend(wall, '#000000', 0.62), wall]
    const stops = [[-900, blend(wall, '#000000', 0.8)], [-420, dark], [-340, blend(dark, warm, 0.5)], [-250, light[0]], [-130, light[1]], [-36, light[2]], [36, light[2]], [118, light[1]], [235, light[0]], [345, blend(warm, light[0], 0.18)], [430, warm], [600, blend(wall, '#000000', 0.22)], [1100, blend(wall, '#000000', 0.62)], [1500, blend(wall, '#000000', 0.82)]].map(([d, h]) => [d, [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))])
    for (let y = 0; y < small.height; y++)
      for (let x = 0; x < small.width; x++) {
        const [wx, wy] = [WALL.x + x * 10, WALL.y + y * 10]
        const far = 1 + 0.16 * Math.max(0, (260 - wy) / 600) ** 1.5
        const d = (wx - 505 - (wy - 260) * 0.03) * far
        let i = 1
        while (i < stops.length - 1 && stops[i][0] < d) i++
        const [[a, p], [b, q]] = [stops[i - 1], stops[i]]
        const k = ss(a, b, d) * 0.5 + clamp((d - a) / (b - a)) * 0.5
        const lit = 1 - 0.8 * ss(380, 1150, wy)
        for (let n = 0; n < 3; n++) px.data[(y * small.width + x) * 4 + n] = mix(p[n], q[n], k) * lit
        px.data[(y * small.width + x) * 4 + 3] = 255
      }
    s.putImageData(px, 0, 0)
    g.imageSmoothingQuality = 'high'
    g.filter = 'blur(14px)'
    g.drawImage(small, WALL.x, WALL.y, WALL.w, WALL.h)
    // the lamp lights the wall round it
    const halo = g.createRadialGradient(760, 230, 40, 760, 230, 420)
    halo.addColorStop(0, rgba(lamp, 0.34))
    halo.addColorStop(1, rgba(lamp, 0))
    g.filter = 'none'
    g.fillStyle = halo
    g.fillRect(200, -300, 1100, 1100)
    // rough plaster
    for (let i = 0; i < 9000; i++) { g.fillStyle = hash(i) > 0.5 ? 'rgba(255,240,210,.012)' : 'rgba(0,0,0,.018)'; g.beginPath(); g.arc(WALL.x + hash(i + 0.3) * WALL.w, WALL.y + hash(i + 0.6) * WALL.h, 1.5 + hash(i + 0.9) * 5, 0, 7); g.fill() }
    // the pole
    const pole = (w, color, dx) => { g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(455 + dx, 1300); g.lineTo(455 + dx, 230); g.bezierCurveTo(455 + dx, 110, 500 + dx, 0, 600, -14 + dx); g.bezierCurveTo(700, -26 + dx, 752, 18, 768, 96); g.stroke() }
    g.filter = 'blur(6px)'
    pole(22, 'rgba(0,0,0,.35)', 6)
    g.filter = 'blur(.8px)'
    pole(14, '#17100d', 0)
    pole(3, 'rgba(255,190,110,.28)', 3.5)
    // the shade: a box of cloth, tilted towards us, open below
    const poly = (list, fill) => { g.beginPath(); for (const p of list) g.lineTo(...p); g.closePath(); g.fillStyle = fill; g.fill() }
    g.fillStyle = '#17100d'
    g.save()
    g.translate(768, 96)
    g.rotate(0.35)
    g.fillRect(-15, -12, 30, 22)
    g.restore()
    g.filter = 'blur(30px)'
    poly([[620, 214], [800, 300], [835, 150], [690, 80]], rgba(lamp, 0.5))
    g.filter = 'blur(1.1px)'
    const [hot, deep] = [blend(lamp, '#fff6b0', 0.35), blend(lamp, '#6a3a00', 0.42)]
    const front = g.createLinearGradient(650, 110, 800, 250)
    front.addColorStop(0, blend(lamp, '#6a3a00', 0.2))
    front.addColorStop(0.5, lamp)
    front.addColorStop(1, blend(lamp, '#fff6b0', 0.12))
    poly([[692, 82], [812, 118], [785, 266], [622, 212]], front)
    // the bulb behind the cloth
    const bulb = g.createRadialGradient(712, 190, 5, 712, 190, 105)
    bulb.addColorStop(0, rgba(blend(lamp, '#fff6b0', 0.7), 0.75))
    bulb.addColorStop(1, rgba(lamp, 0))
    poly([[692, 82], [812, 118], [785, 266], [622, 212]], bulb)
    const side = g.createLinearGradient(790, 120, 830, 280)
    side.addColorStop(0, deep)
    side.addColorStop(1, blend(lamp, '#6a3a00', 0.15))
    poly([[812, 118], [832, 150], [803, 294], [785, 266]], side)
    poly([[622, 212], [785, 266], [803, 294], [640, 226]], hot)
    g.strokeStyle = blend(lamp, '#3a1c00', 0.62)
    g.lineWidth = 3
    for (const l of [[[692, 82], [812, 118], [785, 266], [622, 212], [692, 82]], [[812, 118], [832, 150], [803, 294]], [[785, 266], [803, 294]], [[803, 294], [640, 226], [622, 212]]]) { g.beginPath(); for (const p of l) g.lineTo(...p); g.stroke() }
    g.filter = 'none'
    // threads of the cloth
    g.save()
    g.beginPath()
    for (const p of [[692, 82], [812, 118], [785, 266], [622, 212]]) g.lineTo(...p)
    g.clip()
    g.strokeStyle = 'rgba(90,50,0,.035)'
    g.lineWidth = 1
    for (let i = 0; i < 46; i++) { g.beginPath(); g.moveTo(600 + i * 5.4, 60); g.lineTo(555 + i * 5.4, 300); g.moveTo(600, 40 + i * 5.6); g.lineTo(840, 120 + i * 5.6); g.stroke() }
    g.restore()
    return c
  }
  /** A cat from behind: black, with light caught in the fur along its edge. The top of its head is at (250, 65). */
  const paintCat = (lamp) => {
    const c = canvas(520, 560)
    const g = c.getContext('2d')
    // the outline from the left foot up over the head and down again
    const line = new Path2D('M60 560C62 440 92 352 128 300C122 262 124 214 132 176C131 140 128 108 132 80C152 88 176 108 192 128C224 114 266 114 296 126C310 102 332 72 356 52C364 82 366 120 362 162C378 204 388 246 384 296C420 350 452 440 456 560Z')
    const e = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    e.setAttribute('d', 'M60 560C62 440 92 352 128 300C122 262 124 214 132 176C131 140 128 108 132 80C152 88 176 108 192 128C224 114 266 114 296 126C310 102 332 72 356 52C364 82 366 120 362 162C378 204 388 246 384 296C420 350 452 440 456 560')
    const long = e.getTotalLength()
    const N = 2600
    // the lamp behind it draws its outline
    for (const [w, a, b] of [[16, 0.22, 6], [5, 0.55, 1.6]]) { g.strokeStyle = rgba(blend(lamp, '#ffb070', 0.5), a); g.lineWidth = w; g.filter = `blur(${b}px)`; g.stroke(line) }
    g.filter = 'none'
    for (const pass of [0, 1])
      for (let i = 0; i < N; i++) {
        const at = (i / N) * long
        const [p, q] = [e.getPointAtLength(at), e.getPointAtLength(Math.min(long, at + 2))]
        const a = Math.atan2(q.y - p.y, q.x - p.x) - Math.PI / 2 // outwards
        const h = hash(i * 1.7 + pass * 50)
        const ear = Math.max(Math.exp(-((p.x - 132) ** 2 + (p.y - 90) ** 2) / 700), Math.exp(-((p.x - 356) ** 2 + (p.y - 66) ** 2) / 700))
        const size = (pass ? 5 : 2) + h ** 5 * (pass ? 30 : 7) * (1 + ear * 0.5)
        const lie = (hash(i + 0.4) ** 0.6) * 1.25 * (p.x < 244 ? -1 : 1) // fur lies along the body, only some of it stands off
        const lean = a + lie
        g.strokeStyle = pass ? rgba(blend(lamp, '#ffb070', 0.45), 0.08 + 0.6 * h * hash(i + 0.7) ** 2) : '#050303'
        g.lineWidth = pass ? 0.9 : 2.4
        g.beginPath()
        g.moveTo(p.x - Math.cos(a) * 3, p.y - Math.sin(a) * 3)
        g.quadraticCurveTo(p.x + Math.cos(a + lie * 0.6) * size * 0.6, p.y + Math.sin(a + lie * 0.6) * size * 0.6, p.x + Math.cos(lean) * size, p.y + Math.sin(lean) * size)
        g.stroke()
      }
    g.fillStyle = '#050303'
    g.fill(line)
    return c
  }
  /** The keys with their light. The letters are the ones on any keyboard. */
  const paintKeys = () => {
    const c = canvas(1600, 640)
    const g = c.getContext('2d')
    const rows = [['esc', ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`), ''], [...'`1234567890-=', 'delete'], ['tab', ...'QWERTYUIOP[]\\'], ['caps', ..."ASDFGHJKL;'", 'return'], ['shift', ...'ZXCVBNM,./', 'shift'], ['fn', 'control', 'option', 'command', ' ', 'command', 'option', '<', '>']]
    const wide = { delete: 1.5, tab: 1.5, caps: 1.75, return: 1.75, shift: 2.25, command: 1.25, ' ': 5 }
    const high = (624 - 5 * 9) / 5.6
    let y = 8
    rows.forEach((row, i) => {
      const h = high * (i ? 1 : 0.6)
      const sum = row.reduce((s, k) => s + (wide[k] ?? 1), 0)
      const one = (1584 - (row.length - 1) * 9) / sum
      let x = 8
      for (const k of row) {
        const w = one * (wide[k] ?? 1)
        g.fillStyle = 'rgba(16,14,14,.96)'
        g.beginPath()
        g.roundRect(x, y, w, h, 11)
        g.fill()
        g.fillStyle = 'rgba(255,235,210,.05)'
        g.fillRect(x + 8, y, w - 16, 2)
        g.fillStyle = 'rgba(255,250,240,.88)'
        g.textAlign = 'center'
        g.font = `500 ${k.length > 1 ? 17 : 30}px 'Reel Sans'`
        g.fillText(k, x + w / 2, k.length > 1 ? y + h - 11 : y + h / 2 + 10)
        x += w + 9
      }
      y += h + 9
    })
    return c
  }

  // ---- the pass ----
  /** The 3x3 matrix that takes the unit square to four corners: top left, top right, bottom right, bottom left. */
  const square = ([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) => {
    const [dx1, dx2, sx, dy1, dy2, sy] = [x1 - x2, x3 - x2, x0 - x1 + x2 - x3, y1 - y2, y3 - y2, y0 - y1 + y2 - y3]
    const d = dx1 * dy2 - dx2 * dy1
    const [g, h] = [(sx * dy2 - dx2 * sy) / d, (dx1 * sy - sx * dy1) / d]
    return new T.Matrix3().set(x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1)
  }
  /** Where a picture w x h lies whose point (px, py) is at (x, y), turned and scaled: room to picture, 0 to 1. */
  const lies = (w, h, px, py, x, y, s, turn) => {
    const [c, n] = [Math.cos(turn) * s, Math.sin(turn) * s]
    return new T.Matrix3().set(c * w, -n * h, x - c * px + n * py, n * w, c * h, y - n * px - c * py, 0, 0, 1).invert()
  }
  const texture = (img, mips = false) => {
    const t = new T.CanvasTexture(img)
    t.colorSpace = T.NoColorSpace
    t.generateMipmaps = mips
    t.minFilter = mips ? T.LinearMipmapLinearFilter : T.LinearFilter
    t.flipY = false
    t.premultiplyAlpha = true
    return t
  }
  const boot = (renderer, look, hands) => {
    R = renderer
    cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    near = canvas(160, 100)
    far = canvas(160, 100)
    const wall = paintWall(look)
    const u = {
      wall: texture(wall, true), keys: texture(paintKeys(), true), cat: texture(paintCat(look.lamp), true), hover: texture(hands[0], true), press: texture(hands[1], true),
      near: texture(near), far: texture(far, true), screen: null,
    }
    for (const n of ['view', 'light']) u[n] = new T.Vector4()
    for (const n of ['toWall', 'toKeys', 'toCat', 'toHover', 'toPress', 'toScreen', 'toLid']) u[n] = new T.Matrix3()
    for (const n of ['hy', 'k', 'pressed', 'handOn', 'catOn', 'f', 'px']) u[n] = 0
    mat = new T.ShaderMaterial({
      glslVersion: T.GLSL3, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: Object.fromEntries(Object.entries(u).map(([k, value]) => [k, { value }])),
      // avg: about how bright the screen is, from the smallest picture of its glow, of which a quarter is the screen
      vertexShader: 'out vec2 v; flat out vec3 avg; uniform sampler2D far; uniform vec4 light; void main() { v = uv; avg = textureLod(far, vec2(.5), 8.).rgb * 4. * light.a; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `
        in vec2 v; flat in vec3 avg; out vec4 o;
        uniform sampler2D wall, keys, cat, hover, press, near, far, screen;
        uniform vec4 view, light;
        uniform mat3 toWall, toKeys, toCat, toHover, toPress, toScreen, toLid;
        uniform float hy, k, pressed, handOn, catOn, f, px;
        vec2 at(mat3 m, vec2 p) { vec3 q = m * vec3(p, 1.); return q.xy / q.z; }
        bool holds(vec2 u) { return u.x > 0. && u.y > 0. && u.x < 1. && u.y < 1.; }
        vec4 pic(sampler2D s, vec2 u) { vec4 c = texture(s, u); return holds(u) ? c : vec4(0.); }
        float noise(vec2 p) { return fract(sin(dot(mod(p, 1024.), vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec2 p = view.xy + vec2(v.x, 1. - v.y) * view.zw;
          vec3 c = texture(wall, at(toWall, p)).rgb;
          vec4 t = pic(cat, at(toCat, p)) * catOn * step(.02, at(toLid, p).x); // nothing of it beside the lid
          c = c * (1. - t.a) + t.rgb * .8;
          // the desk, with what the screen throws on it
          float fall = clamp(1. - (p.y - hy) / (760. * k), 0., 1.);
          vec3 desk = vec3(.026, .017, .013) * (1. - .5 * fall) + vec3(.012, .006, .004) + avg * pow(fall, 2.2) * .085 + vec3(.012, .004, 0.) * (1. - fall);
          c = mix(c, desk, smoothstep(hy - 3., hy + 3., p.y));
          // the lid: 1000 x 600 with round upper corners
          vec2 l = at(toLid, p) * vec2(1000., 600.);
          vec2 q = abs(l - vec2(500., 313.)) - vec2(474., 287.);
          float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - 26.;
          d = max(d, l.y - 600.);
          c = mix(c, vec3(.012, .010, .010), 1. - smoothstep(-1.2, 1.2, d));
          c += vec3(.075, .05, .02) * smoothstep(3., 0., abs(l.y - 1.5)) * step(30., l.x) * step(l.x, 970.) * .8;
          vec4 y = pic(keys, at(toKeys, p));
          c = c * (1. - y.a * .9) + y.rgb * .9 * .62 + y.a * avg * fall * fall * fall * .05;
          // the screen and its light
          vec2 s = at(toScreen, p);
          vec2 e = fwidth(s);
          vec2 in2 = smoothstep(vec2(0.), e, s) * smoothstep(vec2(0.), e, 1. - s);
          float on = in2.x * in2.y;
          c = mix(c, texture(screen, clamp(s, 0., 1.)).rgb * light.a * .97 + .008, on);
          vec2 b = (s + .5) / 2.;
          if (holds(b)) c += (texture(near, b).rgb * .05 + texture(far, b).rgb * .085) * light.a;
          vec4 a = pic(hover, at(toHover, p)) * (1. - pressed) * handOn;
          c = c * (1. - a.a) + a.rgb * (vec3(1.) + avg * 1.2) * vec3(.3, .24, .205);
          a = pic(press, at(toPress, p)) * pressed * handOn;
          c = c * (1. - a.a) + a.rgb * (vec3(1.) + avg * 1.2) * vec3(.3, .24, .205);
          // the lens
          vec2 w = (p - vec2(540., 900.)) / vec2(760. * max(1., view.z / 1080.), 1350.);
          c *= (1. - .34 * dot(w, w)) * (1. + .012 * sin(f * .021) + .006 * sin(f * .13));
          float lum = dot(c, vec3(.333));
          vec2 g = floor(p / 1.4) + vec2(mod(f * 61., 977.), mod(f * 37., 991.));
          float n = noise(g) + noise(g + 71.) + noise(g + 13.) - 1.5;
          c += n * 1.5 * (.006 + .007 * clamp(1. - lum * 2., 0., 1.));
          c = c / (1. + .05 * c) * 1.05 - .0035;
          o = vec4(clamp(c, 0., 1.), 1.);
        }`,
    })
    quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat)
    quad.frustumCulled = false
    small = { near: near.getContext('2d'), far: far.getContext('2d') }
  }
  // ---- at a moment ----
  /** The room as it is held at Frame c of the hand camera (1 to 1608; later it goes back the same way). */
  const held = (c) => {
    const n = moves.room[0].length - 1
    let i = Math.max(0, (c - 1) / 2) % (2 * n)
    if (i > n) i = 2 * n - i
    const [a, b] = [Math.floor(i), Math.min(n, Math.floor(i) + 1)]
    return moves.room.map((l) => mix(l[a], l[b], i - a))
  }
  // the screen opens as a phone's eye catches up: no bright jolt where a new world comes in
  const EYE = [[630, 1], [631, 0.7], [640, 0.92], [652, 1], [950, 1], [953, 0.86], [957, 0.66], [964, 0.8], [976, 0.9], [1054, 0.92], [1062, 1], [1143, 1], [1147, 0.66], [1156, 0.84], [1170, 0.93], [1607, 1]]
  const CAT = [[1, 200, 440], [4, 220, 400], [10, 265, 310], [18, 323, 250], [26, 343, 210], [34, 383, 160], [42, 413, 117], [50, 407, 110], [60, 420, 112], [70, 417, 143], [80, 387, 183], [95, 357, 220], [110, 343, 233], [130, 350, 260], [160, 440, 343], [190, 520, 377], [220, 527, 410], [246, 533, 455]]
  const HAND = [[1, 800, 1050], [10, 670, 1135], [20, 640, 1175], [30, 685, 1210], [40, 730, 1200], [50, 700, 1225], [60, 675, 1140], [70, 595, 1135], [76, 490, 1200], [80, 460, 1290], [84, 530, 1475], [88, 550, 1700], [94, 560, 2000]]
  const AGAIN = [[1553, 770, 1950], [1556, 760, 1685], [1560, 780, 1590], [1564, 750, 1540], [1568, 700, 1525], [1572, 645, 1535], [1576, 615, 1535], [1580, 560, 1490], [1584, 880, 1440], [1590, 1250, 1420]]
  const way = (list, f, i) => keys(f, ...list.map((p) => [p[0], p[i]]))
  /**
   * Draws the room on g, w x h pixels. view: the part of the room that is seen, [x, y, width, height]. screen: a canvas with the picture on
   * the laptop. f: Frame of the film, for the light and the hands. c: Frame of the hand camera. cat, hand: whether they are there.
   */
  const draw = (g, w, h, { view, screen, f, c, cat, hand }) => {
    const u = mat.uniforms
    const [ax, ay, bx, by, cx, cy, dx, dy, lx, ly, lw, turn] = held(c)
    if (u.screen.value?.image !== screen) { u.screen.value?.dispose(); u.screen.value = texture(screen) }
    u.screen.value.needsUpdate = true
    // its glow: the picture small and soft, with dark all round
    for (const [ctx, blur] of [[small.near, 2], [small.far, 10]]) {
      ctx.reset()
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, 160, 100)
      ctx.filter = `blur(${blur}px)`
      ctx.drawImage(screen, 40, 25, 80, 50)
    }
    u.near.value.needsUpdate = u.far.value.needsUpdate = true
    const k = (bx - ax) / 1035
    const eye = keys(f, ...EYE)
    u.view.value.set(...view)
    u.light.value.set(0, 0, 0, eye)
    u.toScreen.value.copy(square([[ax, ay], [bx, by], [cx, cy], [dx, dy]])).invert()
    u.toLid.value.copy(square([[ax - 13 * k, ay - 68 * k], [bx + 13 * k, by - 68 * k], [cx + 16 * k, cy + 34 * k], [dx - 16 * k, dy + 34 * k]])).invert()
    u.toKeys.value.copy(square([[dx + 42 * k, dy + 118 * k], [cx - 18 * k, cy + 118 * k], [cx + 6 * k, cy + 362 * k], [dx + 12 * k, dy + 362 * k]])).invert()
    u.toWall.value.copy(lies(WALL.w, WALL.h, LAMP[0] - WALL.x, LAMP[1] - WALL.y, lx, ly, lw / LAMP[2], ((turn - LAMP[3]) * Math.PI) / 180))
    u.hy.value = (cy + dy) / 2 + 30 * k
    u.k.value = k
    u.f.value = Math.floor(f)
    u.catOn.value = cat && f < 246 ? 1 : 0
    if (cat) u.toCat.value.copy(lies(520, 560, 244, 66, way(CAT, f, 1), way(CAT, f, 2), 1, ((keys(f, [1, 8], [42, 0], [70, -3], [95, 3], [130, 6], [190, -4], [246, -6]) + 0.8 * Math.sin(f * 0.07)) * Math.PI) / 180))
    const list = hand && f <= 94 ? HAND : hand && f >= 1553 && f < 1592 ? AGAIN : null
    u.handOn.value = list ? 1 : 0
    if (list) {
      u.pressed.value = list === HAND ? ss(70, 79, f) : 1
      // the tip of the finger sits elsewhere in the two pictures
      for (const [m, x, y] of [[u.toHover, 290, 55], [u.toPress, 300, 215]]) m.value.copy(lies(890, 890, x, y, way(list, f, 1), way(list, f, 2), 1, (-2 * Math.sin(f * 0.05) * Math.PI) / 180))
    }
    const [vw, vh] = [Math.round(w), Math.round(h)]
    const tone = R.toneMapping
    R.toneMapping = T.NoToneMapping
    R.setViewport(0, 0, vw, vh)
    R.setScissor(0, 0, vw, vh)
    R.setScissorTest(true)
    R.render(quad, cam)
    R.toneMapping = tone
    g.drawImage(R.domElement, 0, R.domElement.height - vh, vw, vh, 0, 0, vw, vh)
  }
  return { boot, draw, held }
})()
