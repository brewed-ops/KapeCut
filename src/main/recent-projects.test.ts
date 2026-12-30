import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { addRecent, recentProjects, removeRecent } from './recent-projects'

it('writes the list whole, one change after the other, and a change that is refused stops none', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-recent-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'recent-projects.json')
  const recent = recentProjects(file)
  expect(recent.saved()).toEqual([])
  writeFileSync(file, JSON.stringify(['a', 1, 'b', 'c']))
  const all = await Promise.allSettled([recent.change((l) => removeRecent(l, 'a')), recent.change((l) => removeRecent(l, 'x')), recent.change((l) => addRecent(l, 'd'))])
  expect(all.map((r) => (r.status === 'fulfilled' ? r.value : 'refused'))).toEqual([['b', 'c'], 'refused', ['d', 'b', 'c']])
  expect(recentProjects(file).saved()).toEqual(['d', 'b', 'c'])
  expect(readdirSync(dir)).toEqual(['recent-projects.json'])
  writeFileSync(file, '["a')
  expect(recent.saved()).toEqual([])
})

it('puts the opened Project first without duplicates and keeps the last 8', () => {
  expect(addRecent(['b', 'a', 'c'], 'a')).toEqual(['a', 'b', 'c'])
  const ten = Array.from({ length: 10 }, (_, i) => String(i))
  expect(addRecent(ten, 'new')).toEqual(['new', ...ten.slice(0, 7)])
})

it('removes only a Project already on the list', () => {
  expect(removeRecent(['a', 'b', 'c'], 'b')).toEqual(['a', 'c'])
  expect(() => removeRecent(['a'], 'b')).toThrow('b is not a recent Project')
  expect(() => removeRecent(['a'], 1)).toThrow('1 is not a recent Project')
})
