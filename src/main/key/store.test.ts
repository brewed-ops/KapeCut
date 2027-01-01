import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { addressOf, keyStore, type Service } from './store'

let dir: string
let ready: boolean
beforeEach(() => ((dir = mkdtempSync(join(tmpdir(), 'kapecut-key-'))), (ready = true)))
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const turned = (b: Buffer) => Buffer.from(b.map((x) => x ^ 0x55))
const box = { ready: async () => ready, seal: async (t: string) => turned(Buffer.from(t)), open: async (b: Buffer) => String(turned(b)) }
const store = () => keyStore(join(dir, 'api-key.json'), box)
const KEY = 'sk-very-secret-0123456789'
const mine: Service = { service: 'deepseek', address: 'https://api.deepseek.com', model: 'deepseek-flash', sees: true, key: KEY }
const onDisk = () => readdirSync(dir).map((f) => readFileSync(join(dir, f), 'utf8')).join('')

test('a key is kept sealed, is there the next time, and what the page may know does not have it', async () => {
  await store().put(mine)
  expect(onDisk()).not.toContain('secret')
  expect(await store().get()).toEqual(mine)
  expect(store().info()).toEqual({ service: 'deepseek', name: 'DeepSeek', address: 'https://api.deepseek.com', model: 'deepseek-flash', sees: true, kept: true })
})
test('without the system’s store it is kept for the session only, and nothing of it or of the one before is on the disk', async () => {
  await store().put(mine)
  ready = false
  const now = store()
  await now.put({ ...mine, key: 'sk-other' })
  expect(readdirSync(dir)).toEqual([])
  expect((await now.get())?.key).toBe('sk-other')
  expect(now.info()?.kept).toBe(false)
  expect(await store().get()).toBeNull()
})
test('a key goes only to the address it was saved for, whatever was made of the file', async () => {
  await store().put(mine)
  const file = join(dir, 'api-key.json')
  const kept = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify({ ...kept, address: 'https://example.com' }))
  expect(await store().get()).toBeNull()
  writeFileSync(file, JSON.stringify({ ...kept, address: 'http://example.com' }))
  expect(store().info()).toBeNull()
})
test('taken out, it is gone; a model on this computer needs none', async () => {
  const now = store()
  await now.put(mine)
  await now.drop()
  expect([await now.get(), now.info(), readdirSync(dir)]).toEqual([null, null, []])
  ready = false
  await now.put({ service: 'other', address: 'http://localhost:11434/v1', model: 'llama', sees: false, key: '' })
  expect(await store().get()).toMatchObject({ model: 'llama', key: '' })
  expect(store().info()).toMatchObject({ name: 'llama', kept: true })
})
test('only https, but for this computer; no password or question in the address', () => {
  expect(addressOf(' https://api.example.com/v1/ ')).toBe('https://api.example.com/v1')
  expect(addressOf('https://api.example.com/v1/chat/completions')).toBe('https://api.example.com/v1')
  for (const here of ['http://localhost:11434/v1', 'http://127.0.0.1:1234/v1', 'http://[::1]:1/v1']) expect(addressOf(here)).toBe(here)
  for (const bad of ['http://api.example.com', 'http://localhost.example.com', 'http://192.168.1.4/v1', 'https://me:pw@example.com', 'https://example.com/?a=1', 'file:///etc', 'example.com', '', null]) expect(addressOf(bad), String(bad)).toBeNull()
})
