import { expect, it } from 'vitest'
import type { AgentNews } from '../../main/agent-bridge'
import type { AgentEvent } from '../../main/agents'
import { heard, lastedSays, runSays, type RunView } from './run-view'

const news = (...events: AgentEvent[]) => events.reduce<RunView | null>((v, e, n) => heard(v, { run: 1, n, at: 1000 * n, agent: 'claude', ...e } as AgentNews), null)!
const writes = (file: string | null): AgentEvent => ({ kind: 'does', what: 'writes', file })

it('says in plain words the last thing the AI really did', () => {
  const did = (...events: AgentEvent[]) => news({ kind: 'started' }, ...events).did
  expect(did()).toBe('')
  expect(did({ kind: 'does', what: 'reads', file: '.kapecut/brief.json' })).toBe('Read what you wrote')
  expect(did({ kind: 'does', what: 'reads', file: 'style/style.md' })).toBe('Learned the look you picked')
  expect(did({ kind: 'does', what: 'reads', file: '.kapecut/footage.json' })).toBe('Looked at your clips')
  expect(did(writes('the-first-cup.html'))).toBe('Drew “the first cup”')
})

it('keeps the last thing while the AI does what says nothing to the user', () => {
  const quiet: AgentEvent[] = [writes('.kapecut/agent.json'), writes('project.json'), writes(null), { kind: 'does', what: 'runs', file: null }, { kind: 'does', what: 'reads', file: null }, { kind: 'says', text: 'ok' }]
  expect(news({ kind: 'started' }, writes('open.html'), ...quiet).did).toBe('Drew “open”')
})

it('a run is at work until its one end, and a new one starts clean', () => {
  const first = news({ kind: 'started' }, writes('a.html'), { kind: 'done' })
  expect([first.end?.kind, first.from]).toEqual(['done', 0])
  const next = heard(first, { run: 2, n: 0, at: 9000, agent: 'codex', kind: 'started' })
  expect(next).toEqual({ run: 2, agent: 'codex', from: 9000, did: '', end: null })
})

it('ends in one plain sentence and what to do next', () => {
  const end = (e: AgentEvent, film = true) => runSays(news({ kind: 'started' }, e), film)
  expect(runSays(news({ kind: 'started' }), false)).toEqual({ text: 'Claude is making your film.', next: [] })
  expect(end({ kind: 'done' })).toEqual({ text: 'Your film is ready. Watch it once before you post it.', next: [] })
  expect(end({ kind: 'done' }, false)).toEqual({ text: 'Claude ended without a film. Try again.', next: ['go-on'] })
  expect(end({ kind: 'failed', reason: 'stopped', message: 'Claude was stopped. What it finished is kept.' })).toEqual({ text: 'Claude was stopped. What it finished is kept.', next: ['go-on'] })
  expect(end({ kind: 'needs-sign-in', message: 'Sign in to Claude to go on.' }).next).toEqual(['sign-in'])
  expect(end({ kind: 'failed', reason: 'wrong-plan', message: 'x' }).next).toEqual(['another'])
  expect(end({ kind: 'plan-used-up', message: 'x' }).next).toEqual(['go-on', 'another'])
})

it('says how long it has been at it', () => {
  expect([0, 59_000, 60_000, 200_000].map(lastedSays)).toEqual(['', '', '1 min', '3 min'])
})
