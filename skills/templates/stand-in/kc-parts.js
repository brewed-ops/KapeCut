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
  const MAX_FILE = 2 ** 20 // characters of edits.json
  const MAX_TEXT = 500
  const MAX_LISTED = 200 // problems and lost edits
  const BOX = ['x', 'y', 'w', 'h']

  const number = (min, max) => [(v) => typeof v === 'number' && v >= min && v <= max, `a number from ${min} to ${max}`]
  /** What a Part's value may be, by name: the test, and what to say when it fails. An edit of any other name is skipped. */
  const VALUES = new Map([
    ['from', number(0, 3600)],
    ['to', number(0, 3600)],
    ['x', number(-20000, 20000)],
    ['y', number(-20000, 20000)],
    ['w', number(1, 20000)],
    ['h', number(1, 20000)],
    ['size', number(1, 20000)],
    // No control characters but a new line, and none that turn the reading direction.
    ['text', [(v) => typeof v === 'string' && v.length <= MAX_TEXT && !/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(v), `plain text, at most ${MAX_TEXT} characters`]],
    ['color', [(v) => typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v), 'a hex colour, like #f0a726']],
    ['ease', [(v) => typeof v === 'string' && Object.hasOwn(EASES, v), `one of ${Object.keys(EASES).join(', ')}`]],
  ])
  const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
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

  /** What the drawing gets of a Part at t. */
  const partAt = (v, t, total) => {
    const on = t >= v.from && (t < v.to || v.to >= total)
    const way = (left, s) => Math.min(1, Math.max(0, left / Math.min(s, v.to - v.from)))
    const enter = (s = 0.5) => {
      const p = on ? way(t - v.from, s) : 0
      return p === 0 || p === 1 ? p : (EASES[v.ease] ?? EASES.calm)(p)
    }
    const leave = (s = 0.3) => way(v.to - t, s) ** 3
    return Object.freeze({ ...v, on, enter, leave })
  }

  const kcParts = (list, draw) => {
    const total = window.TOTAL
    if (typeof total !== 'number') throw new Error('Set window.TOTAL before kcParts')
    if (kcParts.live) throw new Error('kcParts is called once per Scene, with all its Parts in one list')
    if (!Array.isArray(list) || typeof draw !== 'function') throw new Error('kcParts needs a list of Parts and a function (t, parts) that draws')
    const scene = list.map((part) => ({ ...part, to: part.to ?? total }))
    const byId = new Map() // the first one with an id has it
    for (const part of scene) if (typeof part.id === 'string' && !byId.has(part.id)) byId.set(part.id, part)
    const { size, edits: first } = given()
    let values // the Scene's Parts with the edits over them, in the list's order
    let parts // window.PARTS

    /** One Part's values with its edit over them. note: hears what was skipped and why. */
    const merge = (own, edit, note) => {
      if (!isObject(edit)) return note('must be an object'), own
      const good = {}
      for (const [name, value] of Object.entries(edit)) {
        const [test, needs] = VALUES.get(name) ?? []
        if (!test) note(`"${named(name)}" is no value this KapeCut knows`)
        else if (own[name] === undefined) note(`the Scene gives it no ${name}, so there is none to change`)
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
      if (size && !(now.x < size.w && now.y < size.h && now.x + now.w > 0 && now.y + now.h > 0)) undo(BOX, 'x, y, w and h put it outside the picture')
      return now
    }

    const live = {
      /** Each Part's own values, by id: what can be changed, and what it goes back to. */
      own: Object.fromEntries([...byId].map(([id, part]) => [id, Object.fromEntries([...VALUES.keys()].filter((n) => part[n] !== undefined).map((n) => [n, part[n]]))])),
      /** What was skipped of the edits, a line each. */
      problems: [],
      /** The ids of edits whose Part this Scene has not. */
      gone: [],
      /** Takes this Scene's edits, all of them, in place of the last ones. The next renderAt and window.PARTS have them. */
      set(edits) {
        const all = new Map(isObject(edits) ? Object.entries(edits) : [])
        live.problems = []
        live.gone = [...all.keys()].filter((id) => !byId.has(id)).slice(0, MAX_LISTED)
        values = scene.map((own) => {
          if (byId.get(own.id) !== own || !all.has(own.id)) return own
          return merge(own, all.get(own.id), (why) => live.problems.length < MAX_LISTED && live.problems.push(`${own.id}: ${why}`))
        })
        parts = Object.freeze(
          values.map(({ id, lane, label, text, from, to, x, y, w, h, ease, color }) => {
            const box = [x, y, w, h].some((n) => n !== undefined) ? { x, y, w, h } : undefined
            return Object.freeze({ id, lane, label: label ?? (text || id), from, to, box, ease, color })
          }),
        )
      },
    }
    live.set(first)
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
      return draw(t, now)
    }
  }
  return Object.assign(kcParts, { EASES, VALUES, readEdits })
})()
