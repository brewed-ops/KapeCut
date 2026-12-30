// The film on the laptop: solid worlds in three.js, light lines and words over them. What is in them comes from film.js (the `film` given to
// worlds.boot); how they move comes from moves.js. Every picture is a function of the film Frame f alone: 631 is its first, 1608 its last.
//
// The screen is 100 % x 100 % in the plane z = 0 and the camera stands 10 away. It never moves by itself: a move is laid over the finished
// picture (shoot) or given to one thing (pin), so all worlds move alike whatever is in them.
const worlds = (() => {
  const T = THREE
  const { hash, canvas } = shapes
  const [W, H] = [1920, 1080] // what is drawn in; the canvas may be smaller
  const [PX, PY] = [W / 100, H / 100]
  const TAU = Math.PI * 2

  // ---- numbers ----
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const ss = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k) }
  const out3 = (k) => 1 - (1 - clamp(k)) ** 3
  const out5 = (k) => 1 - (1 - clamp(k)) ** 5
  const bob = (f, a, s) => Math.sin(f * s + a)
  /** The value at f between [frame, value] pairs. */
  const keys = (f, ...ks) => {
    if (f <= ks[0][0]) return ks[0][1]
    for (let i = 1; i < ks.length; i++) if (f <= ks[i][0]) return mix(ks[i - 1][1], ks[i][1], (f - ks[i - 1][0]) / (ks[i][0] - ks[i - 1][0]))
    return ks.at(-1)[1]
  }
  const rgb = (c) => { const h = c.length === 4 ? [...c.slice(1)].map((v) => v + v).join('') : c.slice(1); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) }
  /** Two hex colours mixed: 0 the first, 1 the second. */
  const blend = (a, b, k) => { const [p, q] = [rgb(a), rgb(b)]; return `#${p.map((v, i) => Math.round(mix(v, q[i], clamp(k))).toString(16).padStart(2, '0')).join('')}` }
  const rgba = (c, a) => `rgba(${rgb(c).join(',')},${a})`

  // ---- drawing: light over the worlds ----
  let q = 0.75 // canvas pixels to one of the 1920
  let sheets = new Map()
  const allSheets = new Map()
  /** From here on every picture is `width` wide. */
  const size = (width) => {
    q = width / W
    if (!allSheets.has(width)) allSheets.set(width, new Map())
    sheets = allSheets.get(width)
  }
  const wipe = (g) => { g.reset(); g.setTransform(q, 0, 0, q, 0, 0) }
  const sheet = (name, part = 1) => {
    let c = sheets.get(name)
    if (!c) sheets.set(name, (c = canvas(W * q * part, H * q * part)))
    const g = c.getContext('2d')
    wipe(g)
    g.scale(part, part)
    return [c, g]
  }
  const full = (g, c) => g.drawImage(c, 0, 0, W, H)
  /** The last picture of the 3D camera, onto g. */
  const lay = (g) => g.drawImage(R.domElement, 0, R.domElement.height - H * q, W * q, H * q, 0, 0, W, H)
  /** Draws only inside a shape. */
  const inside = (g, path, x, y, sx, sy, turn, draw) => {
    const p = new Path2D()
    p.addPath(path, new DOMMatrix().translate(x, y).rotate((turn * 180) / Math.PI).scale(sx, sy))
    g.save()
    g.clip(p)
    draw()
    g.restore()
  }
  /** A line of light: a wide soft halo, a coloured body, a pale core. fringe parts the colours at its edges as a lens does. */
  const neon = (g, path, x, y, s, turn, color, w = 10, a = 1, { sx = 1, fringe = 0, core = 0.75 } = {}) => {
    if (a <= 0.003 || s <= 0) return
    g.save()
    g.globalCompositeOperation = 'lighter'
    g.lineCap = g.lineJoin = 'round'
    const go = (dx, c, width, alpha, soft) => {
      if (soft * q > 9) {
        // a wide soft light has no detail: a small picture of it, made large, looks the same and costs a tenth
        const [far, h] = sheet('halo', 1 / 6)
        h.lineCap = h.lineJoin = 'round'
        h.translate(x + dx, y)
        h.rotate(turn)
        h.scale(s * sx, s)
        h.strokeStyle = c
        h.lineWidth = width / s
        h.filter = `blur(${(soft * q) / 6}px)`
        h.stroke(path)
        g.globalAlpha = Math.min(1, alpha * a)
        g.drawImage(far, 0, 0, W, H)
        return
      }
      g.save()
      g.translate(x + dx, y)
      g.rotate(turn)
      g.scale(s * sx, s)
      g.strokeStyle = c
      g.globalAlpha = Math.min(1, alpha * a)
      g.lineWidth = width / s
      if (soft) g.filter = `blur(${soft * q}px)`
      g.stroke(path)
      g.restore()
    }
    go(0, color, w * 3.4, 0.32, w * 1.9)
    go(0, color, w * 1.7, 0.55, w * 0.55)
    if (fringe) go(-fringe, P.warm, w * 0.8, 0.5, 1.5), go(fringe, P.pale, w * 0.8, 0.5, 1.5)
    go(0, color, w, 0.8, 0)
    go(0, '#ffffff', w * 0.42, core, 0)
    g.restore()
  }
  /** Rings of light about a point: [[how far out, how thick, how bright], ...] in parts of r. */
  const rings = (g, x, y, r, list, a = 1) => {
    if (a <= 0.003) return
    g.save()
    g.globalCompositeOperation = 'lighter'
    for (const [k, w, al] of list) {
      const [far, thick] = [r * k, w * r]
      if (far <= 0) continue
      const low = Math.max(0, far - thick)
      const c = g.createRadialGradient(x, y, low, x, y, far + thick)
      c.addColorStop(0, 'rgba(0,0,0,0)')
      c.addColorStop(0.3, rgba(P.warm, 0.35 * al * a))
      c.addColorStop(0.5, rgba(P.core, 0.9 * al * a))
      c.addColorStop(0.72, rgba(P.amber, 0.75 * al * a))
      c.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = c
      g.beginPath()
      g.arc(x, y, far + thick, 0, TAU)
      if (low > 0) g.moveTo(x + low, y), g.arc(x, y, low, 0, TAU)
      g.fill('evenodd')
    }
    g.restore()
  }
  const glow = (g, x, y, r, color, a) => {
    if (a <= 0.003) return
    g.save()
    g.globalCompositeOperation = 'lighter'
    g.globalAlpha = Math.min(1, a)
    const c = g.createRadialGradient(x, y, 0, x, y, r)
    c.addColorStop(0, color)
    c.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = c
    g.fillRect(x - r, y - r, 2 * r, 2 * r)
    g.restore()
  }
  const motes = new Map()
  const dust = (g, f, n, seed, { v = 0.2, size: s0 = 5, a = 0.5, color = P.core, y0 = 0, y1 = 1 } = {}) => {
    if (a <= 0.003) return
    if (!motes.has(color)) {
      const c = canvas(64, 64)
      const m = c.getContext('2d')
      const k = m.createRadialGradient(32, 32, 17, 32, 32, 32)
      k.addColorStop(0, rgba(color, 0.9))
      k.addColorStop(1, rgba(color, 0))
      m.fillStyle = k
      m.fillRect(0, 0, 64, 64)
      motes.set(color, c)
    }
    g.save()
    g.globalCompositeOperation = 'lighter'
    for (let i = 0; i < n; i++) {
      const s = seed + i * 7.3
      const z = 0.3 + hash(s) * 1.4
      const x = ((((hash(s + 1) * 1.2 + f * v * 0.004 * z * (hash(s + 2) - 0.35)) % 1.2) + 1.2) % 1.2) - 0.1
      const y = y0 + (y1 - y0) * ((hash(s + 3) + f * 0.0007 * z) % 1)
      const r = s0 * (0.35 + hash(s + 4) ** 3 * 3.2) * z
      g.globalAlpha = (a * (0.35 + 0.65 * Math.abs(Math.sin(f * 0.03 + s)))) / (1 + r * 0.05)
      g.drawImage(motes.get(color), x * W - r, y * H - r, 2 * r, 2 * r)
    }
    g.restore()
  }
  const tag = (g, text, x, y, px, a = 1, { font = 'Reel Round', weight = 600, align = 'left', color = '#fff3df', blur = 16 } = {}) => {
    if (a <= 0 || !text) return
    g.save()
    g.globalAlpha = a
    g.font = `${weight} ${px}px '${font}'`
    g.textAlign = align
    g.fillStyle = color
    g.shadowColor = 'rgba(12,6,3,.55)'
    g.shadowBlur = blur * q
    g.fillText(text, x, y)
    g.restore()
  }

  // ---- the 3D camera ----
  const Z = 10
  const VH = 2 * Z * Math.tan((17.5 * Math.PI) / 180)
  const VW = (VH * 16) / 9
  const [UX, UY] = [VW / 100, VH / 100]
  const wx = (x) => (x - 50) * UX
  const wy = (y) => (50 - y) * UY
  let R, env, film
  const P = {} // the film's own colours, from its tone
  const P0 = new T.PerspectiveCamera(35, 16 / 9, 0.1, 200)
  P0.updateProjectionMatrix()
  /** A move of the finished picture: centre in %, scale, turn, about m.c. */
  const flat = (m) => {
    const a = 16 / 9
    const [co, si] = [Math.cos(-m.r) * m.s, Math.sin(-m.r) * m.s]
    const [X, Y] = [(v) => (v / 50 - 1) * a, (v) => 1 - v / 50]
    const [cx, cy] = [X(m.c[0]), Y(m.c[1])]
    return new T.Matrix4().set(co, -si / a, 0, (X(m.px) - (co * cx - si * cy)) / a, si * a, co, 0, Y(m.py) - (si * cx + co * cy), 0, 0, 1, 0, 0, 0, 0, 1)
  }
  /** A measured move at f: { px, py: where its middle c is now, s: scale, r: turn }. */
  const curve = (name, f) => {
    const m = moves.curves[name]
    const i = clamp(f - m.f0, 0, m.s.length - 1)
    const [a, b] = [Math.floor(i), Math.min(Math.floor(i) + 1, m.s.length - 1)]
    const at = (v) => mix(v[a], v[b], i - a)
    return { s: at(m.s), r: (at(m.r) * Math.PI) / 180, px: at(m.x), py: at(m.y), c: m.c }
  }
  /** Draws 2D that was made for the rest place of a move where the move has it at f. */
  const ride = (g, m, draw) => {
    g.save()
    g.translate(m.px * PX, m.py * PY)
    g.rotate(m.r)
    g.scale(m.s, m.s)
    g.translate(-m.c[0] * PX, -m.c[1] * PY)
    draw()
    g.restore()
  }
  let sharp = true // false: the next picture is a further sample of the same Frame, its shadows are still good
  let warming = null // a Map while worlds are only made, not drawn
  const shoot = (w, over, sway = 0) => {
    const c = w.cam
    c.position.set(Math.sin(sway) * Z, 0, Math.cos(sway) * Z)
    c.lookAt(0, 0, 0)
    c.projectionMatrix.copy(P0.projectionMatrix)
    if (over) c.projectionMatrix.premultiply(flat(over))
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
    R.toneMapping = T.ACESFilmicToneMapping
    R.toneMappingExposure = w.exposure
    if (warming) { if (!warming.has(w)) warming.set(w, R.compileAsync(w.scene, c)); return }
    R.setViewport(0, 0, W * q, H * q)
    R.setScissor(0, 0, W * q, H * q)
    R.setScissorTest(true)
    if (sharp || !w.shaded) R.shadowMap.needsUpdate = w.shaded = true
    R.render(w.scene, c)
  }
  /** Puts a thing where a move has it, though the background is moved by `over`. */
  const pin = (o, { px, py, s, r }, over, z = 0, k0 = 1) => {
    if (over) {
      const a = 16 / 9
      const [dx, dy, co, si] = [(px - over.px) * a, py - over.py, Math.cos(-over.r), Math.sin(-over.r)]
      px = over.c[0] + (co * dx - si * dy) / over.s / a
      py = over.c[1] + (si * dx + co * dy) / over.s
      s /= over.s
      r -= over.r
    }
    const k = (Z - z) / Z
    o.position.set(wx(px) * k, wy(py) * k, z)
    o.scale.setScalar(s * k * k0)
    o.rotation.z = -r
    return o
  }
  const place = (o, x, y, z = 0, s = 1) => {
    const k = (Z - z) / Z
    o.position.set(wx(x) * k, wy(y) * k, z)
    o.scale.setScalar(s * k)
    return o
  }
  const aside = (m, x, y = 0) => ({ ...m, px: m.px + x * m.s, py: m.py + y * m.s })

  // ---- stuff things are made of ----
  const std = (color, roughness = 0.6, o = {}) => new T.MeshStandardMaterial({ color, roughness, ...o })
  const phy = (color, roughness = 0.3, o = {}) => new T.MeshPhysicalMaterial({ color, roughness, clearcoat: 0.6, clearcoatRoughness: 0.2, ...o })
  const shade = (o) => (o.traverse((m) => m.isMesh && (m.castShadow = m.receiveShadow = true)), o)
  const mesh = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o }
  const group = (...a) => { const g = new T.Group(); a.forEach((o) => g.add(o)); return g }
  const tube = (r, h, n = 40, r2 = r) => new T.CylinderGeometry(r, r2, h, n)
  const slab = (x, y, z, r = 0.1, n = 4) => new T.RoundedBoxGeometry(x, y, z, n, Math.min(r, x / 2, y / 2, z / 2))
  const turned = (pts, n = 64) => new T.LatheGeometry(pts.map((p) => new T.Vector2(...p)), n)
  const beanGeo = (d = 40) => {
    const g = new T.SphereGeometry(1, Math.round(d * 1.6), d)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
      const s = x - 0.13 * Math.sin(y * 2.6)
      const crease = z > 0 ? Math.exp(-((s / 0.12) ** 2)) * Math.sqrt(Math.max(0, 1 - y * y)) : 0
      p.setXYZ(i, x * 0.72, y, z > 0 ? z * 0.42 - crease * 0.26 : z * 0.62)
    }
    g.computeVertexNormals()
    return g
  }
  const cupOf = (color, r = 1, h = 2.1, fine = 1, fill = '#2a1006') => {
    const m = phy(color, 0.28, { clearcoat: 0.7 })
    const wall = [[0, 0], [r * 0.86, 0], [r * 0.97, 0.07], [r, 0.2], [r, h - 0.06], [r * 0.985, h], [r * 0.92, h], [r * 0.9, h - 0.08], [r * 0.88, 0.22], [0, 0.16]]
    const n = Math.round(80 * fine)
    return group(mesh(turned(wall, n), m), mesh(new T.TorusGeometry(h * 0.29, r * 0.125, Math.max(8, 20 * fine), n * 0.7, Math.PI * 1.12), m, r * 0.95, h * 0.5, 0, 0, 0, -Math.PI * 0.56), mesh(new T.CircleGeometry(r * 0.89, n), phy(fill, 0.12), 0, h - 0.26, 0, -Math.PI / 2))
  }

  /** Things with a body of their own, about 2 high, their middle at 0. fine: 1 near the camera, less for many small ones. */
  const THINGS = {
    bean: (c = '#6a3113', n = 1) => group(mesh(beanGeo(Math.max(9, Math.round(44 * n))), new T.MeshPhysicalMaterial({ color: c, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.35 }))),
    ball: (c = '#e88a4c', n = 1) => group(mesh(new T.SphereGeometry(1, Math.max(12, 48 * n), Math.max(8, 32 * n)), phy(c))),
    ring: (c = '#e0a24a', n = 1) => group(mesh(new T.TorusGeometry(0.72, 0.28, Math.max(8, 26 * n), Math.max(14, 70 * n)), phy(c))),
    coin: (c = '#ecb23a', n = 1) => group(mesh(tube(1, 0.22, Math.max(16, 64 * n)), std(c, 0.25, { metalness: 0.9 }), 0, 0, 0, Math.PI / 2), mesh(new T.TorusGeometry(0.92, 0.1, 8, Math.max(16, 64 * n)), std(c, 0.25, { metalness: 0.9 }))),
    box: (c = '#d9a066', n = 1) => group(mesh(slab(1.9, 1.5, 1.4, 0.06, Math.max(1, Math.round(4 * n))), std(c, 0.75)), mesh(slab(0.34, 1.52, 1.42, 0.05, 1), std(blend(c, '#fff3d8', 0.55), 0.5))),
    loaf: (c = '#c57a34', n = 1) => {
      const g = new T.SphereGeometry(1, Math.max(16, 56 * n), Math.max(12, 40 * n))
      const p = g.attributes.position
      const col = new Float32Array(p.count * 3)
      const [dark, pale] = [new T.Color(c), new T.Color(blend(c, '#fff0cc', 0.75))]
      for (let i = 0; i < p.count; i++) {
        const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
        const s = ((x * 2.6 + z * 0.9 + 9.5) % 1) - 0.5
        const slash = y > 0.15 ? Math.exp(-((s / 0.13) ** 2)) * ss(0.15, 0.5, y) * (1 - ss(0.75, 1, Math.abs(z))) : 0
        p.setXYZ(i, x * 1.35, (y > 0 ? y * 0.82 : y * 0.42) - slash * 0.1, z * 0.8)
        dark.clone().lerp(pale, slash * 0.9).toArray(col, i * 3)
      }
      g.setAttribute('color', new T.BufferAttribute(col, 3))
      g.computeVertexNormals()
      return group(mesh(g, std('#ffffff', 0.7, { vertexColors: true })))
    },
    leaf: (c = '#3f8a3c', n = 1) => {
      const g = new T.SphereGeometry(1, Math.max(8, 20 * n), Math.max(6, 14 * n))
      g.scale(0.42, 1, 0.09)
      return group(mesh(g, phy(c, 0.45)))
    },
    cup: (c = '#dd5a1a', n = 1) => { const m = cupOf(c, 0.86, 1.72, n); m.position.y = -0.86; return group(m) },
    glass: (c = '#7a3a18', n = 1) => {
      const clear = new T.MeshPhysicalMaterial({ color: '#eaf6ff', roughness: 0.04, transparent: true, opacity: 0.28, clearcoat: 1, envMapIntensity: 2.4, side: T.DoubleSide, depthWrite: false })
      const ice = new T.MeshPhysicalMaterial({ color: '#cfe8f8', roughness: 0.1, transparent: true, opacity: 0.8, clearcoat: 1 })
      const g = group(mesh(tube(0.62, 1.05, 40, 0.53), phy(c, 0.12), 0, -0.42, 0), mesh(tube(0.66, 0.5, 40, 0.62), phy(blend(c, '#fff0d0', 0.65), 0.2), 0, 0.35, 0), mesh(tube(0.75, 2.05, 48, 0.59), clear, 0, 0, 0), mesh(tube(0.055, 2.7, 16), phy('#dd5a1a'), 0.22, 0.65, 0.05, 0, 0, -0.22))
      for (let i = 0; i < 6; i++) g.add(mesh(slab(0.36, 0.36, 0.36, 0.05, 2), ice, Math.cos(i) * 0.33, 0.64 + hash(i) * 0.2, Math.sin(i) * 0.33, i, i * 1.7, i * 0.6))
      return g
    },
    jar: (c = '#b5502c', n = 1) => group(mesh(turned([[0, -1], [0.7, -1], [0.78, -0.9], [0.78, 0.42], [0.6, 0.62], [0.6, 0.72], [0, 0.72]], Math.max(16, 56 * n)), phy(c, 0.12)), mesh(tube(0.68, 0.32, Math.max(16, 48 * n)), std('#d9d2c8', 0.3, { metalness: 0.8 }), 0, 0.84, 0)),
    bottle: (c = '#3f7a5a', n = 1) => group(mesh(turned([[0, -1.05], [0.46, -1.05], [0.52, -0.96], [0.52, 0.12], [0.44, 0.36], [0.2, 0.6], [0.18, 0.92], [0, 0.92]], Math.max(16, 56 * n)), phy(c, 0.12)), mesh(tube(0.22, 0.2, 24), std('#d9d2c8', 0.4), 0, 0.98, 0)),
    can: (c = '#d9402c', n = 1) => group(mesh(turned([[0, -0.95], [0.55, -0.95], [0.62, -0.84], [0.62, 0.8], [0.54, 0.95], [0, 0.95]], Math.max(16, 56 * n)), phy(c, 0.25)), mesh(new T.TorusGeometry(0.54, 0.04, 8, Math.max(16, 48 * n)), std('#e9e4da', 0.2, { metalness: 1 }), 0, 0.94, 0, Math.PI / 2)),
    bag: (c = '#e7c08c', n = 1) => {
      const g = group(mesh(slab(1.6, 1.5, 0.8, 0.04, 2), std(c, 0.8), 0, -0.28, 0))
      for (const z of [-0.25, 0.25]) g.add(mesh(new T.TorusGeometry(0.34, 0.05, 8, 30, Math.PI), std(blend(c, '#2a1206', 0.5), 0.6), 0, 0.45, z))
      return g
    },
    wheel: (c = '#23262b', n = 1) => {
      const metal = std('#d9dde0', 0.2, { metalness: 1 })
      const g = group(mesh(new T.TorusGeometry(0.9, 0.12, Math.max(8, 20 * n), Math.max(20, 90 * n)), std(c, 0.8)), mesh(new T.TorusGeometry(0.77, 0.045, 8, Math.max(20, 80 * n)), metal), mesh(tube(0.11, 0.3, 20), metal, 0, 0, 0, Math.PI / 2))
      const many = n > 0.5 ? 20 : 8
      for (let i = 0; i < many; i++) g.add(mesh(tube(0.013, 0.72, 5), metal, Math.sin((i / many) * TAU) * 0.42, Math.cos((i / many) * TAU) * 0.42, i % 2 ? 0.04 : -0.04, 0, 0, (-i / many) * TAU))
      return g
    },
    bush: (c = '#3f7a34') => group(mesh(new T.IcosahedronGeometry(0.95, 2), std(c, 0.8)), mesh(new T.IcosahedronGeometry(0.65, 2), std(blend(c, '#c8e070', 0.35), 0.8), 0.12, 0.45, 0.1)),
    tree: (c = '#2f6b3a') => group(mesh(new T.ConeGeometry(0.8, 1.1, 14), std(c, 0.85), 0, -0.1, 0), mesh(new T.ConeGeometry(0.6, 0.9, 14), std(blend(c, '#ffffff', 0.12), 0.85), 0, 0.5, 0), mesh(tube(0.12, 0.6, 8), std('#5b3a20', 0.9), 0, -0.8, 0)),
    house: (c = '#e8d8c0') => group(mesh(slab(1.4, 1.1, 1.2, 0.04, 1), std(c, 0.8), 0, -0.45, 0), mesh(new T.ConeGeometry(1.15, 0.8, 4), std('#b04a34', 0.8), 0, 0.5, 0, 0, Math.PI / 4), mesh(slab(0.32, 0.6, 0.06, 0.02, 1), std('#5b3a20', 0.7), 0, -0.7, 0.6), mesh(slab(0.26, 0.26, 0.06, 0.02, 1), std('#ffd98a', 0.4, { emissive: '#ffc45a', emissiveIntensity: 0.6 }), 0.42, -0.35, 0.6)),
    tower: (c = '#8fa3b8') => {
      const g = group(mesh(slab(1, 2, 1, 0.03, 1), std(c, 0.6)))
      const lit = std('#ffe0a0', 0.4, { emissive: '#ffcf7a', emissiveIntensity: 0.7 })
      for (let i = 0; i < 15; i++) if (hash(i * 3.7) > 0.3) g.add(mesh(slab(0.16, 0.2, 0.03, 0.01, 1), lit, ((i % 3) - 1) * 0.28, (Math.floor(i / 3) - 2) * 0.36, 0.5))
      return g
    },
    block: (c = '#79b7e8', n = 1) => group(mesh(slab(1.7, 1.7, 1.7, 0.18, Math.max(2, Math.round(4 * n))), new T.MeshPhysicalMaterial({ color: c, roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0.8, envMapIntensity: 1.8, emissive: blend(c, '#1050a0', 0.4), emissiveIntensity: 0.1 }))),
    plank: (c = '#b98552') => group(mesh(slab(2, 0.68, 0.24, 0.05, 2), phy(c, 0.35))),
    mark: () => markOf(2, 0.3, 0.45),
  }
  // The KapeCut mark in the solid, for films about KapeCut.
  const markOf = (tall, d = 0.14, glows = 0.25) => logoOf({ box: 64, parts: [{ path: 'M10 12H19V52H10Z', color: '#f6f2ea' }, { path: 'M42 12H53L35 32L53 52H42L25 32Z', color: '#f0a726' }] }, tall, d, glows)
  /** Paths that belong together, in one box: a drawn logo. */
  const logoOf = ({ parts, box = 64 }, tall, d = 0.14, glows = 0.3) => {
    const all = parts.map((p) => {
      const N = 480
      const c = canvas(N, N)
      const g = c.getContext('2d', { willReadFrequently: true })
      g.setTransform(N / box, 0, 0, N / box, 0, 0)
      g.fill(new Path2D(p.path), p.rule ?? 'evenodd')
      return { ...p, rings: shapes.trace(c, 0.2).map((r) => r.map(([x, y]) => [x / N, y / N])) }
    })
    const pts = all.flatMap((p) => p.rings.flat())
    const [x0, x1, y0, y1] = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))]
    const k = tall / Math.max(y1 - y0, (x1 - x0) * 0.62)
    const g = group()
    for (const p of all) g.add(shade(mesh(shapes.solid(p.rings.map((r) => r.map(([x, y]) => [(x - (x0 + x1) / 2) * k, (y - (y0 + y1) / 2) * k])), { depth: tall * d, bevel: tall * 0.012 }), std(p.color, 0.32, { emissive: p.color, emissiveIntensity: glows * 0.8 }))))
    g.wide = (x1 - x0) * k
    return g
  }
  const COLORS = ['#958cf0', '#ecc94b', '#e88a4c', '#7ccf9b', '#a9b6ee', '#6cc0c4']
  const pictures = new Map()
  /** What the user calls a thing, as { thing, color }. A name, a shape's name, { path }, or a picture's file name. */
  const read = (v, color) => (typeof v === 'object' && v !== null ? { thing: v.path || v.door ? v : v.thing, color: v.color ?? color } : { thing: v, color })
  /** A thing as a body of its own, about 2 high. */
  const model = (v, color, fine = 1) => {
    const { thing, color: c } = read(v, color)
    if (typeof thing === 'function') return shade(thing({ THREE: T, color: c, fine, std, phy, mesh, group, tube, slab, turned }))
    if (film.things?.[thing]) return shade(film.things[thing]({ THREE: T, color: c, fine, std, phy, mesh, group, tube, slab, turned }))
    if (THINGS[thing]) return shade(THINGS[thing](c, fine))
    if (pictures.has(thing)) {
      const p = shapes.plate(pictures.get(thing), 0.1)
      const g = group(mesh(p.geometry, [new T.MeshStandardMaterial({ map: p.map, roughness: 0.45 }), std(p.side, 0.5)]))
      g.children[0].scale.set(2, 2, 2)
      return shade(g)
    }
    const s = shapes.shape(thing)
    const g = shapes.solid(fine < 0.5 ? s.rings.map((r) => r.filter((_, i) => i % 2 === 0 || r.length < 14)) : s.rings, { depth: 0.42, bevel: 0.1, steps: fine < 0.5 ? 2 : 6 })
    g.clearGroups()
    return shade(group(mesh(g, phy(c ?? '#ffb43a', 0.25))))
  }
  /** Many of one thing, drawn in one go. Its parts are melted into one body, each with its colour on it. */
  const many = (v, n, color, fine = 0.24) => {
    const g = model(v, color, fine)
    g.updateMatrixWorld(true)
    const pos = []
    const nor = []
    const col = []
    let first
    g.traverse((m) => {
      if (!m.isMesh) return
      const mat = [m.material].flat()[0]
      first ??= mat
      const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
      geo.applyMatrix4(m.matrixWorld)
      pos.push(geo.attributes.position.array)
      nor.push(geo.attributes.normal.array)
      const own = geo.attributes.color?.array
      const k = new Float32Array(geo.attributes.position.count * 3)
      for (let i = 0; i < k.length; i++) k[i] = own ? own[i] : mat.color.toArray()[i % 3]
      col.push(k)
    })
    const join = (list) => { const o = new Float32Array(list.reduce((s, a) => s + a.length, 0)); let at = 0; for (const a of list) o.set(a, at), (at += a.length); return o }
    const geo = new T.BufferGeometry()
    for (const [name, list] of [['position', pos], ['normal', nor], ['color', col]]) geo.setAttribute(name, new T.BufferAttribute(join(list), 3))
    const mat = first.clone()
    mat.color.set('#ffffff')
    mat.vertexColors = true
    const I = new T.InstancedMesh(geo, mat, n)
    I.castShadow = I.receiveShadow = true
    I.frustumCulled = false
    return I
  }
  const plain = (geo, mat, n) => { const I = new T.InstancedMesh(geo, mat, n); I.castShadow = I.receiveShadow = true; I.frustumCulled = false; return I }
  const [M4, QU, EU, VP, VS] = [new T.Matrix4(), new T.Quaternion(), new T.Euler(), new T.Vector3(), new T.Vector3()]
  const put = (I, i, x, y, z, rx, ry, rz, sx, sy = sx, sz = sx) => I.setMatrixAt(i, M4.compose(VP.set(x, y, z), QU.setFromEuler(EU.set(rx, ry, rz)), VS.set(sx, sy, sz)))
  const done = (...all) => all.forEach((I) => I && (I.instanceMatrix.needsUpdate = true))

  // ---- worlds, words, figures ----
  const world = (o = {}) => {
    const scene = new T.Scene()
    scene.environment = env
    scene.environmentIntensity = o.env ?? 0.4
    scene.background = o.clear ? null : new T.Color(o.bg || '#1a0d07')
    if (o.fog) scene.fog = new T.Fog(...o.fog)
    const key = new T.DirectionalLight(o.key || '#ffd9a8', o.keyI ?? 3)
    key.position.set(...(o.keyP || [-6, 9, 9]))
    key.castShadow = true
    key.shadow.mapSize.set(1536, 1536)
    Object.assign(key.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 0.5, far: 50 })
    key.shadow.bias = -0.0016
    key.shadow.normalBias = 0.045
    key.shadow.radius = 4
    const rim = new T.DirectionalLight(o.rim || '#ff8a3c', o.rimI ?? 2.2)
    rim.position.set(...(o.rimP || [7, 5, -6]))
    scene.add(key, key.target, rim, new T.HemisphereLight(o.sky || '#ffe2bd', o.gnd || '#5a2c12', o.hemi ?? 0.7))
    return { scene, cam: new T.PerspectiveCamera(35, 16 / 9, 0.1, 200), exposure: (o.exp ?? 1) * 0.72, add: (...a) => scene.add(...a) }
  }
  const painted = (w, h, draw) => { const c = canvas(w, h); draw(c.getContext('2d'), w, h); return shapes.picture(c) }
  /** A wall far away that fills the picture, painted top to bottom, with a soft sun: [x, y, size, colour, strength]. */
  const wall = (z, stops, sun, k = 1.5) => {
    const d = (Z - z) / Z
    const map = painted(960, 540, (g, w, h) => {
      const v = g.createLinearGradient(0, 0, 0, h)
      stops.forEach(([p, c]) => v.addColorStop(p, c))
      g.fillStyle = v
      g.fillRect(0, 0, w, h)
      if (!sun) return
      const r = g.createRadialGradient(sun[0] * w, sun[1] * h, 0, sun[0] * w, sun[1] * h, sun[2] * w)
      r.addColorStop(0, rgba(sun[3], sun[4]))
      r.addColorStop(1, rgba(sun[3], 0))
      g.fillStyle = r
      g.fillRect(0, 0, w, h)
    })
    return mesh(new T.PlaneGeometry(VW * d * k, VH * d * k), new T.MeshBasicMaterial({ map, toneMapped: false, fog: false }), 0, 0, z)
  }
  /** Ground whose height is a function of x and z. */
  const land = (w, d, color, h, rough = 0.85) => {
    const g = new T.PlaneGeometry(w, d, 120, 80)
    g.rotateX(-Math.PI / 2)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setY(i, h(p.getX(i), p.getZ(i)))
    g.computeVertexNormals()
    const m = mesh(g, std(color, rough))
    m.receiveShadow = true
    return m
  }
  const cloud = (n, seed, c = '#fff4e4') => {
    const I = plain(new T.SphereGeometry(1, 16, 12), std(c, 1, { emissive: c, emissiveIntensity: 0.25 }), n)
    I.castShadow = false
    for (let i = 0; i < n; i++) { const s = seed + i; const a = (i / n - 0.5) * 2; put(I, i, a * 2.1 + hash(s) * 0.4, hash(s + 2) * 0.35 * (1 - a * a), hash(s + 4) * 0.5, 0, 0, 0, (0.45 + hash(s + 5) * 0.45) * (1.15 - a * a * 0.7)) }
    return I
  }
  /** Solid letters, their middle at 0, as large as fits in w x h; the sides in a deeper tone. */
  const text3 = (text, w, h, { font = "'Reel Round'", weight = 600, color = '#fff6e6', side, depth = 0.3, glows = 0.28 } = {}) => {
    const t = shapes.word(text, font, weight)
    const k = Math.min(w / t.w, h / Math.max(t.h, 0.5))
    const [cx, cy] = [(t.l + t.r) / 2, (t.b + t.t) / 2]
    const g = shapes.solid(t.rings.map((r) => r.map(([x, y]) => [(x - cx) * k, (y - cy) * k])), { depth: depth * k, bevel: 0.022 * k })
    const G = group(mesh(g, [std(color, 0.42, { emissive: color, emissiveIntensity: glows }), std(side ?? blend(color, P.tone, 0.6), 0.5)]))
    G.wide = t.w * k
    G.high = t.h * k
    return shade(G)
  }
  /** The film's product: what stands in the middle of the first picture, with its label on it. r and h: half its width and its height. */
  const product = (r, h) => {
    const p = film.product
    const G = new T.Group()
    const curved = { cup: 1, can: 0.99, jar: 1, bottle: 1 }[p.thing]
    let [face, high] = [r * 1.92, h * 0.33]
    let front = 0
    if (p.thing === 'cup') {
      const m = cupOf(p.color, r, h, 1, p.fill)
      m.position.y = -h / 2
      G.add(m)
    } else {
      const m = model(p.thing, p.color)
      const box = new T.Vector3(...sizeOf(m))
      const k = Math.min(h / box.y, (r * 2.5) / box.x)
      m.scale.setScalar(k)
      G.add(m)
      front = (box.z / 2) * k
      if (curved) r = (box.x / 2) * k
      face = box.x * k * (curved ? 0.96 : 0.74)
      high = box.y * k * (curved ? 0.24 : 0.3)
    }
    if (p.label) {
      const t = shapes.word(p.label, "'Reel Heavy'", 400)
      const k = Math.min(face / t.w, high / t.h)
      const g = shapes.solid(t.rings.map((q0) => q0.map(([x, y]) => [(x - (t.l + t.r) / 2) * k, (y - (t.b + t.t) / 2) * k * (curved ? 1.2 : 1)])), { depth: 0.12 * k, bevel: 0.02 * k, steps: 3 })
      const [q1, n1] = [g.attributes.position, g.attributes.normal]
      const flat = !curved
      for (let i = 0; i < q1.count; i++) {
        if (flat) { q1.setZ(i, q1.getZ(i) + front); continue }
        const a = q1.getX(i) / r
        const far = r + q1.getZ(i) * 0.6
        q1.setXYZ(i, Math.sin(a) * far, q1.getY(i) - 0.05, Math.cos(a) * far)
        const [nx, nz] = [n1.getX(i), n1.getZ(i)]
        n1.setXYZ(i, nx * Math.cos(a) + nz * Math.sin(a), n1.getY(i), nz * Math.cos(a) - nx * Math.sin(a))
      }
      g.clearGroups()
      G.add(mesh(g, std(p.labelColor ?? '#fff3dd', 0.45, { emissive: p.labelColor ?? '#fff0d8', emissiveIntensity: 0.22 })))
    }
    return shade(G)
  }
  const sizeOf = (o) => {
    o.updateMatrixWorld(true)
    const [lo, hi, v] = [[9e9, 9e9, 9e9], [-9e9, -9e9, -9e9], new T.Vector3()]
    o.traverse((m) => {
      if (!m.isMesh) return
      const p = m.geometry.attributes.position
      for (let i = 0; i < p.count; i += 3) v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray().forEach((c, k) => ((lo[k] = Math.min(lo[k], c)), (hi[k] = Math.max(hi[k], c))))
    })
    return hi.map((c, k) => Math.max(0.01, c - lo[k]))
  }
  const bodies = new Map()
  const stands = { close: 'close', sit: 'sit', world1: 'world1', world2: 'world2', world3: 'world3', world4: 'world4' }
  /** The film's figure in one of its poses, `tall` high, its middle at 0. Without a figure the product plays its part. */
  const figure = (pose, tall) => {
    const file = film.figure && (film.figure[stands[pose]] ?? film.figure.stand)
    if (!file) {
      const G = group(product(tall * 0.3, tall * 0.62))
      G.stands = true
      return G
    }
    return cutout(file, tall)
  }
  /** The second one, in the pose of a picture: close, hill or world3. */
  const friend = (pose, tall) => cutout(typeof film.friend === 'string' ? film.friend : film.friend[pose] ?? film.friend.stand, tall)
  const cutout = (file, tall) => {
    if (!bodies.has(file)) {
      const img = pictures.get(file)
      bodies.set(file, film.pixels ?? /\/(kape|cat)[^/]*\.png$/.test(file) ? shapes.blocks(img) : shapes.puffed(img))
    }
    const b = bodies.get(file)
    const m = mesh(b.geometry, std(b.soft ? '#ffffff' : '#e6dccf', b.soft ? 0.7 : 0.62, { map: b.map, alphaTest: b.soft ? 0.5 : 0 }))
    m.scale.setScalar(tall)
    const g = shade(group(m))
    g.wide = b.wide * tall
    return g
  }

  // ---- the first picture: the product in a storm ----
  const burstWorld = () => {
    const o = film.open
    const w = world({ env: 0.55, keyI: 3.4, exp: 1.02, bg: blend(o.sky[2], '#000000', 0.4), rim: '#ffd08a', rimI: 3 })
    w.add(wall(-22, [[0, o.sky[0]], [0.5, o.sky[1]], [1, o.sky[2]]], [0.5, 0.45, 0.5, o.sun, 0.95]))
    w.product = product(1.62, 3.3)
    w.add(w.product)
    w.bits = many(film.bits, 420, film.bits.color)
    w.add(w.bits)
    w.seed = Array.from({ length: 420 }, (_, i) => ({ a: hash(i) * 6.283, d: 2.7 + hash(i + 0.5) ** 0.75 * 7, z: -7 + hash(i + 0.2) * 9.5, s: 0.2 + hash(i + 0.7) ** 2 * 0.34, rx: hash(i + 0.1) * 6, ry: hash(i + 0.3) * 6, w: (hash(i + 0.9) - 0.5) * 2 }))
    // the clips of the Timeline fly along: it was all built a moment ago
    w.clips = COLORS.map((c) => plain(slab(1, 0.34, 0.12, 0.05, 2), phy(c, 0.35, { emissive: c, emissiveIntensity: 0.12 }), 14))
    w.add(...w.clips)
    w.big = [['leftThing', -1], ['rightThing', 1]].map(([move, side]) => {
      const b = model(film.bits, film.bits.color)
      b.scale.setScalar(1.35)
      b.rotation.set(0.3, 0.35 * side, 0.5 * side)
      const g = group(b)
      w.add(g)
      return [g, move]
    })
    w.close = film.figure ? figure('close', VH * 1.12) : group(turnedAside(model(film.items[0], film.items[0].color)))
    w.friend = film.friend ? friend('close', VH * 0.98) : group(turnedAside(model(film.items[1], film.items[1].color)))
    w.add(w.close, w.friend)
    return w
  }
  const turnedAside = (m) => { const s = sizeOf(m); m.scale.setScalar((VH * 0.62) / Math.max(s[1], s[0] * 0.8)); return m }
  const burst = (f) => {
    const w = get('burst', burstWorld)
    const m = curve('hero', clamp(f, 642, 722))
    if (f < 642) { const e = out3((f - 630) / 12); m.s = mix(0.55, m.s, e); m.px = mix(50, m.px, e); m.py = mix(33, m.py, e) }
    pin(w.product, m)
    w.product.rotation.x = 0.13
    w.product.rotation.y = mix(-0.9, 0, out3((f - 630) / 24)) + 0.06 * bob(f, 0, 0.05)
    const e = out3((f - 628) / 26)
    const drift = 1 + (f - 650) * 0.0014
    w.seed.forEach((b, i) => {
      const d = b.d * mix(0.15, 1, e) * drift * m.s ** 0.5
      put(w.bits, i, Math.cos(b.a) * d * 1.25 + (m.px - 50) * UX * 0.6, Math.sin(b.a) * d * 0.8 - (m.py - 50) * UY * 0.6, b.z * mix(1.6, 1, e), b.rx + f * 0.02 * b.w + (1 - e) * 6, b.ry + f * 0.017, b.a, b.s * (b.z > 0 ? 1.15 : 1))
    })
    w.clips.forEach((I, j) => {
      for (let i = 0; i < 14; i++) {
        const s = j * 31 + i
        const [a, d] = [hash(s) * TAU, (2.6 + hash(s + 0.4) * 5) * mix(0.1, 1, e) * drift]
        put(I, i, Math.cos(a) * d * 1.3, Math.sin(a) * d * 0.8, -4.5 + hash(s + 0.7) * 4.6, f * 0.03 * (hash(s + 0.1) - 0.5) + (1 - e) * 5, f * 0.024 * (hash(s + 0.2) - 0.5) + hash(s) * 2, a + (hash(s + 0.9) - 0.5), 0.55 + hash(s + 0.3) * 0.8)
      }
    })
    done(w.bits, ...w.clips)
    const [right, left] = [out3((f - 674) / 9), out3((f - 694) / 9)]
    w.big.forEach(([o, move], i) => {
      const t = curve(move, i ? Math.min(f, 680) : f)
      const gone = i ? right : left
      t.px += (i ? 1 : -1) * (gone * 34 + 60 * (1 - out3((f - 630) / 16)))
      pin(o, t, null, 1)
      o.rotation.y = f * 0.012
      o.visible = gone < 1
    })
    const c = curve('close', Math.max(f, 680))
    w.close.visible = f > 674
    pin(w.close, { px: c.px - 5 + 44 * (1 - right), py: c.py + 9, s: c.s, r: c.r }, null, 0.9)
    w.close.rotation.y = -0.3 + 0.5 * (1 - right)
    const l = curve('leftThing', f)
    w.friend.visible = f > 694
    pin(w.friend, { px: l.px - 1 - 44 * (1 - left), py: l.py + 14, s: l.s, r: l.r }, null, 0.9)
    w.friend.rotation.y = 0.35 - 0.5 * (1 - left)
    shoot(w, null, 0.05 * bob(f, 0, 0.03))
  }

  // ---- the second picture: the figure on a hill ----
  const HILL = { s: 1 / 1.14, r: 0, px: 50, py: 50, c: [50, 50] } // drawn a little wider than the screen, for the turn
  const secondWorld = () => {
    const o = film.hill
    const w = world({ env: 0.5, keyI: 3.3, key: '#ffd39a', keyP: [-7, 7, 8], rim: o.rim ?? '#ff7ab0', rimI: 2.6, rimP: [6, 4, -7], bg: o.sky[2], fog: [blend(o.sky[1], o.sky[2], 0.5), 13, 46], exp: 1.05 })
    w.add(wall(-60, [[0, o.sky[0]], [0.35, o.sky[1]], [0.62, o.sky[2]], [1, o.sky[3] ?? o.sky[2]]], [0.62, 0.56, 0.32, '#fff6d6', 1]))
    const hill = (x, z) => -2.75 + 1.5 * Math.exp(-(x * x + (z + 0.6) ** 2 * 1.4) / 9) + 0.12 * Math.sin(x * 1.3 + z)
    w.add(land(90, 60, o.ground, (x, z) => hill(x, z) - 0.18))
    const spread = (I, n, near) => {
      for (let i = 0; i < n; i++) {
        const j = near ? i : i + 1500
        const [x, z, s] = [(hash(j) - 0.5) * (near ? 15 : 44), near ? 4.2 - hash(j + 0.4) * 9 : -4 - hash(j + 0.4) * 24, 0.2 + hash(j + 0.6) * 0.09]
        put(I, i, x, hill(x, z) + hash(j + 0.2) * 0.1, z, -1.5 + hash(j + 0.1) * 1.2, hash(j + 0.3) * 6, hash(j + 0.8) * 6, s)
      }
      w.add(I)
    }
    spread(many(film.bits, 1500, film.bits.color, 0.2), 1500, true)
    const far = many(film.bits, 700, film.bits.color, 0.12)
    far.castShadow = false
    spread(far, 700, false)
    for (let i = 0; i < 7; i++) w.add(mesh(new T.ConeGeometry(7 + hash(i) * 5, 5 + hash(i + 3) * 6, 40, 1), std(i % 2 ? o.hills[0] : o.hills[1], 1), -32 + i * 10.6, -2.2, -34 - hash(i + 8) * 10))
    if (film.figure) w.figure = place(figure('sit', 3.55), 53.5, 49, 0), w.add(w.figure)
    if (film.friend) w.friend = place(friend('hill', 2.5), 27.5, 60, 0.5), w.add(w.friend)
    w.product = product(film.figure ? 0.66 : 1.25, film.figure ? 1.34 : 2.5)
    w.add(w.product)
    w.clouds = [[-11, 5.2, -20, 2.2], [12, 6.4, -24, 2.6], [2, 8.6, -30, 2.4]].map(([x, y, z, s], i) => { const c = cloud(9, i * 20, o.cloud ?? blend(o.sky[2], '#ffffff', 0.55)); c.position.set(x, y, z); c.scale.setScalar(s); w.add(c); return c })
    w.fly = many(film.bits, 34, film.bits.color)
    w.add(w.fly)
    return w
  }
  let second // its picture, a canvas
  /** j: how far the product has come from the first picture (from: where it was there). */
  const secondShot = (f, j = 1, from) => {
    const w = get('second', secondWorld)
    const K = curve('second', clamp(f, 722, 858))
    const small = !!film.figure
    const rest = { px: 57.6, py: small ? (film.product.thing === 'cup' ? 81.5 : 77) : 60, s: 1, r: 0.03 }
    if (j < 1 && from) pin(w.product, { px: mix(from.px, K.px + (rest.px - K.c[0]) * K.s, j), py: mix(from.py, K.py + (rest.py - K.c[1]) * K.s, j), s: mix(from.s * (small ? 2.46 : 1.3), K.s, j), r: mix(from.r, K.r + 0.03, j) }, K, small ? 1.4 : 0.4)
    else pin(w.product, rest, null, small ? 1.4 : 0.4)
    w.product.rotation.y = mix(0, -0.12, j) + 0.05 * bob(f, 0, 0.03)
    if (w.figure) w.figure.position.y = wy(49) + 0.03 * bob(f, 0, 0.06), (w.figure.rotation.y = 0.12 + 0.07 * bob(f, 1, 0.025))
    if (w.friend) w.friend.rotation.y = 0.18 + 0.05 * bob(f, 2, 0.03)
    w.clouds.forEach((c, i) => { c.position.x = [-11, 12, 2][i] + (f - 740) * 0.006 * (i + 1) })
    for (let i = 0; i < 34; i++) put(w.fly, i, (hash(i) - 0.5) * 15, -1.5 + ((hash(i + 0.3) * 6 + f * 0.006 * (0.5 + hash(i + 0.6))) % 6), 2.5 - hash(i + 0.8) * 8, f * 0.02 + i, f * 0.013 * (i % 3), i, 0.12 + hash(i + 0.5) * 0.1)
    done(w.fly)
    shoot(w, HILL, 0.035 * bob(f, 0, 0.02))
    const [c, g] = sheet('second')
    lay(g)
    return (second = c)
  }
  const onHill = (g, m) => ride(g, m, () => g.drawImage(second, -7 * PX, -7 * PY, 114 * PX, 114 * PY))

  const opening = (g, f) => {
    const D = film.doors
    const over = ss(712.5, 720, f)
    if (over < 1) burst(f), lay(g)
    if (f > 711.5) {
      const from = curve('hero', clamp(f, 642, 722))
      secondShot(f, ss(713, 733, f), from)
      const m = curve('second', Math.max(f, 722))
      if (over < 1) {
        const r = mix(18, 120, out3((f - 711.5) / 8)) * fat(D[3], f, 711.5, 720)
        inside(g, D[3].door, 52 * PX, 50 * PY, r * 0.75 * PX, r * 0.75 * PX, 0, () => { g.globalAlpha = over; onHill(g, m) })
      } else onHill(g, m)
    }
    { const k = ss(640, 680, f); neon(g, D[0].line, mix(12, 30, k) * PX, mix(26, 42, k) * PY, mix(260, 1500, k ** 1.2), 0.12, D[0].color, mix(26, 70, k), ss(640, 652, f) * (1 - ss(668, 684, f)) * 0.9, { fringe: 16, core: 0.25 }) }
    { const e = out3((f - 672) / 11)
      neon(g, D[1].line, mix(85, 83, e) * PX, mix(46, 54, e) * PY, mix(90, 215, e), mix(-1.2, 0, e), D[1].color, 13, ss(672, 677, f) * (1 - ss(694, 712, f)), { sx: mix(0.25, 1, e), fringe: 5 })
      neon(g, D[1].line, mix(80, 52, ss(676, 712, f)) * PX, 48 * PY, mix(220, 1250, out3((f - 676) / 36)), 0, D[1].color, 26, ss(677, 681, f) * (1 - ss(698, 714, f)) * 0.7, { fringe: 8 }) }
    { const [a, e] = [ss(692, 697, f) * (1 - ss(720, 731, f)), out3((f - 692) / 14)]
      neon(g, D[2].line, mix(19, 17, e) * PX, 48 * PY, mix(70, 300, e), mix(0.5, 0, e), D[2].color, 22, a)
      neon(g, D[2].line, 19 * PX, 48 * PY, mix(300, 900, ss(698, 722, f)), 0, D[2].color, 13, a * ss(700, 706, f) * 0.8, { fringe: 5 }) }
    { const a = ss(714, 718, f) * (1 - ss(730, 741, f)); for (const [i, s0, s1] of [[0, 120, 1500], [1, 60, 1050], [2, 40, 300]]) neon(g, D[3].line, 52 * PX, 48 * PY, mix(s0, s1, out3((f - 714 - i * 2) / 22)), 0, D[3].color, mix(12, 26, ss(714, 734, f)), a * (1 - i * 0.15), { fringe: 7 }) }
    rings(g, 52 * PX, 48 * PY, mix(120, 1050, out3((f - 733) / 24)), [[1, 0.11, 0.6], [0.8, 0.05, 0.35]], ss(733, 739, f) * (1 - ss(748, 764, f)))
    if (f < 668) {
      const a = 1 - ss(631, 652, f)
      const colors = [D[0].color, D[1].color, D[2].color, COLORS[1], COLORS[3], COLORS[0]]
      g.save()
      g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 230 && a > 0; i++) {
        const s = i * 3.1
        const [an, v] = [hash(s) * TAU, 0.25 + hash(s + 1) * 1.2]
        const far = out3((f - 629) / 26) * v * 1250
        const [x, y] = [W * 0.5 + Math.cos(an) * far * 1.25, H * 0.5 + Math.sin(an) * far * 0.8]
        const l = mix(150, 14, ss(631, 648, f)) * (0.4 + hash(s + 2))
        g.save()
        g.translate(x, y)
        g.rotate(Math.atan2(y - H * 0.5, x - W * 0.5))
        g.globalAlpha = a * (0.3 + 0.5 * hash(s + 3))
        g.fillStyle = colors[i % 6]
        g.beginPath()
        g.roundRect(-l, -5, l * 1.6, 5 + 9 * hash(s + 4), 5)
        g.fill()
        g.restore()
      }
      g.restore()
      glow(g, W * 0.5, H * 0.36, 900, rgba(P.pale, 0.8), 0.45 * (1 - ss(631, 642, f)))
    }
    dust(g, f, 60, 3, { a: 0.35 })
  }
  /** A thin door grows further, so that it too fills the picture when it is through. */
  const fat = (door, f, a, b) => 1 + (Math.max(1, 0.62 / door.core) - 1) * ss(a, b, f)

  // ---- parts: the picture in the window of a machine that floats apart ----
  const DECK = (f) => ({
    x: keys(f, [782, 52.2], [806, 52], [820, 51.5], [836, 52], [850, 51.3], [874, 51], [898, 51]),
    y: keys(f, [782, 104], [788, 95], [796, 84], [806, 75], [820, 70], [836, 68.5], [850, 70], [862, 72.5], [874, 71], [886, 63], [896, 57.5], [899, 56]),
    r: keys(f, [782, 5.2], [788, 4.3], [796, 3.8], [806, 3], [820, 2.55], [836, 2.4], [846, 2.6], [850, 3], [856, 4.1], [862, 5.8], [868, 7.9], [874, 10], [886, 14.2], [896, 17], [900, 19]),
  })
  const partsWorld = () => {
    const c0 = film.parts
    const w = world({ env: 0.75, keyI: 2.4, rim: P.amber, rimI: 3.4, rimP: [5, 6, -5], bg: P.dark, fog: [P.dark, 14, 34], exp: 1.05 })
    const chrome = std('#d9d2c8', 0.18, { metalness: 1 })
    const [dark, brass, body, wood, red] = [std('#2a201b', 0.4, { metalness: 0.6 }), std(c0.metal, 0.24, { metalness: 1 }), phy(c0.body, 0.3), std(c0.wood, 0.55), phy(c0.accent, 0.28)]
    w.add(wall(-24, [[0, P.dark], [0.36, blend(P.tone, '#000000', 0.5)], [0.55, blend(P.tone, '#000000', 0.82)], [1, P.black]], [0.5, 0.42, 0.34, P.amber, 0.55], 1.15))
    const G = (w.g = new T.Group())
    w.add(G)
    w.parts = []
    const add = (o, x, y, z = 0) => { o.position.set((x - 52) * UX, (68.5 - y) * UY, z); o.home = o.position.clone(); shade(o); G.add(o); w.parts.push(o); return o }
    w.lamps = []
    const lit = (color) => { const m = std('#3a2414', 0.35, { emissive: color, emissiveIntensity: 0 }); w.lamps.push(m); return m }
    add(group(mesh(slab(6.1, 3.1, 0.5, 0.24, 6), body), mesh(slab(5.6, 2.6, 0.2, 0.09, 5), chrome, 0, 0, 0.24)), 52, 44, -1.5)
    add(group(mesh(slab(5.5, 0.34, 1.5, 0.12), red)), 52, 21.5, -1.6)
    add(group(mesh(slab(6.4, 0.22, 1.7, 0.1), wood)), 52, 92, -1.8)
    // four tools of the trade
    for (const [x, y, rz] of [[21, 18, 0.9], [27, 28, 0.75], [76, 26, -0.75], [82.5, 17, -0.9]]) {
      const l = lit(P.amber)
      const g = c0.tool
        ? group(turnTo(model(c0.tool, c0.metal), 1.5), mesh(tube(0.3, 0.05), l, 0, 0, -0.25, Math.PI / 2))
        : group(mesh(tube(0.44, 0.24), chrome, 0, 0, 0, Math.PI / 2), mesh(tube(0.36, 0.05), l, 0, 0, 0.13, Math.PI / 2), mesh(new T.TorusGeometry(0.42, 0.035, 12, 48), brass, 0, 0, 0.12), mesh(tube(0.085, 0.95, 24, 0.12), wood, 0, -0.86, 0), mesh(tube(0.1, 0.1), brass, 0, -0.42, 0))
      g.rotation.z = rz * 1.2
      add(g, x, y, 0.35)
    }
    // the dial, with a needle that climbs
    const face = painted(512, 512, (g) => {
      g.fillStyle = '#fff4df'
      g.beginPath()
      g.arc(256, 256, 256, 0, 7)
      g.fill()
      g.translate(256, 256)
      for (let i = 0; i <= 24; i++) { g.save(); g.rotate(-2.3 + (i / 24) * 4.6); g.fillStyle = i > 17 ? c0.accent : '#2a1206'; g.fillRect(-4, -224, i % 4 ? 6 : 12, i % 4 ? 26 : 48); g.restore() }
    })
    w.needle = group(mesh(slab(0.06, 0.72, 0.05, 0.02, 2), red, 0, 0.26, 0.2), mesh(tube(0.09, 0.1), brass, 0, 0, 0.2, Math.PI / 2))
    add(group(mesh(tube(0.9, 0.3), brass, 0, 0, 0, Math.PI / 2), mesh(new T.CircleGeometry(0.8, 64), std('#ffffff', 0.4, { map: face, emissive: '#ffffff', emissiveMap: face, emissiveIntensity: 0.18 }), 0, 0, 0.16), mesh(new T.TorusGeometry(0.86, 0.06, 16, 80), chrome, 0, 0, 0.15), w.needle), 24.5, 52, 0.2)
    // the round plate with the four doors as buttons
    const plate = group(mesh(tube(0.86, 0.22), dark, 0, 0, 0, Math.PI / 2), mesh(new T.TorusGeometry(0.86, 0.05, 16, 80), brass, 0, 0, 0.1))
    w.signs = film.doors.map((d, i) => { const o = group(doorBody(d)); o.position.set([0, 0.46, 0, -0.46][i], [0.46, 0, -0.46, 0][i], 0.24); o.scale.setScalar(0.19); plate.add(o); return o })
    add(plate, 79.5, 51, 0.2)
    for (const [x, y] of [[36, 82.5], [69, 79.5]]) add(group(mesh(tube(0.46, 0.34), chrome, 0, 0, 0, Math.PI / 2), mesh(tube(0.34, 0.06), dark, 0, 0, 0.19, Math.PI / 2), mesh(new T.TorusGeometry(0.4, 0.04, 14, 60), lit(P.warm), 0, 0, 0.18)), x, y, 0.3)
    const pipe = (s) => new T.TubeGeometry(new T.CatmullRomCurve3([[0, 0.9, 0], [0.1 * s, 0.2, 0.3], [-0.2 * s, -0.5, 0.2], [0.1 * s, -1.1, 0.1]].map((p) => new T.Vector3(...p))), 50, 0.055, 12)
    add(group(mesh(pipe(1), chrome)), 13.5, 40, -0.3)
    add(group(mesh(pipe(-1), chrome)), 91, 47, -0.3)
    add(group(mesh(new T.CapsuleGeometry(0.42, 1.1, 12, 36), brass, 0, 0, 0, 0, 0, 1.2)), 93, 21, -1)
    add(group(turnTo(model(film.items[2], film.items[2].color), 0.7)), 96, 73, 0.4)
    const coil = Array.from({ length: 121 }, (_, i) => new T.Vector3(Math.cos((i / 120) * Math.PI * 12) * 0.1, (i / 120 - 0.5) * 0.42, Math.sin((i / 120) * Math.PI * 12) * 0.1))
    w.springs = plain(new T.TubeGeometry(new T.CatmullRomCurve3(coil), 150, 0.018, 6), brass, 22)
    w.nuts = plain(tube(0.11, 0.09, 6), chrome, 30)
    w.bits = many(film.bits, 150, film.bits.color)
    G.add(w.springs, w.nuts, w.bits)
    // the button we go into
    w.lit = std('#fff3dd', 0.35, { emissive: P.pale, emissiveIntensity: 0.15 })
    w.button = group(mesh(tube(1, 0.3, 90), chrome, 0, 0, 0, Math.PI / 2), mesh(new T.TorusGeometry(0.98, 0.1, 20, 120), brass, 0, 0, 0.12), mesh(tube(0.82, 0.16, 90), w.lit, 0, 0, 0.16, Math.PI / 2))
    const icon = group(turnTo(model(film.product.thing, film.product.color), 0.62))
    icon.position.set(0, 0, 0.42)
    w.button.add(icon)
    add(w.button, 52, 68.5, 0)
    w.button.scale.setScalar(2.4 * UX)
    // the window
    const [x0, x1, y0, y1] = [-0.46, 0.522, -0.515, 0.45]
    const [cx, cy, ww, hh] = [((x0 + x1) / 2) * VW, ((y0 + y1) / 2) * VH, (x1 - x0) * VW, (y1 - y0) * VH]
    const pane = new T.PlaneGeometry(ww, hh)
    const uv = pane.attributes.uv
    for (let i = 0; i < 4; i++) uv.setXY(i, 0.5 + ((uv.getX(i) ? x1 : x0) / 1.07) * (107 / 114), 0.5 + ((uv.getY(i) ? y1 : y0) / 1.07) * (107 / 114))
    w.window = shade(group(mesh(slab(ww + VW * 0.03, hh + VH * 0.045, 0.3, 0.14, 6), body, cx, cy, -0.2)))
    w.glass = new T.MeshBasicMaterial({ toneMapped: false, fog: false })
    w.window.add(mesh(pane, w.glass, cx, cy, 0))
    w.add(w.window)
    return w
  }
  const turnTo = (m, tall) => { const s = sizeOf(m); m.scale.setScalar(tall / Math.max(s[1], s[0])); return m }
  const views = new Map() // the hill as a texture, one for each picture size
  const parts = (g, f) => {
    const c = sharp || !second ? secondShot(f) : second // through the window one picture for the whole Frame will do
    const w = get('parts', partsWorld)
    if (!views.has(c)) { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = T.LinearFilter; views.set(c, t) }
    const map = views.get(c)
    map.needsUpdate = true
    if (w.glass.map !== map) (w.glass.map = map), (w.glass.needsUpdate = true)
    const b = DECK(f)
    const k = b.r / 2.4
    const at = (x, y) => [(b.x + (x - 52) * k) * PX, (b.y + (y - 68.5) * k) * PY]
    const u = PX * k
    w.g.position.set(wx(b.x), wy(b.y), 0)
    w.g.scale.setScalar(k)
    const e = out3((f - 782) / 34)
    const on = (a, d = 9) => (f < a ? 0 : Math.exp(-(f - a) / d) * Math.min(1, f - a))
    w.parts.forEach((o, i) => {
      const t = i * 2.1
      o.position.set(o.home.x + 0.02 * bob(f, t, 0.05), o.home.y + 0.03 * bob(f, t + 1, 0.045), o.home.z - (1 - e) * 0.8 * (i % 3))
      if (i > 2 && o !== w.button) o.rotation.y = (1 - e) * (i % 2 ? 1.6 : -1.6) + 0.12 * bob(f, t, 0.04), (o.rotation.x = (1 - e) * 0.8 + 0.08 * bob(f, t + 2, 0.05))
    })
    const L = [Math.max(on(812), on(838) * 0.8), Math.max(on(796), on(822) * 0.8), Math.max(on(806), on(832) * 0.8), Math.max(on(822), on(846) * 0.8), on(818), on(826)]
    w.lamps.forEach((m, i) => { m.emissiveIntensity = 0.15 + 3.2 * L[i] })
    w.needle.rotation.z = 2.2 - 3.4 * out3((f - 798) / 44) - 0.05 * bob(f, 0, 0.9)
    w.signs.forEach((o, i) => { const l = on([828, 834, 840, 845][i], 10); o.position.z = 0.24 + 0.35 * l; o.rotation.y = 0.35 * bob(f, i, 0.06) + l * 1.2 })
    for (let i = 0; i < 22; i++) put(w.springs, i, (((i * 8.6 + f * 0.1) % 137) - 70) * UX, wy(i % 2 ? 13 : 72.5) + 18.5 * UY, -0.7, 0.3 * bob(f, i, 0.04), 0, i + f * 0.01, 1)
    for (let i = 0; i < 30; i++) put(w.nuts, i, (((i * 6.1 + 3 - f * 0.12 + 200) % 137) - 70) * UX, (68.5 - (i % 2 ? 9 : 76)) * UY, -0.5 + hash(i), f * 0.02 + i, i, f * 0.015, 1)
    for (let i = 0; i < 150; i++) put(w.bits, i, (hash(i) - 0.5) * 15, (68.5 - 74 - hash(i + 0.3) * 34) * UY + 0.08 * bob(f, i, 0.03), -2.5 + hash(i + 0.6) * 3.4, f * 0.012 + i, f * 0.01, i, 0.05 + hash(i + 0.8) * 0.1)
    done(w.springs, w.nuts, w.bits)
    let m = curve('second', Math.min(f, 858))
    if (f > 858) { const a = DECK(858); const kk = b.r / a.r; m = { ...m, s: m.s * kk, px: b.x + (m.px - a.x) * kk, py: b.y + (m.py - a.y) * kk } }
    pin(w.window, { px: m.px + (50 - m.c[0]) * m.s, py: m.py + (50 - m.c[1]) * m.s, s: m.s, r: m.r }, null, 0)
    const l = ss(876, 892, f)
    w.lit.emissiveIntensity = 0.15 + 0.9 * l
    shoot(w)
    lay(g)
    if (f < 790) { g.save(); g.globalAlpha = 1 - ss(781, 783.4, f); onHill(g, curve('second', Math.max(f, 722))); g.restore() }
    dust(g, f, 90, 40, { a: 0.6, size: 6, y0: 0.55, y1: 1.02, color: P.pale, v: 0.5 })
    dust(g, f, 40, 90, { a: 0.3 })
    const ring = (a, x, y, r = 8) => { const t = (f - a) / 26; if (t > 0 && t < 1) rings(g, ...at(x, y), mix(2.2, r, out3(t)) * u, [[1, 0.12, 0.85]], 1 - t ** 2) }
    for (const [x, y, a] of [[21, 18, 812], [27, 28, 796], [76, 26, 806], [82.5, 17, 822]]) ring(a, x, y), ring(a + 26, x, y, 9)
    for (const [a, r] of [[800, 11], [810, 9], [826, 12]]) ring(a, 24.5, 52, r)
    for (const [i, [x, y]] of [[39, 23.5], [64, 22]].entries()) {
      const t = film.parts.dials?.[i]
      const a = ss(800 + i * 3, 808 + i * 3, f)
      if (!t || !a) continue
      const size = 1.7 * u
      g.save()
      g.translate(...at(x, mix(y - 9, y, out3((f - 800 - i * 3) / 14))))
      g.rotate((1 - out3((f - 800) / 22)) * -0.6)
      g.globalAlpha = a
      g.font = `600 ${size}px 'Reel Round'`
      const half = Math.max(4.6 * u, g.measureText(t).width / 2 + 1.3 * u)
      g.beginPath()
      g.roundRect(-half, -1.5 * u, half * 2, 3 * u, 1.5 * u)
      g.fillStyle = '#fff1dc'
      g.fill()
      g.lineWidth = 0.22 * u
      g.strokeStyle = c0line()
      g.stroke()
      g.fillStyle = blend(P.tone, '#000000', 0.78)
      g.textAlign = 'center'
      g.fillText(t, 0, 0.6 * u)
      g.restore()
    }
    tag(g, film.parts.hint, ...at(52, 79.5), 1.75 * u, ss(828, 838, f) * (1 - ss(884, 894, f)), { align: 'center', blur: 8 })
    if (l) glow(g, ...at(52, 68.5), b.r * PX * 1.5, rgba(P.pale, 0.8), l * 0.55)
    film.doors.forEach((d, i) => { const t = (f - [828, 834, 840, 845][i]) / [30, 30, 28, 26][i]; if (t > 0 && t < 1) neon(g, d.line, ...at(79.5, 51), mix(2, 15, out3(t)) * u, 0, d.color, Math.max(8, 0.55 * u), (1 - t ** 2.2) * 0.95, { fringe: 6, core: 0.35 }) })
    const D = film.doors
    neon(g, D[0].line, 51 * PX, mix(40, 34, ss(852, 890, f)) * PY, mix(300, 1500, out3((f - 850) / 34)), 0, D[0].color, 34, ss(852, 858, f) * (1 - ss(886, 898, f)), { fringe: 15, core: 0.25 })
    neon(g, D[2].line, b.x * PX, b.y * PY, mix(220, 1050, out3((f - 876) / 22)), 0, D[2].color, 30, ss(877, 884, f), { core: 0.5, fringe: 4 })
    neon(g, D[1].line, b.x * PX, b.y * PY, mix(500, 1010, out3((f - 878) / 18)), 0, D[1].color, 24, ss(879, 887, f) * 0.8, { fringe: 9, core: 0.2, sx: 1.15 })
  }
  const c0line = () => film.parts.metal

  // ---- the four doors ----
  const doorBody = (d) => {
    const m = model(d.body?.thing ?? d.shape, d.body?.color ?? d.color)
    const s = sizeOf(m)
    m.scale.setScalar(Math.min(2.6 / Math.max(s[0], s[1]), 4.2 / (s[0] + s[1])))
    if (d.shape === 'bean') m.rotation.z = -0.42
    return m
  }
  const doorWorld = () => {
    const w = world({ clear: true, env: 0.9, keyI: 3.2, rim: P.amber, rimI: 4, exp: 1.08 })
    w.doors = film.doors.map((d) => { const g = group(doorBody(d)); w.add(g); return g })
    return w
  }
  const ROW = (f) => ({
    z: keys(f, [928, 1], [938, 1.01], [942, 1.05], [944, 1.1], [946, 1.24], [949, 1.87], [951, 2.6], [953, 3.6], [955, 5.5], [958, 9], [962, 14], [966, 22]),
    x: keys(f, [928, 17.6], [942, 16.6], [946, 14.8], [949, 12], [951, 8], [953, 4], [955, 1], [960, 12], [966, 30]),
    y: keys(f, [928, 50], [944, 49], [950, 53], [955, 52], [966, 50]),
  })
  const stand = (o, x, y, r, ry, rz) => {
    o.visible = r > 0.05
    const k = r * UX
    o.position.set(wx(x), wy(y), 0)
    o.scale.set(k, k, Math.min(k, 1.1))
    o.rotation.set(0.12, ry, rz)
  }
  const doors = (g, f) => {
    const D = film.doors
    const l = ss(898, 908, f)
    const bg = g.createRadialGradient(W * 0.5, H * 0.62, 60, W * 0.5, H * 0.55, W * 0.62)
    bg.addColorStop(0, rgba(P.tone, l))
    bg.addColorStop(0.5, rgba(blend(P.tone, '#000000', 0.48), l))
    bg.addColorStop(1, P.black)
    g.fillStyle = P.black
    g.fillRect(0, 0, W, H)
    g.fillStyle = bg
    g.fillRect(0, 0, W, H)
    g.save()
    g.globalCompositeOperation = 'lighter'
    for (const [x, w] of [[15, 3], [18, 5]]) {
      const c = g.createLinearGradient(0, 0, 0, H * 0.6)
      c.addColorStop(0, rgba(P.core, 0.3))
      c.addColorStop(1, rgba(P.core, 0))
      g.fillStyle = c
      g.globalAlpha = ss(914, 926, f)
      g.beginPath()
      for (const [px, py] of [[x, 0], [x + 1, 0], [x + w * 2.2, 60], [x - w * 1.6, 60]]) g.lineTo(px * PX, py * PY)
      g.fill()
    }
    g.restore()
    dust(g, f, 120, 200, { a: 0.8, y1: 0.42, v: f > 940 ? 3 : 0.4 })
    if (f < 909) {
      const [c, b] = sheet('before')
      if (film.skipParts) secondShot(782), onHill(b, curve('second', 782))
      else parts(b, f)
      g.save()
      g.globalAlpha = 1 - ss(897.6, 907, f)
      full(g, c)
      g.restore()
    }
    if (f < 936) rings(g, 51 * PX, 51 * PY, keys(f, [898, 370], [900, 450], [904, 640], [908, 830], [913, 1000], [919, 1160], [928, 1330], [936, 1500]), [[1, 0.13, 0.95], [0.8, 0.06, 0.7], [0.62, 0.05, 0.45]], 1 - ss(922, 936, f))
    const w = get('doors', doorWorld)
    const row = ROW(f)
    w.doors.forEach((o, i) => {
      const e = out3((f - [911, 901, 904, 908][i]) / 20)
      const x = row.x + [0, 22.4, 45, 68][i] * row.z + (1 - e) * [-26, -6, 18, 14][i]
      const y = row.y + [0, 8, -14, 4][i] * (1 - e)
      const r = [7.9, 8.8, 8.8, 7.6][i] * row.z * keys(f, [908, 1.42], [916, 1.32], [924, 1.08], [934, 1])
      stand(o, x, y, e > 0 && x - r * 1.5 < 100 ? r : 0, (1 - e) * [2.6, 3.4, 4, 3.6][i] + 0.28 * bob(f, i * 1.3, 0.045) * (row.z < 1.5 ? 1 : 0), -(1 - e) * [0.3, 0.5, 1.3, 0.25][i])
    })
    shoot(w)
    lay(g)
    if (f > 942) {
      const r = 7.9 * row.z * PX
      const [x, y] = [row.x * PX, row.y * PY]
      const [c, b] = sheet('next')
      world4(0, b, Math.max(f, 958))
      g.save()
      g.globalAlpha = ss(942, 949, f)
      inside(g, D[0].door, x, y, r * 0.93 * fat(D[0], f, 950, 959), r * 0.93 * fat(D[0], f, 950, 959), 0, () => full(g, c))
      g.restore()
      neon(g, D[0].line, x, y, r * 1.02, 0, D[0].color, Math.min(90, 12 * row.z ** 0.75), ss(942, 948, f), { fringe: 10, core: 0.5 })
      neon(g, D[0].line, x, y, r * 1.28, 0, D[0].color, Math.min(70, 10 * row.z ** 0.7), 0.75 * ss(942, 948, f), { fringe: 14, core: 0.2 })
    }
    if (f < 912) glow2(g, 51 * PX, 54 * PY, keys(f, [898, 170], [901, 380], [910, 260]) * 1.15, (1 - ss(901, 911, f)) * 0.9)
  }
  const glow2 = (g, x, y, r, a) => {
    const c = g.createRadialGradient(x, y, 0, x, y, r)
    c.addColorStop(0, P.core)
    c.addColorStop(0.75, P.pale)
    c.addColorStop(1, rgba(P.amber, 0))
    g.save()
    g.globalAlpha = a
    g.fillStyle = c
    g.fillRect(0, 0, W, H)
    g.restore()
  }

  // ---- the places a word can stand in ----
  // Each makes a world from the colours in film.js; `live` moves what lives in it. back: it follows the measured move of the ground.
  const PLACES = {
    /** Open land with a path, things in rows on both sides, one tall plant close by. */
    land: {
      back: true,
      make: ({ sky = ['#4fa9dc', '#b7e0ee', '#fff0cc', '#ffe9bd'], ground = '#8fae45', path = '#eec48b', rows = { thing: 'bush', color: '#3f7a34' }, dots = '#d6301c', plant = '#2f7a35', bits = film.bits }) => {
        const w = world({ env: 0.45, key: '#fff0cf', keyI: 3.6, keyP: [-8, 11, 8], rim: '#ffd78a', rimI: 1.4, sky: blend(sky[1], '#ffffff', 0.4), gnd: blend(ground, '#000000', 0.25), hemi: 1, bg: sky[1], fog: [blend(sky[1], sky[2], 0.35), 16, 70] })
        w.add(wall(-90, [[0, sky[0]], [0.5, sky[1]], [0.75, sky[2]], [1, sky[3] ?? sky[2]]], [0.7, 0.3, 0.3, '#fffae1', 0.95]))
        const h = (x, z) => -2.95 + (z < 0 ? -z * 0.045 : 0) + Math.sin(x * 0.16 + z * 0.09) * Math.min(1, Math.max(0, -z / 9)) + 0.9 * Math.exp(-((x + 7.5) ** 2 + (z + 2) ** 2) / 14)
        const bend = (z) => 1.2 + 1.6 * Math.sin(z * 0.23)
        w.add(land(150, 100, ground, h), land(150, 100, path, (x, z) => h(x, z) + 0.05 - Math.min(1.2, Math.max(0, Math.abs(x - bend(z)) - 1.5 + z * 0.02) * 0.8)))
        if (rows) {
          const n = 640
          const [I, D] = [many(rows, n, rows.color, 0.2), dots && plain(new T.SphereGeometry(1, 8, 6), phy(dots, 0.3), 1500)]
          let c = 0
          for (let i = 0; i < n; i++) {
            const row = i % 16
            const z = -1.5 - row * 2.1 - hash(row) * 0.5
            const x = bend(z) + (i % 2 ? 1 : -1) * (3 + (i >> 5) * 1.25 + hash(i) * 0.4)
            const s = 0.5 + hash(i + 0.4) * 0.22
            const y = h(x, z) + s * 0.55
            put(I, i, x, y + s * 0.1, z, 0, (hash(i + 1) - 0.5) * 1.6, 0, s)
            for (let k = 0; D && k < 3 && c < 1500 && row < 6; k++, c++) { const [a, e] = [hash(i * 3 + k) * 6.28, hash(i * 3 + k + 0.5) * 1.1]; put(D, c, x + Math.cos(a) * s * Math.cos(e), y + Math.sin(e) * s * 0.9, z + Math.abs(Math.sin(a)) * s * Math.cos(e) + 0.05, 0, 0, 0, 0.075) }
          }
          w.add(I)
          if (D) (D.count = c), w.add(D)
        }
        if (plant) {
          const lg = new T.SphereGeometry(1, 16, 10)
          lg.scale(0.32, 0.07, 1)
          const [L, B] = [plain(lg, phy(plant, 0.42), 90), dots && plain(new T.SphereGeometry(1, 16, 12), phy(dots, 0.22), 34)]
          for (let i = 0; i < 90; i++) { const [a, t] = [hash(i) * 6.28, hash(i + 0.4)]; put(L, i, -6.25 + Math.cos(a) * (0.35 + t * 0.6), -3.1 + t * 5, -1.2 + Math.sin(a) * 0.7, 0.5 + hash(i + 0.2) * 1.1, a + 1.57, (hash(i + 0.8) - 0.5) * 2.2, 0.75 + hash(i + 0.9) * 0.45) }
          for (let i = 0; B && i < 34; i++) put(B, i, -6.3 + hash(i + 0.3) * 1.2, -2.5 + hash(i + 0.6) * 3.8, -0.45 + hash(i) * 0.4, 0, 0, 0, 0.13 + hash(i + 0.7) * 0.05)
          w.add(L)
          if (B) w.add(B)
        }
        const lie = many(bits, 70, bits.color)
        for (let i = 0; i < 70; i++) { const z = 3 - hash(i) * 9; const x = bend(z) + (hash(i + 0.4) - 0.5) * 7; put(lie, i, x, h(x, z) + 0.14, z, -1.4, hash(i + 0.2) * 6, hash(i + 0.7) * 6, 0.17 + hash(i + 0.6) * 0.1) }
        w.add(lie)
        for (let i = 0; i < 6; i++) { const c = cloud(10, i * 17, '#ffffff'); c.position.set(-30 + i * 12, 9 + hash(i) * 7, -48 - hash(i + 3) * 10); c.scale.setScalar(2.6 + hash(i + 7) * 1.6); w.add(c) }
        w.fly = many(bits, 16, bits.color)
        w.add(w.fly)
        return w
      },
      live: (w, f) => { for (let i = 0; i < 16; i++) put(w.fly, i, (hash(i) - 0.5) * 14 + (f - 1000) * 0.004 * (i % 3), -0.6 + hash(i + 0.4) * 3.6 + 0.12 * bob(f, i, 0.05), 3 - hash(i + 0.7) * 7, f * 0.03 + i, f * 0.02, i, 0.1 + hash(i + 0.2) * 0.12); done(w.fly) },
      dust: [46, 300, { a: 0.4 }],
    },
    /** Inside something round that turns, with light at its end and things tumbling through it. */
    tunnel: {
      make: ({ wall: color = '#d02a12', ribs = '#ff5a28', light = ['#ffcf7a', '#ff6a22', '#a81408'], bits = film.bits }) => {
        const w = world({ env: 0.25, key: blend(light[0], '#ffffff', 0.25), keyI: 3.4, keyP: [-5, 6, 10], rim: ribs, rimI: 4, sky: ribs, gnd: blend(color, '#000000', 0.6), hemi: 1.1, bg: blend(color, '#000000', 0.35), fog: [blend(color, light[2], 0.3), 12, 34], exp: 1.08 })
        const r = 7.2
        w.turns = new T.Group()
        const tubeWall = mesh(new T.CylinderGeometry(r, r * 0.92, 44, 96, 1, true), new T.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.35, side: T.BackSide }), 0, 0, -14, Math.PI / 2)
        tubeWall.receiveShadow = true
        const R1 = plain(slab(0.16, 0.85, 40, 0.05, 3), std(ribs, 0.4, { metalness: 0.4 }), 12)
        for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; put(R1, i, Math.sin(a) * (r - 0.4), Math.cos(a) * (r - 0.4), -14, 0, 0, -a, 1) }
        const holes = plain(tube(0.13, 0.05, 12), new T.MeshBasicMaterial({ color: light[0], toneMapped: false }), 480)
        for (let i = 0; i < 480; i++) { const n = Math.floor(i / 24); const a = ((i % 24) / 24) * TAU + 0.13 + n * 0.13; put(holes, i, Math.sin(a) * (r - 0.03), Math.cos(a) * (r - 0.03), 4 - n * 1.7, 0, 0, -a, 1) }
        holes.castShadow = false
        w.turns.add(tubeWall, R1, holes)
        const end = painted(512, 512, (g) => { const c = g.createRadialGradient(256, 256, 20, 256, 256, 256); light.forEach((l, i) => c.addColorStop([0, 0.35, 1][i], l)); g.fillStyle = c; g.fillRect(0, 0, 512, 512) })
        w.fly = many(bits, 260, blend(bits.color ?? '#6a3113', '#000000', 0.12))
        w.add(w.turns, mesh(new T.CircleGeometry(r, 80), new T.MeshBasicMaterial({ map: end, toneMapped: false, fog: false }), 0, 0, -30), w.fly)
        return w
      },
      live: (w, f) => {
        w.turns.rotation.z = f * 0.018
        for (let i = 0; i < 260; i++) { const r = 2.6 + hash(i) ** 0.6 * 3.9; const a = hash(i + 0.3) * TAU + f * 0.018 * (0.7 + hash(i + 0.1) * 0.7) + 0.25 * bob(f, i, 0.06); put(w.fly, i, Math.cos(a) * r * 1.1, Math.sin(a) * r, 2.5 - hash(i + 0.6) * 20, f * 0.05 + i, f * 0.04, i, 0.16 + hash(i + 0.8) * 0.16) }
        done(w.fly)
      },
      dust: [60, 400, { a: 0.5, size: 7, warm: true }],
    },
    /** A wide cool plain with big blocks (or towers, trees, boxes) standing about, and a shining pool. */
    blocks: {
      back: true,
      make: ({ sky = ['#2f6fae', '#86b8de', '#cfe6f5', '#b8d6ea'], ground = '#c9e0f2', stand: v = { thing: 'block', color: '#79b7e8' }, pool = '#4a1f0c', bits = film.bits, tall = 1 }) => {
        const w = world({ env: 0.55, key: '#fff0dc', keyI: 2.5, keyP: [-6, 10, 8], rim: '#6fb0ff', rimI: 3.4, sky: blend(sky[1], '#ffffff', 0.4), gnd: blend(ground, sky[0], 0.5), hemi: 0.8, bg: sky[1], fog: [blend(sky[1], ground, 0.15), 15, 60] })
        w.add(wall(-80, [[0, sky[0]], [0.5, sky[1]], [0.8, sky[2]], [1, sky[3] ?? sky[2]]], [0.5, 0.35, 0.3, '#fffaec', 0.6]))
        w.add(land(120, 90, ground, (x, z) => -2.42 + 0.22 * Math.sin(x * 0.7) * Math.cos(z * 0.5) + (z < -6 ? (-z - 6) * 0.05 : 0), 0.6))
        const I = many(v, 74, v.color, 0.4)
        const straight = tall !== 1 || v.thing !== 'block'
        for (let i = 0; i < 74; i++) {
          const far = i > 26
          const z = far ? -10 - hash(i) * 34 : 1.5 - hash(i) * 7
          const x = far ? (hash(i + 0.3) - 0.5) * 80 : (i % 2 ? 1 : -1) * (4.2 + hash(i + 0.3) * 4)
          const s = (far ? 2 + hash(i + 0.5) * 4.4 : 0.6 + hash(i + 0.5) * 1.1) * 0.59
          const lean = straight ? 0 : 1
          put(I, i, x, -2.5 + s * (straight ? tall * 0.95 : 0.64), z, (hash(i + 0.7) - 0.5) * 0.7 * lean, straight ? (hash(i + 0.8) - 0.5) * 0.8 : hash(i + 0.8) * 3, (hash(i + 0.9) - 0.5) * 0.8 * lean, s, s * tall, s)
        }
        w.add(I)
        if (pool) { const p = mesh(new T.CircleGeometry(6.5, 80), phy(pool, 0.06, { clearcoat: 1 }), 3.4, -2.2, 0.8, -Math.PI / 2); p.scale.set(1.5, 0.5, 1); p.receiveShadow = true; w.add(p) }
        const lie = many(bits, 60, bits.color)
        for (let i = 0; i < 60; i++) put(lie, i, (hash(i) - 0.5) * 15, -2.2 + hash(i + 0.2) * 0.08, 3 - hash(i + 0.5) * 8, -1.5, hash(i + 0.6) * 6, hash(i + 0.4) * 6, 0.17)
        w.add(lie)
        return w
      },
      dust: [110, 500, { a: 0.65, v: 1.4 }],
    },
    /** Behind a counter: tiles, shelves full of goods, lamps, goods on the counter too. */
    shop: {
      back: true,
      make: ({ wall: color = '#9dbb93', tile = '#b9d3aa', counter = '#a45c28', shelf = '#5e2f14', lamp = '#d9531c', goods = 'cup', colors = ['#dd5a1a', '#f3dfbf', '#5a8a6a', '#ecb23a', '#b7a6ff'], machine = true, bits = film.bits }) => {
        const w = world({ env: 0.55, key: '#ffe2b0', keyI: 3.2, keyP: [-7, 8, 9], rim: '#ffb35a', rimI: 2.4, sky: '#ffe9c8', gnd: blend(counter, '#000000', 0.25), hemi: 0.8, bg: blend(tile, '#ffffff', 0.2), fog: [blend(tile, '#ffc070', 0.45), 16, 46], exp: 1.02 })
        const back = mesh(new T.PlaneGeometry(60, 34), std(color, 0.9), 0, 2, -13)
        back.receiveShadow = true
        const tiles = plain(slab(1.5, 0.7, 0.12, 0.05, 2), phy(tile, 0.25), 460)
        for (let i = 0; i < 460; i++) { const r = Math.floor(i / 23); put(tiles, i, -18 + (i % 23) * 1.6 + (r % 2) * 0.8, -6 + r * 0.79, -12.8, 0, 0, 0, 1) }
        w.add(back, tiles, shade(group(mesh(slab(40, 0.5, 13, 0.12), std(counter, 0.42), 0, -2.7, -1.5), ...[0.4, 2.9, 5.2].map((y) => mesh(slab(30, 0.24, 2, 0.06, 3), std(shelf, 0.6), -4, y, -11.6)))))
        const list = [goods].flat()
        const kinds = colors.map((c, i) => { const m = read(list[i % list.length], c); return { v: m.thing, c: m.color ?? c, at: [] } })
        w.stock = []
        for (let i = 0; i < 36; i++) kinds[(i * 3 + Math.floor(i / 12)) % kinds.length].at.push([-17 + (i % 12) * 2.3 + hash(i) * 0.5, [0.52, 3.02, 5.32][Math.floor(i / 12)], -11.4, (1.25 + hash(i + 4) * 0.35) * 0.55, -0.6 + hash(i + 2) * 1.4, null])
        for (let i = 0; i < 26; i++) kinds[(i * 2 + 1) % kinds.length].at.push([-7.6 + (i % 9) * 1.3 + hash(i) * 0.4, -2.44, -4.6 + Math.floor(i / 9) * 2.3 + hash(i + 1) * 0.6, (0.85 + hash(i + 5) * 0.3) * 0.55, -0.8 + hash(i + 3) * 1.8, i])
        for (const k of kinds) if (k.at.length) {
          const I = many(k.v, k.at.length, k.c, 0.35)
          I.geometry.computeBoundingBox()
          const low = I.geometry.boundingBox.min.y
          k.at.forEach(([x, y, z, s, ry], i) => put(I, i, x, y - low * s, z, 0, ry, 0, s))
          w.stock.push({ I, at: k.at, low })
          w.add(I)
        }
        for (let i = 0; i < 5; i++) {
          const g = group(mesh(new T.ConeGeometry(0.95, 0.85, 40, 1, true), new T.MeshStandardMaterial({ color: lamp, roughness: 0.4, side: T.DoubleSide })), mesh(new T.SphereGeometry(0.3, 20, 14), new T.MeshBasicMaterial({ color: '#fff0c4', toneMapped: false }), 0, -0.35, 0), mesh(tube(0.025, 6, 6), std(shelf, 0.6), 0, 3.3, 0))
          g.position.set(-8 + i * 4.4, 3.7 + (i % 2) * 0.35, -6.5)
          w.add(g)
        }
        const light = new T.PointLight('#ffc36a', 60, 24, 1.8)
        light.position.set(-2, 3, -6)
        w.add(light)
        if (machine) {
          const [a, ch] = [phy('#f3dfbf', 0.25), std('#ded6cb', 0.16, { metalness: 1 })]
          const m = group(mesh(slab(4.6, 1.3, 1.9, 0.12, 5), a, 0, 2.4, 0), mesh(slab(4.6, 0.25, 2.1, 0.12, 5), ch, 0, 1.65, 0), mesh(slab(4.8, 0.4, 2.3, 0.12, 5), phy(lamp, 0.3), 0, 0.2, 0), mesh(slab(4.2, 1.4, 0.8, 0.12, 5), ch, 0, 1, -0.6), ...[-1.2, 1.2].map((x) => mesh(tube(0.42, 0.4), ch, x, 1.35, 0.8)))
          m.position.set(6.6, -2.4, -4.6)
          m.rotation.y = -0.3
          w.add(shade(m))
        }
        const lie = many(bits, 80, bits.color)
        for (let i = 0; i < 80; i++) put(lie, i, -7 + hash(i) * 11, -2.34, 1.5 + hash(i + 0.4) * 2.6, -1.5, hash(i + 0.2) * 6, hash(i + 0.6) * 6, 0.13)
        w.add(lie)
        return w
      },
      live: (w, f) => { for (const { I, at, low } of w.stock) { at.forEach(([x, y, z, s, ry, n], i) => n !== null && put(I, i, x, y - low * s + Math.max(0, bob(f, n * 1.7, 0.16)) * 0.16, z, 0, ry, 0.06 * bob(f, n * 1.7 + 1, 0.16), s)); done(I) } },
      dust: [40, 640, { a: 0.35 }],
    },
  }

  // ---- the four worlds ----
  // Where word and figure stand in each, and how they come: the measured moves, one set for each of the four.
  const slotWorld = (n) => {
    const v = film.worlds[n]
    const own = film.places?.[v.place]
    const kind = own ?? PLACES[v.place]
    if (!kind) throw new Error(`film.js: there is no place "${v.place}". Places: ${Object.keys(PLACES).join(', ')}, or one of your own in places`)
    const w = kind.make({ ...v.look, kit: { THREE: T, world, wall, land, cloud, model, many, plain, put, done, std, phy, mesh, group, tube, slab, shade, blend, hash, bob } })
    w.kind = kind
    w.words = new T.Group()
    w.add(w.words)
    w.figure = figure(`world${n + 1}`, VH * [0.6, 0.86, 0.79, 0.98][n])
    w.actors = group(w.figure)
    if (n === 2) {
      if (film.friend) { w.friend = friend('world3', VH * 0.52); w.figure.position.set(wx(43), wy(50), 0); w.friend.position.set(wx(59.5), wy(62.5), 0.35); w.actors.add(w.friend) }
      else w.figure.position.set(wx(50), wy(47), 0)
      const m = model(film.items[1], film.items[1].color)
      m.scale.setScalar(3.4 / Math.max(sizeOf(m)[1], sizeOf(m)[0] * 0.8))
      w.sample = group(m)
      w.sample.position.set(3.1, -2.4 + 1.7, 0.6)
      w.add(w.sample)
    }
    w.add(w.actors)
    return w
  }
  /** Puts the word of a world in place; made again only when its words or colour change. */
  const setWord = (w, n) => {
    const v = film.words[n]
    const key = `${v.text}|${v.color}`
    if (w.key === key) return
    w.key = key
    w.words.clear()
    const text = v.text.trim()
    if (!text) return
    const o = { color: v.color, side: v.side }
    if (n === 2) {
      // this one is parted by the figure: half on its left, half on its right
      const all = [...text]
      const half = text.includes(' ') ? text.indexOf(' ') : Math.floor(all.length / 2)
      const [a, b] = text.includes(' ') ? [text.slice(0, half), text.slice(half + 1)] : [all.slice(0, half).join(''), all.slice(half).join('')]
      const [ta, tb] = [a, b].map((t) => (t ? shapes.word(t, "'Reel Round'", 600) : null))
      const fit = (t) => Math.min(((a.length + b.length < 3 ? 26 : 22) * UX) / t.w, (60 * UY) / Math.max(t.h, 0.6), a.length + b.length < 3 ? 5.6 : 3.6)
      const one = Math.min(...[ta, tb].filter(Boolean).map(fit))
      for (const [t, s, x] of [[ta, a, 19.6], [tb, b, 74.6]]) {
        if (!t) continue
        const size = a.length + b.length < 3 ? fit(t) : one // two single letters may each be as large as they like
        const low = 0.36 * one
        const m = text3(s, t.w * size, 99, o)
        m.position.set(wx(x), wy(46) - low + ((t.t + t.b) / 2) * size, -0.2)
        m.rotation.y = x < 50 ? 0.2 : -0.2
        w.words.add(m)
      }
    } else w.words.add(text3(text, [40.5, 52, 0, 41.8][n] * UX, [40, 46, 0, 32][n] * UY, { ...o, depth: n === 1 ? 0.34 : 0.3 }))
  }
  const HELD = { dx: 0, dy: 0, k: 1, turn: 0, opacity: 1, late: 0, grow: 1 } // nothing changed by hand
  /** Lays what the user moved by hand over something that already stands in its place. */
  const byHand = (o, { hand: h = HELD }) => {
    if (h === HELD) return
    if (h.on === false) o.visible = false
    o.position.x += (h.dx / 100) * VW
    o.position.y -= (h.dy / 100) * VH
    o.scale.multiplyScalar(Math.max(0.001, h.k * h.grow))
    o.rotation.z -= (h.turn * Math.PI) / 180
    o.traverse((m) => { for (const c of [m.material ?? []].flat()) (c.transparent = h.opacity < 1), (c.opacity = h.opacity) })
  }
  /** World n at f. row: the move of its ground while it passes behind the shelf, without its word. */
  const world4 = (n, g, f, row) => {
    const w = get(`world${n}`, () => slotWorld(n))
    w.kind.live?.(w, f)
    setWord(w, n)
    const word = film.words[n]
    const g0 = f - (word.hand?.late ?? 0) // the word's own time: the user may let it come later
    w.words.rotation.set(0, 0, 0)
    w.actors.visible = true
    let over = null
    if (n === 0) {
      over = row ?? curve('ground1', f)
      if (row) place(w.figure, 86, 74, 0.4, 0.8)
      else pin(w.figure, curve('figure1', Math.max(f, 960)), over, 0.4)
      w.figure.rotation.y = -0.25 + 0.08 * bob(f, 0, 0.05)
      w.words.visible = !row && g0 > 965.4
      if (w.words.visible) pin(w.words, aside(curve('word1', g0), 8.6), over, 0.95, mix(0.86, 1, out3((g0 - 965) / 10))), (w.words.rotation.y = 0.14 - 0.5 * (1 - out3((g0 - 965) / 14)))
    } else if (n === 1) {
      over = row ?? null
      if (row) place(w.figure, 74, 70, 0.4, 0.8)
      else pin(w.figure, aside(curve('figure2', f), 7.6, -4), null, 0.5)
      w.figure.rotation.y = 0.3 + 0.12 * bob(f, 0, 0.05)
      w.words.visible = !row && g0 > 1058.5
      if (w.words.visible) pin(w.words, curve('word2', Math.max(g0, 1060)), null, -0.4), w.words.rotation.set(-1.1 * (1 - out3((g0 - 1059) / 10)), -0.12 + 0.12 * bob(f, 0, 0.02), w.words.rotation.z)
    } else if (n === 2) {
      over = row ?? curve('ground3', Math.max(f, 1150))
      w.words.visible = w.actors.visible = !row
      w.sample.visible = !!row
      w.sample.rotation.y = -0.4 + f * 0.012
      if (!row) {
        const m = curve('figure3', Math.max(f, 1150))
        pin(w.actors, m, over)
        const z = w.actors.scale.x
        w.actors.position.x -= wx(m.c[0]) * z
        w.actors.position.y -= wy(m.c[1]) * z
        w.figure.rotation.y = 0.2 + 0.06 * bob(f, 0, 0.05)
        if (w.friend) w.friend.rotation.y = -0.22 + 0.06 * bob(f, 1, 0.05)
        const t = curve('word3', Math.max(g0, 1152))
        pin(w.words, t, over)
        const k = w.words.scale.x
        w.words.position.x -= wx(t.c[0]) * k
        w.words.position.y -= wy(t.c[1]) * k
        w.words.position.z = 0
        w.words.rotation.z = 0
        w.words.scale.setScalar(k * mix(0.94, 1, ss(1149, 1156, g0)))
      }
    } else {
      over = curve('ground4', Math.max(f, 1238))
      pin(w.figure, curve('figure4', Math.max(f, 1236)), over, 0.2)
      w.figure.position.y -= 0.35
      w.figure.rotation.y = -0.2 + 0.08 * bob(f, 0, 0.05)
      const o = out3((f - 1266) / 14)
      w.words.visible = f < 1279
      pin(w.words, aside(curve('word4', Math.max(g0, 1240)), 6.6), over, 0.9, 1 - ss(1268, 1279, f) * 0.6)
      w.words.position.x -= o * 5.4
      w.words.rotation.y = 0.16 + o * 1.5
    }
    if (!word.text.trim()) w.words.visible = false
    byHand(w.words, word)
    if (!w.kind.back && !row) over = null
    shoot(w, over, 0.02 * bob(f, 0, n === 1 ? 0.03 : 0.02))
    lay(g)
    const [count, seed, d] = w.kind.dust ?? [50, 300, { a: 0.4 }]
    dust(g, f, count, seed, { ...d, color: d.warm ? P.pale : P.core })
  }
  const BEHIND = (f) => ({
    x: keys(f, [1019, 97], [1024, 88], [1030, 69], [1036, 58], [1042, 55], [1048, 53], [1053, 52], [1060, 51.5]) * PX,
    y: keys(f, [1019, 2], [1024, 10], [1030, 31], [1036, 43], [1042, 49], [1048, 48], [1060, 47]) * PY,
    r: keys(f, [1019, 120], [1030, 164], [1036, 166], [1041, 162], [1044, 205], [1047, 270], [1051, 440], [1056, 735], [1062, 1060], [1068, 1500]),
    sx: keys(f, [1019, 1], [1024, 0.16], [1027, 0.75], [1030, 0.5], [1033, 0.62], [1036, 0.82], [1042, 1], [1050, 1.3]),
  })
  /** The third door as beams across the picture. */
  const beams = (g, f) => {
    const a = ss(1126, 1132, f) * (1 - 0.55 * ss(1160, 1176, f)) * (1 - ss(1196, 1220, f))
    if (a <= 0) return
    const D = film.doors[2]
    const x = keys(f, [1126, 44], [1134, 50], [1147, 51], [1220, 51]) * PX
    if (f < 1156) glow(g, x, 50 * PY, 900, rgba(P.amber, 0.6), ss(1130, 1147, f) * (1 - ss(1149, 1156, f)) * 0.7)
    neon(g, D.line, x + (D.name === 'mark' ? 130 : 0), 50 * PY, keys(f, [1126, 560], [1140, 900], [1150, 1080], [1184, 1080], [1220, 1300]), 0, D.color, keys(f, [1126, 16], [1136, 30], [1147, 62], [1153, 40], [1164, 20], [1200, 12]), a, { core: 0.55, fringe: 5 })
  }
  /** The fourth door, a window into the next world, then the frame of what is chosen on the shelf. */
  const windowIn = (g, f) => {
    const a = ss(1198, 1202, f) * (1 - ss(1284, 1296, f))
    if (a <= 0) return
    const D = film.doors[3]
    const e = out3((f - 1198) / 13)
    const mv = ss(1264, 1294, f)
    const [x, y] = [mix(mix(57, 51.5, e), 17.6, mv) * PX, mix(mix(14, 50, e), 25, mv) * PY]
    const [t, s] = [mix(-0.9, 0, out5((f - 1198) / 12)), mix(6.4, 4.6, mv) * PX]
    if (f < 1216) {
      const [c, b] = sheet('window')
      world4(3, b, 1240)
      inside(g, D.door, x, y, s, s, t, () => { g.globalAlpha = 1 - ss(1208, 1216, f); g.drawImage(c, x - W * 0.29, y - H * 0.18, W * 0.42, H * 0.42) })
    }
    neon(g, D.line, x, y, s, t, f > 1256 ? film.doors[2].color : D.color, 11, a * (f > 1256 ? 0.7 : 1), { fringe: 3 })
    for (let i = 0; i < 4; i++) { const k = (f - 1207 - i * 3) / 24; if (k > 0 && k < 1) neon(g, D.line, x, y, s * mix(1.1, 5.2, out3(k)), 0, i % 2 ? film.doors[0].color : D.color, 24, (1 - k) * 0.75, { fringe: 10, core: 0.2 }) }
  }
  /** World 3 breaks into tiles that turn over, from the middle outward: world 4 is on their back. */
  const tilesTurn = (g, f) => {
    g.fillStyle = blend(P.tone, '#000000', 0.84)
    g.fillRect(0, 0, W, H)
    const [tw, th, cx, cy] = [13.7 * PX, 23.6 * PY, 51.5 * PX, 50 * PY]
    const [a, ga] = sheet('front')
    const [b, gb] = sheet('back')
    if (f < 1253) world4(2, ga, f)
    world4(3, gb, f)
    for (let j = -3; j <= 3; j++)
      for (let i = -4; i <= 4; i++) {
        const d = Math.hypot(i, j * 1.15)
        const k = clamp((f - 1222.8 - d * 3) / 9)
        const an = Math.PI * k * k * (3 - 2 * k)
        const back = an > Math.PI / 2
        const [c0, lift] = [Math.abs(Math.cos(an)), Math.sin(an)]
        const z = 1 - lift * 0.1 - (k > 0 && k < 1 ? 0.04 : 0)
        const push = 1 + (d ? 0.1 * lift : 0)
        const level = (Math.abs(i) >= Math.abs(j) && i !== 0) || (!i && !j)
        const [x, y] = [cx + i * tw * push, cy + j * th * push]
        const [w, h] = [tw * z * (level ? c0 : 1), th * z * (level ? 1 : c0)]
        const gap = back ? 3 * (1 - ss(1244, 1254, f)) : k > 0 ? 3 : 0
        if (w < 2 || h < 2) continue
        g.save()
        g.beginPath()
        g.roundRect(x - w / 2 + gap, y - h / 2 + gap, w - 2 * gap, h - 2 * gap, (k > 0 && k < 1 ? 26 : 0) + gap * 2)
        g.clip()
        g.translate(x - w / 2, y - h / 2)
        g.scale(w / tw, h / th)
        g.drawImage(back ? b : a, -(cx + (i - 0.5) * tw), -(cy + (j - 0.5) * th), W, H)
        if (lift > 0.05) (g.fillStyle = rgba(P.core, lift * 0.25)), g.fillRect(0, 0, tw, th)
        g.restore()
      }
    const e = ss(1226, 1246, f)
    const al = 0.55 * (1 - ss(1240, 1250, f)) * ss(1226, 1231, f)
    if (al > 0)
      for (const [s, x] of [[-1, mix(38, -4, e)], [1, mix(65, 107, e)]])
        for (const [o, c] of [[0, film.doors[1].color], [1.6, film.doors[0].color]]) {
          g.save()
          g.globalCompositeOperation = 'lighter'
          g.globalAlpha = al
          g.filter = `blur(${7 * q}px)`
          g.fillStyle = c
          g.translate((x + o * s) * PX, 0)
          g.rotate(0.05 * s * Math.sin(f * 0.3))
          g.fillRect(-15, -60, 30, H + 120)
          g.restore()
        }
  }
  const four = (g, f) => {
    const D = film.doors
    if (f < 1066) {
      world4(0, g, f)
      const a = 1 - ss(958, 974, f)
      neon(g, D[0].line, keys(f, [958, 20], [974, 48]) * PX, 40 * PY, keys(f, [958, 900], [974, 1500]), 0, D[0].color, 70, a * 0.85, { fringe: 26, core: 0.15 })
      neon(g, D[0].line, keys(f, [958, 2], [974, 40]) * PX, 46 * PY, keys(f, [958, 460], [974, 900]), 0, D[0].color, 26, a * 0.6, { fringe: 18, core: 0.15 })
      if (f <= 1018) return
      const b = BEHIND(f)
      const k = ss(1036, 1044, f)
      const big = fat(D[1], f, 1050, 1064)
      if (f > 1040) rings(g, b.x, b.y, b.r * 1.35, [[1, 0.09, 0.55], [1.16, 0.06, 0.35]], ss(1040, 1047, f))
      const [c, h] = sheet('next')
      world4(1, h, f)
      inside(g, D[1].door, b.x, b.y, b.r * b.sx * big, b.r * big, 0, () => { full(g, c); if (k < 1) (g.fillStyle = rgba(blend(D[1].color, '#000000', 0.7), 0.6 * (1 - k))), g.fillRect(0, 0, W, H) })
      neon(g, D[1].line, b.x, b.y, b.r, 0, D[1].color, 14, 1, { sx: b.sx, fringe: f > 1046 ? 10 : 3, core: 0.5 })
    } else if (f < 1147) {
      world4(1, g, f)
      neon(g, D[1].line, 51.5 * PX, 47 * PY, keys(f, [1066, 1050], [1084, 1500]), 0, D[1].color, 30, 1 - ss(1066, 1084, f), { fringe: 16, core: 0.2, sx: 1.2 })
      beams(g, f)
    } else if (f < 1224) {
      if (f < 1153) {
        world4(1, g, f)
        const r = mix(60, 1500, out3((f - 1147) / 8)) * fat(D[1], f, 1147, 1152)
        const [c, h] = sheet('next')
        world4(2, h, f)
        inside(g, D[1].door, 51 * PX, 50 * PY, r * 1.4, r, 0, () => full(g, c))
      } else world4(2, g, f)
      beams(g, f)
      const e = (f - 1148) / 24
      if (e > 0 && e < 1) rings(g, 51 * PX, 50 * PY, mix(260, 1150, out3(e)), [[1, 0.1, 0.6]], 1 - e ** 2)
      windowIn(g, f)
    } else {
      if (f < 1256) tilesTurn(g, f)
      else world4(3, g, f)
      windowIn(g, f)
    }
  }

  // ---- the shelf ----
  const SEL = (f) => ({ // where the chosen one stands: middle and width in %
    x: keys(f, [1284, 18], [1290, 19.3], [1318, 21.4], [1342, 24.9], [1360, 25.8], [1384, 28.7], [1398, 32.2], [1402, 34], [1414, 38.3], [1420, 40.5], [1428, 45]),
    y: keys(f, [1296, 28.5], [1318, 29.5], [1342, 30], [1360, 31], [1384, 32.4], [1398, 32.8], [1408, 33.5], [1414, 35.6], [1420, 38.6], [1428, 43]),
    w: keys(f, [1296, 10], [1324, 11], [1342, 12], [1384, 14], [1398, 17], [1408, 18], [1414, 19], [1420, 22], [1428, 28]),
  })
  const TURN = [1305.5, 1330.2, 1349.7, 1370.6, 1389.7] // the next world comes in
  const STEP = TURN.map((t) => t + 1) // the next thing is chosen
  const shelfWorld = () => {
    const w = world({ clear: true, env: 0.7, keyI: 3.2, keyP: [-3, 6, 9], exp: 1.05 })
    // 13 stand there. The camera chooses number 6 first, then 5, 4, 3, 2 and 1.
    w.all = Array.from({ length: 13 }, (_, i) => {
      const v = film.items[(((6 - i) % film.items.length) + film.items.length) % film.items.length]
      const m = model(v, v.color, 0.8)
      const s = sizeOf(m)
      const k = Math.min(1.8 / s[1], 2.15 / s[0])
      m.scale.setScalar(k)
      const b = new T.Vector3()
      let low = 9
      m.updateMatrixWorld(true)
      m.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position; for (let j = 0; j < p.count; j += 2) low = Math.min(low, b.fromBufferAttribute(p, j).applyMatrix4(o.matrixWorld).y) })
      m.position.y -= low + 0.75
      m.rotation.y = -0.45
      const g = group(m)
      w.add(g)
      return g
    })
    w.board = shade(mesh(slab(1, 1, 1, 0.08), std(film.shelf.board, 0.45)))
    w.pad = shade(mesh(slab(1, 1, 1, 0.12, 6), phy('#fff1dc', 0.3, { emissive: P.pale, emissiveIntensity: 0.2 })))
    w.add(w.board, w.pad)
    return w
  }
  const shelf = (g, f, a = 1) => {
    const w = get('shelf', shelfWorld)
    const S = SEL(f)
    const p = 6 - STEP.reduce((s, t) => s + ss(t, t + 9, f), 0)
    const e = out3((f - 1280) / 16)
    const foot = wy(S.y + S.w * 0.36 * (16 / 9))
    w.all.forEach((o, i) => {
      const d = i - p
      const n = Math.abs(d)
      const r = Math.min(n, 1)
      const x = S.x + Math.sign(d) * (r * S.w * 0.82 + Math.max(n - 1, 0) * S.w * 0.69) - (1 - e) * 30
      const wide = S.w * mix(1, 0.6, r)
      const k = (wide * UX) / 2.15
      o.visible = x > -12 && x < 114 && f > 1280
      o.position.set(wx(x - wide * 0.06), foot + 0.75 * k + 0.05 * k * (1 - r) * bob(f, 0, 0.12) + 0.06, 0.6)
      o.scale.setScalar(k)
      o.rotation.set(0.16, 0.25 * bob(f, i, 0.02) + (1 - r) * 0.5, 0)
    })
    const t = S.w * UX * 0.1
    const [x0, x1] = [-16, S.x + (S.w * 0.82 + (11 - p) * S.w * 0.69 + S.w * 0.42) * e]
    w.board.position.set(wx((x0 + x1) / 2), foot - t * 0.5, 0.4)
    w.board.scale.set((x1 - x0) * UX * 0.95, t, 1.5)
    w.board.visible = e > 0.02
    w.pad.position.set(wx(S.x), foot + 0.02, 0.62)
    w.pad.scale.set(S.w * UX * 1.02, (0.09 * S.w) / 12, 1.35)
    w.pad.visible = e > 0.9
    shoot(w)
    g.save()
    g.globalAlpha = a
    lay(g)
    g.restore()
  }
  const home = (g) => {
    const c = g.createLinearGradient(0, H * 0.3, 0, H)
    c.addColorStop(0, blend(P.tone, '#000000', 0.8))
    c.addColorStop(0.12, blend(P.tone, '#000000', 0.28))
    c.addColorStop(1, P.tone)
    g.fillStyle = c
    g.fillRect(0, 0, W, H)
  }
  const shelfRow = (g, f) => {
    const BEHINDS = [
      (b) => world4(3, b, Math.min(f, 1318)),
      (b) => world4(2, b, f, curve('stop2', f)),
      (b) => world4(1, b, f, curve('stop3', f)),
      (b) => world4(0, b, f, curve('stop4', f)),
      (b) => { secondShot(f); const m = curve('stop5', f); ride(b, { ...m, s: m.s * 1.32, px: 50 + (f - 1385) * 0.12, py: 61, c: [50, 50] }, () => b.drawImage(second, -7 * PX, -7 * PY, 114 * PX, 114 * PY)) },
      home,
    ]
    const D = film.doors
    const by = [null, D[3], D[3], D[0], D[3], D[1]]
    const colors = [0, D[2].color, D[1].color, D[0].color, D[3].color, D[0].color]
    const n = TURN.filter((t) => f >= t).length
    const wiping = n && f < TURN[n - 1] + 15
    BEHINDS[wiping ? n - 1 : n](g)
    if (wiping) {
      const t = TURN[n - 1]
      const S = SEL(f)
      const r = (3 + 7.4 * (f - t)) * (n === 3 ? 1.7 : 1) * PX * fat(by[n], f, t + 6, t + 14)
      if (f > t) {
        const [c, b] = sheet('next')
        BEHINDS[n](b)
        inside(g, by[n].door, S.x * PX, S.y * PY, r, r, 0, () => full(g, c))
        neon(g, by[n].line, S.x * PX, S.y * PY, r, 0, colors[n], 30, 0.9 * (1 - ((f - t) / 15) * 0.5), { fringe: 12, core: 0.25 })
      }
    }
    if (f < 1396) {
      const c = g.createLinearGradient(0, 0, W * 0.62, 0)
      c.addColorStop(0, rgba(P.dark, 0.5 * ss(1278, 1290, f)))
      c.addColorStop(1, rgba(P.dark, 0))
      g.fillStyle = c
      g.fillRect(0, 0, W, H)
    }
    film.items.slice(0, 5).forEach(({ name, nameColor = '#fff3df', hand: h = HELD }, i) => {
      if (h.on === false) return
      const from = i ? STEP[i - 1] + 4 : 1276
      const a = ss(from, from + 9, f - h.late) * (1 - ss(STEP[i], STEP[i] + 5, f)) * h.opacity
      if (a <= 0 || !name) return
      const wide = Math.max(0.1, shapes.word(name, "'Reel Heavy'").w)
      const px = Math.min(116, (W * 0.5) / wide) * h.k * h.grow + (f - from) * 0.15
      const x = Math.max((wide * px) / 2 + 60, ([28, 35, 39, 41, 36][i] + (f - from) * 0.05) * PX) + h.dx * PX
      const y = ([71, 75, 85, 85, 77][i] + 6 * (1 - out3((f - from) / 14)) + h.dy) * PY
      g.save()
      g.translate(x, y)
      g.rotate((h.turn * Math.PI) / 180)
      tag(g, name, 0, 0, px, a, { font: 'Reel Heavy', weight: 400, blur: 30, align: 'center', color: nameColor })
      g.restore()
    })
    if (f < 1400 && film.shelf.count) {
      const S = SEL(f)
      const k = STEP.reduce((s, t) => Math.min(s, Math.abs(f - t - 3) / 6), 1)
      tag(g, `${film.shelf.count} ${Math.min(5, n + 1)}`, (S.x + S.w * 0.62) * PX, (S.y + S.w * 0.64 + 7.2) * PY, 30 + S.w, clamp(k) * ss(1290, 1298, f) * (1 - ss(1392, 1398, f)))
    }
    shelf(g, f)
    windowIn(g, f)
  }

  // ---- the doors meet in the dark, and the logo ----
  const steam = (g, f, a) => {
    if (a <= 0) return
    g.save()
    g.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 46; i++) {
      const side = i % 2 ? 1 : -1
      const t = (hash(i) + f * 0.006 * (0.5 + hash(i + 0.4))) % 1
      const [x, y] = [W * 0.5 + side * mix(1150, 60, t ** 0.8), H * (0.46 + 0.13 * Math.sin(t * 5 + i) * (1 - t) + 0.05 * side)]
      const r = mix(330, 60, t) * (0.6 + hash(i + 0.7))
      const c = g.createRadialGradient(x, y, 0, x, y, r)
      c.addColorStop(0, rgba(P.core, 0.1))
      c.addColorStop(1, rgba(P.core, 0))
      g.globalAlpha = a * Math.sin(t * 3.14)
      g.fillStyle = c
      g.fillRect(x - r, y - r, 2 * r, 2 * r)
    }
    g.restore()
  }
  const TIMES = [1417, 1420, 1428, 1436, 1444, 1452, 1460, 1468, 1474]
  const ORBIT = [
    [41, 32, 43, 28, 51, 26, 55.5, 24, 60, 28, 62, 37, 61, 49, 55, 54, 51, 50],
    [45, 42, 48, 45, 62, 50, 67, 57, 65, 64, 59, 69, 51, 68, 48, 57, 51, 50],
    [39, 48, 40, 56, 48, 72, 48, 75, 43, 73, 39, 64, 40, 51, 46, 45, 51, 50],
    [33, 36, 33, 38, 35, 45, 36, 43, 38, 35, 43, 29, 49, 31, 53, 42, 51, 50],
  ].map((o) => [TIMES.map((t, i) => [t, o[i * 2]]), TIMES.map((t, i) => [t, o[i * 2 + 1]])])
  const gather = (g, f) => {
    if (film.skipShelf && f < 1436) world4(3, g, 1278)
    else home(g)
    g.fillStyle = rgba(P.black, ss(1420, 1434, f))
    g.fillRect(0, 0, W, H)
    if (f < 1438 && !film.skipShelf) shelf(g, f, 1 - ss(1424, 1437, f))
    if (f < 1450) { const [S, k] = [SEL(f), ss(1410, 1436, f)]; rings(g, mix(S.x, 50, k) * PX, mix(S.y, 48, k) * PY, keys(f, [1410, 9], [1414, 17], [1420, 28], [1428, 38], [1436, 47], [1444, 58], [1450, 66]) * PX, [[1, 0.09, 0.75], [0.88, 0.04, 0.5]], ss(1408, 1413, f) * (1 - ss(1438, 1450, f))) }
    const a = ss(1430, 1442, f) * (1 - ss(1462, 1473, f))
    steam(g, f, a)
    dust(g, f, 170, 700, { a, size: 6, y0: 0.36, y1: 0.66, color: P.pale, v: 1.6 })
    if (f > 1416) {
      const w = get('doors', doorWorld)
      const r = keys(f, [1416, 0], [1420, 2.6], [1428, 4], [1436, 5.6], [1444, 5.7], [1452, 5.2], [1460, 4.4], [1468, 2.7], [1474, 0.2])
      w.doors.forEach((o, i) => stand(o, keys(f, ...ORBIT[i][0]), keys(f, ...ORBIT[i][1]), r, 3.2 * (1 - out3((f - 1416) / 22)) + (f - 1436) * 0.05, -0.3 * bob(f, i, 0.05)))
      shoot(w)
      lay(g)
    }
    glow(g, 51 * PX, 50 * PY, 420, rgba(P.pale, 0.9), ss(1464, 1474, f) * 0.6)
  }
  const endWorld = () => {
    const w = world({ clear: true, env: 0.6, keyI: 3, exp: 1.05, rimI: 3 })
    w.g = new T.Group()
    w.add(w.g)
    return w
  }
  /** The logo with the name under it. */
  const setLogo = (w) => {
    const { mark, name } = film.logo
    const key = JSON.stringify([typeof mark === 'string' ? mark : mark && mark.parts, name])
    if (w.key === key) return
    w.key = key
    w.g.clear()
    w.mark = null
    const said = name.filter((p) => p.text)
    if (mark) {
      if (typeof mark === 'string') {
        const p = shapes.plate(pictures.get(mark), 0.1)
        const tall = Math.min(1.7, 4 / p.wide)
        w.mark = shade(group(mesh(p.geometry, [std('#ffffff', 0.4, { map: p.map, emissive: '#ffffff', emissiveMap: p.map, emissiveIntensity: 0.35 }), std(p.side, 0.5)])))
        w.mark.scale.setScalar(tall)
      } else w.mark = logoOf(mark, 1.62, 0.16, 0.42)
      w.mark.position.y = said.length ? 0.5 : 0
      w.g.add(w.mark)
    }
    if (!said.length) return
    // all pieces of the name on one base line, 33 % of the screen wide with a mark above it, 52 % alone
    const all = said.map((p) => ({ ...p, t: shapes.word(p.text, "'Reel Heavy'") }))
    const wide = all.reduce((s, p, i) => s + (i < all.length - 1 ? p.t.step : p.t.r), 0) - all[0].t.l
    const k = Math.min(((mark ? 33 : 52) * UX) / wide, mark ? 0.76 : 1.5)
    let x = -((wide * k) / 2) - all[0].t.l * k
    for (const p of all) {
      const g = shapes.solid(p.t.rings.map((r) => r.map(([a, b]) => [a * k, b * k])), { depth: 0.16 * k, bevel: 0.02 * k })
      const m = shade(mesh(g, [std(p.color, 0.42, { emissive: p.color, emissiveIntensity: 0.5 }), std(blend(p.color, P.dark, 0.6), 0.5)]))
      m.position.set(x, (mark ? -0.98 : 0) - 0.35 * k, 0)
      x += p.t.step * k
      w.g.add(m)
    }
  }
  const finale = (g, f) => {
    const D = film.doors
    const o = ss(1474, 1481, f)
    const c = [51 * PX, 50 * PY]
    const bg = g.createRadialGradient(...c, 40, ...c, W * 0.68)
    bg.addColorStop(0, rgba(blend(P.tone, '#000000', 0.32), o))
    bg.addColorStop(0.45, rgba(blend(P.tone, '#000000', 0.62), o))
    bg.addColorStop(1, rgba(blend(P.tone, '#000000', 0.9), o))
    g.fillStyle = blend(P.tone, '#000000', 0.97)
    g.fillRect(0, 0, W, H)
    g.fillStyle = bg
    g.fillRect(0, 0, W, H)
    dust(g, f, 90, 900, { a: 0.5 * o, color: P.pale, size: 6 })
    rings(g, ...c, keys(f, [1474, 5], [1478, 20], [1482, 30], [1486, 38], [1490, 44], [1496, 50], [1510, 62]) * PX, [[1, 0.14, 0.75], [0.84, 0.05, 0.5]], 1 - ss(1494, 1508, f))
    neon(g, D[0].line, ...c, keys(f, [1483, 8], [1486, 19], [1490, 30], [1496, 41], [1502, 50], [1518, 64]) * PX * 0.8, 0, D[0].color, 16, ss(1483, 1486, f) * (1 - ss(1514, 1532, f)), { fringe: 4 })
    neon(g, D[1].line, ...c, keys(f, [1493, 8], [1496, 15.5], [1502, 31], [1510, 45], [1518, 55], [1526, 62]) * PX, 0, D[1].color, 18, ss(1493, 1496, f) * (1 - ss(1514, 1524, f)), { fringe: 5, sx: 1.2 })
    { const s = keys(f, [1505, 8], [1510, 20], [1518, 32], [1528, 42], [1540, 50], [1550, 54]); neon(g, D[2].line, c[0] + (D[2].name === 'mark' ? s * 0.1 * PX : 0), c[1], s * PX * 0.8, 0, D[2].color, mix(14, 8, ss(1520, 1545, f)), ss(1505, 1509, f) * (1 - 0.65 * ss(1522, 1536, f)) * (1 - ss(1538, 1551, f)), { fringe: 3 }) }
    { const s = keys(f, [1514, 9], [1518, 19], [1528, 35], [1540, 49], [1548, 58]); neon(g, D[3].line, c[0] + (D[3].name === 'cup' ? s * 0.18 * PX : 0), c[1], s * PX, 0, D[3].color, 20, ss(1514, 1517, f) * (1 - ss(1538, 1549, f)), { fringe: 6 }) }
    if (f > 1475) {
      const w = get('end', endWorld)
      setLogo(w)
      pin(w.g, curve('logo', Math.max(f, 1477)))
      w.g.visible = true // an earlier Frame may have hidden it
      byHand(w.g, film.logo)
      w.g.rotation.y = -0.9 * (1 - out3((f - 1475) / 20)) + 0.05 * bob(f, 0, 0.02)
      // the pieces of a drawn logo come together from both sides
      if (w.mark?.children.length > 1) w.mark.children.forEach((m, i, all) => { m.position.x = (i / (all.length - 1) - 0.5) * (1 - out5((f - 1477) / 18)) })
      shoot(w)
      g.save()
      g.globalAlpha = ss(1475, 1479, f)
      lay(g)
      g.restore()
    }
    if (f < 1488) glow(g, ...c, keys(f, [1474, 260], [1478, 520], [1488, 700]), rgba(P.pale, 0.95), 0.95 * (1 - ss(1477, 1487, f)))
  }

  // ---- all of it ----
  const made = new Map()
  const get = (name, make) => { if (!made.has(name)) made.set(name, make()); return made.get(name) }
  const SHOTS = [[782, opening], [898, parts], [960, doors], [1276, four], [1410, shelfRow], [1474, gather], [Infinity, finale]]
  /** The film at Frame f, drawn on g, 1920 x 1080 of its units. more: another sample of the same moment. */
  const draw = (g, f, more = false) => {
    sharp = !more
    // what this film leaves out is never drawn, also not where rounding ends just inside it
    for (const [out, a, b] of [[film.skipParts, 782, 898], [film.skipShelf, 1276, 1410]]) if (out && f >= a && f < b) f = f < (a + b) / 2 ? a - 0.01 : b
    wipe(g)
    g.fillStyle = P.black
    g.fillRect(0, 0, W, H)
    SHOTS.find(([to]) => f < to)[1](g, f)
  }
  /** Makes the worlds of these Frames and has the graphics card build all their shaders side by side, which is far faster than one after the other. */
  const warm = async (g, list) => {
    warming = new Map()
    try { for (const f of list) draw(g, f) } finally { list = [...warming.values()]; warming = null }
    await Promise.all(list)
  }
  /** Says what the film is made of. given: film.js, all its values filled in; wide, high: the largest picture asked for, in pixels. */
  const boot = async (given, files, wide, high) => {
    film = given
    for (const [name, img] of files) pictures.set(name, img)
    P.tone = film.tone
    P.black = blend(film.tone, '#000000', 0.94)
    P.dark = blend(film.tone, '#000000', 0.88)
    P.warm = blend(film.tone, '#ff5a1e', 0.35)
    P.amber = blend(film.tone, '#ffb040', 0.55)
    P.pale = blend(P.amber, '#ffffff', 0.45)
    P.core = blend(film.tone, '#ffffff', 0.88)
    film.doors = film.doors.map((d) => ({ ...d, ...shapes.shape(d.shape) }))
    R = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
    R.debug.checkShaderErrors = false // the check waits for each shader
    R.setPixelRatio(1)
    R.setSize(wide, high, false)
    R.shadowMap.enabled = true
    R.shadowMap.autoUpdate = false
    R.shadowMap.type = T.PCFShadowMap
    env = new T.PMREMGenerator(R).fromScene(new T.RoomEnvironment(), 0.04).texture
    return R
  }
  return { W, H, PX, PY, clamp, mix, ss, out3, out5, keys, blend, rgba, neon, rings, glow, dust, size, sheet, wipe, draw, warm, boot, shape: shapes.shape, places: PLACES, things: THINGS, get renderer() { return R }, get q() { return q }, P }
})()
