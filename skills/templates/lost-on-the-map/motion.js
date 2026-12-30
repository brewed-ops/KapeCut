// The motion helper of this Style. A Scene loads it after kc-parts.js and map.js, before its own script. Words, places, sizes,
// colours and times come from the Parts it is given, so what the user changes by hand shows. Fonts and pictures are found beside it.
//
//   window.renderAt = kcParts(parts, motion.film((g, u, parts) => { ...draw the moment u... }, (u, parts) => ({ ...the print... })))
//
// Everything is drawn flat and sharp first (map, words, things), then the whole picture is printed: motion.film lays paper, halftone,
// a soft edge and a little misregister over it. So words, map and photos always look as if they came off the same press.
const motion = (() => {
  const here = document.currentScript.src
  const near = (file) => new URL(file, here).href
  const faces = [
    new FontFace('Map Sans', `url("${near('fonts/archivo.woff2')}")`, { weight: '100 900', stretch: '62% 125%' }),
    new FontFace('Map Serif', `url("${near('fonts/libre-caslon-italic.woff2')}")`, { style: 'italic', weight: '400 700' }),
  ]
  faces.forEach((f) => document.fonts.add(f))
  const C = { sea: '#1b1b1b', land: '#474747', red: '#e8130f', blue: '#1557ef', yellow: '#f6cf1d', white: '#f4f3ee', paper: '#e6e4da' }

  // ---- numbers ----
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k))
  const out = (k, n = 5) => 1 - (1 - clamp(k)) ** n
  const into = (k, n = 3) => clamp(k) ** n
  const both = (k, n = 4) => ((k = clamp(k)), k < 0.5 ? (2 * k) ** n / 2 : 1 - (2 - 2 * k) ** n / 2)
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))
  /** Up past its place, then swinging to rest: 0 to 1, s seconds after it was let go. */
  const spring = (s, speed = 20, dies = 9) => (s <= 0 ? 0 : 1 - Math.exp(-dies * s) * (Math.cos(speed * s) + (dies / speed) * Math.sin(speed * s)))
  const ringing = (s, speed = 26, dies = 9) => (s <= 0 ? 0 : Math.exp(-dies * s) * Math.sin(speed * s))
  /** A value along [[t, value, ease], ...]; numbers or lists of numbers. The ease belongs to the stretch that ends there. */
  const along = (keys, t, ease = smooth) => {
    const at = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => mix(v, b[i], k)) : mix(a, b, k))
    if (t <= keys[0][0]) return keys[0][1]
    for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) return at(keys[i - 1][1], keys[i][1], (keys[i][2] ?? ease)((t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0])))
    return keys.at(-1)[1]
  }
  const rgb = (c) => (c.length === 4 ? [...c.slice(1)].map((v) => parseInt(v + v, 16)) : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
  const blend = (a, b, k) => `rgb(${rgb(a).map((v, i) => Math.round(mix(v, rgb(b)[i], k))).join()})`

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
  /** Says where something is, so that film knows how fast it goes. */
  const mark = (g, x, y) => {
    const m = g.getTransform()
    marks.push([m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f])
  }
  const SHUTTER = 0.02 // s that a Frame is open
  /** Draws a Frame as a camera sees it (a fast one up to 14 times, averaged), then prints it. */
  const film = (draw, print = () => ({})) => (t, parts) => {
    const at = (u) => {
      dry = true
      marks = []
      main.setTransform(scale, 0, 0, scale, 0, 0)
      draw(main, u, parts)
      dry = false
      return marks
    }
    const [now, before] = [at(t), at(Math.max(0, t - SHUTTER))]
    const flat = sheet('flat').getContext('2d')
    const [w, h] = [flat.canvas.width, flat.canvas.height]
    let far = 0
    if (now.length === before.length) now.forEach((p, i) => (far = Math.max(far, Math.min(400 * scale, Math.hypot(p[0] - before[i][0], p[1] - before[i][1])))))
    const n = far < 2.5 * scale ? 1 : Math.round(clamp(far / (8 * scale), 3, 14))
    const one = (ctx, u) => {
      ctx.save()
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      ctx.fillStyle = C.sea
      ctx.fillRect(0, 0, W, H)
      draw(ctx, u, parts)
      ctx.restore()
    }
    flat.setTransform(1, 0, 0, 1, 0, 0)
    if (n === 1) one(flat, t)
    else {
      const layer = sheet('layer').getContext('2d')
      for (let i = 0; i < n; i++) {
        one(layer, Math.max(0, t - (SHUTTER * (n - 1 - i)) / n))
        flat.globalAlpha = 1 / (i + 1)
        flat.drawImage(layer.canvas, 0, 0, w, h)
      }
      flat.globalAlpha = 1
    }
    press(flat.canvas, t, print(t, parts))
  }

  // ---- the press ----
  const SHADER = `precision highp float;
    uniform sampler2D P; uniform vec2 size, focus; uniform float unit, time, soft, shift, dots, grain, bend, flash, fade; uniform vec3 ink;
    float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
    vec3 at(vec2 p){ return texture2D(P, clamp(p, .001, .999)).rgb; }
    void main(){
      vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y), p = px / size, c = p - .5, q = p;
      vec2 a = c * vec2(size.x / size.y, 1.);
      q = .5 + c * (1. + bend * dot(a, a));                       // the lens
      vec2 e = (q - focus) * vec2(size.x / size.y, 1.); float r = smoothstep(.22, .74, length(e)) * soft * unit;
      vec3 col = vec3(0.); float w = 0.;
      for (int i = 0; i < 12; i++) { float k = float(i); float an = k * 2.39996 + h(px) * .6; vec2 o = vec2(cos(an), sin(an)) * sqrt((k + .3) / 12.) * r / size; vec2 s = c * shift * unit / size * (1. + r * .1) * 2.;
        col += vec3(at(q + o + s).r, at(q + o).g, at(q + o - s).b); w += 1.; }
      col /= w;
      float l = dot(col, vec3(.3, .55, .15));
      vec2 u = px / unit;                                          // in parts of a 1080 picture
      vec2 g = mat2(.7071, -.7071, .7071, .7071) * u / 5.2; float d = length(fract(g) - .5); // the dots of the press, where the ink is thin
      float where_ = smoothstep(.42, .7, n(u / 210. + 7.)) * .75 + .25; float mid = smoothstep(.04, .2, l) * (1. - smoothstep(.62, .95, l));
      col *= 1. - dots * smoothstep(2.2, 3.8, 5.2 * unit) * where_ * mid * (smoothstep(.25, .5, d) * .62 - .1);
      float cloth = (n(vec2(u.x / 1.6, u.y / 34.)) + n(vec2(u.x / 34., u.y / 1.6)) - 1.) * .5; float stain = n(u / 130.) * .6 + n(u / 41. + 9.) * .4 - .5;
      col *= 1. + grain * (cloth * .22 + stain * .20); col += grain * ((h(px + fract(time * 7.31) * 91.) - .5) * .02 + .012 * stain);
      col = mix(col, abs(vec3(1., .82, .8) - vec3(l * .15 + col.r * .1, l * 1.6, l * 1.55)), flash);  // one Frame of the negative
      col *= 1. - .5 * smoothstep(.35, .95, length(a)); col = mix(col, ink, fade);
      gl_FragColor = vec4(col, 1.);
    }`
  let gl
  let spots
  const press = (source, u, look) => {
    const c = sheet('press')
    if (gl === undefined) {
      gl = c.getContext('webgl', { preserveDrawingBuffer: true, antialias: false, alpha: false }) ?? null
      if (gl) {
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
        const p = gl.getAttribLocation(program, 'p')
        gl.enableVertexAttribArray(p)
        gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
        for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
        spots = (name) => gl.getUniformLocation(program, name)
      }
    }
    main.setTransform(1, 0, 0, 1, 0, 0)
    if (!gl) return main.drawImage(source, 0, 0)
    const { focus = [0.5, 0.45], soft = 7, shift = 2.2, dots = 1, grain = 1, bend = 0.03, flash = 0, fade = 0, ink = '#000000' } = look
    gl.viewport(0, 0, c.width, c.height)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    for (const [k, v] of Object.entries({ unit: (S * scale) / 1080, time: Math.floor(u * 15), soft, shift, dots, grain, bend, flash, fade })) gl.uniform1f(spots(k), v)
    gl.uniform2f(spots('size'), c.width, c.height)
    gl.uniform2f(spots('focus'), ...focus)
    gl.uniform3f(spots('ink'), ...rgb(ink).map((v) => v / 255))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    main.drawImage(c, 0, 0)
  }

  // ---- the map ----
  const loops = new Map()
  const ring = (list) => {
    if (loops.has(list)) return loops.get(list)
    const p = new Path2D()
    for (const l of Array.isArray(list[0]) ? list : [list]) {
      for (let i = 0; i < l.length; i += 2) p[i ? 'lineTo' : 'moveTo'](l[i] / 1e4, l[i + 1] / 1e4)
      p.closePath()
    }
    loops.set(list, p)
    return p
  }
  const mottle = () => {
    if (sheets.has('mottle')) return sheets.get('mottle')
    const g = sheet('mottle', 512, 512).getContext('2d')
    for (let i = 0; i < 260; i++) {
      const [x, y, r] = [hash(i) * 512, hash(i + 0.3) * 512, 12 + hash(i + 0.6) * 80]
      const dark = hash(i + 0.8) < 0.5
      for (const [dx, dy] of [[0, 0], [512, 0], [-512, 0], [0, 512], [0, -512]]) {
        const b = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r)
        b.addColorStop(0, dark ? 'rgba(0,0,0,.075)' : 'rgba(255,255,255,.055)')
        b.addColorStop(1, dark ? 'rgba(0,0,0,0)' : 'rgba(255,255,255,0)')
        g.fillStyle = b
        g.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r)
      }
    }
    return g.canvas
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
  /** Draws with the map's own measures (its width is 1) under a camera: view = { x, y (the point in the middle), zoom (map width by picture width), turn, cx, cy }. */
  const under = (g, view, draw) => {
    const { x, y, zoom, turn = 0, cx = W / 2, cy = H / 2 } = view
    g.save()
    g.translate(cx, cy)
    g.rotate(turn)
    g.scale(zoom * S, zoom * S)
    g.translate(-x, -y)
    draw(1 / (zoom * S))
    g.restore()
  }
  /** Where a point of the map is in the picture. */
  const spot = (view, [mx, my]) => {
    const { x, y, zoom, turn = 0, cx = W / 2, cy = H / 2 } = view
    const [a, b] = [(mx - x) * zoom * S, (my - y) * zoom * S]
    return [cx + a * Math.cos(turn) - b * Math.sin(turn), cy + a * Math.sin(turn) + b * Math.cos(turn)]
  }
  /**
   * The map. lit: [{ id (a province), color, k (0 to 1), edge (0 to 1: how much of its dashed line is drawn) }]; land: its grey; isle: 0 leaves the middle land out.
   */
  const chart = (g, u, view, { lit = [], land = C.land, isle = 1, other = 1, words = 1 } = {}) => {
    under(g, view, (px) => {
      if (dry) return mark(g, view.x + 0.3 / view.zoom, view.y), mark(g, view.x - 0.2 / view.zoom, view.y - 0.5 / view.zoom)
      const M = window.MAP
      const cloth = g.createPattern(mottle(), 'repeat')
      const fill = (path, color, k = 1, big = 0.42) => {
        g.globalAlpha = k
        g.fillStyle = color
        g.fill(path)
        g.fillStyle = cloth
        cloth.setTransform(new DOMMatrix().scale(big / 512))
        g.fill(path)
        g.globalAlpha = 1
      }
      // the sea is not empty: a net of lines and the depth around each coast
      g.fillStyle = cloth
      cloth.setTransform(new DOMMatrix().scale(0.8 / 512))
      g.fillRect(-0.5, -0.5, 2, 2.6)
      g.lineWidth = 1.1 * px
      g.strokeStyle = 'rgba(255,255,255,.055)'
      g.beginPath()
      for (let i = -4; i < 24; i++) g.moveTo(i / 12, -0.5), g.lineTo(i / 12, 2.1), g.moveTo(-0.5, i / 12), g.lineTo(1.5, i / 12)
      g.stroke()
      g.lineJoin = 'round'
      const coasts = [[M.far, other], [M.specks, other], [M.isle, isle]]
      for (const [wide, a] of [[0.03, 0.05], [0.016, 0.06], [0.007, 0.09]]) {
        g.lineWidth = wide
        for (const [c, k] of coasts) (g.strokeStyle = `rgba(0,0,0,${a * 3 * k})`), k && g.stroke(ring(c))
      }
      for (const [c, k] of coasts) if (k) fill(ring(c), land, k)
      if (other) {
        g.strokeStyle = 'rgba(14,14,14,.75)'
        g.lineWidth = 2 * px
        for (const c of M.cells) g.stroke(ring(c))
      }
      if (isle) for (const [p] of Object.values(M.provinces)) (g.globalAlpha = isle), (g.strokeStyle = 'rgba(14,14,14,.8)'), (g.lineWidth = 2.2 * px), g.stroke(ring(p)), (g.globalAlpha = 1)
      if (words) for (const n of M.names) {
        g.save()
        g.translate(n.x, n.y)
        g.rotate(n.turn ?? 0)
        g.scale(n.size / 100, n.size / 100)
        g.font = n.sea ? "italic 400 100px 'Map Serif'" : "500 100px 'Map Sans'"
        g.textAlign = 'center'
        g.letterSpacing = `${(n.gap ?? 0) * 100}px`
        g.fillStyle = n.sea ? 'rgba(190,190,190,.42)' : 'rgba(10,10,10,.72)'
        g.fillText(n.text, 0, 0)
        g.restore()
      }
      for (const { id, color, k = 1, edge = 1 } of lit) {
        if (k <= 0) continue
        const path = ring(M.provinces[id])
        g.save()
        fill(path, color, k, 0.3)
        g.clip(path)
        g.globalCompositeOperation = 'screen'
        g.globalAlpha = k * 0.5
        g.lineWidth = 0.014
        soft(g, 0.008 * view.zoom * S * scale, blend(color, '#ffffff', 0.25), () => g.stroke(path))
        g.restore()
        const long = M.provinces[id][0].length * 0.0045
        g.save()
        g.strokeStyle = C.white
        g.lineWidth = 3.4 * px
        const [on, off] = [11 * px, 7 * px]
        if (edge < 1) {
          const d = []
          for (let s = 0; s < long * edge; s += on + off) d.push(on, off)
          g.setLineDash(d.length ? [...d, 0, 99] : [0, 99])
        } else g.setLineDash([on, off])
        g.stroke(path)
        g.restore()
      }
      // the lakes stay water, whatever is lit
      if (isle) for (const lake of M.isle.slice(1)) (g.fillStyle = C.sea), g.fill(ring(lake))
    })
  }
  /**
   * The middle land as somebody: the same coast, but with a face that can move. white: from land to paper; open: its eyes, 1 to 0;
   * up: how far it has come off the map (0 to 1), it throws a shadow then.
   */
  const sleeper = (g, view, { white = 0, open = 1, up = 0, look = 0, band = C.red, smile = 1 } = {}) => {
    if (dry) return
    const M = window.MAP
    const coast = ring(M.isle[0])
    under(g, view, (px) => {
      if (up > 0) {
        g.save()
        g.shadowColor = `rgba(0,0,0,${0.75 * clamp(up * 4)})`
        g.shadowBlur = (6 + 60 * up) * scale * (S / 1080)
        g.shadowOffsetX = 26 * up * scale * (S / 1080)
        g.shadowOffsetY = (8 + 70 * up) * scale * (S / 1080)
        g.fillStyle = '#222'
        g.fill(coast)
        g.restore()
      }
      const cloth = g.createPattern(mottle(), 'repeat')
      cloth.setTransform(new DOMMatrix().scale(0.42 / 512))
      g.save()
      g.fillStyle = blend(C.land, '#efede4', white)
      g.fill(coast)
      g.globalAlpha = mix(1, 0.6, white)
      g.fillStyle = cloth
      g.fill(coast)
      g.globalAlpha = 1
      g.clip(coast)
      if (white < 1) {
        g.globalAlpha = 1 - white
        g.strokeStyle = 'rgba(14,14,14,.8)'
        g.lineWidth = 2.2 * px
        for (const [p] of Object.values(M.provinces)) g.stroke(ring(p))
        g.globalAlpha = 1
      }
      if (white > 0) {
        // paper has an edge and a side that turns away from the light
        const shade = g.createLinearGradient(0.34, 0.5, 0.74, 1.0)
        shade.addColorStop(0, 'rgba(255,255,255,.35)')
        shade.addColorStop(0.45, 'rgba(120,118,128,0)')
        shade.addColorStop(1, 'rgba(60,58,82,.5)')
        g.globalAlpha = white
        g.fillStyle = shade
        g.fillRect(0, 0, 1, 1.6)
        g.lineWidth = 0.01
        g.strokeStyle = 'rgba(255,255,255,.5)'
        g.translate(0.0025, 0.003)
        g.stroke(coast)
        g.translate(-0.0025, -0.003)
        g.fillStyle = 'rgba(255,120,120,.42)'
        for (const x of [0.375, 0.625]) g.beginPath(), g.ellipse(x, 0.79, 0.022, 0.012, 0, 0, 7), g.fill()
        g.globalAlpha = 1
      }
      const b = ring(M.provinces.band)
      g.fillStyle = band
      g.fill(b)
      g.fillStyle = cloth
      g.fill(b)
      g.restore()
      if (white < 0.5) (g.strokeStyle = C.white), (g.lineWidth = 3.4 * px), g.setLineDash([11 * px, 7 * px]), g.stroke(b), g.setLineDash([])
      const ink = blend('#1d1d1d', '#17151c', white)
      for (const x of [0.422, 0.578]) {
        g.fillStyle = g.strokeStyle = ink
        g.beginPath()
        if (open > 0.12) {
          g.ellipse(x + look * 0.008, 0.728, 0.0195, 0.0345 * open, 0, 0, 7)
          g.fill()
          if (white > 0) (g.fillStyle = `rgba(255,255,255,${white})`), g.beginPath(), g.ellipse(x + look * 0.013 - 0.006, 0.714, 0.006, 0.008 * open, 0, 0, 7), g.fill()
        } else {
          g.lineWidth = 0.0055
          g.lineCap = 'round'
          g.arc(x, 0.717, 0.021, 0.5, Math.PI - 0.5)
          g.stroke()
        }
      }
      g.strokeStyle = ink
      g.lineCap = 'round'
      g.lineWidth = 0.0068
      g.beginPath()
      g.arc(0.5, 0.785 - 0.02 * (smile - 1), 0.034, Math.PI / 2 - 0.85 * smile, Math.PI / 2 + 0.85 * smile)
      g.stroke()
    })
  }
  /** Something small that flies over the map: a run of cut-out pictures, its shadow on the ground, its nose along `angle`. */
  const flyer = (g, pictures, frame, x, y, size, angle, high = 1, turn = 0.62) => {
    if (dry) return mark(g, x, y)
    const lean = (((angle + Math.PI / 2 + Math.PI) % (2 * Math.PI)) - Math.PI) * turn
    const put = (dx, dy, k) => {
      g.save()
      g.translate(x + dx, y + dy)
      g.rotate(lean)
      pictures.draw(g, frame, (-size * k) / 2, (-size * k) / 2, size * k, size * k)
      g.restore()
    }
    g.save()
    g.globalAlpha *= 0.55
    g.filter = `brightness(0) blur(${size * 0.035 * scale}px)`
    put(size * 0.16 * high, size * 0.26 * high, 0.94)
    g.restore()
    put(0, 0, 1)
  }
  /** A sheet of paper that has been in a pocket. */
  const paper = (g, color = C.paper, move = 0) => {
    if (dry) return
    if (!sheets.has('paper')) {
      const c = sheet('paper', 540, 960)
      const p = c.getContext('2d')
      p.fillStyle = '#808080'
      p.fillRect(0, 0, 540, 960)
      for (let i = 0; i < 46; i++) {
        // a fold: light on one side, dark on the other
        const [x, y, a, l] = [hash(i) * 540, hash(i + 0.2) * 960, hash(i + 0.4) * 6.28, 80 + hash(i + 0.6) * 420]
        p.save()
        p.translate(x, y)
        p.rotate(a)
        const w = 10 + 40 * hash(i + 0.7)
        const f = p.createLinearGradient(0, -w, 0, w)
        const k = 0.05 + 0.12 * hash(i + 0.9)
        f.addColorStop(0, 'rgba(0,0,0,0)')
        f.addColorStop(0.49, `rgba(0,0,0,${k})`)
        f.addColorStop(0.51, `rgba(255,255,255,${k * 1.5})`)
        f.addColorStop(1, 'rgba(255,255,255,0)')
        p.fillStyle = f
        p.beginPath()
        p.ellipse(0, 0, l / 2, w, 0, 0, 7)
        p.fill()
        p.restore()
      }
    }
    g.save()
    g.fillStyle = color
    g.fillRect(-W, -H, W * 3, H * 3)
    g.globalCompositeOperation = 'hard-light'
    g.globalAlpha = 0.75
    g.drawImage(sheets.get('paper'), -W * 0.06 + move, -H * 0.06, W * 1.12, H * 1.12)
    g.restore()
  }
  /** The paper is still in the shadow it came out of: k 1 to 0. Its far end gets the light first. */
  const shade = (g, k) => {
    if (dry || k <= 0) return
    const f = g.createLinearGradient(0, 0, W * 0.25, H)
    f.addColorStop(0, `rgba(18,16,14,${clamp(k * 0.7)})`)
    f.addColorStop(1, `rgba(18,16,14,${clamp(k * 1.3)})`)
    g.save()
    g.fillStyle = f
    g.fillRect(-W, -H, W * 3, H * 3)
    g.restore()
  }
  /** A line from a thing to its words: a slanted piece, a level piece, then the words are typed on it. */
  const callout = (g, u, part, [x, y], { side = 1, gone = 0 } = {}) => {
    const s = u - part.from
    if (s < 0 || gone >= 1) return
    const l = lay({ ...part, align: 'left' }, { weight: 700, stretch: 100, track: -0.035 })
    const base = l.base + l.size * 0.28
    const [a, b] = [[side > 0 ? part.x - l.size * 0.2 : part.x + l.wide + l.size * 0.2, base], [side > 0 ? part.x + l.wide : part.x, base]]
    const k1 = out(s / 0.18, 3)
    const k2 = out((s - 0.12) / 0.25, 3)
    if (dry) return
    g.save()
    g.globalAlpha = 0.86 * (1 - gone)
    g.fillStyle = '#121212'
    if (k2 > 0) g.fillRect(side > 0 ? a[0] : b[0], l.base - l.cap * 1.35, Math.abs(b[0] - a[0]) * k2 + l.size * 0.12, l.cap * 1.35 + l.size * 0.28)
    g.globalAlpha = 1 - gone
    g.strokeStyle = C.white
    g.lineWidth = 0.0034 * S
    g.lineJoin = 'round'
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(mix(x, a[0], k1), mix(y, a[1], k1))
    if (k2 > 0) g.lineTo(mix(a[0], b[0], k2), base)
    g.stroke()
    g.fillStyle = part.color
    g.beginPath()
    g.arc(x, y, 0.008 * S, 0, 7)
    g.fill()
    font(g, l.size, { weight: 700, stretch: 100 })
    l.letters.forEach(({ char, x: lx }, i) => {
      const n = s - 0.14 - i * 0.016
      if (n > 0) (g.globalAlpha = (1 - gone) * clamp(n / 0.06)), g.fillText(char, lx, l.base)
    })
    g.restore()
  }

  // ---- ways over the map ----
  const ways = new Map()
  /** A smooth way through points of the map, with the length walked. closed: it comes back to its start. */
  const way = (points, closed = false) => {
    const key = `${closed}${points.join('|')}`
    if (ways.has(key)) return ways.get(key)
    const n = points.length
    const at = (i) => (closed ? points[(i + n) % n] : points[clamp(i, 0, n - 1)])
    const all = []
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let j = 0; j < 14; j++) {
      const [a, b, c, d, k] = [at(i - 1), at(i), at(i + 1), at(i + 2), j / 14]
      all.push([0, 1].map((m) => 0.5 * (2 * b[m] + (c[m] - a[m]) * k + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * k * k + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * k ** 3)))
    }
    all.push(closed ? all[0] : points[n - 1])
    const far = [0]
    for (let i = 1; i < all.length; i++) far.push(far[i - 1] + Math.hypot(all[i][0] - all[i - 1][0], all[i][1] - all[i - 1][1]))
    const w = { all, far, long: far.at(-1) }
    ways.set(key, w)
    return w
  }
  /** The point at part k (0 to 1) of a way, and the angle it goes. */
  const on = (w, k) => {
    const f = clamp(k) * w.long
    let i = w.far.findIndex((v) => v >= f)
    i = clamp(i, 1, w.all.length - 1)
    const [a, b] = [w.all[i - 1], w.all[i]]
    const r = (f - w.far[i - 1]) / Math.max(1e-9, w.far[i] - w.far[i - 1])
    return [mix(a[0], b[0], r), mix(a[1], b[1], r), Math.atan2(b[1] - a[1], b[0] - a[0])]
  }
  /** The trail: what has been flown is a red line, what lies ahead is dots. Line widths are parts of the picture's short side. */
  const trail = (g, view, w, from, to, { ahead = 1, color = C.red, wide = 0.0062, dots = 1 } = {}) => {
    if (dry) return
    under(g, view, (px) => {
      const trace = (a, b) => {
        const [p, q] = [on(w, a), on(w, b)]
        g.beginPath()
        g.moveTo(p[0], p[1])
        w.all.forEach((v, i) => w.far[i] > a * w.long && w.far[i] < b * w.long && g.lineTo(v[0], v[1]))
        g.lineTo(q[0], q[1])
      }
      g.lineCap = 'round'
      g.lineJoin = 'round'
      if (dots > 0 && to < ahead) {
        g.globalAlpha = dots
        trace(to, ahead)
        g.strokeStyle = C.white
        g.lineWidth = 0.0045 * S * px
        g.setLineDash([0.006 * S * px, 0.011 * S * px])
        g.stroke()
        g.setLineDash([])
        g.globalAlpha = 1
      }
      if (to > from) {
        trace(from, to)
        g.strokeStyle = 'rgba(0,0,0,.4)'
        g.lineWidth = wide * 2.1 * S * px
        g.stroke()
        g.strokeStyle = color
        g.lineWidth = wide * S * px
        g.stroke()
      }
    })
  }

  // ---- words ----
  const font = (g, size, { weight = 800, stretch = 62, serif = false } = {}) => {
    g.font = serif ? `italic 700 ${size}px 'Map Serif'` : `${weight} ${size}px 'Map Sans'`
    g.fontStretch = stretch <= 62 ? 'extra-condensed' : stretch <= 75 ? 'condensed' : stretch >= 125 ? 'expanded' : 'normal'
  }
  const laid = new Map()
  /** A line: its size (smaller when it does not fit its Part), each letter's place, its cap height and base line. part.align: 'left' or 'center'. */
  const lay = (part, face = {}) => {
    const key = [part.text, part.size, part.x, part.y, part.w, part.h, part.align, face.weight, face.stretch, face.serif, face.track].join('|')
    if (laid.has(key)) return laid.get(key)
    main.save()
    font(main, 100, face)
    const all = [...part.text]
    const track = face.track ?? -0.01
    const x = (n) => (n < all.length ? main.measureText(all.slice(0, n + 1).join('')).width - main.measureText(all[n]).width : main.measureText(part.text).width) / 100 + track * n + 0.05 * all.slice(0, n).filter((c) => c === ' ').length
    const wide = Math.max(0.01, x(all.length) - track)
    const size = Math.min(part.size, part.w / wide)
    const left = part.align === 'left' ? part.x : part.x + (part.w - wide * size) / 2
    const letters = all.map((char, i) => ({ char, x: left + x(i) * size, w: (main.measureText(char).width / 100) * size }))
    main.restore()
    const cap = size * 0.69
    const l = { size, letters, left, wide: wide * size, cap, base: part.y + part.h / 2 + cap / 2 }
    laid.set(key, l)
    return l
  }
  /** Letters come out of the blur, in no order, large first; `spread` is how long that takes. They go the same way after part.to. */
  const title = (g, u, part, { face = {}, spread = 0.6, each = 0.34, gone = 0 } = {}) => {
    const l = lay(part, face)
    l.letters.forEach(({ char, x, w }, i) => {
      const s = u - part.from - hash(i * 1.7 + part.text.length) * spread
      if (s <= 0 || char === ' ') return
      const k = out(s / each, 3) * (1 - gone)
      if (dry) return
      g.save()
      g.translate(x + w / 2, l.base - l.cap / 2)
      const big = mix(1.55, 1, k)
      g.scale(big, big)
      g.globalAlpha = clamp(k * 1.5)
      const blur = (1 - k) * l.size * 0.16
      font(g, l.size, face)
      const put = () => g.fillText(char, -w / 2, l.cap / 2)
      if (blur > 0.4) {
        // not sharp yet: its shadow first, then itself, both soft
        g.save()
        g.setTransform(new DOMMatrix([1, 0, 0, 1, 0, l.size * 0.05 * scale]).multiply(g.getTransform()))
        soft(g, Math.hypot(l.size * 0.08, blur) * scale, 'rgba(0,0,0,.55)', put)
        g.restore()
        soft(g, blur * scale, part.color, put)
      } else {
        g.shadowColor = 'rgba(0,0,0,.55)'
        g.shadowBlur = l.size * 0.16 * scale
        g.shadowOffsetY = l.size * 0.05 * scale
        g.fillStyle = part.color
        put()
      }
      g.restore()
    })
  }
  /** A line that is typed: a yellow block runs ahead of it. */
  const typed = (g, u, part, { face = { weight: 700, stretch: 100, track: -0.03 }, each = 0.035, block = C.yellow } = {}) => {
    const l = lay(part, face)
    const n = Math.floor((u - part.from) / each)
    if (n < 0 || dry) return
    g.save()
    font(g, l.size, face)
    g.shadowColor = 'rgba(0,0,0,.5)'
    g.shadowBlur = l.size * 0.2 * scale
    g.fillStyle = part.color
    l.letters.forEach(({ char, x }, i) => i < n && g.fillText(char, x, l.base))
    g.shadowBlur = 0
    const next = l.letters[n]
    if (next) (g.fillStyle = block), g.fillRect(next.x, l.base - l.cap * 1.2, Math.max(next.w, l.size * 0.5) * 1.9, l.cap * 1.4)
    g.restore()
  }
  /** A label on a slip of colour, stuck on: it unrolls from its left end, then the words are typed on it. x, y: its left middle. */
  const slip = (g, u, part, x, y, { color = C.yellow, ink = '#141414', turn = -0.02, gone = 0 } = {}) => {
    const s = u - part.from
    const l = lay({ ...part, x: 0, y: 0, align: 'left' }, { weight: 800, stretch: 100, track: -0.03 })
    if (s < 0 || gone >= 1 || dry) return l
    const pad = l.size * 0.3
    const k = out(s / 0.16, 4) * (1 - gone)
    g.save()
    g.translate(x, y)
    g.rotate(turn)
    g.shadowColor = 'rgba(0,0,0,.5)'
    g.shadowBlur = l.size * 0.3 * scale
    g.shadowOffsetY = l.size * 0.12 * scale
    g.fillStyle = color
    g.fillRect(0, -l.size * 0.66, (l.wide + pad * 2) * k, l.size * 1.32)
    g.shadowColor = 'transparent'
    g.fillStyle = ink
    font(g, l.size, { weight: 800, stretch: 100 })
    g.beginPath()
    g.rect(0, -l.size, (l.wide + pad * 2) * k, l.size * 2)
    g.clip()
    l.letters.forEach(({ char, x: lx }, i) => s > 0.07 + i * 0.012 && g.fillText(char, pad + lx, l.cap / 2))
    g.restore()
    return l
  }
  /** A ring drawn by hand around x, y; k: how much of it. */
  const circle = (g, x, y, rx, ry, k, { color = C.red, wide = 0.005 * S, turns = 1.12, seed = 1 } = {}) => {
    if (dry || k <= 0) return
    g.save()
    g.strokeStyle = color
    g.lineCap = 'round'
    g.beginPath()
    const n = Math.ceil(70 * k)
    for (let i = 0; i <= n; i++) {
      const p = (i / 70) * turns
      const a = -2.4 + p * Math.PI * 2
      const r = 1 + 0.05 * Math.sin(a * 1.7 + seed) + 0.07 * (p - 0.5)
      g.lineTo(x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r)
    }
    g.lineWidth = wide
    g.stroke()
    g.restore()
  }
  /** Smoke: s seconds after the bang. Puffs that swell, then thin out. */
  const poof = (g, s, x, y, r, { color = '#c9c9c6', n = 26, long = 1.1 } = {}) => {
    if (s < 0 || s > long || dry) return
    g.save()
    for (let i = 0; i < n; i++) {
      const a = hash(i) * 6.28
      const d = r * (0.25 + hash(i + 0.4)) * out(s / 0.35, 4)
      const size = r * (0.22 + 0.3 * hash(i + 0.7)) * out(s / 0.22, 3) * (1 + s * 0.4)
      const [px, py] = [x + Math.cos(a) * d, y + Math.sin(a) * d * 0.9 - s * r * 0.2]
      const b = g.createRadialGradient(px - size * 0.25, py - size * 0.3, 0, px, py, size)
      const alpha = (1 - smooth(s / long)) * (0.55 + 0.4 * hash(i + 0.9))
      const [cr, cg, cb] = rgb(color).map((v) => Math.round(v * (0.62 + 0.38 * hash(i + 0.2))))
      b.addColorStop(0, `rgba(${cr},${cg},${cb},${alpha})`)
      b.addColorStop(0.65, `rgba(${cr},${cg},${cb},${alpha * 0.7})`)
      b.addColorStop(1, `rgba(${cr},${cg},${cb},0)`)
      g.fillStyle = b
      g.fillRect(px - size, py - size, size * 2, size * 2)
    }
    g.restore()
  }

  // ---- pictures ----
  const loading = faces.map((f) => f.load())
  const picture = (file) => {
    const img = new Image()
    img.src = near(file)
    loading.push(img.decode())
    return img
  }
  /** A run of cut-out pictures on one sheet, cols wide: run.draw(g, frame, x, y, w, h). */
  const run = (file, { count, cols, w, h }) => {
    const img = picture(file)
    return {
      count,
      draw(g, frame, x, y, wide, high) {
        const f = ((Math.floor(frame) % count) + count) % count
        g.drawImage(img, (f % cols) * w, Math.floor(f / cols) * h, w, h, x, y, wide, high)
      },
    }
  }
  /** Opened alone with ?t= a Scene shows that moment. */
  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  return { get ready() { return Promise.all(loading) }, page, film, mark, still, C, clamp, mix, smooth, out, into, both, hash, spring, ringing, along, blend, rgb, under, spot, chart, sleeper, flyer, paper, shade, callout, way, on, trail, font, lay, title, typed, slip, circle, poof, picture, run, ring, sheet, mottle, get dry() { return dry }, get scale() { return scale } }
})()
