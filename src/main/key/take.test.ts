import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { Refused } from './chat'
import { keyStore, type Service } from './store'
import type { KeyProblem } from '../../renderer/connect/services'
import { keyModels, takeKey } from './take'

let dir: string
let tried: Service[]
let no: Refused | null
let store: ReturnType<typeof keyStore>
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kapecut-take-key-'))
  ;(tried = []), (no = null)
  store = keyStore(join(dir, 'api-key.json'), { ready: async () => true, seal: async (t) => Buffer.from(t), open: async (b) => String(b) })
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const take = (service: string, key: unknown, address = '', model = '', only?: 'elevenlabs') => takeKey({ only, store, try: async (s, sees) => (tried.push(s), no ? Promise.reject(no) : { sees: sees ?? false }) }, { service, key, address, model })

test('a key that is taken is kept for the service’s own address, whatever address is named', async () => {
  expect(await take('deepseek', ' my-key ', 'https://example.com', 'something-else')).toBe('ready')
  expect(tried).toEqual([{ service: 'deepseek', address: 'https://api.deepseek.com', model: 'deepseek-flash', key: 'my-key', sees: true }])
  expect(await store.get()).toMatchObject({ key: 'my-key', sees: true })
})
test('that a model cannot see comes from its maker’s own page', async () => {
  await take('deepseek', 'k', '', 'deepseek-v4-pro')
  expect(store.info()).toMatchObject({ model: 'deepseek-v4-pro', sees: false })
})
test('one that is not taken is not kept, and the one before stays', async () => {
  await take('deepseek', 'first')
  no = new Refused('credit', 'the service’s own words')
  expect(await take('grok', 'second')).toBe('credit')
  expect((await store.get())?.key).toBe('first')
})
test('an address of the user’s own is https, or this computer; what is not in order is not sent', async () => {
  expect(await take('other', 'k', 'http://api.example.com/v1', 'm')).toBe('address')
  expect(await take('gemini', 'two\nlines')).toBe('key')
  expect(tried).toEqual([])
  expect(await take('other', '', 'http://localhost:11434/v1/', 'm')).toBe('ready')
  expect(tried[0].address).toBe('http://localhost:11434/v1')
  await expect(take('__proto__', 'k')).rejects.toThrow('does not know')
})
test('a key that is kept goes to no other address: it is typed again', async () => {
  await take('other', 'my-key', 'https://api.example.com/v1', 'm')
  for (const none of ['', undefined, null]) expect(await take('other', none, 'https://elsewhere.example.com/v1', 'm')).toBe('key')
  expect(await take('grok', '')).toBe('key')
  expect(await store.get()).toMatchObject({ key: 'my-key', address: 'https://api.example.com/v1' })
  expect(await take('other', '', 'http://127.0.0.1:9/v1', 'm')).toBe('ready') // one here needs none, and gets none
  expect(tried.map((s) => [s.address, s.key])).toEqual([['https://api.example.com/v1', 'my-key'], ['http://127.0.0.1:9/v1', '']])
})
test('the key of the voice and the key of an AI are never taken for one another', async () => {
  await expect(take('elevenlabs', 'k')).rejects.toThrow()
  await expect(take('deepseek', 'k', '', '', 'elevenlabs')).rejects.toThrow()
  expect(await take('elevenlabs', 'k', 'https://example.com', '', 'elevenlabs')).toBe('ready')
  expect(tried).toMatchObject([{ service: 'elevenlabs', address: 'https://api.elevenlabs.io' }])
})

test('another model of the same service is tried with the key that is kept, and only then takes the place of the first', async () => {
  let kept: Service | null = { service: 'qwen', address: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', model: 'qwen4-max', sees: true, key: 'k' }
  let refuses: KeyProblem | '' = ''
  const tried: string[] = []
  const it = keyModels({
    store: { info: () => kept && { service: kept.service, name: 'Qwen', address: kept.address, model: kept.model, sees: kept.sees, kept: true }, get: async () => kept, put: async (s) => void (kept = s) },
    try: async (s) => {
      tried.push(`${s.model} ${s.key}`)
      if (refuses) throw new Refused(refuses, '')
      return { sees: true }
    },
  })
  expect(it.all()).toMatchObject({ models: [{ id: 'qwen4-max' }, { id: 'qwen3.8-flash' }], chosen: { model: 'qwen4-max' } })
  refuses = 'credit'
  await expect(it.use('qwen3.8-flash')).rejects.toThrow(/no credit at Qwen/)
  expect(kept?.model).toBe('qwen4-max')
  refuses = ''
  await it.use('qwen3.8-flash')
  expect([kept, tried]).toEqual([{ ...kept!, model: 'qwen3.8-flash', key: 'k', sees: true }, ['qwen3.8-flash k', 'qwen3.8-flash k']])
  await expect(it.use('gemini-helium')).rejects.toThrow()
})
