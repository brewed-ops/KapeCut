import { expect, test } from 'vitest'
import type { AgentNews } from '../../main/agent-bridge'
import type { AgentEvent } from '../../main/agents'
import { atCheck, heardWork, named, sceneOf, type Work } from './work'

const SCENES = ['scenes/first-pour.html', 'scenes/basil.html']
const hear = (...events: AgentEvent[]) => events.reduce<Work | null>((w, e, n) => heardWork(w, { run: 1, n, at: 1000 * n, agent: 'claude', ...e } as AgentNews, SCENES), null)
const does = (what: 'reads' | 'writes' | 'runs', file: string | null): AgentEvent => ({ kind: 'does', what, file })
const basil = { on: 'scene', file: 'scenes/basil.html' }

test('a cursor is at work from the start of the Run to its end', () => {
  expect(hear({ kind: 'started' })).toMatchObject({ id: 'timeline-scenes', bench: { on: 'film' } })
  expect(hear({ kind: 'started' }, { kind: 'done' })).toBeNull()
})

test('it goes to the Scene the work is about, and to the free end for one that is not there yet', () => {
  expect(hear({ kind: 'started' }, does('reads', 'scenes/basil.html'))?.bench).toEqual(basil)
  expect(hear({ kind: 'started' }, does('writes', 'scenes/new.html'))?.bench).toEqual({ on: 'space' })
  expect(hear({ kind: 'started' }, { kind: 'says', text: 'Now I shorten the first pour a little.' })?.bench).toEqual({ on: 'scene', file: 'scenes/first-pour.html' })
})

test('once it speaks of something else, it is at the film again', () => {
  const drew = [{ kind: 'started' }, does('writes', 'scenes/first-pour.html')] as AgentEvent[]
  expect(hear(...drew, { kind: 'says', text: 'Last sip: I write the new page.' })!.bench).toEqual({ on: 'film' })
  expect(hear(...drew, does('writes', 'project.json'))).toMatchObject({ bench: { on: 'film' } })
  expect(hear(...drew, { kind: 'says', text: 'Next is last-sip.html' })?.bench).toEqual({ on: 'space' })
})

test('a change that was asked for is about the Scene on the Stage, also when the AI does not name it', () => {
  const asked = [{ kind: 'started' }, { kind: 'step', doing: 'ask', ask: 1, scene: 'scenes/basil.html' }] as unknown as AgentEvent[]
  expect(hear(...asked)?.bench).toEqual(basil)
  expect(hear(...asked, does('reads', 'project.json'))?.bench).toEqual(basil)
  expect(hear(...asked, { kind: 'says', text: 'I make the words larger.' })?.bench).toEqual(basil)
  expect(hear(...asked, does('writes', 'scenes/first-pour.html'))?.bench).toEqual({ on: 'scene', file: 'scenes/first-pour.html' }) // what it really does counts more
  expect(hear(...asked, { kind: 'step', doing: 'looks' } as never)?.bench).toEqual({ on: 'film' })
  expect(hear({ kind: 'started' }, { kind: 'step', doing: 'ask', scene: 'gone.html' } as never)?.bench).toEqual({ on: 'film' })
})

test('a page is in hand from its beginning until it is there; a command and a thought rest at the last real work', () => {
  const begun = [{ kind: 'started' }, { kind: 'begins', what: 'writes', file: 'scenes/basil.html' }] as AgentEvent[]
  const page = { file: 'scenes/basil.html', how: 'writes' }
  expect(hear(...begun)).toMatchObject({ bench: basil, page })
  expect(hear(...begun, { kind: 'types', file: 'scenes/basil.html', text: '<p>' } as never)).toMatchObject({ page })
  expect(hear(...begun, does('writes', 'scenes/basil.html'))?.page).toBeUndefined()
  const events = [{ kind: 'started' }, does('writes', 'scenes/basil.html'), does('runs', null), { kind: 'thinks' }] as AgentEvent[]
  expect(sceneOf(hear(...events)!, SCENES)).toBe('scenes/basil.html')
  const plans = hear(...events, does('writes', 'project.json'))!
  expect(plans.bench).toEqual({ on: 'film' })
  expect(sceneOf(plans, SCENES)).toBe('scenes/basil.html')
  expect(sceneOf(hear({ kind: 'started' })!, SCENES)).toBeUndefined()
  const makes = hear(...events, does('writes', 'scenes/new.html'))!
  expect(sceneOf(makes, SCENES)).toBeUndefined() // it is at the free end
  expect(sceneOf(makes, [...SCENES, 'scenes/new.html'])).toBe('scenes/new.html') // until the film has it
})

test('it goes to the Scene it looks at, and rests where it was while it is on the web', () => {
  const drew = [{ kind: 'started' }, does('writes', 'scenes/first-pour.html')] as AgentEvent[]
  expect(hear(...drew, { kind: 'does', what: 'sees', file: 'scenes/basil.html' })).toMatchObject({ bench: basil, last: 'scenes/basil.html' })
  for (const web of [{ what: 'opens', file: 'brewedops.com' }, { what: 'searches', file: null }, { what: 'gets', file: 'page.html' }] as const)
    for (const kind of ['does', 'begins'] as const) expect(hear(...drew, { kind, ...web })?.bench).toEqual({ on: 'scene', file: 'scenes/first-pour.html' })
})

test('words and signs of life move nothing', () => {
  const work = hear({ kind: 'started' }, does('reads', 'footage/a.jpg'), { kind: 'begins', what: 'writes', file: 'scenes/basil.html' })!
  for (const e of [{ kind: 'alive' }, { kind: 'thought', text: 'First pour is next' }, { kind: 'waits', why: 'busy' }]) expect(heardWork(work, { run: 1, n: 9, at: 9, agent: 'claude', ...e } as AgentNews, SCENES)).toBe(work)
})

test('the check of the film is at one Scene, and is over with the next thing heard', () => {
  const checks = atCheck(hear({ kind: 'started' }, { kind: 'step', doing: 'looks' } as never)!, { file: 'scenes/basil.html', n: 2, of: 6 })
  expect(checks).toMatchObject({ id: 'review', bench: basil })
  const after = heardWork(checks, { run: 1, n: 9, at: 9000, agent: 'claude', kind: 'step', doing: 'fixes' } as AgentNews, SCENES)!
  expect(after).toMatchObject({ id: 'timeline-scenes', bench: { on: 'film' } })
})

test('a line that names two Scenes, or none, names no place', () => {
  expect(named('First pour, then basil', SCENES)).toBeUndefined()
  expect(named('All good', SCENES)).toBeUndefined()
  expect(named('scenes/basil.html is next', SCENES)).toBe('scenes/basil.html')
  expect(named('basil.html is next', SCENES)).toBe('scenes/basil.html')
  expect(named('New last Scene, last-sip.html, with the cup from first pour', SCENES)).toBe('last-sip.html')
})
