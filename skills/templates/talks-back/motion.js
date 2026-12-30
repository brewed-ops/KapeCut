// The motion helper of this Style: a small clay studio in 3D. A Scene loads it after kc-parts.js and three.js (three.js 0.185, MIT, cut down
// to what is used here). Everything the user can change comes from the Parts; what the actor does comes from the Scene as a function of time.
//
//   window.renderAt = kcParts(parts, motion.film({ back(g, u, parts), actors(u, parts), front(g, u, parts) }))
//
// back draws the ground and the huge words (2D), actors returns what stands in the studio at u, front draws captions and the pill (2D).
// A Frame is 16 pictures taken while the lens is open, each with the lights and the camera a hair elsewhere, then averaged: that gives
// soft shadows, dark creases, smooth edges and real motion blur in one go. So work from u, never from the Frame's own time.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Round Sans', `url("${new URL('fonts/gabarito.woff2', here).href}")`, { weight: '400 900' })
  document.fonts.add(face)
  const C = { mint: '#9ad2c5', yellow: '#f3bd35', red: '#dc4a34', pink: '#f3a6b9', blue: '#3a68c9', violet: '#a48fdc', clay: '#aab6b8', white: '#f6f5f2', ink: '#14312d', lit: '#ffe04a' }
  const N = 16 // pictures in one Frame
  const SHUTTER = 0.018 // s that the lens is open

  // ---- numbers ----
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  const smooth = (k) => ((k = clamp(k)), k * k * k * (k * (6 * k - 15) + 10))
  const out = (k, n = 3) => 1 - (1 - clamp(k)) ** n
  const into = (k, n = 3) => clamp(k) ** n
  const hash = (n) => ((n = Math.sin(n * 127.1 + 311.7) * 43758.5453), n - Math.floor(n))
  /** A spring s seconds after it was let go: 0 to 1, past it and back. k: how stiff, d: how soon it is still. */
  const spring = (s, k = 260, d = 15) => {
    if (s <= 0) return 0
    const w = Math.sqrt(k)
    const z = Math.min(0.999, d / (2 * w))
    const wd = w * Math.sqrt(1 - z * z)
    return 1 - Math.exp(-z * w * s) * (Math.cos(wd * s) + ((z * w) / wd) * Math.sin(wd * s))
  }
  /** A knock s seconds ago: out at once, then swinging until it is still. */
  const ring = (s, speed = 24, dies = 7) => (s <= 0 ? 0 : Math.exp(-dies * s) * Math.sin(speed * s))
  /** A value that springs from one moment's to the next one's: [[t, value, stiff, damp], ...]. */
  const along = (u, list) => {
    let v = list[0][1]
    for (let i = 1; i < list.length && list[i][0] < u; i++) v += (list[i][1] - list[i - 1][1]) * spring(u - list[i][0], list[i][2], list[i][3])
    return v
  }
  /** A hand's way: [[leaves, arrives, x, y, z], ...], each move slow at both ends, on a small arc. */
  const way = (u, list) => {
    let p = list[0].slice(2)
    for (let i = 1; i < list.length && u > list[i][0]; i++) {
      const [a, b, ...to] = list[i]
      const k = smooth((u - a) / (b - a))
      const far = Math.hypot(to[0] - p[0], to[1] - p[1])
      const arc = Math.sin(Math.PI * k) * far * 0.12
      p = p.map((v, n) => mix(v, to[n], k) + (n === 1 ? arc : 0))
    }
    return p
  }
  const rgb = (c) => (c.length === 4 ? [...c.slice(1)].map((v) => parseInt(v + v, 16)) : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
  const blend = (a, b, k) => {
    const [p, q] = [rgb(a), rgb(b)]
    return '#' + p.map((v, i) => Math.round(mix(v, q[i], clamp(k))).toString(16).padStart(2, '0')).join('')
  }

  // ---- the page ----
  let main, W, H, S, scale, studio
  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    S = Math.min(W, H)
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    main = c.getContext('2d')
    studio = makeStudio(c.width, c.height)
    return { g: main, W, H, S }
  }

  // ---- the body: one skin of rings, from the crown down over the hem and in under it ----
  const [RX, RZ, TOP, NECK, HEM] = [0.62, 0.56, 1.48, 0.86, 0.74]
  const crown = 0.46 // how much of the way to the hem is the dome
  /** Where a point of the face (x to the side, y up from the floor) lies on the skin: v down the skin, a around it. */
  const onSkin = (x, y) => {
    const s = y > NECK ? (Math.acos(clamp((y - NECK) / (TOP - NECK))) / (Math.PI / 2)) * crown : crown + (1 - crown) * (1 - y / NECK)
    const r = y > NECK ? Math.max(0.05, Math.sin((s / crown) * (Math.PI / 2)) ** 0.9) : 1
    return [s * HEM, Math.asin(clamp(x / (RX * r), -1, 1))]
  }
  /** The skin at v, a in the shape the actor has now. b: { box, ball, dents, sx, sy, sz, bend, lean, twist, hem, phase }. */
  const skin = (v, a, b, o) => {
    const [sa, ca] = [Math.sin(a), Math.cos(a)]
    let x, y, z
    if (v <= HEM) {
      const s = v / HEM
      let r
      if (s < crown) {
        const q = (s / crown) * (Math.PI / 2)
        r = Math.sin(q) ** 0.9
        y = NECK + (TOP - NECK) * Math.cos(q)
      } else {
        const q = (s - crown) / (1 - crown)
        const fold = q * q
        r = 1 + 0.05 * fold + 0.05 * fold * Math.cos(a * 7 + 0.4) * b.hem
        y = NECK * (1 - q) + fold * q * 0.055 * b.hem * (1 + Math.cos(a * 7 + 0.4 + 0.5 * Math.sin(b.phase))) + fold * 0.012 * Math.sin(b.phase * 1.7 + a * 2)
      }
      x = RX * r * sa
      z = RZ * r * ca
    } else {
      const q = (v - HEM) / (1 - HEM)
      const r = (1 - q) * (1.05 + 0.05 * Math.cos(a * 7 + 0.4) * b.hem)
      x = RX * r * sa
      z = RZ * r * ca
      y = 0.055 * b.hem * (1 + Math.cos(a * 7 + 0.4)) * (1 - q) ** 3 + 0.16 * Math.sin(Math.min(1, q * 5) * Math.PI * 0.5) * b.hem
    }
    if (b.box > 0 || b.ball > 0) {
      const q = v * Math.PI
      const [sq, cq] = [Math.sin(q), Math.cos(q)]
      const d = [sq * sa, cq, sq * ca]
      const near = (Math.abs(d[0]) ** 14 + Math.abs(d[1]) ** 14 + Math.abs(d[2]) ** 14) ** (1 / 14)
      const ghost = Math.max(0, 1 - b.box - b.ball)
      x = x * ghost + b.box * (d[0] / near) * 0.5 + b.ball * d[0] * 0.6
      y = y * ghost + b.box * (0.5 + (d[1] / near) * 0.5) + b.ball * (0.6 + d[1] * 0.6)
      z = z * ghost + b.box * (d[2] / near) * 0.5 + b.ball * d[2] * 0.6
    }
    for (const n of b.dents) {
      const far = (x - n.x) ** 2 + (y - n.y) ** 2 + (z - n.z) ** 2
      const k = Math.exp(-far / (n.r * n.r))
      if (k < 0.002) continue
      x += n.px * k
      y += n.py * k
      z += n.pz * k
    }
    // what is higher swings further
    const t = b.twist * y
    const [ct, st] = [Math.cos(t), Math.sin(t)]
    ;[x, z] = [x * ct + z * st, z * ct - x * st]
    const up = y * y
    const wide = 1 + b.belly * Math.exp(-((y - 0.45) ** 2) / 0.12)
    o[0] = x * b.sx * wide + b.bend * up
    o[1] = y * b.sy
    o[2] = z * b.sz * wide + b.lean * up
    return o
  }
  const REST = { box: 0, ball: 0, dents: [], sx: 1, sy: 1, sz: 1, bend: 0, lean: 0, twist: 0, hem: 1, belly: 0, phase: 0 }

  // ---- the studio ----
  function makeStudio(pw, ph) {
    const T = THREE
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: true })
    renderer.setSize(pw, ph, false)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFShadowMap
    renderer.toneMapping = T.NoToneMapping
    renderer.setClearColor(0, 0)
    const scene = new T.Scene()
    const camera = new T.PerspectiveCamera(30, pw / ph, 0.1, 60)
    const col = (c) => new T.Color(c)

    // what shiny things mirror: a dark room with three big lamps
    const room = new T.Scene()
    const lamp = (x, y, z, w, h, k, c = '#ffffff') => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: col(c).multiplyScalar(k), side: T.DoubleSide }))
      m.position.set(x, y, z)
      m.lookAt(0, 0, 0)
      room.add(m)
    }
    const walls = document.createElement('canvas')
    ;[walls.width, walls.height] = [4, 256]
    {
      const g = walls.getContext('2d')
      const k = g.createLinearGradient(0, 0, 0, 256)
      for (const [at, c] of [[0, '#c9d6dc'], [0.4, '#a9b8c0'], [0.49, '#e8eef0'], [0.51, '#2a3038'], [0.62, '#59626c'], [1, '#aab2b8']]) k.addColorStop(at, c)
      g.fillStyle = k
      g.fillRect(0, 0, 4, 256)
    }
    const sheet = new T.CanvasTexture(walls)
    sheet.colorSpace = T.SRGBColorSpace
    room.add(new T.Mesh(new T.SphereGeometry(20, 24, 32), new T.MeshBasicMaterial({ map: sheet, side: T.BackSide })))
    lamp(-5, 6, 5, 5, 5, 5.5)
    lamp(7, 2, 3, 2, 8, 3, '#fff1e0')
    lamp(0, 9, -3, 8, 3, 3)
    lamp(0, -6, 0, 14, 14, 0.35)
    const pm = new T.PMREMGenerator(renderer)
    scene.environment = pm.fromScene(room, 0.02).texture
    scene.environmentIntensity = 0.42

    const key = new T.DirectionalLight('#fff4e6', 2.1)
    const sky = new T.DirectionalLight('#eaf4ff', 1.05)
    for (const [l, px, soft] of [[key, 1536, 3], [sky, 384, 7]]) {
      l.castShadow = true
      l.shadow.mapSize.set(px, px)
      l.shadow.radius = soft
      l.shadow.bias = -0.0004
      l.shadow.normalBias = 0.02
      Object.assign(l.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 0.5, far: 24 })
      scene.add(l, l.target)
    }
    const bounce = new T.HemisphereLight('#ffffff', '#ffffff', 0.5)
    scene.add(bounce)
    const floor = new T.Mesh(new T.PlaneGeometry(60, 60), new T.ShadowMaterial({ opacity: 0.5 }))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    scene.add(floor)

    // the marks of fingers in the clay
    const print = document.createElement('canvas')
    print.width = print.height = 512
    {
      const g = print.getContext('2d')
      g.fillStyle = '#808080'
      g.fillRect(0, 0, 512, 512)
      for (let i = 0; i < 420; i++) {
        const [x, y, r] = [hash(i) * 512, hash(i + 0.3) * 512, 12 + hash(i + 0.6) * 46]
        const dark = hash(i + 0.8) < 0.5 ? 0 : 255
        for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) {
          const k = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r)
          k.addColorStop(0, `rgba(${dark},${dark},${dark},.13)`)
          k.addColorStop(1, `rgba(${dark},${dark},${dark},0)`)
          g.fillStyle = k
          g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2)
        }
      }
      g.lineWidth = 1.1
      for (let i = 0; i < 9; i++) {
        const [x, y, turn] = [60 + hash(i * 3.3) * 392, 60 + hash(i * 5.1) * 392, hash(i) * 3]
        for (let r = 4; r < 44; r += 3.6) {
          g.strokeStyle = `rgba(40,40,40,${0.16 * (1 - r / 50)})`
          g.beginPath()
          g.ellipse(x, y, r * 0.7, r, turn, 0.4, 5.4)
          g.stroke()
        }
      }
    }
    const bump = new T.CanvasTexture(print)
    bump.wrapS = bump.wrapT = 1000 // repeat
    bump.anisotropy = 8

    const clay = (color, more = {}) => new T.MeshPhysicalMaterial({ color, roughness: 0.62, sheen: 0.35, sheenRoughness: 0.6, sheenColor: col('#ffffff'), bumpMap: bump, bumpScale: 1.6, ...more })
    const shiny = (color, more = {}) => new T.MeshPhysicalMaterial({ color, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05, ...more })
    const mesh = (geo, mat, parent, cast = true) => {
      const m = new T.Mesh(geo, mat)
      m.castShadow = cast
      m.receiveShadow = true
      parent.add(m)
      return m
    }

    // ---- one actor ----
    const [AR, VR] = [132, 104]
    const actor = () => {
      const root = new T.Group()
      scene.add(root)
      const geo = new T.BufferGeometry()
      const count = (AR + 1) * (VR + 1)
      const pos = new Float32Array(count * 3)
      const nor = new Float32Array(count * 3)
      const base = new Float32Array(count * 3)
      const uv = new Float32Array(count * 2)
      const index = []
      const at = []
      const o = [0, 0, 0]
      for (let j = 0; j <= VR; j++) for (let i = 0; i <= AR; i++) {
        const n = j * (AR + 1) + i
        const v = j / VR
        const a = (i / AR) * Math.PI * 2 - Math.PI
        at.push([v, a])
        skin(v, a, { ...REST }, o)
        base.set(o, n * 3)
        uv.set([o[0] * 0.8 + o[2] * 0.55, o[1] * 0.8 + o[2] * 0.4], n * 2)
        if (i < AR && j < VR) index.push(n, n + AR + 1, n + 1, n + 1, n + AR + 1, n + AR + 2)
      }
      geo.setIndex(index)
      geo.setAttribute('position', new T.BufferAttribute(pos, 3))
      geo.setAttribute('normal', new T.BufferAttribute(nor, 3))
      geo.setAttribute('base', new T.BufferAttribute(base, 3))
      geo.setAttribute('uv', new T.BufferAttribute(uv, 2))
      const own = { mouth: { value: new T.Vector3(0, 0.74, 0) }, mouthW: { value: new T.Vector3(0, 0, 0) }, blush: { value: 0 }, blushC: { value: col('#f59a86') }, paint: { value: 3 }, raw: { value: col(C.clay) } }
      const mat = clay(C.white)
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, own)
        sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute vec3 base;\nvarying vec3 vBase;\nvoid main() {\nvBase = base;')
        sh.fragmentShader = sh.fragmentShader
          .replace('void main() {', 'varying vec3 vBase;\nuniform vec3 mouth, mouthW, blushC, raw;\nuniform float blush, paint;\nvoid main() {')
          .replace('#include <color_fragment>', `
            if (vBase.z > 0. && mouthW.y > .0) {
              vec2 q = vec2((vBase.x - mouth.x) / mouthW.x, 0.);
              q.y = (vBase.y - mouth.y - mouthW.z * q.x * q.x) / mouthW.y;
              if (dot(q, q) < 1.) discard;
            }
            float drip = .05 * sin(atan(vBase.x, vBase.z) * 5. + 1.) + .03 * sin(atan(vBase.x, vBase.z) * 11.);
            diffuseColor.rgb = mix(raw, diffuseColor.rgb, smoothstep(-.012, .012, vBase.y + drip - paint));
            if (vBase.z > 0.) {
              vec2 c = vec2((abs(vBase.x) - .44) / .115, (vBase.y - .83) / .075);
              diffuseColor.rgb = mix(diffuseColor.rgb, blushC, blush * .62 * exp(-dot(c, c)));
            }`)
      }
      mat.customProgramCacheKey = () => 'body'
      const body = mesh(geo, mat, root)
      body.frustumCulled = false

      // the mouth: a bowl in the clay with a soft lip round it, and a tongue
      const [MA, MR] = [44, 14]
      const bowl = new T.BufferGeometry()
      const bp = new Float32Array((MA + 1) * (MR + 1) * 3)
      const lipGeo = new T.BufferGeometry()
      const LR = 6
      const lp = new Float32Array((MA + 1) * (LR + 1) * 3)
      const grid = (rows) => {
        const list = []
        for (let j = 0; j < rows; j++) for (let i = 0; i < MA; i++) {
          const n = j * (MA + 1) + i
          list.push(n, n + 1, n + MA + 1, n + 1, n + MA + 2, n + MA + 1)
        }
        return list
      }
      bowl.setIndex(grid(MR))
      bowl.setAttribute('position', new T.BufferAttribute(bp, 3))
      lipGeo.setIndex(grid(LR))
      lipGeo.setAttribute('position', new T.BufferAttribute(lp, 3))
      const cave = mesh(bowl, new T.MeshStandardMaterial({ color: '#6b211d', roughness: 0.5, side: T.DoubleSide }), root, false)
      const lipMat = clay(C.white, { side: T.DoubleSide, bumpMap: null })
      const lip = mesh(lipGeo, lipMat, root, false)
      cave.frustumCulled = lip.frustumCulled = false
      const tongue = mesh(new T.SphereGeometry(1, 24, 16), shiny('#ef7f7c', { roughness: 0.35 }), root, false)

      // eyes
      const eyes = [-1, 1].map((side) => {
        const g = new T.Group()
        root.add(g)
        const ball = mesh(new T.SphereGeometry(1, 40, 28), shiny('#4a2a1c'), g)
        const pupil = mesh(new T.SphereGeometry(1, 32, 24), shiny('#0d0807'), g, false)
        const glints = [[0.3, 0.42, 0.27], [-0.32, -0.42, 0.14]].map(([x, y, r]) => {
          const m = new T.Mesh(new T.SphereGeometry(1, 20, 14), new T.MeshBasicMaterial({ color: '#ffffff' }))
          g.add(m)
          return Object.assign(m, { at: [x, y, r] })
        })
        const lidOn = new T.Group() // it has the eye's shape, and the lid turns inside it
        g.add(lidOn)
        const lid = mesh(new T.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), lipMat, lidOn, false)
        const arc = mesh(new T.TorusGeometry(1, 0.17, 12, 32, Math.PI), shiny('#2a1710', { roughness: 0.4 }), g, false)
        return { g, ball, pupil, glints, lid, lidOn, arc, side }
      })

      // paws, each on a short arm of the same clay
      const paws = [-1, 1].map((side) => {
        const paw = mesh(new T.SphereGeometry(1, 28, 20), lipMat, root)
        const arm = mesh(new T.CylinderGeometry(0.82, 1, 1, 24, 1, true), lipMat, root)
        return { side, paw, arm }
      })

      // ---- what the notes put on it ----
      const things = {}
      const thing = (name, make) => {
        const g = new T.Group()
        root.add(g)
        make(g)
        things[name] = g
      }
      const horn = (g, side) => {
        const pts = []
        for (let i = 0; i <= 10; i++) pts.push(new T.Vector3(side * (0.02 + 0.13 * Math.sin((i / 10) * 1.7)), 0.34 * (i / 10), 0.03 * (i / 10)))
        const curve = new T.CatmullRomCurve3(pts)
        const geo = new T.TubeGeometry(curve, 30, 0.085, 20, false)
        const p = geo.attributes.position
        for (let i = 0; i <= 30; i++) {
          const c = curve.getPointAt(i / 30)
          const k = Math.sqrt(Math.max(0, 1 - i / 30)) * (1 - 0.35 * (i / 30))
          for (let j = 0; j <= 20; j++) {
            const n = i * 21 + j
            p.setXYZ(n, mix(c.x, p.getX(n), k), mix(c.y, p.getY(n), k), mix(c.z, p.getZ(n), k))
          }
        }
        geo.computeVertexNormals()
        mesh(geo, shiny('#3a1512', { roughness: 0.35, clearcoat: 0.5 }), g)
      }
      thing('hornL', (g) => horn(g, -1))
      thing('hornR', (g) => horn(g, 1))
      for (const n of ['fangL', 'fangR']) thing(n, (g) => {
        const m = mesh(new T.ConeGeometry(0.042, 0.13, 20), shiny('#fffdf4', { roughness: 0.3 }), g)
        m.rotation.x = Math.PI
        m.position.y = -0.05
      })
      thing('bow', (g) => {
        const pinkish = clay('#ee4f86', { roughness: 0.5, sheen: 1 })
        for (const s of [-1, 1]) {
          const m = mesh(new T.SphereGeometry(1, 32, 20), pinkish, g)
          const p = m.geometry.attributes.position
          for (let i = 0; i < p.count; i++) {
            const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
            const k = (x + 1) / 2
            const crease = 1 - 0.18 * Math.max(0, Math.cos(Math.atan2(y, z) * 3)) * (1 - k)
            p.setXYZ(i, k, y * (0.25 + 0.75 * Math.sqrt(k)) * crease, z * (0.45 + 0.55 * k) * crease)
          }
          m.geometry.computeVertexNormals()
          m.scale.set(s * 0.25, 0.17, 0.1)
          m.material.side = T.DoubleSide
          m.rotation.z = s * 0.14
        }
        mesh(new T.SphereGeometry(0.066, 24, 16), clay('#d63a72'), g).scale.set(1, 1.15, 1)
      })
      thing('hat', (g) => {
        const felt = clay('#1d2436', { roughness: 0.85, sheen: 1, sheenColor: col('#8fa3d8') })
        const line = [[0.001, 0.36], [0.12, 0.355], [0.22, 0.32], [0.275, 0.25], [0.285, 0.14], [0.285, 0.05], [0.31, 0.03], [0.4, 0.03], [0.45, 0.065], [0.462, 0.055], [0.41, 0.005], [0.3, -0.005], [0.001, -0.005]]
        mesh(new T.LatheGeometry(new T.CatmullRomCurve3(line.map(([x, y]) => new T.Vector3(x, y, 0))).getPoints(70).map((p) => new T.Vector2(Math.max(0.0001, p.x), p.y)), 64), felt, g).material.side = T.DoubleSide
        mesh(new T.CylinderGeometry(0.291, 0.293, 0.075, 48, 1, true), clay('#c9a14a', { side: T.DoubleSide }), g).position.y = 0.075
      })
      thing('beard', (g) => {
        // a moustache
        const hair = clay('#3a2419', { roughness: 0.7, sheen: 1, sheenColor: col('#a8734d') })
        for (const s of [-1, 1]) {
          const pts = [[0, 0.01], [0.07, 0.03], [0.15, 0], [0.22, -0.02], [0.28, 0.035]].map(([x, y]) => new T.Vector3(s * x, y, 0.03 - x * 0.1))
          const curve = new T.CatmullRomCurve3(pts)
          const geo = new T.TubeGeometry(curve, 26, 0.058, 16, false)
          const p = geo.attributes.position
          for (let i = 0; i <= 26; i++) {
            const c = curve.getPointAt(i / 26)
            const k = (0.55 + 0.6 * Math.sin((i / 26) * 2.5)) * Math.sqrt(Math.max(0, 1 - (i / 26) ** 3))
            for (let j = 0; j <= 16; j++) {
              const n = i * 17 + j
              const strand = 1 + 0.08 * Math.cos((j / 16) * Math.PI * 12)
              p.setXYZ(n, mix(c.x, p.getX(n), k * strand), mix(c.y, p.getY(n), k * strand), mix(c.z, p.getZ(n), k * 0.8 * strand))
            }
          }
          geo.computeVertexNormals()
          mesh(geo, hair, g)
        }
      })
      thing('tie', (g) => {
        const s = new T.Shape()
        s.moveTo(-0.05, 0); s.lineTo(0.05, 0); s.lineTo(0.1, -0.33); s.lineTo(0, -0.43); s.lineTo(-0.1, -0.33); s.closePath()
        const silk = clay('#d8432f', { roughness: 0.42 })
        mesh(new T.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.014, bevelSegments: 4 }), silk, g)
        const k = new T.Shape()
        k.moveTo(-0.075, 0.075); k.lineTo(0.075, 0.075); k.lineTo(0.045, -0.02); k.lineTo(-0.045, -0.02); k.closePath()
        mesh(new T.ExtrudeGeometry(k, { depth: 0.045, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.016, bevelSegments: 4 }), silk, g)
      })

      // ---- its shape, look and place for one picture ----
      const [p0, p1, p2] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
      const [n, t, r, m4, q] = [new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Matrix4(), new T.Quaternion()]
      let b = REST
      /** A place on the skin and which way it faces there. */
      const stick = (obj, x, y, lift = 0, roll = 0) => {
        const [v, a] = onSkin(x, y)
        skin(v, a, b, p0)
        skin(v, a + 0.03, b, p1)
        skin(Math.max(0.0005, v - 0.012), a, b, p2)
        r.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize()
        t.set(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2])
        n.crossVectors(r, t).normalize()
        t.crossVectors(n, r)
        m4.makeBasis(r, t, n)
        obj.quaternion.setFromRotationMatrix(m4)
        if (roll) obj.quaternion.multiply(q.setFromAxisAngle(new T.Vector3(0, 0, 1), roll))
        obj.position.set(p0[0] + n.x * lift, p0[1] + n.y * lift, p0[2] + n.z * lift)
      }
      /** The crown, with up along the way the body leans there. */
      const onTop = (obj, tilt = 0) => {
        skin(0, 0, b, p0)
        obj.position.set(...p0)
        obj.rotation.set(Math.atan(2 * b.lean * 0.9), 0, -Math.atan(2 * b.bend * 0.9) + tilt)
      }
      const pose = (s, u) => {
        root.visible = !!s
        if (!s) return
        b = { ...REST, ...s.body, phase: u * 2.1 + (s.seed ?? 0) }
        root.position.set(s.x ?? 0, s.y ?? 0, s.z ?? 0)
        root.rotation.set(s.pitch ?? 0, s.yaw ?? 0, s.roll ?? 0, 'ZXY')
        root.scale.setScalar(s.size ?? 1)
        for (let i = 0; i < count; i++) skin(at[i][0], at[i][1], b, o), (pos[i * 3] = o[0]), (pos[i * 3 + 1] = o[1]), (pos[i * 3 + 2] = o[2])
        for (let j = 0; j <= VR; j++) for (let i = 0; i <= AR; i++) {
          const k = (j * (AR + 1) + i) * 3
          const [l, rr] = [(j * (AR + 1) + (i ? i - 1 : AR - 1)) * 3, (j * (AR + 1) + (i < AR ? i + 1 : 1)) * 3]
          const [up, dn] = [(Math.max(0, j - 1) * (AR + 1) + i) * 3, (Math.min(VR, j + 1) * (AR + 1) + i) * 3]
          const [ax, ay, az] = [pos[rr] - pos[l], pos[rr + 1] - pos[l + 1], pos[rr + 2] - pos[l + 2]]
          const [bx, by, bz] = [pos[up] - pos[dn], pos[up + 1] - pos[dn + 1], pos[up + 2] - pos[dn + 2]]
          let [nx, ny, nz] = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]
          if (j === 0) [nx, ny, nz] = [0, 1, 0]
          if (j === VR) [nx, ny, nz] = [0, -1, 0]
          const long = Math.hypot(nx, ny, nz) || 1
          nor[k] = nx / long
          nor[k + 1] = ny / long
          nor[k + 2] = nz / long
        }
        geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true

        const color = s.color ?? C.white
        mat.color.set(color)
        lipMat.color.set(color)
        const chrome = clamp(s.chrome ?? 0)
        for (const m of [mat, lipMat]) (m.metalness = chrome), (m.roughness = mix(0.62, 0.09, chrome)), (m.bumpScale = mix(1.6, 0.15, chrome)), (m.sheen = 0.35 * (1 - chrome)), (m.envMapIntensity = 1)
        if (s.chrome !== undefined) scene.environmentIntensity = mix(0.42, 1.25, chrome)
        own.paint.value = s.paint ?? -1
        own.blush.value = s.blush ?? 1

        // the mouth
        const mo = { x: 0, y: 0.74, w: 0.05, o: 0.06, smile: 0, on: 1, ...s.mouth }
        const [mw, mh] = [mo.w * mo.on, Math.max(0.011, mo.o) * mo.on]
        const seen = mo.on > 0.02
        cave.visible = lip.visible = seen
        own.mouth.value.set(mo.x, mo.y, 0)
        own.mouthW.value.set(Math.max(0.001, mw * 1.03), seen ? mh * 1.03 : 0, mo.smile)
        if (seen) {
          const spot = (rho, psi, deep, into) => {
            const [cx, cy] = [Math.cos(psi) * rho, Math.sin(psi) * rho]
            const [v, a] = onSkin(mo.x + cx * mw, mo.y + cy * mh + mo.smile * cx * cx)
            skin(v, a, b, p0)
            into[0] = p0[0] * (1 - deep * 0.35)
            into[1] = p0[1]
            into[2] = p0[2] - deep
          }
          const depth = Math.min(0.42, 0.06 + mh * 0.95)
          for (let j = 0; j <= MR; j++) for (let i = 0; i <= MA; i++) {
            const rho = 1.06 * (1 - j / MR)
            spot(rho, (i / MA) * Math.PI * 2, depth * (1 - clamp(rho) ** 4) ** 0.6, p1)
            bp.set(p1, (j * (MA + 1) + i) * 3)
          }
          const fat = 0.017 + 0.02 * clamp(mh / 0.2)
          for (let j = 0; j <= LR; j++) for (let i = 0; i <= MA; i++) {
            const q0 = (j / LR) * Math.PI
            const psi = (i / MA) * Math.PI * 2
            spot(1, psi, 0, p1)
            const side = -Math.cos(q0) * fat
            const [dx, dy] = [Math.cos(psi) * mh, Math.sin(psi) * mw]
            const long = Math.hypot(dx, dy) || 1
            const bend = -2 * mo.smile * Math.cos(psi) * 0.6
            p1[0] += ((dx / long) * side + bend * (dy / long) * side) * 1
            p1[1] += (dy / long) * side
            p1[2] += Math.sin(q0) * fat * 0.75 - 0.006
            lp.set(p1, (j * (MA + 1) + i) * 3)
          }
          bowl.attributes.position.needsUpdate = lipGeo.attributes.position.needsUpdate = true
          bowl.computeVertexNormals()
          lipGeo.computeVertexNormals()
          tongue.visible = mh > 0.05
          spot(0.55, -Math.PI / 2, depth * 0.55, p1)
          tongue.position.set(...p1)
          tongue.scale.set(mw * 0.55, mh * 0.3, depth * 0.45)
        } else tongue.visible = false

        // the eyes
        const look = s.look ?? [0, 0]
        eyes.forEach((e, i) => {
          const k = { x: 0.3 * e.side, y: 1.06, size: 1, open: 1, happy: 0, lid: 0, stern: 0, on: 1, ...s.eyes, x: 0.3 * e.side, ...(s.eyes?.each?.[i] ?? {}) }
          e.g.visible = k.on > 0.01
          if (!e.g.visible) return
          stick(e.g, k.x + look[0] * 0.05, k.y + look[1] * 0.05, 0.004)
          const [w, h, d] = [0.088 * k.size, 0.115 * k.size, 0.05 * k.size]
          e.g.scale.setScalar(k.on)
          const happy = k.happy > 0.5
          const shut = Math.max(0.07, happy ? 1 : k.open)
          for (const m of [e.ball, e.pupil, e.lid, ...e.glints]) m.visible = !happy
          e.arc.visible = happy
          e.arc.scale.set(w * 0.95, w * 0.95 * clamp((k.happy - 0.5) * 2, 0.1, 1), w * 0.95)
          e.arc.position.set(0, -0.03, 0.012)
          e.ball.scale.set(w, h * shut, d)
          const [lx, ly] = [clamp(look[0], -1.2, 1.2), clamp(look[1], -1.2, 1.2)]
          e.pupil.scale.set(w * 0.78, h * 0.78 * shut, d * 0.8)
          e.pupil.position.set(lx * w * 0.2, ly * h * 0.18 * shut, d * 0.3)
          for (const m of e.glints) {
            const [x, y, rr] = m.at
            const [px, py] = [x + lx * 0.16, y + ly * 0.12]
            const z = Math.sqrt(Math.max(0.05, 1 - px * px - py * py))
            m.position.set(px * w, py * h * shut, z * d * 1.03 + 0.004)
            m.scale.set(rr * w, rr * w * shut, 0.006)
          }
          // a lid of clay that comes down over the top, tilted when it is cross
          const down = clamp(k.lid)
          e.lid.visible = !happy && down > 0.02
          e.lidOn.scale.set(w * 1.13, h * 1.13, d * 1.62)
          e.lid.rotation.set(mix(-1.0, 0.62, down), 0, -e.side * k.stern * 0.5, 'ZXY')
        })

        // paws
        paws.forEach((w, i) => {
          const c = { x: 0, y: 0, z: 0, on: 1, ...(s.paws?.[i] ?? {}) }
          w.paw.visible = w.arm.visible = c.on > 0.01
          if (c.on <= 0.01) return
          const [v, a] = onSkin(w.side * 0.6, 0.42)
          skin(v, w.side * 1.18, b, p0)
          const from = new T.Vector3(...p0).multiplyScalar(1)
          from.x -= w.side * 0.06
          const to = new T.Vector3(p0[0] + w.side * 0.03 + c.x, p0[1] - 0.08 + c.y, p0[2] + 0.06 + c.z)
          const long = from.distanceTo(to)
          w.paw.position.copy(to)
          w.paw.scale.set(0.105 * c.on, 0.112 * c.on, 0.105 * c.on)
          w.arm.position.copy(from).lerp(to, 0.5)
          w.arm.scale.set(0.1 * c.on, long, 0.1 * c.on)
          w.arm.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), to.clone().sub(from).normalize())
        })

        // what it wears: { name: how much, 0 to 1 and past it } or { name: { k, fly: [x, y, z], turn } } once it has been thrown off
        for (const [name, g] of Object.entries(things)) {
          const w = s.wear?.[name.replace(/[LR]$/, '')]
          const k = typeof w === 'object' ? w.k : (w ?? 0)
          g.visible = k > 0.01
          if (!g.visible) continue
          const side = name.endsWith('L') ? -1 : 1
          if (name.startsWith('horn')) stick(g, side * 0.27, 1.37, -0.03), g.rotation.set(-0.12, 0, -side * 0.32 - Math.atan(2 * b.bend))
          else if (name.startsWith('fang')) stick(g, mo.x + side * mw * 0.55, mo.y + mh * 0.72 + mo.smile * 0.3, 0.012)
          else if (name === 'bow') stick(g, 0.33, 1.32, 0.03, -0.35)
          else if (name === 'hat') onTop(g, -0.09)
          else if (name === 'beard') stick(g, 0, Math.max(0.855, mo.y + mh + 0.08), 0.02)
          else stick(g, 0, Math.min(0.56, mo.y - mh - 0.1), 0.012)
          g.scale.setScalar(k)
          if (typeof w === 'object' && w.fly) {
            const f = w.fly
            g.position.x += f[0] + side * (name.length > 4 && /[LR]$/.test(name) ? Math.abs(f[0]) * 0.6 + 0.0 : 0)
            g.position.y += f[1]
            g.position.z += f[2]
            g.rotation.x += w.turn * 1.3
            g.rotation.z -= w.turn * side
          }
        }
        return { root }
      }
      return { pose, root, stickTo: (x, y) => { const [v, a] = onSkin(x, y); return [...skin(v, a, b, p0)] } }
    }

    // ---- the maker's hand: a fat cursor ----
    const cursors = []
    const cursor = () => {
      const g = new T.Group()
      scene.add(g)
      const shape = (k) => {
        const s = new T.Shape()
        const pts = [[0, 0], [0, -1.36], [0.31, -1.07], [0.52, -1.55], [0.75, -1.45], [0.55, -0.98], [0.97, -0.94]]
        const [cx, cy] = [0.3, -0.76]
        pts.forEach(([x, y], i) => {
          const [X, Y] = [cx + (x - cx) * k[0], cy + (y - cy) * k[1]]
          i ? s.lineTo(X, Y) : s.moveTo(X, Y)
        })
        s.closePath()
        return s
      }
      const part = (k, depth, bevel, z, mat) => {
        const m = mesh(new T.ExtrudeGeometry(shape(k), { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 8, curveSegments: 6 }), mat, g)
        m.position.z = z - depth / 2
        return m
      }
      part([1, 1], 0.1, 0.085, 0, shiny('#fffefb', { roughness: 0.32 }))
      part([0.76, 0.8], 0.2, 0.05, 0, shiny('#1b1d22', { roughness: 0.28 }))
      return g
    }
    const actors = [actor(), actor()]
    const hand = cursor()

    // ---- 16 pictures into one ----
    const target = new T.WebGLRenderTarget(pw, ph, { type: T.HalfFloatType })
    const sum = new T.WebGLRenderTarget(pw, ph, { type: T.HalfFloatType, depthBuffer: false })
    const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const quad = (frag, uniforms, more) => {
      const s = new T.Scene()
      const m = new T.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 p; void main() { p = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: frag, ...more })
      s.add(new T.Mesh(new T.PlaneGeometry(2, 2), m))
      s.children[0].frustumCulled = false
      return s
    }
    const add = quad('uniform sampler2D map; uniform float k; varying vec2 p; void main() { gl_FragColor = texture2D(map, p) * k; }', { map: { value: target.texture }, k: { value: 1 / N } }, { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendEquation: T.AddEquation, transparent: true })
    const show = quad(`uniform sampler2D map; varying vec2 p;
      void main() {
        vec4 c = texture2D(map, p);
        vec3 v = c.a > 0. ? c.rgb / c.a : vec3(0.);
        v = v * (1. + v * .06) / (1. + v * .22) ;       // the brightest parts keep their form
        v = mix(12.92 * v, 1.055 * pow(max(v, vec3(0.)), vec3(1. / 2.4)) - .055, step(.0031308, v));
        gl_FragColor = vec4(clamp(v, 0., 1.) * c.a, c.a);
      }`, { map: { value: sum.texture } }, { blending: T.NoBlending })

    const vdc = (i) => ((i = ((i & 1) << 3) | ((i & 2) << 1) | ((i & 4) >> 1) | ((i & 8) >> 3)), (i + 0.5) / 16)
    const shoot = (t, get) => {
      // the shape is worked out for every picture while it moves fast, else for every fourth
      const all = (v, into = []) => (typeof v === 'number' ? into.push(v) : v && typeof v === 'object' && Object.values(v).forEach((w) => all(w, into)), into)
      const [a0, a1] = [all(get(Math.max(0, t - SHUTTER)).actors), all(get(t).actors)]
      const step = a0.length !== a1.length || a0.some((v, i) => Math.abs(v - a1[i]) > 0.006) ? 1 : 4
      renderer.setRenderTarget(sum)
      renderer.clear()
      for (let i = 0; i < N; i++) {
        const u = Math.max(0, t - SHUTTER * (1 - (i + 0.5) / N))
        const now = get(u)
        const [a, d] = [i * 2.39996, Math.sqrt((i + 0.5) / N)]
        // where it is seen from: { x, y, z: where it looks; far; high: how far above; roll }
        const cam = { x: 0, y: 0.5, z: 0, far: 7.46, high: 0.55, side: 0, roll: 0, ...now.camera }
        const [jx, jy] = [Math.cos(a) * d * 0.014, Math.sin(a) * d * 0.014]
        camera.position.set(cam.x + cam.side + jx, cam.y + cam.high + jy, cam.z + cam.far)
        camera.up.set(Math.sin(cam.roll), Math.cos(cam.roll), 0)
        camera.lookAt(cam.x, cam.y, cam.z)
        camera.setViewOffset(pw, ph, vdc(i) - 0.5, (i + 0.5) / N - 0.5, pw, ph)
        camera.updateMatrixWorld()
        key.position.set(-3.2 + Math.cos(a) * d * 0.95, 6.2, 5.2 + Math.sin(a) * d * 0.95)
        key.target.position.set(0, 0.6, 0)
        const [b, e] = [i * 2.39996 + 1, Math.sqrt(vdc(i)) * 0.78]
        sky.position.set(Math.cos(b) * e * 9, Math.sqrt(1 - e * e) * 9 + 0.5, Math.sin(b) * e * 9 + 1)
        sky.target.position.set(0, 0.5, 0)
        bounce.groundColor.set(now.ground)
        bounce.color.set(blend(now.ground, '#ffffff', 0.72))
        floor.material.color.set(blend(now.ground, '#1a1030', 0.72))
        floor.position.y = now.floor ?? 0
        if (i % step === 0) actors.forEach((k, n) => k.pose(now.actors[n], u))
        const c = now.hand
        hand.visible = !!c && (c.size ?? 1) > 0.01
        if (hand.visible) {
          hand.position.set(c.x, c.y, c.z)
          hand.rotation.set(c.pitch ?? 0, c.yaw ?? 0, c.roll ?? 0, 'ZYX')
          hand.scale.setScalar(0.5 * (c.size ?? 1))
        }
        renderer.setRenderTarget(target)
        renderer.clear()
        renderer.render(scene, camera)
        renderer.setRenderTarget(sum)
        renderer.autoClear = false
        renderer.render(add, flat)
        renderer.autoClear = true
      }
      renderer.setRenderTarget(null)
      renderer.clear()
      renderer.render(show, flat)
      return renderer.domElement
    }
    return { shoot }
  }

  const film = ({ back, actors, front }) => (t, parts) => {
    const [w, h] = [main.canvas.width, main.canvas.height]
    film.layer ??= Object.assign(document.createElement('canvas'), { width: w, height: h })
    const g = film.layer.getContext('2d')
    main.setTransform(1, 0, 0, 1, 0, 0)
    main.clearRect(0, 0, w, h)
    const K = 8
    for (let i = 0; i < K; i++) {
      g.setTransform(scale, 0, 0, scale, 0, 0)
      g.save()
      back(g, Math.max(0, t - SHUTTER * (1 - (i + 0.5) / K)), parts)
      g.restore()
      main.globalAlpha = 1 / (i + 1)
      main.drawImage(film.layer, 0, 0)
    }
    main.globalAlpha = 1
    main.drawImage(studio.shoot(t, (u) => actors(u, parts)), 0, 0, w, h)
    main.save()
    main.setTransform(scale, 0, 0, scale, 0, 0)
    front(main, t, parts)
    main.restore()
  }
  /** Moves an actor with its Part when the user drags or scales its box (home: the box the Scene gives it). */
  const PX = () => H / (2 * Math.tan(Math.PI / 12) * 7.46) // pixels of one unit at the actor
  const follow = (part, actor) => {
    const k = part.w / part.homeW
    return { ...actor, x: (actor.x ?? 0) + (part.x + part.w / 2 - part.homeX - part.homeW / 2) / PX(), y: (actor.y ?? 0) - (part.y + part.h - part.homeY - part.homeH) / PX(), size: (actor.size ?? 1) * k }
  }

  // ---- grounds ----
  /** One flat colour, a little lighter in the middle. floods: [[t, x, y, colour], ...]: from a click at x, y the next colour runs over the last.
   *  over(i): draws what belongs on the ground (0) and on each flood (1, 2, ...), so the next flood runs over it. */
  const ground = (g, u, part, floods = [], over = () => {}) => {
    const fill = (color) => {
      const k = g.createRadialGradient(W / 2, H * 0.5, S * 0.1, W / 2, H * 0.5, H * 0.68)
      k.addColorStop(0, blend(color, '#ffffff', 0.1))
      k.addColorStop(0.5, color)
      k.addColorStop(1, blend(color, '#1a1030', 0.13))
      g.fillStyle = k
    }
    fill(part.color)
    g.fillRect(0, 0, W, H)
    over(0)
    for (const [i, [at, x, y, color]] of floods.entries()) {
      const s = u - at
      if (s <= 0) continue
      const p = out(s / 0.42, 2.6)
      const r = p * Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) * 1.12
      // a thick drop: its edge swings as it runs
      g.beginPath()
      for (let i = 0; i <= 90; i++) {
        const a = (i / 90) * Math.PI * 2
        const k = r * (1 + 0.07 * (1 - p) * Math.sin(a * 5 + at * 9) + 0.05 * (1 - p) * Math.sin(a * 8 - at * 5 + s * 9))
        g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k)
      }
      fill(color)
      if (p < 1) g.shadowColor = 'rgba(26,16,48,.3)', g.shadowBlur = S * 0.05 * scale
      g.fill()
      g.shadowColor = 'transparent'
      if (p < 1) g.save(), g.clip()
      over(i + 1)
      if (p < 1) g.restore()
    }
  }
  const floodColor = (u, first, floods) => floods.reduce((c, [at, , , color]) => blend(c, color, smooth((u - at - 0.04) / 0.22)), first)

  // ---- words ----
  const font = (g, px, weight = 900) => (g.font = `${weight} ${px}px 'Round Sans'`)
  const laid = new Map()
  const lay = (text, size, wide, weight = 900, tight = -0.03) => {
    const key = [text, size, wide, weight].join('|')
    if (laid.has(key)) return laid.get(key)
    main.save()
    font(main, 100, weight)
    const all = [...text]
    const x = (n) => main.measureText(all.slice(0, n).join('')).width / 100 + tight * n
    const total = Math.max(0.01, x(all.length) - tight)
    const px = Math.min(size, wide / total)
    const letters = all.map((char, i) => ({ char, x: x(i) * px, w: (main.measureText(char).width / 100) * px }))
    main.restore()
    laid.set(key, { px, letters, wide: total * px })
    return laid.get(key)
  }
  /** The maker's note, huge, behind the actor. how(i, n): { x, y, r, sx, sy, o } of each letter about its foot, in parts of the size. */
  const note = (g, u, part, how = () => ({})) => {
    if (u < part.from || u >= part.to) return
    const { px, letters, wide } = lay(part.text, part.size, part.w)
    const left = part.x + (part.w - wide) / 2
    const base = part.y + part.h * 0.8
    font(g, px)
    g.fillStyle = part.color
    letters.forEach((l, i) => {
      const { x = 0, y = 0, r = 0, sx = 1, sy = 1, o = 1 } = how(i, letters.length) ?? {}
      if (o <= 0 || sx <= 0 || sy <= 0) return
      g.save()
      g.globalAlpha *= clamp(o)
      g.translate(left + l.x + l.w / 2 + x * px, base + y * px)
      g.rotate(r)
      g.scale(sx, sy)
      g.fillText(l.char, -l.w / 2, 0)
      g.restore()
    })
  }
  /** Where the next letter of a note will stand. */
  const caret = (g, part, i) => {
    const { px, letters, wide } = lay(part.text, part.size, part.w)
    const x = part.x + (part.w - wide) / 2 + (i < letters.length ? letters[i].x : wide + px * 0.04)
    g.fillStyle = part.color
    g.fillRect(x, part.y + part.h * 0.8 - px * 0.72, px * 0.055, px * 0.82)
  }
  /** What the actor says: word by word, the newest one lit. pace: s from one word to the next. */
  const says = (g, u, part, pace = 0.17) => {
    if (u < part.from || u >= part.to) return
    const { px, letters, wide } = lay(part.text, part.size, part.w, 800, -0.018)
    const left = part.x + (part.w - wide) / 2
    const base = part.y + part.h * 0.74
    const gone = part.to >= window.TOTAL ? 0 : smooth((u - part.to + 0.12) / 0.12)
    let n = 0
    const word = letters.map((l) => (l.char === ' ' ? n++ : n))
    const now = Math.min(n, Math.floor((u - part.from) / pace))
    g.lineJoin = 'round'
    for (let w = 0; w <= n; w++) {
      const s = u - part.from - w * pace
      if (s <= 0) continue
      const ls = letters.filter((l, i) => word[i] === w && l.char !== ' ')
      if (!ls.length) continue
      const mid = (ls[0].x + ls.at(-1).x + ls.at(-1).w) / 2
      const k = part.ease === 'pop' ? spring(s, 520, 24) : part.enter(0.4 + w * pace)
      g.save()
      g.globalAlpha *= clamp(s / 0.05) * (1 - gone)
      g.translate(left + mid, base + px * 0.3 * (1 - k) + px * 0.12 * gone)
      g.scale(0.8 + 0.2 * k, 0.8 + 0.2 * k)
      font(g, px, 800)
      g.shadowColor = 'rgba(20,16,40,.42)'
      g.shadowBlur = px * 0.16 * scale
      g.shadowOffsetY = px * 0.05 * scale
      g.fillStyle = w === now && u - part.from < (n + 1) * pace + 0.3 ? C.lit : part.color
      for (const l of ls) g.fillText(l.char, l.x - mid, 0)
      g.restore()
    }
  }
  /** What the maker is at, in a dark pill that opens out of a dot. */
  const pill = (g, u, part) => {
    if (u < part.from || u >= part.to) return
    const size = part.size
    const { letters, wide, px } = lay(part.text, size, part.w - size * 2.4, 600, 0)
    const s = u - part.from
    const stays = part.to >= window.TOTAL // it is there to the last Frame
    const open = clamp(spring(s - 0.08, 300, 24), 0, 1.05) * (stays ? 1 : 1 - smooth((u - part.to + 0.16) / 0.13))
    const dot = spring(s, 420, 20) * (stays ? 1 : 1 - smooth((u - part.to + 0.06) / 0.06))
    const h = part.h * clamp(dot, 0, 1.2)
    const w = mix(h, wide + size * 2.5, open)
    const [cx, cy] = [part.x + part.w / 2, part.y + part.h / 2]
    if (h < 1) return
    g.save()
    g.fillStyle = part.color
    g.beginPath()
    g.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2)
    g.fill()
    g.clip()
    const x0 = cx - w / 2 + part.h / 2
    // a dot that thinks
    for (let i = 0; i < 3; i++) {
      const a = u * 5 + (i * Math.PI * 2) / 3
      g.fillStyle = C.lit
      g.beginPath()
      g.arc(x0 + size * 0.1 + Math.cos(a) * size * 0.2, cy + Math.sin(a) * size * 0.2, size * 0.13, 0, 7)
      g.fill()
    }
    font(g, px, 600)
    g.fillStyle = '#ffffff'
    letters.forEach((l, i) => {
      g.globalAlpha = clamp((s - 0.14 - i * 0.012) / 0.08)
      g.fillText(l.char, x0 + size * 0.75 + l.x, cy + px * 0.34)
    })
    g.restore()
  }

  /** Where a place in the studio (x, y, at z 0) is in the picture. */
  const spot = (x, y, cam = {}) => {
    const k = (PX() * 7.46) / (cam.far ?? 7.46)
    return [W / 2 + (x - (cam.x ?? 0)) * k, H / 2 - (y - (cam.y ?? 0.5)) * k]
  }
  /** The cursor in a paw at p: held by its tail, mirrored so its tip points to the right, turned by roll. */
  const held = (p, roll, size = 1) => {
    const [x, y] = [-0.58 * 0.5 * size, -1.36 * 0.5 * size]
    return { x: p[0] - (x * Math.cos(roll) - y * Math.sin(roll)), y: p[1] - (x * Math.sin(roll) + y * Math.cos(roll)), z: p[2], roll, yaw: Math.PI, size }
  }

  /** The eyes open and shut by themselves; more: moments of extra blinks. */
  const blink = (u, more = []) => {
    let k = 0
    for (const at of more) k = Math.max(k, clamp(1 - Math.abs(u - at - 0.07) / 0.075))
    return 1 - 0.95 * smooth(k * 1.3)
  }
  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }
  return { ready: face.load(), page, film, C, clamp, mix, smooth, out, into, hash, spring, ring, along, way, blend, ground, floodColor, note, caret, says, pill, blink, follow, still, spot, held }
})()
