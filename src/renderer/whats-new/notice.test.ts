import { expect, test } from 'vitest'
import type { UpdateStatus } from '../../main/update-status'
import { comesUp, noticeView } from './notice'

const notes = '- **One.** More about it.\n- **Two.**\n- three\n- **Four.**'
const labels = (s: UpdateStatus) => noticeView(s)!.buttons.map((b) => [b.label, b.act])

test('a newer version: its name, the first three things in a few words, and what to do', () => {
  expect(noticeView({ state: 'available', version: '0.3.0', notes })).toEqual({
    title: 'KapeCut 0.3.0 is out', leads: ['One.', 'Two.', 'three'], text: '',
    buttons: [{ label: 'Update now', act: 'download' }, { label: 'Later', act: 'later' }, { label: 'See all', act: 'all' }],
  })
})

test('without news of a version there is nothing to say: no internet, a check that failed, up to date', () => {
  for (const s of [{ state: 'idle' }, { state: 'off' }, { state: 'checking' }, { state: 'latest' }, { state: 'error', message: 'net::ERR_INTERNET_DISCONNECTED' }] as UpdateStatus[]) {
    expect(noticeView(s), s.state).toBeNull()
    expect(comesUp(s), s.state).toBe(false)
  }
})

test('the way through: progress, a check, then a restart that says what happens to the film', () => {
  expect(noticeView({ state: 'downloading', version: '0.3.0', percent: 40 })).toMatchObject({ percent: 40, buttons: [{ act: 'hide' }] })
  expect(noticeView({ state: 'downloading', version: '0.3.0', percent: 100 })!.text).toContain('checks it')
  const ready = noticeView({ state: 'ready', version: '0.3.0' })!
  expect(ready.text).toContain('Your film is saved')
  expect(ready.buttons.map((b) => b.act)).toEqual(['install', 'later'])
})

test('Terminal is the way out on a Mac: where KapeCut cannot do it by itself, and after it failed', () => {
  const out = { state: 'out', version: '0.3.0', why: 'Your account on this Mac may not change the folder KapeCut is in.' } as const
  expect(noticeView(out)!.text).toMatch(/^Your account.*Terminal/)
  expect(labels(out)[0]).toEqual(['Copy the line and open Terminal', 'byLine'])
  expect(labels({ state: 'error', version: '0.3.0', message: 'x', byLine: true }).map(([, act]) => act)).toEqual(['download', 'byLine', 'later'])
  expect(labels({ state: 'error', version: '0.3.0', message: 'x' }).map(([, act]) => act)).toEqual(['download', 'later'])
})

test('Later keeps the notice away, and its words stay for the dot and the list', () => {
  const s = { state: 'available', version: '0.3.0', quiet: true } as const
  expect(comesUp(s)).toBe(false)
  expect(noticeView(s)).not.toBeNull()
})
