import { describe, expect, it } from 'vitest'
import { parseProject, type SceneEntry } from './project'
import { sceneLayout, type SceneState } from './scene-layout'
import { plainEntry } from './strips'

const film = (...scenes: unknown[]) => parseProject({ size: { w: 1080, h: 1920 }, scenes })

describe('an entry of scenes', () => {
  it('is a file name or an object, kept as it was written', () => {
    const scenes: SceneEntry[] = [
      'scene-1.html',
      { file: 'scene-2.html', from: 0.4, to: 2.1, speed: 1.5 },
      { file: 'scene-2.html', hold: 2.1, length: 1 },
      { file: 'scene-3.html', off: true, join: { kind: 'fade', length: 0.4 } },
      { file: 'scene-4.html' },
    ]
    expect(film(...scenes).scenes).toEqual(scenes)
  })

  it.each([
    [7, 'Scene 2 must be a file name or an object with a "file"'],
    [null, 'Scene 2 must be a file name or an object with a "file"'],
    [{ from: 1 }, 'Scene 2 must be a file name or an object with a "file"'],
    [{ file: 'b.html', spede: 2 }, 'Scene 2 (b.html): "spede" is not a setting KapeCut knows'],
    [{ file: 'b.html', from: -1 }, 'Scene 2 (b.html): "from" must be seconds, 0 or more'],
    [{ file: 'b.html', from: '1' }, 'Scene 2 (b.html): "from" must be seconds, 0 or more'],
    [{ file: 'b.html', to: 0 }, 'Scene 2 (b.html): "to" must be seconds, after "from"'],
    [{ file: 'b.html', from: 2, to: 2 }, 'Scene 2 (b.html): "to" must be seconds, after "from"'],
    [{ file: 'b.html', speed: 0.2 }, 'Scene 2 (b.html): "speed" must be from 0.25 to 4'],
    [{ file: 'b.html', speed: 5 }, 'Scene 2 (b.html): "speed" must be from 0.25 to 4'],
    [{ file: 'b.html', hold: 1 }, 'Scene 2 (b.html): "length" must say how many seconds it holds, more than 0'],
    [{ file: 'b.html', hold: -1, length: 1 }, 'Scene 2 (b.html): "hold" must be seconds, 0 or more'],
    [{ file: 'b.html', length: 1 }, 'Scene 2 (b.html): "length" goes with "hold" only'],
    [{ file: 'b.html', hold: 1, length: 1, speed: 2 }, 'Scene 2 (b.html): "hold" shows one moment, so it takes no "speed"'],
    [{ file: 'b.html', off: 1 }, 'Scene 2 (b.html): "off" must be true or false'],
    [{ file: 'b.html', join: 'fade' }, 'Scene 2 (b.html): "join" must be { "kind": "fade", "length": seconds }'],
    [{ file: 'b.html', join: { kind: 'fade', length: 0 } }, 'Scene 2 (b.html): "join" must be { "kind": "fade", "length": seconds }'],
    [{ file: '../b.html', off: true }, 'Scene "../b.html" must be a file inside the Project folder'],
  ])('is refused by name when it is wrong: %o', (bad, message) => {
    expect(() => film('a.html', bad)).toThrow(`project.json: ${message}`)
  })

  it('goes back to a plain name once it says nothing more, and stays whole otherwise', () => {
    for (const nothing of ['a.html', { file: 'a.html' }, { file: 'a.html', from: 0, speed: 1, off: false }]) expect(plainEntry(nothing)).toBe('a.html')
    for (const more of [{ file: 'a.html', from: 0, to: 1 }, { file: 'a.html', hold: 0, length: 1 }, { file: 'a.html', join: { kind: 'fade' as const, length: 1 } }]) expect(plainEntry(more)).toBe(more)
  })
})

describe('sceneLayout with Strips', () => {
  /** Each whole-video Frame as [Strip, Scene time]. */
  const frames = (scenes: SceneState[], fps = 30) => {
    const layout = sceneLayout(scenes, fps)
    return Array.from({ length: layout.frames }, (_, f) => layout.locate(f / fps)).map(({ scene, sceneTime }) => [scene, sceneTime] as const)
  }
  const a = { file: 'a.html', total: 3 }
  const b = { file: 'b.html', total: 1 }

  it('plays from "from" to "to", and the film closes up after it', () => {
    const layout = sceneLayout([{ ...a, from: 0.5, to: 1.5 }, b], 30)
    expect(layout.rows().map((r) => [r.start, r.end, r.len])).toEqual([[0, 1, 1], [1, 2, 1]])
    expect(layout.locate(0)).toEqual({ scene: 0, file: 'a.html', sceneTime: 0.5 })
    expect(layout.locate(0.5).sceneTime).toBe(1)
    expect(layout.locate(1)).toEqual({ scene: 1, file: 'b.html', sceneTime: 0 })
  })

  it('without "to" it follows its Scene as that gets longer', () => {
    expect(sceneLayout([{ file: 'a.html', total: 3, from: 1 }], 30).frames).toBe(60)
    expect(sceneLayout([{ file: 'a.html', total: 4, from: 1 }], 30).frames).toBe(90)
  })

  it('a speed covers the same moments in fewer or more Frames', () => {
    const fast = frames([{ ...a, speed: 1.5 }])
    expect(fast).toHaveLength(60)
    expect(fast[20][1]).toBeCloseTo(1, 9)
    const slow = frames([{ ...b, speed: 0.25 }], 60)
    expect(slow).toHaveLength(240)
    expect(slow[120][1]).toBeCloseTo(0.5, 9)
  })

  it('a hold shows one moment for its length', () => {
    expect(frames([{ ...a, hold: 2.1, length: 0.1 }, b]).slice(0, 4)).toEqual([[0, 2.1], [0, 2.1], [0, 2.1], [1, 0]])
    // TOTAL itself is never drawn, as in an Export: its last Frame is.
    expect(frames([{ ...b, hold: 1, length: 0.1 }])[0][1]).toBe(29 / 30)
  })

  it('one that is off has no Frames, keeps its place in the list, and is never on screen', () => {
    const layout = sceneLayout([b, { ...a, off: true }, b], 30)
    expect(layout.rows().map((r) => [r.start, r.end, r.len])).toEqual([[0, 1, 1], [1, 1, 3], [1, 2, 1]])
    expect(layout.locate(1).scene).toBe(2)
    expect(layout.scenesIn({ start: 0.5, end: 1.5 })).toEqual(['b.html']) // one Scene, played twice
    expect(sceneLayout([{ ...a, off: true }], 30).frames).toBe(0)
  })

  it('has a whole number of Frames, one or more, and its last Frame stays before "to", at any fps, speed and trim', () => {
    for (const fps of [30, 60])
      for (const speed of [0.25, 0.33, 0.7, 1, 1.1, 1.5, 3, 4])
        for (const from of [0, 0.1, 1 / 3, 0.4, 1.7])
          for (const len of [0.001, 0.1, 0.3, 1 / 3, 0.7, 1, 2.1]) {
            const to = from + len
            const shown = frames([b, { file: 'a.html', total: 10, from, to, speed }, b], fps)
            const own = shown.filter(([i]) => i === 1).map(([, t]) => t)
            const say = `${from} to ${to} at ${speed}, ${fps} fps`
            expect(own.length, say).toBe(Math.max(1, Math.ceil(+((len / speed) * fps).toFixed(6))))
            expect(own[0], say).toBe(from)
            expect(own.at(-1)!, say).toBeLessThan(to)
            expect(own.every((t, k) => !k || t > own[k - 1]), say).toBe(true)
          }
  })

  it('never passes "to" between Frames either, while playing', () => {
    const layout = sceneLayout([{ ...a, to: 1.01 }, b], 30) // 31 Frames, the last at 1.0
    expect(layout.locate(1.005).sceneTime).toBe(1.005)
    expect(layout.locate(1.02).sceneTime).toBe(1)
  })

  it('a Frame gives the very same Scene time wherever its Strip starts, so Stage and Export draw one picture', () => {
    const shown = frames([{ file: 'b.html', total: 1.7 }, a]).filter(([i]) => i === 1)
    expect(shown.map(([, t]) => t)).toEqual(Array.from({ length: 90 }, (_, k) => k / 30))
  })

  it('a Scene that got shorter still opens: the Strip shows what is left, or one Frame, and says so', () => {
    const [cut, gone, held] = sceneLayout([{ ...b, from: 0.5, to: 2 }, { ...b, from: 2.1, to: 3 }, { ...b, hold: 2, length: 0.5 }], 30).rows()
    expect([cut.len, cut.problem]).toEqual([0.5, 'It should play until 2.00s, but b.html is only 1.00s long now, so it ends there'])
    expect([gone.end - gone.start, gone.problem]).toEqual([expect.closeTo(1 / 30, 9), 'It should start at 2.10s, but b.html is only 1.00s long now, so it shows one Frame'])
    expect([held.len, held.problem]).toEqual([0.5, 'It should hold 2.00s, but b.html is only 1.00s long now, so it holds the last Frame'])
    expect(frames([{ ...b, from: 2.1 }])).toEqual([[0, 29 / 30]])
    expect(sceneLayout([{ ...b, to: 1.0000001 }, b], 30).rows().map((r) => r.problem)).toEqual([undefined, undefined])
  })

  it('a Scene that never opened gives its Strip the length it asks for; one still loading has no Frames', () => {
    const lens = (s: Omit<SceneState, 'file'>) => sceneLayout([{ file: 'a.html', ...s }], 30).rows()[0].len
    expect(lens({ error: 'boom', from: 1, to: 3 })).toBe(2)
    expect(lens({ error: 'boom', from: 1 })).toBe(1)
    expect(lens({ error: 'boom', hold: 5, length: 2 })).toBe(2)
    expect(lens({ hold: 5, length: 2 })).toBe(0)
  })

  it('places a moment and a stretch of the Scene in a Strip', () => {
    const layout = sceneLayout([b, { ...a, from: 1, to: 2, speed: 2 }, { ...a, hold: 1.5, length: 1 }, { ...a, off: true }], 30)
    expect(layout.timeIn(1, 1.5)).toBeCloseTo(1.25)
    expect([layout.timeIn(1, 0.9), layout.timeIn(1, 2), layout.timeIn(2, 1.5), layout.timeIn(3, 1)]).toEqual([undefined, undefined, undefined, undefined])
    expect(layout.timeIn(0, 1)).toBe(1) // a beat on the very end of its Scene
    expect(layout.spanIn(1, 0.5, 1.5)).toEqual({ start: 1, end: 1.25, begins: false })
    expect(layout.spanIn(1, 1.5, 3)).toEqual({ start: 1.25, end: 1.5, begins: true })
    expect(layout.spanIn(1, 0, 1)).toBeUndefined()
    expect(layout.spanIn(2, 1, 2)).toEqual({ start: 1.5, end: 2.5, begins: false })
    expect(layout.spanIn(2, 2, 3)).toBeUndefined()
    expect(layout.spanIn(3, 0, 3)).toBeUndefined()
    expect([0, 1, 2, 3].map(layout.middle)).toEqual([0.5, 1.5, 1.5, 1.5])
  })

  describe('Notes', () => {
    const note = (sceneTime: number, more = {}) => ({ scene: 'a.html', sceneTime, ...more })
    const split = [b, { ...a, to: 1 }, { ...a, from: 2, speed: 2 }]

    it('stay on the moment they were put on, in whichever Strip shows it', () => {
      const layout = sceneLayout(split, 30)
      expect(layout.noteTime(note(0.5))).toBeCloseTo(1.5)
      expect(layout.noteTime(note(2))).toBeCloseTo(2) // the first Frame after the cut
      expect(layout.noteTime(note(2.5))).toBeCloseTo(2.25)
      expect([0.5, 2, 2.5].map((t) => layout.flag(note(t)))).toEqual(['', '', ''])
    })

    it('say so when their moment is cut out, and wait at the nearest Frame', () => {
      const layout = sceneLayout(split, 30)
      expect(layout.flag(note(1.2))).toBe('this moment is cut out')
      expect(layout.noteTime(note(1.2))).toBeCloseTo(1 + 29 / 30)
      expect(layout.noteTime(note(1.9))).toBeCloseTo(2)
      expect(layout.flag(note(3.5))).toBe('past its Scene end')
    })

    it('say so when their Scene is off', () => {
      const layout = sceneLayout([b, { ...a, off: true }], 30)
      expect(layout.flag(note(0.5))).toBe('its Scene is turned off')
      expect(layout.noteTime(note(0.5))).toBeNaN()
    })

    it('on a hold show on all of its Frames, and a span in it stays where it was drawn', () => {
      const layout = sceneLayout([b, { ...a, hold: 2, length: 1 }], 30)
      expect([29, 30, 45, 59, 60].map((f) => layout.noteOn(note(2), f))).toEqual([false, true, true, true, false])
      expect(layout.noteTime(note(2))).toBe(1)
      expect(layout.noteTime(note(2, { time: 1.5 }))).toBe(1.5)
      expect(layout.noteTime(note(2, { time: 7 }))).toBe(1) // the hold is elsewhere now
      expect([29, 30, 31].map((f) => layout.noteOn({ scene: 'b.html', sceneTime: 29 / 30 }, f))).toEqual([true, false, false])
    })

    it('a span over a cut stays on it when a Scene is split, or one that is off lies between', () => {
      const span = note(2.9, { scenes: ['a.html', 'b.html'] })
      const film = (...s: SceneState[]) => sceneLayout(s, 30)
      expect(film({ ...a, to: 1 }, { ...a, from: 1 }, b).flag(span)).toBe('')
      expect(film(a, { file: 'x.html', total: 1, off: true }, b).flag(span)).toBe('')
      expect(film(a, { file: 'x.html', total: 1 }, b).flag(span)).toBe('Scenes around this span changed')
      // It starts in the first half: that is where it stays, though the second half is the one beside b.html.
      expect(film({ ...a, to: 1 }, { ...a, from: 1 }, b).noteTime({ ...span, sceneTime: 0.5 })).toBeCloseTo(0.5)
      expect(film(a, b, { ...a, to: 1 }, { ...a, from: 1 }, b).noteTime(span)).toBeCloseTo(2.9)
      expect(film({ ...a, to: 2 }, { ...a, from: 2 }, b).scenesIn({ start: 0, end: 3.5 })).toEqual(['a.html', 'b.html'])
    })
  })
})
