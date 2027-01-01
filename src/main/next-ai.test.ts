import { expect, test } from 'vitest'
import type { KeyInfo } from '../renderer/connect/services'
import { makerOf } from '../renderer/connect/services'
import type { AgentName } from './agents'
import { nextAi, orderOf, readNext, withNext } from './next-ai'
import type { State } from './connect'

const KEY: KeyInfo = { service: 'deepseek', name: 'DeepSeek', address: 'https://api.deepseek.com', model: 'deepseek-flash', sees: true, kept: true }
const GEMINI: KeyInfo = { ...KEY, service: 'gemini', name: 'Gemini', model: 'gemini-helium', maker: 'agy' }
const ask = (o: { order: AgentName[]; ran: AgentName[]; out?: AgentName[]; maker?: KeyInfo['maker']; states?: Partial<Record<AgentName, State>> }) => {
  const asked: AgentName[] = []
  return nextAi({ order: o.order, ran: new Set(o.ran), out: new Set(o.out ?? o.ran), maker: o.maker, state: async (a) => (asked.push(a), o.states?.[a] ?? 'ready') }).then((next) => ({ ...next, asked }))
}

test('the first of the list that is not used up goes on, and no other is asked', async () => {
  expect(await ask({ order: ['codex', 'claude', 'agy'], ran: ['claude'] })).toEqual({ to: 'codex', passed: [], asked: ['codex'] })
  expect(await ask({ order: ['codex', 'claude', 'agy'], ran: ['claude', 'codex'] })).toMatchObject({ to: 'agy' })
})
test('it never goes round: once each is used up there is no next one', async () => {
  expect(await ask({ order: ['codex', 'claude'], ran: ['claude', 'codex'] })).toEqual({ to: null, passed: [], asked: [] })
  expect(await ask({ order: [], ran: ['claude'] })).toEqual({ to: null, passed: [], asked: [] })
})
test('one that is signed out, not there or could not be checked is passed over, and named', async () => {
  expect(await ask({ order: ['codex', 'agy', 'key'], ran: ['claude'], states: { codex: 'signed-out', agy: 'missing' } })).toMatchObject({ to: 'key', passed: [{ agent: 'codex', why: 'signed-out' }, { agent: 'agy', why: 'missing' }] })
  expect(await ask({ order: ['codex'], ran: ['claude'], states: { codex: 'unknown' } })).toMatchObject({ to: null, passed: [{ agent: 'codex', why: 'unknown' }] })
})
test('KapeCut never changes between a plan and an API key of one maker by itself (ADR 0035)', async () => {
  expect(await ask({ order: ['key', 'codex'], ran: ['agy'], maker: 'agy' })).toEqual({ to: 'codex', passed: [{ agent: 'key', why: 'same-maker' }], asked: ['codex'] })
  expect(await ask({ order: ['agy'], ran: ['key'], maker: 'agy' })).toEqual({ to: null, passed: [{ agent: 'agy', why: 'same-maker' }], asked: [] })
  // Also when it was not the last one at work, or did not run out itself
  expect(await ask({ order: ['agy'], ran: ['key', 'claude'], maker: 'agy' })).toMatchObject({ to: null })
  expect(await ask({ order: ['key'], ran: ['claude', 'codex'], out: ['codex'], maker: 'claude' })).toMatchObject({ to: null })
})
test('whose model a key reaches', () => {
  const of = (service: 'gemini' | 'deepseek' | 'openrouter' | 'grok' | 'qwen' | 'other', model: string, address = 'https://openrouter.ai/api/v1') => makerOf({ service, model, address })
  expect(of('gemini', 'gemini-helium', 'https://generativelanguage.googleapis.com/v1beta/openai')).toBe('agy')
  expect(of('openrouter', '~anthropic/claude-sonnet-latest')).toBe('claude')
  expect(of('openrouter', 'qwen/qwen4-max')).toBeUndefined()
  expect(of('other', 'my-model', 'https://api.openai.com/v1')).toBe('codex')
  expect(of('other', 'gpt-6', 'https://gateway.test/v1')).toBe('codex')
  expect(of('other', 'llama', 'https://api.test/openai/v1')).toBeUndefined()
  expect(of('other', 'gpt-oss:20b', 'http://localhost:11434/v1')).toBeUndefined()
  expect(of('deepseek', 'deepseek-flash', 'https://api.deepseek.com')).toBeUndefined()
})

const none = { idleMinutes: 15, theme: 'dark', guideSeen: false } as const
test('off until it is turned on; the order is kept while it is off', () => {
  expect(none).not.toHaveProperty('next')
  const kept = withNext(none, false, ['claude', 'codex'], null)
  expect(kept.next).toEqual({ order: ['claude', 'codex'] })
  expect(withNext(kept, true, ['codex', 'claude'], null).next).toEqual({ on: true, order: ['codex', 'claude'] })
  expect(withNext(kept, false, [], null)).not.toHaveProperty('next')
})
test('one of each maker, and only what KapeCut can start', () => {
  for (const order of [['claude', 'claude'], ['opencode'], 'claude', [null]]) expect(() => withNext(none, true, order, null), String(order)).toThrow()
  expect(() => withNext(none, true, ['agy', 'key'], GEMINI)).toThrow(/same maker/)
  expect(() => withNext(none, true, ['key'], null)).toThrow(/API key/)
  expect(withNext(none, true, ['claude', 'key'], GEMINI).next).toMatchObject({ order: ['claude', 'key'] })
})
test('an API key is in the list only for the service it was put there for, as another one is paid elsewhere', () => {
  const { next } = withNext(none, true, ['key', 'claude'], KEY)
  expect(orderOf(next, KEY)).toEqual(['key', 'claude'])
  expect(orderOf(next, { ...KEY, model: 'deepseek-v4-pro' })).toEqual(['key', 'claude'])
  expect(orderOf(next, GEMINI)).toEqual(['claude'])
  expect(orderOf(next, null)).toEqual(['claude'])
  expect(orderOf(undefined, KEY)).toEqual([])
})
test('the yes to paying is for one address: the same model name at another one, or an entry that names no address, asks again', () => {
  const own: KeyInfo = { service: 'other', name: 'my-model', address: 'https://one.test/v1', model: 'my-model', sees: false, kept: true }
  const { next } = withNext(none, true, ['key', 'claude'], own)
  expect(orderOf(next, own)).toEqual(['key', 'claude'])
  expect(orderOf(next, { ...own, address: 'https://two.test/v1' })).toEqual(['claude'])
  expect(orderOf({ on: true, order: ['key', 'claude'], key: 'other my-model' }, own)).toEqual(['claude'])
})
test('off always works, also once two entries became one maker; on takes one of each', () => {
  const mine: KeyInfo = { ...KEY, service: 'openrouter', name: 'OpenRouter', address: 'https://openrouter.ai/api/v1' }
  const on = withNext(none, true, ['claude', 'codex', 'key'], mine)
  const became: KeyInfo = { ...mine, maker: 'claude' } // another model of the same service
  const off = withNext(on, false, ['claude', 'codex', 'key'], became)
  expect(off.next).toMatchObject({ order: ['claude', 'codex', 'key'] })
  expect(off.next).not.toHaveProperty('on')
  expect(() => withNext(off, true, ['claude', 'codex', 'key'], became)).toThrow(/same maker/)
  // On still: another one may be moved or taken out, and a new twin is refused
  expect(withNext(on, true, ['claude', 'key'], became).next!.order).toEqual(['claude', 'key'])
  expect(() => withNext(withNext(none, true, ['claude'], became), true, ['claude', 'key'], became)).toThrow(/same maker/)
  expect(withNext(on, false, ['claude', 'key'], null).next).toEqual({ order: ['claude'] }) // the key went meanwhile
})
test('what the file says is checked', () => {
  expect(readNext({ on: true, order: ['claude', 'claude', 'x', 'key', 'codex'], key: 'deepseek DeepSeek' })).toEqual({ on: true, order: ['claude', 'key', 'codex'], key: 'deepseek DeepSeek' })
  for (const bad of [null, 4, 'x', [], {}, { on: 'yes', order: [] }, { order: 'claude' }]) expect(readNext(bad), JSON.stringify(bad)).toBeUndefined()
})
