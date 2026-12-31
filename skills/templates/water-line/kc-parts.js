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
    ['from', number(0, 3600)],
    ['to', number(0, 3600)],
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
  const gives = (own, name) => own[name] !== undefined && (!LATER.includes(name) || VALUES.get(name)[0](own[name]))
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

  const kcParts = (list, draw) => {
    const total = window.TOTAL
    if (typeof total !== 'number') throw new Error('Set window.TOTAL before kcParts')
    if (kcParts.live) throw new Error('kcParts is called once per Scene, with all its Parts in one list')
    if (!Array.isArray(list) || typeof draw !== 'function') throw new Error('kcParts needs a list of Parts and a function (t, parts) that draws')
    const its = list.map((part) => ({ ...part, to: part.to ?? total }))
    const { size, edits: first, captions: said } = given()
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
    return (t) => {
      const now = {}
      scene.forEach(({ id }, i) => byId.get(id) === scene[i] && (now[id] = partAt(values[i], t, total)))
      const drawn = draw(t, now)
      const on = captions.filter(({ id }) => now[id]?.on)
      const over = () => {
        const g = document.getElementById('c')?.getContext('2d')
        if (g) for (const { id } of on) drawCaption(g, g.canvas.width / size.w, now[id], t)
      }
      if (!on.length) return drawn
      return typeof drawn?.then === 'function' ? drawn.then(over) : (over(), drawn)
    }
  }
  return Object.assign(kcParts, { EASES, POINT_EASES, POINTED, VALUES, readEdits, merge, valuesAt })
})()
