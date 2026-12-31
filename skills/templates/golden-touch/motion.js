// The motion helper of this Style: painted cels laid over painted places, moved whole. Nothing bends: a new pose is a new picture.
// It is loaded before the Scene's own script. Everything comes from t alone.
//
// Places are in the picture's own units: 1280x720 when it lies, 720x1280 when it stands.
const motion = (() => {
  const here = document.currentScript.src
  const face = new FontFace('Golden Touch', `url("${new URL('fonts/gelasio.woff2', here).href}")`)
  document.fonts.add(face)

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const mix = (a, b, k) => a + (b - a) * k
  /** 0 before a, 1 after b, soft at both ends. All that moves here moves by it. */
  const ease = (t, a, b) => ((t = clamp((t - a) / (b - a))), t * t * (3 - 2 * t))

  // ---- the pictures ----
  /** Every picture of art/ and its size: a Part's box needs it before the picture is there. */
  const SIZE = { garden: [1672, 941], path: [1672, 941], palace: [1672, 941], hall: [1672, 941], court: [1672, 941], bread: [1672, 941], table: [1672, 941], 'table-gold': [1280, 720], 'door-left': [89, 461], 'door-right': [80, 461], 'point-hand': [416, 320], 'pleased-bust': [550, 720], standing: [430, 780], 'surprised-bust': [550, 720], 'twig-gold': [626, 364], twig: [626, 364], 'loaf-gold': [394, 301], 'bread-hand': [365, 293], loaf: [394, 301], 'cup-gold': [229, 335], cup: [331, 491], 'dejected-bust': [464, 479], 'dinner-standing': [219, 489], grapes: [370, 305], plate: [431, 301], 'proud-bust': [418, 512], 'react-standing': [288, 493], 'rear-standing': [234, 480], 'stone-gold': [618, 368], 'stone-hand': [512, 507], stone: [618, 368], grip: [692, 683], hover: [697, 675], board: [794, 300], palm: [694, 691], 'sip-bust': [400, 465], 'gasp-bust': [400, 465], 'worried-bust': [469, 468], 'board-gold': [794, 300], wine: [327, 416], 'wine-gold': [327, 416] }
  const art = {}
  /** Loads these pictures; a Scene names only what it shows. window.ready waits for it. */
  const load = (...names) =>
    Promise.all([
      face.load(),
      ...names.map((name) => {
        art[name] = new Image()
        art[name].src = new URL(`art/${name}.webp`, here).href
        return art[name].decode()
      }),
    ])

  // ---- the page ----
  let g, u, W, H, tall
  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    tall = H > W
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    const scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    g = c.getContext('2d')
    g.imageSmoothingQuality = 'high'
    u = W / (tall ? 720 : 1280)
    /** The renderAt of a Scene: draw(t, parts) in the units above. */
    const film = (draw) => (t, parts) => {
      g.setTransform(scale * u, 0, 0, scale * u, 0, 0)
      g.globalAlpha = 1
      draw(t, parts)
      for (const p of Object.values(parts)) if (p.lane === 'type' && p.on) caption(p)
    }
    return { g, tall, film }
  }

  /**
   * The box of a Part that shows a cel: its own point `anchor` (pixels of the picture) stands at `at`, `scale` times its size.
   * stands: the same three for 9:16.
   */
  const cel = (name, anchor, at, scale, stands) => {
    if (tall && stands) [anchor, at, scale] = stands
    const [w, h] = SIZE[name]
    return { x: (at[0] - anchor[0] * scale) * u, y: (at[1] - anchor[1] * scale) * u, w: w * scale * u, h: h * scale * u }
  }
  /** Where a point of the cel in this Part is now, in the picture's units. */
  const point = (part, name, p) => {
    const [w, h] = SIZE[name]
    return [(part.x + (p[0] / w) * part.w) / u, (part.y + (p[1] / h) * part.h) / u]
  }
  /** Draws a cel in its Part's box, moved by dx, dy and turned `turn` degrees about its own point `anchor`. by: another picture or a drawing of the same size. */
  const stamp = (part, name, { anchor = [0, 0], dx = 0, dy = 0, turn = 0, by } = {}) => {
    const [w, h] = SIZE[name]
    const [x, y] = point(part, name, anchor)
    g.save()
    g.translate(x + dx, y + dy)
    g.rotate((turn * Math.PI) / 180)
    g.scale(part.w / u / w, part.h / u / h)
    g.drawImage(by ?? art[name], -anchor[0], -anchor[1], w, h)
    g.restore()
  }

  /** The painted place, over the whole picture. zoom about the middle; dx: a slow drift. look: for 9:16, which part of its width is in the middle, 0 to 1. */
  const place = (name, { zoom = 1, dx = 0, dy = 0, look = 0.5 } = {}) => {
    const [vw, vh] = tall ? [720, 1280] : [1280, 720]
    const h = vh
    const w = tall ? (vh * 1672) / 941 : vw
    const left = tall ? clamp(vw / 2 - look * w, vw - w, 0) : 0
    g.save()
    g.translate(vw / 2, vh / 2)
    g.scale(zoom, zoom)
    g.translate(-vw / 2 - dx, -vh / 2 - dy)
    g.drawImage(art[name], left, 0, w, h)
    g.restore()
  }

  /** The soft dark a thing leaves on the ground. */
  const shade = (x, y, rx, ry, a) => {
    g.save()
    g.translate(x, y)
    g.scale(rx + 6, ry + 6)
    const c = g.createRadialGradient(0, 0, 0, 0, 0, 1)
    const hard = clamp(1 - 12 / (ry + 6), 0.05, 0.9)
    c.addColorStop(0, `rgba(31,16,23,${a})`)
    c.addColorStop(hard, `rgba(31,16,23,${a})`)
    c.addColorStop(1, 'rgba(31,16,23,0)')
    g.fillStyle = c
    g.fillRect(-1, -1, 2, 2)
    g.restore()
  }
  /** The same for a flat thing that lies there: its own outline, a little lower. */
  const lies = (part, name, a = 0.24) => {
    g.save()
    g.filter = `brightness(0) blur(${5 * g.getTransform().a}px) opacity(${a})`
    stamp(part, name, { dx: 5, dy: 8 })
    g.restore()
  }

  // ---- gold ----
  const spare = []
  const sheet = (i, w, h) => {
    const c = (spare[i] ??= document.createElement('canvas'))
    ;[c.width, c.height] = [w, h] // also wipes it
    return [c, c.getContext('2d')]
  }
  const disc = (m, x, y, r, soft) => {
    if (r <= 0) return
    const c = m.createRadialGradient(x, y, Math.max(0, r - soft), x, y, r)
    c.addColorStop(0, '#000')
    c.addColorStop(1, 'rgba(0,0,0,0)')
    m.fillStyle = c
    m.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  /**
   * The cel `name`, turned to `metal` from the finger outwards: p 0 to 1. from: where the finger is, far: the longest way
   * there is (pixels of the picture). way: discs [x, y, how far along] when the gold must run along a twig and not through the air.
   * only: a Path2D, when just that part of it turns.
   */
  const gilded = (name, metal, p, { from = [0, 0], far = 400, way, only }) => {
    if (p <= 0) return art[name]
    if (p >= 1 && !only) return art[metal]
    const [w, h] = SIZE[name]
    const [mask, m] = sheet(0, w, h)
    if (way) for (const [x, y, d] of way) disc(m, x, y, Math.min(34, far * p - d + 12), 10)
    else disc(m, ...from, far * p + 9, 18)
    m.globalCompositeOperation = 'source-in'
    m.drawImage(art[metal], 0, 0, w, h)
    const [out, o] = sheet(1, w, h)
    o.drawImage(art[name], 0, 0, w, h)
    if (only) o.clip(only)
    o.drawImage(mask, 0, 0)
    return out
  }
  /** One band of light that runs over a gold cel: k 0 to 1. */
  const glint = (name, k) => {
    if (k <= 0 || k >= 1) return art[name]
    const [w, h] = SIZE[name]
    const [out, o] = sheet(1, w, h)
    o.drawImage(art[name], 0, 0)
    o.globalCompositeOperation = 'source-atop'
    o.transform(1, 0, -0.32, 1, -100 + k * 950, 0)
    const c = o.createLinearGradient(-60, 0, 60, 0)
    for (let i = 0; i <= 12; i++) c.addColorStop(i / 12, `rgba(255,242,182,${0.23 * Math.sin(Math.PI * k) * Math.exp(-(((i * 10 - 60) / 24) ** 2))})`)
    o.fillStyle = c
    o.fillRect(-60, 0, 120, h)
    return out
  }
  /** From the finger along the twig: [x, y, how far]. */
  const TWIG = [[445,64,0],[423,63,22],[444,86,22],[422,85,31],[422,41,32],[465,93,37],[401,64,44],[445,108,44],[423,107,52],[400,42,54],[400,86,54],[466,115,59],[401,108,62],[379,63,66],[444,130,66],[394,20,69],[422,129,74],[378,85,75],[378,40,76],[465,137,81],[379,107,83],[400,130,84],[445,152,88],[373,13,93],[423,151,96],[466,159,103],[444,174,110],[465,181,125],[487,187,140],[470,203,149],[501,204,163],[448,201,168],[484,220,172],[458,222,173],[523,201,182],[514,222,186],[436,220,188],[426,200,191],[536,219,203],[546,199,207],[414,219,210],[404,199,213],[558,218,224],[568,198,229],[402,238,230],[392,218,231],[382,198,236],[585,212,249],[377,176,250],[380,237,251],[588,188,253],[390,257,254],[360,201,256],[605,202,265],[361,225,265],[355,179,270],[368,256,271],[362,158,274],[383,278,277],[609,180,278],[338,200,279],[349,244,285],[361,277,287],[340,162,292],[348,141,297],[330,232,299],[326,179,299],[316,201,300],[342,265,301],[371,297,301],[347,294,308],[326,145,313],[323,253,315],[334,124,320],[312,162,320],[328,282,322],[294,200,323],[349,316,330],[328,306,332],[312,128,335],[309,270,336],[291,171,338],[298,145,341],[282,219,342],[333,102,342],[272,199,345],[309,294,346],[311,106,348],[315,324,352],[287,266,356],[290,124,358],[277,154,359],[260,218,363],[287,289,366],[296,312,366],[257,182,367],[316,84,367],[293,93,368],[261,240,373],[243,199,374],[269,133,375],[295,334,376],[276,107,379],[255,151,382],[274,307,386],[238,221,387],[294,71,390],[235,178,391],[274,81,392],[244,254,394],[273,329,396],[255,116,396],[221,198,397],[241,134,403],[256,94,405],[226,240,406],[216,220,408],[268,351,410],[223,159,411],[262,62,412],[211,178,415],[230,271,416],[199,199,418],[233,113,420],[244,75,424],[212,257,427],[202,237,429],[201,158,433],[228,91,434],[189,179,436],[213,285,438],[177,198,441],[182,227,445],[230,58,446],[190,256,449],[189,139,453],[179,159,455],[214,74,455],[192,278,456],[167,178,459],[199,302,460],[163,215,461],[170,246,465],[153,195,466],[171,268,473],[167,140,475],[201,56,475],[178,295,477],[155,159,479],[141,214,482],[141,176,486],[176,317,488],[149,253,489],[129,195,490],[181,66,491],[157,285,494],[145,139,497],[131,156,504],[156,307,504],[119,175,508],[138,273,508],[113,211,509],[103,191,517],[137,295,518],[127,126,520],[147,328,522],[109,155,526],[93,171,536],[128,316,536],[81,197,537],[106,133,538],[126,338,547],[88,148,550],[71,177,555],[67,155,568],[49,180,576],[45,158,589],[28,173,600]]

  // ---- the told line ----
  /** Where a caption stands: one line, in the middle, low; 9:16 has it higher, free of every app's buttons. */
  const told = () => (tall ? { x: 48 * u, y: 1056 * u, w: 624 * u, h: 64 * u, size: 37 * u } : { x: 160 * u, y: 628 * u, w: 960 * u, h: 48 * u, size: 34 * u })
  const caption = (p) => {
    const [vw, vh] = tall ? [720, 1280] : [1280, 720]
    const deep = tall ? 360 : 185
    const c = g.createLinearGradient(0, vh - deep, 0, vh)
    c.addColorStop(0, 'rgba(0,0,0,0)')
    c.addColorStop(1, 'rgba(0,0,0,0.745)')
    g.fillStyle = c
    g.fillRect(0, vh - deep, vw, deep)
    g.save()
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineJoin = 'round'
    let size = p.size / u
    g.font = `${size}px "Golden Touch"`
    const lines = p.text.split('\n')
    const wide = Math.max(...lines.map((l) => g.measureText(l).width))
    if (wide > p.w / u) g.font = `${(size *= p.w / u / wide)}px "Golden Touch"` // longer words: smaller, never cut off
    lines.forEach((l, i) => {
      const [x, y] = [(p.x + p.w / 2) / u, (p.y + p.h / 2) / u + (i - (lines.length - 1) / 2) * size * 1.25]
      g.strokeStyle = '#181a1c'
      g.lineWidth = size * 0.1
      g.strokeText(l, x, y)
      g.fillStyle = p.color
      g.fillText(l, x, y)
    })
    g.restore()
  }
  return { clamp, mix, ease, load, page, cel, point, stamp, place, shade, lies, gilded, glint, told, TWIG, art, SIZE }
})()
