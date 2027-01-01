import { expect, test } from 'vitest'
import { covers, dialogSays, lineSays, timeSays, type CutAsk, type CutState } from './cut-out'

const ask: CutAsk = { file: 'footage/talk.mp4', page: 'talk.html', name: 'talk.mp4', from: 2, to: 12, fps: 30 }
const cut = { file: 'footage/talk.cut-out.webm', of: ask.file, from: 1, to: 13 }

test('a time is said as people say it, and never as nothing', () => {
  expect([0, 14, 45, 58, 100, 290, 3500, 5400].map(timeSays)).toEqual(['10 seconds', '20 seconds', '50 seconds', 'a minute', '2 minutes', '5 minutes', '58 minutes', '1.5 hours'])
})

test('before it starts it says how long it takes and what works best, and a rough edge is said plainly', () => {
  const asks = { kind: 'asks' as const, ask, still: new Uint8Array(), takes: 290, rough: false }
  expect(dialogSays(asks)).toMatchObject({ text: 'This takes about 5 minutes on this computer. A calm background works best.', go: 'Go on' })
  expect(dialogSays({ ...asks, rough: true })).toMatchObject({ detail: expect.stringContaining('will flicker'), go: 'Go on all the same' })
  expect(dialogSays({ kind: 'nobody', ask }).go).toBeUndefined()
  expect(lineSays(asks)).toBeNull() // the dialog has it
})

test('the line says the time left, what is wrong with the result, and what was not finished', () => {
  expect(lineSays({ kind: 'working', ask, done: 0.4, left: 170 })).toEqual({ text: 'Cutting out the speaker of talk.mp4. About 3 minutes left.', done: 0.4, buttons: [{ says: 'Stop', does: 'stop' }] })
  const done = (seen: { seconds: number; rough: number; nobody: number }) => lineSays({ kind: 'done', ask, cut, seen })!.text
  expect(done({ seconds: 12, rough: 0, nobody: 0 })).toBe('The speaker of talk.mp4 is cut out. Undo brings the background back.')
  expect(done({ seconds: 12, rough: 5, nobody: 3 })).toBe('The speaker of talk.mp4 is cut out, but for 10 seconds no person was found, so only what is behind shows there, and the edge flickers for about 10 seconds. Undo brings the background back.')
  expect(done({ seconds: 12, rough: 12, nobody: 0 })).toContain('the edge flickers for most of it')
  expect(lineSays({ kind: 'left', ask })!.buttons.map((b) => b.does)).toEqual(['go', 'stop'])
  expect(lineSays({ kind: 'none' })).toBeNull()
})

test('no words name a program', () => {
  const all: CutState[] = [{ kind: 'getting', ask, tools: { kind: 'getting', done: 0.1 }, size: 65 }, { kind: 'looking', ask }, { kind: 'nobody', ask }, { kind: 'getting', ask, tools: { kind: 'problem', why: 'blocked' }, size: 65 }]
  expect(JSON.stringify(all.map(dialogSays))).not.toMatch(/model|onnx|gpu|mask|webm|alpha/i)
})

test('a cut-out has what the film uses when it goes from the first to the last second of it', () => {
  expect([[2, 12], [0.5, 12], [2, 13.5]].map(([from, to]) => covers(cut, { from, to, fps: 30 }))).toEqual([true, false, false])
})
test('one made for a clip at twice the speed has too few pictures for the clip at its own; one with every picture of the clip, or of before that was kept, is enough', () => {
  const at = (fps: number) => ({ from: 2, to: 12, fps })
  expect([15, 14.99, 30].map((fps) => covers({ ...cut, fps: 15 }, at(fps)))).toEqual([true, true, false])
  expect([15, 30, 60].map((fps) => covers(cut, at(fps)))).toEqual([true, true, true])
})
