import { expect, test } from 'vitest'
import { createMessages, readTime } from './messages'

const start = () => {
  let [line, time] = ['', 0]
  const messages = createMessages((text) => (line = text), () => time)
  return { ...messages, line: () => line, wait: (ms: number) => (time += ms) }
}

test('the newest message shows, and only the one who said it takes it off', () => {
  const m = start()
  const [trim, undo] = [m.teller(), m.teller()]
  trim('This is where b.html ends')
  expect(m.line()).toBe('This is where b.html ends')
  undo('')
  expect(m.line()).toBe('This is where b.html ends')
  undo('Undo once the Export is done')
  trim('') // its own is gone already
  expect(m.line()).toBe('Undo once the Export is done')
  undo('')
  expect(m.line()).toBe('')
})

test('two who say the same words do not take off each other', () => {
  const m = start()
  const [one, two] = [m.teller(), m.teller()]
  one('No room')
  two('No room')
  one('')
  expect(m.line()).toBe('No room')
})

test('it stays while nobody touches anything, and goes with the first press after there was time to read it', () => {
  const m = start()
  m.teller()('No room')
  m.wait(readTime('No room') - 1)
  m.touched()
  expect(m.line()).toBe('No room')
  m.wait(60_000)
  expect(m.line()).toBe('No room')
  m.touched()
  expect(m.line()).toBe('')
})

test('what is still so stays through presses, stands behind a newer message and is there again after it', () => {
  const m = start()
  const [file, trim] = [m.teller({ stays: true }), m.teller()]
  file('edits.json could not be read')
  m.wait(60_000)
  m.touched()
  expect(m.line()).toBe('edits.json could not be read')
  trim('No room')
  expect(m.line()).toBe('No room')
  trim('')
  expect(m.line()).toBe('edits.json could not be read')
  trim('No room')
  file('') // over while something else shows
  expect(m.line()).toBe('No room')
  trim('')
  expect(m.line()).toBe('')
})

test('closed by hand, the one that shows is gone, one that is still so too', () => {
  const m = start()
  const file = m.teller({ stays: true })
  file('edits.json could not be read')
  m.close()
  expect(m.line()).toBe('')
  file('edits.json is of a newer KapeCut')
  expect(m.line()).toBe('edits.json is of a newer KapeCut')
})
