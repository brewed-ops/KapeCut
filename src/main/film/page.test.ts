import type { WebContents } from 'electron'
import { afterEach, expect, test, vi } from 'vitest'

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (...a: unknown[]) => unknown>() }))
vi.mock('../app-sender', () => ({ handle: (name: string, fn: (...a: unknown[]) => unknown) => handlers.set(name, fn), tell: (page: WebContents, channel: string, ...news: unknown[]) => page.send(channel, ...news) }))
// The window that draws (e2e/look.e2e.ts has the real one): it works until it is stopped.
const { windows } = vi.hoisted(() => ({ windows: [] as { job: { look: unknown }; stop: AbortSignal; at: (at: object) => void; wrong: (e: object) => void }[] }))
vi.mock('./look-window', () => ({ lookIn: (job: { look: unknown }, stop: AbortSignal, at: () => void, wrong: () => void) => (windows.push({ job, stop, at, wrong }), new Promise((done) => stop.addEventListener('abort', () => done(null)))) }))
import { askPage, readSeen, withErrors } from './page'

afterEach(() => (vi.useRealTimers(), void (windows.length = 0)))
/** A page that never answers by itself. */
const quiet = () => {
  const sent: unknown[][] = []
  return { sent, page: { on: () => {}, isDestroyed: () => false, send: (...a: unknown[]) => sent.push(a) } as unknown as WebContents }
}
const LOOK = { jumps: [], pictures: true }

test('stopped just before the page is asked: nobody waits for it', async () => {
  const { page, sent } = quiet()
  const answer = askPage(page, () => AbortSignal.abort(), () => false).look(LOOK)
  expect(await Promise.race([answer, new Promise((r) => setTimeout(r, 500, 'still waits'))])).toBe(null)
  expect(sent).toEqual([])
})
test('the time an Export takes does not count: the page looks only after it', async () => {
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const { page } = quiet()
  let exporting = true
  let over: unknown = 'waits'
  const ask = () => void askPage(page, () => undefined, () => exporting).look(LOOK).then((seen) => (over = seen))
  ask()
  await vi.advanceTimersByTimeAsync(30 * 60_000)
  expect(over).toBe('waits')
  exporting = false
  await vi.advanceTimersByTimeAsync(7 * 60_000)
  expect(over).toBe('waits')
  handlers.get('film:answer')!({}, 1, [seen])
  await vi.advanceTimersByTimeAsync(0)
  expect(over).toEqual([seen])
  ;(over = 'waits'), ask()
  await vi.advanceTimersByTimeAsync(9 * 60_000)
  expect(over).toBe(null) // a page that hangs still ends
  expect(vi.getTimerCount()).toBe(0)
})

const seen = { file: 'a.html', total: 2, frames: 60, faults: [], notes: [], jumps: [], picture: null }
test('an error a Scene logged makes it broken, told once and with its own words', () => {
  const [one, again] = withErrors([seen, seen], [{ file: 'a.html', text: 'Uncaught ReferenceError: cup is not defined' }, { file: 'b.html', text: 'other' }])
  expect(one.faults).toEqual([{ kind: 'broken', scene: 'a.html', why: 'Uncaught ReferenceError: cup is not defined' }])
  expect(again.faults).toEqual([])
  const [both] = withErrors([{ ...seen, faults: [{ kind: 'broken', scene: 'a.html', why: 'Scene has no window.renderAt(t)' }] }], [{ file: 'a.html', text: 'Uncaught SyntaxError' }])
  expect(both.faults).toEqual([{ kind: 'broken', scene: 'a.html', why: 'Scene has no window.renderAt(t). Uncaught SyntaxError' }])
})
test('the page is asked to cut the pauses of a clip, and only words come back', async () => {
  const { page, sent } = quiet()
  const film = askPage(page, () => undefined, () => false)
  for (const [answer, is] of [['2 pauses cut', '2 pauses cut'], [[seen], null]] as const) {
    const said = film.silences('talk.html', 'tight')
    const [, id, ask] = sent.at(-1)!
    expect(ask).toEqual({ kind: 'silences', file: 'talk.html', step: 'tight' })
    handlers.get('film:answer')!({}, id, answer)
    expect(await said).toBe(is)
  }
})
test('takes only what fits of an answer', () => {
  expect(readSeen(null)).toBe(null)
  expect(readSeen([{ file: 'a.html', total: 2, frames: 60, faults: [{ kind: 'made up' }, { kind: 'past', scene: 'a.html', why: 'x'.repeat(900) }], picture: 'no' }])).toEqual([{ ...seen, faults: [{ kind: 'past', scene: 'a.html', why: 'x'.repeat(500) }] }])
})

test('a window checks the film only for what main asked, one at a time, and none is left once it is answered', async () => {
  const { page, sent } = quiet()
  const over = askPage(page, () => undefined, () => false).look(LOOK)
  const look = (id: number) => void handlers.get('film:look')!({}, id, { fps: 30, look: { jumps: [[9]], pictures: false } })
  look(7)
  expect(windows).toEqual([]) // nobody asked for that one
  look(1)
  expect(windows[0].job).toEqual({ fps: 30, look: LOOK }) // what to look for is main's to say
  windows[0].at({ file: 'a.html', n: 1, of: 2 })
  expect(sent.at(-1)).toEqual(['agent:look', { file: 'a.html', n: 1, of: 2 }])
  look(1) // the page loaded again and asks anew
  expect(windows.map((w) => w.stop.aborted)).toEqual([true, false])
  windows[1].wrong({ file: 'a.html', text: 'no cup' })
  handlers.get('film:answer')!({}, 1, [seen])
  expect(await over).toEqual([{ ...seen, faults: [{ kind: 'broken', scene: 'a.html', why: 'no cup' }] }])
  expect(windows[1].stop.aborted).toBe(true)
})
test('a check that is stopped takes its window with it', async () => {
  const { page } = quiet()
  const stop = new AbortController()
  const over = askPage(page, () => stop.signal, () => false).look(LOOK)
  handlers.get('film:look')!({}, 1, { fps: 30 })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  stop.abort()
  expect(await over).toBe(null)
  expect(windows[0].stop.aborted).toBe(true)
})
