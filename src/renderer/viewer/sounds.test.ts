import { describe, expect, it } from 'vitest'
import { sceneLayout } from './scene-layout'
import { gainAt, gainPoints, outOfStep, pacedFile, placedSounds, playSound, readCut } from './sounds'
import { stripOf, type SceneEntry } from './strips'

const sound = (more = {}) => ({ file: 'a.wav', volume: 1, ...more })
const loud = (more: object, duration: number, ...times: number[]) => {
  const s = sound(more)
  const points = gainPoints(s, playSound(s, duration))
  return times.map((t) => +gainAt(points, t).toFixed(4))
}

describe('playSound', () => {
  it('a plain sound plays its whole file', () => expect(playSound(sound(), 4)).toEqual({ from: 0, len: 4, fadeIn: 0, fadeOut: 0, problem: undefined }))
  it('from and to are times in the file; without to it plays to the end, also of a file that got longer', () => {
    expect(playSound(sound({ from: 1, to: 2.5 }), 4)).toMatchObject({ from: 1, len: 1.5 })
    expect(playSound(sound({ from: 1 }), 4)).toMatchObject({ from: 1, len: 3 })
    expect(playSound(sound({ from: 1 }), 6)).toMatchObject({ len: 5 })
  })
  it('a file that got shorter ends where it ends, or plays nothing, and says so', () => {
    expect(playSound(sound({ from: 1, to: 3 }), 2)).toMatchObject({ len: 1, problem: 'It should play until 3.00s of the file, but a.wav is only 2.00s long now, so it ends there' })
    expect(playSound(sound({ from: 3 }), 2)).toMatchObject({ len: 0, problem: 'It should start at 3.00s of the file, but a.wav is only 2.00s long now, so nothing plays' })
  })
  it('fades that do not both fit get shorter alike, so they never cross', () => {
    expect(playSound(sound({ fadeIn: 3, fadeOut: 1 }), 2)).toMatchObject({ fadeIn: 1.5, fadeOut: 0.5 })
    expect(playSound(sound({ from: 9, fadeIn: 3 }), 2)).toMatchObject({ len: 0, fadeIn: 0 })
  })
})

describe('how loud it is', () => {
  it('its volume all through without fades', () => expect(loud({ volume: 0.4 }, 4, 0, 2, 4)).toEqual([0.4, 0.4, 0.4]))
  it('up from silence, its volume between, down to silence at the end of the piece', () => {
    expect(loud({ volume: 0.5, fadeIn: 1, fadeOut: 2 }, 5, 0, 0.5, 1, 2, 3, 4, 5)).toEqual([0, 0.25, 0.5, 0.5, 0.5, 0.25, 0])
    expect(loud({ from: 1, to: 3, fadeOut: 1 }, 5, 0, 1, 1.5, 2)).toEqual([1, 1, 0.5, 0])
  })
  it('fades that meet have one point at the top', () => {
    const s = sound({ fadeIn: 1, fadeOut: 1 })
    expect(gainPoints(s, playSound(s, 2))).toEqual([{ time: 0, gain: 0 }, { time: 1, gain: 1 }, { time: 2, gain: 0 }])
  })
  it('a fade in still works when nobody knows how long the file is', () => expect(loud({ fadeIn: 1, fadeOut: 1 }, Infinity, 0.5, 100)).toEqual([0.5, 1]))
})

describe('volume points', () => {
  const points = [{ time: 2, volume: 1 }, { time: 4, volume: 0.2 }]
  it('a straight line between two, level before the first and after the last; they say how loud, not volume', () =>
    expect(loud({ volume: 0.5, points }, 10, 0, 2, 3, 4, 9)).toEqual([1, 1, 0.6, 0.2, 0.2]))
  it('one point is as loud all through', () => expect(loud({ points: [{ time: 7, volume: 0.3 }] }, 4, 0, 4)).toEqual([0.3, 0.3]))
  it('they stay with their moment of the file, wherever the piece starts and ends', () => {
    expect(loud({ points, from: 3 }, 10, 0, 0.5, 1, 5)).toEqual([0.6, 0.4, 0.2, 0.2])
    expect(loud({ points, to: 3 }, 10, 2, 2.5, 3)).toEqual([1, 0.8, 0.6])
  })
  it('a fade goes over them: silent at its ends, the line itself where it is over', () => {
    const [start, half, top, late, end] = loud({ points, fadeIn: 3, fadeOut: 2 }, 6, 0, 1, 3, 5, 6)
    expect([start, top, late, end]).toEqual([0, 0.6, 0.1, 0])
    expect(half).toBeCloseTo(1 / 3, 3)
    // Half way up a slope, both count: 2.5 s is 0.8 on the line and 5/6 of the fade.
    expect(loud({ points, fadeIn: 3 }, 6, 2.5)[0]).toBeCloseTo((0.8 * 5) / 6, 2)
  })
  it('works when nobody knows how long the file is', () => expect(loud({ points }, Infinity, 3, 100)).toEqual([0.6, 0.2]))
  it('its times go up, so nothing divides by nothing, whatever the points and fades', () => {
    for (const more of [{ points, fadeIn: 2, fadeOut: 2 }, { points, from: 2, to: 4, fadeIn: 1, fadeOut: 1 }, { points: [{ time: 1, volume: 0 }, { time: 1.0000001, volume: 1 }] }]) {
      const s = sound(more)
      const list = gainPoints(s, playSound(s, 4))
      for (const [i, p] of list.entries()) expect(p.time).toBeGreaterThan(i ? list[i - 1].time : -1)
    }
  })
  it('a muted sound is silent all through', () => expect(loud({ points, muted: true, fadeIn: 1 }, 5, 0, 3)).toEqual([0, 0]))
})

describe('readCut', () => {
  it('keeps the volume points, mute and lock, and leaves out what says nothing', () => {
    const points = [{ time: 0, volume: 0 }, { time: 1, volume: 1 }]
    expect(readCut({ points, muted: true, locked: true }, 'x')).toEqual({ points, muted: true, locked: true })
    expect(readCut({ points: [], muted: false, locked: false }, 'x')).toEqual({})
  })
  it.each([
    [{ points: 1 }, 'x.points'], [{ points: [{ time: -1, volume: 1 }] }, 'x.points[0].time'], [{ points: [{ time: 1, volume: 4 }] }, 'x.points[0].volume'], [{ points: [null] }, 'x.points[0]'],
    [{ points: [{ time: 1, volume: 1 }, { time: 1, volume: 0 }] }, 'x.points[1].time'], [{ muted: 'yes' }, 'x.muted'], [{ locked: 1 }, 'x.locked'],
  ])('refuses %j by name', (entry, name) => expect(() => readCut(entry, 'x')).toThrow(name))
  it('keeps how far music goes down under a voice, also when that is not at all', () => {
    expect(readCut({ down: 0.75 }, 'x')).toEqual({ down: 0.75 })
    expect(readCut({ down: 0 }, 'x')).toEqual({ down: 0 })
    for (const down of [1.1, -0.1, true, null]) expect(() => readCut({ down }, 'x')).toThrow('x.down')
  })
  it('gives only what is there', () => expect(readCut({ file: 'a.wav', to: 2, other: 1 }, 'x')).toEqual({ to: 2 }))
  it.each([[{ from: -1 }, 'x.from'], [{ from: 2, to: 2 }, 'x.to'], [{ to: '3' }, 'x.to'], [{ fadeIn: null }, 'x.fadeIn'], [{ fadeOut: Infinity }, 'x.fadeOut']])('refuses %j by name', (entry, name) =>
    expect(() => readCut(entry, 'x')).toThrow(name))
})

// A clip's voice (ADR 0017): second 10 of the clip is on screen at Scene time 1, and it goes on for 4 seconds.
describe('a clip\'s voice goes where its picture is', () => {
  const FPS = 30
  const voice = { file: 'me.flac', scene: 'a.html', start: 1, from: 10, to: 14, volume: 1 }
  const totals: Record<string, number> = { 'a.html': 6, 'b.html': 2 }
  const film = (...scenes: SceneEntry[]) => sceneLayout(scenes.map((s) => ({ ...stripOf(s), total: totals[stripOf(s).file] })), FPS)
  const heard = (layout: ReturnType<typeof film>, sounds: object[] = [voice]) => placedSounds(sounds as never, layout.strips()).map(({ start, from = 0, to }) => [start, from, to!].map((n) => +n.toFixed(6)))

  it('in a whole Scene, wherever that is in the film', () => {
    expect(heard(film('a.html'))).toEqual([[1, 10, 14]])
    expect(heard(film('b.html', 'a.html'))).toEqual([[3, 10, 14]])
  })
  it('trimmed, split, slipped and used twice with it, never a Frame off', () => {
    expect(heard(film({ file: 'a.html', from: 2, to: 3 }))).toEqual([[0, 11, 12]])
    expect(heard(film({ file: 'a.html', to: 2 }, 'b.html', { file: 'a.html', from: 2 }))).toEqual([[1, 10, 11], [4, 11, 14]])
    expect(heard(film('a.html', 'a.html'))).toEqual([[1, 10, 14], [7, 10, 14]])
  })
  it('for every Frame of a cut film the voice is at the very second its picture is of', () => {
    const layout = film({ file: 'a.html', from: 1.234567, to: 3.3 }, 'b.html', { file: 'a.html', hold: 2, length: 0.5 }, { file: 'a.html', from: 2 })
    const pieces = placedSounds([voice] as never, layout.strips())
    for (let f = 0; f < layout.frames; f++) {
      const { file, sceneTime, scene } = layout.locate(f / FPS)
      const piece = pieces.find((p) => p.start <= f / FPS + 1e-6 && f / FPS < p.start + p.to! - (p.from ?? 0) - 1e-6)
      const speaks = file === 'a.html' && scene !== 2 && sceneTime >= 1 - 1e-6 && sceneTime < 5 - 1e-6
      expect(!!piece, `Frame ${f}`).toBe(speaks)
      if (piece) expect(Math.abs((piece.from ?? 0) + f / FPS - piece.start - (10 + sceneTime - 1)), `Frame ${f}`).toBeLessThan(1e-5)
    }
  })
  it('silent on a hold, at another speed, turned off and out of the film', () => {
    expect(heard(film({ file: 'a.html', hold: 2, length: 1 }))).toEqual([])
    expect(heard(film({ file: 'a.html', speed: 2 }))).toEqual([])
    expect(heard(film({ file: 'a.html', off: true }, 'b.html'))).toEqual([])
    expect(heard(film('b.html'))).toEqual([])
  })
  it('a fade is at the voice\'s own ends, not at each cut, and the length of the file is the end without "to"', () => {
    const { to: _, ...open } = voice
    const layout = film({ file: 'a.html', to: 2 }, { file: 'a.html', from: 2 })
    const [a, b] = placedSounds([{ ...open, fadeIn: 0.2, fadeOut: 0.3 }] as never, layout.strips(), () => 12.5)
    expect([a.fadeIn, a.fadeOut, b.fadeIn, b.fadeOut]).toEqual([0.2, undefined, undefined, 0.3])
    expect(b.to).toBeCloseTo(12.5)
  })
  it('other sounds stay as they are, and each piece says which entry it is of', () => {
    const music = { file: 'music.mp3', start: 0.5, volume: 0.3 }
    expect(placedSounds([music, voice] as never, film('a.html', 'a.html').strips()).map((s) => [s.file, s.start, s.entry])).toEqual([['music.mp3', 0.5, 0], ['me.flac', 1, 1], ['me.flac', 7, 1]])
  })
  it('a soft sound begins at its beat and rings out: past the cut, and the same at another speed; without its beat it is silent (ADR 0039)', () => {
    const bell = { file: 'soft-sounds/bell-1.wav', scene: 'a.html', start: 5.8, volume: 1 }
    const at = (...scenes: SceneEntry[]) => placedSounds([bell] as never, film(...scenes).strips(), () => 1.1).map(({ start, from, to }) => [start, from!, to!].map((n) => +n.toFixed(6)))
    expect(at('a.html', 'b.html')).toEqual([[5.8, 0, 1.1]])
    expect(at('b.html', { file: 'a.html', speed: 2 })).toEqual([[4.9, 0, 1.1]])
    expect(at({ file: 'a.html', to: 5 }, { file: 'a.html', from: 5 })).toEqual([[5.8, 0, 1.1]])
    expect(at({ file: 'a.html', to: 5 }, { file: 'a.html', hold: 5.8, length: 1 })).toEqual([])
  })
  it('is read with its Scene and Part, and a Part without a Scene is refused', () => {
    expect(readCut({ scene: 'a.html', part: 'me' }, 'audio[0]')).toEqual({ scene: 'a.html', part: 'me' })
    expect(() => readCut({ part: 'me' }, 'audio[0]')).toThrow('audio[0].part')
    expect(() => readCut({ scene: 3 }, 'audio[0]')).toThrow('audio[0].scene')
  })
})

it('two sounds never share one file at another speed, and its name is no longer than a disk takes', () => {
  const names = ['footage/ป่า.voice.flac', 'footage/ป้า.voice.flac', 'footage/a b.wav', 'footage/a_b.wav', 'footage/a/b.wav', `${'long '.repeat(40)}1.wav`, `${'long '.repeat(40)}2.wav`, 'ก่'.repeat(80)]
  const files = names.flatMap((f) => [pacedFile(f, 2), pacedFile(f, 0.5)])
  expect(new Set(files).size).toBe(files.length)
  for (const f of files) expect(new TextEncoder().encode(f.split('/').pop()).length).toBeLessThan(210) // and the name of the half-made one is 41 more
  expect(pacedFile('./footage//a.wav', 2)).toBe(pacedFile('footage/a.wav', 2))
})

it('holds a voice to its clip, and to the cut-out of its speaker', () => {
  const voice = { file: 'footage/talk.voice.flac', scene: 'talk.html', start: 0, volume: 1 }
  const at = (name: string, second: number) => outOfStep(voice, 2, [[`http://x/project/footage/${name}`, second]], 30)
  for (const name of ['talk.mp4', 'talk.cut-out.webm', 'talk.cut-out-2.webm']) {
    expect(at(name, 2)).toBeUndefined()
    expect(at(name, 2.5)).toContain('not in step')
  }
  expect(at('other.cut-out.webm', 2.5)).toBeUndefined()
})
