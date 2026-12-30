// Outlines and what is made of them. One tracer turns anything with a clear ground (a path, a word in a font, a logo, a cut-out picture)
// into solid 3D, so the user's own shapes, words and pictures get the same body as the ones that come with this Style.
const shapes = (() => {
  const T = THREE
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) })
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))

  // path: the filled outline, in any units. line: what the light draws, when it is not that outline. door: what opens, when not that.
  const gear = (() => {
    const p = []
    for (let i = 0; i < 9; i++) for (const [a, r] of [[-0.3, 0.74], [-0.17, 1], [0.17, 1], [0.3, 0.74]]) p.push([Math.cos(((i + a) / 9) * 6.2832) * r, Math.sin(((i + a) / 9) * 6.2832) * r])
    return `M${p.map((q) => q.map((n) => n.toFixed(3)).join(' ')).join('L')}Z`
  })()
  const round = (r, x = 0, y = 0) => `M${x - r} ${y}A${r} ${r} 0 1 0 ${x + r} ${y}A${r} ${r} 0 1 0 ${x - r} ${y}Z`
  const LIST = {
    drop: { path: 'M0-1.08C.22-.55.8-.05.8.4C.8.82.44 1.08 0 1.08C-.44 1.08-.8.82-.8.4C-.8-.05-.22-.55 0-1.08Z' },
    bean: { path: 'M.42-.94C.98-.7.92.1.6.52C.3.92-.1 1.04-.42.94C-.98.7-.92-.1-.6-.52C-.3-.92.1-1.04.42-.94Z' },
    cup: {
      path: 'M-.92-.72Q-.92-.86-.78-.86H.36Q.5-.86.5-.72V-.62C1.24-.68 1.24.6.5.54V.66Q.5.86.3.86H-.72Q-.92.86-.92.66ZM.5-.38V.3C.92.34.92-.42.5-.38Z',
      line: 'M-.72-.86H.3Q.5-.86.5-.66V.66Q.5.86.3.86H-.72Q-.92.86-.92.66V-.66Q-.92-.86-.72-.86ZM.5-.46C1.16-.5 1.16.48.5.42',
      door: 'M-.72-.86H.3Q.5-.86.5-.66V.66Q.5.86.3.86H-.72Q-.92.86-.92.66V-.66Q-.92-.86-.72-.86Z',
    },
    mark: { path: 'M-.88-1H-.5V1H-.88ZM.46-1H.92L.17-.165L.92.665H.46L-.25-.165Z', line: 'M-.72-1V1M.78-1L-.18 0L.78 1', door: 'M-.9-1H.9V1H-.9Z' },
    heart: { path: 'M0 .95C-.5.55-1.05.15-1.05-.4C-1.05-.8-.75-.98-.5-.98C-.25-.98-.08-.82 0-.62C.08-.82.25-.98.5-.98C.75-.98 1.05-.8 1.05-.4C1.05.15.5.55 0 .95Z' },
    star: { path: 'M0-1L.29-.36L.98-.3L.46.17L.62.86L0 .5L-.62.86L-.46.17L-.98-.3L-.29-.36Z' },
    leaf: { path: 'M-.72.98C-1.1.1-.7-.95.95-.98C1.05.6.1 1.05-.52.72L-.66 1.02Z', line: 'M-.72.98C-1.1.1-.7-.95.95-.98C1.05.6.1 1.05-.6.7M-.72.98C-.5.3-.1-.1.4-.42' },
    bolt: { path: 'M.2-1.05L-.72.18H-.1L-.26 1.05L.72-.28H.08Z' },
    house: { path: 'M0-1L1.02-.1H.78V.92H.24V.3H-.24V.92H-.78V-.1H-1.02Z', door: 'M0-1L1.02-.1H.78V.92H-.78V-.1H-1.02Z' },
    gear: { path: gear + round(0.34), door: gear },
    wheel: { path: round(1) + round(0.72) + round(0.2) + 'M-.05-.76H.05V-.16H-.05ZM-.05.76H.05V.16H-.05ZM-.76-.05V.05H-.16V-.05ZM.76-.05V.05H.16V-.05Z', line: round(1) + round(0.72) + round(0.17) + 'M0-.72V-.17M0 .72V.17M-.72 0H-.17M.72 0H.17M-.5-.5L-.12-.12M.5.5L.12.12M.5-.5L.12-.12M-.5.5L-.12.12', door: round(1) },
    wrench: { path: 'M.38-1.02L.2-.52L.52-.2L1.02-.38C1.1.06.72.4.26.26L-.5 1.02C-.72 1.2-1.2.72-1.02.5L-.26-.26C-.4-.72-.06-1.1.38-1.02Z' },
    loaf: { path: 'M-.62-.5C-1.3-.42-1.2.2-.86.26V.72H.86V.26C1.2.2 1.3-.42.62-.5Z', line: 'M-.62-.5C-1.3-.42-1.2.2-.86.26V.72H.86V.26C1.2.2 1.3-.42.62-.5ZM-.4-.24L-.18.2M0-.24L.22.2M.4-.24L.62.2' },
    bag: { path: 'M-.78-.42H-.42C-.4-1.24.4-1.24.42-.42H.78L.9 1H-.9ZM-.22-.42H.22C.2-.94-.2-.94-.22-.42Z', line: 'M-.78-.42H.78L.9 1H-.9ZM-.42-.1V-.45C-.4-1.24.4-1.24.42-.45V-.1', door: 'M-.78-.42H.78L.9 1H-.9Z' },
    chat: { path: 'M-.8-.82H.8Q1.04-.82 1.04-.58V.28Q1.04.52.8.52H-.1L-.6.98V.52H-.8Q-1.04.52-1.04.28V-.58Q-1.04-.82-.8-.82Z' },
    play: { path: 'M-.62-.9Q-.62-1.08-.44-.98L.92-.14Q1.06 0 .92.14L-.44.98Q-.62 1.08-.62.9Z' },
    book: { path: 'M0-.62C-.3-.86-.7-.86-1.04-.74V.72C-.7.6-.3.6 0 .84C.3.6.7.6 1.04.72V-.74C.7-.86.3-.86 0-.62Z', line: 'M0-.62C-.3-.86-.7-.86-1.04-.74V.72C-.7.6-.3.6 0 .84C.3.6.7.6 1.04.72V-.74C.7-.86.3-.86 0-.62ZM0-.62V.84' },
    camera: { path: 'M-.42-.76H.42L.56-.5H.86Q1.06-.5 1.06-.3V.56Q1.06.76.86.76H-.86Q-1.06.76-1.06.56V-.3Q-1.06-.5-.86-.5H-.56Z', line: 'M-.42-.76H.42L.56-.5H.86Q1.06-.5 1.06-.3V.56Q1.06.76.86.76H-.86Q-1.06.76-1.06.56V-.3Q-1.06-.5-.86-.5H-.56Z' + round(0.36, 0, 0.12) },
    tag: { path: 'M-.98-.12L-.12-.98H.98V.12L.12.98Z' + round(0.15, 0.56, -0.56), door: 'M-.98-.12L-.12-.98H.98V.12L.12.98Z' },
    flower: { path: [0, 1, 2, 3, 4].map((i) => round(0.46, +(Math.sin(i * 1.2566) * 0.56).toFixed(3), +(-Math.cos(i * 1.2566) * 0.56).toFixed(3))).join('') + round(0.5) },
    spark: { path: 'M0-1.05C.1-.3.3-.1 1.05 0C.3.1.1.3 0 1.05C-.1.3-.3.1-1.05 0C-.3-.1-.1-.3 0-1.05Z' },
  }

  // ---- the tracer ----
  /** The outlines of what is drawn on a canvas, as rings of [x, y] in its pixels, y up. Outer rings turn left, holes right. */
  const trace = (c, tol = 0.2) => {
    const [w, h] = [c.width, c.height]
    const px = c.getContext('2d').getImageData(0, 0, w, h).data
    const a = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : px[(y * w + x) * 4 + 3] / 255)
    const next = new Map()
    const W = w + 2
    const flat = (x, y) => 2 * ((y + 1) * W + x + 1) // the crossing between (x, y) and (x + 1, y)
    const tall = (x, y) => flat(x, y) + 1 // between (x, y) and (x, y + 1)
    for (let y = -1; y < h; y++)
      for (let x = -1; x < w; x++) {
        const k = (a(x, y) >= 0.5 ? 1 : 0) | (a(x + 1, y) >= 0.5 ? 2 : 0) | (a(x + 1, y + 1) >= 0.5 ? 4 : 0) | (a(x, y + 1) >= 0.5 ? 8 : 0)
        if (k === 0 || k === 15) continue
        const [t, r, b, l] = [flat(x, y), tall(x + 1, y), flat(x, y + 1), tall(x, y)]
        const go = { 1: [[l, t]], 2: [[t, r]], 3: [[l, r]], 4: [[r, b]], 5: [[l, t], [r, b]], 6: [[t, b]], 7: [[l, b]], 8: [[b, l]], 9: [[b, t]], 10: [[t, r], [b, l]], 11: [[b, r]], 12: [[r, l]], 13: [[r, t]], 14: [[t, l]] }[k]
        for (const [p, q] of go) next.set(p, q)
      }
    const at = (key) => {
      const i = key >> 1
      const [x, y] = [(i % W) - 1, Math.floor(i / W) - 1]
      const [p, q] = [a(x, y), key & 1 ? a(x, y + 1) : a(x + 1, y)]
      const k = (0.5 - p) / (q - p)
      return key & 1 ? [x + 0.5, -(y + 0.5 + k)] : [x + 0.5 + k, -(y + 0.5)]
    }
    const rings = []
    while (next.size) {
      const [first] = next.keys()
      const ring = []
      for (let key = first; next.has(key); ) {
        ring.push(at(key))
        const to = next.get(key)
        next.delete(key)
        key = to
      }
      if (Math.abs(area(ring)) > 14) rings.push(thin(ring, tol))
    }
    return rings.filter((r) => r.length > 2)
  }
  const area = (r) => r.reduce((s, [x, y], i) => ((q) => s + x * q[1] - q[0] * y)(r[(i + 1) % r.length]), 0) / 2
  /** A ring with only the points it needs (Douglas and Peucker). */
  const thin = (ring, tol) => {
    let far = 0
    ring.forEach((p, i) => Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]) > Math.hypot(ring[far][0] - ring[0][0], ring[far][1] - ring[0][1]) && (far = i))
    const keep = new Set([0, far])
    const all = [...ring, ring[0]]
    const stack = [[0, far], [far, ring.length]]
    while (stack.length) {
      const [i, j] = stack.pop()
      const [[ax, ay], [bx, by]] = [all[i], all[j]]
      const len = Math.hypot(bx - ax, by - ay) || 1
      let [most, at] = [tol, -1]
      for (let k = i + 1; k < j; k++) {
        const d = Math.abs((all[k][0] - ax) * (by - ay) - (all[k][1] - ay) * (bx - ax)) / len
        if (d > most) [most, at] = [d, k]
      }
      if (at > 0) keep.add(at), stack.push([i, at], [at, j])
    }
    return [...keep].sort((p, q) => p - q).map((i) => ring[i])
  }

  // ---- solid ----
  /** Rings to a body: a flat front, a round edge, straight sides. uv: a function (x, y) => [u, v] for a picture on the front. */
  const solid = (rings, { depth = 0.4, bevel = 0.1, steps = 4, uv, back = false } = {}) => {
    const pos = []
    const nor = []
    const tex = []
    const push = (p, n) => (pos.push(...p), nor.push(...n), tex.push(...(uv ? uv(p[0], p[1]) : [0, 0])))
    const outer = rings.filter((r) => area(r) > 0)
    const holes = rings.filter((r) => area(r) < 0)
    const holds = (r, [x, y]) => r.reduce((s, [ax, ay], i) => (([bx, by]) => (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !s : s))(r[(i + 1) % r.length]), false)
    const z = depth / 2
    const V = (r) => r.map(([x, y]) => new T.Vector2(x, y))
    for (const o of outer) {
      const mine = holes.filter((h) => holds(o, h[0]) && !outer.some((p) => p !== o && Math.abs(area(p)) < Math.abs(area(o)) && holds(p, h[0])))
      const all = [...o, ...mine.flat()]
      for (const f of T.ShapeUtils.triangulateShape(V(o), mine.map(V))) {
        for (const i of f) push([...all[i], z], [0, 0, 1])
        if (back) for (const i of [...f].reverse()) push([...all[i], -z], [0, 0, -1])
      }
    }
    const cap = pos.length / 3
    for (const r of rings) {
      const n = r.length
      const edge = r.map((p, i) => ((q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l] })(r[(i + 1) % n]))
      const corner = r.map((_, i) => {
        const [a, b] = [edge[(i + n - 1) % n], edge[i]]
        const m = [a[0] + b[0], a[1] + b[1]]
        const l = Math.hypot(...m) || 1
        const out = [m[0] / l, m[1] / l]
        const reach = 1 / Math.max(0.45, out[0] * b[0] + out[1] * b[1])
        return { move: [out[0] * reach, out[1] * reach], soft: a[0] * b[0] + a[1] * b[1] > 0.8 ? out : null }
      })
      const ring = [] // [how far out, z, how much the normal looks sideways]
      for (let k = 0; k <= steps; k++) ring.push([bevel * Math.sin((k / steps) * 1.5708), z - bevel * (1 - Math.cos((k / steps) * 1.5708)), (k / steps) * 1.5708])
      ring.push([bevel, -z, 1.5708])
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        const [na, nb] = [corner[i].soft ?? edge[i], corner[j].soft ?? edge[i]]
        const P = (p, c, [o, h]) => [p[0] + c.move[0] * o, p[1] + c.move[1] * o, h]
        const N = (q, a) => [q[0] * Math.sin(a), q[1] * Math.sin(a), Math.cos(a)]
        for (let k = 0; k < ring.length - 1; k++) {
          const [s, t] = [ring[k], ring[k + 1]]
          const quad = [[P(r[i], corner[i], s), N(na, s[2])], [P(r[i], corner[i], t), N(na, t[2])], [P(r[j], corner[j], t), N(nb, t[2])], [P(r[j], corner[j], s), N(nb, s[2])]]
          for (const q of [0, 1, 2, 0, 2, 3]) push(...quad[q])
        }
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3))
    g.setAttribute('normal', new T.BufferAttribute(new Float32Array(nor), 3))
    g.setAttribute('uv', new T.BufferAttribute(new Float32Array(tex), 2))
    g.addGroup(0, cap, 0)
    g.addGroup(cap, pos.length / 3 - cap, 1)
    return g
  }

  // ---- a named or own shape ----
  let svg
  const boxOf = (d) => {
    svg ??= document.body.appendChild(Object.assign(document.createElementNS('http://www.w3.org/2000/svg', 'svg'), {}))
    svg.setAttribute('style', 'position:absolute;width:0;height:0;visibility:hidden')
    const p = svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'path'))
    p.setAttribute('d', d)
    const b = p.getBBox()
    p.remove()
    return b
  }
  const known = new Map()
  /** { path, line, door } as Path2D, about -1 to 1, and rings for solid. what: a name of LIST, or { path, line?, door? } in any units. */
  const shape = (what) => {
    const own = typeof what === 'string' ? LIST[what] : what
    if (!own?.path) throw new Error(`There is no shape "${what}". Shapes: ${Object.keys(LIST).join(', ')}, or { path: 'M0 0...' }`)
    const key = JSON.stringify(own)
    if (known.has(key)) return known.get(key)
    const b = boxOf(own.path)
    const k = 2.1 / Math.max(b.width, b.height)
    const m = new DOMMatrix().scale(k).translate(-b.x - b.width / 2, -b.y - b.height / 2)
    const get = (d) => {
      const p = new Path2D()
      p.addPath(new Path2D(d), m)
      return p
    }
    const path = get(own.path)
    const N = 420
    const c = canvas(N, N)
    const g = c.getContext('2d', { willReadFrequently: true })
    g.setTransform(N / 2.2, 0, 0, N / 2.2, N / 2, N / 2)
    g.fill(path, own.door || /Z\s*M/i.test(own.path) ? 'evenodd' : 'nonzero')
    const rings = trace(c, 0.22).map((r) => r.map(([x, y]) => [((x - N / 2) * 2.2) / N, ((y + N / 2) * 2.2) / N]))
    // the door has no holes, or the next world would show with pieces missing
    const biggest = rings.reduce((a, r) => (area(r) > area(a) ? r : a), rings[0])
    const whole = new Path2D()
    biggest.forEach(([x, y], i) => whole[i ? 'lineTo' : 'moveTo'](x, -y))
    whole.closePath()
    const made = { path, line: own.line ? get(own.line) : path, door: own.door ? get(own.door) : whole, rings, name: typeof what === 'string' ? what : '' }
    // how thick it is around its middle: a door has to fill the picture in the end
    const d = canvas(64, 64).getContext('2d', { willReadFrequently: true })
    d.setTransform(29, 0, 0, 29, 32, 32)
    d.fill(made.door)
    const px = d.getImageData(0, 0, 64, 64).data
    let core = 1
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if (px[(y * 64 + x) * 4 + 3] < 128) core = Math.min(core, Math.hypot(x - 31.5, y - 31.5) / 29)
    made.core = Math.max(0.1, core)
    known.set(key, made)
    return made
  }

  // ---- words ----
  const EM = 300
  const texts = new Map()
  /** A word as rings, 1 = its font size, from its left end and base line. */
  const word = (text, font, weight = 400) => {
    const key = `${font}|${weight}|${text}`
    if (texts.has(key)) return texts.get(key)
    const probe = canvas(1, 1).getContext('2d')
    probe.font = `${weight} ${EM}px ${font}`
    const wide = probe.measureText(text).width
    const c = canvas(wide + 80, EM * 1.7)
    const g = c.getContext('2d', { willReadFrequently: true })
    g.font = probe.font
    g.fillText(text, 40, EM * 1.2)
    const rings = trace(c, 0.16).map((r) => r.map(([x, y]) => [(x - 40) / EM, (y + EM * 1.2) / EM]))
    const all = rings.flat()
    const span = (i) => (all.length ? [Math.min(...all.map((p) => p[i])), Math.max(...all.map((p) => p[i]))] : [0, 0.01])
    const [[l, r], [b, t]] = [span(0), span(1)]
    const made = { rings, l, r, b, t, w: Math.max(0.01, r - l), h: Math.max(0.01, t - b), step: wide / EM }
    texts.set(key, made)
    return made
  }

  // ---- figures ----
  /** How far each dot is from the edge of the figure. */
  const inside = (on, w, h) => {
    const d = new Float32Array(w * h).fill(1e6)
    const D = Math.SQRT2
    const see = (x, y, i, dx, dy, c) => {
      const [p, q] = [x + dx, y + dy]
      const v = p < 0 || q < 0 || p >= w || q >= h ? 0 : d[q * w + p]
      if (v + c < d[i]) d[i] = v + c
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!on[i]) { d[i] = 0; continue } see(x, y, i, -1, 0, 1); see(x, y, i, 0, -1, 1); see(x, y, i, -1, -1, D); see(x, y, i, 1, -1, D) }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (!on[i]) continue; see(x, y, i, 1, 0, 1); see(x, y, i, 0, 1, 1); see(x, y, i, 1, 1, D); see(x, y, i, -1, 1, D) }
    return d
  }
  /** A picture with a clear ground, cut to what is in it, `most` high at most. */
  const cut = (img, most) => {
    const [iw, ih] = [img.naturalWidth || img.width, img.naturalHeight || img.height]
    const k = Math.min(1, most / ih)
    const c = canvas(iw * k, ih * k)
    const g = c.getContext('2d', { willReadFrequently: true })
    g.drawImage(img, 0, 0, c.width, c.height)
    const px = g.getImageData(0, 0, c.width, c.height).data
    let [l, t, r, b] = [c.width, c.height, 0, 0]
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (px[(y * c.width + x) * 4 + 3] > 100) [l, t, r, b] = [Math.min(l, x), Math.min(t, y), Math.max(r, x + 1), Math.max(b, y + 1)]
    if (r <= l) throw new Error('A figure or logo picture is empty, or all of it is see-through')
    const o = canvas(r - l, b - t)
    o.getContext('2d', { willReadFrequently: true }).drawImage(c, -l, -t)
    return o
  }
  const picture = (c, dots) => {
    const t = new T.CanvasTexture(c)
    t.colorSpace = T.SRGBColorSpace
    t.anisotropy = 4
    if (dots) t.magFilter = T.NearestFilter
    return t
  }
  const SIDES = [[-1, 0], [1, 0], [0, -1], [0, 1]]
  /** Pixel art as little blocks, one per pixel, deeper towards the middle. 1 high, its middle at 0. */
  const blocks = (img) => {
    const c = cut(img, 420)
    const [w, h] = [c.width, c.height]
    const px = c.getContext('2d').getImageData(0, 0, w, h).data
    const on = Uint8Array.from({ length: w * h }, (_, i) => px[i * 4 + 3] > 128)
    const far = inside(on, w, h)
    const R = h * 0.08
    const deep = Float32Array.from(far, (d, i) => {
      if (!on[i]) return -1
      const ink = px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2] < 95 ? 1 : 0 // ink lies a little back, so lines read as seams
      return Math.max(1, Math.round(Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, d / R)) ** 2)) * R - ink))
    })
    // faces go into arrays that grow, four corners each
    let [pos, nor, uv, many] = [new Float32Array(3 << 16), new Int8Array(3 << 16), new Float32Array(2 << 16), 0]
    const corner = (x, y, z, n, m, l, s, t) => {
      if (many * 3 === pos.length) [pos, nor, uv] = [pos, nor, uv].map((a) => { const b = new a.constructor(a.length * 2); b.set(a); return b })
      pos[many * 3] = x / h, pos[many * 3 + 1] = y / h, pos[many * 3 + 2] = z / h
      nor[many * 3] = n * 127, nor[many * 3 + 1] = m * 127, nor[many * 3 + 2] = l * 127
      uv[many * 2] = s / w, uv[many * 2 + 1] = 1 - t / h
      many++
    }
    const X = (x) => x - w / 2
    const Y = (y) => h / 2 - y
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; ) {
        const d = deep[y * w + x]
        if (d < 0) { x++; continue }
        let e = x + 1
        while (e < w && deep[y * w + e] === d) e++
        corner(X(x), Y(y + 1), d, 0, 0, 1, x, y + 1)
        corner(X(e), Y(y + 1), d, 0, 0, 1, e, y + 1)
        corner(X(e), Y(y), d, 0, 0, 1, e, y)
        corner(X(x), Y(y), d, 0, 0, 1, x, y)
        x = e
      }
    const low = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : deep[y * w + x])
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const d = deep[y * w + x]
        if (d < 0) continue
        // a side where the neighbour lies lower: left, right, above, below
        for (let k = 0; k < 4; k++) {
          const [dx, dy] = SIDES[k]
          const o = low(x + dx, y + dy)
          if (o >= d) continue
          const z = o < 0 ? -d : o
          const [ax, ay] = [x + (k === 1 || k === 2 ? 1 : 0), y + (k === 1 || k === 3 ? 1 : 0)]
          const [bx, by] = [x + (k === 1 || k === 3 ? 1 : 0), y + (k === 0 || k === 3 ? 1 : 0)]
          corner(X(ax), Y(ay), z, dx, -dy, 0, x + 0.5, y + 0.5)
          corner(X(bx), Y(by), z, dx, -dy, 0, x + 0.5, y + 0.5)
          corner(X(bx), Y(by), d, dx, -dy, 0, x + 0.5, y + 0.5)
          corner(X(ax), Y(ay), d, dx, -dy, 0, x + 0.5, y + 0.5)
        }
      }
    const faces = new Uint32Array((many / 4) * 6)
    for (let i = 0, v = 0; v < many; v += 4) for (const c of [0, 1, 2, 0, 2, 3]) faces[i++] = v + c
    const g = new T.BufferGeometry()
    for (const [n, l, s] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]]) g.setAttribute(n, new T.BufferAttribute(l.slice(0, many * s), s, n === 'normal'))
    g.setIndex(new T.BufferAttribute(faces, 1))
    return { geometry: g, map: picture(c, true), wide: w / h }
  }
  /** A photo or drawing with a clear ground, puffed up a little so that light runs over it. 1 high, its middle at 0. */
  const puffed = (img) => {
    const c = cut(img, 1100)
    const h = 130
    const w = Math.max(8, Math.round((h * c.width) / c.height))
    const s = canvas(w, h).getContext('2d', { willReadFrequently: true })
    s.drawImage(c, 0, 0, w, h)
    const px = s.getImageData(0, 0, w, h).data
    const far = inside(Uint8Array.from({ length: w * h }, (_, i) => px[i * 4 + 3] > 128), w, h)
    let z = Float32Array.from(far, (d) => Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, d / (h * 0.12))) ** 2)) * 0.075)
    for (let n = 0; n < 3; n++) z = z.map((v, i) => (v + (z[i - 1] ?? 0) + (z[i + 1] ?? 0) + (z[i - w] ?? 0) + (z[i + w] ?? 0)) / 5)
    const g = new T.PlaneGeometry(w / h, 1, w - 1, h - 1)
    z.forEach((v, i) => g.attributes.position.setZ(i, v))
    g.computeVertexNormals()
    return { geometry: g, map: picture(c, false), wide: c.width / c.height, soft: true }
  }
  /** A logo or a flat picture as a plate cut to its outline. 1 high, its middle at 0. */
  const plate = (img, depth = 0.12) => {
    const c = cut(img, 700)
    const [w, h] = [c.width, c.height]
    const rings = trace(c, 0.4).map((r) => r.map(([x, y]) => [(x - w / 2) / h, y / h + 0.5]))
    const px = c.getContext('2d').getImageData(0, 0, w, h).data
    const sum = [0, 0, 0, 0]
    for (let i = 0; i < px.length; i += 28) if (px[i + 3] > 200) sum[0] += px[i], sum[1] += px[i + 1], sum[2] += px[i + 2], sum[3]++
    const side = `rgb(${sum.slice(0, 3).map((v) => Math.round((v / Math.max(1, sum[3])) * 0.6)).join(',')})`
    return { geometry: solid(rings, { depth, bevel: 0.008, uv: (x, y) => [(x * h) / w + 0.5, y + 0.5] }), map: picture(c, false), side, wide: w / h }
  }
  return { LIST, canvas, hash, trace, area, solid, shape, word, blocks, puffed, plate, picture }
})()
