import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

// The app writes a file some time after a click. A test that reads it at once passes here and fails on CI, whose computers are slower: expect.poll asks again.
const dir = fileURLToPath(new URL('.', import.meta.url))

const READS = ['readFileSync', 'existsSync', 'readdirSync', 'statSync']
/** What the user or another program does; pick is a menu item (menu.ts). */
const ACTS = /\.(?:click|dblclick|press|fill|type|check|uncheck|up|dragTo|selectOption|setInputFiles|dispatchEvent)\(|\bpick\(|\bdropFiles\(|\bwriteFileSync\(/
const FIX = 'reads a file right after an action, use await expect.poll(() => ...), or end the line with // unchanged when nothing may have been written'

/** Names of the one-line or indented arrow functions that read the disk, such as readNotes. */
const readers = (src: string) =>
  [...src.matchAll(/^(?:export )?const (\w+) = [^\n]*=>[^\n]*(?:\n[ \t]+[^\n]*)*/gm)].filter(([body]) => /^(?:export )?const \w+ = (?:async )?\(?[^=]*\)?\s*(?::[^=]*)?=>/.test(body) && READS.some((r) => body.includes(`${r}(`))).map((m) => m[1])

// shortcut: looks at lines, so an action whose call goes over more lines is missed.
const unsafe = (file: string, src: string, names: string[]) => {
  const lines = src.split('\n')
  const read = new RegExp(`^\\s*expect\\(.*\\b(?:${[...READS, ...names].join('|')})\\(`)
  return lines.flatMap((line, i) => {
    if (!read.test(line) || line.includes('// unchanged')) return []
    let at = i - 1
    while (at >= 0 && /^\s*(?:$|\/\/|expect\(|const )/.test(lines[at])) at--
    return at >= 0 && ACTS.test(lines[at].replace(/\/\/.*$/, '')) && !/\bexpect\b/.test(lines[at]) ? [`${file}:${i + 1}: ${FIX}`] : []
  })
}

test('flags a file read right after an action, with its file and line', () => {
  const found = (...lines: string[]) => unsafe('a.e2e.ts', lines.join('\n'), ['readNotes'])
  expect(found("await page.keyboard.press('Enter')", "expect(readFileSync(f, 'utf8')).toBe('x')")).toEqual([`a.e2e.ts:2: ${FIX}`])
  expect(found('await save.click()', '// saved', 'const n = 1', 'expect(1).toBe(1)', 'expect(readNotes(dir).next).toBe(2)')).toEqual([`a.e2e.ts:5: ${FIX}`])
  expect(found('await save.click()', 'await expect(said).toHaveText("Saved")', 'expect(readNotes(dir).next).toBe(2)')).toEqual([])
  expect(found('await save.click()', 'await expect.poll(() => readNotes(dir).next).toBe(2)')).toEqual([])
  expect(found('await no.click()', 'expect(readNotes(dir)).toEqual(was) // unchanged')).toEqual([])
  expect(readers('const readNotes = (dir: string) => {\n  return readFileSync(dir)\n}\nconst other = () => 1')).toEqual(['readNotes'])
})

test('no e2e file reads a file right after an action', () => {
  const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).map((f) => ({ f: f.replaceAll('\\', '/'), src: readFileSync(join(dir, f), 'utf8') }))
  expect(files.length).toBeGreaterThan(0)
  const shared = files.filter(({ f }) => !f.endsWith('.e2e.ts')).flatMap(({ src }) => readers(src))
  expect(files.flatMap(({ f, src }) => unsafe(f, src, [...new Set([...shared, ...readers(src)])]))).toEqual([])
})
