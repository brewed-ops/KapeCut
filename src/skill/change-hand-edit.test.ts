import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// The script the KapeCut skill runs when the user asks the Agent to change a value they set by hand (#105, ADR 0015).
const SCRIPT = fileURLToPath(new URL('../../skills/kapecut/change-hand-edit.mjs', import.meta.url))
const EDITS = { version: 1, by: 'x', scenes: { 'a.html': { title: { from: 0.5, to: 2, x: 10, text: '7', glow: 3 }, card: { color: '#fff' } }, 'gone.html': { old: { y: 1 } } } }
function project(edits: unknown = EDITS) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-hand-edit-'))
  if (edits !== null) writeFileSync(join(dir, 'edits.json'), typeof edits === 'string' ? edits : JSON.stringify(edits))
  return dir
}
const run = (dir: string, ...args: string[]) => {
  try {
    return { code: 0, out: execFileSync('node', [SCRIPT, dir, ...args], { encoding: 'utf8', stdio: 'pipe' }) }
  } catch (e) {
    const err = e as { status: number; stdout: string; stderr: string }
    return { code: err.status, out: err.stdout + err.stderr }
  }
}
const read = (dir: string) => JSON.parse(readFileSync(join(dir, 'edits.json'), 'utf8'))
const withTitle = (title: object) => ({ ...EDITS, scenes: { ...EDITS.scenes, 'a.html': { ...EDITS.scenes['a.html'], title } } })

describe('change-hand-edit.mjs', () => {
  it('sets that one value, keeps everything else in the file, and says what it was', () => {
    const dir = project()
    expect(run(dir, './a.html', 'title', 'to', '1.2')).toEqual({ code: 0, out: 'title in a.html: to is 1.2 now, was 2\n' })
    expect(read(dir)).toEqual(withTitle({ from: 0.5, to: 1.2, x: 10, text: '7', glow: 3 }))
    expect(readdirSync(dir)).toEqual(['edits.json'])
  })

  it('words stay words, also when they are a number', () => {
    const dir = project()
    run(dir, 'a.html', 'title', 'text', '12')
    expect(read(dir).scenes['a.html'].title.text).toBe('12')
  })

  it('sets points as one value, checked, and a plain number in their place (#106)', () => {
    const dir = project()
    const x = () => read(dir).scenes['a.html'].title.x
    expect(run(dir, 'a.html', 'title', 'x', '{"points":[[0,10,"smooth"],[1,90]]}').code).toBe(0)
    expect(x()).toEqual({ points: [[0, 10, 'smooth'], [1, 90]] })
    expect(run(dir, 'a.html', 'title', 'x', '{"points":[[1,10],[0,90]]}').out).toMatch(/x must be a number.*points in order of time; nothing written/)
    run(dir, 'a.html', 'title', 'x', '30')
    expect(x()).toBe(30)
  })

  it('takes one value out, and the Part with its last one', () => {
    const dir = project()
    expect(run(dir, 'a.html', 'card', 'color', '--take-out').out).toContain("the Scene's own again")
    expect(read(dir).scenes['a.html']).toEqual({ title: EDITS.scenes['a.html'].title })
  })

  it.each([
    ['a value the user did not set', ['a.html', 'title', 'y', '5'], /did not set y.*change it in the Scene/],
    ['a Part they did not touch', ['a.html', 'logo', 'x', '5'], /did not set x/],
    ['a value that may not be', ['a.html', 'title', 'x', 'left'], /x must be a number/],
    ['an end before the start', ['a.html', 'title', 'to', '0.2'], /must end after it starts/],
    ['no value', ['a.html', 'title', 'x'], /Usage/],
    ['two at once', ['a.html', 'title', 'x', '5', 'y', '6'], /Usage/],
  ])('refuses %s and writes nothing', (_name, args, why) => {
    const dir = project()
    const { code, out } = run(dir, ...args)
    expect(code).not.toBe(0)
    expect(out).toMatch(why)
    expect(read(dir)).toEqual(EDITS)
  })

  it.each([['broken', '{'], ['from a newer KapeCut', { version: 2, scenes: {} }], ['missing', null]])('leaves a file that is %s alone', (_name, edits) => {
    const dir = project(edits)
    const { code, out } = run(dir, 'a.html', 'title', 'x', '5')
    expect(code).toBe(1)
    expect(out).toMatch(/nothing written/)
    if (edits === null) expect(readdirSync(dir)).toEqual([])
  })
})
