import { expect, it, test } from 'vitest'
import type { AgentNews } from '../../main/agent-bridge'
import type { AgentEvent } from '../../main/agents'
import { faultsSay, heard, lastedSays, runSays, undone, type RunView } from './run-view'

const news = (...events: AgentEvent[]) => events.reduce<RunView | null>((v, e, n) => heard(v, { run: 1, n, at: 1000 * n, agent: 'claude', ...e } as AgentNews), null)!
const writes = (file: string | null): AgentEvent => ({ kind: 'does', what: 'writes', file })

it('says in plain words the last thing the AI really did', () => {
  const did = (...events: AgentEvent[]) => news({ kind: 'started' }, ...events).did
  expect(did()).toBe('')
  expect(did({ kind: 'does', what: 'reads', file: '.kapecut/brief.json' })).toBe('Read what you wrote')
  expect(did({ kind: 'does', what: 'reads', file: 'style/style.md' })).toBe('Learned the look you picked')
  expect(did({ kind: 'does', what: 'reads', file: '.kapecut/footage.json' })).toBe('Looked at your files')
  expect(did({ kind: 'does', what: 'reads', file: '.kapecut/small/logo.png.jpg' })).toBe('Looked at your files')
  expect(did({ kind: 'does', what: 'reads', file: '.kapecut/film/clip-1.jpg' })).toBe('Looked at your clips')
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
  expect(end({ kind: 'done' }, false)).toEqual({ text: 'Claude ended without a film. Press Go on to try once more.', next: ['go-on'] })
  expect(end({ kind: 'failed', reason: 'stopped', message: 'Claude was stopped. What it finished is kept.' })).toEqual({ text: 'Claude was stopped. What it finished is kept.', next: ['go-on'] })
  expect(end({ kind: 'needs-sign-in', message: 'Sign in to Claude to go on.' }).next).toEqual(['sign-in'])
  expect(end({ kind: 'failed', reason: 'wrong-plan', message: 'x' }).next).toEqual(['another'])
  expect(end({ kind: 'failed', reason: 'old', message: 'x' }).next).toEqual(['update', 'another'])
  expect(end({ kind: 'failed', reason: 'settings', message: 'x' }).next).toEqual(['another', 'go-on'])
  expect(end({ kind: 'plan-used-up', message: 'x' }).next).toEqual(['go-on', 'another'])
})

it('the other AI comes first when it is signed in and the one that worked cannot go on', () => {
  const next = (e: AgentEvent) => runSays(news({ kind: 'started' }, e), true, '', true).next
  expect(next({ kind: 'plan-used-up', message: 'x' })).toEqual(['another', 'go-on'])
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
  expect(heard(view, { ...at, n: 2, kind: 'does', what: 'writes', file: 'end-card.html' }).did).toBe('Changed “end card”')
  expect(runSays(heard(view, { ...at, n: 3, kind: 'done', about: 'ask' }), true, 'The headline is bigger.')).toEqual({ text: 'The headline is bigger.', next: [] })
  expect(faultsSay([])).toBe('')
  expect(faultsSay([{ kind: 'past', scene: 'end-card.html', why: 'x' }, { kind: 'past', scene: 'end-card.html', why: 'y' }])).toBe('Some words in “end card” go out of the picture. Ask for it below, or change it by hand.')
})
