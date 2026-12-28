import { expect, test } from 'vitest'
import type { FilmPart } from '../viewer/parts'
import { lineStep } from './activity'
import { gather, inSight, meet, nextBeat, partOf, savedStep, type Film, type Past } from './steps'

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

// The Agent's own lines (#77)
const said = (agent: string, label: string, scene = 'one.html', at = 0) => ({ ...lineStep(JSON.stringify({ agent, action: 'placed', scene, label }))!, at }) as Past
const save = (file: string, at = 0) => ({ ...savedStep(file, film)!, at }) as Past

test('lines about different Parts of one Scene each keep their line and their move', () => {
  const { lines, moves } = gather([said('type', 'headline'), said('camera', 'push in'), said('light', 'amber')])
  expect(lines.map((l) => l.did)).toEqual(['placed "headline" in one.html', 'placed "push in" in one.html', 'placed "amber" in one.html'])
  expect(Object.keys(moves).sort()).toEqual(['stage-camera', 'stage-light', 'stage-type', 'timeline-camera', 'timeline-light', 'timeline-type'])
})

test('a save after its line is no second step: no line, code goes to what changed, the member to its Part again', () => {
  const line = said('type', 'headline', 'one.html', 1000)
  const { step, told } = meet(save('one.html', 41_000), [said('camera', 'push in', 'two.html', 500), line])
  expect(told).toEqual([])
  expect(step).toMatchObject({ file: 'one.html', did: '', moves: { code: { on: 'code', scene: 'one.html' }, ...line.moves } })
  expect(step.moves['timeline-scenes']).toBeUndefined()
  expect(gather([step])).toEqual({ lines: [], moves: step.moves })
})

test('a line after its save tells that save, and every one of the same file just before it', () => {
  const saves = [save('one.html', 0), save('two.html', 1000), save('one.html', 5000)]
  const line = said('type', 'headline', 'one.html', 9000)
  expect(meet(line, saves)).toEqual({ step: line, told: [saves[0], saves[2]] })
})

test('a save long after a line, or of another file, is its own step', () => {
  const line = said('type', 'headline', 'one.html', 0)
  for (const other of [save('one.html', 61_000), save('two.html', 100)]) expect(meet(other, [line])).toEqual({ step: other, told: [] })
  expect(meet({ ...line, at: 61_000 }, [save('one.html', 0)]).told).toEqual([])
  expect(meet(said('type', 'x', 'one.html', 5), [line]).told).toEqual([]) // two lines are two steps
})

test('a line about the Scene list tells the save of project.json too: one step adds a Scene in two files', () => {
  const line = { ...lineStep('{"agent":"scenes","action":"added","scene":"three.html"}')!, at: 10 }
  const saves = [save('three.html'), save('project.json')]
  expect(meet(line, saves).told).toEqual(saves)
  expect(meet(save('project.json', 20), [line]).step).toMatchObject({ did: '', moves: line.moves })
  expect(meet(said('type', 'headline', 'three.html', 10), saves).told).toEqual([saves[0]])
})

test('a line that names no place leaves its save the places of a save', () => {
  const line = { ...lineStep('{"agent":"scenes","action":"set the order"}')!, at: 0 }
  expect(meet(save('project.json', 10), [line]).step).toMatchObject({ did: '', moves: { 'timeline-scenes': { on: 'strip', newTo: film.scenes } } })
})

test('one member sent to two Parts takes them one after another; many waiting go at once', () => {
  const steps = [said('type', 'a'), said('camera', 'b'), said('type', 'c'), said('light', 'd')]
  expect(nextBeat(steps)).toEqual(steps.slice(0, 2))
  expect(nextBeat(steps.slice(2))).toEqual(steps.slice(2))
  const saves = ['one.html', 'two.html', 'a.png'].map((f) => save(f))
  expect(nextBeat(saves)).toEqual(saves)
  const many = Array.from({ length: 9 }, (_, i) => said('type', `p${i}`))
  expect(nextBeat(many)).toEqual(many)
})

test('a line finds its Part by Scene, Lane and label, the nearest in time when two are called the same', () => {
  const part = (over: Partial<FilmPart>) => ({ file: 'one.html', lane: 'type', label: 'Go', from: 0, ...over }) as FilmPart
  const parts = [part({ label: 'Stop' }), part({}), part({ from: 2 }), part({ file: 'two.html', from: 1 }), part({ lane: 'layout', from: 1 })]
  const name = { scene: 'one.html', lane: 'type' as const }
  expect(partOf(parts, { ...name, label: 'go', at: 1.8 })).toBe(parts[2])
  expect(partOf(parts, { ...name, label: 'Go' })).toBe(parts[1])
  expect(partOf(parts, { ...name, at: 1.9 })).toBe(parts[2]) // no label: what starts there
  expect(partOf(parts, { ...name, label: 'Not yet', at: 0 })).toBeUndefined() // the save with it has still to come
  expect(partOf(parts, name)).toBeUndefined()
})

test('of a clip under others, the end is what still shows of it', () => {
  const clip = (left: number, right: number) => ({ left, right })
  expect(inSight(clip(0, 100), [])).toEqual(clip(0, 100))
  expect(inSight(clip(0, 100), [clip(60, 200)])).toEqual(clip(0, 60))
  expect(inSight(clip(0, 100), [clip(20, 50), clip(200, 300)])).toEqual(clip(50, 100))
  expect(inSight(clip(0, 100), [clip(10, 60), clip(50, 100)])).toEqual(clip(0, 10))
  expect(inSight(clip(0, 100), [clip(40, 98)])).toEqual(clip(0, 40)) // the gap between two clips is no place
  expect(inSight(clip(0, 100), [clip(0, 100)])).toEqual(clip(0, 100)) // all of it hidden: its own place
})
