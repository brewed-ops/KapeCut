import type { WebContents } from 'electron'
import { afterEach, expect, test, vi } from 'vitest'

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (...a: unknown[]) => unknown>() }))
vi.mock('../app-sender', () => ({ handle: (name: string, fn: (...a: unknown[]) => unknown) => handlers.set(name, fn) }))
import { askPage, readSeen, withErrors } from './page'

afterEach(() => void vi.useRealTimers())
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
test('takes only what fits of an answer', () => {
  expect(readSeen(null)).toBe(null)
  expect(readSeen([{ file: 'a.html', total: 2, frames: 60, faults: [{ kind: 'made up' }, { kind: 'past', scene: 'a.html', why: 'x'.repeat(900) }], picture: 'no' }])).toEqual([{ ...seen, faults: [{ kind: 'past', scene: 'a.html', why: 'x'.repeat(500) }] }])
})
