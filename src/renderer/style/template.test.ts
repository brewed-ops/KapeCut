import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { readCardOnly, readTemplate } from './template'

const card = {
  version: 1,
  name: 'Paper',
  line: 'Torn paper and one huge word at a time.',
  kinds: ['story', 'how-to'],
  goodFor: 'Stories, tips, quotes',
  bring: 'Your words and up to 4 photos',
  colors: ['#EFE6D2', '#1f6b46'],
  formats: ['9:16', '1:1'],
}
const files = { 'template.json': 400, 'style.md': 900, 'project.json': 90, 'motion.js': 800, 'examples/scene-1.html': 900, 'clip.mp4': 200_000, 'still.jpg': 30_000 }
const read = (change: object = {}, folder: Record<string, number> = files) => readTemplate({ ...card, ...change }, folder)
const without = (file: string) => Object.fromEntries(Object.entries(files).filter(([f]) => f !== file))

test('a whole Template reads as a checked copy of its card', () => {
  expect(read({ extra: 'ignored' })).toEqual({
    template: {
      name: 'Paper',
      line: 'Torn paper and one huge word at a time.',
      kinds: ['story', 'how-to'],
      goodFor: 'Stories, tips, quotes',
      bring: 'Your words and up to 4 photos',
      colors: ['#efe6d2', '#1f6b46'],
      formats: ['9:16', '1:1'],
      standIn: false,
    },
    problems: [],
  })
  expect(read({ standIn: true }).template?.standIn).toBe(true)
})

test('credit is optional: one plain line, only there when it is given', () => {
  expect(read().template).not.toHaveProperty('credit')
  expect(read({ credit: '  Somebody\nelse, MIT ' }).template?.credit).toBe('Somebody else, MIT')
  expect(read({ credit: 'x'.repeat(200) }).template?.credit).toHaveLength(80)
  for (const credit of ['', ' ', 5, null]) expect(read({ credit })).toEqual({ template: null, problems: ['credit must be text'] })
})

test('text is one plain line, cut to its length; kinds are lower case, once each', () => {
  const { template } = read({ name: '  Paper\n\u202eCut\u0007out ', line: 'x'.repeat(400), kinds: ['Ad', 'ad ', 'How  to'] })
  expect(template?.name).toBe('Paper Cut out')
  expect(template?.line).toHaveLength(140)
  expect(template?.kinds).toEqual(['ad', 'how to'])
})

test('one bad field makes the Template bad, and every reason is given', () => {
  const { template, problems } = read({ name: ' ', colors: ['red'], formats: ['4:3'] }, without('style.md'))
  expect(template).toBeNull()
  expect(problems).toEqual(['name must be text', 'colors must be 1 to 8 hex colours, like #f0a726', 'formats must be a list of 9:16, 16:9, 1:1', 'style.md is missing'])
})

test.each([
  [{ version: 2 }, 'version must be 1'],
  [{ version: undefined }, 'version must be 1'],
  [{ line: 3 }, 'line must be text'],
  [{ goodFor: undefined }, 'goodFor must be text'],
  [{ bring: null }, 'bring must be text'],
  [{ kinds: [] }, 'kinds must be a list of 1 to 6 words'],
  [{ kinds: ['a', 5] }, 'kinds must be a list of 1 to 6 words'],
  [{ kinds: 'ad' }, 'kinds must be a list of 1 to 6 words'],
  [{ colors: Array(9).fill('#fff') }, 'colors must be 1 to 8 hex colours, like #f0a726'],
  [{ formats: [] }, 'formats must be a list of 9:16, 16:9, 1:1'],
  [{ standIn: 'yes' }, 'standIn must be true or false'],
])('%j is refused', (change, problem) => {
  expect(read(change)).toEqual({ template: null, problems: [problem] })
})

test.each(['style.md', 'project.json', 'motion.js', 'clip.mp4', 'still.jpg'])('%s has to be there', (file) => {
  expect(read({}, without(file)).problems).toEqual([`${file} is missing`])
  expect(read({}, { ...files, [file]: 0 }).problems).toEqual([`${file} is empty`])
})

test('it needs a finished example Scene, and a clip and still light enough for a wall of them', () => {
  expect(read({}, without('examples/scene-1.html')).problems).toEqual(['examples/ holds no Scene (.html)'])
  expect(read({}, { ...files, 'clip.mp4': 30e6 }).problems).toEqual(['clip.mp4 is over 8 MB'])
  expect(read({}, { ...files, 'still.jpg': 3e6 }).problems).toEqual(['still.jpg is over 1 MB'])
})

test('anything else in place of a card is a problem, never a throw', () => {
  const trap = new Proxy({}, { get: () => { throw new Error('no') } })
  for (const bad of [null, undefined, 'text', 4, [], trap]) {
    const { template, problems } = readTemplate(bad, files)
    expect(template).toBeNull()
    expect(problems.length).toBeGreaterThan(0)
  }
  expect(readTemplate(card, null as never).template).toBeNull()
})

test('no words on a shipped card are cut off', () => {
  const root = new URL('../../../skills/templates/', import.meta.url)
  for (const id of readdirSync(root).filter((f) => !f.startsWith('.'))) {
    const card = JSON.parse(readFileSync(new URL(`${id}/template.json`, root), 'utf8'))
    const { name, line, goodFor, bring, credit } = card
    expect(readCardOnly(card), id).toMatchObject(JSON.parse(JSON.stringify({ name, line, goodFor, bring, credit })))
  }
})
