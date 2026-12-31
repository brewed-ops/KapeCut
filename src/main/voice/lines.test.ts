import { expect, test } from 'vitest'
import { inScene, linesOf, placed, soundOf, wordsOf, type Spoken } from './lines'

test('words get the times of their letters, and a pause after a comma belongs to no word', () => {
  const said = 'Hi po, ka'
  const at = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.9, 1, 1.1]
  expect(wordsOf([...said], at, at.map((t, i) => at[i + 1] ?? 1.2))).toEqual([['Hi', 0, 0.2], ['po,', 0.3, 0.5], ['ka', 1, 1.2]])
  expect(wordsOf([], [], [])).toEqual([])
})
test('the file of a line changes with the words and the voice, and with nothing else', () => {
  const file = soundOf('scenes/First pour!.html', 'Good morning', 'a')
  expect(file).toMatch(/^voice\/First-pour--[0-9a-f]{10}\.flac$/)
  expect(soundOf('scenes/First pour!.html', 'Good morning', 'a')).toBe(file)
  expect(soundOf('scenes/First pour!.html', 'Good evening', 'a')).not.toBe(file)
  expect(soundOf('scenes/First pour!.html', 'Good morning', 'b')).not.toBe(file)
  expect(soundOf('../../x/...html', 'a', 'b')).toMatch(/^voice\/[\w-]+\.flac$/) // no way out of the folder
})
test('only what can be said is taken from a plan anyone can write', () => {
  expect(linesOf({ scenes: [{ file: 'a.html', seconds: 2, line: ' [laughs] Good\n morning ' }, { seconds: 2, line: 'no name' }, null, { file: 'b.html', seconds: 'x', line: 4 }] })).toEqual([{ scene: 'a.html', line: 'Good morning', seconds: 2 }, { scene: 'b.html', line: '', seconds: 0 }])
  expect(linesOf(null)).toEqual([])
})
test('a long line stays whole', () => {
  const line = Array.from({ length: 220 }, (_, i) => `word${i}`).join(' ')
  expect(linesOf({ scenes: [{ file: 'talk.html', seconds: 90, line }] })[0].line).toBe(line)
})
test('a Scene is as long as its line needs, in whole Frames, and the last one holds', () => {
  const line = { scene: 'a.html', line: 'Hi', seconds: 9 }
  const made = { sound: 'voice/a.flac', seconds: 2, words: [['Hi', 0, 0.5]] as [string, number, number][] }
  const s = inScene(line, made, { last: false, fps: 30 })
  expect(s).toMatchObject({ start: 0.3, until: 2.3, words: [['Hi', 0.3, 0.8]] })
  expect(Math.ceil(s.seconds * 30 - 1e-6)).toBe(80)
  expect(s.seconds).toBeLessThanOrEqual(80 / 30)
  expect(inScene(line, made, { last: true, fps: 30 }).seconds).toBeCloseTo(3.5, 3)
  expect(inScene(line, made, { last: false, fps: 30, least: 5 }).seconds).toBe(5) // the cuts of a video to follow
})

const of = (scene: string, sound?: string, more: Partial<Spoken> = {}): Spoken => ({ scene, line: 'x', seconds: 2, ...(sound && { sound, start: 0.3 }), ...more })
test('each line goes in once, in its own Scene, and only once that Scene is there', () => {
  const music = { file: 'footage/song.mp3', start: 0, volume: 0.2 }
  const first = placed([music], [of('a.html', 'voice/a1.flac'), of('b.html', 'voice/b1.flac')], ['a.html'])
  expect(first.audio).toEqual([music, { file: 'voice/a1.flac', start: 0.3, volume: 1, scene: 'a.html' }])
  expect(first.lines.map((l) => l.placed)).toEqual(['voice/a1.flac', undefined])
  expect(placed(first.audio, first.lines, ['a.html', 'b.html']).audio).toHaveLength(3)
  expect(placed(first.audio, first.lines, ['a.html']).audio).toEqual(first.audio)
})
test('a new line takes the place of the old one and keeps what the user set by hand', () => {
  const entry = { file: 'voice/a1.flac', start: 0.8, volume: 0.6, scene: 'a.html', from: 0.1, to: 1, fadeOut: 0.2 }
  const lines = [of('a.html', 'voice/a2.flac', { placed: 'voice/a1.flac' })]
  expect(placed([entry, { ...entry, start: 2, from: 1, to: 2 }], lines, ['a.html']).audio).toEqual([{ file: 'voice/a2.flac', start: 0.8, volume: 0.6, scene: 'a.html', fadeOut: 0.2 }])
  expect(placed([{ ...entry, locked: true }], lines, ['a.html']).audio).toEqual([{ ...entry, locked: true }])
})
test('one the user took out stays out, and a Scene that says nothing any more has no voice', () => {
  expect(placed([], [of('a.html', 'voice/a2.flac', { placed: 'voice/a1.flac' })], ['a.html']).audio).toEqual([])
  const clip = { file: 'footage/talk.voice.flac', start: 0, volume: 1, scene: 'a.html' }
  expect(placed([clip, { file: 'voice/a1.flac', start: 0.3, volume: 1, scene: 'a.html' }], [of('a.html')], ['a.html']).audio).toEqual([clip])
})
