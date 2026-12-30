import { beforeEach, expect, test, vi } from 'vitest'
import type { Drag } from './drag'

// The life of a drag, with made-up pointers: what each kind does with one is its own file's, and e2e.
const page = new EventTarget()
vi.stubGlobal('window', page)
const { startDrag } = await import('./drag')
const { takeTurn } = await import('../menus/turn')

type At = { id?: number; x?: number; y?: number }
const pointer = (type: string, { id = 1, x = 0, y = 0 }: At = {}) => Object.assign(new Event(type, { cancelable: true }), { pointerId: id, clientX: x, clientY: y }) as unknown as PointerEvent
const send = (type: string, at?: At) => page.dispatchEvent(pointer(type, at))
const escape = () => page.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' }))

let has: Record<number, object> // the element each pointer is captured by
const element = () => {
  const el = { setPointerCapture: (id: number) => void (has[id] = el), hasPointerCapture: (id: number) => has[id] === el }
  return el as unknown as Element
}
const lose = (id = 1) => (delete has[id], send('lostpointercapture', { id }))

let told: string[]
/** Begins a drag that writes down what it is told. */
const begin = (name = '', kind: Partial<Drag> = {}, at?: At) =>
  startDrag(element(), pointer('pointerdown', at), {
    move: (e, last) => void told.push(`${name}move ${last.clientX} to ${e.clientX}`),
    drop: (who) => (told.push(`${name}drop, ${who}`), true),
    click: () => void told.push(`${name}click`),
    end: (dropped) => void told.push(`${name}end ${dropped}`),
    ...kind,
  })
/** An undo on its way; call what it returns once it is done. */
const undoing = () => {
  let done = () => {}
  const way = new Promise<void>((resolve) => (done = resolve))
  takeTurn(() => way)
  return async () => (done(), await new Promise((r) => setTimeout(r)))
}
const DROPPED = ['drop, Your AI', 'end true']

beforeEach(() => {
  told = []
  has = {}
})

test('from 4 px on it is a drag; let go, it is saved and over', () => {
  begin()
  send('pointermove', { x: 3 })
  expect(told).toEqual([])
  send('pointermove', { x: 5 })
  send('pointermove', { x: 1 }) // and stays one
  send('pointerup', { x: 1 })
  lose()
  send('pointermove', { x: 9 })
  expect(told).toEqual(['move 0 to 5', 'move 5 to 1', ...DROPPED])
})

test('a press that did not move is a click, and nothing is saved', () => {
  begin()
  send('pointermove', { x: 2, y: 40 })
  send('pointerup', { x: 2 })
  lose()
  expect(told).toEqual(['end false', 'click'])
})

test('a kind can say itself what is far enough, and have nothing to save', () => {
  begin('', { far: (_, dy) => dy >= 2, drop: undefined })
  send('pointermove', { x: 40 })
  expect(told).toEqual([])
  send('pointermove', { x: 40, y: 2 })
  send('pointerup')
  expect(told).toEqual(['move 0 to 40', 'end true'])
})

test('let go where it began, or refused: the kind says so, and all goes back', () => {
  begin('', { drop: () => false })
  send('pointermove', { x: 9 })
  send('pointermove', { x: 0 })
  send('pointerup')
  expect(told).toEqual(['move 0 to 9', 'move 9 to 0', 'end false'])
})

test('Escape cancels it: what the pointer does from there is nothing, and no one else has the key', () => {
  const other = vi.fn()
  page.addEventListener('keydown', other)
  begin()
  send('pointermove', { x: 9 })
  expect(escape()).toBe(false) // its default is prevented
  expect(other).not.toHaveBeenCalled()
  send('pointermove', { x: 20 })
  send('pointerup')
  expect(told).toEqual(['move 0 to 9', 'end false'])
  escape()
  expect(other).toHaveBeenCalledOnce()
})

test.each([['pointercancel', () => send('pointercancel')], ['its element loses it', () => lose()]])('the OS takes the pointer back (%s): all goes back', (_, taken) => {
  begin()
  send('pointermove', { x: 9 })
  taken()
  send('pointerup')
  expect(told).toEqual(['move 0 to 9', 'end false'])
})

test('another finger does nothing while it goes on, and can drag once it is over', () => {
  const press = vi.fn()
  page.addEventListener('pointerdown', press)
  begin()
  send('pointermove', { x: 9 })
  send('pointerdown', { id: 2 })
  expect(press).not.toHaveBeenCalled()
  send('pointermove', { id: 2, x: 50 })
  send('pointerup', { id: 2 })
  send('lostpointercapture', { id: 2 })
  send('pointerup', { x: 9 })
  expect(told).toEqual(['move 0 to 9', ...DROPPED])
  send('pointerdown', { id: 2 })
  expect(press).toHaveBeenCalledOnce()
})

test('a press by its own pointer says that its end was missed: it goes back, and the press is heard', () => {
  const press = vi.fn()
  page.addEventListener('pointerdown', press)
  begin()
  send('pointermove', { x: 9 })
  send('pointerdown')
  expect(told).toEqual(['move 0 to 9', 'end false'])
  expect(press).toHaveBeenCalledOnce()
})

test('let go while an undo is on its way, it waits for that, then is saved', async () => {
  const done = undoing()
  begin()
  send('pointermove', { x: 9 })
  send('pointerup')
  lose()
  expect(told).toEqual(['move 0 to 9'])
  await done()
  expect(told).toEqual(['move 0 to 9', 'drop, Undo', 'end true'])
})

test('Escape while it waits still cancels it', async () => {
  const done = undoing()
  begin()
  send('pointermove', { x: 9 })
  send('pointerup')
  escape()
  await done()
  expect(told).toEqual(['move 0 to 9', 'end false'])
})

test('a second drag begun while the first waits: both land, and Escape is for the second', async () => {
  let done = undoing()
  const two = () => {
    begin('one ')
    send('pointermove', { x: 9 })
    send('pointerup')
    begin('two ')
    send('pointermove', { x: 7 })
  }
  two()
  await done()
  send('pointerup')
  expect(told).toEqual(['one move 0 to 9', 'two move 0 to 7', 'one drop, Undo', 'one end true', 'two drop, Undo', 'two end true'])
  told = []
  done = undoing()
  two()
  escape()
  await done()
  expect(told).toEqual(['one move 0 to 9', 'two move 0 to 7', 'two end false', 'one drop, Undo', 'one end true'])
})

test('one that takes over from another with the same pointer ends that one, and keeps the pointer', () => {
  begin('one ')
  send('pointermove', { x: 9 })
  begin('two ')
  send('lostpointercapture') // of the first one's element
  send('pointermove', { x: 7 })
  send('pointerup')
  expect(told).toEqual(['one move 0 to 9', 'one end false', 'two move 0 to 7', 'two drop, Your AI', 'two end true'])
})

test('a save that throws leaves no drag hanging', async () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => {})
  const done = undoing()
  begin('', { drop: () => { throw new Error('no') } })
  send('pointermove', { x: 9 })
  send('pointerup')
  await done()
  expect(told).toEqual(['move 0 to 9', 'end false'])
  expect(said).toHaveBeenCalledOnce()
})
