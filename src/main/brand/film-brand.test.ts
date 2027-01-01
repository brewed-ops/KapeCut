import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { closeUndoList, giveBrand, openUndoList, saveEdit, saveHandEdit, takeStep, undoNames } from '../project-files'
import { brandOf } from './files'
import { brandStore } from './store'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const NAME = 'Give the film a Brand'
let [film, id] = ['', '']
let brands: ReturnType<typeof brandStore>
const json = () => JSON.parse(readFileSync(join(film, 'project.json'), 'utf8'))
const give = (hold?: string) => giveBrand(film, NAME, () => brands.giveTo(film, id), hold)
beforeEach(async () => {
  film = mkdtempSync(join(tmpdir(), 'kapecut-film-'))
  writeFileSync(join(film, 'a.html'), '')
  writeFileSync(join(film, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, fps: 30, scenes: ['a.html'], captions: { look: 'box' } }))
  brands = brandStore(mkdtempSync(join(tmpdir(), 'kapecut-brands-')), async () => {})
  id = await brands.make()
  await brands.logo(id, 'dark', PNG, true)
  openUndoList(film)
})
afterEach(() => closeUndoList())

test('Undo takes the Brand and all that was changed with it in one step, and Redo brings it back though Settings has it no more as it was', async () => {
  await give('h')
  const was = await brandOf(film)
  await saveHandEdit(film, { name: NAME, changes: { over: { 'words-1': { color: '#ff0000' } } }, hold: 'h' })
  await saveEdit(film, { name: NAME, from: { captions: { look: 'box' } }, to: { captions: { look: 'lit' } }, hold: 'h' })
  await brands.change(id, { name: 'Another' })
  expect(await takeStep(film, 'undo')).toEqual({ name: NAME, kept: 'none' })
  expect([await brandOf(film), json().captions, undoNames(film).undo]).toEqual([null, { look: 'box' }, undefined])
  expect(readdirSync(film)).not.toContain('brand')
  expect(await takeStep(film, 'redo')).toEqual({ name: NAME, kept: 'none' })
  expect([await brandOf(film), json().captions]).toEqual([was, { look: 'lit' }])
  await takeStep(film, 'undo')
  expect(await brandOf(film)).toBeNull()
})

test('a film that has a Brand keeps it', async () => {
  await give()
  await expect(give()).rejects.toThrow('This film has a Brand already')
})

test('what the user put beside it, and a Brand somebody changed since, stay', async () => {
  await give()
  writeFileSync(join(film, 'brand/notes.txt'), 'mine')
  await takeStep(film, 'undo')
  expect(readdirSync(join(film, 'brand'))).toEqual(['notes.txt'])
  await takeStep(film, 'redo')
  expect((await brandOf(film))?.name).toBe('My brand')
  const card = join(film, 'brand/brand.json')
  writeFileSync(card, readFileSync(card, 'utf8').replace('My brand', 'By hand'))
  expect(await takeStep(film, 'undo')).toEqual({ name: NAME, kept: 'all' })
  expect((await brandOf(film))?.name).toBe('By hand')
})

test('a folder of the user’s called brand stops it, and there is no step', async () => {
  mkdirSync(join(film, 'brand'))
  writeFileSync(join(film, 'brand/plan.txt'), 'mine')
  await expect(give()).rejects.toThrow(/has a folder called brand/)
  expect(undoNames(film)).toEqual({})
})
