import { expect, test, vi } from 'vitest'
import { askClose, closeQuestion } from './ask-close'

const event = () => ({ preventDefault: vi.fn() })
function desk(answer: boolean) {
  const d = { exporting: true, asked: 0, answers: [] as ((yes: boolean) => void)[], again: vi.fn() }
  const gate = askClose({ exporting: () => d.exporting, ask: () => (d.asked++, new Promise<boolean>((done) => d.answers.push(done))) })
  const say = async () => (d.answers.pop()!(answer), await new Promise((r) => setTimeout(r)))
  return { d, gate, say }
}

test('no Export, no question', () => {
  const { d, gate } = desk(true)
  d.exporting = false
  const e = event()
  gate.leaving(e, d.again)
  expect(e.preventDefault).not.toHaveBeenCalled()
  expect(d.asked).toBe(0)
})

test('one question however often it is asked for; No keeps it open, and the next time it asks again', async () => {
  const { d, gate, say } = desk(false)
  const all = [event(), event()]
  for (const e of all) gate.leaving(e, d.again)
  for (const e of all) expect(e.preventDefault).toHaveBeenCalled()
  expect(d.asked).toBe(1)
  await say()
  expect(d.again).not.toHaveBeenCalled()
  gate.leaving(event(), d.again)
  expect(d.asked).toBe(2)
})

test('Yes goes on with what was asked for, without another question on its way out', async () => {
  const { d, gate, say } = desk(true)
  gate.leaving(event(), d.again)
  await say()
  expect(d.again).toHaveBeenCalledTimes(1)
  const e = event()
  gate.leaving(e, d.again)
  expect(e.preventDefault).not.toHaveBeenCalled()
  expect(d.asked).toBe(1)
})

test('a computer that shuts down is not held up; if it does not after all, KapeCut asks again', () => {
  vi.useFakeTimers()
  const { d, gate } = desk(false)
  gate.shutdown()
  gate.leaving(event(), d.again)
  expect(d.asked).toBe(0)
  vi.advanceTimersByTime(60_000)
  gate.leaving(event(), d.again)
  expect(d.asked).toBe(1)
  vi.useRealTimers()
})

test('with an AI at work too it is one question about both', () => {
  expect(closeQuestion()).toEqual(expect.objectContaining({ message: 'The Export is not done yet. Stop it and close KapeCut?', buttons: ['Stop and close', 'Keep working'], defaultId: 1, cancelId: 1 }))
  const both = closeQuestion('Claude')
  expect(both.message).toBe('The Export is not done yet, and Claude is still working on this film. Stop both and close KapeCut?')
  expect(both.detail).toContain('What Claude finished is kept')
})
