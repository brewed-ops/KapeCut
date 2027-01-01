import { expect, test } from 'vitest'
import type { Ready } from '../../main/getting-ready'
import { computerSays, isStuck, rowsOf } from './words'

const at = (r: Partial<Ready>): Ready => ({ first: true, done: false, passed: false, computer: 'macOS 27.3, arm64', tools: { kind: 'missing' }, video: { kind: 'waiting' }, ...r })
const is = (r: Partial<Ready>, ai: string | null = null) => rowsOf(at(r), ai).map((row) => row.is).join(' ')

test('each step waits for the one before it, and the AI holds nothing back', () => {
  expect(is({})).toBe('ok wait wait opt')
  expect(is({ tools: { kind: 'getting', done: 0.42 } })).toBe('ok now wait opt')
  expect(rowsOf(at({ tools: { kind: 'getting', done: 0.42 } }), null)[1]).toMatchObject({ says: 'Downloading, 42%. Only once', done: 0.42 })
  expect(is({ tools: { kind: 'ready' }, video: { kind: 'testing' } })).toBe('ok ok now opt')
  expect(is({ tools: { kind: 'ready' }, video: { kind: 'fine' } }, 'Claude')).toBe('ok ok ok ok')
  // While KapeCut's own tools take the place of the user's, nothing was tried yet.
  expect(is({ tools: { kind: 'getting', done: 0 }, video: { kind: 'failed', why: 'x' } })).toBe('ok now wait opt')
})

test('what did not work is named at its own step, and can be tried again', () => {
  const full = at({ tools: { kind: 'problem', why: 'full' } })
  expect([is(full), isStuck(full)]).toEqual(['no wait wait opt', true])
  expect(is({ tools: { kind: 'problem', why: 'offline' } })).toBe('ok no wait opt')
  const failed = at({ tools: { kind: 'ready' }, video: { kind: 'failed', why: 'Function not implemented' } })
  expect([is(failed), isStuck(failed)]).toEqual(['ok ok no opt', true])
  expect(rowsOf(failed, null)[2].says).toContain('Function not implemented')
  expect(isStuck(at({ tools: { kind: 'getting', done: 0 }, video: { kind: 'failed', why: 'x' } }))).toBe(false)
})

test('the computer is called what people call it', () => {
  expect(['macOS 27.3, arm64', 'macOS 15.1, x64', 'Windows 10.0.26100, x64', 'Windows 10.0.19045, x64'].map(computerSays)).toEqual(['macOS 27.3, Apple chip', 'macOS 15.1, Intel chip', 'Windows 11', 'Windows 10'])
})
