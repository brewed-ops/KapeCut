// The motion helper of this Style. A Scene loads it after kc-parts.js, before its own script. Words, places, sizes, colours and
// times come from the Parts it is given, so what the user changes by hand shows. Fonts and plates are found beside this file.
//
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }))
//
// A plate is one dark still life, kept as several pictures: `key` (what the lamp lights), `rim` (what a second light lights),
// `alb` (its own colours), `nrm` (which way each point faces) and `dep` (white near, black far). `motion.lit` puts them
// together: the lamp comes on, the camera moves through it, and the thread throws its own light on what it passes. A plate
// made of one photo works too: give it as `key` alone.
const motion = (() => {
  const here = document.currentScript.src
  const near = (file) => new URL(file, here).href
  const faces = [new FontFace('Thread', `url("${near('fonts/league-gothic.woff2')}")`, { stretch: '75% 100%' })]
  faces.forEach((f) => document.fonts.add(f))
  const C = { green: '#f1f08c', ghost: '#7fae2c', wall: '#a9bd3c', red: '#ff3a1c', white: '#f4efe6' }

  // ---- numbers ----
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k))
  const out = (k, n = 5) => 1 - (1 - clamp(k)) ** n
  const into = (k, n = 3) => clamp(k) ** n
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))
  /** A knock s seconds ago: up at once, then swinging out. */
  const ring = (s, speed = 26, dies = 9) => (s <= 0 ? 0 : Math.exp(-dies * s) * Math.sin(speed * s))
  /** A value along [[t, value], ...]; each stretch eases out unless ease says otherwise. */
  const along = (keys, t, ease = smooth) => {
    if (t <= keys[0][0]) return keys[0][1]
    for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) return mix(keys[i - 1][1], keys[i][1], ease((t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0])))
    return keys.at(-1)[1]
  }
  /** The camera of this Style: it arrives fast at every cut, then only just moves. 0 to 1. */
  const arrive = (u, fast = 0.9) => 0.86 * out(u / fast, 5) + 0.14 * clamp(u / 3)
  const rgb = (c) => (c.length === 4 ? [...c.slice(1)].map((v) => parseInt(v + v, 16)) : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))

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
  let dry = false
  let marks = []
  const mark = (g, x, y) => {
    const m = g.getTransform()
    marks.push([m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f])
  }
  const SHUTTER = 0.018 // s that a Frame is open
  /** Draws a Frame as a camera sees it: when something moves fast it is drawn up to 12 times inside the Frame and averaged. */
  const film = (draw) => (t, parts) => {
    const at = (u) => {
      dry = true
      marks = []
      main.setTransform(scale, 0, 0, scale, 0, 0)
      draw(main, u, parts)
      dry = false
      return marks
    }
    const [now, before] = [at(t), at(Math.max(0, t - SHUTTER))]
    const [w, h] = [main.canvas.width, main.canvas.height]
    let far = 0
    if (now.length === before.length) now.forEach((p, i) => (far = Math.max(far, Math.hypot(p[0] - before[i][0], p[1] - before[i][1]))))
    const n = far < 2.5 * scale ? 1 : Math.round(clamp(far / (7 * scale), 3, 12))
    const one = (ctx, u) => {
      ctx.save()
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, W, H)
      draw(ctx, u, parts)
      ctx.restore()
    }
    main.setTransform(1, 0, 0, 1, 0, 0)
    if (n === 1) one(main, t)
    else {
      const layer = sheet('layer').getContext('2d')
      for (let i = 0; i < n; i++) {
        one(layer, Math.max(0, t - (SHUTTER * (n - 1 - i)) / n))
        main.globalAlpha = 1 / (i + 1)
        main.drawImage(layer.canvas, 0, 0)
      }
      main.globalAlpha = 1
    }
    grain(t)
  }
  const grain = (t) => {
    if (!sheets.has('grain')) {
      const ctx = sheet('grain', 256, 256).getContext('2d')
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

  // ---- plates ----
  const loading = [...faces.map((f) => f.load())]
  const picture = (file) => {
    const img = new Image()
    img.src = near(file)
    loading.push(img.decode())
    return img
  }
  /** plate('desk', ['key', 'rim', 'alb', 'nrm', 'dep']): plates/desk-key.webp and so on. ratio: its width by its height. Call it before window.ready is read. */
  const plate = (name, kinds, ratio = 16 / 9, dir = 'plates') => Object.fromEntries([['name', name], ['ratio', ratio], ...kinds.map((k) => [k, picture(`${dir}/${name}-${k}.webp`)])])
  /** A short run of cut-out pictures in sheets of cols x rows: film.draw(g, frame, x, y, w, h). */
  const run = (name, { count, cols, rows, w, h }) => {
    const pages = Array.from({ length: Math.ceil(count / (cols * rows)) }, (_, i) => picture(`plates/${name}-${i}.webp`))
    return {
      count,
      draw(g, frame, x, y, wide, high) {
        const f = clamp(Math.round(frame), 0, count - 1)
        const at = f % (cols * rows)
        g.drawImage(pages[Math.floor(f / (cols * rows))], (at % cols) * w, Math.floor(at / cols) * h, w, h, x, y, wide, high)
      },
    }
  }

  const SHADER = `precision highp float;
    uniform sampler2D K, R, A, N, D, B;
    uniform vec2 size, pan; uniform float zoom, shift, foc, mode, key, rim, time, wall, wallNear, wallFlat, gain, aspect, cover, hasN;
    uniform vec3 lamp, rimc, wallc; uniform vec4 th[8]; uniform vec3 thc[8];
    float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time * 7.13) * 43758.5453); }
    vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
    vec3 ramp(float v){ // near to far, as heat: cream, coral, red, night
      vec3 c = mix(vec3(0.004, 0., 0.002), vec3(.16, .005, .012), smoothstep(.02, .26, v));
      c = mix(c, vec3(.52, .035, .03), smoothstep(.22, .5, v)); c = mix(c, vec3(.96, .33, .2), smoothstep(.46, .72, v)); return mix(c, vec3(1., .93, .78), smoothstep(.7, .96, v)); }
    vec3 heat(float v){ // the hot picture, with its dark bands
      vec3 c = mix(vec3(0.), vec3(.20, .18, .215), smoothstep(.02, .2, v)); c = mix(c, vec3(.05, .025, .035), smoothstep(.27, .35, v));
      c = mix(c, vec3(.62, .03, .015), smoothstep(.36, .47, v)); c = mix(c, vec3(.96, .25, .03), smoothstep(.47, .6, v)); c = mix(c, vec3(1., .66, .12), smoothstep(.58, .74, v)); return mix(c, vec3(1., .95, .87), smoothstep(.72, .92, v)); }
    void main(){
      vec2 p = gl_FragCoord.xy / size; p.y = 1. - p.y;
      vec2 c = p - .5; c.x *= mix(1., aspect, step(1., aspect)) ; vec2 uv = c;
      uv = (p - .5); if (cover > 1.) uv.y /= cover; else uv.x *= cover;
      uv = uv / zoom + .5 + pan; vec2 q = uv;
      for (int i = 0; i < 6; i++) q = uv + shift * (texture2D(D, q).r - foc) * vec2(1., .35);
      float d = texture2D(D, q).r; vec3 col;
      vec4 b = texture2D(B, p); float a = 0.;
      if (wall > 0.) { a = b.a; a = smoothstep(.3, .62, a + (h2(floor(p * size / 2.)) - .5) * .5 * smoothstep(0., .1, a) * (1. - smoothstep(.75, 1., a))); a *= smoothstep(wallNear, wallNear - .03, d) * wall; }
      if (mode < .5) {
        float m = lamp.z <= 0. ? 0. : smoothstep(lamp.z, lamp.z * .35, distance(vec2(q.x * 1.777, q.y), vec2(lamp.x * 1.777, lamp.y)));
        vec3 k = lin(texture2D(K, q).rgb); col = k * key * m + lin(texture2D(R, q).rgb) * rim * rimc;
        col = mix(col, wallc * (wallFlat + 5. * dot(k, vec3(.3)) * m * key), a);
        vec3 al = lin(texture2D(A, q).rgb) + .012; al = mix(al, wallc * .5, a); vec3 n = normalize(texture2D(N, q).rgb * 2. - 1.); n = mix(vec3(0., 0., 1.), n, hasN);
        vec3 P = vec3((q.x - .5) * 1.777, .5 - q.y, d * 1.3);
        for (int i = 0; i < 8; i++) { if (th[i].w <= 0.) continue; vec3 L = vec3((th[i].x - .5) * 1.777, .5 - th[i].y, th[i].z * 1.3) - P; float r = dot(L, L); col += al * thc[i] * th[i].w * (.12 + .88 * max(dot(n, normalize(L)), 0.)) / (.012 + 9. * r); }
        col = pow(col, vec3(1. / 2.2));
      } else if (mode < 1.5) {
        float v = clamp(d * gain, 0., 1.); v += (h2(p * size) - .5) * .012; col = ramp(v * mix(1., .82 + .18 * sin(d * 9. - time * 2.), .25));
        for (int i = 0; i < 8; i++) { if (th[i].w <= 0.) continue; vec2 L = vec2((th[i].x - q.x) * 1.777, th[i].y - q.y); col = mix(col, col * vec3(.3, .75, .3), clamp(th[i].w * .012 / (.012 + dot(L, L)), 0., .8)); col += thc[i] * th[i].w * .0016 / (.004 + dot(L, L)); }
      } else {
        vec2 e = vec2((p.x - lamp.x) * 1.777, p.y - lamp.y); float r = length(e * vec2(1., .94)); float v = gain * 1.08 - r * .60; v += .02 * sin(time * 3. + r * 14.);
        float body = smoothstep(.12, .3, d); float w = b.a; v -= w * (.30 + .28 * v) * wall; v = max(v, 0.) ; col = heat(clamp(v, 0., 1.));
        float edge = smoothstep(.12, .2, d) * (1. - smoothstep(.2, .34, d));
        vec3 in_ = lin(texture2D(R, q).rgb); float l = dot(in_, vec3(.33)); vec3 dark = vec3(.018, .014, .018) + vec3(.20, .17, .18) * pow(l, .8) * key;
        for (int i = 0; i < 8; i++) { if (th[i].w <= 0.) continue; vec2 L = vec2((th[i].x - p.x) * 1.777, th[i].y - p.y); dark += thc[i] * th[i].w * .012 / (.03 + dot(L, L)) * (.35 + l); }
        col = mix(col, dark, body); col = mix(col, vec3(.21, .19, .22), edge * .7 * clamp(gain * 2., 0., 1.)); col += (h2(p * size) - .5) * .05 * (.3 + col);
      }
      vec2 z = p - .5; col *= 1. - .55 * smoothstep(.25, .75, length(z * vec2(1., .9)));
      gl_FragColor = vec4(col + (h2(p * size + 3.) - .5) / 200., 1.);
    }`
  let gl
  const spots = {}
  const glass = () => {
    if (gl !== undefined) return gl
    const c = sheet('glass')
    gl = c.getContext('webgl', { preserveDrawingBuffer: true, antialias: false, alpha: false }) ?? null
    if (!gl) return gl
    const program = gl.createProgram()
    for (const [kind, text] of [[gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }'], [gl.FRAGMENT_SHADER, SHADER]]) {
      const s = gl.createShader(kind)
      gl.shaderSource(s, text)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s))
      gl.attachShader(program, s)
    }
    gl.linkProgram(program)
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.bindAttribLocation(program, 0, 'p')
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0)
    gl.enableVertexAttribArray(gl.getAttribLocation(program, 'p'))
    const n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS)
    for (let i = 0; i < n; i++) {
      const { name } = gl.getActiveUniform(program, i)
      spots[name.replace('[0]', '')] = gl.getUniformLocation(program, name)
    }
    'KRANDB'.split('').forEach((k, i) => gl.uniform1i(spots[k], i))
    return gl
  }
  const textures = new Map()
  const texture = (unit, source, live) => {
    gl.activeTexture(gl.TEXTURE0 + unit)
    let t = textures.get(source)
    const fresh = !t
    if (fresh) textures.set(source, (t = gl.createTexture()))
    gl.bindTexture(gl.TEXTURE_2D, t)
    if (fresh) for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    if (fresh || live) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
  }
  let none
  const black = () => (none ??= Object.assign(document.createElement('canvas'), { width: 2, height: 2 }))
  /**
   * One plate, lit. look: { zoom, x, y (pan, in parts of the picture), shift (how far near and far part), focus,
   *   key (the lamp, 1), lamp [x, y, reach] (its light grows from there), rim, rimColor, lights [{ x, y, z, k, color }] (up to 8, x y in parts of the plate),
   *   words (a canvas from motion.wall, painted on what is behind `near`), near, color, flat, mode: 'still' | 'depth' | 'heat', gain, swap: { key: canvas } }
   */
  const lit = (g, u, p, look = {}) => {
    if (dry) return
    const { zoom = 1, x = 0, y = 0, shift = 0, focus = 0.5, key = 1, lamp = [0.5, 0.5, 9], rim = 0, rimColor = '#ffffff', lights = [], words, wallOn = 1, near: front = 0.5, color = C.wall, flat = 0.34, mode = 'still', gain = 1, swap = {} } = look
    const first = p.key ?? p.rim ?? p.dep
    try {
      if (!glass()) throw new Error('no WebGL')
      const c = gl.canvas
      gl.viewport(0, 0, c.width, c.height)
      ;['key', 'rim', 'alb', 'nrm', 'dep'].forEach((k, i) => texture(i, swap[k] ?? p[k] ?? (k === 'alb' ? first : black()), Boolean(swap[k])))
      texture(5, words ?? black(), Boolean(words))
      const lin = (hex, k = 1) => rgb(hex).map((v) => (v / 255) ** 2.2 * k)
      const one = { zoom, shift, foc: focus, mode: { still: 0, depth: 1, heat: 2 }[mode], key, rim, time: u, wall: words ? wallOn : 0, wallNear: front, wallFlat: flat, gain, aspect: W / H, cover: W / H / p.ratio, hasN: p.nrm ? 1 : 0 }
      for (const [k, v] of Object.entries(one)) gl.uniform1f(spots[k], v)
      gl.uniform2f(spots.size, c.width, c.height)
      gl.uniform2f(spots.pan, x, y)
      gl.uniform3f(spots.lamp, ...lamp)
      gl.uniform3f(spots.rimc, ...lin(rimColor))
      gl.uniform3f(spots.wallc, ...lin(color))
      const all = Array.from({ length: 8 }, (_, i) => lights[i])
      gl.uniform4fv(spots.th, all.flatMap((l) => (l ? [l.x, l.y, l.z ?? 0.6, l.k ?? 0.02] : [0, 0, 0, 0])))
      gl.uniform3fv(spots.thc, all.flatMap((l) => (l ? lin(l.color ?? C.red) : [0, 0, 0])))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      g.drawImage(c, 0, 0, W, H)
    } catch (e) {
      // a page opened alone from the disk may not read its pictures: then the plain one shows, and says so once
      if (!lit.said) console.warn(`motion.js: this plate is shown flat (${e.message})`)
      lit.said = true
      const [iw, ih] = [first.naturalWidth, first.naturalHeight]
      const k = Math.max(W / iw, H / ih) * zoom
      g.drawImage(first, W / 2 - (iw * k) / 2, H / 2 - (ih * k) / 2, iw * k, ih * k)
    }
  }
  /** Where a point of the plate (parts of its picture, z: how near, 0 to 1) is in the film, for the same look. And back, for lights. */
  const place = (p, look, [px, py, z = 0.5]) => {
    const { zoom = 1, x = 0, y = 0, shift = 0, focus = 0.5 } = look
    const cover = W / H / p.ratio
    let [a, b] = [px - shift * (z - focus), py - shift * (z - focus) * 0.35]
    ;[a, b] = [(a - 0.5 - x) * zoom, (b - 0.5 - y) * zoom]
    if (cover > 1) b *= cover
    else a /= cover
    return [(a + 0.5) * W, (b + 0.5) * H]
  }
  const unplace = (p, look, [X, Y]) => {
    const { zoom = 1, x = 0, y = 0 } = look
    const cover = W / H / p.ratio
    let [a, b] = [X / W - 0.5, Y / H - 0.5]
    if (cover > 1) b /= cover
    else a *= cover
    return [a / zoom + 0.5 + x, b / zoom + 0.5 + y]
  }

  /** Draws what hangs in the room (words, thread) so that it goes with the camera. rest: the look when all has come to rest, where the Parts' places count. */
  const camera = (g, look, rest, draw) => {
    const k = (look.zoom ?? 1) / (rest.zoom ?? 1)
    g.save()
    g.translate(W / 2 + ((rest.x ?? 0) - (look.x ?? 0)) * (look.zoom ?? 1) * W, H / 2 + ((rest.y ?? 0) - (look.y ?? 0)) * (look.zoom ?? 1) * H)
    g.scale(k, k)
    g.translate(-W / 2, -H / 2)
    draw()
    g.restore()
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
  // ---- words ----
  const laid = new Map()
  /** A line in one of the two faces: its size (made smaller when it does not fit), width, and each letter's place. */
  const lay = (part, tall = false) => {
    const key = [part.text, part.size, part.w, tall].join('|')
    if (laid.has(key)) return laid.get(key)
    main.save()
    font(main, 100, tall)
    const all = [...part.text]
    const gap = tall ? 0.012 : 0.03
    const x = (n) => (n < all.length ? main.measureText(all.slice(0, n + 1).join('')).width - main.measureText(all[n]).width : main.measureText(part.text).width) / 100 + gap * n
    const wide = Math.max(0.01, x(all.length) - gap)
    const size = Math.min(part.size, part.w / wide)
    const letters = all.map((char, i) => ({ char, x: x(i) * size, w: (main.measureText(char).width / 100) * size }))
    main.restore()
    if (laid.size > 200) laid.clear()
    laid.set(key, { size, letters, wide: wide * size, cap: size * 0.72 })
    return laid.get(key)
  }
  const font = (g, size, tall) => ((g.font = `${size}px 'Thread'`), (g.fontStretch = tall ? 'condensed' : 'normal'))
  const baseOf = (part, cap) => part.y + part.h / 2 + cap / 2
  /** A small word: a block of light for two Frames, then the word, a little out of register as on an old tape. */
  const word = (g, u, part, shine = 1) => {
    const s = u - part.from
    if (s < 0 || u >= part.to) return
    const { size, letters, wide, cap } = lay(part)
    const base = baseOf(part, cap)
    if (dry) return mark(g, part.x, base)
    const [r, v, b] = rgb(part.color)
    g.save()
    g.globalAlpha *= shine
    if (s < 0.06) {
      g.fillStyle = `rgb(${Math.min(255, r + 12)},${Math.min(255, v + 12)},${Math.min(255, b + 24)})`
      g.fillRect(part.x - size * 0.04, base - cap * 1.16, wide + size * 0.08, cap * 1.32)
      g.restore()
      return
    }
    const wake = ring(s - 0.06, 60, 16) * size * 0.05
    font(g, size)
    const put = (dx, color, blur, alpha) => {
      g.save()
      g.globalAlpha *= alpha
      soft(g, blur * scale, color, () => letters.forEach((l) => g.fillText(l.char, part.x + l.x + dx, base)))
      g.restore()
    }
    const ghost = `rgb(${Math.round(r * 0.46)},${Math.round(v * 0.72)},${Math.round(b * 0.28)})`
    put(-size * 0.05 + wake, ghost, size * 0.022, 0.85)
    put(size * 0.03 - wake, ghost, size * 0.018, 0.55)
    put(0, part.color, size * 0.006, 1)
    g.restore()
  }
  /**
   * The big word is not typed: strokes of each letter come up in pieces, left to right. gap: more room between letters (parts of its size).
   * hole: this wide a place is kept free for a thing that stands in for the letter in the middle.
   */
  const pieces = (g, u, part, { each = 0.075, tall = true, gap = 0, hole = 0 } = {}, paint) => {
    const { size, letters, cap } = lay(part, tall)
    const base = baseOf(part, cap * (part.stretch ?? 1))
    letters.forEach((l, i) => {
      const s = u - part.from - i * each
      if (s <= 0 || l.char === ' ') return
      const mid = (letters.length - 1) / 2
      if (hole && i === mid) return
      const x = part.x + l.x + gap * size * i + (hole ? Math.sign(i - mid) * Math.max(0, (hole - (letters[Math.floor(mid)]?.w ?? 0)) / 2) : 0)
      if (dry) return
      g.save()
      if (s < 0.2) {
        const shape = new Path2D()
        for (let j = 0; j < 5; j++) {
          const k = clamp((s - hash(i * 5.1 + j) * 0.12) / 0.06)
          if (k <= 0) continue
          const [y, h] = [base - size * 0.86 * (part.stretch ?? 1) + (size * 1.02 * (part.stretch ?? 1) * j) / 5, (size * 1.02 * (part.stretch ?? 1)) / 5]
          const from = hash(i + j * 2.7) < 0.5
          shape.rect(from ? x - size * 0.03 : x + l.w + size * 0.03 - (l.w + size * 0.06) * k, y - 1, (l.w + size * 0.06) * k, h + 2)
        }
        g.clip(shape)
      }
      font(g, size, tall)
      g.translate(x, base)
      g.scale(1, part.stretch ?? 1)
      paint(l.char, i, s, size)
      g.restore()
    })
  }
  /** The big word as paint on the wall: gives the canvas that motion.lit lays behind the things. */
  const wall = (u, part, look = {}) => {
    const c = sheet('wall', Math.round(W / 2), Math.round(H / 2))
    if (dry) return c
    const g = c.getContext('2d')
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, c.width, c.height)
    if (u < part.from || u >= part.to) return c
    g.setTransform(c.width / W, 0, 0, c.height / H, 0, 0)
    const { cx = W / 2, cy = H / 2, zoom = 1, x = 0, y = 0, blur = 0.02 } = look
    g.translate(cx + x, cy + y)
    g.scale(zoom, zoom)
    g.translate(-cx, -cy)
    pieces(g, u, part, look, (char, i, s, size) => {
      soft(g, size * blur * 0.5, '#fff', () => g.fillText(char, 0, 0))
    })
    return c
  }
  /** The big word as light on a screen: red, green and blue do not quite meet. */
  const screen = (g, u, part, look = {}) => {
    if (u < part.from || u >= part.to || dry) return
    const [r, v, b] = rgb(part.color)
    g.save()
    g.globalCompositeOperation = 'screen'
    pieces(g, u, part, look, (char, i, s, size) => {
      const off = size * (0.016 + 0.05 * Math.exp(-s * 14) + 0.003 * Math.sin(u * 47 + i))
      for (const [dx, color] of [[-off, `rgb(${r},0,0)`], [0, `rgb(0,${v},0)`], [off, `rgb(0,0,${b})`]]) soft(g, size * 0.007 * scale, color, () => g.fillText(char, dx, 0))
      g.globalAlpha *= 0.3
      soft(g, size * 0.05 * scale, part.color, () => g.fillText(char, 0, 0))
    })
    g.restore()
  }

  // ---- the thread ----
  const ways = new Map()
  /** A smooth way through points [x, y, z]: many short steps with the length walked so far. z under 0 goes behind the things. */
  const way = (points) => {
    const key = points.map((p) => p.map((v) => Math.round(v * 10)).join()).join('|')
    if (ways.has(key)) return ways.get(key)
    const at = (i) => points[clamp(i, 0, points.length - 1)]
    const all = []
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
      const n = Math.max(6, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / (S * 0.006)))
      for (let j = i ? 1 : 0; j <= n; j++) {
        const t = j / n
        all.push([0, 1, 2].map((k) => {
          const [p, q, r, s] = [a[k] ?? 0, b[k] ?? 0, c[k] ?? 0, d[k] ?? 0]
          return 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t)
        }))
      }
    }
    let far = 0
    const walked = all.map((p, i) => (far += i ? Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) : 0))
    const made = { all, walked, long: far }
    if (ways.size > 400) ways.clear()
    ways.set(key, made)
    return made
  }
  /** The points of a tangle: one line that crosses itself again and again inside a ball of radius r. The first point is its loose end. */
  const knot = (x, y, r, n = 70, seed = 3) => {
    let a = 0.4
    return Array.from({ length: n }, (_, i) => {
      a += 1.5 + hash(i * 3.7 + seed) * 2.3 // on around, and across, never the same bow twice
      const far = r * (0.3 + 0.7 * Math.sqrt(hash(i * 1.9 + seed))) * (0.55 + 0.45 * Math.min(1, i / (n * 0.5)))
      return [x + Math.cos(a) * far * 1.08, y + Math.sin(a) * far * 0.92]
    })
  }
  const pointAt = (w, k) => {
    const want = clamp(k) * w.long
    let [lo, hi] = [0, w.all.length - 1]
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1
      if (w.walked[m] < want) lo = m
      else hi = m
    }
    const f = clamp((want - w.walked[lo]) / Math.max(1e-6, w.walked[hi] - w.walked[lo]))
    return [0, 1, 2].map((n) => mix(w.all[lo][n], w.all[hi][n], f))
  }
  /**
   * The thread between `tail` and `head` (parts of its way). It is light: a thin hot core, red around it. Thin at both ends unless
   * `whole`. side: 'front', 'behind' or both.
   */
  const thread = (g, u, part, points, tail, head, { whole = false, side, width = 1, shake = 1 } = {}) => {
    const w = way(points)
    const [a, b] = [clamp(Math.min(tail, head)), clamp(Math.max(tail, head))]
    const tip = pointAt(w, head)
    if (dry) {
      if (b > a) mark(g, tip[0], tip[1]), mark(g, ...pointAt(w, tail).slice(0, 2))
      return
    }
    const long = (b - a) * w.long
    if (long < S * 0.002 || u < part.from || u >= part.to) return
    const n = Math.max(6, Math.min(900, Math.ceil(long / (S * 0.0055))))
    const f = Math.floor(u * 30)
    const pts = Array.from({ length: n + 1 }, (_, i) => {
      const p = pointAt(w, a + ((b - a) * i) / n)
      const j = shake * S * 0.0011
      return [p[0] + (hash(i * 0.37 + f) - 0.5) * j, p[1] + (hash(i * 0.71 + f) - 0.5) * j, p[2]]
    })
    const [r, v, bl] = rgb(part.color)
    const strokes = (wide, color) => {
      g.strokeStyle = g.fillStyle = color
      const edge = (i) => {
        const end = whole ? 1 : Math.min(1, (Math.min(i, n - i) / n) * 5 + 0.12)
        return wide * end * width
      }
      for (let i = 0; i < n; i++) {
        const back = (pts[i][2] + pts[i + 1][2]) / 2 < 0
        if (side && (side === 'behind') !== back) continue
        g.lineWidth = Math.max(0.4, (edge(i) + edge(i + 1)) / 2)
        g.beginPath()
        g.moveTo(pts[i][0], pts[i][1])
        g.lineTo(pts[i + 1][0], pts[i + 1][1])
        g.stroke()
      }
    }
    g.save()
    g.lineCap = 'round'
    // the haze around it, once for the whole line so that short strokes never pile up
    const line = new Path2D()
    let down = false
    pts.forEach((p) => {
      const back = p[2] < 0
      if (side && (side === 'behind') !== back) return (down = false)
      if (down) line.lineTo(p[0], p[1])
      else line.moveTo(p[0], p[1])
      down = true
    })
    g.globalCompositeOperation = 'lighter'
    g.lineJoin = 'round'
    for (const [wide, blur, k] of [[0.02, 0.03, 0.5], [0.009, 0.008, 0.75]]) {
      g.lineWidth = S * wide * width
      soft(g, S * blur * scale, `rgba(${r},${Math.round(v * 0.5)},${Math.round(bl * 0.4)},${k})`, () => g.stroke(line))
    }
    g.globalCompositeOperation = 'source-over'
    strokes(S * 0.0056, `rgb(${r},${v},${bl})`)
    strokes(S * 0.0021, `rgb(${Math.min(255, r + 60)},${Math.min(255, v + 130)},${Math.min(255, bl + 110)})`)
    g.restore()
  }
  /** What the thread lights up: lights for motion.lit, from where it is at this moment. z: how near it hangs, k: how strong. */
  const lights = (p, rest, part, points, tail, head, { z = 0.75, k = 0.03, color } = {}) => {
    const w = way(points)
    const strong = Math.min(1, (Math.abs(head - tail) * w.long) / (S * 0.1))
    if (strong < 0.02) return []
    return [1, 0.66, 0.33, 0.04].map((f, i) => {
      const [X, Y] = pointAt(w, mix(tail, head, f))
      const [x, y] = unplace(p, rest, [X, Y])
      return { x, y, z, k: k * strong * (i ? 0.5 : 1), color: color ?? part.color }
    })
  }
  const blurred = (g, px, draw) => {
    if (dry) return draw()
    g.save()
    g.filter = `blur(${px * scale}px)`
    draw()
    g.restore()
  }

  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  return {
    get ready() { return Promise.all(loading) },
    page, film, C, clamp, mix, smooth, out, into, hash, ring, along, arrive, rgb, plate, run, lit, place, unplace, camera, lights, lay, word, wall, screen, pieces, way, pointAt, knot, thread, blurred, still, mark, sheet,
    get dry() { return dry },
  }
})()
