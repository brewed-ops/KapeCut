import { describe, expect, test } from 'vitest'
import type { Span } from '../../renderer/viewer/loud'
import type { Audio } from '../../renderer/viewer/project'
import { sceneLayout } from '../../renderer/viewer/scene-layout'
import { gainAt, gainPoints, playSound } from '../../renderer/viewer/sounds'
import { stripOf, type SceneEntry } from '../../renderer/viewer/strips'
import { withMusicDown } from './place'

const [VOICE, SONG] = ['footage/me.voice.flac', 'footage/song.mp3']
const voice: Audio = { file: VOICE, scene: 'talk.html', start: 0, volume: 1 }
const song: Audio = { file: SONG, start: 0, volume: 0.8, down: 0.75 }
type Film = { scenes?: SceneEntry[]; audio?: Audio[]; spoken?: Record<string, Span[]>; fresh?: string[]; loudness?: Record<string, number>; ours?: (p: unknown) => boolean }
const lay = ({ scenes = ['talk.html'], audio = [voice, song], spoken = { [VOICE]: [[3, 5]] }, fresh = [], loudness = {}, ours = () => true }: Film = {}) => {
  const strips = sceneLayout(scenes.map((s) => ({ ...stripOf(s), total: 20 })), 30).strips()
  return withMusicDown(audio, { strips, lengths: { [VOICE]: 20, [SONG]: 60 }, spoken: new Map(Object.entries(spoken)), fresh: new Set(fresh), loudness: new Map(Object.entries(loudness)) }, ours)
}
/** How loud the music is at a second of the film, by the rule playback and the Export share. */
const loud = (audio: Audio[], t: number, n = audio.findIndex((a) => a.file === SONG)) => {
  const play = playSound(audio[n], 60)
  return +gainAt(gainPoints(audio[n], play), t - audio[n].start).toFixed(3)
}

describe('where the music is down', () => {
  test('before the first word until after the last, and as loud as before away from the voice', () => {
    const audio = lay()
    expect([0, 2.4, 2.85, 3, 4, 5, 5.2, 6.2, 15].map((t) => loud(audio, t))).toEqual([0.8, 0.8, 0.2, 0.2, 0.2, 0.2, 0.2, 0.8, 0.8])
    expect(audio[0]).toBe(voice)
  })
  test('softly: no step from one moment to the next', () => {
    const audio = lay()
    for (let t = 0; t < 10; t += 0.05) expect(Math.abs(loud(audio, t + 0.05) - loud(audio, t))).toBeLessThan(0.1)
  })
  test('it stays down through short breaths, and comes back in a long pause', () => {
    const audio = lay({ spoken: { [VOICE]: [[1, 2], [2.6, 4], [5.9, 7], [12, 13]] } })
    for (let t = 1; t <= 7; t += 0.1) expect(loud(audio, t)).toBe(0.2)
    expect([9.5, 12].map((t) => loud(audio, t))).toEqual([0.8, 0.2])
  })
  test('a voice from the first moment on: it begins down', () => {
    expect(loud(lay({ spoken: { [VOICE]: [[0, 2]] } }), 0)).toBe(0.2)
  })
  test('a Voice recording over the film and a Line of the Speaker count as a clip does', () => {
    const [recording, line] = ['footage/talk.m4a', 'voice/talk-1.flac']
    const audio = lay({ audio: [{ file: recording, start: 2, volume: 1 }, { file: line, scene: 'talk.html', start: 10, volume: 1 }, song], spoken: { [recording]: [[1, 2]], [line]: [[0, 1]] } })
    expect([1, 3, 4, 7, 10, 11].map((t) => loud(audio, t))).toEqual([0.8, 0.2, 0.2, 0.8, 0.2, 0.2])
  })
  test('a muted voice, or one whose clip is off, turns nothing down', () => {
    expect(lay({ audio: [{ ...voice, muted: true }, song] })[1]).toEqual(song)
    expect(lay({ scenes: [{ file: 'talk.html', off: true }, 'b.html'] })[1]).toEqual(song)
  })
  test('one slider: how far down', () => {
    expect(loud(lay({ audio: [voice, { ...song, down: 0.5 }] }), 4)).toBe(0.4)
    expect(loud(lay({ audio: [voice, { ...song, down: 1 }] }), 4)).toBe(0)
  })
})

describe('as far under a soft voice as under a loud one', () => {
  const at = (music: number, voices: Record<string, number>, more: Film = {}) => lay({ loudness: { [SONG]: music, ...voices }, ...more })
  /** How far the music is under what its file would be at a volume of 1, in dB. */
  const under = (audio: Audio[], t: number) => 20 * Math.log10(loud(audio, t))
  test('music louder than the voice ends 12 dB under it, and is as loud as before away from it', () => {
    const audio = at(-12, { [VOICE]: -30 })
    expect(-12 + under(audio, 4)).toBeCloseTo(-30 - 12, 0)
    expect(loud(audio, 10)).toBe(0.8)
    expect(-12 + under(at(-12, { [VOICE]: -30 }, { audio: [voice, { ...song, down: 0.5 }] }), 4)).toBeCloseTo(-30 - 6, 0)
  })
  test('a voice made louder or softer in the film counts as it is heard', () => {
    expect(-12 + under(at(-12, { [VOICE]: -30 }, { audio: [{ ...voice, volume: 2 }, song] }), 4)).toBeCloseTo(-24 - 12, 0)
  })
  test('soft music under a loud voice goes down as far as it always did, and so it does when one of them is not known', () => {
    expect(loud(at(-30, { [VOICE]: -16 }), 4)).toBe(0.2)
    expect(loud(at(-12, {}), 4)).toBe(0.2)
    expect(loud(lay({ loudness: { [VOICE]: -40 } }), 4)).toBe(0.2)
    expect(loud(at(-12, { [VOICE]: -30 }, { audio: [{ ...voice, volume: 0 }, song] }), 4)).toBe(0.2)
  })
  test('a loud and a soft voice each have their own; in one breath the soft one counts', () => {
    const friend = 'footage/friend.m4a'
    const both = (start: number) => at(-12, { [VOICE]: -12, [friend]: -32 }, { audio: [voice, { file: friend, start, volume: 1 }, song], spoken: { [VOICE]: [[3, 5]], [friend]: [[0, 1]] } })
    const apart = both(12)
    expect([loud(apart, 4), loud(apart, 12.5)]).toEqual([0.2, 0.025])
    expect(loud(both(6), 4)).toBe(0.025)
  })
  test('a soft voice all the way through: one level, and placed again the same', () => {
    const more = { spoken: { [VOICE]: [[0, 20]] as Span[] }, audio: [voice, { ...song, to: 15 }] }
    const once = at(-12, { [VOICE]: -32 }, more)
    expect(once[1].points).toEqual([{ time: 0, volume: 0.025 }])
    expect(at(-12, { [VOICE]: -32 }, { ...more, audio: once })).toEqual(once)
  })
})

describe('after an edit', () => {
  test('a clip cut into several Strips, its silences out: down where each piece speaks now', () => {
    // Seconds 0-6 and 12-20 of the clip are left, so what is said at 14 is heard at 8.
    const audio = lay({ scenes: [{ file: 'talk.html', to: 6 }, { file: 'talk.html', from: 12 }], spoken: { [VOICE]: [[1, 2], [8, 9], [14, 15]] } })
    expect([1, 2, 5, 8, 9, 12].map((t) => loud(audio, t))).toEqual([0.2, 0.2, 0.8, 0.2, 0.2, 0.8])
  })
  test('a clip that comes later, or plays twice as fast', () => {
    const later = lay({ scenes: ['b.html', 'talk.html'] })
    expect([3, 23, 25].map((t) => loud(later, t))).toEqual([0.8, 0.2, 0.2])
    const fast = lay({ scenes: [{ file: 'talk.html', speed: 2 }], audio: [{ ...voice, paced: true }, song], spoken: { [VOICE]: [[12, 16]] } })
    expect([4, 6, 8, 12].map((t) => loud(fast, t))).toEqual([0.8, 0.2, 0.2, 0.8])
  })
  test('music that starts later, in the middle of its file, and one that was split', () => {
    const audio = lay({ audio: [voice, { ...song, start: 2, from: 30 }] })
    expect([2.2, 3, 5, 8].map((t) => loud(audio, t))).toEqual([0.8, 0.2, 0.2, 0.8])
    const halves = lay({ audio: [voice, { ...song, to: 4 }, { ...song, start: 4, from: 4 }] })
    expect([loud(halves, 3.9, 1), loud(halves, 4.1, 2), loud(halves, 8, 2)]).toEqual([0.2, 0.2, 0.8])
  })
  test('placed again it says the very same, and its volume is the one away from the voice', () => {
    const once = lay()
    expect(lay({ audio: once })).toEqual(once)
    expect(loud(lay({ audio: [voice, { ...once[1], volume: 0.4 }] }), 0)).toBe(0.4)
  })
  test('nobody speaks any more, or the switch is off: no points', () => {
    const [, was] = lay()
    expect(lay({ audio: [voice, was], spoken: { [VOICE]: [] } })[1]).toEqual(song)
    expect(lay({ audio: [voice, { ...was, down: 0 }] })[1]).toEqual({ ...song, down: 0 })
    expect(lay({ audio: [voice, was], spoken: { [VOICE]: [[3, 5]], [SONG]: [[0, 9]] } })[1]).toEqual(song) // it is a voice after all
  })
})

describe('what it leaves alone', () => {
  test('points that are not KapeCut\'s, a locked sound, and music without the switch', () => {
    const own: Audio = { ...song, points: [{ time: 1, volume: 0.3 }] }
    expect(lay({ audio: [voice, own], ours: () => false })[1]).toBe(own)
    const locked: Audio = { ...song, locked: true }
    expect(lay({ audio: [voice, locked] })[1]).toBe(locked)
    const old: Audio = { file: SONG, start: 0, volume: 0.8 }
    expect(lay({ audio: [voice, old] })[1]).toBe(old)
  })
  test('soft sounds', () => {
    const soft: Audio = { file: 'soft-sounds/tap-1.wav', scene: 'talk.html', start: 4, volume: 1 }
    expect(lay({ audio: [voice, soft], fresh: [soft.file] })[1]).toBe(soft)
  })
  test('music of a new film has the switch on, unless the user turned it off or it has points', () => {
    const { down: _, ...plain } = song
    expect(lay({ audio: [voice, plain], fresh: [SONG] })[1].down).toBe(0.75)
    expect(lay({ audio: [voice, { ...plain, down: 0 }], fresh: [SONG] })[1]).toEqual({ ...plain, down: 0 })
    const own = { ...plain, points: [{ time: 1, volume: 0.3 }] }
    expect(lay({ audio: [voice, own], fresh: [SONG], ours: () => false })[1]).toBe(own)
  })
})
