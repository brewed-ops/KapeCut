// The one file a Scene of this Style talks to. It reads film.js (what the film is made of), knows the times, and puts the rest together:
// worlds.js draws the film, editor.js the build of it, room.js the laptop both are on. Load it last, after film.js.
//
//   motion.page()
//   window.TOTAL = motion.seconds('open')
//   window.ready = motion.ready('open')
//   window.renderAt = kcParts(motion.parts('open'), motion.film('open'))
//
// The film counts in Frames of 1/60 s: 1 to 630 the build, 631 to 960 the opening, 960 to 1276 the four worlds, 1276 to 1608 the end.
// A film without the machine leaves out 782 to 898, one without the shelf 1276 to 1410.
const motion = (() => {
  const here = document.currentScript.src
  const near = (path) => new URL(path, here).href
  const LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2190-2193, U+21B5, U+2212, U+2215, U+FEFF, U+FFFD'
  const MORE = 'U+0100-0130, U+0132-0151, U+0154-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF'
  const faces = [['Reel Sans', 'geist-latin', '100 900', LATIN], ['Reel Sans', 'geist-latin-ext', '100 900', MORE], ['Reel Mono', 'geist-mono-latin', '100 900'], ['Reel Round', 'poppins-semibold', '600'], ['Reel Heavy', 'archivo-black-latin', '400', LATIN], ['Reel Heavy', 'archivo-black-latin-ext', '400', MORE]]
    .map(([name, file, weight, unicodeRange]) => new FontFace(name, `url("${near(`fonts/${file}.woff2`)}")`, { weight, ...(unicodeRange && { unicodeRange }) }))
  faces.forEach((f) => document.fonts.add(f))
  const { clamp, mix, ss, keys } = worlds
  const { canvas } = shapes

  // ---- what the film is made of ----
  const given = window.FILM
  const film = {
    build: 10.5, hold: 0, cat: true, ...given,
    friend: given.friend ?? null, figure: given.figure ?? null,
    skipParts: !given.parts, skipShelf: !given.shelf,
    words: given.words.map((w) => ({ ...w })),
    items: given.items.map((i) => ({ ...i })),
    logo: { mark: given.logo.mark ?? null, name: given.logo.name.map((p) => ({ ...p })) },
    room: given.room ? { wall: '#6b3f04', light: ['#a52c78', '#7a3cb0', '#2f92d4'], lamp: '#f2b807', ...given.room } : null, // null: the picture of one
  }
  const VIDEO = film.video ? { from: 0, ...film.video } : null
  const BUILD = Math.round(clamp(film.build, 3.6, 14) * 60)
  /** The Scenes: the film's Frames in each, in pieces. */
  const PLAN = {
    build: [[1, BUILD + 1]],
    open: film.skipParts ? [[631, 782], [898, 960]] : [[631, 960]],
    worlds: [[960, 1276]],
    end: [[film.skipShelf ? 1410 : 1276, 1608 + Math.round(clamp(film.hold, -0.8, 6) * 60)]],
  }
  const frames = (name) => PLAN[name].reduce((s, [a, b]) => s + b - a, 0)
  const seconds = (name) => (name === 'video' ? VIDEO.seconds : Math.round((frames(name) / 60) * 1000) / 1000)
  /** The Frame of the film n Frames into a Scene. */
  const frameAt = (name, n) => {
    for (const [a, b] of PLAN[name]) { if (n < b - a) return a + n; n -= b - a }
    return PLAN[name].at(-1)[1] - 0.01 + n
  }
  /** How many Frames into the Scene a Frame of the film comes; null when it is not in there. */
  const whenIs = (name, f) => {
    let n = 0
    for (const [a, b] of PLAN[name]) { if (f >= a && f < b) return n + f - a; n += b - a }
    return null
  }
  const FULL = ['open', 'worlds', 'end']

  // ---- the page ----
  let main, W, H, scale, view, k
  const page = () => {
    const c = document.getElementById('c')
    ;[W, H] = [c.width, c.height]
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    main = c.getContext('2d')
    // the room is 1080 wide; a lower picture sees less of its wall and desk, a wider one more of both sides
    k = Math.min(W, H) / 1080 / (H / W > 1.6 ? 1 : 1.16)
    const high = H / k
    view = [540 - W / k / 2, Math.max(0, 830 - high / 2), W / k, high]
    return { g: main, W, H }
  }
  const put = (x, y) => [(x - view[0]) * k, (y - view[1]) * k]

  // ---- the user's edits in the other Scenes ----
  // The title is one title, though it is a Part of every Scene, and the build shows the words of the Scenes that follow.
  const FILES = { build: 'scene-1.html', open: 'scene-2.html', worlds: 'scene-3.html', end: 'scene-4.html', ...film.files }
  const editsOf = (name) => {
    try {
      return top.kapecutEdits?.(new URL(FILES[name], location.href).href)?.edits ?? {}
    } catch {
      return {}
    }
  }

  // ---- Parts ----
  const WORDS = [[965, 1066], [1058, 1153], [1147, 1253], [1228, 1276]] // from and to of each word
  const SPOTS = [[23, 36, 33, 30], [60, 26, 37, 38], [8, 24, 76, 50], [12, 17, 42, 22]] // of the laptop's screen, %
  const NAMES = [[1276, 1311], [1311, 1336], [1336, 1355], [1355, 1376], [1376, 1395]] // and of each name on the shelf
  const onScreen = ([x, y, w, h]) => { const [px, py] = put(-60 + x * 11.4, 612 + y * 6.42); return { x: Math.round(px), y: Math.round(py), w: Math.round(w * 11.4 * k), h: Math.round(h * 6.42 * k) } }
  const titles = (name) => {
    const tall = H / W > 1.6
    const [cx, wide] = tall ? [490 * (W / 1080), 800 * (W / 1080)] : [W / 2, Math.min(W * 0.86, 900 * k)]
    const y = (v) => Math.round(put(0, v)[1])
    const from = name === 'build' ? Math.min(4.33, seconds('build') * 0.42) : 0
    const own = [
      { id: 'title', lane: 'type', text: film.title, from: 0, x: Math.round(cx - wide / 2), y: y(318), w: Math.round(wide), h: Math.round(116 * k), size: Math.round(112 * k), color: '#e9e6e1' },
      { id: 'second', lane: 'type', text: film.second, from, x: Math.round(cx - wide / 2), y: y(456), w: Math.round(wide), h: Math.round(56 * k), size: Math.round(36 * k), color: '#e9e6e1', ease: 'pop' },
    ].filter((p) => p.text)
    if (name === 'build') return own
    // what was changed by hand in the first Scene holds for all of them
    const edits = editsOf('build')
    return own.map((p) => { const { from: _, to: __, ease: ___, ...rest } = edits[p.id] ?? {}; return { ...p, ...rest } })
  }
  const parts = (name) => {
    const at = (f) => { const n = whenIs(name, f); return n === null ? undefined : Math.round((n / 60) * 1000) / 1000 }
    const list = titles(name)
    if (name === 'build') {
      list.push({ id: 'hand', lane: 'layout', label: 'the hand', from: 0, to: 1.55 }, { id: 'crew', lane: 'layout', label: 'the Crew builds', from: 1.5, to: seconds('build') })
      if (film.cat) list.push({ id: 'cat', lane: 'layout', label: 'the cat', from: 0, to: 4.1 })
    }
    if (name === 'open') list.push({ id: 'burst', lane: 'layout', label: `${film.product.label || 'product'} in a storm`, from: 0, to: at(716) }, { id: 'hill', lane: 'layout', label: 'on the hill', from: at(713), to: at(781) })
    if (name === 'open' && !film.skipParts) list.push({ id: 'parts', lane: 'layout', label: 'parts float', from: at(782), to: at(897) })
    if (name === 'open') list.push({ id: 'doors', lane: 'light', label: 'four doors', from: at(898) })
    if (name === 'worlds') film.words.forEach((w, i) => w.text && list.push({ id: `word-${i + 1}`, lane: 'type', text: w.text, from: at(WORDS[i][0]), to: at(Math.min(WORDS[i][1], 1275.9)), ...onScreen(SPOTS[i]), size: Math.round(130 * k), color: w.color, ease: 'settle' }))
    if (name === 'end' && !film.skipShelf) film.items.slice(0, 5).forEach((v, i) => v.name && list.push({ id: `name-${i + 1}`, lane: 'type', text: v.name, from: at(NAMES[i][0]), to: at(NAMES[i][1]), ...onScreen([6, 64, 60, 16]), size: Math.round(66 * k), color: '#fff3df', ease: 'settle' }))
    if (name === 'end' && film.logo.name.some((p) => p.text)) list.push({ id: 'name', lane: 'type', text: film.logo.name.map((p) => p.text).join(''), from: at(1475), ...onScreen(film.logo.mark ? [30, 62, 42, 14] : [22, 40, 58, 20]), size: Math.round(76 * k), color: film.logo.name[0].color, ease: 'settle' })
    return list.map((p) => (p.lane === 'type' ? { ...p, turn: p.turn ?? 0, opacity: p.opacity ?? 1 } : p))
  }
  /** Puts Parts, as they are now or as edits of another Scene, into the film. all: the Parts as they were made. */
  const take = (all, now) => {
    for (const p of all) {
      const e = now[p.id]
      const n = Number(p.id.split('-')[1]) - 1
      const thing = p.id.startsWith('word-') ? film.words[n] : p.id.startsWith('name-') ? film.items[n] : p.id === 'name' ? film.logo : null
      if (!e || !thing) continue
      const v = { ...p, ...e }
      const num = (key, or) => (typeof v[key] === 'number' ? v[key] : or)
      // hand: what the user moved, in % of the laptop's screen, times, and degrees
      thing.hand = {
        dx: ((num('x', p.x) - p.x) / k / 1140) * 100, dy: ((num('y', p.y) - p.y) / k / 642) * 100, k: num('size', p.size) / p.size, turn: num('turn', 0), opacity: num('opacity', 1),
        on: e.on, late: (num('from', p.from) - p.from) * 60, grow: e.enter && v.ease !== p.ease ? e.enter(0.5) : 1,
      }
      const text = v.text.replace(/\s+/g, ' ')
      if (p.id === 'name') film.logo.name = text === p.text && v.color === p.color ? given.logo.name : [{ text, color: v.color }]
      else if (p.id.startsWith('word-')) Object.assign(thing, { text, color: v.color })
      else Object.assign(thing, { name: text, nameColor: v.color })
    }
  }

  // ---- getting ready ----
  const image = async (path) => {
    const i = new Image()
    i.src = path
    await i.decode().catch(() => { throw new Error(`film.js: the picture "${path}" cannot be opened`) })
    return i
  }
  let clip
  // The canvases of one size of the laptop's screen. The full size is for every still and the Export, a smaller one for playing in the app.
  const sizeOf = (share) => {
    const w = Math.max(320, Math.round((1120 * k * scale * share) / 32) * 32) // the laptop's screen is a little wider than the picture
    const [screen, over] = [canvas(w, (w * 9) / 16), canvas(w, (w * 9) / 16)]
    const small = canvas(screen.width / 4, screen.height / 4)
    return { w, share, screen, over, small, soft: small.getContext('2d') }
  }
  let best, quick, on // on: the one in use
  let still = false // the picture that stays after playing is being drawn
  const use = (s) => { on = s; worlds.size(s.w) }
  /**
   * Whether t is a moment the app asks for only while it plays: between two Frames. A still asks for whole Frames (or halves, in a Strip
   * at another speed). The Export asks for any, and the app says that it is one: it always gets the full picture.
   */
  const exporting = () => { try { return top.document.body.hasAttribute('data-exporting') } catch { return false } }
  const playing = (t) => quick && !still && !exporting() && Math.abs(t * 120 - Math.round(t * 120)) > 0.06
  const slug = (t) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'scene'
  /** The pieces of the film as the editor shows them: file, from and to in the film's own time, and the Frame of its small picture. */
  const cuts = () => {
    if (VIDEO) return Array.from({ length: 8 }, (_, i) => ({ file: `shot-${i + 1}.html`, a: (i / 8) * VIDEO.seconds, b: ((i + 1) / 8) * VIDEO.seconds, still: ((i + 0.5) / 8) * VIDEO.seconds, layout: `shot ${i + 1}`, camera: i % 3 ? '' : 'push in', light: i % 2 ? 'grade' : '' }))
    const w = film.words.map((v) => v.text || 'world')
    const all = [
      [631, 718, 655, 'opening', `${film.bits.thing.path ? 'bits' : film.bits.thing} storm`, film.product.label, 'push in', 'first sweep'],
      [718, 782, 765, 'hill', 'on the hill', film.product.label, '', 'ring sweep'],
      [782, 898, 822, 'parts', 'parts float', '', 'pull back', 'lamps in turn'],
      [898, 960, 930, 'doors', 'four doors', '', 'into the first', 'button rings'],
      [960, 1056, 1010, slug(w[0]), film.worlds[0].place, w[0], '', 'morning sun'],
      [1056, 1150, 1100, slug(w[1]), film.worlds[1].place, w[1], 'track right', ''],
      [1150, 1232, 1180, slug(w[2]), film.worlds[2].place, w[2], '', 'light cross'],
      [1232, film.skipShelf ? 1440 : 1290, 1262, slug(w[3]), film.worlds[3].place, w[3], '', 'warm lamps'],
      [1290, 1424, 1340, 'shelf', 'the shelf', 'five names', 'step right', 'cup rings'.replace('cup', 'door')],
      [1424, 1608, 1560, slug(film.logo.name.map((p) => p.text).join('') || 'logo'), 'doors meet', film.logo.name.map((p) => p.text).join(''), '', 'four lines'],
    ].filter(([a]) => !(film.skipParts && a === 782) && !(film.skipShelf && a === 1290))
    let t = 0
    const seen = new Map()
    return all.map(([a, b, still, file, layout, type, camera, light]) => {
      const n = seen.get(file) ?? 0
      seen.set(file, n + 1)
      const long = (b - a - (film.skipShelf && a === 1232 ? 134 : 0)) / 60
      const p = { file: `${file}${n ? `-${n + 1}` : ''}.html`, a: t, b: t + long, still, from: a, to: b, layout, type, camera, light }
      t += long
      return p
    })
  }
  const code = () => {
    const [b, p] = [film.bits.thing.path ? 'bit' : film.bits.thing, film.product]
    if (VIDEO) return ['// your film, cut on its own beats', "import { shot, light } from './film.js'", '', 'const all = shot.list()', 'for (const s of all) {', '  s.trim(s.first, s.last)', '  light.sweep(s, 0.4)', '}', '', 'export const frame = (t) => {', '  const s = all.at(t)', '  return s.draw(t - s.from)', '}']
    return [`// opening: everything flies out of the editor`, `import { world, ${/^[a-z]+$/.test(b) ? b : 'bit'}, product } from './things.js'`, '', `const w = world({ key: '${film.open.sun}' })`, `const it = product('${p.label || 'it'}', 1.62)`, 'for (let i = 0; i < 420; i++)', `  w.add(${/^[a-z]+$/.test(b) ? b : 'bit'}(i, spread(i)))`, '', 'export const frame = (t) => {', '  it.turn(-0.9, 0, out3(t / 24))', '  w.bits.fly(out3(t / 26))', `  w.light.sweep('${film.doors[0].name || 'first'}', t)`, '  return w.shoot(camera(t))', '}']
  }
  let kept = new Map() // pictures of the film for the editor
  const drawVideo = async (g, t, w, h) => {
    const v = await clip.frameAt(VIDEO.from + t)
    const [vw, vh] = [clip.width, clip.height]
    const [a, b] = [Math.max(w / vw, h / vh), Math.min(w / vw, h / vh)]
    const lay = (s) => g.drawImage(v, (w - vw * s) / 2, (h - vh * s) / 2, vw * s, vh * s)
    g.save()
    if (a / b < 1.35) lay(a) // near enough to the laptop's 16:9: it fills the screen
    else { g.filter = `blur(${w / 40}px) brightness(.45)`; lay(a * 1.1); g.filter = 'none'; lay(b) }
    g.restore()
  }
  /** Draws the pictures of the film that the editor asks for, before it draws. */
  const fetch = async (list, wide) => {
    for (const n of list) {
      const key = `${n} ${wide}`
      const had = kept.get(key)
      if (had) { kept.delete(key); kept.set(key, had); continue } // the newest again: the oldest goes first, never one this Frame needs
      const c = canvas(wide, (wide * 9) / 16)
      const g = c.getContext('2d')
      if (VIDEO) await drawVideo(g, n, c.width, c.height)
      else { worlds.size(c.width); worlds.draw(g, n) }
      kept.set(key, c)
      if (kept.size > 6) kept.delete(kept.keys().next().value)
    }
    worlds.size(on.w)
  }
  const ready = async (name) => {
    const files = [...new Set([...Object.values(film.figure ?? {}), ...(typeof film.friend === 'string' ? [film.friend] : Object.values(film.friend ?? {})), typeof film.logo.mark === 'string' ? film.logo.mark : null, ...[film.product, film.bits, ...film.items].map((v) => v?.thing).filter((t) => typeof t === 'string' && /\.(png|webp|jpe?g|svg)$/i.test(t))].filter(Boolean))]
    const [pictures, base, hover, press, cat, wall] = await Promise.all([VIDEO ? [] : Promise.all(files.map(image)), name === 'build' ? image(near('room/editor.webp')) : null, image(near('room/hand-hover.webp')), image(near('room/hand-press.webp')), image(near('room/cat.webp')), film.room ? null : image(near('room/wall.webp')), ...faces.map((f) => f.load())])
    if (VIDEO) {
      if (typeof kcVideo === 'undefined') throw new Error('film.js has a video: load /kc-video.js before motion.js in this Scene')
      clip = kcVideo(VIDEO.src)
      await clip.ready
      if (VIDEO.from + VIDEO.seconds > clip.duration + 0.05) throw new Error(`film.js: the video is ${clip.duration.toFixed(2)} s long, less than from + seconds`)
    }
    best = sizeOf(1)
    if (top !== window && !new URLSearchParams(location.search).has('scale')) quick = sizeOf(QUICK)
    use(best)
    const R = await worlds.boot(film, files.map((f, i) => [f, pictures[i]]), Math.max(best.w, main.canvas.width), Math.max(best.screen.height, main.canvas.height))
    room.boot(R, film.room, { hover, press, cat, wall })
    if (name === 'build') {
      for (const n of ['worlds', 'end']) take(parts(n), editsOf(n))
      const pieces = cuts()
      const total = pieces.at(-1).b
      const at = (v) => (VIDEO ? v * (total - 0.05) : ((p) => p.from + ((v * total - p.a) / (p.b - p.a)) * (p.to - p.from))(pieces.find((p) => v * total < p.b) ?? pieces.at(-1)))
      const lanes = pieces.flatMap((p) => { const l = p.b - p.a; return [[1, p.layout, p.a, p.b - l * 0.06], [2, p.type, p.a + l * 0.07, p.b - l * 0.06], [3, p.camera, p.a + l * 0.05, p.a + l * 0.72], [4, p.light, p.a + l * 0.09, p.a + l * 0.66]].filter((c) => c[1]) })
      const find = (n) => pieces[Math.min(n, pieces.length - 1)]
      const seen = [0.06, 0.12, 0.3, 0.36, 0.48, 0.6, 0.64, 0.7, 0.78, 0.86].map(at)
      if (!VIDEO) await worlds.warm(best.over.getContext('2d'), [...pieces.map((p) => p.still), ...seen])
      for (const p of pieces) { await fetch([p.still], 320); p.still = kept.get(`${p.still} 320`) }
      kept = new Map()
      editor.boot({ name: film.name, seconds: total, pieces, clips: lanes, code: code(), doors: film.doors, at, marks: [[pieces[0].file, 0], [find(4).file, find(4).a], [find(pieces.length - 1).file, find(pieces.length - 1).a]].map(([t, s]) => [t.replace('.html', ''), s]) }, base, BUILD)
      for (const v of seen) await fetch([v], Math.ceil((899 * worlds.q) / 16) * 16)
      kept = new Map()
      for (const t of [0.2, 3, 6]) await film_(name)(Math.min(t, seconds(name) - 0.1), null)
    } else if (name !== 'video') {
      // every world is built and its light worked out now, so that no Frame has to wait for it
      take(parts(name), Object.fromEntries(parts(name).map((p) => [p.id, { ...p, on: true }])))
      if (name !== 'worlds') take(parts('worlds'), editsOf('worlds'))
      const g = best.screen.getContext('2d')
      const list = { open: [650, 716, 760, 800, 890, 905, 950], worlds: [980, 1052, 1100, 1150, 1210, 1235, 1262], end: [1300, 1340, 1365, 1385, 1400, 1430, 1450, 1500] }[name].filter((f) => whenIs(name, f) !== null)
      await worlds.warm(g, list)
      for (const f of list) worlds.draw(g, f)
    }
    await new Promise((r) => requestAnimationFrame(() => r()))
  }

  // ---- words over the room ----
  /** One line: *bold*, [in a pill], the rest lighter. As large as the Part says, smaller only when it would not fit. */
  const line = (g, p, bold, light, track) => {
    const bits = p.text.replace(/\s*\n\s*/g, ' ').split(/(\*[^*]+\*|\[[^\]]+\])/).filter(Boolean).map((t) => (/^\*.*\*$/.test(t) ? { t: t.slice(1, -1), w: bold } : /^\[.*\]$/.test(t) ? { t: t.slice(1, -1), w: 700, pill: true } : { t, w: light }))
    const measure = (size) => {
      let x = 0
      for (const b of bits) {
        g.font = `${b.w} ${size}px 'Reel Sans'`
        g.letterSpacing = `${b.pill ? 0 : track * size}px`
        b.x = x
        b.wide = g.measureText(b.t).width
        x += b.wide + (b.pill ? size * 1.3 : 0)
      }
      return x
    }
    let size = p.size
    const wide = measure(size)
    if (wide > p.w) size *= p.w / wide
    const all = measure(size)
    const y = p.y + p.h / 2 + size * 0.355
    const x = p.x + (p.w - all) / 2
    for (const b of bits) {
      g.font = `${b.w} ${size}px 'Reel Sans'`
      g.letterSpacing = `${b.pill ? 0 : track * size}px`
      if (b.pill) {
        g.save()
        g.shadowColor = 'transparent'
        g.beginPath()
        g.roundRect(x + b.x + size * 0.08, y - size * 1.13, b.wide + size * 1.14, size * 1.56, size * 0.8)
        g.fillStyle = 'rgba(255,255,255,.17)'
        g.fill()
        g.strokeStyle = 'rgba(255,255,255,.22)'
        g.lineWidth = size * 0.04
        g.stroke()
        g.restore()
      }
      g.fillStyle = p.color
      g.fillText(b.t, x + b.x + (b.pill ? size * 0.65 : 0), y)
    }
  }
  const POP = [[0, 0.74], [2, 0.78], [6, 0.91], [10, 0.985], [14, 1.02], [18, 1.018], [24, 1.004], [30, 1]]
  const words = (g, p, t, first) => {
    if (!p?.on) return
    const s = (t - p.from) * 60
    const pops = !first && p.from > 0
    const size = pops ? (p.ease === 'pop' ? keys(s, ...POP) : mix(0.74, 1, p.enter(0.5))) : 1
    const [cx, cy] = [p.x + p.w / 2, p.y + p.h / 2]
    g.save()
    g.globalAlpha = 0.95 * (pops ? ss(-1, 8, s) : 1) * (p.opacity ?? 1) * (p.to < window.TOTAL - 0.02 ? p.leave(0.2) : 1)
    g.translate(cx, cy)
    g.rotate(((p.turn ?? 0) * Math.PI) / 180)
    g.scale(size, size)
    g.translate(-cx, -cy)
    g.shadowColor = 'rgba(0,0,0,.6)'
    g.shadowBlur = p.size * 0.16 * scale
    g.shadowOffsetY = p.size * 0.03 * scale
    line(g, p, 700, first ? 500 : 600, first ? -0.041 : -0.02)
    g.restore()
  }

  // ---- a Frame ----
  // Where the film goes so fast that a Frame of it is a blur: from, to, and how many drawings make that blur. Measured: with fewer the edges
  // show, with more nothing changes. Elsewhere one drawing is enough, so most of the film costs a third of what it would.
  const FAST = [[630, 641, 4], [640, 647, 3], [674, 681, 4], [680, 685, 3], [694, 697, 3], [696, 699, 4], [698, 701, 3], [714, 717, 3], [716, 721, 4], [720, 725, 3], [736, 741, 3], [782, 785, 3], [784, 789, 4], [788, 821, 3], [840, 843, 3], [844, 847, 3], [846, 865, 4], [864, 887, 3], [896, 913, 3], [944, 947, 3], [946, 961, 4], [960, 979, 3], [1044, 1051, 3], [1050, 1057, 4], [1056, 1063, 3], [1064, 1091, 3], [1110, 1113, 3], [1134, 1137, 3], [1146, 1159, 3], [1206, 1209, 3], [1210, 1221, 3], [1228, 1239, 4], [1238, 1245, 3], [1266, 1269, 4], [1268, 1277, 3], [1280, 1287, 3], [1306, 1321, 3], [1330, 1339, 3], [1338, 1341, 4], [1340, 1347, 3], [1350, 1353, 3], [1352, 1359, 4], [1372, 1387, 3], [1390, 1393, 3], [1392, 1399, 4], [1398, 1401, 3], [1410, 1429, 3], [1474, 1483, 3], [1484, 1493, 3], [1494, 1497, 3], [1496, 1503, 4], [1502, 1513, 3], [1514, 1529, 3], [1532, 1539, 3]]
  const SHUTTER = 0.55 // of a Frame
  const [QUICK, BLUR, CREW] = [0.6, 2, 3] // while playing: the share of the size, and the most drawings in a Frame of the film and of the Crew
  const full = (name, n) => {
    const f = frameAt(name, n)
    const { screen, over, small, soft } = on
    const g = screen.getContext('2d')
    const o = over.getContext('2d')
    const many = Math.min(on.share < 1 ? BLUR : 9, FAST.find(([a, b]) => f >= a && f < b)?.[2] ?? 1)
    for (let i = 0; i < many; i++) {
      const d = many > 1 ? (i / (many - 1) - 0.5) * SHUTTER : 0
      const low = PLAN[name][0][0]
      worlds.draw(many > 1 ? o : g, Math.max(low, frameAt(name, Math.max(0, n + d))), i > 0)
      if (many === 1) break
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.globalAlpha = 1 / (i + 1)
      g.drawImage(over, 0, 0)
      g.globalAlpha = 1
    }
    // a soft light from everything bright
    g.setTransform(1, 0, 0, 1, 0, 0)
    soft.reset()
    soft.filter = `blur(${7 * worlds.q}px) brightness(.9)`
    soft.drawImage(screen, 0, 0, small.width, small.height)
    g.globalAlpha = 0.14
    g.globalCompositeOperation = 'screen'
    g.drawImage(small, 0, 0, screen.width, screen.height)
    g.globalAlpha = 1
    g.globalCompositeOperation = 'source-over'
    return f
  }
  const film_ = (name) => async (t, now) => {
    const n = t * 60
    let [f, c] = [0, 0]
    let [cat, hand] = [film.cat, true]
    use(playing(t) ? quick : best)
    const { screen } = on
    if (name === 'build') {
      f = 1 + n
      c = 1 + (n * 629) / BUILD
      if (now) (hand = now.hand.on), (cat = film.cat && now.cat.on)
      const wide = Math.ceil((899 * worlds.q) / 16) * 16
      await fetch(editor.needs(f), wide)
      editor.draw(screen.getContext('2d'), f, (v) => kept.get(`${v} ${wide}`), on.share < 1 ? CREW : 7)
    } else if (name === 'video') {
      f = 700
      c = 631 + n
      const g = screen.getContext('2d')
      g.reset()
      g.fillRect(0, 0, screen.width, screen.height)
      await drawVideo(g, t, screen.width, screen.height)
    } else {
      if (now) take(made[name] ??= parts(name), now)
      f = full(name, n)
      c = 631 + n + FULL.slice(0, FULL.indexOf(name)).reduce((s, v) => s + frames(v), 0)
    }
    main.setTransform(1, 0, 0, 1, 0, 0)
    room.draw(main, main.canvas.width, main.canvas.height, { view, screen, f: name === 'build' ? Math.min(f, 630) : f, c, cat: cat && name === 'build', hand: hand && (name !== 'video'), share: on.share })
    if (!now) return
    main.setTransform(scale, 0, 0, scale, 0, 0)
    words(main, now.title, t, true)
    words(main, now.second, t, name !== 'build')
  }
  const made = {}
  const LATEST = {}
  /** What renderAt does in a Scene. Frames are drawn one after the other: a video is asked for one picture at a time. */
  const draws = (name) => (t, now) => {
    const draw = () => (LATEST.done = (LATEST.done ?? Promise.resolve()).catch(() => {}).then(() => film_(name)(t, now)))
    clearTimeout(LATEST.stood)
    const done = draw()
    // it stopped between two Frames: the picture that stays is a good one
    if (playing(t)) LATEST.stood = setTimeout(() => { still = true; draw().finally(() => (still = false)) }, 150)
    return done
  }

  /** The beats that want a sound, as { name, t }. */
  const events = (name) => {
    if (name === 'video') return []
    if (name === 'build') return [{ name: 'key pressed', t: 1.3 }, { name: 'Crew starts', t: 1.55 }, { name: 'rush', t: seconds('build') - 0.7 }]
    return [[631, 'big hit'], [675, 'hit'], [694, 'hit'], [716, 'whoosh'], [782, 'hit'], [822, 'tick'], [846, 'tick'], [878, 'rise'], [904, 'whoosh'], [946, 'into the door'], [968, 'word'], [1040, 'whoosh'], [1062, 'word'], [1130, 'rise'], [1147, 'big hit'], [1200, 'tick'], [1226, 'tiles'], [1242, 'word'], [1306, 'step'], [1330, 'step'], [1350, 'step'], [1371, 'step'], [1390, 'step'], [1420, 'whoosh'], [1474, 'big hit'], [1580, 'key pressed']]
      .map(([f, n]) => ({ name: n, t: whenIs(name, f) })).filter((e) => e.t !== null).map((e) => ({ ...e, t: Math.round((e.t / 60) * 1000) / 1000 }))
  }
  return { page, seconds, ready, parts, film: draws, events }
})()
