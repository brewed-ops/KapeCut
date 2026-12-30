import { expect, test, vi } from 'vitest'
import type { Saved } from '../bridge'

let save = (_: Saved) => {}
vi.mock('../bridge', () => ({ kapecut: { onFileSaved: (hear: typeof save) => void (save = hear) } }))
const { onSaved } = await import('./saves')

test('a save is heard in one order, whoever began to listen first, by each once', () => {
  const said: string[] = []
  for (const turn of ['style', 'film', 'status', 'style', 'replay', 'code', 'crew'] as const) onSaved(turn, ({ file }) => said.push(`${turn} ${file}`))
  save({ file: 'a.html', by: 'ai', what: 'file', drawn: true, hidden: false })
  expect(said).toEqual(['replay', 'crew', 'status', 'code', 'film', 'style', 'style'].map((turn) => `${turn} a.html`))
})
