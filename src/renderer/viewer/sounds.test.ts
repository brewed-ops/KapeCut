import { describe, expect, it } from 'vitest'
import { gainAt, gainPoints, playSound, readCut } from './sounds'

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

describe('readCut', () => {
  it('gives only what is there', () => expect(readCut({ file: 'a.wav', to: 2, other: 1 }, 'x')).toEqual({ to: 2 }))
  it.each([[{ from: -1 }, 'x.from'], [{ from: 2, to: 2 }, 'x.to'], [{ to: '3' }, 'x.to'], [{ fadeIn: null }, 'x.fadeIn'], [{ fadeOut: Infinity }, 'x.fadeOut']])('refuses %j by name', (entry, name) =>
    expect(() => readCut(entry, 'x')).toThrow(name))
})
