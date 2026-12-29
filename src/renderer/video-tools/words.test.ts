import { expect, test } from 'vitest'
import type { ToolsState } from '../../main/video-tools'
import { progressSays } from '../footage/footage'
import { barSays, waitSays } from './words'

const TROUBLES = (['offline', 'full', 'blocked', 'failed'] as const).map((why): ToolsState => ({ kind: 'problem', why }))

test('says nothing while there is nothing to do', () => {
  for (const kind of ['ready', 'missing'] as const) expect(barSays({ kind })).toBeNull()
  expect(waitSays({ kind: 'ready' })).toBe('')
})

test('every other state has a few words and one button', () => {
  expect(barSays({ kind: 'getting', done: 0.4 })).toMatchObject({ text: 'Getting the video tools. You can go on meanwhile.', button: 'Stop', does: 'stop' })
  expect(barSays({ kind: 'stopped' })).toMatchObject({ button: 'Get them', does: 'begin' })
  const said = TROUBLES.map((s) => barSays(s)!)
  expect(new Set(said.map((s) => s.text)).size).toBe(4)
  for (const s of said) expect([s.button, s.does, s.text.length < 90]).toEqual(['Try again', 'begin', true])
})

test('no word of it names a program, a terminal or a protection to switch off', () => {
  for (const s of [...TROUBLES, { kind: 'stopped' } as const, { kind: 'getting', done: 0 } as const]) expect(`${JSON.stringify(barSays(s))} ${waitSays(s)}`).not.toMatch(/ffmpeg|ffprobe|terminal|homebrew|administrator|switch off|turn off|gatekeeper|smartscreen/i)
})

test('a clip that waits for them says so', () => {
  const p = { name: 'a.mov', at: 1, of: 1, done: 0, waiting: true }
  expect(progressSays(p)).toBe('Waiting for the video tools, then it adds a.mov')
  expect(progressSays({ ...p, of: 3 })).toBe('Waiting for the video tools, then it adds 3 files')
})
