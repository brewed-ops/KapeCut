import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { readEdits } from './edits'

// skills/kapecut/kc-parts.js (ADR 0015), run as a Scene's page runs it: a classic script with a window of its own.
const HELPER = readFileSync('skills/kapecut/kc-parts.js', 'utf8')
const SIZE = { w: 1080, h: 1920 }
const TITLE = { id: 'title', lane: 'type', text: 'Press one key', from: 0.5, to: 2, x: 100, y: 200, w: 800, h: 120, size: 96, color: '#f6f2ea', ease: 'calm' }
const GROUND = { id: 'ground', lane: 'light', label: 'ink', from: 0, color: '#12100e' }

type Drawn = Record<string, any>
/** A Scene of 3 s with these Parts. edits: what KapeCut's page gives it. files: what it can read when no page gives any. */
function open(list: unknown[], { edits, captions, files, wait, href = 'kapecut://app/project/scene-1.html' }: { wait?: () => Promise<void>; edits?: unknown; captions?: unknown; files?: Record<string, string>; href?: string } = {}) {
  const said: string[] = []
  const asked: string[] = []
  const window: Record<string, any> = { TOTAL: 3, location: new URL(href), URL, console: { warn: (m: string) => said.push(m) } }
  window.window = window.top = window
  window.document = { body: { append: (el: { textContent: string }) => said.push(`page: ${el.textContent}`) }, createElement: () => ({ style: {} }) }
  if (!files) window.kapecutEdits = () => ({ size: SIZE, edits, captions })
  window.XMLHttpRequest = class {
    status = 0
    responseText = ''
    url = ''
    open(_: string, url: string) {
      this.url = String(url)
    }
    send() {
      asked.push(this.url)
      if (!(this.url in files!)) throw new Error('NetworkError')
      this.responseText = files![this.url]
    }
  }
  runInNewContext(HELPER, window)
  let drawn: Drawn = {}
  const renderAt = window.kcParts(list, (_t: number, p: Drawn) => ((drawn = p), wait?.()))
  return { window, live: window.kcParts.live, said, asked, renderAt, at: (t: number) => (renderAt(t), drawn), parts: () => JSON.parse(JSON.stringify(window.PARTS)) }
}

describe('a Scene that gives its Parts to kcParts', () => {
  it('draws with the values it gave, and window.PARTS says the same', () => {
    const { at, parts } = open([TITLE, GROUND])
    expect(at(1).title).toMatchObject({ text: 'Press one key', from: 0.5, to: 2, x: 100, y: 200, w: 800, h: 120, size: 96, color: '#f6f2ea' })
    expect(parts()).toEqual([
      { id: 'title', lane: 'type', label: 'Press one key', from: 0.5, to: 2, box: { x: 100, y: 200, w: 800, h: 120 }, ease: 'calm', color: '#f6f2ea' },
      { id: 'ground', lane: 'light', label: 'ink', from: 0, to: 3, color: '#12100e' },
    ])
  })

  it('lays a hand edit over them, in the drawing and in window.PARTS alike', () => {
    const { at, parts, live } = open([TITLE, GROUND], { edits: { title: { text: 'Press any key', from: 1, x: 40, color: '#ff0000' } } })
    expect(at(1).title).toMatchObject({ text: 'Press any key', from: 1, to: 2, x: 40, y: 200, color: '#ff0000' })
    expect(parts()[0]).toMatchObject({ label: 'Press any key', from: 1, to: 2, box: { x: 40, y: 200, w: 800, h: 120 }, color: '#ff0000' })
    expect(live.problems).toHaveLength(0)
    expect(live.own.title).toMatchObject({ text: 'Press one key', from: 0.5, x: 100 }) // what "put back" goes to
  })

  it('takes new values without a new page, and drops the ones no longer there', () => {
    const { at, parts, live } = open([TITLE], { edits: { title: { x: 40 } } })
    live.set({ title: { y: 900 } })
    expect([at(1).title.x, at(1).title.y, parts()[0].box.y]).toEqual([100, 900, 900])
    live.set({})
    expect(at(1).title.y).toBe(200)
  })

  it('says how far in a Part is, from its own start, end and easing', () => {
    const { at, live } = open([TITLE])
    const k = (t: number) => at(t).title.enter(1)
    expect([k(0.4), k(0.5), k(1), k(1.5), k(1.9)]).toEqual([0, 0, 0.875, 1, 1]) // calm: 1 - (1 - 0.5) ** 3
    expect([k(2), at(2).title.on, at(1.99).title.on, at(0.4).title.on]).toEqual([0, false, true, false]) // gone at its end
    expect([at(1.5).title.leave(0.5), at(1.75).title.leave(0.5), at(2).title.leave(0.5)]).toEqual([1, 0.125, 0])
    live.set({ title: { from: 1, ease: 'pop' } })
    expect(k(1)).toBe(0)
    expect(k(1.3)).toBeGreaterThan(1) // pop shoots past its place
    live.set({ title: { to: 3 } })
    expect([k(3), at(3).title.on]).toEqual([1, true]) // to the end of the Scene: its very last moment still shows it
  })

  it('keeps what else a Part was given, for the drawing only', () => {
    const { at, parts } = open([{ ...GROUND, rows: [1, 2] }])
    expect(at(0).ground.rows).toEqual([1, 2])
    expect(parts()[0]).not.toHaveProperty('rows')
  })

  it('refuses the mistakes that would part clip and picture', () => {
    const { window, at } = open([TITLE])
    expect(() => (window.PARTS = [])).toThrow(/kcParts/)
    expect(() => window.PARTS.push({})).toThrow()
    expect(() => window.kcParts([], () => {})).toThrow(/once/)
    expect(Object.isFrozen(at(1).title)).toBe(true)
    const none = { window: {}, console } as Record<string, any>
    none.window = none
    runInNewContext(HELPER, none)
    expect(() => none.kcParts([], () => {})).toThrow('Set window.TOTAL before kcParts')
  })

  it('gives an id to the first Part that has it, so one edit never moves two', () => {
    const { at, live, parts } = open([TITLE, { ...GROUND, id: 'title' }, { ...GROUND, id: undefined }], { edits: { title: { from: 1 } } })
    expect(at(0).title.lane).toBe('type')
    expect(parts().map((p: Drawn) => p.from)).toEqual([1, 0, 0])
    expect(Object.keys(live.own)).toEqual(['title'])
  })
})

describe('edits nobody can trust', () => {
  it.each([
    [{ x: '10' }, 'title: x must be a number'],
    [{ x: 1e9 }, 'title: x must be a number from -20000 to 20000'],
    [{ w: 0 }, 'title: w must be'],
    [{ from: -1 }, 'title: from must be'],
    [{ size: null }, 'title: size must be'],
    [{ color: 'url(https://x.test)' }, 'title: color must be a hex colour'],
    [{ ease: 'constructor' }, 'title: ease must be one of spring, pop, settle, calm'],
    [{ text: 'a'.repeat(501) }, 'title: text must be'],
    [{ text: 'a\u202eb' }, 'title: text must be'],
    [{ text: ['a'] }, 'title: text must be'],
    [{ x: { points: [] } }, 'title: x must be a number'],
    [{ x: { points: [[1, 10], [1, 20]] } }, 'title: x must be a number'], // two at one time
    [{ x: { points: [[0, 10], [1, 1e9]] } }, 'title: x must be a number'],
    [{ x: { points: [[0, 10, 'constructor']] } }, 'title: x must be a number'],
    [{ x: { points: [[0, 10]], more: 1 } }, 'title: x must be a number'],
    [{ x: { points: Array.from({ length: 201 }, (_, i) => [i, 10]) } }, 'title: x must be a number'],
    [{ text: { points: [[0, 10]] } }, 'title: text must be'],
    [{ x: { points: [[0, 5000], [1, 6000]] } }, 'title: x, y, w and h put it outside the picture'],
    [{ glow: 5 }, 'title: "glow" is no value this KapeCut knows'],
    [{ turn: 5 }, 'title: the Scene gives it no turn'],
    [{ from: 1.5, to: 1 }, 'title: from and to'],
    [{ from: 2.5 }, 'title: from and to'], // after its end
    [{ x: 5000 }, 'title: x, y, w and h put it outside the picture'],
    ['wide', 'title: must be an object'],
  ])('skips %o and says why, and the rest still counts', (bad, why) => {
    const { at, live } = open([TITLE], { edits: { title: bad } })
    expect(live.problems.join()).toContain(why)
    expect(at(1).title).toMatchObject({ text: 'Press one key', from: 0.5, to: 2, x: 100, w: 800, size: 96, color: '#f6f2ea' })
    if (typeof bad === 'string') return
    live.set({ title: { ...bad, y: 'text' in bad ? 300 : 200, text: 'text' in bad ? bad.text : 'kept' } })
    expect('text' in bad ? at(1).title.y : at(1).title.text).toBe('text' in bad ? 300 : 'kept')
  })

  it('changes only a value the Part has', () => {
    const { at, live } = open([GROUND], { edits: { ground: { text: 'hi', to: 1 } } })
    expect([at(0).ground.text, at(0).ground.to]).toEqual([undefined, 1])
    expect(live.problems.join()).toContain('ground: the Scene gives it no text')
  })

  it('lists an edit whose Part is gone, and runs nothing', () => {
    const { live, at } = open([TITLE], { edits: JSON.parse('{"old": {"x": 1}, "__proto__": {"x": 2}, "title": {"__proto__": {"y": 7}, "text": "<img onerror=boom()>${x}"}}') })
    expect([...live.gone]).toEqual(['old', '__proto__'])
    expect(at(1).title).toMatchObject({ y: 200, text: '<img onerror=boom()>${x}' }) // words, drawn as they are
    expect(({} as Drawn).x).toBeUndefined()
  })
})

describe('points over time (#106)', () => {
  const moving = (x: unknown, more: object = {}) => open([{ ...TITLE, turn: 0, opacity: 1 }], { edits: { title: { x: { points: x }, ...more } } })

  it('gives the value between two points, counted from the Part\'s own start, and holds the first and the last', () => {
    const { at, live } = moving([[0.5, 100], [1, 300]]) // Scene time 1 and 1.5
    expect([0.6, 1, 1.25, 1.5, 1.9].map((t) => at(t).title.x)).toEqual([100, 100, 200, 300, 300])
    live.set({ title: { from: 1, x: { points: [[0.5, 100], [1, 300]] } } })
    expect([at(1.5).title.x, at(1.75).title.x]).toEqual([100, 200]) // they moved with it
    expect(at(1).title.y).toBe(200)
  })

  it('gets to a point by that point\'s easing, and is exactly there at its time', () => {
    const { at, live } = moving([[0, 0], [1, 100, 'smooth']])
    expect([at(0.75).title.x, at(1).title.x]).toEqual([15.625, 50]) // 3p2 - 2p3
    for (const ease of ['even', 'smooth', 'spring', 'pop', 'settle', 'calm']) {
      live.set({ title: { x: { points: [[0, 0], [1, 100, ease]] } } })
      expect(at(1.4999999).title.x).toBeCloseTo(100, 3) // no jump at the end
      expect([at(0.5).title.x, at(1.5).title.x]).toEqual([0, 100])
    }
  })

  it('turns and fades, and never goes past what a value may be', () => {
    const { at } = moving([[0, 100]], { turn: { points: [[0, 0], [1, 90]] }, opacity: { points: [[0, 0], [1, 1, 'pop']] } })
    expect(at(1).title.turn).toBe(45)
    for (let t = 0.5; t < 2; t += 0.02) expect(at(t).title.opacity).toBeLessThanOrEqual(1)
  })

  it('may fly in from outside the picture; window.PARTS has the whole stretch it goes over', () => {
    const { live, parts } = moving([[0, -900], [1, 100]])
    expect(live.problems).toHaveLength(0)
    expect(parts()[0].box).toEqual({ x: -900, y: 200, w: 1800, h: 120 })
    expect(live.at('title', 1)).toMatchObject({ x: -400, y: 200, w: 800 })
  })

  it('a turn or an opacity that is no plain number was the Scene\'s own affair before, and stays so', () => {
    const { at, live } = open([{ ...TITLE, turn: 'left', opacity: 7 }])
    expect(at(1).title).toMatchObject({ turn: 'left', opacity: 7 })
    expect(Object.keys(live.own.title)).not.toContain('turn')
    expect(Object.keys(live.own.title)).not.toContain('opacity')
  })
})

describe('a page opened alone', () => {
  const root = 'file:///films/lumen/'
  const page = { [`${root}scenes/one%20two.html`]: '<canvas>' }
  const project = { [`${root}project.json`]: JSON.stringify({ size: SIZE }) }
  const edits = { [`${root}edits.json`]: JSON.stringify({ version: 1, scenes: { 'scenes/one two.html': { title: { x: 40 } } } }) }
  const href = `${root}scenes/one%20two.html?t=1&scale=0.5`

  it('finds edits.json beside project.json, above it, and draws the same', () => {
    const { at, said } = open([TITLE], { href, files: { ...page, ...project, ...edits } })
    expect(at(1).title.x).toBe(40)
    expect(said).toEqual([])
  })

  it('without edits.json, or without a Project, draws its own values and says nothing', () => {
    for (const files of [{ ...page, ...project }, page]) {
      const { at, said } = open([TITLE], { href, files })
      expect(at(1).title.x).toBe(100)
      expect(said).toEqual([])
    }
  })

  it('that may read no file says so on the page, and draws its own values', () => {
    const { at, said } = open([TITLE], { href, files: {} })
    expect(at(1).title.x).toBe(100)
    expect(said.join()).toMatch(/page: .*cannot read edits\.json.*Open the film in KapeCut/)
  })
})

describe('readEdits', () => {
  const file = (json: unknown) => readEdits(JSON.stringify(json))
  it('gives the edits by Scene, and none for no file', () => {
    expect(file({ version: 1, scenes: { 'a.html': { title: { x: 1 } } } })).toEqual({ scenes: { 'a.html': { title: { x: 1 } } }, problems: [] })
    expect(readEdits('')).toEqual({ scenes: {}, problems: [] })
  })
  it.each([
    [{ version: 2, scenes: { 'a.html': {} } }, /newer KapeCut/],
    [{ scenes: {} }, /version/],
    [{ version: 1, scenes: [] }, /scenes/],
    [[], /version/],
  ])('takes nothing from %o and says why', (json, why) => {
    const { scenes, problems } = file(json)
    expect(scenes).toEqual({})
    expect(problems.join()).toMatch(why)
  })
  it('skips a Scene that holds no edits, and a file that is no JSON or too big', () => {
    expect(file({ version: 1, scenes: { 'a.html': 7, 'b.html': {} } })).toEqual({ scenes: { 'b.html': {} }, problems: ['edits.json: "a.html" must be an object'] })
    expect(readEdits('{').problems.join()).toMatch(/not valid JSON/)
    expect(readEdits(' '.repeat(2 ** 20 + 1)).problems.join()).toMatch(/too big/)
  })
})

describe('captions, which KapeCut gives a Scene beside its own Parts (#120)', () => {
  const SAYS = { id: 'says-talk-0', lane: 'type', text: 'Hello there', from: 1, to: 2, x: 120, y: 1000, w: 660, h: 190, size: 63, turn: 0, opacity: 1, color: '#ffffff', ground: '#111111', accent: '#ffcc00', font: 'sans-serif', rows: [1000, 240], words: [[1, 1.3], [1.4, 1.8]] }
  /** A canvas that writes down the words drawn on it, each letter as wide as half its size. */
  function canvas(window: Record<string, any>, scale = 1) {
    const drawn: { text: string; x: number; y: number; color: string; size: number }[] = []
    const boxes: number[][] = []
    const g: Record<string, any> = {
      canvas: { width: SIZE.w * scale }, font: '', fillStyle: '',
      measureText: (s: string) => ({ width: (s.length * parseFloat(g.font.split(' ')[1])) / 2 }),
      fillText: (text: string, x: number, y: number) => void drawn.push({ text, x: g.at[0] + x, y: g.at[1] + y, color: g.fillStyle, size: parseFloat(g.font.split(' ')[1]) }),
      setTransform: (k: number) => void ((g.k = k), (g.at = [0, 0])), translate: (x: number, y: number) => void (g.at = [x, y]), rotate: () => {},
      beginPath: () => {}, fill: () => {}, save: () => {}, restore: () => {}, roundRect: (x: number, y: number, w: number, h: number) => void boxes.push([g.at[0] + x, g.at[1] + y, w, h]),
    }
    window.document.getElementById = () => ({ getContext: () => g })
    return { drawn, boxes, g }
  }

  it('are Parts like any other: listed, and changed by hand', () => {
    const { live, parts } = open([TITLE], { captions: [SAYS], edits: { 'says-talk-0': { text: 'Hello Lumen' } } })
    expect(parts().map((p: Drawn) => p.id)).toEqual(['title', 'says-talk-0'])
    expect(parts()[1]).toMatchObject({ label: 'Hello Lumen', from: 1, to: 2 })
    expect(live.own['says-talk-0'].text).toBe('Hello there')
    live.captions([])
    expect(parts().map((p: Drawn) => p.id)).toEqual(['title'])
    expect([...live.gone]).toEqual(['says-talk-0'])
    live.captions([SAYS])
    expect(parts()[1].label).toBe('Hello Lumen') // the edit was kept
  })

  it('are drawn over the Scene, inside their box, the word that is said in the accent', () => {
    const { window, at } = open([GROUND], { captions: [SAYS] })
    const { drawn, boxes, g } = canvas(window, 0.5)
    at(0.9)
    expect(drawn).toEqual([])
    at(1.5)
    expect(drawn.map((d) => [d.text, d.color])).toEqual([['Hello', '#ffffff'], ['there', '#ffcc00']])
    expect(g.k).toBe(0.5)
    const [x, y, w, h] = boxes[0]
    expect([x >= 120, x + w <= 780, y >= 1000, y + h <= 1190]).toEqual([true, true, true, true])
    at(2)
    expect(drawn).toHaveLength(2) // it is over
  })

  it('take two rows at most, and get smaller when that is not enough', () => {
    const { window, at, live } = open([GROUND], { captions: [{ ...SAYS, accent: '#ffffff' }], edits: { 'says-talk-0': { text: 'a much longer line than anybody would ever say in one breath' } } })
    const { drawn, boxes } = canvas(window)
    at(1.5)
    expect(new Set(drawn.map((d) => d.y)).size).toBe(2)
    expect(drawn[0].size).toBeLessThan(63)
    expect(boxes[0][0]).toBeGreaterThanOrEqual(120)
    live.set({ 'says-talk-0': { text: 'one\ntwo\nthree' } })
    drawn.length = 0
    at(1.5)
    expect(new Set(drawn.map((d) => d.y)).size).toBe(2)
  })

  it('go to the other place when the Scene has words of its own there', () => {
    const own = { ...TITLE, from: 0, to: 3, y: 1050 }
    expect(open([own], { captions: [SAYS] }).live.own['says-talk-0'].y).toBe(240)
    expect(open([{ ...own, y: 600 }], { captions: [SAYS] }).live.own['says-talk-0'].y).toBe(1000)
    expect(open([{ ...own, to: 0.8 }], { captions: [SAYS] }).live.own['says-talk-0'].y).toBe(1000) // gone by then
  })

  it('end with the Scene', () => {
    const { parts } = open([GROUND], { captions: [{ ...SAYS, from: 2.5, to: 3.6 }, { ...SAYS, id: 'late', from: 3.6, to: 4 }] })
    expect(parts().slice(1).map((p: Drawn) => [p.id, p.to])).toEqual([['says-talk-0', 3]])
  })

  it('come after a Scene that takes its time to draw', async () => {
    let own = () => {}
    const { window, renderAt } = open([GROUND], { captions: [SAYS], wait: () => new Promise<void>((r) => (own = r)) })
    const { drawn } = canvas(window)
    const done = renderAt(1.5)
    expect(drawn).toEqual([])
    own()
    await done
    expect(drawn).toHaveLength(2)
  })
})

describe('a clip over the film whose speaker is cut out (ADR 0033)', () => {
  const CLIP = { id: 'clip-1', kind: 'clip', lane: 'layout', file: 'footage/a b.mp4', start: 2, speed: 1, from: 0, to: 3, x: 0, y: 0, w: 90, h: 160, turn: 0, opacity: 1, cut: { file: 'footage/a b.cut-out.webm', from: 2.5, to: 4 } }
  /** Which file is asked for which of its seconds, when the clip is so long. */
  async function asked(clip: object, times: number[], duration = 10) {
    const { window, renderAt } = open([], { captions: [clip] })
    window.document.getElementById = () => null
    const seen: [string, number][] = []
    window.kcVideo = (url: string) => ({ ready: Promise.resolve(), duration, close: () => {}, frameAt: async (t: number) => (seen.push([decodeURIComponent(url.split('/').pop()!), Math.round(t * 100) / 100]), {}) })
    for (const t of times) await renderAt(t)
    return seen
  }

  it('shows the cut-out at the clip\'s own seconds, and the clip where the cut-out has none', async () => {
    expect(await asked(CLIP, [0, 1, 2.5])).toEqual([['a b.mp4', 2], ['a b.cut-out.webm', 3], ['a b.mp4', 4.5]])
  })

  it('holds the last picture of the cut-out when it lies there longer than the clip is', async () => {
    expect(await asked(CLIP, [2.9], 4)).toEqual([['a b.cut-out.webm', 4]])
  })
})
