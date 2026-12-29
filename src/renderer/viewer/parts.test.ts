import { describe, expect, it } from 'vitest'
import { currentPart, filmParts as place, lightColours, partsOn, readParts, type Part } from './parts'
import { sceneLayout, type SceneState } from './scene-layout'

const scene = { total: 3, size: { w: 1920, h: 1080 } }
const headline = { lane: 'type', label: 'Press one key', from: 0.32, to: 1.22 }
/** The Parts of Scenes that follow each other, each playing as it is unless `strip` says more. */
const filmParts = (scenes: { file: string; start: number; end: number; parts: Part[]; strip?: Partial<SceneState> }[], fps: number) =>
  place(sceneLayout(scenes.map((s, i) => ({ total: s.end - s.start, ...s.strip, file: `${i}` })), fps), (file) => scenes[+file].parts, fps)
const read = (...list: unknown[]) => readParts(list, scene)

describe('readParts', () => {
  it('reads the Parts of the spec, optional fields only where given', () => {
    const list = [
      { ...headline, box: { x: 240, y: 730, w: 1440, h: 162 }, ease: 'pop' },
      { lane: 'camera', label: 'push in', from: 0, to: 0.9, ease: 'settle' },
      { lane: 'light', label: 'amber', from: 0, to: 1.25, color: '#F0A726' },
      { lane: 'layout', label: 'keycap', from: 1, to: 2 },
    ]
    expect(readParts(list, scene)).toEqual({ parts: [list[0], list[1], { ...list[2], color: '#f0a726' }, list[3]], problems: [] })
  })

  it('a Scene with no list has no Parts and no problem', () => {
    for (const none of [undefined, null, []]) expect(readParts(none, scene)).toEqual({ parts: [], problems: [] })
  })

  it.each([
    [{ ...headline, lane: 'typo' }, 'Part 1 "Press one key": lane must be one of layout, type, camera, light'],
    [{ ...headline, lane: 'constructor' }, 'Part 1 "Press one key": lane must be one of layout, type, camera, light'],
    [{ ...headline, label: 7 }, 'Part 1: label must be text'],
    [{ ...headline, label: ' \n ' }, 'Part 1: label must be text'],
    [{ ...headline, from: '0.3' }, 'Part 1 "Press one key": from and to must be numbers, in seconds of Scene time'],
    [{ ...headline, from: NaN }, 'Part 1 "Press one key": from and to must be numbers, in seconds of Scene time'],
    [{ ...headline, to: Infinity }, 'Part 1 "Press one key": from and to must be numbers, in seconds of Scene time'],
    [{ ...headline, to: 0.32 }, 'Part 1 "Press one key": to must be after from'],
    [{ ...headline, from: 3, to: 4 }, 'Part 1 "Press one key": it is outside the Scene, which is 3 s long'],
    [{ ...headline, from: -2, to: -1 }, 'Part 1 "Press one key": it is outside the Scene, which is 3 s long'],
    [{ ...headline, box: { x: 0, y: 0, w: 10 } }, 'Part 1 "Press one key": box must be { x, y, w, h } in Design size pixels, with a width and a height'],
    [{ ...headline, box: { x: 0, y: 0, w: 0, h: 5 } }, 'Part 1 "Press one key": box must be { x, y, w, h } in Design size pixels, with a width and a height'],
    [{ ...headline, box: 'all' }, 'Part 1 "Press one key": box must be { x, y, w, h } in Design size pixels, with a width and a height'],
    [{ ...headline, box: { x: 1920, y: 0, w: 10, h: 10 } }, 'Part 1 "Press one key": box is outside the 1920x1080 picture'],
    [{ ...headline, ease: 'bouncy' }, 'Part 1 "Press one key": ease must be one of spring, pop, settle, calm'],
    [{ ...headline, color: 'url(https://x.test)' }, 'Part 1 "Press one key": color must be a hex colour, like #f0a726'],
    ['headline', 'Part 1: must be an object'],
    [null, 'Part 1: must be an object'],
  ])('skips a bad Part and says which and why: %o', (bad, problem) => {
    expect(read(bad, headline)).toEqual({ parts: [headline], problems: [problem] })
  })

  it('keeps the ids of a Scene that kcParts drives, and names a Part without one or with one taken (ADR 0015)', () => {
    const ids = (...list: unknown[]) => readParts(list, { ...scene, ids: true })
    const [a, b] = [{ ...headline, id: 'title' }, { ...headline, label: 'bar', id: 'bar' }]
    expect(ids(a, b)).toEqual({ parts: [a, b], problems: [] })
    // Each still shows as a clip, only without the id.
    expect(ids(a, headline, { ...b, id: 'title' }, { ...b, id: 'a b' })).toEqual({
      parts: [a, headline, { ...headline, label: 'bar' }, { ...headline, label: 'bar' }],
      problems: [
        'Part 2 "Press one key": has no id, so it cannot be edited',
        'Part 3 "bar": has the id "title" of another Part: give each its own',
        'Part 4 "bar": id must be letters, digits, - or _, at most 60',
      ],
    })
  })

  it('takes no id from a Scene that writes its own list: nothing there can be edited, and nothing is wrong', () => {
    expect(read({ ...headline, id: 'title' }, { ...headline, id: 7 }, { ...headline, id: 'title' })).toEqual({ parts: [headline, headline, headline], problems: [] })
  })

  it('holds times inside the Scene and a box inside the picture', () => {
    expect(read({ ...headline, from: -1, to: 99, box: { x: -100, y: 1000, w: 300, h: 1e300 } }).parts).toEqual([
      { ...headline, from: 0, to: 3, box: { x: 0, y: 1000, w: 200, h: 80 } },
    ])
  })

  it('cuts a long label, on one line and without control or direction characters', () => {
    const [long, odd] = read({ ...headline, label: '\u{1F511}'.repeat(100_000) }, { ...headline, label: ' a\n\tb\u202e\u001b[31m <b>c</b> ' }).parts
    expect(long.label).toBe('\u{1F511}'.repeat(57) + '...')
    expect(odd.label).toBe('a b [31m <b>c</b>')
  })

  it('reads the first 200 Parts and says so', () => {
    const { parts, problems } = readParts(Array.from({ length: 5000 }, () => headline), scene)
    expect(parts).toHaveLength(200)
    expect(problems).toEqual(['PARTS has 5000 Parts: only the first 200 are read'])
  })

  it('a list that is not one, or throws when read, never throws out', () => {
    const boom = () => {
      throw new Error('boom')
    }
    expect(readParts({ length: 1, 0: headline }, scene)).toEqual({ parts: [], problems: ['PARTS must be a list'] })
    expect(readParts(new Proxy([], { get: boom }), scene)).toEqual({ parts: [], problems: ['PARTS could not be read'] })
    const revoked = Proxy.revocable([], {})
    revoked.revoke()
    expect(readParts(revoked.proxy, scene)).toEqual({ parts: [], problems: ['PARTS could not be read'] })
    expect(read(Object.defineProperty({}, 'label', { get: boom }), headline)).toEqual({ parts: [headline], problems: ['Part 1: could not be read'] })
  })

  it('takes each value once, so a Part cannot change after its check', () => {
    let asked = 0
    const shifty = { ...headline, get from() { return asked++ ? 'x' : 0.5 } } // prettier-ignore
    expect(read(shifty).parts[0].from).toBe(0.5)
  })
})

describe('filmParts', () => {
  const part = (from: number, to: number, label = 'a'): Part => ({ lane: 'type', label, from, to })
  const at = (parts: Part[], start: number, end: number, file = 's.html') => ({ file, start, end, parts })
  const spots = (list: ReturnType<typeof filmParts>) => list.map(({ label, scene, start, end }) => [label, scene, start, end])

  it('puts every Part at its Project time, a Scene after another, also when they swap', () => {
    const [a, b] = [[part(0.5, 1, 'a')], [part(0, 2, 'b')]]
    expect(spots(filmParts([at(a, 0, 1), at(b, 1, 3)], 30))).toEqual([['a', 0, 0.5, 1], ['b', 1, 1, 3]])
    expect(spots(filmParts([at(b, 0, 2), at(a, 2, 3)], 30))).toEqual([['b', 0, 0, 2], ['a', 1, 2.5, 3]])
  })

  it('puts the points of a Part where each Strip shows them: cut, split and sped up with the Scene, none in a hold (#106)', () => {
    const moving = { ...part(0.5, 2.5), moves: [-0.2, 0, 1, 2, 2.2] } // the outer two were trimmed off
    const times = (strip?: Partial<SceneState>) => filmParts([{ ...at([moving], 0, 3), strip }], 30).map((p) => p.points?.map(({ t, time }) => [t, Number(time.toFixed(3))]))[0]
    expect(times()).toEqual([[0, 0.5], [1, 1.5], [2, 2.5]])
    expect(times({ to: 1.2 })).toEqual([[0, 0.5]]) // the two halves of a split
    expect(times({ from: 1.2 })).toEqual([[1, 0.3], [2, 1.3]])
    expect(times({ speed: 2 })).toEqual([[0, 0.25], [1, 0.75], [2, 1.25]])
    expect(times({ hold: 1, length: 2 })).toBeUndefined()
    expect(filmParts([at([part(0, 1)], 0, 3)], 30)[0]).not.toHaveProperty('points')
  })

  it('orders the Parts of a Scene by start, so the later one is drawn on top', () => {
    expect(filmParts([at([part(1, 2, 'late'), part(0, 3, 'early'), part(1, 3, 'late too')], 0, 3)], 30).map((p) => p.label)).toEqual(['early', 'late', 'late too'])
  })

  it('says which Frames show it: at least one, always one of its own Scene', () => {
    const frames = (p: Part) => filmParts([at([], 0, 1), at([p], 1, 4)], 30).map((q) => [q.firstFrame, q.endFrame])[0]
    expect(frames(part(0.32, 1.22))).toEqual([40, 67]) // Project time 1.32 is 39.6 Frames in, 2.22 is 66.6
    expect(frames(part(0, 3))).toEqual([30, 120])
    expect(frames(part(0.51, 0.52))).toEqual([45, 46]) // between two Frames
    expect(frames(part(2.99, 3))).toEqual([119, 120]) // after the Scene's last Frame starts
  })

  it('shows what a Strip shows of each Part, at its speed, and says which ones start in it', () => {
    const strip = (more: Partial<SceneState>) => [at([], 0, 1), { ...at([part(0, 1, 'early'), part(0.5, 2.5, 'long'), part(2.2, 3, 'late')], 1, 4), strip: more }]
    const list = (more: Partial<SceneState>) => filmParts(strip(more), 30).map((p) => [p.label, p.start, p.end, p.firstFrame, p.endFrame, p.begins])
    expect(list({ from: 1, to: 2.4, speed: 2 })).toEqual([['long', 1, 1.7, 30, 51, false], ['late', expect.closeTo(1.6, 9), 1.7, 48, 51, true]])
    expect(list({ hold: 0.7, length: 2 })).toEqual([['early', 1, 3, 30, 90, false], ['long', 1, 3, 30, 90, false]])
    expect(list({ off: true })).toEqual([])
    // from, to stay the Scene's own times, whatever the Strip shows
    expect(filmParts(strip({ from: 1 }), 30)[0]).toMatchObject({ label: 'long', from: 0.5, to: 2.5 })
  })
})

describe('what is on at a Frame', () => {
  const at = (...parts: Part[]) => filmParts([{ file: 'a.html', start: 0, end: 3, parts }, { file: 'b.html', start: 3, end: 4, parts: [{ lane: 'type', label: 'next', from: 0, to: 1 }] }], 30)
  const camera: Part = { lane: 'camera', label: 'push in', from: 0, to: 2, ease: 'settle' }
  const light: Part = { lane: 'light', label: 'amber', from: 0, to: 3, color: '#f0a726' }
  const word: Part = { lane: 'type', label: 'word', from: 0.5, to: 1 }

  it('lists the Parts on, the last one started at the end', () => {
    const on = (frame: number) => partsOn(at(camera, light, word), frame).map((p) => p.label)
    expect(on(0)).toEqual(['push in', 'amber'])
    expect(on(15)).toEqual(['push in', 'amber', 'word'])
    expect(on(30)).toEqual(['push in', 'amber'])
    expect(on(89)).toEqual(['amber'])
    expect(on(90)).toEqual(['next'])
    expect(on(120)).toEqual([])
  })

  it('the current Part is the last one started; of those that start together, one that gives its easing', () => {
    const current = (frame: number) => currentPart(partsOn(at(camera, light, word), frame))?.label
    expect(current(0)).toBe('push in')
    expect(current(15)).toBe('word')
    expect(current(75)).toBe('amber')
    expect(current(120)).toBeUndefined()
  })

  it('lists each colour of the light Parts once, in film order, with the name it had first', () => {
    const colour = (label: string, color?: string): Part => ({ lane: 'light', label, from: 0, to: 1, color })
    expect(lightColours(at(light, colour('red', '#f00'), colour('mood'), colour('red again', '#ff0000'), { ...word, color: '#123456' }, colour('gold', '#f0a726')))).toEqual([
      { color: '#f0a726', label: 'amber' }, { color: '#ff0000', label: 'red' },
    ])
  })
})
