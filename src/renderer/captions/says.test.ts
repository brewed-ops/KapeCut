import { expect, test } from 'vitest'
import type { FetchState } from '../../main/fetched'
import { choiceSays, lineSays, type CaptionsNews } from './says'

const news = (more: Partial<CaptionsNews> = {}): CaptionsNews => ({ tools: { kind: 'ready' }, size: 584, wanted: true, film: true, waits: true, hearing: null, failed: false, silent: false, ...more })
const ALL: FetchState[] = [{ kind: 'missing' }, { kind: 'getting', done: 0.3 }, { kind: 'stopped' }, ...(['offline', 'full', 'blocked', 'failed'] as const).map((why): FetchState => ({ kind: 'problem', why }))]

test('says nothing when no captions are wanted, or all is done', () => {
  for (const tools of ALL) expect(lineSays(news({ tools, wanted: false, silent: true }))).toBeNull()
  expect(lineSays(news({ waits: false }))).toBeNull()
  expect(lineSays(news({ tools: { kind: 'missing' }, waits: false }))).toBeNull()
})

test('the size is said before the download, and by the choice itself', () => {
  expect(lineSays(news({ tools: { kind: 'missing' } }))).toEqual({ text: 'Captions need a download of 584 MB, only this once.', button: 'Get it', does: 'begin' })
  expect(lineSays(news({ tools: { kind: 'missing' }, film: false }))).toBeNull() // the choice is still open
  expect(choiceSays(news({ tools: { kind: 'missing' } }), { on: true, clips: 1 })).toContain('584 MB')
  expect(choiceSays(news(), { on: true, clips: 1 })).not.toContain('MB')
  expect(choiceSays(news({ tools: { kind: 'missing' } }), { on: false, clips: 1 })).toBe('')
})

test('every state of it has one short line with one step at most', () => {
  const said = ALL.map((tools) => lineSays(news({ tools }))!)
  for (const s of said) expect([s.text.length < 100, !!s.button]).toEqual([true, true])
  expect(lineSays(news({ tools: { kind: 'getting', done: 0.3 } }))).toMatchObject({ button: 'Stop download', does: 'stop', done: 0.3 })
  expect(lineSays(news({ hearing: 0.5 }))).toMatchObject({ done: 0.5 })
  expect(lineSays(news({ waits: false, silent: true }))!.text).toBe('Nobody speaks in your clips, so there are no captions.')
  expect(JSON.stringify(said)).not.toMatch(/whisper|model|ffmpeg|gpu|terminal/i)
})

test('while it is fetched, and after Stop, it says what becomes of the film without', () => {
  const [getting, stopped] = [{ kind: 'getting', done: 0.3 }, { kind: 'stopped' }].map((tools) => news({ tools: tools as FetchState, film: false }))
  expect(lineSays(getting)!.text).toBe('Getting 584 MB for captions, only once. Stop it, and your film is made without them.')
  expect(lineSays(stopped)).toEqual({ text: 'No captions for now. They need 584 MB, only once. You can add them later too.', button: 'Get it', does: 'begin' })
  expect(choiceSays(stopped, { on: true, clips: 1 })).toBe('You stopped the download, so your film gets no captions for now.')
})
