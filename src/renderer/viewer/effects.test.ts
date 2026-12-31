import { describe, expect, it } from 'vitest'
import { heldAt, split } from '../timeline/strip-edits'
import { EFFECTS, MOST_FLASHES, type Effect, type EffectKind } from './effects'
import { parseProject } from './project'
import { sceneLayout, type SceneState } from './scene-layout'
import { plainEntry, readStrip, type Strip } from './strips'

const a = { file: 'a.html', total: 3 }
const near = (n: number) => expect.closeTo(n, 9)
const film = (scenes: SceneState[], over: any[] = []) => sceneLayout(scenes, 30, over)

describe('what is drawn at a moment', () => {
  it('is nothing more than the Scene where nobody put anything on it', () => {
    const layout = film([a, { ...a, color: { look: 'golden', strength: 0 } }, { ...a, color: { warmth: 0 }, effects: [] }])
    for (let f = 0; f < layout.frames; f++) expect(layout.drawnAt(f / 30)).toBeUndefined()
  })

  it('has the effects of its Strip in their order, with the values nobody gave', () => {
    const drawn = film([{ ...a, effects: [{ kind: 'grain', amount: 0.2 }, { kind: 'shake' }], color: { warmth: 0.5 } }]).drawnAt(1)!
    expect(drawn).toEqual({ over: [], pictures: { in: { scene: 0, file: 'a.html', sceneTime: 1, color: { warmth: 0.5 }, effects: [
      { kind: 'grain', amount: 0.2, size: 0.3, at: 1, pr: 0, on: 1 }, { kind: 'shake', amount: 0.4, speed: 0.5, at: 1, pr: 0, on: 1 },
    ] } } })
  })

  it('has one with a start and an end only there, coming and going softly', () => {
    const layout = film([{ ...a, effects: [{ kind: 'blur', from: 1, to: 2 }] }])
    const on = (t: number) => layout.drawnAt(t)?.pictures.in.effects[0]?.on
    expect([on(0.9), on(1.5), on(2)]).toEqual([undefined, 1, undefined])
    expect(on(1)).toBeGreaterThan(0)
    expect(on(1)).toBeLessThan(0.3)
    expect(on(59 / 30)).toBeLessThan(0.3)
  })

  it('a slow zoom that ends inside its Strip stays where it got to', () => {
    const layout = film([{ ...a, effects: [{ kind: 'zoom-in', from: 1, to: 2 }] }])
    expect([0.5, 1.5, 2.5].map((t) => layout.drawnAt(t)!.pictures.in.effects[0].pr)).toEqual([0, near(0.5), 1])
  })

  it('counts seconds of the film on a fast Strip, and passes on a hold too', () => {
    const fast = film([{ ...a, speed: 2, effects: [{ kind: 'zoom-in' }] }]).drawnAt(0.5)!.pictures.in.effects[0]
    expect([fast.at, fast.pr]).toEqual([0.5, near(1 / 3)])
    const hold = film([{ ...a, hold: 1, length: 2, effects: [{ kind: 'zoom-in' }] }]).drawnAt(1)!.pictures.in.effects[0]
    expect([hold.at, hold.pr]).toEqual([1, 0.5])
  })

  it('goes on past the ends of its Strip in a join, each side with its own', () => {
    const layout = film([{ ...a, to: 1, effects: [{ kind: 'zoom-in' }] }, { ...a, from: 1, join: { kind: 'whip', length: 0.2 }, color: { fade: 1 } }])
    const drawn = layout.drawnAt(32 / 30)!
    expect(drawn.mix!.join.kind).toBe('whip')
    expect(drawn.mix!.step).toBeCloseTo(1 / 7, 9)
    expect(drawn.pictures.out!.effects[0].pr).toBeCloseTo(32 / 30, 9)
    expect(drawn.pictures.in).toMatchObject({ color: { fade: 1 }, effects: [] })
  })

  it('has one over a stretch of the film whatever Scenes are there', () => {
    const layout = film([{ ...a, to: 1 }, a], [{ kind: 'vignette', start: 0.5, end: 1.5 }])
    expect([0.4, 0.8, 1.2, 1.5].map((t) => layout.drawnAt(t)?.over.length)).toEqual([undefined, 1, 1, undefined])
  })

  it('leaves the error of a Scene that did not open in sight', () => {
    expect(film([{ file: 'a.html', error: 'boom', effects: [{ kind: 'grain' }] }]).drawnAt(0)).toBeUndefined()
  })
})

describe('a Strip that is split', () => {
  const kinds = Object.keys(EFFECTS) as EffectKind[]
  it.each<[string, Strip]>([
    ['one that plays', { file: 'a.html', effects: kinds.map((kind) => ({ kind })) }],
    ['one with ends of its own', { file: 'a.html', from: 0.5, to: 2.5, speed: 2, effects: kinds.map((kind) => ({ kind, from: 0.8, to: 2.2 })) }],
    ['a hold', { file: 'a.html', hold: 1, length: 3, effects: kinds.flatMap((kind): Effect[] => [{ kind }, { kind, from: 0.2, to: 2.7 }]).slice(0, 40) }],
  ])('shows what it did, Frame for Frame: %s', (_, strip) => {
    const whole = film([{ ...strip, total: 3 }])
    const two = film(split(strip, 3, 30, 13)!.map((s) => ({ ...s, total: 3 })))
    const flat = (l: typeof whole, f: number) => l.drawnAt(f / 30)?.pictures.in.effects.map((e) => ({ ...e, at: expect.closeTo(e.at, 7), pr: expect.closeTo(e.pr, 7), on: expect.closeTo(e.on, 7) }))
    const plain = (l: typeof whole, f: number) => l.drawnAt(f / 30)?.pictures.in.effects
    for (let f = 0; f < whole.frames; f++) expect(plain(two, f), `Frame ${f}`).toEqual(flat(whole, f))
  })
})

describe('in project.json', () => {
  const read = (scene: object, more: object = {}) => parseProject({ size: { w: 1080, h: 1920 }, scenes: [{ file: 'a.html', ...scene }], ...more })
  it('is kept as it was written, and goes when it says nothing', () => {
    const scene = { file: 'a.html', color: { look: 'golden', strength: 0.4, warmth: -0.2 }, effects: [{ kind: 'mirror', side: 'left', from: 0.2, to: 1 }, { kind: 'frame', color: '#ffffff' }] }
    const effects = [{ id: 'x', kind: 'flash', start: 1, end: 2, bpm: 90 }]
    expect(read(scene, { effects })).toMatchObject({ scenes: [scene], effects })
    expect(plainEntry(scene as Strip)).toBe(scene)
    expect(plainEntry({ file: 'a.html', color: { warmth: 0 }, effects: [] })).toBe('a.html')
  })
  it.each([
    [{ effects: [{ kind: 'constructor' }] }, '"effects" must each have a "kind"'],
    [{ effects: [{ kind: 'grain', amount: 2 }] }, '"amount" of the effect "grain" must be from 0 to 1'],
    [{ effects: [{ kind: 'grain', side: 'left' }] }, 'the effect "grain" takes no "side"'],
    [{ effects: [{ kind: 'flash', bpm: 300 }] }, 'must be from 30 to 170'],
    [{ effects: [{ kind: 'blur', from: 2, to: 1 }] }, 'must be after its "from"'],
    [{ effects: Array(9).fill({ kind: 'blur' }) }, 'takes at most 8'],
    [{ color: { look: 'nice' } }, '"look" must be one of'],
    [{ color: { brightness: 1 } }, '"color" takes no "brightness"'],
    [{ color: '#ffffff' }, '"color" must be an object'],
  ])('is refused by name when it is wrong: %o', (scene, why) => {
    expect(() => read(scene)).toThrow('project.json: Scene 1 (a.html): ')
    expect(() => read(scene)).toThrow(why)
  })
  it('refuses one over the film without both its ends', () => {
    expect(() => read({}, { effects: [{ kind: 'blur', start: 1 }] })).toThrow('needs a "start" and an "end"')
  })
  it('no effect can flash more often than is safe', () => {
    for (const { flashes, more } of Object.values(EFFECTS)) if (flashes) expect(flashes({ bpm: more!.bpm.most })).toBeLessThan(MOST_FLASHES)
  })
})

it('flashes: one effect stays under the limit, two together or a flash join beside them can go over it, and the layout says where', () => {
  const flash = { kind: 'flash', bpm: 170 } as const
  const film = (scenes: SceneState[], over: any[] = []) => sceneLayout(scenes, 30, over).flashesFrom()
  expect(film([{ file: 'a.html', total: 6, effects: [flash] }])).toBeUndefined()
  expect(film([{ file: 'a.html', total: 6, effects: [flash] }], [{ kind: 'flash', bpm: 100, start: 2, end: 5 }])).toBeCloseTo(3 * 60 / 170, 5) // that one, two more of its own, and the first of the other at 2 s
  expect(film([{ file: 'a.html', total: 2, effects: [{ ...flash, amount: 0 }] }], [flash, flash].map((f) => ({ ...f, amount: 0, start: 0, end: 2 })))).toBeUndefined()
  // Four flash joins on cuts a quarter of a second apart.
  const short = { file: 'a.html', total: 0.25, join: { kind: 'flash', length: 0.2 } } as const
  expect(film([short, short, short, short, short])).toBeCloseTo(8 / 30, 5)
})

describe('Hold picture', () => {
  type Seen = { kind: string; amount: number; at: number; pr: number; on: number }
  const seen = (layout: ReturnType<typeof film>, f: number) => (layout.drawnAt(f / 30)?.pictures.in.effects ?? []) as Seen[]
  /** What of each makes the picture: how much there is of one that comes or goes softly is in its amount on the hold. */
  const looks = (list: Seen[]) => list.filter((e) => e.amount * e.on > 0).map(({ kind, amount, at, pr, on }) => [kind, ...(EFFECTS[kind as EffectKind].grows ? [amount, pr] : [amount * on, at])].map((v) => (typeof v === 'number' ? Math.round(v * 1e4) + 0 : v)))
  const strips: Strip[] = [{ file: 'a.html' }, { file: 'a.html', from: 0.5, to: 2.5, speed: 2 }, { file: 'a.html', from: 1, speed: 0.5 }]
  const whens = [{}, { from: 1.2 }, { to: 1.7 }, { from: 1.2, to: 1.7 }, { to: 0.2 }]
  it('begins as the film is at that moment, with every effect, and the film goes on from there', () => {
    for (const kind of Object.keys(EFFECTS) as EffectKind[]) for (const strip of strips) for (const when of whens) for (const at of [0, 9, 13, 20]) {
      if (['hide', 'spotlight', 'mirror'].includes(kind)) continue // their slider is a size or a place, no strength
      const whole: Strip = { ...strip, effects: [{ kind, ...when }] }
      const was = film([{ ...whole, total: 3 }])
      const { strips: next, hold } = heldAt(whole, 3, 30, at, 1)!
      const now = film(next.map((s) => ({ ...s, total: 3 })))
      const first = Math.round(now.sceneStart(hold) * 30)
      const text = `${kind} ${JSON.stringify([strip, when])} at ${at}`
      expect(looks(seen(now, first)), text).toEqual(looks(seen(was, at)))
      if (!at || seen(was, at).some((e) => e.on < 1)) continue // one cut as it comes or goes loses that softness after the cut (splitEffects)
      for (const f of [at + 1, was.frames - 1]) if (f < was.frames) expect(looks(seen(now, f + 30)), `${text}, then ${f}`).toEqual(looks(seen(was, f)))
    }
  })
  it('a slow zoom waits while the picture is held', () => {
    const { strips: next, hold } = heldAt({ file: 'a.html', effects: [{ kind: 'zoom-out', amount: 1 }] }, 3, 30, 45, 2)!
    const now = film(next.map((s) => ({ ...s, total: 3 })))
    expect(seen(now, 45)[0].pr).toBeCloseTo(0.5, 5)
    expect(seen(now, 104)[0].pr).toBeCloseTo(0.5, 5)
    expect(readStrip(next[hold], 0)).toBe(next[hold])
  })
})

it('a slow zoom that was over before the Strip was trimmed to begin is all there from its first Frame', () => {
  const layout = film([{ ...a, from: 2, effects: [{ kind: 'zoom-in', to: 1 }] }])
  expect([0, 1, 20].map((f) => layout.drawnAt(f / 30)!.pictures.in.effects[0].pr)).toEqual([1, 1, 1])
})
