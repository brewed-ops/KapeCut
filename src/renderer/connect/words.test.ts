import { expect, test } from 'vitest'
import { usedOf, type Problem } from '../../main/connect'
import type { Connected } from '../../main/connect-bridge'
import { CHOICES, listSays, otherReady, pickSays, problemView, progressView, READ, readOn, readsSays, switchedSays } from './words'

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

test('the user’s pick is used, or the only one that is ready; of two nobody picked from, none', () => {
  expect(usedOf(null, { claude: 'ready', codex: 'ready' })).toBeNull()
  expect(usedOf(null, { claude: 'ready', codex: 'signed-out' })).toBe('claude')
  expect(usedOf('claude', { claude: 'ready', codex: 'ready' })).toBe('claude')
  expect(usedOf('claude', { claude: 'signed-out', codex: 'ready' })).toBeNull() // never another account than the one picked
  expect(usedOf(null, { claude: 'missing', codex: 'wrong-plan' })).toBeNull()
})

const now = (picked: Connected['picked'], claude: Connected['states']['claude'], codex: Connected['states']['codex']): Connected => ({ picked, readsAll: null, states: { claude, codex }, used: usedOf(picked, { claude, codex }) })
test('beside Start: which AI will work, or that one is still to be picked', () => {
  expect(pickSays(null)).toEqual({ name: 'Your AI', act: 'Pick' })
  expect(pickSays(now(null, 'ready', 'missing'))).toEqual({ name: 'Claude', act: 'Change' })
  expect(pickSays(now(null, 'ready', 'ready'))).toEqual({ name: 'Not picked yet', act: 'Pick' })
  expect(pickSays(now('codex', 'ready', 'signed-out'))).toEqual({ name: 'ChatGPT', not: 'not signed in', act: 'Change' })
  expect(pickSays(now('claude', 'wrong-plan', 'missing'))).toEqual({ name: 'Claude', not: 'needs another plan', act: 'Change' })
  expect(pickSays(now(null, 'missing', 'signed-out'))).toEqual({ name: 'None connected yet', act: 'Connect' })
})
test('the list: each with where it stands, the one in use marked', () => {
  expect(listSays(now('claude', 'ready', 'signed-out'))).toEqual([{ agent: 'codex', name: 'ChatGPT', state: 'Connect', on: false }, { agent: 'claude', name: 'Claude', state: 'Signed in', on: true }])
  expect(listSays(now(null, 'ready', 'ready')).map((r) => r.on)).toEqual([false, false])
  expect(listSays(now('claude', 'signed-out', 'ready')).map((r) => [r.state, r.on])).toEqual([['Signed in', false], ['Connect', true]])
  expect(listSays(null).map((r) => r.state)).toEqual(['Checking', 'Checking'])
})
test('the other one is offered only when it is signed in, and a pick while one works says from when it counts', () => {
  expect(otherReady(now('claude', 'ready', 'ready'), 'claude')).toBe('codex')
  expect(otherReady(now('claude', 'ready', 'signed-out'), 'claude')).toBeNull()
  expect(otherReady(null, 'claude')).toBeNull()
  expect(switchedSays('codex', 'claude')).toBe('ChatGPT works from the next thing you ask for.')
  expect([switchedSays('claude', 'claude'), switchedSays('claude', null)]).toEqual(['', ''])
})
test('what ChatGPT can read beyond the film is one plain sentence, only where that is so', () => {
  const says = (readsAll: Connected['readsAll']) => readsSays({ ...now('codex', 'ready', 'ready'), readsAll })
  expect([says(null), readsSays(null)]).toEqual(['', ''])
  expect(says('windows')).toBe('On Windows, ChatGPT can read every file you can open on this computer, not only your film.')
  expect(says('old')).toBe('This version of ChatGPT can read every file you can open on this computer, not only your film.')
})
