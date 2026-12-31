import { describe, expect, test } from 'vitest'
import type { Beat, BeatKind } from '../../renderer/viewer/events'
import type { Audio } from '../../renderer/viewer/project'
import { sceneLayout } from '../../renderer/viewer/scene-layout'
import { placedSounds } from '../../renderer/viewer/sounds'
import { secondsOf } from './make'
import { madeAs, withSoftSounds, type Laid } from './place'

const beat = (t: number, kind?: BeatKind, name = `${kind} ${t}`): Beat => ({ name, t, ...(kind && { kind }) })
type Film = Record<string, { total: number; beats: Beat[] }>
const lay = (film: Film, audio: Audio[] = [], was: Laid[] = []) => {
  const layout = sceneLayout(Object.entries(film).map(([file, { total }]) => ({ file, total })), 30)
  const next = withSoftSounds(audio, was, new Map(Object.entries(film).map(([file, { beats }]) => [file, beats])), layout, 30)
  const lengthOf = (file: string) => ((m) => m && secondsOf(m.kind, m.variant))(madeAs(file))
  return { ...next, heard: placedSounds(next.audio, layout.strips(), lengthOf).map((a) => ({ at: +a.start.toFixed(3), end: a.start + a.to! - (a.from ?? 0), kind: madeAs(a.file)?.kind })) }
}
const film: Film = { 'a.html': { total: 4, beats: [beat(0.5, 'pop'), beat(2, 'tap')] }, 'b.html': { total: 5, beats: [beat(0.26, 'slide'), beat(2, 'end')] } }

describe('where they go', () => {
  test('on the Frame of the beat, in the Scene it is of', () => {
    const { audio, heard } = lay(film)
    expect(audio.map((a) => [a.scene, a.start])).toEqual([['a.html', 0.5], ['a.html', 2], ['b.html', 0.266667], ['b.html', 2]])
    expect(heard.map((h) => [h.at, h.kind])).toEqual([[0.5, 'pop'], [2, 'tap'], [4.267, 'slide'], [6, 'end']])
  })
  test('one a second at most and never two at once, also over a cut; what matters more has its sound', () => {
    const many = Array.from({ length: 40 }, (_, i) => beat(i * 0.1, (['tick', 'slide', 'bell', 'typing'] as const)[i % 4]))
    const { heard } = lay({ 'a.html': { total: 4, beats: many }, 'b.html': { total: 4, beats: many } })
    expect(heard.length).toBeGreaterThan(4)
    heard.slice(1).forEach((h, i) => (expect(h.at - heard[i].at).toBeGreaterThan(0.999), expect(h.at).toBeGreaterThanOrEqual(heard[i].end - 0.001)))
    expect(lay({ 'a.html': { total: 4, beats: [beat(1, 'tick'), beat(1.3, 'bell')] } }).heard.map((h) => h.kind)).toEqual(['bell'])
  })
  test('a row of one kind is not the same sound again', () => {
    const { audio } = lay({ 'a.html': { total: 6, beats: [1, 2.2, 3.4].map((t) => beat(t, 'tap')) } })
    expect(new Set(audio.map((a) => a.file)).size).toBe(3)
  })
  test('a beat without a kind is a light tap; one right at the end has none, and a long sound fades with the film', () => {
    const { audio } = lay({ 'a.html': { total: 4, beats: [beat(1), beat(2.5, 'end'), beat(3.9, 'tick')] } })
    expect(audio).toMatchObject([{ file: 'soft-sounds/tap-1.wav', start: 1 }, { file: 'soft-sounds/end-1.wav', start: 2.5, to: 1.5, fadeOut: 0.6 }])
    expect(audio).toHaveLength(2)
  })
  test('under a voice or music they are lower, and a muted one does not count', () => {
    const music = { file: 'song.mp3', start: 0, volume: 0.8, to: 3 }
    expect(lay(film, [music]).audio.slice(1).map((a) => a.volume)).toEqual([0.5, 0.5, 1, 1])
    expect(lay(film, [{ ...music, muted: true }]).audio.slice(1).every((a) => a.volume === 1)).toBe(true)
  })
})

describe('later', () => {
  const first = lay(film)
  const later: Film = { ...film, 'c.html': { total: 3, beats: [beat(1, 'bell')] } }
  test('the same film gives the same sounds, and one that was not touched goes with its beat', () => {
    expect(lay(film, first.audio, first.laid)).toEqual(first)
    const moved = { ...film, 'a.html': { total: 4, beats: [{ ...film['a.html'].beats[0], t: 0.8 }, film['a.html'].beats[1]] } }
    expect(lay(moved, first.audio, first.laid).audio.map((a) => a.start)).toEqual([0.8, 2, 0.266667, 2])
    expect(lay({ ...film, 'a.html': { total: 4, beats: [] } }, first.audio, first.laid).audio).toHaveLength(2) // its beat is gone
  })
  test('a sound changed by hand stays as it is, one taken out stays out, and a new Scene has its own', () => {
    const [pop, tap, slide, end] = first.audio
    const mine = [{ ...pop, start: 1 }, { ...tap, volume: 0.3 }, end] // slide was taken out
    const next = lay(later, mine, first.laid)
    expect(next.audio).toEqual(expect.arrayContaining([{ ...pop, start: 1 }, { ...tap, volume: 0.3 }]))
    expect(next.audio.map((a) => a.file)).not.toContain(slide.file)
    expect(next.audio.filter((a) => a.scene === 'c.html')).toHaveLength(1)
    expect(next.audio).toHaveLength(4)
    expect(lay(later, next.audio, next.laid).audio).toEqual(next.audio) // and again
  })
  test('all of them taken out or muted: none comes, in a new Scene neither', () => {
    expect(lay(later, [], first.laid).audio).toEqual([])
    const muted = first.audio.map((a) => ({ ...a, muted: true }))
    expect(lay(later, muted, first.laid).audio).toEqual(muted)
  })
  test('other sounds are left alone', () => {
    const voice = { file: 'voice/a-1.flac', start: 0.3, volume: 1, scene: 'a.html' }
    expect(lay(film, [voice, ...first.audio], first.laid).audio[0]).toEqual(voice)
  })
})
