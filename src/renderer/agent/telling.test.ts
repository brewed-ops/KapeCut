import { expect, test } from 'vitest'
import type { AgentNews } from '../../main/agent-bridge'
import type { AgentAside, AgentEvent } from '../../main/agents'
import { checked, didSays, hearTelling, howLong, nowSays, type Telling } from './telling'

type Said = (AgentEvent | AgentAside | { kind: 'alive' } | { kind: 'step'; doing: 'film' | 'looks' | 'fixes' | 'ask' }) & { s?: number }
/** s: the second it is heard at, one after the last when left out. */
const hear = (agent: 'claude' | 'codex', ...all: Said[]) => {
  let at = -1000
  return all.reduce<Telling | null>((t, { s, ...e }, n) => ((at = s === undefined ? at + 1000 : s * 1000), hearTelling(t, { run: 1, n, at, agent, ...e } as AgentNews)), null)!
}
const start: Said = { kind: 'started' }
const thinks: Said = { kind: 'thinks' }
const reads = (file: string | null): Said => ({ kind: 'does', what: 'reads', file })
const writes = (file: string | null): Said => ({ kind: 'does', what: 'writes', file })
const begins = (file: string): Said => ({ kind: 'begins', what: 'writes', file })
const types = (file: string, text: string, over?: string): Said => ({ kind: 'types', file, text, over })
const at = (t: Telling, s: number, scenes: string[] = [], online = true) => nowSays(t, s * 1000, scenes, online)!
const past = (t: Telling, scenes: string[] = []) => t.past.map((a) => didSays(a, scenes).text)

test('files read one after the other are one step, named as the user knows them', () => {
  const t = hear('claude', start, reads(null), reads('.kapecut/brief.json'), reads('project.json'), reads('footage/a.jpg'))
  expect(at(t, 4).label).toBe('Reading what you wrote, the film and more')
  expect(at(hear('claude', start, reads('.kapecut/brief.json')), 2).label).toBe('Reading what you wrote')
  expect(at(hear('claude', start, reads('footage/a.jpg')), 2)).toMatchObject({ label: 'Looking at your files', picture: 'footage/a.jpg' })
  expect(at(hear('claude', start, reads('footage/a.mp4')), 2).picture).toBeUndefined()
  expect(at(hear('claude', start, reads('.kapecut/skills/paper-moves/SKILL.md')), 2).label).toBe('Reading the skill: paper-moves')
  // It looks at it in the thought that follows, and no longer
  const looks = hear('claude', start, reads('footage/a.jpg'), { ...thinks, s: 4 })
  expect(at(looks, 5)).toMatchObject({ label: 'Thinking about your film', picture: 'footage/a.jpg' })
  expect(at(hearTelling(hearTelling(looks, { run: 1, n: 5, at: 6000, agent: 'claude', kind: 'readies' }), { run: 1, n: 6, at: 7000, agent: 'claude', kind: 'thinks' }), 8).picture).toBeUndefined()
  // Also with a breath between them
  expect(past(hear('claude', start, reads('.kapecut/brief.json'), { ...thinks, s: 2 }, { ...reads('style/style.md'), s: 2.5 }, thinks, { kind: 'done' }))).toEqual(['Read what you wrote and the look you picked'])
})

test('a long thought says how long, is told apart from one nobody hears of, and keeps its words as its own', () => {
  const t = hear('claude', start, { ...thinks, s: 1 }, { kind: 'alive', s: 40 })
  expect(at(t, 5)).toMatchObject({ label: 'Thinking about your film', time: '4 s', note: '' })
  expect(at(t, 41)).toMatchObject({ label: 'Still thinking about your film', time: '40 s', note: '', tag: 'still thinking, 40 s' })
  expect(at(t, 80).note).toBe('Nothing heard from Claude for 40 s.')
  expect(at(t, 300).note).toBe('Nothing heard from Claude for 4 min 20 s. You can press Stop, then Go on.')
  const said = hearTelling(t, { run: 1, n: 9, at: 50_000, agent: 'claude', kind: 'thought', text: 'First I look.\n\n**The timing** works out. Each word gets `0.4 s`.' })
  expect(said.words).toEqual({ text: 'The timing works out. Each word gets 0.4 s.', at: 50_000 })
  const over = hearTelling(said, { run: 1, n: 10, at: 51_000, agent: 'claude', kind: 'begins', what: 'writes', file: 'a.html' })
  expect(didSays(over.past.at(-1)!, [])).toEqual({ text: 'Thought about your film', words: 'The timing works out.', time: '50 s' })
  expect(over.words?.text).toContain('The timing') // they stay to be read while it goes on
})

test('a page being written says which Scene and how many lines, and is written only once it is there', () => {
  const t = hear('claude', start, begins('b.html'), types('b.html', 'one\ntwo\n'), types('b.html', 'three'))
  expect(at(t, 9, ['a.html', 'b.html'])).toMatchObject({ label: 'Writing clip 2: 3 lines', tag: 'writing clip 2' })
  expect(at(t, 9).label).toBe('Writing “b”: 3 lines') // nobody said yet which one it is
  expect(past(hear('claude', start, begins('b.html'), types('b.html', 'x\n'.repeat(1262)), writes('b.html')), ['b.html'])).toEqual(['Wrote clip 1: 1,263 lines'])
  expect(past(hear('claude', start, begins('b.html'), types('b.html', 'x'), { kind: 'failed', reason: 'stopped', message: '' }), ['b.html'])).toEqual(['Began to write clip 1'])
  const edit = hear('claude', start, begins('b.html'), types('b.html', 'x', 'y'))
  expect(at(edit, 9, ['b.html']).label).toBe('Changing clip 1')
})

test('ChatGPT says a page only once it is there, and that it does not tell its thoughts', () => {
  const t = hear('codex', start, thinks, { ...writes('a.html'), s: 60 })
  expect(past(t, ['a.html'])).toEqual(['Thought about your film', 'Wrote clip 1'])
  expect(didSays(t.past[1], []).time).toBe('')
  expect(at(t, 100)).toMatchObject({ label: 'Still thinking about your film', note: 'ChatGPT does not tell what it thinks. Last heard 40 s ago.' })
})

test('a command says what it is for in the words of the AI, when it gave any', () => {
  const t = hear('claude', start, { kind: 'readies' }, { kind: 'does', what: 'runs', file: null, why: 'Check the timing' })
  expect(at(t, 9)).toMatchObject({ label: 'Running a command', time: '8 s' })
  expect(t.words?.text).toBe('Check the timing')
  expect(didSays(hear('claude', start, { kind: 'readies' }, { kind: 'does', what: 'runs', file: null, why: 'Check the timing' }, thinks).past[0], [])).toMatchObject({ text: 'Ran a command', words: 'Check the timing' })
  expect(at(hear('claude', start, { kind: 'readies' }), 2).label).toBe('Preparing a command')
})

type Hand = 'opens' | 'searches' | 'gets' | 'sees' | 'cuts'
const hand = (what: Hand, file: string | null = null, kind: 'does' | 'begins' = 'does') => ({ kind, what, file }) as Said

test('on the web it says where it is and what it gets, in plain words, and which clip it looks at', () => {
  const film = ['a.html', 'b.html']
  const now = (...said: Said[]) => at(hear('claude', start, ...said), 3, film).label
  expect(now(hand('searches'))).toBe('Searching the web')
  expect(now(hand('opens', 'www.brewedops.com'))).toBe('Looking at brewedops.com')
  expect(now(hand('opens'))).toBe('Looking at a web page')
  expect(now(hand('gets', 'logo.svg'))).toBe('Getting your logo')
  expect(now(hand('gets', 'from-web/shop-front.jpg'))).toBe('Getting “shop front”')
  expect(now(hand('gets'))).toBe('Getting a file from the web')
  expect(now(hand('sees', 'b.html'))).toBe('Looking at clip 2')
  expect(now(hand('cuts', 'b.html'))).toBe('Cutting the pauses in clip 2')
  expect(now(reads('.kapecut/web/brewedops.com-1.jpg'))).toBe('Looking at pages on the web')
  expect(now(begins('.kapecut/found.md'))).toBe('Writing down what it found')
  expect(at(hear('claude', start, hand('sees', 'b.html')), 3, film).tag).toBe('looking at clip 2')
  const t = hear('claude', start, hand('searches'), thinks, { ...hand('opens', 'brewedops.com'), s: 9 }, thinks, { ...hand('gets', 'logo.svg'), s: 20 }, thinks, { ...hand('sees', 'a.html'), s: 40 }, { kind: 'done', s: 44 })
  expect(past(t, film)).toEqual(['Searched the web', 'Thought about your film', 'Looked at brewedops.com', 'Thought about your film', 'Got your logo', 'Thought about your film', 'Looked at clip 1'])
})

test('the same on the web again is one step, told at its beginning, at its end or at both', () => {
  expect(past(hear('claude', start, hand('opens', 'a.com'), hand('opens', 'a.com'), hand('opens', 'b.com'), hand('opens', 'c.com'), { kind: 'done' }))).toEqual(['Looked at a.com, b.com and more'])
  expect(at(hear('claude', start, hand('opens', 'a.com'), hand('opens', 'b.com')), 3).label).toBe('Looking at b.com')
  expect(past(hear('claude', start, hand('sees', 'a.html'), { ...thinks, s: 3 }, { ...hand('sees', 'a.html'), s: 4 }, { kind: 'done' }), ['a.html'])).toEqual(['Looked at clip 1'])
  expect(past(hear('claude', start, hand('gets', 'logo.svg', 'begins'), hand('gets', 'logo.svg'), { kind: 'done' }))).toEqual(['Got your logo'])
  expect(past(hear('claude', start, hand('searches', null, 'begins'), hand('searches'), { ...thinks, s: 3 }, { ...hand('searches'), s: 3.5 }, { kind: 'done' }))).toEqual(['Searched the web'])
})

test('a slow page is no silence to doubt', () => {
  const t = hear('claude', start, hand('opens', 'a.com'))
  expect([at(t, 30).note, at(t, 80).note]).toEqual(['', 'Nothing heard from Claude for 1 min 19 s.'])
})

test('no internet and a busy service are said until something else is heard', () => {
  const t = hear('claude', start, thinks, { kind: 'waits', why: 'offline' }, { kind: 'alive' })
  expect(at(t, 5)).toMatchObject({ label: 'Waiting for the internet', note: 'Claude cannot be reached. It tries again by itself.' })
  expect(at(hearTelling(t, { run: 1, n: 9, at: 9000, agent: 'claude', kind: 'thinks' }), 10).label).toBe('Thinking about your film')
  expect(at(hear('claude', start, { kind: 'waits', why: 'busy' }), 5).label).toBe('Waiting for Claude')
  expect(at(hear('codex', start, thinks), 5, [], false).label).toBe('Waiting for the internet')
})

test('KapeCut checks the film: which Scene, and one line once it is over', () => {
  const t = checked(hear('claude', start, { kind: 'step', doing: 'looks' }), { n: 2, of: 6 }, 3000)!
  expect(at(t, 9, [], false)).toMatchObject({ label: 'Checking clip 2 of 6', note: '' }) // it needs no internet
  const over = hearTelling(checked(t, { n: 3, of: 6 }, 4000), { run: 1, n: 5, at: 6000, agent: 'claude', kind: 'step', doing: 'ask' })
  expect(past(over)).toEqual(['Checked your film'])
  expect(at(over, 6).label).toBe('Getting to work')
  expect(at(hearTelling(over, { run: 1, n: 6, at: 7000, agent: 'claude', kind: 'thinks' }), 8).label).toBe('Thinking about your change')
})

test('what is of no use to the user makes no line, and a Run that is over does nothing', () => {
  const t = hear('claude', start, thinks, writes('.kapecut/plan.json'), { ...thinks, s: 3 }, { ...writes('project.json'), s: 3.5 }, { ...begins('.kapecut/activity.jsonl'), s: 3.6 }, { ...writes('.kapecut/activity.jsonl'), s: 3.7 }, { kind: 'done', s: 4 })
  expect(past(t)).toEqual(['Planned your film', 'Put the film together'])
  expect([t.now, nowSays(t, 9000, [], true)]).toEqual([null, null])
  expect(hearTelling(t, { run: 2, n: 0, at: 0, agent: 'codex', kind: 'started' })).toMatchObject({ run: 2, past: [], agent: 'codex' })
})

test('how long, in words', () => {
  expect([0, 999, 1000, 59_900, 60_000, 72_000, 3_600_000].map(howLong)).toEqual(['', '', '1 s', '59 s', '1 min', '1 min 12 s', '60 min'])
})

test('another AI that went on has its own line, with the time', () => {
  const at = new Date(2027, 0, 1, 14, 5).getTime()
  const t = hearTelling(hear('claude', start, reads('project.json')), { run: 1, n: 9, at, agent: 'codex', kind: 'takes-over', from: 'claude', passed: [] })
  expect(past(t)).toEqual(['Read the film', 'Claude is used up, so ChatGPT went on at 14:05.'])
  expect(t).toMatchObject({ agent: 'codex', now: { does: 'starts' } })
})
