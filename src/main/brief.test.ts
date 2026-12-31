import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { changeBrief, readBrief, saved } from './brief'
import { canHold, hold } from '../e2e/hold-file'

const temp = () => mkdtempSync(join(tmpdir(), 'kapecut-brief-'))
const file = (project: string) => join(project, '.kapecut', 'brief.json')
const followed = { file: '.kapecut/follow/video.mp4', voice: null, seconds: 8, width: 1080, height: 1920 }

test('a Project nobody told anything has no brief, and reading it writes nothing', async () => {
  const project = temp()
  expect(await readBrief(project)).toBeNull()
  expect(existsSync(join(project, '.kapecut'))).toBe(false)
})

test('what the user tells is kept, each thing by itself, in one plain file for the Agent', async () => {
  const project = temp()
  await changeBrief(project, { way: 'follow', captions: true })
  await changeBrief(project, { notes: 'My shop is "Kape Corner".\nWe open at 7.' })
  expect(JSON.parse(readFileSync(file(project), 'utf8'))).toEqual({ version: 1, way: 'follow', notes: 'My shop is "Kape Corner".\nWe open at 7.', captions: true, follow: null })
  await changeBrief(project, { captions: false })
  expect(await readBrief(project)).toEqual({ way: 'follow', notes: 'My shop is "Kape Corner".\nWe open at 7.', captions: false, follow: null })
})

test('captions the user was never asked about are not in it', async () => {
  const project = temp()
  await changeBrief(project, { way: 'agent' })
  expect(JSON.parse(readFileSync(file(project), 'utf8'))).toEqual({ version: 1, way: 'agent', notes: '', follow: null })
})

test('letters typed one right after the other are all there once saved() is done', async () => {
  const project = temp()
  for (let i = 1; i <= 30; i++) void changeBrief(project, { notes: 'x'.repeat(i) })
  await saved()
  expect((await readBrief(project))!.notes).toBe('x'.repeat(30))
})

test('a new film has its music go down under a voice, and a brief from before says nothing of it', async () => {
  const project = temp()
  await changeBrief(project, { notes: 'a' })
  expect(await readBrief(project)).not.toHaveProperty('music')
  await changeBrief(project, { music: true })
  expect(await readBrief(project)).toMatchObject({ notes: 'a', music: true })
})

test('only what it knows is kept, and very long notes are cut', async () => {
  const project = temp()
  await changeBrief(project, { way: 'sideways', notes: 5, captions: 'yes', more: 1 } as never)
  expect(await readBrief(project)).toEqual({ way: null, notes: '', follow: null })
  await changeBrief(project, { notes: 'a'.repeat(20_000) })
  expect((await readBrief(project))!.notes).toHaveLength(5000)
})

test('a file anyone wrote names no video outside its folder, nor one that is gone', async () => {
  const project = temp()
  mkdirSync(join(project, '.kapecut', 'follow'), { recursive: true })
  writeFileSync(join(project, 'mine.mp4'), 'x')
  const write = (follow: object) => writeFileSync(file(project), JSON.stringify({ version: 1, way: 'follow', notes: 'a', follow }))
  for (const bad of ['mine.mp4', '.kapecut/follow/../../mine.mp4', '.kapecut/follow/gone.mp4']) {
    write({ ...followed, file: bad })
    expect(await readBrief(project), bad).toEqual({ way: 'follow', notes: 'a', follow: null })
  }
  writeFileSync(join(project, followed.file), 'x')
  write(followed)
  expect((await readBrief(project))!.follow).toEqual(followed)
  writeFileSync(file(project), 'broken')
  expect(await readBrief(project)).toBeNull()
})

test.skipIf(process.platform === 'win32')('a hidden folder that links outside the Project is not written to', async () => {
  const [project, other] = [temp(), temp()]
  symlinkSync(other, join(project, '.kapecut'))
  await expect(changeBrief(project, { notes: 'a' })).rejects.toThrow('links outside the Project')
  expect(existsSync(join(other, 'brief.json'))).toBe(false)
})

test('a brief KapeCut cannot use is never written over: it says so, and the file stays as it was', async () => {
  const project = temp()
  await changeBrief(project, { notes: 'My shop' })
  for (const text of ['{ "version": 1, "notes": "My sh', '', '{"version":2,"notes":"from a newer KapeCut"}', JSON.stringify({ version: 1, notes: 'x'.repeat(70_000) })]) {
    writeFileSync(file(project), text)
    await expect(changeBrief(project, { captions: true }), text.slice(0, 40)).rejects.toThrow('brief.json cannot be used as it is')
    expect(readFileSync(file(project), 'utf8')).toBe(text)
  }
})

test.skipIf(!canHold)('a brief another program holds: a moment is waited for, longer is said, and nothing in it is lost', async () => {
  const project = temp()
  await changeBrief(project, { notes: 'My shop', way: 'scratch' })
  const was = readFileSync(file(project), 'utf8')
  let letGo = hold(file(project))
  await expect(changeBrief(project, { captions: true })).rejects.toThrow('brief.json is open in another app or locked, so your change was not saved')
  letGo()
  expect(readFileSync(file(project), 'utf8')).toBe(was)
  letGo = hold(file(project))
  setTimeout(letGo, 100)
  await changeBrief(project, { captions: true })
  expect(await readBrief(project)).toEqual({ way: 'scratch', notes: 'My shop', captions: true, follow: null })
})
