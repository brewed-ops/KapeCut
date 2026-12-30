// The motion helper of this Style. A Scene loads it after kc-parts.js, before its own script. Words, places, sizes, colours and
// times come from the Parts it is given, so what the user changes by hand shows. The font is found beside this file.
//
//   window.renderAt = kcParts(parts, motion.film((u, parts) => ({ sky, back, panes, front, cam, glass, over })))
//
// A Scene says what stands in the light, and this file is the light. From far to near:
//   sky    the soft bands of light: { ground, a, b, c, base, tall, up, wave }
//   back   (g) => what lies behind the panes, drawn in 2D (words, marks)
//   panes  frosted sheets: [{ x, y, w, h, r, frost, tint, lit, k, turn }]
//   front  (g) => what stands on the panes, sharp
//   cam    the board that all of this is on, turned in the room: { rx, ry, rz, x, y, zoom }
//   glass  the clear one, solid glass, bends all that is behind it: { x, y, h, turn, lean, squash, fill, seen, look, open, band, k }
//   over   (g) => what lies on the lens
const motion = (() => {
  const here = document.currentScript.src
  const near = (file) => new URL(file, here).href
  const faces = [new FontFace('Glass Sans', `url("${near('fonts/instrument-sans.woff2')}")`, { weight: '400 700', stretch: '75% 100%' })]
  faces.forEach((f) => document.fonts.add(f))
  const C = { night: '#020308', navy: '#16264c', amber: '#e08a06', steel: '#8fc0d6', paper: '#fbfbfd', cyan: '#5fe6e6', orchid: '#c46cf0', violet: '#8a78e6', ink: '#0c0d12', white: '#f6f7fb', red: '#ef2b22' }

  // ---- numbers ----
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k))
  const out = (k, n = 5) => 1 - (1 - clamp(k)) ** n
  const into = (k, n = 3) => clamp(k) ** n
  const both = (k, n = 3) => ((k = clamp(k)), k < 0.5 ? (2 * k) ** n / 2 : 1 - (2 - 2 * k) ** n / 2)
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))
  /** 0 to 1, s seconds after it was let go, past its place and back. */
  const spring = (s, speed = 14, dies = 8) => (s <= 0 ? 0 : 1 - Math.exp(-dies * s) * (Math.cos(speed * s) + (dies / speed) * Math.sin(speed * s)))
  const ringing = (s, speed = 20, dies = 7) => (s <= 0 ? 0 : Math.exp(-dies * s) * Math.sin(speed * s))
  /** A value along [[t, value, ease], ...]; numbers or lists. The ease belongs to the stretch that ends there. */
  const along = (keys, t, ease = smooth) => {
    const at = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => mix(v, b[i], k)) : mix(a, b, k))
    if (t <= keys[0][0]) return keys[0][1]
    for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) return at(keys[i - 1][1], keys[i][1], (keys[i][2] ?? ease)((t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0])))
    return keys.at(-1)[1]
  }
  const rgb = (c) => (c.length === 4 ? [...c.slice(1)].map((v) => parseInt(v + v, 16)) : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
  const blend = (a, b, k) => '#' + rgb(a).map((v, i) => Math.round(mix(v, rgb(b)[i], clamp(k))).toString(16).padStart(2, '0')).join('')

  // ---- the page ----
  let main, W, H, S, scale
  const sheets = new Map()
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

  // ---- light ----
  const PANES = 12
  const COMMON = `precision highp float;
    uniform vec2 size; uniform float unit, time; uniform vec3 ground, ca, cb, cc; uniform vec4 band; uniform float up;
    vec3 lin(vec3 c){ return pow(max(c, 0.), vec3(2.2)); } vec3 dev(vec3 c){ return pow(max(c, 0.), vec3(1. / 2.2)); }
    float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float n1(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y); }
    // soft bands of light: ground, then a, b, c, one after the other
    vec3 sky(vec2 p){ float t = time; float w = (n1(vec2(p.x * 1.3 + t * .16, t * .11)) - .5) * 1.1 + (n1(vec2(p.x * 3.1 - t * .21, 7. + t * .17)) - .5) * .42;
      float s = (p.y * up - band.x + band.z * w) / band.y + band.w * p.x; vec3 c = ground; c = mix(c, ca, smoothstep(0., .42, s)); c = mix(c, cb, smoothstep(.3, .72, s)); c = mix(c, cc, smoothstep(.68, 1.12, s)); return c; }`
  const BOARD = `${COMMON}
    uniform sampler2D B, F; uniform mat3 cam; uniform vec4 pb[${PANES}]; uniform vec4 pm[${PANES}]; uniform vec4 pc[${PANES}]; uniform vec2 pt[${PANES}];
    vec4 tex(sampler2D s, vec2 p){ vec2 q = p * unit / size + .5; if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) return vec4(0.); return texture2D(s, q); }
    vec3 over(vec3 c, vec4 t){ float a = pow(t.a, 1.45); return c * (1. - a) + lin(t.rgb / max(t.a, .001)) * a; } // blur ends softly
    void main(){
      vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y), P = (px - size * .5) / unit;
      vec3 q3 = cam * vec3(P, 1.); vec2 p = q3.xy / q3.z; float ok = step(0., q3.z);
      vec3 base = sky(P); vec3 col = over(base, tex(B, p) * ok);
      for (int i = 0; i < ${PANES}; i++) {
        if (pm[i].w <= 0.) continue;
        vec2 e = p - pb[i].xy; float cs = cos(pt[i].x), sn = sin(pt[i].x); e = mat2(cs, -sn, sn, cs) * e;
        vec2 d2 = abs(e) - pb[i].zw * .5 + pm[i].x; float d = length(max(d2, 0.)) + min(max(d2.x, d2.y), 0.) - pm[i].x;
        float aa = 1.4 / unit; float k = pm[i].w;
        // what it stands off from: a wide soft shadow
        col *= 1. - .42 * k * exp(-max(d, 0.) * 14.) * step(0., d) * pt[i].y;
        float in_ = smoothstep(aa, -aa, d) * k; if (in_ <= 0.) continue;
        // frosted: what is behind it, spread
        vec3 f = vec3(0.); float edge = exp(d * 46.); vec2 n = normalize(e / (pb[i].zw * .5) + 1e-4);
        for (int j = 0; j < 18; j++) { float a = float(j) * 2.4 + h1(px) * .35, r = sqrt((float(j) + .4) / 18.) * pm[i].y; vec2 o = vec2(cos(a), sin(a)) * r - n * edge * .05; f += over(sky(P + o * 2.4), tex(B, p + o) * ok); }
        f /= 18.; vec3 tint = lin(pc[i].rgb);
        vec3 g = mix(f, tint, pc[i].a) + f * .10;
        float v = clamp((e.y / pb[i].w) + .5, 0., 1.);
        g += (sky(P + vec2(0., .32)) * .55 + .02) * pow(v, 3.) * .30;                        // light comes in from below
        float line = smoothstep(aa * 2.2, 0., abs(d + aa * 1.3));
        vec3 rim = (sky(P - n * .35 * up) * 1.1 + .13 + pm[i].z) * (.35 + .65 * pow(abs(dot(n, normalize(vec2(-.5, -.86)))), 2.));
        g += rim * line; g += rim * .28 * exp(d * 60.);
        col = mix(col, g, in_);
      }
      col = over(col, tex(F, p) * ok);
      gl_FragColor = vec4(dev(col), 1.);
    }`
  const SOLID = `${COMMON}
    uniform sampler2D A; uniform vec4 at; uniform vec4 pose; uniform vec4 state; uniform vec4 face; uniform vec3 bandc, core; uniform float grain, far; uniform sampler2D D, E; uniform float own, deep;
    float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
    float seg(vec2 p, vec2 a, vec2 b){ vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0., 1.)); }
    float tails(vec2 p){ float w = .018 * sin(time * 5. + p.x * 9.); return min(seg(p, vec2(.35, -.215), vec2(.50, -.285 + w)) - .017 - max(p.x - .35, 0.) * .10, seg(p, vec2(.35, -.205), vec2(.485, -.125 + w)) - .015 - max(p.x - .35, 0.) * .10); }
    // a shape of the film's own: how far each point is from its edge, 1.5 wide, two bytes to a point
    float dist(vec2 i){ vec4 t = texture2D(D, (clamp(i, vec2(0.), vec2(255.)) + .5) / 256.); return (t.r * 255. * 256. + t.g * 255.) / 65535. * 2. - 1.; }
    float mine(vec2 p){ vec2 q = (p / 1.5 + .5) * 256. - .5, i = floor(q), f = q - i; float out_ = length(max(abs(p) - .745, 0.)); return mix(mix(dist(i), dist(i + vec2(1, 0)), f.x), mix(dist(i + vec2(0, 1)), dist(i + 1.), f.x), f.y) + out_; }
    // the ghost, 1 high, its middle at 0
    float shape(vec2 p){
      if (own > .5) return mine(p);
      float dome = length(p - vec2(0., -.14)) - .36; float hw = .36 + .035 * clamp((p.y + .14) / .5, 0., 1.);
      float hem = .455 + .040 * cos(p.x / .375 * 6.2832 + 3.1416 + sin(time * 2.6) * .55) ; vec2 q = vec2(abs(p.x) - hw, (p.y - hem) * .86);
      float side = length(max(q + .06, 0.)) + min(max(q.x + .06, q.y + .06), 0.) - .06; float b = p.y < -.14 ? dome : side;
      float a = min(seg(p, vec2(-.38, .12), vec2(-.425, .185)), seg(p, vec2(.38, .12), vec2(.425, .185))) - .047; return smin(b, a, .055); }
    float hi(vec2 p){ float d = shape(p); float t = clamp(-d / deep, 0., 1.); return .26 * (deep / .30) * sqrt(max(0., 1. - (1. - t) * (1. - t))); }
    vec3 behind(vec2 P){ vec2 q = P * unit / size + .5; vec2 m = vec2(1.) - abs(1. - abs(mod(q, 2.)));  m = clamp(m, .001, .999); return lin(texture2D(A, vec2(m.x, 1. - m.y)).rgb); }
    void main(){
      vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y), P = (px - size * .5) / unit; vec3 col = lin(texture2D(A, vec2(px.x, size.y - px.y) / size).rgb);
      if (at.w > 0.) {
        vec2 e = (P - at.xy) / at.z; float c = cos(pose.x), s = sin(pose.x); e = mat2(c, -s, s, c) * e; e.x -= pose.y * (.5 - e.y); e.y = .5 - (.5 - e.y) / pose.z; e.x *= sqrt(pose.z);
        float d = shape(e); float tl = tails(e); float w = 1.5 / (unit * at.z);
        // light that went through it lies on the ground behind
        col *= 1. - .30 * at.w * smoothstep(.16, .0, max(d, 0.)) * step(0., d); col += core * .17 * state.x * exp(-max(d, 0.) * 8.) * at.w * step(0., d);
        float in_ = smoothstep(w, -w, d) * at.w;
        if (in_ > 0.) {
          vec2 q = e; float h = .006; vec3 n = normalize(vec3(hi(q - vec2(h, 0.)) - hi(q + vec2(h, 0.)), hi(q - vec2(0., h)) - hi(q + vec2(0., h)), 2. * h));
          float z = hi(q); vec3 g = vec3(0.), ws = vec3(0.);
          for (int i = 0; i < 9; i++) { float f = float(i) / 8.; float ior = mix(1.30, 1.44, f) ; vec3 r = refract(vec3(0., 0., -1.), n, 1. / ior); vec2 o = r.xy / max(.3, -r.z) * (z + .30) * at.z * 1.15;
            vec3 wt = vec3(smoothstep(.62, 0., f), 1. - abs(f - .5) * 1.9, smoothstep(.38, 1., f)); g += behind(P + o) * wt; ws += wt; }
          g /= ws;
          float fr = pow(1. - n.z, 2.6); vec3 r = reflect(vec3(0., 0., -1.), n);
          vec3 env = sky(P + r.xy * .9) * 1.0 + .05;
          float key = smoothstep(.80, .97, dot(n, normalize(vec3(-.55, -.72, .42)))) ; float win = smoothstep(.02, .05, .13 - abs(dot(n.xy, vec2(.8, -.6)) * .9)) * key;
          float day = dot(ground, vec3(.33)); g = g * (.95 - (.45 + .5 * day) * fr) + env * fr * (1.15 - .95 * day); g *= 1. - day * .16 * smoothstep(.075, .0, -d);
          float round_ = atan(n.y, n.x); vec3 film = mix(lin(vec3(.36, .92, .95)), lin(vec3(.98, .62, .95)), .5 + .5 * sin(round_ + 1.1 + 2.4 * (1. - n.z))); g = mix(g, g * film * 1.25, day * smoothstep(.02, .55, 1. - n.z) * .8); // on a pale ground glass is seen by its colours g += vec3(.95, .98, 1.) * (.62 * win + .16 * key * fr);
          g += vec3(.75, .85, 1.) * .20 * smoothstep(.030, .0, -d);
          // the light in it: from the hem up
          float lv = smoothstep(-.09, .09, e.y - mix(.62, -.66, state.x) + .02 * sin(e.x * 16. + time * 4.)); float r0 = length(e - vec2(.02, .02)) ;
          vec3 pearl = mix(vec3(1., .90, .97), core, smoothstep(.12, .62, length(e - vec2(-.10, -.02)))); pearl = mix(pearl, lin(vec3(.36, .92, .94)), smoothstep(.16, .0, -d) * .75 * (.4 + .6 * smoothstep(-.3, .3, -e.x - e.y)));
          pearl *= .80 + .32 * n.z; pearl += .5 * win + .12 * fr; g = mix(g, pearl, lv * .93 * step(.001, state.x));
          g += core * 1.6 * exp(-pow((e.y - mix(.62, -.66, state.x)) * 16., 2.)) * step(.001, state.x) * (1. - step(.999, state.x));
          // what makes it somebody
          if (own > .5) { vec4 pt = texture2D(E, clamp(e / 1.5 + .5, 0., 1.)); vec3 mc = lin(pt.rgb / max(pt.a, .001)) * (.72 + .36 * n.z) + .45 * win; g = mix(g, mc, pt.a * state.y * mix(.14, 1., lv * step(.001, state.x))); }
          float see = state.y * (1. - own); float by = e.y + .185 + .020 * cos(e.x * 4.2); float b = smoothstep(.043, .037, abs(by)); vec3 bc = bandc * (.55 + .6 * n.z) + bandc * win; g = mix(g, mix(g * bandc * 3.2 + bandc * .12, bc, .35 + .6 * state.x), b * see);
          vec2 ey = vec2(abs(e.x - face.x * .5) - .128, e.y + .005 - face.y * .5) ; float op = max(face.z, .10); float ed = length(ey / vec2(.032, .055 * op)) - 1.; float eye = smoothstep(.06, -.06, ed * 1.); if (face.z < .16) { vec2 lid = ey + vec2(0., .016); float lr = length(lid); eye = smoothstep(.0085, .0055, abs(lr - .034)) * smoothstep(.40, .62, lid.y / max(lr, .001)); } 
          vec3 ink = vec3(.006, .005, .010); g = mix(g, ink, eye * see); vec2 gm = vec2(e.x - face.x * .5, e.y + .005 - face.y * .5); float gi = max(smoothstep(.0125, .0095, length(gm - vec2(-.136 + face.x * .1, -.022))), smoothstep(.0125, .0095, length(gm - vec2(.120 + face.x * .1, -.022)))); g = mix(g, vec3(1.), gi * see * step(.5, op));
          vec2 mo = e - vec2(face.x * .5, .058 + face.y * .5); float mr = length(mo - vec2(0., -.045 + .0 * face.w)); float mth = smoothstep(.0075, .0045, abs(mr - .055)) * smoothstep(.55, .72, (mo.y + .045) / max(mr, .001)); g = mix(g, ink, mth * see * face.w);
          col = mix(col, g, in_);
        }
        float tk = smoothstep(w, -w, tl) * step(0., d) * at.w * state.y * (1. - own); col = mix(col, bandc * (.75 + .5 * smoothstep(.0, -.02, tl)) * mix(.55, 1., state.x), tk * mix(.8, 1., state.x));
      }
      vec2 z = P / vec2(size.x / size.y, 1.) ; col *= 1. - far * smoothstep(.35, .85, length(z));
      col = dev(col); col += (h1(px + fract(time * 3.1) * 71.) - .5) * grain; gl_FragColor = vec4(col, 1.);
    }`
  let gl
  const programs = {}
  let screen
  const start = () => {
    const c = sheet('gl')
    gl = c.getContext('webgl', { preserveDrawingBuffer: true, antialias: false, alpha: false, premultipliedAlpha: false })
    if (!gl) throw new Error('This Style draws light with WebGL, and this browser has none.')
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    for (const [name, text] of [['board', BOARD], ['solid', SOLID]]) {
      const program = gl.createProgram()
      for (const [kind, src] of [[gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }'], [gl.FRAGMENT_SHADER, text]]) {
        const s = gl.createShader(kind)
        gl.shaderSource(s, src)
        gl.compileShader(s)
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`${name}: ${gl.getShaderInfoLog(s)}`)
        gl.attachShader(program, s)
      }
      gl.bindAttribLocation(program, 0, 'p')
      gl.linkProgram(program)
      const at = {}
      programs[name] = { program, at: (n) => (at[n] ??= gl.getUniformLocation(program, n)) }
    }
    const texture = (w, h) => {
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
      if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      return t
    }
    screen = { back: texture(), front: texture(), board: texture(c.width, c.height), to: gl.createFramebuffer() }
    gl.bindFramebuffer(gl.FRAMEBUFFER, screen.to)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, screen.board, 0)
    gl.viewport(0, 0, c.width, c.height)
    screen.shape = texture()
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, own.shape ? distances() : null)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST)
    screen.look = texture(1, 1)
  }
  // ---- a clear one of this film's own ----
  const own = {}
  let deep = 0.3
  /**
   * What this film brings instead of Wispy. Call it once in every Scene, right after motion.page(), with the same things.
   * shape: its outline, one SVG path, 1000 high, its middle at 0, 0, at most 1300 wide. Holes count (evenodd).
   * look(g, { open, look, smile, now }): its colours and its face for the moments when the light is on, painted over that shape in the same
   * measures. open: 0 to 1, how open its eyes are; look: [x, y], where they look; smile: 0 to 1.
   */
  const yours = (mine) => {
    Object.assign(own, mine)
    own.path = new Path2D(mine.shape)
  }
  /** How far each of 256 x 256 points is from the edge of the shape, under 0 inside, a little rounded, as two bytes each. */
  const distances = () => {
    const N = 256
    const c = Object.assign(document.createElement('canvas'), { width: N, height: N })
    const g = c.getContext('2d', { willReadFrequently: true })
    g.setTransform(N / 1500, 0, 0, N / 1500, N / 2, N / 2)
    g.fill(own.path, 'evenodd')
    const alpha = g.getImageData(0, 0, N, N).data
    const inside = Float32Array.from({ length: N * N }, (_, i) => alpha[i * 4 + 3] / 255)
    // the way to the nearest point of the other side, one row at a time and then one column at a time
    const far = (from) => {
      const d = Float32Array.from(inside, (a) => (from(a) ? 0 : 1e6))
      const line = (at) => {
        const f = Array.from({ length: N }, (_, i) => d[at(i)])
        for (let i = 0; i < N; i++) {
          let best = f[i]
          for (let k = 1; k * k < best && k < N; k++) best = Math.min(best, (f[i - k] ?? 1e6) + k * k, (f[i + k] ?? 1e6) + k * k)
          d[at(i)] = best
        }
      }
      for (let y = 0; y < N; y++) line((i) => y * N + i)
      for (let x = 0; x < N; x++) line((i) => i * N + x)
      return d
    }
    const [toIn, toOut] = [far((a) => a >= 0.5), far((a) => a < 0.5)]
    let field = toIn.map((v, i) => (Math.sqrt(v) - Math.sqrt(toOut[i]) + (v > 0 ? -0.5 : 0.5)) * (1.5 / N))
    // soft along its ridges, as poured glass is
    for (let pass = 0; pass < 3; pass++)
      for (const step of [1, N]) field = field.map((v, i) => (field[i - 2 * step] ?? v) * 0.1 + (field[i - step] ?? v) * 0.2 + v * 0.4 + (field[i + step] ?? v) * 0.2 + (field[i + 2 * step] ?? v) * 0.1)
    deep = clamp(-field.reduce((a, b) => Math.min(a, b), 0) * 0.85, 0.06, 0.3)
    const bytes = new Uint8Array(N * N * 4)
    field.forEach((v, i) => {
      const n = Math.round(clamp(v / 2 + 0.5) * 65535)
      bytes.set([n >> 8, n & 255, 0, 255], i * 4)
    })
    return bytes
  }
  /** From the picture to the board, as the camera sees it: both in parts of S from the middle. And the way back. */
  const LENS = 2.4
  const board = ({ rx = 0, ry = 0, rz = 0, x = 0, y = 0, zoom = 1 } = {}) => {
    const [a, b, c, d, e, f] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)]
    // the two directions of the board in the room, and its middle
    const U = [c * e, a * f + b * d * e, b * f - a * d * e]
    const V = [-c * f, a * e - b * d * f, b * e + a * d * f]
    const D = LENS / zoom
    // picture = LENS * (T + p.x U + p.y V).xy / (D + (p.x U + p.y V).z), with p measured from x, y
    const m = [LENS * U[0], LENS * V[0], 0, LENS * U[1], LENS * V[1], 0, U[2], V[2], D] // rows
    const shift = [1, 0, -x, 0, 1, -y, 0, 0, 1]
    const mul = (p, q) => Array.from({ length: 9 }, (_, i) => [0, 1, 2].reduce((s, k) => s + p[Math.floor(i / 3) * 3 + k] * q[k * 3 + (i % 3)], 0))
    const M = mul(m, shift)
    const [p, q, r, s, t, u, v, w, z] = M
    const det = p * (t * z - u * w) - q * (s * z - u * v) + r * (s * w - t * v)
    const inv = [t * z - u * w, r * w - q * z, q * u - r * t, u * v - s * z, p * z - r * v, r * s - p * u, s * w - t * v, q * v - p * w, p * t - q * s].map((n) => n / det)
    return { M, inv }
  }
  const spot = (cam, [x, y]) => {
    const { M } = board(cam)
    const [a, b] = [(x - W / 2) / S, (y - H / 2) / S]
    const w = M[6] * a + M[7] * b + M[8]
    return [W / 2 + (S * (M[0] * a + M[1] * b + M[2])) / w, H / 2 + (S * (M[3] * a + M[4] * b + M[5])) / w]
  }
  const lin = (hex) => rgb(hex).map((v) => (v / 255) ** 2.2)
  const paint = (name, draw) => {
    const g = sheet(name).getContext('2d')
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, g.canvas.width, g.canvas.height)
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.globalAlpha = 1
    g.filter = 'none'
    draw?.(g)
    return g.canvas
  }
  const render = (u, look) => {
    if (gl === undefined) start()
    const c = gl.canvas
    const unit = S * scale
    const { ground = C.night, a = C.navy, b = C.amber, c: c3 = C.steel, base = 0.12, tall = 0.5, up = 1, wave = 0.22, slant = 0 } = look.sky ?? {}
    const light = (p) => {
      gl.useProgram(p.program)
      gl.uniform2f(p.at('size'), c.width, c.height)
      gl.uniform1f(p.at('unit'), unit)
      gl.uniform1f(p.at('time'), u + (look.sky?.at ?? 0))
      gl.uniform3f(p.at('ground'), ...lin(ground))
      gl.uniform3f(p.at('ca'), ...lin(a))
      gl.uniform3f(p.at('cb'), ...lin(b))
      gl.uniform3f(p.at('cc'), ...lin(c3))
      gl.uniform4f(p.at('band'), base, tall, wave, slant)
      gl.uniform1f(p.at('up'), up)
    }
    const bind = (n, t, source) => {
      gl.activeTexture(gl.TEXTURE0 + n)
      gl.bindTexture(gl.TEXTURE_2D, t)
      if (source) gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true), gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    }
    const B = programs.board
    light(B)
    bind(0, screen.back, paint('back', look.back))
    bind(1, screen.front, paint('front', look.front))
    gl.uniform1i(B.at('B'), 0)
    gl.uniform1i(B.at('F'), 1)
    const { inv } = board(look.cam)
    gl.uniformMatrix3fv(B.at('cam'), false, [inv[0], inv[3], inv[6], inv[1], inv[4], inv[7], inv[2], inv[5], inv[8]])
    const all = Array.from({ length: PANES }, (_, i) => look.panes?.[i])
    gl.uniform4fv(B.at('pb'), all.flatMap((p) => (p ? [(p.x + p.w / 2 - W / 2) / S, (p.y + p.h / 2 - H / 2) / S, p.w / S, p.h / S] : [0, 0, 1, 1])))
    gl.uniform4fv(B.at('pm'), all.flatMap((p) => (p ? [Math.min(p.r ?? S * 0.03, p.w / 2, p.h / 2) / S, p.frost ?? 0.045, p.lit ?? 0, p.k ?? 1] : [0, 0, 0, 0])))
    gl.uniform4fv(B.at('pc'), all.flatMap((p) => (p ? [...rgb(p.color ?? '#101117').map((v) => v / 255), p.tint ?? 0.62] : [0, 0, 0, 0])))
    gl.uniform2fv(B.at('pt'), all.flatMap((p) => (p ? [p.turn ?? 0, p.shadow ?? 1] : [0, 0])))
    gl.bindFramebuffer(gl.FRAMEBUFFER, screen.to)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    const G = programs.solid
    light(G)
    bind(2, screen.board)
    gl.uniform1i(G.at('A'), 2)
    const o = look.glass ?? {}
    gl.uniform4f(G.at('at'), ((o.x ?? 0) - W / 2) / S, ((o.y ?? 0) - H / 2) / S, (o.h ?? 1) / S, look.glass ? (o.k ?? 1) : 0)
    gl.uniform4f(G.at('pose'), o.turn ?? 0, o.lean ?? 0, o.squash ?? 1, 0)
    gl.uniform4f(G.at('state'), o.fill ?? 0, o.seen ?? 0, 0, 0)
    gl.uniform4f(G.at('face'), o.look?.[0] ?? 0, o.look?.[1] ?? 0, o.open ?? 1, o.smile ?? 1)
    gl.uniform3f(G.at('bandc'), ...lin(o.band ?? C.red))
    gl.uniform3f(G.at('core'), ...lin(o.core ?? '#f07be8'))
    gl.uniform1f(G.at('own'), own.shape ? 1 : 0)
    gl.uniform1f(G.at('deep'), deep)
    bind(3, screen.shape)
    gl.uniform1i(G.at('D'), 3)
    gl.uniform1i(G.at('E'), 4)
    if (own.look && o.seen > 0) {
      const f = sheet('look', 768, 768).getContext('2d')
      f.setTransform(1, 0, 0, 1, 0, 0)
      f.clearRect(0, 0, 768, 768)
      f.setTransform(768 / 1500, 0, 0, 768 / 1500, 384, 384)
      f.lineJoin = f.lineCap = 'round'
      f.save()
      own.look(f, { open: clamp(o.open ?? 1), look: (o.look ?? [0, 0]).map((v) => clamp(v * 20, -1, 1)), smile: o.smile ?? 1, now: u })
      f.restore()
      bind(4, screen.look, f.canvas)
    } else bind(4, screen.look)
    gl.uniform1f(G.at('grain'), look.grain ?? 0.014)
    gl.uniform1f(G.at('far'), look.far ?? 0.35)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    return c
  }

  // ---- film ----
  const SHUTTER = 0.02 // s that a Frame is open
  /** draw(u, parts) says the moment. Give `marks` ([[x, y], ...] in the picture) for what moves: a fast Frame is drawn up to 12 times and averaged. */
  const film = (draw) => (t, parts) => {
    const now = draw(t, parts)
    const before = draw(Math.max(0, t - SHUTTER), parts)
    const points = (l) => [...(l.marks ?? []), ...(l.glass ? [[l.glass.x, l.glass.y], [l.glass.x, l.glass.y - l.glass.h / 2]] : []), ...(l.panes ?? []).filter((p) => (p.k ?? 1) > 0.05).flatMap((p) => [spot(l.cam, [p.x, p.y]), spot(l.cam, [p.x + p.w, p.y + p.h])])]
    const [a, b] = [points(now), points(before)]
    let far = 0
    if (a.length === b.length) a.forEach((p, i) => (far = Math.max(far, Math.min(260, Math.hypot(p[0] - b[i][0], p[1] - b[i][1])))))
    const n = far < 3 ? 1 : Math.round(clamp(far / 9, 3, 12))
    main.setTransform(1, 0, 0, 1, 0, 0)
    for (let i = 0; i < n; i++) {
      const u = Math.max(0, t - (SHUTTER * (n - 1 - i)) / n)
      main.globalAlpha = 1 / (i + 1)
      main.drawImage(render(u, i === n - 1 ? now : draw(u, parts)), 0, 0)
    }
    main.globalAlpha = 1
    if (now.over) main.setTransform(scale, 0, 0, scale, 0, 0), now.over(main)
  }

  // ---- words ----
  const font = (g, size, weight = 600, stretch = 100) => ((g.font = `${weight} ${size}px 'Glass Sans'`), (g.fontStretch = stretch < 90 ? 'condensed' : 'normal'))
  const laid = new Map()
  /** A line: its size (smaller when it does not fit), each letter's place and word number, its base line. */
  const lay = (part, { weight = 600, track = -0.035, align = part.align ?? 'center' } = {}) => {
    const key = [part.text, part.size, part.x, part.y, part.w, part.h, weight, track, align].join('|')
    if (laid.has(key)) return laid.get(key)
    main.save()
    font(main, 100, weight)
    const all = [...part.text]
    const x = (n) => (n < all.length ? main.measureText(all.slice(0, n + 1).join('')).width - main.measureText(all[n]).width : main.measureText(part.text).width) / 100 + track * n + 0.05 * all.slice(0, n).filter((c) => c === ' ').length
    const wide = Math.max(0.01, x(all.length) - track)
    const size = Math.min(part.size, part.w / wide)
    const left = align === 'center' ? part.x + (part.w - wide * size) / 2 : part.x
    let word = 0
    const letters = all.map((char, i) => (char === ' ' && word++, { char, word, x: left + x(i) * size, w: (main.measureText(char).width / 100) * size }))
    main.restore()
    const l = { size, letters, left, wide: wide * size, cap: size * 0.7, base: part.y + part.h / 2 + size * 0.35, words: word + 1 }
    if (laid.size > 300) laid.clear()
    laid.set(key, l)
    return l
  }
  /**
   * Draws something soft in one colour, px (of the canvas) soft. As the shadow of a thing that stands outside the picture: it looks as with
   * `filter`, which costs a layer as large as the picture for each letter and stroke, and is a tenth of the work.
   */
  const soft = (g, px, color, draw) => {
    const away = 4 * g.canvas.width
    g.save()
    g.setTransform(new DOMMatrix([1, 0, 0, 1, -away, 0]).multiply(g.getTransform()))
    g.shadowColor = color
    g.shadowBlur = 2 * px
    g.shadowOffsetX = away
    g.shadowOffsetY = 0
    g.fillStyle = g.strokeStyle = '#000'
    draw()
    g.restore()
  }
  /** Words come one after the other: each stands up out of the dark with a push to the right, soft then sharp. sharp(x): 0 to 1, how sharp the letter there is. */
  const say = (g, u, part, { weight = 600, each = 0.11, long = 0.42, gone = 0, sharp, shift = 0.35 } = {}) => {
    const l = lay(part, { weight })
    font(g, l.size, weight)
    for (const { char, word, x, w } of l.letters) {
      if (char === ' ') continue
      const k = out((u - part.from - word * each) / long, 4) * (1 - gone)
      if (k <= 0) continue
      const s = sharp ? sharp(x + w / 2) : 1
      g.save()
      g.globalAlpha = clamp(k) * mix(0.55, 1, s)
      const blur = ((1 - k) * 0.12 + (1 - s) * 0.09) * l.size
      g.fillStyle = part.color
      const put = () => g.fillText(char, x - (1 - k) * l.size * shift, l.base)
      if (blur > 0.5) soft(g, blur * scale, part.color, put)
      else put()
      g.restore()
    }
    return l
  }
  /** The same in a shape of the film's own. When it opens over the picture its middle opens as a circle, so a thin shape clears it too. */
  const dawnIn = (g, h, day) => {
    const cut = sheet('dawn').getContext('2d')
    const fill = (p, k) => {
      p.save()
      p.translate(W / 2, H / 2)
      p.beginPath()
      p.arc(0, 0, day ? Math.max(0, h * k - S) * 0.36 : 0, 0, 7)
      p.fill()
      p.scale((h * k) / 1000, (h * k) / 1000)
      p.fill(own.path, 'evenodd')
      p.restore()
    }
    const rims = [[1, '#c9f1f5'], [1.035, '#4f9fb8'], [1.1, C.navy], [1.2, C.night]]
    const sky = g.createLinearGradient(0, H / 2 - h * 0.5, 0, H / 2 - h * 0.18)
    for (const [at, color] of [[0, '#8fecec'], [0.35, '#74e8e8'], [1, C.paper]]) sky.addColorStop(at, color)
    g.save()
    g.filter = `blur(${h * 0.018 * scale}px)`
    if (!day) for (const [k, color] of [[1.2, C.navy], [1.1, '#4f9fb8'], [1.035, '#c9f1f5'], [1, sky]]) (g.fillStyle = color), fill(g, k)
    else
      for (const [k, color] of rims) {
        cut.setTransform(1, 0, 0, 1, 0, 0)
        cut.globalCompositeOperation = 'source-over'
        cut.fillStyle = color
        cut.fillRect(0, 0, cut.canvas.width, cut.canvas.height)
        cut.globalCompositeOperation = 'destination-out'
        cut.setTransform(scale, 0, 0, scale, 0, 0)
        fill(cut, k)
        g.drawImage(cut.canvas, 0, 0, W, H)
      }
    g.restore()
  }
  /**
   * The next Scene's day opens inside the clear one, in its own shape, and goes on opening over the cut: light never comes in one Frame.
   * h: how tall the opening is. Before the cut (day false) the day lies on the night; after it the night still stands round the day.
   */
  const dawn = (g, h, day = false) => {
    if (h <= 0) return
    if (own.shape) return dawnIn(g, h, day)
    const shape = (k) => {
      const p = new Path2D()
      const half = new Path2D('M0 -.5C.2 -.5 .36 -.38 .36 -.12L.36 -.05C.44 .02 .5 .1 .46 .17C.43 .22 .38 .2 .365 .17L.38 .36C.36 .46 .28 .5 .2 .5C.1 .5 .08 .42 0 .42C-.08 .42 -.1 .5 -.2 .5C-.28 .5 -.36 .46 -.38 .36L-.365 .17C-.38 .2 -.43 .22 -.46 .17C-.5 .1 -.44 .02 -.36 -.05L-.36 -.12C-.36 -.38 -.2 -.5 0 -.5Z')
      p.addPath(half, new DOMMatrix([h * k, 0, 0, h * k, W / 2, H / 2]))
      if (day) p.rect(-W, -H, W * 3, H * 3)
      return p
    }
    const rims = [[1, '#c9f1f5'], [1.035, '#4f9fb8'], [1.1, C.navy], [1.2, C.night]]
    const sky = g.createLinearGradient(0, H / 2 - h * 0.5, 0, H / 2 - h * 0.18) // the light of the day comes from above
    for (const [at, color] of [[0, '#8fecec'], [0.35, '#74e8e8'], [1, C.paper]]) sky.addColorStop(at, color)
    g.save()
    g.filter = `blur(${h * 0.018 * scale}px)`
    for (const [k, color] of day ? rims : [[1.2, C.navy], [1.1, '#4f9fb8'], [1.035, '#c9f1f5'], [1, sky]]) (g.fillStyle = color), g.fill(shape(k), 'evenodd')
    g.restore()
  }
  /** What draw(g) draws, px soft: drawn sharp on a sheet of its own first, so that it is made soft once and not at every letter. */
  const blurred = (g, px, draw) => {
    if (px <= 0) return draw(g)
    const c = sheet('soft').getContext('2d')
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, c.canvas.width, c.canvas.height)
    c.setTransform(g.getTransform())
    draw(c)
    g.save()
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.filter = `blur(${px * scale}px)`
    g.drawImage(c.canvas, 0, 0)
    g.restore()
  }
  const line = (g, text, x, y, size, color, { weight = 500, alpha = 1, align = 'left' } = {}) => {
    g.save()
    font(g, size, weight)
    g.letterSpacing = `${-0.02 * size}px`
    g.textAlign = align
    g.globalAlpha *= alpha
    g.fillStyle = color
    g.fillText(text, x, y)
    g.restore()
  }
  const ready = () => Promise.all(faces.map((f) => f.load()))
  /** Opened alone with ?t= a Scene shows that moment. */
  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  return { get ready() { return ready() }, page, film, yours, still, C, clamp, mix, smooth, out, into, both, hash, spring, ringing, along, blend, rgb, spot, font, lay, say, dawn, line, blurred, get scale() { return scale } }
})()
