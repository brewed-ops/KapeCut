import { expect, test } from 'vitest'
import { gather, savedStep, type Film } from './steps'

const film: Film = { scenes: ['one.html', 'two.html'], audio: ['voice.wav'] }

test('a Scene file sends scenes to its strip and code to its lines', () => {
  expect(savedStep('two.html', film)).toEqual({
    file: 'two.html',
    member: 'scenes',
    did: 'saved two.html',
    moves: { 'timeline-scenes': { on: 'strip', scene: 'two.html' }, code: { on: 'code', scene: 'two.html' } },
  })
})

test('project.json sends scenes to the Scene it adds', () => {
  expect(savedStep('project.json', film)).toEqual({
    file: 'project.json',
    member: 'scenes',
    did: 'saved project.json',
    moves: { 'timeline-scenes': { on: 'strip', newTo: ['one.html', 'two.html'] } },
  })
})

test('an audio file sends sound, whether the film plays it or not', () => {
  expect(savedStep('voice.wav', film)).toMatchObject({ member: 'sound', moves: { 'timeline-sound': { on: 'sound', file: 'voice.wav' } } })
  expect(savedStep('sfx/hit.MP3', film)).toMatchObject({ member: 'sound', did: 'saved sfx/hit.MP3', moves: { 'timeline-sound': { on: 'sound', file: 'sfx/hit.MP3' } } })
})

test('notes.json sends review to the Note it marks done', () => {
  expect(savedStep('notes.json', film, [2])).toMatchObject({ member: 'review', did: 'marked Note 2 done', moves: { review: { on: 'note', n: 2 } } })
  expect(savedStep('notes.json', film, [2, 5, 7])).toMatchObject({ did: 'marked Notes 2, 5, 7 done', moves: { review: { on: 'note', n: 7 } } })
  expect(savedStep('notes.json', film)).toMatchObject({ did: 'saved notes.json', moves: { review: { on: 'note' } } })
})

test('any other file sends layout to its Library tile, a page that is not a Scene yet too', () => {
  for (const file of ['img/logo.png', 'kc.js', 'three.html', 'data.json'])
    expect(savedStep(file, film)).toEqual({ file, member: 'layout', did: `saved ${file}`, moves: { 'stage-layout': { on: 'tile', file } } })
})

test('what the Library never lists is no step: hidden files, packages', () => {
  for (const file of ['.kapecut/agent.json', '.git/index', 'img/.DS_Store', 'node_modules/three/three.js']) expect(savedStep(file, film)).toBeUndefined()
})

test('many saves at once: one move per member, the newest wins, and a line each', () => {
  const steps = ['a.png', 'one.html', 'b.png', 'two.html', 'c.png'].map((f) => savedStep(f, film)!)
  const { lines, moves } = gather(steps)
  expect(moves).toEqual({
    'stage-layout': { on: 'tile', file: 'c.png' },
    'timeline-scenes': { on: 'strip', scene: 'two.html' },
    code: { on: 'code', scene: 'two.html' },
  })
  expect(lines.map((l) => l.did)).toEqual(['saved a.png', 'saved one.html', 'saved b.png', 'saved two.html', 'saved c.png'])
})

test('two steps about one file are one, the later one', () => {
  const steps = ['one.html', 'a.png', 'one.html'].map((f) => savedStep(f, film)!)
  expect(gather(steps).lines.map((l) => l.file)).toEqual(['a.png', 'one.html'])
  expect(gather([])).toEqual({ lines: [], moves: {} })
})
