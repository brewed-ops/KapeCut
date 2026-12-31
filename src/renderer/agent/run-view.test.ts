import { expect, it, test } from 'vitest'
import type { AgentNews } from '../../main/agent-bridge'
import type { AgentEvent } from '../../main/agents'
import type { Fault } from './film'
import { faultsSay, heard, lastedSays, mendAsk, runSays, undone, type RunView } from './run-view'

const news = (...events: AgentEvent[]) => events.reduce<RunView | null>((v, e, n) => heard(v, { run: 1, n, at: 1000 * n, agent: 'claude', ...e } as AgentNews), null)!
const writes = (file: string | null): AgentEvent => ({ kind: 'does', what: 'writes', file })

it('a run is at work until its one end, and a new one starts clean', () => {
  const first = news({ kind: 'started' }, writes('a.html'), { kind: 'done' })
  expect([first.end?.kind, first.from]).toEqual(['done', 0])
  const next = heard(first, { run: 2, n: 0, at: 9000, agent: 'codex', kind: 'started' })
  expect(next).toEqual({ run: 2, agent: 'codex', from: 9000, end: null })
})

it('ends in one plain sentence and what to do next', () => {
  const end = (e: AgentEvent, film = true) => runSays(news({ kind: 'started' }, e), film)
  expect(runSays(news({ kind: 'started' }), false)).toEqual({ text: 'Claude is making your film.', next: [] })
  expect(end({ kind: 'done' })).toEqual({ text: 'Your film is ready. Watch it once before you post it.', next: [] })
  expect(end({ kind: 'done' }, false)).toEqual({ text: 'Claude ended without a film. Press Go on to try once more.', next: ['go-on'] })
  expect(end({ kind: 'failed', reason: 'stopped', message: 'Claude was stopped. What it finished is kept.' })).toEqual({ text: 'Claude was stopped. What it finished is kept.', next: ['go-on'] })
  expect(end({ kind: 'needs-sign-in', message: 'Sign in to Claude to go on.' }).next).toEqual(['sign-in'])
  expect(end({ kind: 'failed', reason: 'wrong-plan', message: 'x' }).next).toEqual(['another'])
  expect(end({ kind: 'failed', reason: 'old', message: 'x' }).next).toEqual(['update', 'another'])
  expect(end({ kind: 'failed', reason: 'settings', message: 'x' }).next).toEqual(['another', 'go-on'])
  expect(end({ kind: 'plan-used-up', message: 'x.' })).toEqual({ text: 'x. What is there is yours: you can change and export it by hand.', next: ['go-on', 'another', 'by-hand'] })
  expect(end({ kind: 'plan-used-up', message: 'x.' }, false).text).toBe('x. You can also make the film yourself.')
})

it('the other AI comes first when it is signed in and the one that worked cannot go on', () => {
  const next = (e: AgentEvent) => runSays(news({ kind: 'started' }, e), true, '', true).next
  expect(next({ kind: 'plan-used-up', message: 'x' })).toEqual(['another', 'go-on', 'by-hand'])
  expect(next({ kind: 'needs-sign-in', message: 'x' })).toEqual(['another', 'sign-in'])
  expect(next({ kind: 'failed', reason: 'wrong-plan', message: 'x' })).toEqual(['another'])
  expect(next({ kind: 'failed', reason: 'stopped', message: 'x' })).toEqual(['go-on'])
})

it('names the AI that is at work now, also when another one took over within the run', () => {
  const view = heard(news({ kind: 'started' }), { run: 1, n: 1, at: 5, agent: 'codex', kind: 'step', doing: 'ask' })
  expect(runSays(view, true).text).toBe('ChatGPT is changing your film.')
})

it('a film nobody could check is not called ready', () => {
  const end = (about: 'film' | 'ask') => news({ kind: 'started' }, { kind: 'done', about, unchecked: true } as AgentEvent)
  expect(runSays(end('film'), true)).toEqual({ text: 'Your film was not checked to the end. Press Go on to check it.', next: ['go-on'] })
  expect(runSays(end('ask'), true, 'The title is red.')).toEqual({ text: 'The title is red. Your film was not checked to the end. Press Go on to check it.', next: ['go-on'] })
  expect([undone(end('film').end), undone(news({ kind: 'done' }).end), undone(news({ kind: 'plan-used-up', message: 'x' }).end)]).toEqual([true, false, true])
})

it('says how long it has been at it', () => {
  expect([0, 59_000, 60_000, 200_000].map(lastedSays)).toEqual(['', '', '1 min', '3 min'])
})

test('the steps after a film, and what is told at the end of each', () => {
  const at = { run: 1, at: 0, agent: 'claude' as const }
  let view = heard(null, { ...at, n: 0, kind: 'started' })
  const step = (doing: 'looks' | 'fixes' | 'ask') => runSays((view = heard(view, { ...at, n: 1, kind: 'step', doing })), true).text
  expect([step('looks'), step('fixes'), step('ask')]).toEqual(['KapeCut is checking your film.', 'Claude is looking over your film.', 'Claude is changing your film.'])
  expect(runSays(heard(view, { ...at, n: 3, kind: 'done', about: 'ask' }), true, 'The headline is bigger.')).toEqual({ text: 'The headline is bigger.', next: [] })
  expect(faultsSay([])).toBe('')
  const past = { kind: 'past', scene: 'end-card.html', why: 'x' } as const
  expect(faultsSay([past, { ...past, why: 'y' }])).toBe('Some words in “end card” go out of the picture. Press Put it right, or change it by hand.')
})

test('what the check still finds has a button that asks for all of it', () => {
  const past = { kind: 'past', scene: 'end-card.html', why: 'x' } as const
  const faults: Fault[] = [past, { ...past, kind: 'zone' }, { ...past, kind: 'over' }]
  const end = (about: 'film' | 'ask', faults?: Fault[]) => heard(null, { run: 1, at: 0, agent: 'claude', n: 0, kind: 'done', about, faults })
  expect([runSays(end('film', faults), true).next, runSays(end('ask', faults), true).next]).toEqual([['mend'], ['mend']])
  expect([runSays(end('film', []), true).next, runSays(end('film', faults), false).next]).toEqual([[], ['go-on']])
  expect(faultsSay(faults)).toContain('And 1 more like that.')
  expect(mendAsk(faults)).toBe('Some words in “end card” go out of the picture. Some words in “end card” may be under an app’s own buttons once you post it. Some words in “end card” lie over each other. Put that right.')
})

test('another AI went on (ADR 0042): said while it works and at the end; all used up: each is named, and the film can be finished by hand', () => {
  const at = new Date(2027, 0, 1, 14, 5).getTime()
  const claude = { run: 1, agent: 'claude' as const }
  const codex = { run: 1, agent: 'codex' as const }
  let view = heard(heard(null, { ...claude, n: 0, at, kind: 'started' }), { ...claude, n: 1, at, kind: 'step', doing: 'fixes' })
  view = heard(view, { ...codex, n: 2, at, kind: 'takes-over', from: 'claude', passed: [] })
  expect(runSays(view, true)).toEqual({ text: 'ChatGPT is making your film. Claude is used up, so ChatGPT went on at 14:05.', next: [] })
  expect(runSays(heard(view, { ...codex, n: 3, at, kind: 'done', about: 'film' }), true).text).toBe('Your film is ready. Watch it once before you post it. Claude is used up, so ChatGPT went on at 14:05.')
  const spent = [{ agent: 'claude' as const, account: null }, { agent: 'codex' as const, account: null }]
  const over = heard(view, { ...codex, n: 3, at, kind: 'plan-used-up', message: 'x.', spent, passed: [{ agent: 'agy', why: 'signed-out' }] })
  expect(runSays(over, true)).toEqual({ text: 'Claude and ChatGPT are used up for now. Google Antigravity was passed over: not signed in. What is there is yours: you can change and export it by hand.', next: ['go-on', 'another', 'by-hand'] })
  expect(runSays(heard(view, { ...claude, run: 2, n: 0, at, kind: 'started' }), true).text).toBe('Claude is making your film.')
})
