import { expect, test } from 'vitest'
import { usedOf, type Problem } from '../../main/connect'
import { CHOICES, problemView, progressView, READ, readOn } from './words'

test('ChatGPT first, then Claude, each with what account it needs and the day that was read', () => {
  expect(CHOICES.map((c) => c.name)).toEqual(['ChatGPT', 'Claude'])
  expect(CHOICES[0].needs).toMatch(/free account may be enough/)
  expect(CHOICES[1].needs).toMatch(/paid/)
  expect([READ, readOn]).toEqual(['2026-12-29', '29 December 2026'])
})

test('every problem is one sentence and one button, in plain words', () => {
  for (const agent of ['claude', 'codex'] as const)
    for (const why of ['offline', 'blocked', 'full', 'install', 'sign-in', 'wrong-plan'] satisfies Problem[]) {
      const v = problemView(agent, why)
      expect(v.text, why).toMatch(/^[^.]+\.$/)
      expect(v.button, why).not.toBe('')
      expect(`${v.title} ${v.text} ${v.button}`, why).not.toMatch(/terminal|command|codex|path|install(er|ation)|error|CLI/i)
    }
})

test('the download says what really came, and nothing before the first of it', () => {
  expect(progressView('claude', { kind: 'downloading', mb: 0 }).status).toBe('Downloading')
  expect(progressView('claude', { kind: 'downloading', mb: 84 })).toMatchObject({ step: 0, status: 'Downloading, 84 MB so far' })
  expect(progressView('claude', { kind: 'setting-up' }).step).toBe(1)
  expect(progressView('codex', { kind: 'signing-in' })).toMatchObject({ step: 2, title: 'Sign in to ChatGPT', button: 'Open it again' })
})

test('the user’s pick is used, or the first that is ready without one', () => {
  expect(usedOf(null, { claude: 'ready', codex: 'ready' })).toBe('codex')
  expect(usedOf(null, { claude: 'ready', codex: 'signed-out' })).toBe('claude')
  expect(usedOf('claude', { claude: 'ready', codex: 'ready' })).toBe('claude')
  expect(usedOf('claude', { claude: 'signed-out', codex: 'ready' })).toBeNull() // never another account than the one picked
  expect(usedOf(null, { claude: 'missing', codex: 'wrong-plan' })).toBeNull()
})
