import { expect, test } from 'vitest'
import { lineStep } from './activity'
import { asLine, rowsOf, type Line } from './rows'

const line = (agent: string, action: string, label?: string, more: object = {}, at = 1000, time = '14:55'): Line => ({ ...lineStep(JSON.stringify({ agent, action, label, scene: 'farm.html', ...more }))!, at, time })
const text = (lines: Line[]) => rowsOf(lines).map((r) => r.text)

test('one step says what was done, to what and when in the film', () => {
  expect(text([line('type', 'placed', 'PLANT', { at: 8.76 })])).toEqual(['Placed PLANT, 8.8 s'])
  expect(text([line('scenes', 'added')])).toEqual(['Added “farm”'])
  expect(text([line('camera', 'pushed in')])).toEqual(['Pushed in, “farm”'])
})

test('what came in one moment is one step, with the names of what it is about', () => {
  const [row, ...rest] = rowsOf([line('type', 'placed', 'PLANT'), line('layout', 'placed', 'phone', {}, 1900), line('type', 'placed', 'PLANT', {}, 2800)])
  expect(rest).toEqual([])
  expect(row).toMatchObject({ member: 'crew', text: 'Placed 3 pieces', names: [{ member: 'type', name: 'PLANT' }, { member: 'layout', name: 'phone' }] })
  expect(text([line('type', 'placed', 'A'), line('type', 'placed', 'B'), line('camera', 'tilted', 'up')])).toEqual(['Placed 2 pieces, 1 more change'])
})

test('another moment, another Scene and a save are steps of their own; a time is said once', () => {
  const save: Line = { file: 'farm.html', member: 'scenes', did: 'saved farm.html', moves: {}, at: 1000, time: '14:55' }
  const rows = rowsOf([line('type', 'placed', 'A'), save, line('type', 'placed', 'B', { scene: 'end.html' }), line('type', 'placed', 'C', {}, 20_000, '14:56')])
  expect(rows.map((r) => [r.text, r.time])).toEqual([['Placed A', '14:55'], ['saved farm.html', ''], ['Placed B', ''], ['Placed C', '14:56']])
})

test('a line kept over a reload is taken only when it is one', () => {
  const kept = JSON.parse(JSON.stringify(line('type', 'placed', 'A')))
  expect(rowsOf([asLine(kept)!])[0].text).toBe('Placed A')
  for (const bad of [null, 4, {}, { ...kept, member: 'x' }, { ...kept, told: { action: 4 } }, { ...kept, told: { action: 'a', label: {} } }]) expect(asLine(bad)).toBeUndefined()
})
