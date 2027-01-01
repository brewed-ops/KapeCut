import { expect, test } from 'vitest'
import { sceneLayout } from '../viewer/scene-layout'
import type { Audio } from '../viewer/project'
import { outOfStep, placedSounds } from '../viewer/sounds'
import { stripOf, type SceneEntry } from '../viewer/strips'
import type { Speech } from './pauses'
import { endsCut, takenOutAt, piecesOf, putBack, quietIn, silencesOf, withEnds, withoutSilences } from './silences'

const VOICE = 'footage/me.voice.flac'
const voice = (more: Partial<Audio> = {}): Audio => ({ file: VOICE, scene: 'me.html', part: 'clip', start: 0, volume: 1, soft: true, ...more })
const speech = (...said: [number, number][]): Map<string, Speech> => new Map([[VOICE, { speech: said.map(([from, to]) => ({ from, to })), words: [], length: 12 }]])
const TALK = speech([1, 3], [5, 7], [8.5, 11]) // pauses: 0 to 1, 3 to 5, 7 to 8.5, 11 to 12
const [FPS, TOTAL] = [30, 12]
const cuts = (entry: SceneEntry, more: { voices?: Audio[]; heard?: Map<string, Speech>; fps?: number } = {}) => silencesOf({ entry, total: TOTAL, fps: more.fps ?? FPS, voices: more.voices ?? [voice()], heard: more.heard ?? TALK, step: 'normal' })
const seconds = (list: { from: number; to: number }[], fps = FPS) => list.map(({ from, to }) => [from / fps, to / fps].map((n) => +n.toFixed(3)))
const rowsOf = (scenes: SceneEntry[], fps = FPS) => sceneLayout(scenes.map((s) => ({ ...stripOf(s), total: TOTAL })), fps)

test('the silences of a clip are whole Frames of its Strip, and never more than the rule gives', () => {
  expect(seconds(cuts('me.html').silences)).toEqual([[0, 0.7], [3.3, 4.7], [7.3, 8.2], [11.3, 12]])
})

test('a Strip that shows a part of its Scene has the silences of that part, up to its own ends', () => {
  expect(seconds(cuts({ file: 'me.html', from: 3.5, to: 8 }).silences)).toEqual([[0, 1.2], [3.8, 4.5]])
})

test('at another speed they are where the film has them', () => {
  expect(seconds(cuts({ file: 'me.html', speed: 2 }).silences)).toEqual([[0, 0.333], [1.667, 2.333], [3.667, 4.1], [5.667, 6]])
})

test('the voice may begin later in its Scene and at another second of its file; what the Scene shows without it stays', () => {
  // The voice is heard from 2 s of the Scene on, and there it is at second 4 of the file.
  const { silences } = cuts('me.html', { voices: [voice({ start: 2, from: 4, to: 11 })] })
  expect(seconds(silences)).toEqual([[2, 2.7], [5.3, 6.2]])
})

test('two clips in one Scene: nothing is cut while one of them speaks', () => {
  const heard = new Map(TALK).set('footage/you.voice.flac', { speech: [{ from: 3, to: 5 }], words: [], length: 12 })
  expect(seconds(cuts('me.html', { voices: [voice(), voice({ file: 'footage/you.voice.flac' })], heard }).silences)).toEqual([[0, 0.7], [7.3, 8.2], [11.3, 12]])
})

test('a hold has none, and why there is none is said', () => {
  expect(cuts({ file: 'me.html', hold: 2, length: 3 })).toMatchObject({ silences: [], why: 'nobody' })
  expect(cuts('me.html', { heard: speech() })).toMatchObject({ silences: [], why: 'nobody' })
  expect(cuts('me.html', { heard: speech([0, 12]) })).toMatchObject({ silences: [], why: 'close' })
})

test('every piece has the colour, the speed and the effects of the clip, and the first one how it comes in', () => {
  const entry: SceneEntry = { file: 'me.html', color: { look: 'warm' }, effects: [{ kind: 'zoom-in' }, { kind: 'blur', from: 4, to: 6 }], join: { kind: 'fade', length: 0.4 } } as SceneEntry
  const pieces = withoutSilences(entry, TOTAL, FPS, cuts(entry).silences)
  expect(pieces.map((p) => [p.from, p.to])).toEqual([[0.7, 3.3], [4.7, 7.3], [8.2, 11.3]])
  expect(pieces.map((p) => p.color)).toEqual(pieces.map(() => ({ look: 'warm' })))
  expect(pieces.map((p) => p.join)).toEqual([{ kind: 'fade', length: 0.4 }, undefined, undefined])
  // Each Frame has the effects it had: both are as far as they were at the same moment of the Scene.
  const [before, after] = [rowsOf([{ ...stripOf(entry), join: undefined }]), rowsOf(pieces.map((p) => ({ ...p, join: undefined })))]
  for (let f = 0; f < after.frames; f++) {
    const now = after.drawnAt(f / FPS)!.pictures.in
    const was = before.drawnAt(now.sceneTime)!.pictures.in
    expect(now.effects.map((e) => [e.kind, e.pr, e.at].map((v) => (typeof v === 'number' ? +v.toFixed(5) : v))), `Frame ${f}`).toEqual(was.effects.map((e) => [e.kind, e.pr, e.at].map((v) => (typeof v === 'number' ? +v.toFixed(5) : v))))
  }
})

test.each([30, 60])('voice and picture are within one Frame of each other after every cut, at %i fps, and no cut clicks', (fps) => {
  const heard = speech([1.0137, 3.0211], [5.017, 7.0043], [8.513, 11.009])
  const pieces = withoutSilences('me.html', TOTAL, fps, cuts('me.html', { heard, fps }).silences)
  expect(pieces).toHaveLength(3)
  const film = rowsOf(pieces, fps)
  const sounds = placedSounds([voice()], film.strips(), () => 12)
  expect(sounds).toHaveLength(3)
  for (let f = 0; f < film.frames; f++) {
    const t = f / fps
    const on = sounds.filter((s) => s.start <= t + 1e-6 && t < s.start + s.to! - s.from! - 1e-6)
    expect(on, `Frame ${f}`).toHaveLength(1)
    expect(Math.abs(on[0].from! + t - on[0].start - film.locate(t).sceneTime)).toBeLessThan(1 / fps)
    expect(outOfStep(voice(), film.locate(t).sceneTime, [['http://x/me.mp4', film.locate(t).sceneTime]], fps)).toBeUndefined()
  }
  for (const s of sounds) expect([s.fadeIn, s.fadeOut]).toEqual([0.01, 0.01])
})

test('a silence that was taken out is found again and put back, as the clip was', () => {
  const entry: SceneEntry = { file: 'me.html', effects: [{ kind: 'zoom-in' }] } as SceneEntry
  const scenes = ['intro.html', ...withoutSilences(entry, TOTAL, FPS, cuts(entry).silences), 'end.html']
  const at = (list: SceneEntry[]) => (i: number) => takenOutAt(list, i, () => TOTAL, FPS)
  expect(at(scenes)(2).map((g) => [g.after, +g.seconds.toFixed(3)])).toEqual([[1, 1.4], [2, 0.9]])
  expect(at(scenes)(1)).toEqual(at(scenes)(3)) // from any of its pieces
  expect(at(scenes)(0)).toEqual([])
  const one = putBack(scenes, at(scenes)(1)[0], () => TOTAL, FPS)
  expect(one.map((s) => [stripOf(s).from, stripOf(s).to])).toEqual([[undefined, undefined], [0.7, 7.3], [8.2, 11.3], [undefined, undefined]])
  expect(at(one)(1).map((g) => +g.seconds.toFixed(3))).toEqual([0.9])
  expect(rowsOf(one).frames).toBe(rowsOf(scenes).frames + 42)
  const both = putBack(one, at(one)(1)[0], () => TOTAL, FPS)
  expect(both[1]).toEqual({ file: 'me.html', from: 0.7, to: 11.3, effects: [{ kind: 'zoom-in', from: 0, to: 12 }] })
})

test('a piece that was changed since keeps its change when the silence before it comes back', () => {
  const [a, b, c] = withoutSilences('me.html', TOTAL, FPS, cuts('me.html').silences)
  const scenes: SceneEntry[] = [a, { ...b, color: { look: 'warm' } } as SceneEntry, c]
  const next = putBack(scenes, takenOutAt(scenes, 0, () => TOTAL, FPS)[0], () => TOTAL, FPS)
  expect(next.map((s) => [stripOf(s).from, stripOf(s).to])).toEqual([[0.7, 4.7], [4.7, 7.3], [8.2, 11.3]])
  expect(stripOf(next[1]).color).toEqual({ look: 'warm' })
})

test('what was taken out before the first word and after the last comes back too, once it is known what that was', () => {
  const scenes = withoutSilences('me.html', TOTAL, FPS, cuts('me.html').silences)
  const out = (list: SceneEntry[]) => takenOutAt(list, 1, () => TOTAL, FPS, [{ from: 0.2, to: 0.7 }, { from: 11.3, to: 12 }])
  expect(out(scenes).map((g) => [g.after, g.edge, +g.seconds.toFixed(3)])).toEqual([[0, 'start', 0.5], [0, undefined, 1.4], [1, undefined, 0.9], [2, 'end', 0.7]])
  const start = putBack(scenes, out(scenes)[0], () => TOTAL, FPS)
  expect(stripOf(start[0]).from).toBeCloseTo(0.2, 6)
  const end = putBack(start, out(start).at(-1)!, () => TOTAL, FPS)
  expect(stripOf(end[2]).to).toBeUndefined()
  expect(out(end).map((g) => g.edge)).toEqual([undefined, undefined])
})

test('at another speed what comes back is as long as the film has it', () => {
  const scenes = withoutSilences({ file: 'me.html', speed: 2 }, TOTAL, FPS, cuts({ file: 'me.html', speed: 2 }).silences)
  const [one] = takenOutAt(scenes, 0, () => TOTAL, FPS)
  const next = putBack(scenes, one, () => TOTAL, FPS)
  expect(rowsOf(next).frames).toBe(rowsOf(scenes).frames + one.frames)
  expect(one.frames).toBe(20)
})

test('the same clip that is off is no piece of it', () => {
  const [a, b, c] = withoutSilences('me.html', TOTAL, FPS, cuts('me.html').silences)
  expect(takenOutAt([a, { ...b, off: true }, c], 0, () => TOTAL, FPS)).toEqual([])
})

test('a silence at the end goes to the last Frame, also where the clip ends inside one', () => {
  const total = 12.02
  const { silences } = silencesOf({ entry: 'me.html', total, fps: FPS, voices: [voice()], heard: new Map([[VOICE, { ...TALK.get(VOICE)!, length: total }]]), step: 'normal' })
  expect(silences.at(-1)!.to).toBe(sceneLayout([{ file: 'me.html', total }], FPS).frames)
})

test('a voice that begins or ends a little way from its clip leaves no sliver of it', () => {
  const heard = new Map([[VOICE, { ...TALK.get(VOICE)!, length: 11.98 }]])
  expect(seconds(cuts('me.html', { heard }).silences)).toEqual([[0, 0.7], [3.3, 4.7], [7.3, 8.2], [11.3, 12]])
  expect(cuts('me.html', { voices: [voice({ start: 0.02 })] }).silences[0].from).toBe(0)
  // Two Frames, as in a recording of a call.
  expect(seconds(cuts('me.html', { heard: new Map([[VOICE, { ...TALK.get(VOICE)!, length: 11.93 }]]) }).silences).at(-1)).toEqual([11.3, 12])
  expect(cuts('me.html', { voices: [voice({ start: 0.07 })] }).silences[0].from).toBe(0)
})

/** The Scenes with everything put back that is offered, from any piece, and what of the clip is then in the film. */
const allBack = (scenes: SceneEntry[], ends: { from: number; to: number }[]) => {
  for (let i = 0; i < scenes.length; ) {
    const [one] = takenOutAt(scenes, i, () => TOTAL, FPS, ends)
    if (one) scenes = putBack(scenes, one, () => TOTAL, FPS)
    else i++
  }
  return scenes.map((s) => [stripOf(s).from ?? 0, stripOf(s).to ?? TOTAL].map((t) => +t.toFixed(3)))
}
const cutUp = (entry: SceneEntry, ends: { from: number; to: number }[] = [], heard = TALK) => {
  const { silences } = cuts(entry, { heard })
  return { pieces: withoutSilences(entry, TOTAL, FPS, silences) as SceneEntry[], ends: withEnds(ends, endsCut(entry, TOTAL, FPS, silences)) }
}

test('Put back brings no speech twice: the speaker was cut out in one of the pieces since', () => {
  const { pieces, ends } = cutUp('me.html')
  const without = (n: number) => allBack(pieces.map((p, i) => (i === n ? { ...stripOf(p), file: 'me.cut-out.html' } : p)), ends)
  expect(without(0)).toEqual([[0, 4.7], [4.7, 12]])
  expect(without(1)).toEqual([[0, 4.7], [4.7, 8.2], [8.2, 12]])
  expect(without(2)).toEqual([[0, 8.2], [8.2, 12]])
})

test('Put back brings no speech twice: the clip is in the film twice, or in two parts with something between them', () => {
  const one = cutUp({ file: 'me.html', to: 6 })
  const two = cutUp({ file: 'me.html', from: 6 }, one.ends)
  expect(allBack([...one.pieces, 'other.html', ...two.pieces], two.ends)).toEqual([[0, 6], [0, 12], [6, 12]])
  const whole = cutUp('me.html')
  expect(allBack([...whole.pieces, 'me.html'], whole.ends)).toEqual([[0, 12], [0, 12]])
})

test('Put back brings no speech twice, and loses nothing: silences were cut a second time in one piece', () => {
  const first = cutUp('me.html')
  const again = cutUp(first.pieces[2], first.ends, speech([1, 3], [5, 7], [8.5, 9.2], [10.2, 10.6]))
  const scenes = [...first.pieces.slice(0, 2), ...again.pieces]
  expect(scenes.length).toBeGreaterThan(3)
  expect(allBack(scenes, again.ends)).toEqual([[0, 12]])
})

test('the pieces of a clip whose silences were cut belong together; what was split by hand does not', () => {
  const quiet = quietIn([voice()], TALK)
  const of = (scenes: SceneEntry[], i: number) => piecesOf(scenes, i, () => TOTAL, FPS, quiet)
  const { pieces } = cutUp('me.html')
  const film = ['intro.html', ...pieces, 'me.html']
  for (const i of [1, 2, 3]) expect(of(film, i)).toEqual([1, 2, 3])
  expect([of(film, 0), of(film, 4)]).toEqual([[0], [4]]) // another clip, and this one once more
  // Split by hand, and with something said taken out by hand
  expect(of([{ file: 'me.html', to: 6 }, { file: 'me.html', from: 6 }], 0)).toEqual([0])
  expect(of([{ file: 'me.html', to: 4 }, { file: 'me.html', from: 7.5 }], 1)).toEqual([1])
  const [a, b, c] = pieces.map(stripOf)
  expect(of([a, { ...b, to: 6 }, { ...b, from: 6 }, c], 0)).toEqual([0, 1])
  // One of them has its speaker cut out already: the others still belong together
  expect(of([a, { ...b, file: 'me.cut-out.html' }, c], 0)).toEqual([0, 2])
  expect(quietIn([], TALK)({ from: 3.3, to: 4.7 })).toBe(false) // without a voice nobody knows
})
