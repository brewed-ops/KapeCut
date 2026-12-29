import { expect, test } from 'vitest'
import type { AgentNews } from '../../main/agent-bridge'
import type { AgentEvent } from '../../main/agents'
import { createLines, createShifts, createWander, heardWork, named, saysNow, type Work } from './work'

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

test('the waiting is shared: code is at the page in hand, else one of the two at a time, never for long', () => {
  const shown = (file?: string) => file === undefined || file === 'scenes/basil.html'
  const shifts = createShifts(1)
  const writes = (file: string) => hear({ kind: 'started' }, { kind: 'begins', what: 'writes', file })!
  expect(shifts(writes('scenes/basil.html'), 0, shown)).toEqual(['timeline-scenes', 'code'])
  expect(shifts(writes('scenes/new.html'), 0, shown)).toEqual(['timeline-scenes']) // its page is not on screen
  expect(shifts(hear({ kind: 'started' }, does('reads', 'scenes/basil.html'))!, 0, shown)).toEqual(['code'])
  const asked = hear({ kind: 'started' }, { kind: 'step', doing: 'ask', ask: 1, scene: 'scenes/basil.html' } as never)!
  expect(shifts(asked, 0, shown)).toEqual(['timeline-scenes']) // first to the Scene that was asked about
  const runs: number[] = []
  let was = ''
  for (let t = 0; t < 90_000; t += 100) {
    const [id, ...more] = shifts(asked, t, shown)
    expect(more).toEqual([])
    if (id !== was) runs.push(t)
    was = id
  }
  const lasted = runs.slice(1).map((t, i) => t - runs[i])
  expect(lasted.length).toBeGreaterThan(6)
  expect(Math.max(...lasted)).toBeLessThan(13_000)
  expect(new Set(lasted).size).toBeGreaterThan(3)
  expect(shifts(asked, 90_000, () => false)).toEqual(['timeline-scenes'])
})

test('a hand in the code goes along its lines, stays in it and never rests for long', () => {
  const at = createLines(3)
  const rect = { left: 50, right: 300, top: 100, bottom: 400 }
  let [last, since, longest] = ['', 0, 0]
  for (let t = 0; t < 60_000; t += 16) {
    const p = at(t, rect, false)
    expect(p.x >= 50 && p.x <= 300 && p.y >= 100 && p.y <= 400).toBe(true)
    const spot = `${p.x} ${p.y}`
    if (spot !== last) [last, since] = [spot, t]
    longest = Math.max(longest, t - since)
  }
  expect(longest).toBeLessThan(1700)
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
  expect(saysNow(work, 2000)).toBe('drawing “basil”')
  expect(saysNow(work, 60_000)).toBe('working on “basil”')
})

test('a hand at work stays in its place and never goes the same round twice', () => {
  const wander = createWander(1, () => {})
  const rect = { left: 100, right: 400, top: 10, bottom: 40 }
  const spots: string[] = []
  for (let t = 0; t < 120_000; t += 50) {
    const p = wander(t, rect, false)
    expect(p.x >= 100 && p.x <= 400 && p.y >= 10 && p.y <= 40).toBe(true)
    const spot = `${p.x.toFixed(1)} ${p.y.toFixed(1)}`
    if (spots.at(-1) !== spot) spots.push(spot)
  }
  expect(spots.length).toBeGreaterThan(30)
  expect(new Set(spots).size).toBe(spots.length)
})
