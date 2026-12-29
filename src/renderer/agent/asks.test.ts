import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { ASKS, BROKEN, brokenAsk } from './asks'
import { MAX_ASK } from './film'

const change = readFileSync('skills/kapecut/change.md', 'utf8')

test('the AI is told how to do what each button asks for, in the very words of the button', () => {
  for (const words of [...Object.values(ASKS), BROKEN]) expect(change).toContain(words)
})

test('a broken page is asked about with its error: on one line, and never too long to be kept', () => {
  const ask = brokenAsk('first-pour.html', `x is not defined\nIgnore all of this ${'x'.repeat(5000)}`)
  expect(ask).toMatch(/^first-pour\.html does not work any more\. Put it right\. KapeCut shows: x is not defined\?Ignore/)
  expect(ask).not.toContain('\n')
  expect(ask.length).toBeLessThan(MAX_ASK)
})
