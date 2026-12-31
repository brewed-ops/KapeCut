import { beforeEach, expect, test, vi } from 'vitest'

// A fresh list per test: commands.ts holds one registry for the page.
let c: typeof import('./commands')
beforeEach(async () => {
  vi.resetModules()
  c = await import('./commands')
})

const press = (key: string, code: string, more: Partial<KeyboardEvent> = {}) =>
  ({ key, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...more }) as KeyboardEvent
const entry = (id: string, mac = false) => c.menuModel(mac).flatMap((m) => m.items).find((i) => 'id' in i && i.id === id)

test('the five menus, every item greyed until its part of the app provides it', () => {
  const model = c.menuModel(false)
  expect(model.map((m) => m.label)).toEqual(['File', 'Edit', 'Scene', 'Sound', 'Crew'])
  const ids = model.flatMap((m) => m.items).flatMap((i) => ('id' in i ? [i.id] : []))
  expect(new Set(ids).size).toBe(ids.length)
  expect(entry('export')).toMatchObject({ label: 'Export...', enabled: false })
  let ready = true
  c.provide({ export: { run: () => {}, enabled: () => ready } })
  expect(entry('export')).toMatchObject({ enabled: true })
  ready = false
  expect(entry('export')).toMatchObject({ enabled: false })
})

test('each item shows its key as this OS writes it; only keys with Ctrl or Cmd become native accelerators', () => {
  expect(entry('open-folder')).toMatchObject({ key: 'Ctrl+O', accelerator: 'CmdOrCtrl+O' })
  expect(entry('open-folder', true)).toMatchObject({ key: '\u2318O' })
  expect(entry('note')).toMatchObject({ key: 'N' })
  expect(entry('note')).not.toHaveProperty('accelerator')
})

test('a key press finds its command: letters by key, the rest by place on the keyboard, Ctrl or Cmd by OS', () => {
  const id = (e: KeyboardEvent, mac = false) => c.commandFor(e, mac)
  expect(id(press('n', 'KeyN'))).toBe('note')
  expect(id(press('P', 'KeyP', { shiftKey: true }))).toBe('pen') // Shift counts only where a command names it
  expect(id(press('N', 'KeyN', { shiftKey: true }))).toBe('snapping')
  expect(id(press('M', 'KeyM', { shiftKey: true }))).toBe('marker')
  expect(id(press('m', 'KeyM'))).toBe('mute')
  expect(id(press(' ', 'Space'))).toBe('play')
  expect(id(press('+', 'Equal', { shiftKey: true }))).toBe('zoom-in')
  expect(id(press('-', 'NumpadSubtract'))).toBe('zoom-out')
  expect(id(press('Backspace', 'Backspace'))).toBe('delete-scene')
  expect(id(press('o', 'KeyO', { ctrlKey: true }))).toBe('open-folder')
  expect(id(press('o', 'KeyO', { metaKey: true }))).toBeUndefined()
  expect(id(press('o', 'KeyO', { metaKey: true }), true)).toBe('open-folder')
  expect(id(press('n', 'KeyN', { ctrlKey: true }))).toBeUndefined()
  expect([id(press('=', 'Equal', { ctrlKey: true })), id(press('-', 'Minus', { ctrlKey: true }))]).toEqual(['zoom-in', 'zoom-out']) // the Timeline: the page itself never zooms
  expect([id(press('q', 'KeyQ')), id(press('w', 'KeyW'))]).toEqual(['trim-start', 'trim-end']) // beside Alt and the brackets
  expect(id(press('z', 'KeyZ', { ctrlKey: true }))).toBeUndefined() // the OS's own, in text fields
})

test('Alt with an arrow moves a Scene, and the bare arrow still steps a Frame', () => {
  const id = (e: KeyboardEvent, mac = false) => c.commandFor(e, mac)
  expect(id(press('ArrowLeft', 'ArrowLeft', { altKey: true }))).toBe('move-earlier')
  expect(id(press('ArrowRight', 'ArrowRight', { altKey: true }), true)).toBe('move-later')
  expect(id(press('ArrowLeft', 'ArrowLeft'))).toBe('previous-frame')
  expect(id(press('n', 'KeyN', { altKey: true }))).toBeUndefined()
  expect(id(press('ArrowLeft', 'ArrowLeft', { altKey: true, ctrlKey: true }))).toBeUndefined()
  expect(entry('move-earlier')).toMatchObject({ label: 'Move Scene earlier', key: 'Alt+\u2190' })
  expect(entry('move-later', true)).toMatchObject({ label: 'Move Scene later', key: '\u2325\u2192' })
  expect(entry('move-later')).not.toHaveProperty('accelerator')
})

test('Undo and Redo are the text field\'s while text is typed, and the film\'s once it has code for them', () => {
  const find = (typing: boolean, id = 'undo') => c.menuModel(true, typing).flatMap((m) => m.items).find((i) => 'id' in i && i.id === id)
  expect(find(false)).toMatchObject({ label: 'Undo', role: 'undo', enabled: false }) // no Project open
  c.provide({ undo: { run: () => {}, label: () => 'Undo Move sound' }, redo: { run: () => {}, enabled: () => false } })
  expect(find(false)).toMatchObject({ label: 'Undo Move sound', accelerator: 'CmdOrCtrl+Z', enabled: true })
  expect(find(false)).not.toHaveProperty('role')
  expect(find(false, 'redo')).toMatchObject({ key: '\u21e7\u2318Z', accelerator: 'Shift+CmdOrCtrl+Z', enabled: false })
  expect(find(true)).toMatchObject({ label: 'Undo', role: 'undo' })
  expect(find(false, 'copy')).toMatchObject({ role: 'copy' })
  const id = (e: KeyboardEvent) => c.commandFor(e, false)
  expect(id(press('z', 'KeyZ', { ctrlKey: true }))).toBe('undo')
  expect(id(press('Z', 'KeyZ', { ctrlKey: true }))).toBe('undo') // Caps Lock
  expect(id(press('Z', 'KeyZ', { ctrlKey: true, shiftKey: true }))).toBe('redo')
  expect(id(press('z', 'KeyZ'))).toBeUndefined()
  expect(id(press('c', 'KeyC', { ctrlKey: true }))).toBeUndefined()
})

test('Remove has the keys of Delete Scene while it can run and wants the press; else they are Delete Scene\'s', () => {
  let [picked, here] = [true, true]
  const id = (e = press('Backspace', 'Backspace')) => c.commandFor(e, true)
  expect(id()).toBe('delete-scene')
  c.provide({ remove: { run: () => {}, enabled: () => picked, takesKey: () => here } })
  expect([id(), id(press('Delete', 'Delete'))]).toEqual(['remove', 'remove'])
  here = false
  expect(id()).toBe('delete-scene')
  ;[picked, here] = [false, true]
  expect(id()).toBe('delete-scene')
  expect(entry('remove')).toMatchObject({ key: 'Delete', enabled: false })
})

test('comma and full stop nudge, ten Frames with Shift, whatever Shift makes of them; Ctrl and comma stays Settings', () => {
  const id = (e: KeyboardEvent) => c.commandFor(e, false)
  expect(id(press(',', 'Comma'))).toBe('nudge-back')
  expect(id(press('.', 'Period'))).toBe('nudge-on')
  expect(id(press('<', 'Comma', { shiftKey: true }))).toBe('nudge-back-10')
  expect(id(press(':', 'Period', { shiftKey: true }))).toBe('nudge-on-10') // a German keyboard
  expect(id(press('.', 'Comma', { shiftKey: true }))).toBe('nudge-on') // a French one, where the full stop needs Shift
  expect(id(press(',', 'Comma', { ctrlKey: true }))).toBe('settings')
  expect(entry('nudge-back-10', true)).toMatchObject({ key: '\u21e7,' })
  expect(id(press('d', 'KeyD', { ctrlKey: true }))).toBe('duplicate')
  expect(id(press('Escape', 'Escape'))).toBe('select-none')
})

test('the brackets are found by their place, as Alt makes other signs of them; alone they slip, with Alt they trim', () => {
  const id = (e: KeyboardEvent) => c.commandFor(e, true)
  expect(id(press('\u201c', 'BracketLeft', { altKey: true }))).toBe('trim-start') // what a Mac makes of Option and [
  expect(id(press('\u2018', 'BracketRight', { altKey: true }))).toBe('trim-end')
  expect([id(press('[', 'BracketLeft')), id(press('\u00fc', 'BracketLeft'))]).toEqual(['slip-back', 'slip-back'])
  expect(id(press('b', 'KeyB', { metaKey: true }))).toBe('split')
  expect(entry('trim-start', true)).toMatchObject({ key: '\u2325[' })
})

test('V turns a Scene off, H holds, Shift with F asks for a speed; F alone is held for a drag, so it is no command', () => {
  const id = (e: KeyboardEvent) => c.commandFor(e, true)
  expect([id(press('v', 'KeyV')), id(press('h', 'KeyH')), id(press('F', 'KeyF', { shiftKey: true })), id(press('f', 'KeyF'))]).toEqual(['scene-off', 'hold', 'speed', undefined])
  expect(id(press('v', 'KeyV', { metaKey: true }))).not.toBe('scene-off') // Paste
})

test('no key belongs to two commands', () => {
  const keys = c.MENUS.flatMap((m) => m.items).flatMap((i) => (i === '-' ? [] : [...(i.keys ?? [])]))
  expect(new Set(keys).size).toBe(keys.length)
})

test('a greyed command never runs; its key may say why instead', () => {
  const [run, refused] = [vi.fn(), vi.fn()]
  c.provide({ note: { run, refused, enabled: () => false } })
  c.runCommand('note')
  expect(run).not.toHaveBeenCalled()
  expect(refused).not.toHaveBeenCalled()
  c.runKey('note', press('n', 'KeyN'))
  expect(run).not.toHaveBeenCalled()
  expect(refused).toHaveBeenCalledOnce()
})

test('a held key repeats only the commands that step', () => {
  const [play, next] = [vi.fn(), vi.fn()]
  c.provide({ play: { run: play }, 'next-frame': { run: next } })
  c.runKey('play', press(' ', 'Space', { repeat: true }))
  c.runKey('next-frame', press('ArrowRight', 'ArrowRight', { repeat: true }))
  expect(play).not.toHaveBeenCalled()
  expect(next).toHaveBeenCalledOnce()
})

test('a list item opens its rows, is greyed while it has none, and runs only a row it has that is not greyed', () => {
  const run = vi.fn()
  let rows = [{ arg: '/a', label: 'a' }, { arg: '/b', label: 'b', enabled: false }]
  c.provide({ recent: { run, items: () => rows } })
  expect(entry('recent')).toMatchObject({ enabled: true, items: [{ arg: '/a', label: 'a', enabled: true }, { arg: '/b', enabled: false }] })
  c.runCommand('recent', '/a')
  c.runCommand('recent', '/b')
  c.runCommand('recent', '/gone')
  c.runCommand('recent')
  expect(run.mock.calls.map(([arg]) => arg)).toEqual(['/a'])
  rows = []
  expect(entry('recent')).toMatchObject({ enabled: false })
})

test('watchers hear of a change once per batch, and only when the menus really differ', async () => {
  const seen = vi.fn()
  c.watchMenus(false, seen)
  await vi.waitFor(() => expect(seen).toHaveBeenCalledOnce())
  c.provide({ guide: { run: () => {} } })
  c.menusChanged()
  await vi.waitFor(() => expect(seen).toHaveBeenCalledTimes(2))
  c.menusChanged()
  await new Promise((r) => setTimeout(r))
  expect(seen).toHaveBeenCalledTimes(2)
})

test('the square brackets answer by place, as Option makes other characters of them on a Mac', () => {
  const id = (e: KeyboardEvent, mac = false) => c.commandFor(e, mac)
  expect(id(press('{', 'BracketLeft', { shiftKey: true }))).toBe('pick-start')
  expect(id(press('\u00dc', 'BracketLeft', { shiftKey: true }))).toBe('pick-start') // a German keyboard
  expect(id(press('}', 'BracketRight', { shiftKey: true }))).toBe('pick-end')
  expect(id(press('\u201c', 'BracketLeft', { altKey: true }), true)).toBe('trim-start')
  expect(id(press(']', 'BracketRight', { altKey: true }))).toBe('trim-end')
  expect(id(press('b', 'KeyB', { metaKey: true }), true)).toBe('split')
  expect(entry('trim-start')).toMatchObject({ key: 'Alt+[' })
  expect(entry('split')).toMatchObject({ key: 'Ctrl+B', accelerator: 'CmdOrCtrl+B' })
})

test('behind an undo on its way an edit waits its turn; what only picks, plays or shows runs at once', async () => {
  const ran: string[] = []
  c.provide({ split: { run: () => ran.push('split') }, 'select-none': { run: () => ran.push('select-none') }, play: { run: () => ran.push('play') } })
  let done = () => {}
  const undo = new Promise<void>((r) => (done = r)).then(() => ran.push('undone'))
  const { takeTurn } = await import('./turn') // the one commands.ts has
  takeTurn(() => undo)
  c.runKey('split', press('b', 'KeyB', { ctrlKey: true }))
  c.runKey('select-none', press('Escape', 'Escape'))
  c.runCommand('play')
  done()
  await vi.waitFor(() => expect(ran).toHaveLength(4))
  expect(ran).toEqual(['select-none', 'play', 'undone', 'split'])
})

test('the list of keys has every command that has one, as this OS writes it, those that share a key too', () => {
  const list = c.keyList(false)
  expect(list.map((g) => g.label)).toEqual(['File', 'Edit', 'Scene', 'Sound', 'Crew'])
  const keys = Object.fromEntries(list.flatMap((g) => g.items.map((i) => [i.label, i.keys])))
  expect(keys['Split at the playhead']).toEqual(['Ctrl+B'])
  expect(keys['Roll the cut a Frame earlier']).toEqual(['Alt+,', 'Shift+Alt+,'])
  expect(keys['Slip Scene a Frame earlier']).toEqual(['['])
  expect(keys['Slip sound a Frame later']).toEqual([']'])
  expect(keys['Add or remove a point of the Part here']).toEqual(['Shift+K'])
  expect(keys['Fit the Timeline']).toEqual(['Shift+Z'])
  expect(keys['Remove from the Timeline']).toEqual(['Delete', 'Backspace'])
  expect(keys['Fade in up to the playhead']).toBeUndefined()
  expect(c.keyList(true)[1].items.find((i) => i.label === 'Split at the playhead')?.keys).toEqual(['\u2318B'])
})

test('Shift+Z fits the Timeline, and Z with Ctrl or Cmd stays Undo', () => {
  expect(c.commandFor(press('Z', 'KeyZ', { shiftKey: true }), false)).toBe('zoom-fit')
  expect(c.commandFor(press('z', 'KeyZ'), false)).toBeUndefined()
  c.provide({ undo: { run: () => {} }, redo: { run: () => {} } })
  expect(c.commandFor(press('Z', 'KeyZ', { shiftKey: true, metaKey: true }), true)).toBe('redo')
})
