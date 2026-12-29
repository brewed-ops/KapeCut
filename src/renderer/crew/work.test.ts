import { expect, test } from 'vitest'
import type { AgentNews } from '../../main/agent-bridge'
import type { AgentEvent } from '../../main/agents'
import { atCheck, heardWork, named, saysNow, sceneOf, type Work } from './work'

const SCENES = ['scenes/first-pour.html', 'scenes/basil.html']
const hear = (...events: AgentEvent[]) => events.reduce<Work | null>((w, e, n) => heardWork(w, { run: 1, n, at: 1000 * n, agent: 'claude', ...e } as AgentNews, SCENES), null)
const does = (what: 'reads' | 'writes' | 'runs', file: string | null): AgentEvent => ({ kind: 'does', what, file })

test('a cursor is at work from the start of the Run to its end', () => {
  expect(hear({ kind: 'started' })).toMatchObject({ id: 'timeline-scenes', bench: { on: 'film' }, says: 'getting to work' })
  expect(hear({ kind: 'started' }, { kind: 'done' })).toBeNull()
})

test('it says what the AI really did', () => {
  const says = (e: AgentEvent) => hear({ kind: 'started' }, e)?.says
  expect(says(does('reads', '.kapecut/brief.json'))).toBe('reading your notes')
  expect(says(does('reads', 'footage/pour.mp4'))).toBe('looking at your clips')
  expect(says(does('reads', '.kapecut/small/logo.png.jpg'))).toBe('looking at your files')
  expect(says(does('writes', 'scenes/first-pour.html'))).toBe('drawing “first pour”')
  expect(says(does('writes', 'project.json'))).toBe('changing the film')
  expect(says(does('runs', null))).toBe('running a command')
  expect(says(does('reads', null))).toBe('getting to work') // outside the Project: nothing to say
})

test('it goes to the Scene the work is about, and to the free end for one that is not there yet', () => {
  expect(hear({ kind: 'started' }, does('reads', 'scenes/basil.html'))?.bench).toEqual({ on: 'scene', file: 'scenes/basil.html' })
  expect(hear({ kind: 'started' }, does('writes', 'scenes/new.html'))?.bench).toEqual({ on: 'space' })
  expect(hear({ kind: 'started' }, { kind: 'says', text: 'Now I shorten the first pour a little.' })?.bench).toEqual({ on: 'scene', file: 'scenes/first-pour.html' })
})

test('once it speaks of something else, the last Scene is not named any more', () => {
  const drew = [{ kind: 'started' }, does('writes', 'scenes/first-pour.html')] as AgentEvent[]
  const work = hear(...drew, { kind: 'says', text: 'Last sip: I write the new page.' })!
  expect(work.bench).toEqual({ on: 'film' })
  expect(saysNow(work, work.at)).toBe('working on your film')
  expect(hear(...drew, does('writes', 'project.json'))).toMatchObject({ bench: { on: 'film' }, says: 'changing the film' })
  expect(hear(...drew, { kind: 'says', text: 'Next is last-sip.html' })?.bench).toEqual({ on: 'space' })
})

test('a change that was asked for is about the Scene on the Stage, also when the AI does not name it', () => {
  const asked = [{ kind: 'started' }, { kind: 'step', doing: 'ask', ask: 1, scene: 'scenes/basil.html' }] as unknown as AgentEvent[]
  const basil = { on: 'scene', file: 'scenes/basil.html' }
  expect(hear(...asked)).toMatchObject({ bench: basil, says: 'working on “basil”' })
  expect(hear(...asked, does('reads', 'project.json'))).toMatchObject({ bench: basil, says: 'looking at the film' })
  expect(hear(...asked, { kind: 'says', text: 'I make the words larger.' })).toMatchObject({ bench: basil, goes: 'working on “basil”' })
  expect(hear(...asked, does('writes', 'scenes/first-pour.html'))?.bench).toEqual({ on: 'scene', file: 'scenes/first-pour.html' }) // what it really does counts more
  expect(hear(...asked, { kind: 'step', doing: 'looks' } as never)).toMatchObject({ bench: { on: 'film' }, says: 'looking at the film' })
  expect(hear({ kind: 'started' }, { kind: 'step', doing: 'ask', scene: 'gone.html' } as never)?.bench).toEqual({ on: 'film' })
})

test('the files that are no part of the film send no cursor there', () => {
  expect(hear({ kind: 'started' }, does('writes', '.kapecut/plan.json'))).toMatchObject({ bench: { on: 'film' }, says: 'planning your film' })
  expect(hear({ kind: 'started' }, does('writes', '.kapecut/film/hand.json'))?.says).toBe('getting to work')
  expect(hear({ kind: 'started' }, does('reads', '.kapecut/film/look/1.jpg'))?.says).toBe('looking at the film')
})

test('while a page is being written that is said until it is there, however long it takes', () => {
  const work = hear({ kind: 'started' }, { kind: 'begins', what: 'writes', file: 'scenes/basil.html' })!
  expect(work).toMatchObject({ bench: { on: 'scene', file: 'scenes/basil.html' }, page: { file: 'scenes/basil.html', how: 'writes' } })
  expect(saysNow(work, work.at + 60_000)).toBe('drawing “basil”')
  expect(hear({ kind: 'started' }, { kind: 'begins', what: 'writes', file: 'scenes/basil.html' }, does('writes', 'scenes/basil.html'))?.page).toBeUndefined()
  expect(hear({ kind: 'started' }, { kind: 'begins', what: 'writes', file: '.kapecut/film/hand.json' })?.says).toBe('getting to work')
})

test('a command goes on until something else is heard, then it thinks, and rests at the last real work', () => {
  const events = [{ kind: 'started' }, does('writes', 'scenes/basil.html'), does('runs', null)] as AgentEvent[]
  const runs = hear(...events)!
  expect(saysNow(runs, runs.at + 60_000)).toBe('running a command')
  const thinks = hear(...events, { kind: 'thinks' } as never)!
  expect(saysNow(thinks, thinks.at)).toBe('thinking')
  expect(saysNow(thinks, thinks.at + 60_000)).toBe('thinking')
  expect(sceneOf(thinks, SCENES)).toBe('scenes/basil.html')
  const plans = hear(...events, does('writes', 'project.json'))!
  expect(plans.bench).toEqual({ on: 'film' })
  expect(sceneOf(plans, SCENES)).toBe('scenes/basil.html')
  expect(sceneOf(hear({ kind: 'started' })!, SCENES)).toBeUndefined()
  const makes = hear(...events, does('writes', 'scenes/new.html'))!
  expect(sceneOf(makes, SCENES)).toBeUndefined() // it is at the free end
  expect(sceneOf(makes, [...SCENES, 'scenes/new.html'])).toBe('scenes/new.html') // until the film has it
})

test('while the text of a page comes in, it stays the page that is written', () => {
  const work = hear({ kind: 'started' }, { kind: 'begins', what: 'writes', file: 'scenes/basil.html' }, { kind: 'types', file: 'scenes/basil.html', text: '<p>' } as never)!
  expect(work).toMatchObject({ says: 'drawing “basil”', page: { file: 'scenes/basil.html', how: 'writes' } })
})

test('the check of the film says which Scene it is at, for as long as it takes, and is over with the next thing heard', () => {
  const checks = atCheck(hear({ kind: 'started' }, { kind: 'step', doing: 'looks' } as never)!, { file: 'scenes/basil.html', n: 2, of: 6 }, 5000)
  expect(checks).toMatchObject({ id: 'review', bench: { on: 'scene', file: 'scenes/basil.html' } })
  expect(saysNow(checks, 90_000)).toBe('checking Scene 2 of 6')
  const after = heardWork(checks, { run: 1, n: 9, at: 9000, agent: 'claude', kind: 'step', doing: 'fixes' } as AgentNews, SCENES)!
  expect(after).toMatchObject({ id: 'timeline-scenes', bench: { on: 'film' }, says: 'looking the film over' })
})

test('a line that names two Scenes, or none, names no place', () => {
  expect(named('First pour, then basil', SCENES)).toBeUndefined()
  expect(named('All good', SCENES)).toBeUndefined()
  expect(named('scenes/basil.html is next', SCENES)).toBe('scenes/basil.html')
  expect(named('basil.html is next', SCENES)).toBe('scenes/basil.html')
  expect(named('New last Scene, last-sip.html, with the cup from first pour', SCENES)).toBe('last-sip.html')
})

test('words of a while ago are not said as if they were now', () => {
  const work = hear({ kind: 'started' }, does('writes', 'scenes/basil.html'))!
  expect(saysNow(hear({ kind: 'started' })!, 60_000)).toBe('thinking')
  expect(saysNow(work, 2000)).toBe('drawing “basil”')
  expect(saysNow(work, 60_000)).toBe('working on “basil”')
})
