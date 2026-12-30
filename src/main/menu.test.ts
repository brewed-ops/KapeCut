import type { MenuItemConstructorOptions } from 'electron'
import { expect, test, vi } from 'vitest'
import { menuTemplate, type MenuModel } from './menu'

const model: MenuModel = [
  { label: 'File', items: [
    { id: 'open-folder', label: 'Open folder...', key: '\u2318O', accelerator: 'CmdOrCtrl+O', enabled: true },
    { type: 'separator' },
    { id: 'recent', label: 'Recent Projects', enabled: true, items: [{ arg: '/a', label: 'A & B', enabled: true }] },
  ] },
  { label: 'Edit', items: [
    { id: 'undo', label: 'Undo', key: '\u2318Z', role: 'undo', enabled: false },
    { id: 'note', label: 'New Note', key: 'N', enabled: false },
    { id: 'hide-done', label: 'Hide done Notes', enabled: true, checked: true },
  ] },
]
const sub = (t: MenuItemConstructorOptions[], label: string) => t.find((m) => m.label === label)!.submenu as MenuItemConstructorOptions[]

test('the menu bar holds the window menus\' items, their state and their keys', () => {
  const t = menuTemplate(model, true, () => {})
  expect(sub(t, 'File')[0]).toMatchObject({ label: 'Open folder...', accelerator: 'CmdOrCtrl+O', enabled: true })
  const [undo, note, hide] = sub(t, 'Edit')
  expect(undo).toEqual({ role: 'undo', label: 'Undo' }) // the OS greys it by what has focus
  expect(note).toMatchObject({ enabled: false, toolTip: 'Key: N' }) // a bare letter as an accelerator would eat typing
  expect(note).not.toHaveProperty('accelerator')
  expect(hide).toMatchObject({ type: 'checkbox', checked: true })
})

test('a click names the command, its row and whether a key press did it', () => {
  const run = vi.fn()
  const t = menuTemplate(model, true, run)
  const click = (i: MenuItemConstructorOptions, e?: object) => (i.click as (...a: unknown[]) => void)({}, undefined, e)
  const [open, , recent] = sub(t, 'File')
  click(open, { triggeredByAccelerator: true })
  click(open)
  const [row] = recent.submenu as MenuItemConstructorOptions[]
  expect(row.label).toBe('A && B') // one & is a mnemonic
  click(row)
  expect(run.mock.calls).toEqual([['open-folder', undefined, true], ['open-folder', undefined, false], ['recent', '/a', false]])
})

test('the app keeps reload, devtools and its close or quit; nothing zooms the page', () => {
  for (const mac of [true, false]) {
    const roles = JSON.stringify(menuTemplate(model, mac, () => {}))
    for (const role of ['reload', 'toggleDevTools', mac ? 'close' : 'quit', 'windowMenu']) expect(roles).toContain(`"${role}"`)
    expect(roles).not.toMatch(/zoom/i)
  }
  expect(menuTemplate(model, true, () => {})[0].role).toBe('appMenu')
})

test('nothing reloads the page while an Export runs', () => {
  const off = (exporting: boolean) => sub(menuTemplate(model, true, () => {}, false, exporting), 'View').filter((i) => i.enabled === false).map((i) => i.role)
  expect(off(false)).toEqual([])
  expect(off(true)).toEqual(['reload', 'forceReload'])
})

test('Undo of the film is an item with its key; under a Mac\'s own open or save panel it is the panel\'s text', () => {
  const run = vi.fn()
  const film: MenuModel = [{ label: 'Edit', items: [{ id: 'undo', label: 'Undo Move sound', key: '\u2318Z', accelerator: 'CmdOrCtrl+Z', enabled: true }] }]
  const [undo] = sub(menuTemplate(film, true, run), 'Edit')
  expect(undo).toMatchObject({ label: 'Undo Move sound', accelerator: 'CmdOrCtrl+Z', enabled: true })
  expect(undo).not.toHaveProperty('role')
  expect(sub(menuTemplate(film, true, run, true), 'Edit')[0]).toEqual({ role: 'undo', label: 'Undo Move sound' })
})
