import { expect, test } from 'vitest'
import { cutWithClips, faded, freed, leftAlone, lineMoved, louder, loudest, pointAdded, pointAt, pointMoved, pointRange, pointRemoved, slipped, slipRange, split, trimmed, trimRange, voiceLike } from './sound-edits'

const F = 1 / 30
const plain = { file: 'a.wav', start: 2, volume: 0.5 } // of a file 10 s long: on from 2 to 12

test('a trim at the start moves both the start and the moment of the file, one at the end only that', () => {
  expect(trimmed(plain, 10, 'start', 3.5, F)).toEqual({ ...plain, start: 3.5, from: 1.5 })
  expect(trimmed(plain, 10, 'end', 9, F)).toEqual({ ...plain, to: 7 })
})

test('trimmed back out it is the plain sound it was, and never longer than its file or shorter than a Frame', () => {
  const cut = { ...plain, start: 3, from: 1, to: 5 }
  expect(trimmed(trimmed(cut, 10, 'start', -4, F), 10, 'end', 99, F)).toEqual(plain)
  expect(trimmed(cut, 10, 'start', 50, F)).toEqual({ ...cut, start: 6.966667, from: 4.966667 })
  expect(trimmed(cut, 10, 'end', 0, F)).toEqual({ ...cut, to: 1.033333 })
  expect(trimRange({ ...plain, start: 0.5, from: 3 }, 10, 'start', F)[0]).toBe(0) // not before the film
})

test('a slip plays another piece, as long, in the same place, as far as the file goes', () => {
  const cut = { ...plain, from: 2, to: 5 }
  expect(slipped(cut, 10, 0.5)).toEqual({ ...cut, from: 1.5, to: 4.5 })
  expect(slipped(cut, 10, 9)).toEqual({ ...plain, to: 3 })
  expect(slipped(cut, 10, -9)).toEqual({ ...plain, from: 7 })
  expect(slipRange(cut, 10)).toEqual([-5, 2])
  expect(slipped(plain, 10, 1)).toEqual(plain)
})

test('a fade stops where the other begins, and 0 takes it out', () => {
  const both = { ...plain, fadeIn: 1, fadeOut: 2 }
  expect(faded(plain, 10, 'start', 1.5)).toEqual({ ...plain, fadeIn: 1.5 })
  expect(faded(both, 10, 'end', 20)).toEqual({ ...plain, fadeIn: 1, fadeOut: 9 })
  expect(faded(both, 10, 'start', 0)).toEqual({ ...plain, fadeOut: 2 })
})

test('a split gives each piece the fade at its own end, and together they are the sound it was', () => {
  const a = { ...plain, from: 1, to: 5, fadeIn: 0.5, fadeOut: 1 }
  expect(split(a, 10, 4)).toEqual([{ ...plain, from: 1, to: 3, fadeIn: 0.5 }, { ...plain, start: 4, from: 3, to: 5, fadeOut: 1 }])
  expect(split(plain, 10, 4)).toEqual([{ ...plain, to: 2 }, { ...plain, start: 4, from: 2 }])
  expect([split(plain, 10, 2), split(plain, 10, 12), split(plain, 10, 1)]).toEqual([undefined, undefined, undefined])
})

// Volume points (#100): at 3 s and 6 s of the file, on at 5 s and 8 s of the film.
const points = [{ time: 3, volume: 1 }, { time: 6, volume: 0.25 }]
const drawn = { ...plain, points }

test('the points stay with their moment of the sound: a trim, a slip and a fade leave them, and both halves of a split keep them all', () => {
  expect(trimmed(drawn, 10, 'start', 6, F)).toEqual({ ...drawn, start: 6, from: 4 })
  expect(slipped({ ...drawn, to: 7 }, 10, -1)).toEqual({ ...drawn, from: 1, to: 8 })
  expect(faded(drawn, 10, 'start', 1)).toEqual({ ...drawn, fadeIn: 1 })
  expect(split(drawn, 10, 6)).toEqual([{ ...drawn, to: 4 }, { ...drawn, start: 6, from: 4 }]) // so pulling an end back out finds its line again
})

test('a new point is on the line, so nothing sounds different until it is moved', () => {
  expect(pointAdded(plain, 10, 5)).toEqual({ ...plain, points: [{ time: 3, volume: 0.5 }] })
  expect(pointAdded(drawn, 10, 6)).toEqual({ ...plain, points: [points[0], { time: 4, volume: 0.75 }, points[1]] })
  expect([pointAdded(plain, 10, 1), pointAdded(plain, 10, 13), pointAdded(drawn, 10, 5)]).toEqual([undefined, undefined, undefined])
})

test('a point moves between its neighbours, inside the piece, from silent to full', () => {
  expect(pointMoved(drawn, 10, 1, 9, 0.6)).toEqual({ ...plain, points: [points[0], { time: 7, volume: 0.6 }] })
  expect(pointMoved(drawn, 10, 1, 1, -3).points![1]).toEqual({ time: 3.001, volume: 0 })
  expect(pointMoved(drawn, 10, 0, 1, 7).points![0]).toEqual({ time: 0, volume: 3 }) // three times as loud at most
  expect(pointRange({ ...drawn, from: 1, to: 7 }, 10, 1)).toEqual([4.001, 8])
})

test('a point goes; the last one leaves its volume behind, so the level stays where it was', () => {
  expect(pointRemoved(drawn, 0)).toEqual({ ...plain, points: [points[1]] })
  expect(pointRemoved({ ...plain, points: [points[1]] }, 0)).toEqual({ ...plain, volume: 0.25 })
})

test('the last point of music that goes down under a voice: it is as loud as it was, and KapeCut leaves it alone', () => {
  const music = { ...plain, down: 0.75, points: [{ time: 0, volume: 0.125 }] }
  expect(pointRemoved(music, 0)).toEqual({ ...plain, down: 0 })
  expect(pointRemoved({ ...music, points: [...music.points, points[1]] }, 0)).toEqual({ ...music, points: [points[1]] }) // not the last
  expect(leftAlone(music)).toMatch(/^That was the last volume point of a\.wav, so KapeCut leaves this music alone/)
  expect([leftAlone(drawn), leftAlone({ ...plain, points: [points[1]] })]).toEqual([undefined, undefined])
})

test('the line moves up or down: the whole of a plain one, the two points around where it is taken', () => {
  expect(lineMoved(plain, 10, 5, 0.2)).toEqual({ ...plain, volume: 0.7 })
  expect(lineMoved(plain, 10, 5, -2)).toEqual({ ...plain, volume: 0 })
  const three = { ...plain, points: [...points, { time: 8, volume: 0.5 }] }
  expect(lineMoved(three, 10, 6, -0.5)).toEqual({ ...plain, points: [{ time: 3, volume: 0.5 }, { time: 6, volume: 0 }, three.points[2]] })
  expect(lineMoved(three, 10, 3, -0.5).points).toEqual([{ time: 3, volume: 0.5 }, ...three.points.slice(1)]) // before the first
})

test('louder and quieter change what music comes back to when KapeCut placed its points', () => {
  expect(loudest(drawn)).toBe(1)
  expect(loudest(drawn, true)).toBe(plain.volume)
  expect(louder(drawn, 0.05, true)).toEqual({ ...drawn, volume: 0.55 })
})

test('louder and quieter keep the shape of the line', () => {
  expect(louder(plain, 0.05)).toEqual({ ...plain, volume: 0.55 })
  expect(louder(drawn, -0.5)).toEqual({ ...plain, points: [{ time: 3, volume: 0.5 }, { time: 6, volume: 0.125 }] })
  expect(louder(drawn, 0.05).points!.map((p) => p.volume)).toEqual([1.05, 0.2625])
  expect(louder({ ...plain, volume: 3 }, 0.05)).toEqual({ ...plain, volume: 3 })
  expect(louder({ ...plain, volume: 0, points: [{ time: 1, volume: 0 }] }, 0.05).points).toEqual([{ time: 1, volume: 0.05 }])
})

test('the point at a moment of the film, half a Frame off at most', () => {
  expect([pointAt(drawn, 10, 5.01, F / 2), pointAt(drawn, 10, 5.1, F / 2), pointAt(plain, 10, 5, F / 2), pointAt({ ...drawn, from: 4 }, 10, 1, F / 2)]).toEqual([0, undefined, undefined, undefined])
})

test("of a clip's voice only how loud it is can change: the entry keeps its Scene and times, another time is refused (ADR 0017)", () => {
  const voice = { file: 'me.voice.flac', scene: 'a.html', start: 0.5, from: 12, to: 15, volume: 1 }
  const piece = { file: 'me.voice.flac', start: 7, from: 12, to: 14, volume: 1 } // as the film shows it now
  expect(voiceLike(voice, piece, { ...piece, volume: 0.4 })).toEqual({ ...voice, volume: 0.4 })
  const points = [{ time: 13, volume: 0.2 }]
  expect(voiceLike(voice, piece, { ...piece, points })).toEqual({ ...voice, points })
  expect(voiceLike({ ...voice, points }, { ...piece, points }, piece)).toEqual(voice)
  for (const next of [{ ...piece, start: 7.1 }, { ...piece, from: 12.5 }, { ...piece, fadeIn: 0.2 }]) expect(voiceLike(voice, piece, next)).toBeUndefined()
})

test('the sound of a clip over the film is cut as the clip is, and comes back with it', () => {
  const clip = { id: 'clip-1', file: 'footage/a.mp4', from: 2, to: 8, start: 0, speed: 1 }
  const [other, sound] = [{ file: 'song.wav', start: 0, volume: 1 }, { file: 'footage/a.voice.flac', start: 2, volume: 2, soft: true, to: 6 }]
  const cut = (audio: object[], was: object, now: object, long = 10) => cutWithClips(audio as never, [was as never], [now as never], () => long, F)
  const later = { ...clip, from: 3.5, start: 1.5 }
  expect(cut([other, sound], clip, later)).toEqual([other, { ...sound, start: 3.5, from: 1.5 }])
  expect(cut(cut([sound], clip, later)!, later, clip)).toEqual([sound])
  expect(cut([sound], clip, { ...clip, to: 5 })).toEqual([{ ...sound, to: 3 }])
  // The file is shorter than the clip stands: its sound ends with the file, and is cut once the clip ends before that.
  const { to: _, ...whole } = sound
  expect(cut([whole], clip, { ...clip, to: 5 }, 4)).toEqual([{ ...whole, to: 3 }])
  expect(cut([{ ...whole, to: 3 }], { ...clip, to: 5 }, clip, 4)).toEqual([whole])
  // Moved alone, taken apart by hand, locked, or the voice of a Scene: it stays.
  expect(cut([sound], clip, { ...clip, from: 3, to: 9 })).toBeUndefined()
  for (const more of [{ start: 2.5 }, { from: 1 }, { locked: true }, { scene: 'a.html' }]) expect(cut([{ ...sound, ...more }], clip, later)).toBeUndefined()
  // A copy of the clip beside it does not cut it a second time.
  expect(cutWithClips([sound], [clip, { ...clip, id: 'clip-2' }], [clip, { ...later, id: 'clip-2' }], () => 10, F)).toBeUndefined()
})

test('a voice taken off its clip is where it was heard, and one that is heard nowhere stays', () => {
  const [on, off, song] = [{ file: 'a.flac', scene: 'a.html', start: 0, volume: 1, soft: true }, { file: 'b.flac', scene: 'b.html', start: 0, volume: 1 }, { file: 'song.wav', start: 0, volume: 1 }]
  const placed = (a: object) => (a === on ? [{ file: 'a.flac', start: 0, from: 0, to: 1, volume: 1, soft: true, entry: 0 }, { file: 'a.flac', start: 4, from: 1, to: 2, volume: 1, entry: 0 }] : [])
  expect(freed([off, on, song], [0, 1], placed as never)).toEqual({ audio: [off, { file: 'a.flac', start: 0, from: 0, to: 1, volume: 1 }, { file: 'a.flac', start: 4, from: 1, to: 2, volume: 1 }, song], made: [1, 2] })
  expect(freed([off], [0], placed as never)).toEqual({ audio: [off], made: [] })
})
