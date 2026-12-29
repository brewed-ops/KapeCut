import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (...a: unknown[]) => unknown>() }))
vi.mock('electron', () => ({ app: {}, BrowserWindow: {}, dialog: {}, net: {}, shell: { trashItem: async (p: string) => rmSync(p, { recursive: true }) } }))
vi.mock('./app-sender', () => ({ handle: (name: string, fn: (...a: unknown[]) => unknown) => handlers.set(name, fn) }))
vi.mock('./export', () => ({ exporting: () => false }))
vi.mock('./reference', () => ({ useReference: async (_p: string, _k: string[], _t: unknown, sure: boolean) => (sure ? 'done' : 'edited') }))
import { openUndoList, undoNames } from './project-files'
import { handleReference } from './reference-ipc'
import { handleTemplates } from './template-bridge'

// A look is a folder that is replaced or goes to the trash, so Undo says it cannot take that back, and never takes back an older edit in its place.
let dir: string
const call = async (name: string, ...args: unknown[]) => handlers.get(name)!({}, ...args)
const undo = () => undoNames(dir).undo
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-look-')))
  writeFileSync(join(dir, 'project.json'), '{}')
  openUndoList(dir, () => {}, () => {})
  handleTemplates({ shipped: join(dir, 'none'), own: join(dir, 'none-own') }, () => dir, async () => {})
  handleReference({ project: () => dir, known: [], trash: async () => {}, busy: () => false, tools: {} as never })
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

test('the look made from the user\'s own video is the step Undo names, once it is in the film', async () => {
  expect(await call('reference:use', false)).toBe('edited') // the question first: nothing changed yet
  expect(undo()).toBeUndefined()
  expect(await call('reference:use', true)).toBe('done')
  expect(undo()).toEqual({ name: 'Change Style', cannot: expect.stringContaining('trash') })
})

test('a look taken off is one too, and nothing is when there was none', async () => {
  await call('templates:none')
  expect(undo()).toBeUndefined()
  mkdirSync(join(dir, 'style'))
  writeFileSync(join(dir, 'style', 'style.md'), '# A look')
  await call('templates:none')
  expect(undo()).toEqual({ name: 'Remove Style', cannot: expect.stringContaining('trash') })
})

test('in a folder still in Set-up there is no edit to undo', async () => {
  rmSync(join(dir, 'project.json'))
  await call('reference:use', true)
  expect(undo()).toBeUndefined()
})
