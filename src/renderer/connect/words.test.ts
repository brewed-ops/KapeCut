import { expect, test } from 'vitest'
import { usedOf, type Problem } from '../../main/connect'
import type { Connected } from '../../main/connect-bridge'
import { SERVICES } from './services'
import { accountSays, blindSays, CHOICES, keyProblemSays, listSays, nameKey, nameOf, nextSays, takenSays, tookSays, twinSays, otherReady, pickSays, planSays, problemView, progressView, READ, readOn, readsSays, switchedSays } from './words'

test('ChatGPT first, then Claude, Google and a key, each with what account it needs and the day that was read', () => {
  expect(CHOICES.map((c) => c.name)).toEqual(['ChatGPT', 'Claude', 'Google Antigravity', 'Use an API key'])
  expect(CHOICES[0].needs).toMatch(/free account may be enough/)
  expect(CHOICES[1].needs).toMatch(/paid/)
  expect([READ, readOn]).toEqual(['2026-12-31', '31 December 2026'])
})

test('every problem is one sentence and one button, in plain words', () => {
  for (const agent of ['claude', 'codex', 'agy'] as const)
    for (const why of ['offline', 'blocked', 'full', 'install', 'sign-in', 'wrong-plan', 'same-account', 'not-kept'] satisfies Problem[]) {
      const v = problemView(agent, why)
      expect(v.text, why).toMatch(/^[^.]+\.$/)
      expect(v.button, why).not.toBe('')
      expect(`${v.title} ${v.text} ${v.button}`, why).not.toMatch(/terminal|command|codex|path|install(er|ation)|error|CLI/i)
    }
})

test('a sign-in that was done and not kept is never said to be unfinished (#149)', () => {
  for (const agent of ['claude', 'codex', 'agy'] as const) {
    const { title, text } = problemView(agent, 'not-kept')
    expect(text).toMatch(/^You did sign in to .* so sign in once more/)
    expect(`${title} ${text}`).not.toMatch(/not finished|not signed in/i)
  }
})

test('the download says what really came, and nothing before the first of it', () => {
  expect(progressView('claude', { kind: 'downloading', mb: 0 }).status).toBe('Downloading')
  expect(progressView('claude', { kind: 'downloading', mb: 84 })).toMatchObject({ step: 0, status: 'Downloading, 84 MB so far' })
  expect(progressView('claude', { kind: 'setting-up' }).step).toBe(1)
  expect(progressView('codex', { kind: 'signing-in' })).toMatchObject({ step: 2, title: 'Sign in to ChatGPT', button: 'Open it again' })
})

test('the user’s pick is used, or the only one that is ready; of two nobody picked from, none', () => {
  expect(usedOf(null, { claude: 'ready', codex: 'ready', agy: 'missing', key: 'missing' })).toBeNull()
  expect(usedOf(null, { claude: 'ready', codex: 'signed-out', agy: 'missing', key: 'missing' })).toBe('claude')
  expect(usedOf('claude', { claude: 'ready', codex: 'ready', agy: 'missing', key: 'missing' })).toBe('claude')
  expect(usedOf('claude', { claude: 'signed-out', codex: 'ready', agy: 'missing', key: 'missing' })).toBeNull() // never another account than the one picked
  expect(usedOf(null, { claude: 'missing', codex: 'wrong-plan', agy: 'missing', key: 'missing' })).toBeNull()
})

const now = (picked: Connected['picked'], claude: Connected['states']['claude'], codex: Connected['states']['codex'], key: Connected['key'] = null, agy: Connected['states']['agy'] = 'not-here'): Connected => {
  const states = { claude, codex, agy, key: key ? ('ready' as const) : ('missing' as const) }
  return { accounts: [], picked, readsAll: null, states, used: usedOf(picked, states), key }
}
const KEY = { service: 'deepseek', name: 'DeepSeek', address: 'https://api.deepseek.com', model: 'deepseek-flash', sees: true, kept: true } as const
test('beside Start: which AI will work, or that one is still to be picked', () => {
  expect(pickSays(null)).toEqual({ name: 'Your AI', act: 'Pick' })
  expect(pickSays(now(null, 'ready', 'missing'))).toEqual({ name: 'Claude', act: 'Change' })
  expect(pickSays(now(null, 'ready', 'ready'))).toEqual({ name: 'Not picked yet', act: 'Pick' })
  expect(pickSays(now('codex', 'ready', 'unknown'))).toEqual({ name: 'ChatGPT', not: 'could not be checked', act: 'Change' })
  expect(listSays(now('codex', 'ready', 'unknown'))[0].state).toBe('Could not check')
  expect(pickSays(now('codex', 'ready', 'signed-out'))).toEqual({ name: 'ChatGPT', not: 'not signed in', act: 'Change' })
  expect(pickSays(now('claude', 'wrong-plan', 'missing'))).toEqual({ name: 'Claude', not: 'needs another plan', act: 'Change' })
  expect(pickSays(now(null, 'missing', 'signed-out'))).toEqual({ name: 'Connect your AI', act: 'Connect' })
})
test('the list: each with where it stands, the one in use marked', () => {
  expect(listSays(now('claude', 'ready', 'signed-out'))).toEqual([{ agent: 'codex', name: 'ChatGPT', state: 'Connect', on: false }, { agent: 'claude', name: 'Claude', state: 'Signed in', on: true }, { agent: 'key', name: 'Use an API key', state: 'Connect', on: false }])
  expect(listSays(now(null, 'ready', 'ready')).map((r) => r.on)).toEqual([false, false, false])
  expect(listSays(now('claude', 'signed-out', 'ready')).map((r) => [r.state, r.on])).toEqual([['Signed in', false], ['Connect', true], ['Connect', false]])
  expect(listSays(null).map((r) => r.state)).toEqual(['Checking', 'Checking', 'Checking', 'Checking'])
})
test('of two accounts of one AI, the one in use is named by what the user calls it', () => {
  const one = { agent: 'claude' as const, id: null, name: 'Account 1', used: false, state: 'ready' as const }
  const both = { ...now('claude', 'ready', 'ready'), accounts: [one, { ...one, id: 'x', name: 'Work', used: true }] }
  expect([accountSays(both, 'claude'), accountSays(both, 'codex'), accountSays({ ...both, accounts: [one] }, 'claude')]).toEqual(['Work', '', ''])
  expect(listSays(both).slice(0, 3)).toEqual([
    { agent: 'codex', name: 'ChatGPT', state: 'Signed in', on: false },
    { agent: 'claude', account: null, name: 'Claude', state: 'Account 1', on: false },
    { agent: 'claude', account: 'x', name: 'Claude', state: 'Work', on: true },
  ])
  expect(listSays({ ...both, accounts: [{ ...one, state: 'signed-out' }, both.accounts[1]] })[1].state).toBe('Account 1, not signed in')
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
test('a key goes by the name of its service, and may be picked, used and lost like an account', () => {
  const with_ = now('key', 'ready', 'missing', KEY)
  nameKey(KEY)
  expect([nameOf('key'), pickSays(with_)]).toEqual(['DeepSeek', { name: 'DeepSeek', act: 'Change' }])
  expect(listSays(with_)[2]).toEqual({ agent: 'key', name: 'DeepSeek', state: 'With your key', on: true })
  expect(otherReady(now('claude', 'ready', 'missing', KEY), 'claude')).toBe('key')
  nameKey(null)
  expect(pickSays(now('key', 'missing', 'missing'))).toEqual({ name: 'Your AI', not: 'has no key', act: 'Change' })
})
test('before anything starts it is said that a model does not see, and that a key is not kept', () => {
  expect([blindSays(null), blindSays(KEY), takenSays(KEY)]).toEqual(['', '', ''])
  expect(blindSays({ ...KEY, sees: false })).toMatch(/^DeepSeek cannot see pictures .* still makes your film/)
  expect(blindSays({ ...KEY, service: 'other', name: 'small', model: 'small', sees: false })).toMatch(/^small cannot see pictures\. It still/)
  expect(takenSays({ ...KEY, kept: false })).toContain('forgets it when you close it')
})
test('each service has its address and key page over https, at most four models, and says how it is paid; each problem is said in plain words', () => {
  for (const s of SERVICES) {
    expect(s.models.length).toBeLessThanOrEqual(4)
    expect(s.pays).toContain('per use')
    if (s.id !== 'other') expect([s.address, s.keys].every((a) => a.startsWith('https://')) && s.models.length > 0).toBe(true)
  }
  for (const why of ['key', 'may', 'credit', 'limit', 'model', 'tools', 'busy', 'offline', 'address', 'unknown'] as const) expect(keyProblemSays(why, 'Grok')).not.toMatch(/\d{3}|endpoint|token|error|undefined/i)
  expect(keyProblemSays('offline', 'That service', true)).toContain('Is the program open')
  for (const name of ['Grok', 'ElevenLabs']) expect(keyProblemSays('may', name)).toMatch(/^The key is right, but it is not allowed .* new /)
  expect(keyProblemSays('may', 'ElevenLabs')).toContain('text to speech, reading your voices, and reading your account (user)')
})
test('Google is offered only where KapeCut starts it, and says whose account it is and who decides', () => {
  expect(listSays(now(null, 'missing', 'missing')).map((r) => r.agent)).toEqual(['codex', 'claude', 'key'])
  expect(listSays(now('agy', 'missing', 'missing', null, 'ready'))[2]).toEqual({ agent: 'agy', name: 'Google Antigravity', state: 'Signed in', on: true })
  expect(CHOICES[2].needs).toMatch(/your own Google account and its plan\. Google decides/)
})

test('says how to have the stronger models of Google, only where its list has none', () => {
  const all = (...names: string[]) => ({ agent: 'agy' as const, chosen: {}, models: names.map((name) => ({ id: name, name, efforts: [] })) })
  expect(planSays(all('Gemini Helium'))).toMatch(/Gemini Neon and Carbon, with a paid plan/)
  expect([planSays(all('Gemini Helium', 'Gemini Neon')), planSays(all()), planSays(null)]).toEqual(['', '', ''])
})

// The next AI goes on (ADR 0042)
const list = (key: Connected['key'] = null) => ({ ...now('claude', 'ready', 'ready', key, 'ready'), readsAll: 'windows' as const })
test('put in the list, each says what the user is to know: what it costs, what it can read, that it is blind, that it is not ready', () => {
  expect(nextSays(list(), 'claude')).toBe('')
  expect(nextSays(list(), 'codex')).toBe('On Windows, ChatGPT can read every file you can open on this computer, not only your film.')
  expect(nextSays({ ...list(), readsAll: null }, 'codex')).toBe('')
  expect(nextSays(list(), 'agy')).toMatch(/does not say clearly when it is used up, so no other AI goes on after it/)
  nameKey(KEY)
  expect(nextSays(list(KEY), 'key')).toBe('Each use costs you money at DeepSeek.')
  expect(nextSays(list({ ...KEY, sees: false }), 'key')).toMatch(/costs you money at DeepSeek\. DeepSeek cannot see pictures/)
  expect(nextSays(list({ ...KEY, service: 'grok', name: 'Grok' }), 'key')).toMatch(/does not say clearly/)
  expect(nextSays(list({ ...KEY, service: 'other', name: 'llama', model: 'llama' }), 'key')).toMatch(/^Each use costs money, unless this service is free\./)
  nameKey(null)
  expect(nextSays(now('claude', 'signed-out', 'ready'), 'claude')).toBe('It is passed over now: not signed in.')
})
test('a plan and a key of one maker are not both taken, and it says why', () => {
  const both = list({ ...KEY, service: 'gemini', name: 'Gemini', maker: 'agy' })
  expect(twinSays(both, ['agy'], 'key')).toMatch(/^Same maker as Google Antigravity\. The list takes one of each maker/)
  expect(twinSays(both, ['key'], 'agy')).toMatch(/^Same maker as/)
  expect([twinSays(both, ['claude'], 'key'), twinSays(list(KEY), ['agy'], 'key')]).toEqual(['', ''])
})
test('who took over and when; who was passed over, by name', () => {
  const at = new Date(2027, 0, 1, 14, 5).getTime()
  expect(tookSays({ from: 'claude', to: 'codex', at, passed: [] })).toBe('Claude is used up, so ChatGPT went on at 14:05.')
  expect(tookSays({ from: 'claude', to: 'codex', at, passed: [{ agent: 'agy', why: 'signed-out' }, { agent: 'key', why: 'missing' }] })).toBe('Claude is used up, so ChatGPT went on at 14:05. Google Antigravity was passed over: not signed in. Your AI was passed over: it has no key.')
})
test('another AI is not offered when it ran out in the same run', () => {
  expect(otherReady(list(), 'codex', [{ agent: 'claude', account: null }])).toBe('agy')
  expect(otherReady(now('claude', 'ready', 'ready'), 'codex', [{ agent: 'claude', account: null }])).toBeNull()
})
