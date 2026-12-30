import { expect, it, vi } from 'vitest'
import type { Bridge } from '../renderer/bridge'

const { heard, asked } = vi.hoisted(() => ({
  heard: [] as ((e: null, ...news: unknown[]) => void)[],
  asked: [] as { channel: string; args: unknown[]; answer: (a: unknown) => void }[],
}))
vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: (_name: string, api: { take(): Bridge }) => vi.stubGlobal('kapecut', api) },
  ipcRenderer: {
    on: (_channel: string, fn: (typeof heard)[number]) => heard.push(fn),
    invoke: (channel: string, ...args: unknown[]) => new Promise((answer) => asked.push({ channel, args, answer })),
    sendSync: () => null,
  },
  webUtils: { getPathForFile: (f: File) => `/disk/${f.name}` },
}))
vi.stubGlobal('document', { documentElement: { dataset: {}, toggleAttribute: () => {} } })
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {} }))
await import('./index')
const { take } = (globalThis as unknown as { kapecut: { take(): Bridge } }).kapecut
const bridge = take()

it('is taken once (ADR 0003)', () => expect(take).toThrow('already taken'))

it.each<[string, (cb: (news: unknown) => void) => void]>([
  ['what Undo would take', bridge.project.onUndoNames],
  ['the hand edits that were lost', bridge.project.onLostEdits],
  ['what the AI was asked', bridge.agent.onAsks],
  ["the window's size", bridge.window.onMaximized],
  ['the update', bridge.updates.onStatus],
])('%s: the first answer is told, but never after newer news', async (_what, follow) => {
  const told: unknown[] = []
  follow((news) => told.push(news))
  asked.at(-1)!.answer('first')
  await Promise.resolve()
  expect(told).toEqual(['first'])
  heard.at(-1)!(null, 'newer')
  expect(told).toEqual(['first', 'newer'])

  told.length = 0
  follow((news) => told.push(news))
  heard.at(-1)!(null, 'newer')
  asked.at(-1)!.answer('late')
  await new Promise((r) => setTimeout(r))
  expect(told).toEqual(['newer'])
})
