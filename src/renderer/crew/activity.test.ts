import { expect, test } from 'vitest'
import { lineStep, splitLines } from './activity'

const bytes = (text: string, encoding: BufferEncoding = 'utf8') => Buffer.from(text, encoding)
const line = (over: object = {}) => JSON.stringify({ agent: 'type', action: 'placed', scene: 'scene-3.html', lane: 'type', label: 'friends', at: 1.2, ...over })

test("a line sends the member to its Part's clip and to its place on the Stage", () => {
  const part = { scene: 'scene-3.html', lane: 'type', label: 'friends', at: 1.2 }
  expect(lineStep(line())).toEqual({
    told: { action: 'placed', label: 'friends', scene: 'scene-3.html', at: 1.2 },
    line: true,
    file: 'scene-3.html',
    member: 'type',
    did: 'placed "friends" in scene-3.html',
    moves: { 'timeline-type': { on: 'part', ...part }, 'stage-type': { on: 'box', ...part } },
  })
})

test('only agent and action are needed; a member of a Lane works on its own Lane when none is named', () => {
  expect(lineStep('{"agent":"camera","action":"moved","scene":"one.html"}')).toMatchObject({
    did: 'moved in one.html',
    moves: { 'timeline-camera': { on: 'part', scene: 'one.html', lane: 'camera' } },
  })
  expect(lineStep('{"agent":"light","action":"dimmed it"}')).toEqual({ told: { action: 'dimmed it' }, line: true, file: '', member: 'light', did: 'dimmed it', moves: {} })
  expect(lineStep(line({ lane: 'sideways', at: 'soon' }))!.moves['timeline-type']).toEqual({ on: 'part', scene: 'scene-3.html', lane: 'type', label: 'friends', at: undefined })
})

test('the members without a Part Lane go where their saves send them', () => {
  const moves = (over: object) => lineStep(line({ lane: undefined, label: undefined, at: undefined, ...over }))
  expect(moves({ agent: 'scenes', action: 'added' })).toMatchObject({ did: 'added scene-3.html', file: 'scene-3.html', moves: { 'timeline-scenes': { on: 'strip', scene: 'scene-3.html' } } })
  expect(moves({ agent: 'scenes', scene: undefined })).toMatchObject({ file: 'project.json', moves: {} })
  expect(moves({ agent: 'code' })).toMatchObject({ file: 'scene-3.html', moves: { code: { on: 'code', scene: 'scene-3.html' } } })
  expect(moves({ agent: 'sound', scene: undefined, label: 'music.mp3' })).toMatchObject({ file: 'music.mp3', moves: { 'timeline-sound': { on: 'sound', file: 'music.mp3' } } })
  expect(moves({ agent: 'review', scene: undefined, action: 'fixed Note 2' })).toMatchObject({ file: 'notes.json', moves: { review: { on: 'note', n: 2 } } })
})

test.each([
  ['not JSON', '{"agent":"type",'],
  ['an empty line', ''],
  ['not an object', '[1]'],
  ['null', 'null'],
  ['no agent', '{"action":"placed"}'],
  ['no action', '{"agent":"type"}'],
  ['an empty action', '{"agent":"type","action":"  "}'],
  ['an unknown member', '{"agent":"boss","action":"placed"}'],
  ['a member by a name every object has', '{"agent":"constructor","action":"placed"}'],
  ['a member that is no text', '{"agent":["type"],"action":"placed"}'],
  ['a Scene outside the Project', line({ scene: '../../secret.html' })],
  ['a Scene by a whole path', line({ scene: '/etc/passwd' })],
  ['a Scene by a Windows path', line({ scene: 'C:\\film\\a.html' })],
  ['a Scene that is no text', line({ scene: 3 })],
  ['a line too long to be one step', line({ note: 'x'.repeat(5000) })],
])('a broken line is skipped: %s', (_what, text) => expect(lineStep(text)).toBeUndefined())

test('its words are one short plain line', () => {
  const { did } = lineStep(line({ action: 'placed\n\u202e<b>x</b>', label: 'a'.repeat(500) }))!
  expect(did).toBe(`placed <b>x</b> "${'a'.repeat(57)}..." in scene-3.html`)
  expect(lineStep(line({ agent: 'sound', label: '../../x.mp3' }))!.moves).toEqual({})
})

test('whole lines are read, a half-written last one waits for its rest', () => {
  const half = bytes('{"a":1}\r\n\n{"b":"é"}\n{"c":')
  expect(splitLines(half)).toEqual({ lines: ['{"a":1}', '{"b":"é"}'], used: half.length - 5 })
  expect(splitLines(bytes('{"c":'))).toEqual({ lines: [], used: 0 })
  expect(splitLines(bytes(''))).toEqual({ lines: [], used: 0 })
  // Cut in the middle of a letter
  expect(splitLines(bytes('{"a":1}\n{"b":"é').subarray(0, -1)).used).toBe(8)
})

test('a last line that is whole needs no line break: some programs end a file without one', () => {
  expect(splitLines(bytes('{"a":1}\n{"b":2}'))).toEqual({ lines: ['{"a":1}', '{"b":2}'], used: 15 })
  expect(splitLines(bytes('\n{"c":3}'))).toEqual({ lines: ['{"c":3}'], used: 8 }) // what the next step adds after it
  expect(splitLines(bytes('12'))).toEqual({ lines: [], used: 0 }) // could go on
})

test('lines from Windows PowerShell, which writes two bytes a letter, are read too', () => {
  expect(splitLines(bytes('\ufeff{"a":1}\r\n{"b":2}\r\n', 'utf16le')).lines).toEqual(['{"a":1}', '{"b":2}'])
  expect(splitLines(bytes('\ufeff{"a":1}\n')).lines).toEqual(['{"a":1}'])
})
