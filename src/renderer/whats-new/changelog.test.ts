import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { dayOf, linesOf, newer, versionsOf, versionsSince } from './changelog'

const text = readFileSync('CHANGELOG.md', 'utf8').replaceAll('\r\n', '\n')
const all = versionsOf(text)
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))

test('CHANGELOG.md says what is new in the version of package.json, as the newest', () => {
  expect(all[0].version, `write "## ${version} - <date>" in CHANGELOG.md (docs/agents/release.md)`).toBe(version)
})

test('every version of CHANGELOG.md has a date and lines, newest first, down to the first', () => {
  for (const [i, v] of all.entries()) {
    expect(v.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(dayOf(v.date), v.version).not.toBe('')
    expect(v.lines.length, v.version).toBeGreaterThan(0)
    for (const l of v.lines) expect(l.lead, `${v.version}: a line starts with what it is, in bold`).not.toBe('')
    if (i) expect(newer(all[i - 1].version, v.version)).toBe(true)
  }
  expect(all.at(-1)!.version).toBe('0.0.1')
  // Nothing written is lost on the way to the window
  expect(all.flatMap((v) => v.lines)).toHaveLength(text.split('\n').filter((l) => l.startsWith('- ')).length)
})

test('0.10.0 is newer than 0.9.9', () => {
  expect([newer('0.10.0', '0.9.9'), newer('0.9.9', '0.10.0'), newer('1.0.0', '1.0.0'), newer('1.0.0', '0.9.9')]).toEqual([true, false, false, true])
})

test('after an update: the versions since the last one; one of which nothing is known, only the one in use', () => {
  const names = (since: string | null, now: string) => versionsSince(all, since, now).map((v) => v.version)
  expect(names('0.0.4', '0.1.1')).toEqual(['0.1.1', '0.1.0', '0.0.5'])
  expect(names(null, '0.1.1')).toEqual(['0.1.1'])
  expect(names('0.1.1', '0.1.1')).toEqual([])
})

test('notes from outside come out as plain text: no address, no marks, no letters that hide or turn text, no end', () => {
  expect(linesOf('intro\n- **More [here](https://bad.example/x).** Look at `this` ![pic](https://bad.example/y.png)\r\n* second\n1. not one\n-no')).toEqual([
    { lead: 'More here.', more: 'Look at this pic' },
    { lead: '', more: 'second' },
  ])
  expect(linesOf('- <img src=x onerror=alert(1)>')).toEqual([{ lead: '', more: '<img src=x onerror=alert(1)>' }]) // text, and shown as text
  expect(linesOf('- a\u202eb\u200bc\u0007d')).toEqual([{ lead: '', more: 'abcd' }])
  expect(linesOf('- x\n'.repeat(500))).toHaveLength(20)
  expect(linesOf(`- ${'x'.repeat(5000)}`)[0].more).toHaveLength(400)
  expect(linesOf('- ** **')).toEqual([])
})

test('the feed and the Release page get their words from CHANGELOG.md', () => {
  const page = execFileSync(process.execPath, ['scripts/release-notes.mjs', '--page'], { encoding: 'utf8' })
  expect(linesOf(page)).toEqual(all[0].lines)
  expect(page).toContain(`KapeCut-Setup-${version}.exe`)
})
