import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { canHold, hold } from './hold-file'
import { BACKGROUND, blurs, CLEAR, ground, readSettings, withIdleMinutes, withCrewSounds, withLiveBuild, withLiveCursors, withSafeZone, withSnapping, withTheme, writeSettings, type Settings } from './settings'

it("the window's ground is --bg of each palette in tokens.css", () => {
  const tokens = readFileSync(new URL('../renderer/styles/tokens.css', import.meta.url), 'utf8')
  const bg = (block: RegExp) => tokens.match(block)?.[1].match(/--bg:\s*(#[0-9a-f]{6})/i)?.[1].toLowerCase()
  expect(bg(/^:root\s*\{([^}]*)\}/m)).toBe(BACKGROUND.dark)
  expect(bg(/^:root\[data-theme='light'\]\s*\{([^}]*)\}/m)).toBe(BACKGROUND.light)
  expect(bg(/^:root\[data-theme='coffee'\]\s*\{([^}]*)\}/m)).toBe(BACKGROUND.coffee)
  expect(bg(/^:root\[data-theme='glass'\]\s*\{([^}]*)\}/m)).toBe(BACKGROUND.glass)
  // System is Dark or Light (the cool grey one), never Coffee.
  expect([ground('coffee', true), ground('dark', false), ground('light', true), ground('system', true), ground('system', false)]).toEqual(['#f4efe6', '#12100e', '#eef1f6', '#12100e', '#eef1f6'])
  // Glass: see-through where the OS blurs the desktop behind the window (Windows acrylic, Mac vibrancy), solid ink elsewhere.
  expect([ground('glass', true, true), ground('glass', false, false), ground('dark', true, true)]).toEqual([CLEAR, BACKGROUND.glass, '#12100e'])
  // Acrylic needs Windows 11 22H2 (build 22621); Linux has no window blur.
  expect([blurs('darwin', '23.0.0'), blurs('win32', '10.0.22621'), blurs('win32', '10.0.26200'), blurs('win32', '10.0.22000'), blurs('win32', '10.0.19045'), blurs('linux', '6.8.0')]).toEqual([true, true, true, false, false, false])
})

const made: string[] = []
afterEach(() => made.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))
const folder = () => (made.push(mkdtempSync(join(tmpdir(), 'kapecut-settings-'))), made.at(-1)!)
const DEFAULTS: Settings = { idleMinutes: 15, theme: 'dark', guideSeen: false }

it('gives the defaults for a missing file, bad JSON or a value out of range', () => {
  const file = join(folder(), 'settings.json')
  expect(readSettings(file)).toEqual(DEFAULTS)
  for (const text of ['{', 'null', '[]', '{"version":1}', ...[0, 121, 1.5, '"15"', -3, 'null'].map((n) => `{"version":1,"idleMinutes":${n}}`), '{"version":3,"idleMinutes":30}']) {
    writeFileSync(file, text)
    expect(readSettings(file), text).toEqual(DEFAULTS)
  }
})

it('reads the idle minutes, 1 to 120', () => {
  const file = join(folder(), 'settings.json')
  for (const n of [1, 30, 120]) {
    writeFileSync(file, JSON.stringify({ version: 2, idleMinutes: n }))
    expect(readSettings(file)).toEqual({ ...DEFAULTS, idleMinutes: n })
  }
})

it('reads the theme, dark by default; a bad theme does not lose the idle minutes', () => {
  const file = join(folder(), 'settings.json')
  for (const theme of ['dark', 'light', 'coffee', 'glass', 'system']) {
    writeFileSync(file, JSON.stringify({ version: 2, idleMinutes: 9, theme }))
    expect(readSettings(file)).toEqual({ idleMinutes: 9, theme, guideSeen: false })
  }
  for (const theme of ['Light', '', 'auto', 'Glass', 1, null]) {
    writeFileSync(file, JSON.stringify({ version: 2, idleMinutes: 9, theme }))
    expect(readSettings(file), String(theme)).toEqual({ idleMinutes: 9, theme: 'dark', guideSeen: false })
  }
})

it('a 0.0.1 file (version 1) keeps its look: light becomes coffee, glass becomes light, once', async () => {
  const file = join(folder(), 'settings.json')
  for (const [old, now] of [['dark', 'dark'], ['light', 'coffee'], ['glass', 'light'], ['system', 'system'], ['coffee', 'dark'], ['bad', 'dark'], [['light'], 'dark'], ['toString', 'dark']]) {
    writeFileSync(file, JSON.stringify({ version: 1, idleMinutes: 9, theme: old }))
    expect(readSettings(file), String(old)).toEqual({ idleMinutes: 9, theme: now, guideSeen: false })
  }
  // Once: the next write is version 2, so its light is read as light from then on.
  writeFileSync(file, JSON.stringify({ version: 1, idleMinutes: 9, theme: 'glass' }))
  await writeSettings(file, readSettings(file))
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ version: 2, idleMinutes: 9, theme: 'light', guideSeen: false })
  expect(readSettings(file)).toEqual({ idleMinutes: 9, theme: 'light', guideSeen: false })
})

it('takes idle minutes 1 to 120 and a theme of dark, light, coffee, glass or system, keeping the rest; refuses anything else', () => {
  expect(withIdleMinutes(DEFAULTS, 7)).toEqual({ idleMinutes: 7, theme: 'dark', guideSeen: false })
  for (const bad of [0, 121, 2.5, '30', null, NaN]) expect(() => withIdleMinutes(DEFAULTS, bad)).toThrow('1 to 120')
  expect(withTheme({ ...DEFAULTS, idleMinutes: 7 }, 'light')).toEqual({ idleMinutes: 7, theme: 'light', guideSeen: false })
  expect(withTheme(DEFAULTS, 'coffee')).toEqual({ idleMinutes: 15, theme: 'coffee', guideSeen: false })
  expect(withTheme(DEFAULTS, 'glass')).toEqual({ idleMinutes: 15, theme: 'glass', guideSeen: false })
  expect(withTheme(DEFAULTS, 'system')).toEqual({ idleMinutes: 15, theme: 'system', guideSeen: false })
  for (const bad of ['Light', 'auto', '', 'Glass', 1, null, undefined, { toString: () => 'dark' }]) expect(() => withTheme(DEFAULTS, bad)).toThrow('Theme must be dark, light, coffee, glass or system')
})

it('keeps the Guide seen only as true; anything else is not seen yet', () => {
  const file = join(folder(), 'settings.json')
  for (const [guideSeen, seen] of [[true, true], [false, false], ['true', false], [1, false], [undefined, false]] as const) {
    writeFileSync(file, JSON.stringify({ version: 2, idleMinutes: 9, theme: 'dark', guideSeen }))
    expect(readSettings(file).guideSeen, String(guideSeen)).toBe(seen)
  }
})

it('keeps live cursors turned off, and says nothing while they are on', () => {
  const file = join(folder(), 'settings.json')
  const off = withLiveCursors(DEFAULTS, false)
  for (const [saved, cursorsOff] of [[off, true], [withLiveCursors(off, true), undefined], [{ ...DEFAULTS, cursorsOff: 'yes' }, undefined]] as const) {
    writeFileSync(file, JSON.stringify({ version: 2, ...saved }))
    expect(readSettings(file)).toEqual({ ...DEFAULTS, cursorsOff })
  }
  expect(withLiveCursors(off, true)).toEqual(DEFAULTS)
  for (const bad of [undefined, 1, 'false']) expect(() => withLiveCursors(DEFAULTS, bad)).toThrow()
})

it('keeps building the film live turned off, and says nothing while it is on', () => {
  const file = join(folder(), 'settings.json')
  const off = withLiveBuild(DEFAULTS, false)
  for (const [saved, liveBuildOff] of [[off, true], [withLiveBuild(off, true), undefined], [{ ...DEFAULTS, liveBuildOff: 'yes' }, undefined]] as const) {
    writeFileSync(file, JSON.stringify({ version: 2, ...saved }))
    expect(readSettings(file)).toEqual({ ...DEFAULTS, liveBuildOff })
  }
  expect(withLiveBuild(off, true)).toEqual(DEFAULTS)
  // Two switches, each on its own
  expect(withLiveCursors(off, false)).toEqual({ ...DEFAULTS, liveBuildOff: true, cursorsOff: true })
  expect(withLiveBuild(withLiveCursors(off, false), true)).toEqual({ ...DEFAULTS, cursorsOff: true })
  for (const bad of [undefined, 1, 'false']) expect(() => withLiveBuild(DEFAULTS, bad)).toThrow()
})

it('keeps Crew sounds turned off, and says nothing while they are on', () => {
  const file = join(folder(), 'settings.json')
  const off = withCrewSounds(DEFAULTS, false)
  for (const [saved, crewSoundsOff] of [[off, true], [withCrewSounds(off, true), undefined], [{ ...DEFAULTS, crewSoundsOff: 1 }, undefined]] as const) {
    writeFileSync(file, JSON.stringify({ version: 2, ...saved }))
    expect(readSettings(file)).toEqual({ ...DEFAULTS, crewSoundsOff })
  }
  for (const bad of [undefined, 0, 'true']) expect(() => withCrewSounds(DEFAULTS, bad)).toThrow()
})

it('keeps the safe zone turned on, and says nothing while it is off, as it is at first', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'kapecut-settings-')), 'settings.json')
  const on = withSafeZone(DEFAULTS, true)
  for (const [saved, safeZone] of [[on, true], [withSafeZone(on, false), undefined], [{ ...DEFAULTS, safeZone: 'yes' }, undefined]] as const) {
    writeFileSync(file, JSON.stringify({ version: 2, ...saved }))
    expect(readSettings(file)).toEqual({ ...DEFAULTS, safeZone })
  }
  expect(withSafeZone(on, false)).toEqual(DEFAULTS)
  for (const bad of [undefined, 1, 'true']) expect(() => withSafeZone(DEFAULTS, bad)).toThrow()
})

it('keeps snapping turned off, and says nothing while it is on', () => {
  const file = join(folder(), 'settings.json')
  const off = withSnapping(DEFAULTS, false)
  for (const [saved, snappingOff] of [[off, true], [withSnapping(off, true), undefined], [{ ...DEFAULTS, snappingOff: 'yes' }, undefined]] as const) {
    writeFileSync(file, JSON.stringify({ version: 2, ...saved }))
    expect(readSettings(file)).toEqual({ ...DEFAULTS, snappingOff })
  }
  expect(withSnapping(off, true)).toEqual(DEFAULTS)
  for (const bad of [undefined, 1, 'false']) expect(() => withSnapping(DEFAULTS, bad)).toThrow()
})

it('writes the Settings whole, with no temp file left', async () => {
  const dir = folder()
  const file = join(dir, 'settings.json')
  const next = withTheme(withIdleMinutes(DEFAULTS, 7), 'light')
  expect(await writeSettings(file, next)).toEqual(next)
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ version: 2, idleMinutes: 7, theme: 'light', guideSeen: false })
  expect(readSettings(file)).toEqual(next)
  expect(readdirSync(dir)).toEqual(['settings.json'])
})

it('the last change wins when writes overlap', async () => {
  const file = join(folder(), 'settings.json')
  await Promise.all([3, 4, 5].map((n) => writeSettings(file, withIdleMinutes(DEFAULTS, n))))
  expect(readSettings(file)).toEqual({ ...DEFAULTS, idleMinutes: 5 })
})

it('reads which AI the user picked, and no other name', () => {
  const file = join(folder(), 'settings.json')
  for (const [agent, read] of [['claude', { agent: 'claude' }], ['codex', { agent: 'codex' }], ['opencode', {}], [1, {}], [null, {}]] as const) {
    writeFileSync(file, JSON.stringify({ version: 2, agent }))
    expect(readSettings(file)).toEqual({ ...DEFAULTS, ...read })
  }
})

it.skipIf(!canHold)('settings that another program held at the start are not written over with the defaults', async () => {
  const file = join(folder(), 'settings.json')
  await writeSettings(file, { ...DEFAULTS, theme: 'coffee', idleMinutes: 30 })
  const letGo = hold(file)
  expect(readSettings(file)).toEqual(DEFAULTS)
  letGo()
  await expect(writeSettings(file, { ...DEFAULTS, idleMinutes: 5 })).rejects.toThrow('settings.json could not be read when KapeCut started')
  expect(readSettings(file)).toMatchObject({ theme: 'coffee', idleMinutes: 30 })
  await writeSettings(file, { ...DEFAULTS, idleMinutes: 5 }) // it was read now
  expect(readSettings(file).idleMinutes).toBe(5)
})
