// The Parts of a Scene, with the user's hand edits laid over them (ADR 0015). Copy this file into the Project as it is and
// never change it: KapeCut always runs its own copy.
//
//   window.TOTAL = 3
//   window.renderAt = kcParts(
//     [{ id: 'title', lane: 'type', text: 'Hello', from: 0.2, to: 2.9, x: 100, y: 800, w: 880, h: 160, size: 130, color: '#fff', ease: 'pop' }],
//     (t, { title }) => { ... draw the Frame at t, everything about the title taken from title ... },
//   )
//
// Each Part the drawing gets has the values above as they are now, and: on (is t inside from and to), enter(s) (0 to 1, its
// way in over s seconds by its ease) and leave(s) (1 to 0, over the last s seconds before to). window.PARTS is made here.
//
// The user may give a place, a size, a turn or an opacity points over time; the drawing gets the number it is at t.
//
// KapeCut adds the captions of what is said in the user's clips (captions.mjs) as Parts of their own and draws them here, over the Scene.
//
// One file for all who need the rules: a Scene loads it as a classic script, KapeCut and check-scenes.mjs import it. So it
// has no import or export and touches the page only inside kcParts.
globalThis.kcParts ??= (() => {
  /** How far a Part has come (1: at its place) when it is p of the way in, 0 to 1. The names are PART_EASES in read-parts.mjs. */
  const EASES = {
    spring: (p) => 1 - Math.exp(-6 * p) * Math.cos(8 * p),
    pop: (p) => 1 - Math.exp(-7 * p) * Math.cos(11 * p),
    settle: (p) => 1 - Math.exp(-6.5 * p) * (1 + 3 * p),
    calm: (p) => 1 - (1 - p) ** 3,
  }
  /** How a value gets to one of its points from the one before. */
  const POINT_EASES = { even: (p) => p, smooth: (p) => p * p * (3 - 2 * p), ...EASES }
  /** The values that may have points over time, and the least and the most each can be. turn: degrees clockwise. */
  const POINTED = { x: [-20000, 20000], y: [-20000, 20000], w: [1, 20000], h: [1, 20000], size: [1, 20000], turn: [-3600, 3600], opacity: [0, 1] }
  const MAX_POINTS = 200 // of one value
  const MAX_FILE = 2 ** 20 // characters of edits.json
  const MAX_TEXT = 500
  const MAX_LISTED = 200 // problems and lost edits
  const BOX = ['x', 'y', 'w', 'h']

  const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
  const number = (min, max) => [(v) => typeof v === 'number' && v >= min && v <= max, `a number from ${min} to ${max}`]
  /** Such a number, or { points: [[t, number, ease], ...] }: t in seconds from the Part's own from, in order; ease may be left out. */
  const pointed = ([min, max]) => {
    const [test, needs] = number(min, max)
    const [isTime] = number(-3600, 3600)
    const isEase = (e) => e === undefined || (typeof e === 'string' && Object.hasOwn(POINT_EASES, e))
    const isPoint = (p, before) => Array.isArray(p) && (p.length === 2 || p.length === 3) && isTime(p[0]) && !(before && p[0] <= before[0]) && test(p[1]) && isEase(p[2])
    const isPoints = (v) => isObject(v) && Object.keys(v).length === 1 && Array.isArray(v.points) && v.points.length > 0 && v.points.length <= MAX_POINTS && v.points.every((p, i) => isPoint(p, v.points[i - 1]))
    return [(v) => test(v) || isPoints(v), `${needs}, or 1 to ${MAX_POINTS} points in order of time`]
  }
  /** What a Part's value may be, by name: the test, and what to say when it fails. An edit of any other name is skipped. */
  const VALUES = new Map([
    ['from', number(0, 36000)],
    ['to', number(0, 36000)],
    ...Object.entries(POINTED).map(([name, range]) => [name, pointed(range)]),
    // No control characters but a new line, and none that turn the reading direction.
    ['text', [(v) => typeof v === 'string' && v.length <= MAX_TEXT && !/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(v), `plain text, at most ${MAX_TEXT} characters`]],
    ['color', [(v) => typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v), 'a hex colour, like #f0a726']],
    ['ease', [(v) => typeof v === 'string' && Object.hasOwn(EASES, v), `one of ${Object.keys(EASES).join(', ')}`]],
    // Which piece of a clip or photo its box shows (ADR 0031): how far into it, where from its middle to an edge, and mirrored.
    ['zoom', number(1, 10)],
    ['panx', number(-1, 1)],
    ['pany', number(-1, 1)],
    ['flip', [(v) => ['', 'x', 'y', 'xy'].includes(v), "'', 'x', 'y' or 'xy'"]],
  ])
  // What KapeCut draws itself over the whole film (ADR 0031): words, pictures, clips and shapes, each a Part with a `kind`. All of a look is in its values,
  // so any of them can be changed by hand or by an AI. Lengths are in pixels of the film, or a part of the letters' size.
  const KINDS = ['words', 'picture', 'clip', 'shape']
  const FORMS = ['plain', 'head', 'rows', 'box', 'mark', 'name', 'tag', 'list', 'step', 'bubble', 'card', 'count']
  const SHAPES = ['box', 'circle', 'line', 'arrow', 'tick', 'bar']
  const WAYS = ['none', 'fade', 'pop', 'up', 'side', 'typed', 'words', 'blur']
  const oneOf = (list) => [(v) => list.includes(v), `one of ${list.join(', ')}`]
  const isHex = VALUES.get('color')[0]
  const hexOrNone = [(v) => v === '' || isHex(v), "a hex colour, like #f0a726, or '' for none"]
  /** The values only a Part with a `kind` has: a Scene may use these names for things of its own. */
  const STYLE = new Map([
    ['font', [(v) => typeof v === 'string' && /^[\p{L}\p{N} ,'"_-]{1,120}$/u.test(v), 'the name of a font']],
    ['weight', number(100, 900)],
    ['caps', [(v) => typeof v === 'boolean', 'true or false']],
    ['align', oneOf(['left', 'center', 'right'])],
    ['form', oneOf(FORMS)],
    ['shape', oneOf(SHAPES)],
    ['ground', hexOrNone],
    ['accent', VALUES.get('color')],
    ['edge', hexOrNone],
    ['edgew', number(0, 0.4)],
    ['shadow', number(0, 1)],
    ['round', number(0, 1)],
    ['in', oneOf(WAYS)],
    ['out', oneOf(WAYS)],
    ['inlen', number(0, 10)],
    ['outlen', number(0, 10)],
    ['start', number(0, 36000)], // seconds into a clip at its from: a trim of its start moves both
  ])
  for (const [name, rule] of STYLE) VALUES.set(name, rule)

  const held = (n) => Math.min(1, Math.max(0, n))
  /** How far a thing is on its way in and out at t, each 1 once it is there. Both fit in its time. */
  const waysAt = (v, t) => {
    const long = v.to - v.from
    const [a, b] = [v.in && v.in !== 'none' ? (v.inlen ?? 0.5) : 0, v.out && v.out !== 'none' ? (v.outlen ?? 0.4) : 0]
    const k = Math.min(1, long / Math.max(a + b, 1e-6))
    return [a ? held((t - v.from) / (a * k)) : 1, b ? held((v.to - t) / (b * k)) : 1]
  }
  /** What one way does to a thing that is p of it there. unit: how far it comes from. back: it leaves. */
  const wayOf = (way, p, unit, back) => {
    const [far, side] = [1 - EASES.calm(p), back ? -1 : 1]
    if (p >= 1) return {}
    if (way === 'fade') return { alpha: p }
    if (way === 'pop') return { alpha: held(p * 4), scale: back ? 0.6 + 0.4 * EASES.calm(p) : 0.55 + 0.45 * EASES.pop(p) }
    if (way === 'up') return { alpha: held(p * 2), dy: side * far * unit }
    if (way === 'side') return { alpha: held(p * 2), dx: -side * far * unit * 2.5 }
    if (way === 'blur') return { alpha: p, blur: far * unit * 0.4 }
    return {}
  }

  const SECOND = 'Geist' // under a heading
  const rowsOf = (v) => String(v.text).split(/\s*\n\s*/).map((row) => row.trim()).filter(Boolean)
  /** Words of a row; those between *stars* are lit. */
  const litWords = (row) => {
    let lit = false
    return row.split(/\s+/).filter(Boolean).map((word) => {
      const [begins, ends] = [/^\*\S/.test(word), /\S\*[.,!?:;…]*$/.test(word)]
      lit ||= begins && row.indexOf('*') !== row.lastIndexOf('*')
      const is = { text: lit ? word.replace(/^\*/, '').replace(/\*([.,!?:;…]*)$/, '$1') : word, lit }
      if (ends) lit = false
      return is
    })
  }
  const fontOf = (v, size, second) => (second ? `500 ${size}px "${SECOND}", sans-serif` : `${v.weight ?? 700} ${size}px ${/[,"']/.test(v.font) ? v.font : `"${v.font}"`}, Archivo, "Segoe UI", system-ui, sans-serif`)
  /** The room a form takes around its letters, in their size. lead: before each row. */
  const roomOf = (form) => ({ box: { x: 0.45, y: 0.3 }, rows: { x: 0.26, y: 0 }, mark: { x: 0.12, y: 0 }, tag: { x: 0.5, y: 0.28, lead: 0.55 }, bubble: { x: 0.5, y: 0.38 }, card: { x: 0.6, y: 0.6 }, name: { x: 0, y: 0.1, lead: 0.34 }, list: { x: 0, y: 0, lead: 0.8 }, step: { x: 0, y: 0, lead: 1.95 } })[form] ?? { x: 0, y: 0 }
  const HEADS = ['head', 'name', 'count', 'card', 'tag'] // the rows after the first are small
  const laid = new Map() // the last layouts, as the same words are drawn Frame after Frame
  /** Lays the words of v out in its box, smaller than asked where they would not fit. */
  const layWords = (g, v) => {
    const key = [v.text, v.w, v.h, v.size, v.font, v.weight, v.caps, v.form, v.edgew].join('\n')
    if (laid.has(key)) return laid.get(key)
    const [room, rows] = [roomOf(v.form), rowsOf(v)]
    const number = v.form === 'step' && rows.length > 1 ? rows.shift() : undefined
    const at = (size) => {
      const wide = Math.max(1, v.w - (room.x * 2 + (room.lead ?? 0) + (v.edge ? (v.edgew ?? 0) : 0)) * size)
      const lines = []
      let most = 0 // the widest word, which cannot be cut
      rows.forEach((row, r) => {
        const second = r > 0 && HEADS.includes(v.form)
        const own = second ? size * (v.form === 'card' ? 0.4 : v.form === 'name' ? 0.62 : 0.46) : size
        g.font = fontOf(v, own, second)
        const space = g.measureText(' ').width
        let line
        for (const word of litWords(v.caps && !second ? row.toUpperCase() : row)) {
          const w = g.measureText(word.text).width
          most = Math.max(most, w)
          if (!line || line.w + space + w > wide) lines.push((line = { row: r, first: !lines.some((l) => l.row === r), second, size: own, space, w: 0, words: [], h: own * (v.form === 'rows' ? 1.36 : second ? 1.35 : 1.14), gap: r > 0 && !lines.some((l) => l.row === r) ? size * (v.form === 'list' ? 0.4 : v.form === 'rows' ? 0.1 : second ? 0.16 : 0) : 0 }))
          const x = line.words.length ? line.w + space : 0
          line.words.push({ ...word, x, w })
          line.w = x + w
        }
      })
      return { size, lines, wide: Math.max(0, ...lines.map((l) => l.w)), most, room: wide, h: lines.reduce((sum, l) => sum + l.h + l.gap, 0) + room.y * 2 * size, number }
    }
    let size = v.size
    let best = at(size)
    for (let i = 0; i < 24 && (best.most > best.room + 0.5 || best.h > v.h + 0.5) && size > 1; i++) best = at((size *= Math.max(0.6, Math.min(0.95, best.most > best.room ? best.room / best.most : 1, best.h > v.h ? Math.sqrt(v.h / best.h) : 1))))
    if (laid.size > 200) laid.clear()
    laid.set(key, best)
    return best
  }

  const dark = (alpha) => `rgba(0, 0, 0, ${alpha})`
  const light = (hex) => {
    const n = hex.length < 6 ? [...hex.slice(1, 4)].map((c) => c + c) : hex.slice(1, 7).match(/../g)
    return n.reduce((sum, c, i) => sum + (Number.parseInt(c, 16) / 255) ** 2.2 * [0.2126, 0.7152, 0.0722][i], 0)
  }
  /** This ink, or black or white where it could not be read on that ground. */
  const inkOn = (ground, ink) => {
    const [a, b] = [light(ground), light(ink)]
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 3 ? ink : a > 0.18 ? '#141210' : '#ffffff'
  }
  const shade = (g, k, v, unit) => (v.shadow > 0 ? Object.assign(g, { shadowColor: dark(0.6 * v.shadow), shadowBlur: unit * 0.35 * k, shadowOffsetY: unit * 0.07 * k }) : bare(g))
  const bare = (g) => Object.assign(g, { shadowColor: 'transparent', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0 })
  /** The first number in a text as far as it has counted, written as it is there. */
  const counted = (text, p) =>
    text.replace(/\d[\d,.]*\d|\d/, (n) => {
      const point = /[.,](\d{1,2})$/.exec(n)?.[1] ?? '' // what follows its decimal point
      const whole = Number((point ? n.slice(0, -point.length - 1) : n).replace(/\D/g, ''))
      const now = (whole + (point ? Number(`0.${point}`) : 0)) * p
      const fixed = now.toFixed(point.length).split('.')
      return (/[,.]\d{3}/.test(n) ? fixed[0].replace(/\B(?=(\d{3})+$)/g, n.match(/[,.](?=\d{3})/)[0]) : fixed[0]) + (point ? n.at(-point.length - 1) + fixed[1] : '')
    })

  /** Words around the middle of their box. in, out: how far each way is. */
  const paintWords = (g, k, v, [way, away]) => {
    const { size, lines, wide, h, number } = layWords(g, v)
    if (!lines.length) return
    const room = roomOf(v.form)
    const [lead, padx, pady] = [(room.lead ?? 0) * size, room.x * size, room.y * size]
    const all = wide + lead + padx * 2
    const align = ['name', 'list', 'step', 'tag'].includes(v.form) ? 'left' : (v.align ?? 'center')
    const edge = v.edge ? (v.edgew ?? 0) * size : 0
    // The block lies in its box by `align`, its rows in the block too.
    const left = v.align === 'left' ? -v.w / 2 : v.align === 'right' ? v.w / 2 - all : -all / 2
    const top = -h / 2
    const total = lines.reduce((n, l) => n + l.words.length, 0)
    const letters = lines.reduce((n, l) => n + l.words.reduce((m, w) => m + w.text.length + 1, 0), 0)
    const ink = v.color
    Object.assign(g, { textAlign: 'left', textBaseline: 'alphabetic', direction: 'ltr', letterSpacing: '0px', wordSpacing: '0px', fontKerning: 'auto', lineJoin: 'round', lineCap: 'round' })

    const plate = (x, y, w, h, color, round) => {
      g.fillStyle = color
      g.beginPath()
      g.roundRect(x, y, w, h, Math.min(w, h) * 0.5 * round)
      g.fill()
    }
    const onPlate = ['box', 'tag', 'bubble', 'card', 'rows'].includes(v.form) && !!v.ground
    if (onPlate) shade(g, k, v, size)
    if (v.form === 'card' && v.ground) plate(-v.w / 2, -v.h / 2, v.w, v.h, v.ground, 0)
    if (v.form === 'box' && v.ground) plate(left, top, all, h, v.ground, v.round ?? 0.3)
    if (v.form === 'bubble' && v.ground) {
      const [r, tail, right] = [Math.min(all, h) * 0.5 * (v.round ?? 0.6), size * 0.5, v.align === 'right']
      const at = right ? left + all - r - tail * 0.2 : left + r + tail * 0.2
      g.fillStyle = v.ground
      g.beginPath()
      g.roundRect(left, top, all, h, r)
      g.moveTo(at - (right ? tail : 0), top + h - 1)
      g.lineTo(right ? left + all : left, top + h + tail * 0.7)
      g.lineTo(at + (right ? 0 : tail), top + h - 1)
      g.closePath()
      g.fill('nonzero')
    }
    if (v.form === 'tag' && v.ground) {
      const point = Math.min(h / 2, size * 0.8)
      g.fillStyle = v.ground
      g.beginPath()
      g.moveTo(left, 0)
      g.lineTo(left + point, top)
      g.arcTo(left + all, top, left + all, 0, size * 0.18)
      g.arcTo(left + all, top + h, left, top + h, size * 0.18)
      g.lineTo(left + point, top + h)
      g.closePath()
      g.moveTo(left + point + size * 0.02, 0)
      g.arc(left + point - size * 0.1, 0, size * 0.12, 0, Math.PI * 2)
      g.fill('evenodd')
    }
    if (onPlate) bare(g)
    if (v.form === 'name') plate(left, top, size * 0.13, h * EASES.calm(Math.min(way, away)), v.accent ?? ink, 1)
    if (v.form === 'step' && number) {
      const r = size * 0.78
      g.fillStyle = v.accent ?? ink
      g.beginPath()
      g.arc(left + r, 0, r * (way < 1 ? held(EASES.pop(way)) : 1), 0, Math.PI * 2)
      g.fill()
      g.font = fontOf(v, size, false)
      g.fillStyle = v.ground || '#111111'
      g.textAlign = 'center'
      g.fillText(number, left + r, size * 0.35, r * 1.7)
      g.textAlign = 'left'
    }

    const marked = lines.some((l) => l.words.some((w) => w.lit))
    let [n, letter, y] = [0, 0, top + pady]
    const [typedIn, typedOut] = [v.in === 'typed' ? way : 1, v.out === 'typed' ? away : 1]
    const shows = Math.ceil(Math.min(typedIn, typedOut) * letters - 1e-6) // letters
    let caret
    for (const line of lines) {
      y += line.gap
      const rows = lines.at(-1).row + 1
      // The rows of a list come one after the other, whatever way they come.
      const [rowIn, rowOut] = v.form === 'list' && v.in !== 'typed' && v.in !== 'words' ? [v.in === 'none' ? 1 : held(way * rows - line.row), 1] : [1, 1]
      const row = wayOf(v.in, rowIn, size * 0.6, false)
      g.save()
      if (rowIn < 1) (g.translate(row.dx ?? 0, row.dy ?? 0), (g.globalAlpha *= rowIn <= 0 ? 0 : (row.alpha ?? 1)))
      const inner = wide - line.w
      const x = left + padx + lead + (align === 'left' ? 0 : align === 'right' ? inner : inner / 2)
      const base = y + line.h / 2 + line.size * 0.35
      if (v.form === 'rows' && v.ground && (v.in !== 'typed' || shows > letter)) {
        shade(g, k, v, size)
        plate(x - padx, y, line.w + padx * 2, line.h * 0.99, v.ground, v.round ?? 0.2)
        bare(g)
      }
      if (v.form === 'list' && line.first) {
        g.fillStyle = v.accent ?? ink
        g.beginPath()
        g.arc(left + size * 0.3, y + line.h / 2, size * 0.15, 0, Math.PI * 2)
        g.fill()
      }
      g.font = fontOf(v, line.size, line.second)
      if (v.form === 'mark') {
        const sweep = EASES.calm(held(Math.min(way * 1.6 - 0.6, away)))
        const lit = line.words.filter((w) => w.lit || !marked)
        // Words side by side have one stroke, not one each.
        for (let i = 0, j; i < lit.length; i = j) {
          for (j = i + 1; j < lit.length && line.words.indexOf(lit[j]) === line.words.indexOf(lit[j - 1]) + 1; j++);
          const [a, b] = [lit[i].x, lit[j - 1].x + lit[j - 1].w]
          plate(x + a - size * 0.12, y + line.h * 0.08, (b - a + size * 0.24) * sweep, line.h * 0.88, v.accent ?? '#ffe14d', v.round ?? 0.12)
        }
      }
      for (const word of line.words) {
        const [mine, from] = [n++, letter]
        letter += word.text.length + 1
        if (from >= shows) break
        const text = v.form === 'count' && !line.second ? counted(word.text, EASES.calm(way)) : word.text.slice(0, shows - from)
        const one = (whole) => held((whole * (total + 2) - mine) / 3)
        const p = Math.min(v.in === 'words' ? one(way) : 1, v.out === 'words' ? one(away) : 1)
        if (p <= 0) continue
        const at = { x: x + word.x + (v.form === 'count' && text !== word.text ? (word.w - g.measureText(text).width) / 2 : 0), y: base + (1 - EASES.calm(p)) * size * 0.35 }
        const was = g.globalAlpha
        g.globalAlpha = was * p
        if (!onPlate) shade(g, k, v, line.size)
        if (edge) {
          Object.assign(g, { strokeStyle: v.edge, lineWidth: edge * 2 * (line.second ? 0.5 : 1) })
          g.strokeText(text, at.x, at.y)
          bare(g)
        }
        g.fillStyle = v.form === 'mark' ? (word.lit || !marked ? inkOn(v.accent ?? '#ffe14d', ink) : ink) : word.lit ? (v.accent ?? ink) : ink
        g.fillText(text, at.x, at.y)
        bare(g)
        g.globalAlpha = was
        caret = { x: at.x + g.measureText(text).width + size * 0.06, y: base, size: line.size }
      }
      g.restore()
      y += line.h
    }
    if (caret && Math.min(typedIn, typedOut) < 1) (g.fillStyle = v.accent ?? ink), g.fillRect(caret.x, caret.y - caret.size * 0.76, caret.size * 0.07, caret.size * 0.96)
  }

  /** A shape in its box; drawn: how much of it is drawn so far, for one that draws itself. done: how much of its time has gone, for the bar. */
  const paintShape = (g, k, v, drawn, done) => {
    const { w, h } = v
    const thin = Math.min(w, h)
    const edge = v.edge ? (v.edgew ?? 0) * thin : 0
    const fill = () => {
      shade(g, k, v, Math.min(thin, 200))
      if (edge) (Object.assign(g, { strokeStyle: v.edge, lineWidth: edge, lineJoin: 'round' }), g.stroke(), bare(g))
      g.fillStyle = v.color
      g.fill()
      bare(g)
    }
    g.beginPath()
    if (v.shape === 'bar') {
      if (v.ground) (g.roundRect(-w / 2, -h / 2, w, h, (thin / 2) * (v.round ?? 1)), (g.fillStyle = v.ground), g.fill(), g.beginPath())
      const long = Math.max(0, Math.min(1, done)) * w
      if (long > 0) (g.save(), g.roundRect(-w / 2, -h / 2, w, h, (thin / 2) * (v.round ?? 1)), g.clip(), (g.fillStyle = v.color), g.fillRect(-w / 2, -h / 2, long, h), g.restore())
      return
    }
    if (v.shape === 'line') return g.roundRect(-w / 2, -h / 2, Math.max(0.01, w * drawn), h, (thin / 2) * (v.round ?? 1)), fill()
    if (v.shape === 'arrow') {
      const [stem, head, to] = [h * 0.3, Math.min(h * 0.95, w * 0.6), -w / 2 + w * Math.max(0.02, drawn)]
      const neck = Math.max(-w / 2, to - head)
      g.moveTo(-w / 2, -stem / 2), g.lineTo(neck, -stem / 2), g.lineTo(neck, -h / 2), g.lineTo(to, 0), g.lineTo(neck, h / 2), g.lineTo(neck, stem / 2), g.lineTo(-w / 2, stem / 2)
      return g.closePath(), fill()
    }
    if (v.shape === 'tick') {
      const [a, b, c] = [[-w * 0.4, h * 0.02], [-w * 0.1, h * 0.34], [w * 0.42, -h * 0.34]]
      const [one, two] = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1])]
      g.moveTo(...a), g.lineTo(...b), g.lineTo(...c)
      Object.assign(g, { lineCap: 'round', lineJoin: 'round' })
      g.setLineDash([(one + two) * drawn, (one + two) * 2])
      if (drawn <= 0) return g.setLineDash([])
      shade(g, k, v, thin)
      if (edge) (Object.assign(g, { strokeStyle: v.edge, lineWidth: thin * 0.16 + edge }), g.stroke(), bare(g))
      Object.assign(g, { strokeStyle: v.color, lineWidth: thin * 0.16 })
      return g.stroke(), bare(g), g.setLineDash([])
    }
    if (drawn < 1) (g.rect(-w / 2 - edge, -h / 2 - edge, (w + edge * 2) * drawn, h + edge * 2), g.clip(), g.beginPath())
    if (v.shape === 'circle') g.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2)
    else g.roundRect(-w / 2, -h / 2, w, h, (thin / 2) * (v.round ?? 0))
    fill()
  }

  /** A picture over all of its box, which piece of it by zoom, panx and pany. */
  const paintPicture = (g, k, v, picture, drawn) => {
    const [pw, ph] = [picture.naturalWidth || picture.width, picture.naturalHeight || picture.height]
    if (!pw || !ph) return
    const { w, h } = v
    const thin = Math.min(w, h)
    const [round, edge] = [(thin / 2) * (v.round ?? 0), v.edge ? (v.edgew ?? 0) * thin : 0]
    if (drawn < 1) (g.beginPath(), g.rect(-w / 2 - edge, -h / 2 - edge, (w + edge * 2) * drawn, h + edge * 2), g.clip())
    if (edge) {
      shade(g, k, v, Math.min(thin, 200))
      g.fillStyle = v.edge
      g.beginPath()
      g.roundRect(-w / 2 - edge, -h / 2 - edge, w + edge * 2, h + edge * 2, round ? round + edge : 0)
      if (v.cut) g.roundRect(-w / 2, -h / 2, w, h, round) // the film shows through beside the speaker
      g.fill('evenodd')
      bare(g)
    } else shade(g, k, v, Math.min(thin, 200))
    const put = (to) => {
      const s = Math.max(w / pw, h / ph) * (v.zoom ?? 1)
      const [cw, ch] = [Math.min(pw, w / s), Math.min(ph, h / s)]
      to.scale(v.flip?.includes('x') ? -1 : 1, v.flip?.includes('y') ? -1 : 1)
      to.imageSmoothingQuality = 'medium'
      to.drawImage(picture, ((pw - cw) / 2) * (1 + (v.panx ?? 0)), ((ph - ch) / 2) * (1 + (v.pany ?? 0)), cw, ch, -w / 2, -h / 2, w, h)
    }
    if (!round) return put(g), bare(g)
    // Cut to its round corners apart, so its shadow is that of what is left and not of the whole picture.
    const [m, own] = [g.getTransform(), v.shadow > 0 && !edge ? board('round', g.canvas) : null]
    const to = own ?? g
    if (own) own.setTransform(m)
    to.save()
    to.beginPath()
    to.roundRect(-w / 2, -h / 2, w, h, round)
    to.clip()
    put(to)
    to.restore()
    if (own) (g.save(), g.resetTransform(), g.drawImage(own.canvas, 0, 0), g.restore())
    bare(g)
  }

  const boards = new Map()
  /** An empty canvas as large as this one, by name. */
  const board = (name, { width, height }) => {
    const c = boards.get(name) ?? Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
    boards.set(name, c)
    Object.assign(c, { width, height }) // which clears it too
    return c.getContext('2d')
  }
  /** One thing over the film as it is at t, from its from on. k: pixels of the canvas to one of the film. picture: of a picture or a clip, as it is then. */
  const drawOver = (g, k, v, t, picture) => {
    const [way, away] = waysAt(v, t)
    const unit = v.kind === 'words' ? v.size : Math.min(v.w, v.h, 400) * 0.5
    const [a, b] = [v.form === 'list' ? {} : wayOf(v.in, way, unit, false), wayOf(v.out, away, unit, true)]
    const alpha = (v.opacity ?? 1) * (a.alpha ?? 1) * (b.alpha ?? 1)
    const blur = ((a.blur ?? 0) + (b.blur ?? 0)) * k
    if (alpha <= 0 || (v.kind === 'words' && !String(v.text).trim())) return
    const drawn = Math.min(v.in === 'typed' ? EASES.calm(way) : 1, v.out === 'typed' ? away : 1)
    const paint = (to) => {
      to.save()
      try {
        Object.assign(to, { globalAlpha: 1, globalCompositeOperation: 'source-over', filter: 'none', imageSmoothingEnabled: true })
        bare(to)
        to.setTransform(k, 0, 0, k, 0, 0)
        to.translate(v.x + v.w / 2 + (a.dx ?? 0) + (b.dx ?? 0), v.y + v.h / 2 + (a.dy ?? 0) + (b.dy ?? 0))
        to.rotate(((v.turn ?? 0) * Math.PI) / 180)
        const s = (a.scale ?? 1) * (b.scale ?? 1)
        to.scale(s, s)
        if (v.kind === 'words') paintWords(to, k, v, [way, away])
        else if (v.kind === 'shape') paintShape(to, k, v, drawn, (t - v.from) / (v.to - v.from))
        else if (picture) paintPicture(to, k, v, picture, drawn)
      } finally {
        to.restore()
      }
    }
    if (alpha >= 1 && !blur) return paint(g)
    // One that is partly seen is drawn whole and then laid over, or its box would show through its letters.
    const own = board('part', g.canvas)
    paint(own)
    g.save()
    g.resetTransform()
    Object.assign(g, { globalAlpha: alpha, globalCompositeOperation: 'source-over', filter: blur ? `blur(${blur.toFixed(2)}px)` : 'none' })
    bare(g)
    g.drawImage(own.canvas, 0, 0)
    g.restore()
  }

  const files = new Map() // of the pictures and clips over the film
  const nameOfFile = (file) => file.split('/').pop()
  const urlOf = (file) => `/project/${file.split('/').map(encodeURIComponent).join('/')}`
  const gone = (file) => () => {
    throw new Error(`${nameOfFile(file)} cannot be shown. Its file is not in the Project folder any more, or it is damaged. Put it back under the same name, or add it again`)
  }
  let fontsGiven = false
  /** Has the fonts KapeCut ships there by their names, as the page around gives them. */
  const useFonts = (list) => {
    if (fontsGiven || !Array.isArray(list) || typeof FontFace === 'undefined') return
    fontsGiven = true
    for (const { family, url, ...more } of list) document.fonts.add(new FontFace(family, `url("${url}")`, more))
  }
  /** What has to be there before v can be drawn at t: a promise, or the picture itself (undefined for words and shapes). */
  const needs = (v, t) => {
    if (v.kind === 'words' || v.look) {
      const asks = [fontOf(v, 40, false), fontOf(v, 40, true)].filter((font) => !document.fonts.check(font, v.text))
      return asks.length ? Promise.all(asks.map((font) => document.fonts.load(font, v.text).catch(() => {}))).then(() => void laid.clear()) : undefined
    }
    if (v.kind === 'picture') {
      let has = files.get(v.file)
      if (!has) {
        const img = Object.assign(new Image(), { src: urlOf(v.file) })
        files.set(v.file, (has = { img }))
        has.there = img.decode().then(() => ((has.is = true), img))
        has.there.catch(() => {})
      }
      return has.is ? has.img : has.there.catch(gone(v.file))
    }
    if (v.kind !== 'clip') return
    // Each has a reader of its own, as two of one clip may be at two moments.
    const reader = (file) => {
      const key = `${v.id} ${file}`
      let has = files.get(key)
      if (!has) {
        const video = kcVideo(new URL(urlOf(file), location.href).href)
        files.set(key, (has = { video }))
        video.ready.catch(() => {})
      }
      return has.video.ready.catch(gone(file)).then(() => has.video)
    }
    return reader(v.file).then((clip) => {
      const at = secondOf(v, t, clip.duration)
      return isCut(v, at) ? reader(v.cut.file).then((speaker) => speaker.frameAt(at)) : clip.frameAt(at)
    })
  }
  /** The second of its file a clip over the film shows at t; past its end it holds the last picture. */
  const secondOf = (v, t, duration) => Math.min(Math.max(0, (v.start ?? 0) + (t - v.from) * (v.speed ?? 1)), Math.max(0, duration - 1e-3))
  /** Whether the speaker alone is shown then (ADR 0033). The cut-out has the seconds of the clip; where it has none the clip is shown. */
  const isCut = (v, at) => !!v.cut && at > v.cut.from - 0.02 && at < v.cut.to + 0.02
  /** Lets go of the files nothing shows any more. */
  const keepFiles = (parts) => {
    const used = new Set(parts.flatMap((p) => (p.file ? [p.file, `${p.id} ${p.file}`, ...(p.cut ? [`${p.id} ${p.cut.file}`] : [])] : [])))
    for (const [key, { video }] of files) if (!used.has(key)) (video?.close(), files.delete(key))
  }

  /** A name out of the file, fit for one line of a message. */
  const named = (key) => key.slice(0, 60).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')

  /** The text of edits.json ('' for no file) to its edits by Scene, not yet checked value by value, and what is wrong with the rest. */
  const readEdits = (text) => {
    const none = (problem) => ({ scenes: {}, problems: problem ? [`edits.json ${problem}`] : [] })
    if (!text) return none()
    if (text.length > MAX_FILE) return none('is too big to read')
    let json
    try {
      json = JSON.parse(text)
    } catch {
      return none('is not valid JSON')
    }
    if (json?.version > 1) return none('was made by a newer KapeCut: update KapeCut to see its changes')
    if (json?.version !== 1) return none('must have "version": 1')
    if (!isObject(json.scenes)) return none('must have "scenes", by Scene file')
    const all = Object.entries(json.scenes)
    return {
      scenes: Object.fromEntries(all.filter(([, edits]) => isObject(edits))),
      problems: all.filter(([, edits]) => !isObject(edits)).slice(0, MAX_LISTED).map(([file]) => `edits.json: "${named(file)}" must be an object`),
    }
  }

  /** A file's text, null when there is none or this page may not read it. In step, as the Scene needs it before its first Frame. */
  const read = (url) => {
    try {
      const ask = new XMLHttpRequest()
      ask.open('GET', url, false)
      ask.send()
      return ask.status === 200 || (ask.status === 0 && ask.responseText) ? ask.responseText : null
    } catch {
      return null
    }
  }
  const say = (line) => console.warn(`kc-parts.js: ${line}`)

  /** The same as KapeCut gives, found by a page that was opened alone: edits.json lies beside project.json. */
  const alone = () => {
    const page = new URL(location.href)
    page.search = page.hash = ''
    if (read(page.href) === null) {
      const line = 'This page was opened alone and cannot read edits.json, so changes made by hand in KapeCut may be missing here. Open the film in KapeCut to see them.'
      say(line)
      document.body?.append(Object.assign(document.createElement('p'), { textContent: line, style: 'font: 16px sans-serif; color: #888; margin: 12px' }))
      return {}
    }
    let root = new URL('.', page).href
    for (let up = 0; up < 6; up++, root = new URL('..', root).href) {
      const project = read(`${root}project.json`)
      if (project === null) continue
      const { scenes, problems } = readEdits(read(`${root}edits.json`) ?? '')
      problems.forEach(say)
      const file = decodeURIComponent(page.href.slice(root.length))
      return { size: JSON.parse(project).size, edits: Object.hasOwn(scenes, file) ? scenes[file] : {} }
    }
    return {} // no Project around it
  }
  /** The Design size and this Scene's edits: from KapeCut's page around it (or the final check), else from the disk. */
  const given = () => {
    try {
      return top.kapecutEdits?.(location.href) ?? alone()
    } catch (e) {
      say(`the changes made by hand could not be read (${e})`)
      return {}
    }
  }

  /** The fonts for a caption with a look: a Scene without one never has them, so its own letters stay as they were. */
  const kcFonts = () => {
    try {
      return top.kapecutEdits?.(location.href)?.fonts
    } catch {} // a page opened alone has the system's
  }

  /** A Part's values s seconds after its from, each one with points as the number it is then. */
  const valuesAt = (values, s) => {
    const now = { ...values }
    for (const [name, [min, max]] of Object.entries(POINTED)) {
      if (!isObject(values[name]) || !Array.isArray(values[name].points)) continue
      const { points } = values[name]
      const next = points.findIndex((p) => p[0] > s)
      const [a, b] = next < 0 ? [points.at(-1)] : next === 0 ? [points[0]] : [points[next - 1], points[next]]
      const ease = POINT_EASES[b?.[2]] ?? POINT_EASES.even
      // Over ease(1), as some curves end a hair beside 1 and the value would jump there.
      now[name] = b ? Math.min(max, Math.max(min, a[1] + ((b[1] - a[1]) * ease((s - a[0]) / (b[0] - a[0]))) / ease(1))) : a[1]
    }
    return now
  }
  /** The least and the most a value is over time. */
  const span = (v) => (isObject(v) && Array.isArray(v.points) ? [Math.min(...v.points.map((p) => p[1])), Math.max(...v.points.map((p) => p[1]))] : [v, v])
  /** The box around all the places a Part goes to. */
  const around = ({ x, y, w, h }) => {
    if (![x, y, w, h].some(isObject)) return { x, y, w, h }
    const [[left, right], [top, bottom], [, wide], [, high]] = [x, y, w, h].map(span)
    return { x: left, y: top, w: right + wide - left, h: bottom + high - top }
  }

  /** Whether a Scene gives a Part this value. One that had, say, a turn of its own kind before that had a meaning keeps it to itself. */
  const LATER = ['turn', 'opacity', 'zoom', 'panx', 'pany', 'flip']
  const gives = (own, name) => own[name] !== undefined && (!STYLE.has(name) || KINDS.includes(own.kind)) && (!LATER.includes(name) || VALUES.get(name)[0](own[name]))
  /** A Part's values with its edit over them. note: hears what was skipped and why. size: of the film, when it is known. */
  const merge = (own, edit, { total, size }, note = () => {}) => {
    if (!isObject(edit)) return note('must be an object'), own
    const good = {}
    for (const [name, value] of Object.entries(edit)) {
      const [test, needs] = VALUES.get(name) ?? []
      if (!test) note(`"${named(name)}" is no value this KapeCut knows`)
      else if (!gives(own, name)) note(`the Scene gives it no ${name}, so there is none to change`)
      else if (!test(value)) note(`${name} must be ${needs}`)
      else good[name] = value
    }
    const now = { ...own, ...good }
    const undo = (names, why) => {
      if (!names.some((n) => n in good)) return
      note(why)
      for (const n of names) now[n] = own[n]
    }
    if (!(now.from < now.to && now.from < total)) undo(['from', 'to'], `from and to must be in order and inside the Scene, which is ${total} s long`)
    const all = around(now) // one that moves may start or end outside the picture
    if (size && !(all.x < size.w && all.y < size.h && all.x + all.w > 0 && all.y + all.h > 0)) undo(BOX, 'x, y, w and h put it outside the picture')
    return now
  }

  /** What the drawing gets of a Part at t. */
  const partAt = (given, t, total) => {
    const v = valuesAt(given, t - given.from)
    const on = t >= v.from && (t < v.to || v.to >= total)
    const way = (left, s) => Math.min(1, Math.max(0, left / Math.min(s, v.to - v.from)))
    const enter = (s = 0.5) => {
      const p = on ? way(t - v.from, s) : 0
      return p === 0 || p === 1 ? p : (EASES[v.ease] ?? EASES.calm)(p)
    }
    const leave = (s = 0.3) => way(v.to - t, s) ** 3
    return Object.freeze({ ...v, on, enter, leave })
  }

  /** The captions of a Scene: none where it has a Part of that name, cut at its end, and all in the first of their rows that is free of the Scene's own words, or the freest. */
  const placeCaptions = (given, scene, total) => {
    if (given?.[0]?.kind) return given // things over the film have their place already
    const captions = (Array.isArray(given) ? given : []).filter((c) => c.from < total && !scene.some((p) => p.id === c.id)).map((c) => ({ ...c, to: Math.min(c.to, total) }))
    const words = scene.filter((p) => p.lane === 'type' && [p.x, p.y, p.w, p.h].every(Number.isFinite))
    const row = (c, i) => c.rows[Math.min(i, c.rows.length - 1)]
    const taken = (i) => {
      const over = (c, p) => (p.x < c.x + c.w && p.x + p.w > c.x && p.y < row(c, i) + c.h && p.y + p.h > row(c, i) ? Math.max(0, Math.min(c.to, p.to) - Math.max(c.from, p.from)) : 0)
      return captions.reduce((sum, c) => sum + words.reduce((s, p) => s + over(c, p), 0), 0)
    }
    const count = Math.max(1, ...captions.map((c) => c.rows.length))
    const best = Array.from({ length: count }, (_, i) => [taken(i), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0][1]
    return captions.map((c) => ({ ...c, y: row(c, best) }))
  }

  const LINE = 1.25 // of the letters' size
  const PAD = 0.25
  /** One caption on a plate that lets a little of the picture through: two rows at most, as large as its box allows. k: pixels of the canvas to one of the film. */
  const drawCaption = (g, k, v, t) => {
    if (v.look) return drawLook(g, k, v, t)
    const rows = v.text.trim().split(/\s*\n\s*/).map((row) => row.split(/\s+/))
    if (!rows[0][0]) return
    const font = (size) => (g.font = `700 ${size}px ${v.font}`)
    const wide = (words) => g.measureText(words.join(' ')).width
    g.save()
    try {
      Object.assign(g, { globalAlpha: v.opacity, globalCompositeOperation: 'source-over', filter: 'none', shadowColor: 'transparent', shadowBlur: 0, textAlign: 'left', textBaseline: 'alphabetic', direction: 'ltr', letterSpacing: '0px', wordSpacing: '0px', fontKerning: 'auto' })
      g.setTransform(k, 0, 0, k, 0, 0)
      g.translate(v.x + v.w / 2, v.y + v.h / 2)
      g.rotate((v.turn * Math.PI) / 180)
      font(v.size)
      const room = v.w - v.size * PAD * 4
      let lines = rows.length > 1 ? [rows[0], rows.slice(1).flat()] : rows
      if (lines.length === 1 && wide(lines[0]) > room) {
        const cuts = lines[0].slice(1).map((_, i) => [lines[0].slice(0, i + 1), lines[0].slice(i + 1)])
        const longest = (cut) => Math.max(...cut.map(wide))
        if (cuts.length) lines = cuts.reduce((a, b) => (longest(b) < longest(a) ? b : a))
      }
      const size = Math.min(v.size, (v.size * v.w) / (Math.max(...lines.map(wide)) + v.size * PAD * 4), v.h / (lines.length * LINE + PAD * 2))
      font(size)
      const width = Math.max(...lines.map(wide)) + size * PAD * 4
      const height = size * (lines.length * LINE + PAD * 2)
      g.globalAlpha = v.opacity * 0.86 // HIDES in captions.mjs
      g.fillStyle = v.ground
      g.beginPath()
      g.roundRect(-width / 2, -height / 2, width, height, size * 0.3)
      g.fill()
      g.globalAlpha = v.opacity
      // Which word is said: not known once the user wrote more or fewer of them.
      const now = lines.flat().length === v.words.length ? v.words.findLastIndex(([from]) => from <= t + 1e-6) : -1
      let n = 0
      lines.forEach((words, i) => {
        let x = -wide(words) / 2
        for (const word of words) {
          g.fillStyle = n++ === now ? v.accent : v.color
          g.fillText(word, x, -height / 2 + size * (PAD + LINE * i + LINE / 2 + 0.35))
          x += wide([word, ''])
        }
      })
    } finally {
      g.restore()
    }
  }

  /** When each word of a caption is said, also of one the user wrote anew: then by how long its words are. */
  const timesOf = (v, words) => {
    if (words.length === v.words.length) return v.words.map(([from]) => from)
    const [from, to] = [v.words[0]?.[0] ?? v.from, v.words.at(-1)?.[1] ?? v.to]
    const all = words.reduce((n, w) => n + w.length + 1, 0)
    let gone = 0
    return words.map((w) => from + ((to - from) * (gone += w.length + 1, gone - w.length - 1)) / all)
  }
  /** A caption with a look of its own (ADR 0031). `color` is its letters, `accent` the word that is said, `ground` its box or the edge around its letters. */
  const drawLook = (g, k, v, t) => {
    const caps = v.look === 'big' || v.look === 'word'
    const rows = (caps ? v.text.toUpperCase() : v.text).trim().split(/\s*\n\s*/).map((row) => row.split(/\s+/))
    if (!rows[0][0]) return
    const all = rows.flat()
    const now = timesOf(v, all).findLastIndex((from) => from <= t + 1e-6)
    const font = (size) => (g.font = fontOf(v, size, false))
    const wide = (words) => g.measureText(words.join(' ')).width
    g.save()
    try {
      Object.assign(g, { globalAlpha: v.opacity, globalCompositeOperation: 'source-over', filter: 'none', textAlign: 'left', textBaseline: 'alphabetic', direction: 'ltr', letterSpacing: '0px', wordSpacing: '0px', fontKerning: 'auto', lineJoin: 'round' })
      bare(g)
      g.setTransform(k, 0, 0, k, 0, 0)
      g.translate(v.x + v.w / 2, v.y + v.h / 2)
      g.rotate((v.turn * Math.PI) / 180)
      font(v.size)
      const pad = v.size * 0.4
      const room = v.w - pad * 2
      let lines = v.look === 'word' ? [[all[Math.max(0, now)]]] : rows.length > 1 ? [rows[0], rows.slice(1).flat()] : rows
      if (lines.length === 1 && wide(lines[0]) > room && lines[0].length > 1) {
        const longest = (cut) => Math.max(...cut.map(wide))
        lines = lines[0].slice(1).map((_, i) => [lines[0].slice(0, i + 1), lines[0].slice(i + 1)]).reduce((a, b) => (longest(b) < longest(a) ? b : a))
      }
      const lead = v.look === 'big' ? 1.12 : LINE
      const size = Math.min(v.size, (v.size * room) / Math.max(...lines.map(wide), 1), v.h / (lines.length * lead + PAD * 2))
      font(size)
      const [width, height] = [Math.max(...lines.map(wide)), size * lines.length * lead]
      if (v.look === 'box') {
        g.fillStyle = v.ground
        g.fillRect(-width / 2 - size * 0.45, -height / 2 - size * 0.2, width + size * 0.9, height + size * 0.4)
      }
      if (v.look === 'word') {
        const since = t - (timesOf(v, all)[Math.max(0, now)] ?? v.from)
        const s = 0.82 + 0.18 * EASES.calm(held(since / 0.12))
        g.scale(s, s)
      }
      const edge = size * ({ outline: 0.13, word: 0.15, big: 0.13, lit: 0.1, tile: 0.1 }[v.look] ?? 0)
      let n = 0
      const put = lines.flatMap((words, i) => {
        let x = -wide(words) / 2
        const y = -height / 2 + size * (lead * i + lead / 2 + 0.35)
        return words.map((word) => {
          const is = { word, x, y, w: g.measureText(word).width, said: n++ === now }
          x += wide([word, ''])
          return is
        })
      })
      const lit = v.look === 'lit' || v.look === 'big'
      if (edge) {
        Object.assign(g, { strokeStyle: v.ground, lineWidth: edge * 2 })
        for (const { word, x, y } of put) g.strokeText(word, x, y)
      }
      for (const { word, x, y, w, said } of put) {
        if (said && v.look === 'tile') {
          g.fillStyle = v.accent
          g.beginPath()
          g.roundRect(x - size * 0.16, y - size * 0.86, w + size * 0.32, size * 1.12, size * 0.16)
          g.fill()
        }
        g.fillStyle = said && v.look === 'tile' ? inkOn(v.accent, v.color) : said && lit ? v.accent : v.color
        g.fillText(word, x, y)
      }
    } finally {
      g.restore()
    }
  }

  /** clear: the canvas is KapeCut's own, for the things over the film, and is emptied before each draw. */
  const kcParts = (list, draw, { clear = false } = {}) => {
    const total = window.TOTAL
    if (typeof total !== 'number') throw new Error('Set window.TOTAL before kcParts')
    if (kcParts.live) throw new Error('kcParts is called once per Scene, with all its Parts in one list')
    if (!Array.isArray(list) || typeof draw !== 'function') throw new Error('kcParts needs a list of Parts and a function (t, parts) that draws')
    const its = list.map((part) => ({ ...part, to: part.to ?? total }))
    const { size, edits: first, captions: said, fonts } = given()
    if (clear) useFonts(fonts)
    let scene // the Scene's own Parts, then the captions
    let captions = []
    let byId // the first one with an id has it
    let edited = {} // the edits as they were last given
    let values // the Scene's Parts with the edits over them, in the list's order
    let parts // window.PARTS

    const live = {
      /** Each Part's own values, by id: what can be changed, and what it goes back to. */
      own: {},
      /** What was skipped of the edits, a line each. */
      problems: [],
      /** The ids of edits whose Part this Scene has not. */
      gone: [],
      /** A Part's values at Scene time t, as the drawing gets them; undefined for an id this Scene has not. */
      at(id, t) {
        const v = values[scene.indexOf(byId.get(id))]
        return v && valuesAt(v, t - v.from)
      },
      /** Takes this Scene's edits, all of them, in place of the last ones. The next renderAt and window.PARTS have them. */
      set(edits) {
        edited = edits
        const all = new Map(isObject(edits) ? Object.entries(edits) : [])
        live.problems = []
        live.gone = [...all.keys()].filter((id) => !byId.has(id)).slice(0, MAX_LISTED)
        values = scene.map((own) => {
          if (byId.get(own.id) !== own || !all.has(own.id)) return own
          return merge(own, all.get(own.id), { total, size }, (why) => live.problems.length < MAX_LISTED && live.problems.push(`${own.id}: ${why}`))
        })
        parts = Object.freeze(
          values.map(({ id, lane, label, text, from, to, x, y, w, h, ease, color }) => {
            const box = [x, y, w, h].some((n) => n !== undefined) ? around({ x, y, w, h }) : undefined
            return Object.freeze({ id, lane, label: label ?? (text || id), from, to, box, ease, color })
          }),
        )
      },
      /** Takes the captions of this Scene, all of them, in place of the last ones. */
      captions(given) {
        captions = placeCaptions(given, its, total)
        keepFiles(captions)
        if (captions.some((c) => c.look)) useFonts(kcFonts())
        scene = [...its, ...captions]
        byId = new Map()
        for (const part of scene) if (typeof part.id === 'string' && !byId.has(part.id)) byId.set(part.id, part)
        live.own = Object.fromEntries([...byId].map(([id, part]) => [id, Object.fromEntries([...VALUES.keys()].filter((n) => gives(part, n)).map((n) => [n, part[n]]))]))
        live.set(edited)
      },
    }
    edited = first
    live.captions(said)
    live.problems.forEach(say)
    kcParts.live = live
    Object.defineProperty(window, 'PARTS', {
      get: () => parts,
      set() {
        throw new Error('window.PARTS is made by kcParts: put the Part in the list given to it')
      },
    })
    let [turn, done] = [0, 0]
    return (t) => {
      const mine = ++turn
      const now = {}
      scene.forEach(({ id }, i) => byId.get(id) === scene[i] && (now[id] = partAt(values[i], t, total)))
      const drawn = draw(t, now)
      const on = captions.filter(({ id }) => now[id]?.on)
      const over = (pictures) => {
        if (mine < done) return // one that waited for its picture, and a later one was drawn meanwhile
        done = mine
        const g = document.getElementById('c')?.getContext('2d')
        if (!g) return
        if (clear) (g.resetTransform(), g.clearRect(0, 0, g.canvas.width, g.canvas.height))
        on.forEach(({ id }, i) => (now[id].kind ? drawOver : drawCaption)(g, g.canvas.width / size.w, now[id], t, pictures[i]))
      }
      if (!on.length && !clear) return drawn
      const asked = on.map(({ id }) => needs(now[id], t))
      const waits = asked.some((a) => typeof a?.then === 'function')
      if (typeof drawn?.then !== 'function') return waits ? Promise.all(asked).then(over) : (over(asked), drawn)
      return drawn.then(() => (waits ? Promise.all(asked).then(over) : over(asked)))
    }
  }
  return Object.assign(kcParts, { drawOver, drawCaption, KINDS, FORMS, SHAPES, WAYS, EASES, POINT_EASES, POINTED, VALUES, readEdits, merge, valuesAt })
})()
