import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { AgentAside, AgentEvent } from '../agents'
import { says, standInChat, uses, type Reply } from '../stand-in-chat'
import { Refused, tryKey, whyRefused, wordsOf } from './chat'
import { runKey } from './run'
import type { Service } from './store'

const KEY = 'my-very-secret-key'
let project: string
let service: Service
let chat: Awaited<ReturnType<typeof standInChat>>
let heard: AgentEvent[]
let asides: AgentAside[]
let pauses: number[]
beforeEach(() => {
  project = realpathSync.native(mkdtempSync(join(tmpdir(), 'kapecut-key-run-')))
  mkdirSync(join(project, 'film'))
  project = join(project, 'film')
  ;(heard = []), (asides = []), (pauses = [])
})
afterEach(async () => {
  await chat?.close()
  rmSync(join(project, '..'), { recursive: true, force: true })
})
type Job = Partial<Parameters<typeof runKey>[0]>
const serve = async (reply: Reply[] | ((body: any, n: number) => Reply), more: Partial<Service> = {}) => {
  chat = await standInChat(typeof reply === 'function' ? reply : (_b, n) => reply[Math.min(n, reply.length - 1)])
  service = { service: 'deepseek', address: chat.address, model: 'deepseek-flash', sees: true, key: KEY, ...more }
}
const run = (o: Job = {}) => runKey({ service, project, reads: [], text: 'Make a film', job: 'film', on: (e) => heard.push(e), aside: (a) => asides.push(a), fetch, pause: async (ms) => pauses.push(ms), ...o })
const messages = (n = -1) => chat.asked.at(n)!.body.messages as any[]

test('it writes a page, which is told while it is written, and ends with its words', async () => {
  const page = `<p>${'one '.repeat(40)}</p>`
  await serve([uses([['Write', { file_path: 'scene-1.html', content: page }], ['Read', { file_path: '../x' }]]), says('Your film is there.')])
  expect(await run().ended).toEqual({ kind: 'done' })
  expect(readFileSync(join(project, 'scene-1.html'), 'utf8')).toBe(page)
  expect(heard).toEqual([{ kind: 'started' }, { kind: 'begins', what: 'writes', file: 'scene-1.html' }, { kind: 'does', what: 'writes', file: 'scene-1.html' }, { kind: 'does', what: 'reads', file: null }, { kind: 'says', text: 'Your film is there.' }, { kind: 'done' }])
  expect(asides.flatMap((a) => (a.kind === 'types' ? [a.text] : [])).join('')).toBe(page)
  expect(chat.asked[0]).toMatchObject({ url: '/v1/chat/completions', headers: { authorization: `Bearer ${KEY}` }, body: { model: 'deepseek-flash', stream: true } })
  expect(messages().map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'tool', 'tool'])
  expect(messages()[4].content).toContain('closed to you')
  expect(JSON.stringify(chat.asked.map((a) => a.body))).not.toContain(KEY)
})
test('what a service sends beside its answer goes back as it was: thoughts, and a signature on a call', async () => {
  const first = uses([['Glob', { pattern: '*' }]], { reasoning_content: 'I look ' })
  first.splice(1, 0, { choices: [{ delta: { reasoning_content: 'first.', reasoning_details: [{ type: 'a', data: '1' }] } }] }, { choices: [{ delta: { reasoning_details: [{ type: 'a', data: '2' }] } }] })
  first[3].choices[0].delta.tool_calls[0].extra_content = { google: { thought_signature: 'c2ln' } }
  await serve([first, says('Done')])
  await run().ended
  expect(messages()[2]).toEqual({ role: 'assistant', content: null, reasoning_content: 'I look first.', reasoning_details: [{ type: 'a', data: '1' }, { type: 'a', data: '2' }], tool_calls: [{ id: 'c0', type: 'function', function: { name: 'Glob', arguments: '{"pattern":"*"}' }, extra_content: { google: { thought_signature: 'c2ln' } } }] })
  expect(asides).toContainEqual({ kind: 'thought', text: 'I look first.' })
})
test('pictures go after all the answers of its tools; a model that turns out not to see goes on without', async () => {
  for (const f of ['a.png', 'b.jpg']) writeFileSync(join(project, f), f)
  const open: Reply = uses([['Read', { file_path: 'a.png' }], ['Read', { file_path: 'b.jpg' }]])
  await serve([open, { status: 400, body: { error: { message: 'This model does not support image input' } } }, says('Done')])
  expect(await run().ended).toEqual({ kind: 'done' })
  expect(messages(1).map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'tool', 'tool', 'user'])
  expect(messages(1)[5].content.slice(1).map((c: any) => c.image_url.url)).toEqual([`data:image/png;base64,${btoa('a.png')}`, `data:image/jpeg;base64,${btoa('b.jpg')}`])
  expect(JSON.stringify(messages(2))).not.toContain('base64')
  expect(messages(2)[5].content).toContain('cannot look')
})
test('busy, dropped and offline: it waits, says so and tries again', async () => {
  let n = 0
  await serve(() => ([{ status: 429, body: '{}', headers: { 'retry-after': '7' } }, { status: 503, body: 'x' }, (res) => (res.writeHead(200), res.write('data: {"choices":[{"delta":{"content":"half"}}]}\n\n'), setTimeout(() => res.destroy(), 20)), [{ error: { code: 502, message: 'Provider down' } }], says('Done')] as Reply[])[n++])
  expect(await run().ended).toEqual({ kind: 'done' })
  expect(pauses).toEqual([7000, 4000, 8000, 15_000])
  expect(asides.flatMap((a) => (a.kind === 'waits' ? [a.why] : []))).toEqual(['busy', 'busy', 'offline', 'busy'])
  await chat.close()
  expect(await run().ended).toMatchObject({ kind: 'failed', reason: 'offline', message: expect.stringContaining('DeepSeek could not be reached') })
})
test('each no of a service ends the run in words for the user, and never with the key in them', async () => {
  const google = [{ error: { code: 400, message: `Please pass a valid API key ${KEY}`, status: 'INVALID_ARGUMENT' } }]
  const cases: [number, unknown, object][] = [
    [401, { error: { message: 'Authentication Fails' } }, { kind: 'needs-sign-in' }],
    [400, google, { kind: 'needs-sign-in' }],
    [400, { code: 'invalid-argument', error: 'Incorrect API key provided: ab***' }, { kind: 'needs-sign-in' }],
    [402, { error: { message: 'Insufficient Balance' } }, { kind: 'plan-used-up', message: expect.stringContaining('no credit left at DeepSeek') }],
    [429, { error: { message: 'Quota exceeded for metric: GenerateRequestsPerDayPerProject' } }, { kind: 'plan-used-up', message: expect.stringContaining('over for today') }],
    [404, { error: { message: 'The model `x` does not exist' } }, { kind: 'failed', reason: 'settings' }],
    [400, { error: `Something else ${KEY}` }, { kind: 'failed', reason: 'crashed', detail: 'Something else [hidden]' }],
  ]
  for (const [status, body, end] of cases) {
    await serve([{ status, body }])
    const got = await run().ended
    expect(got, String(status)).toMatchObject(end)
    expect(JSON.stringify([got, heard, asides])).not.toContain(KEY)
    expect(chat.asked.length).toBe(1) // no second try with a key that is refused
    await chat.close()
  }
})
test('a call that is no whole JSON is told to the model, which goes on; so is an answer that was cut off', async () => {
  const cut = uses([['Write', '{"file_path":"a.html","content":"<p>']])
  cut.at(-1)!.choices[0].finish_reason = 'length'
  const half = says('I will')
  half.at(-1)!.choices[0].finish_reason = 'length'
  await serve([cut, half, says(''), says('Done')])
  expect(await run().ended).toEqual({ kind: 'done' })
  expect(existsSync(join(project, 'a.html'))).toBe(false)
  expect(messages(1)[2].tool_calls[0].function.arguments).toBe('{}')
  expect(messages(1)[3].content).toContain('cut off')
  expect(messages(2).at(-1)).toEqual({ role: 'user', content: 'You were cut off. Go on where you were.' })
  expect(chat.asked.length).toBe(4)
})
test('too much for the model: the oldest files go out and it goes on; when that is no help it says so', async () => {
  writeFileSync(join(project, 'long.txt'), 'word '.repeat(1000))
  const long: Reply = { status: 400, body: { error: { message: 'This model’s maximum context length is 1000 tokens' } } }
  await serve([uses([['Read', { file_path: 'long.txt' }]]), long, long, says('Done')])
  expect(await run().ended).toEqual({ kind: 'done' })
  expect(messages(2)[3].content).toContain('word word')
  expect(messages(3)[3].content).toContain('Taken out')
  await chat.close()
  await serve([long])
  expect(await run().ended).toMatchObject({ kind: 'failed', reason: 'settings', message: expect.stringContaining('too much at once') })
})
test('Stop ends it at once, in an answer and in a wait, and nothing is heard after', async () => {
  await serve([(res) => (res.writeHead(200), res.write('data: {"choices":[{"delta":{"content":"x"}}]}\n\n'))])
  const first = run()
  await vi.waitFor(() => expect(chat.asked.length).toBe(1))
  await first.stop()
  expect(await first.ended).toMatchObject({ kind: 'failed', reason: 'stopped' })
  await chat.close()
  await serve([{ status: 503, body: '' }])
  const second = run({ pause: undefined })
  await vi.waitFor(() => expect(asides.at(-1)).toEqual({ kind: 'waits', why: 'busy' }))
  await second.stop()
  expect(heard.at(-1)).toMatchObject({ reason: 'stopped' })
})
test('one that never stops working is stopped', async () => {
  await serve((_b, n) => uses([['Write', { file_path: 'a.html', content: `${n}` }]]))
  expect(await run().ended).toMatchObject({ kind: 'failed', reason: 'crashed' })
  expect(chat.asked.length).toBe(250)
})
const cut = (reply: Reply) => [...(reply as object[]).slice(0, -1), { choices: [{ index: 0, delta: {}, finish_reason: 'length' }] }]
test.each([
  ['a thought and not a word', () => cut(says('', { reasoning_content: 'hm' }))],
  ['half a page', () => cut(uses([['Write', '{"file_path":"scene-1.html","content":"<p>one']]))],
])('a model whose answers are cut off is asked three times, not 250, and the user is told to take another: %s', async (_what, reply) => {
  await serve(reply)
  expect(await run().ended).toMatchObject({ kind: 'failed', reason: 'settings', message: expect.stringMatching(/deepseek-flash.* are too short for a film.*Use another AI/) })
  expect(chat.asked.length).toBe(3)
})
test.each([
  ['the same call that fails', () => uses([['Edit', { file_path: 'a.html', old_string: 'x', new_string: 'y' }]])],
  ['an edit that never fits, in other words each time', (n: number) => uses([['Edit', { file_path: 'a.html', old_string: `x${n}`, new_string: 'y' }]])],
  ['the same file', () => uses([['Read', { file_path: 'a.html' }]])],
  ['two pages written over and over', (n: number) => uses([['Write', { file_path: 'b.html', content: `${n % 2}` }]])],
])('a model that goes round and gets nothing done is stopped soon: %s', async (_what, reply) => {
  writeFileSync(join(project, 'a.html'), 'one')
  await serve((_b, n) => reply(n))
  expect(await run().ended).toMatchObject({ kind: 'failed', reason: 'settings', message: expect.stringContaining('again and again') })
  expect(chat.asked.length).toBeLessThan(10)
})
test('one that fails now and then, reads again and gets on is left to it', async () => {
  writeFileSync(join(project, 'a.html'), 'one')
  const read = uses([['Read', { file_path: 'a.html' }]])
  const wrong = uses([['Edit', { file_path: 'a.html', old_string: 'two', new_string: 'x' }]])
  await serve((_b, n) => (n === 24 ? says('Done') : [read, wrong, read, wrong, read, uses([['Write', { file_path: 'b.html', content: `${n}` }]])][n % 6]))
  expect(await run().ended).toEqual({ kind: 'done' })
})
test('what was taken out to make room may be opened again, but not for ever', async () => {
  for (const f of ['a.txt', 'b.txt']) writeFileSync(join(project, f), f.repeat(200))
  const full = { choices: [], usage: { prompt_tokens: 200_000, completion_tokens: 1 } }
  const reads = (n: number) => [...uses([['Read', { file_path: n % 2 ? 'a.txt' : 'b.txt' }]]), full]
  await serve((_b, n) => reads(n))
  expect(await run().ended).toMatchObject({ kind: 'failed', reason: 'settings' })
  expect(chat.asked.length).toBeGreaterThan(8)
  expect(chat.asked.length).toBeLessThan(20)
})
test('two calls with ids of their own under one index are two calls; pieces without a name belong to the one before', async () => {
  const piece = (id: string, more: object) => ({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id, type: 'function', function: more }] }, finish_reason: null }] })
  const write = (file: string) => JSON.stringify({ file_path: file, content: 'x' })
  await serve([[piece('a', { name: 'Write', arguments: write('one.html') }), piece('b', { name: 'Write', arguments: write('two.html').slice(0, 9) }), piece('c', { arguments: write('two.html').slice(9) }), { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }], says('Done')])
  await run().ended
  expect(['one.html', 'two.html'].map((f) => existsSync(join(project, f)))).toEqual([true, true])
})
test('Gemini’s free use of the day is over: said at once, with no wait', async () => {
  // The day is named only in error.details, in the quotaId
  const body = (quotaId: string) => [{ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota, please check your plan and billing details.', details: [{ '@type': 'type.googleapis.com/google.rpc.Help' }, { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId, quotaValue: '20' }] }] } }]
  await serve([{ status: 429, body: body('GenerateRequestsPerDayPerProjectPerModel-FreeTier') }], { service: 'gemini' })
  expect(await run().ended).toMatchObject({ kind: 'plan-used-up', message: 'Your free use of Gemini is over for today. Go on tomorrow, or use another AI.' })
  expect([chat.asked.length, pauses]).toEqual([1, []])
  await chat.close()
  await serve([{ status: 429, body: body('GenerateRequestsPerMinutePerProjectPerModel-FreeTier') }, says('Done')], { service: 'gemini' })
  expect(await run().ended).toEqual({ kind: 'done' })
})
test.each([
  ['deepseek', 402, { error: { message: 'Insufficient Balance' } }, true],
  ['gemini', 402, { error: { code: 402, message: 'Payment required' } }, true],
  ['gemini', 429, { error: { message: 'Quota exceeded', details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } }, true],
  ['openrouter', 402, { error: { code: 402, message: 'Insufficient credits' } }, true],
  ['openrouter', 402, { error: { code: 402, message: 'x', metadata: { limit_source: 'openrouter_key_limit' } } }, true],
  ['openrouter', 402, { error: { code: 402, message: 'This request would exceed your available credits given your current in-flight requests.', metadata: { reason: 'in_flight_budget_exhausted', limit_source: 'openrouter_in_flight_budget' } } }, false],
  ['openrouter', 402, { error: { code: 402, message: 'x', metadata: { reason: 'weight_exceeds_budget', limit_source: 'openrouter_credits' } } }, false],
  ['qwen', 403, { error: { code: 'AllocationQuota.FreeTierOnly', message: 'The free tier of the model has been exhausted.' } }, true],
  ['qwen', 429, { error: { code: 'insufficient_quota', message: 'You exceeded your current quota, please check your plan and billing details.' } }, false],
  ['grok', 402, { error: 'No credits' }, false],
  ['other', 402, { error: { message: 'Insufficient Balance' } }, false],
] as const)('used up at %s, by a %i: for sure only as its maker documents it (ADR 0042)', async (name, status, body, sure) => {
  await serve([{ status, body }], { service: name, model: 'm' })
  const end = await run().ended
  expect(end).toMatchObject({ kind: 'plan-used-up' })
  expect('sure' in end).toBe(sure)
})
test('a service that asks for a long wait is not used up for sure', async () => {
  await serve([{ status: 429, body: '{}', headers: { 'retry-after': '4000' } }])
  const end = await run().ended
  expect(end).toMatchObject({ kind: 'plan-used-up' })
  expect(end).not.toHaveProperty('sure')
})
test('the key is not sent on to another address', async () => {
  const other = await standInChat(() => says('Done'))
  await serve([{ status: 307, body: '', headers: { location: `${other.address}/chat/completions` } }])
  expect(await run().ended).toMatchObject({ reason: 'offline' })
  expect(other.asked).toEqual([])
  await other.close()
})
test('trying a key finds out why it is not taken and, when nobody knows, whether the model sees', async () => {
  const trying = (sees: boolean | null) => tryKey(service, ['tools'], sees, fetch, new AbortController().signal)
  await serve([says('yes'), says('Red.'), says('yes'), says('I cannot tell'), says('yes'), { status: 400, body: { error: { message: 'invalid content type: image_url' } } }], { key: '' })
  expect([await trying(null), await trying(null), await trying(null)]).toEqual([{ sees: true }, { sees: false }, { sees: false }])
  expect(chat.asked[0].headers.authorization).toBeUndefined()
  expect(chat.asked.map((a) => !!a.body.tools)).toEqual([true, false, true, false, true, false])
  await chat.close()
  await serve([says('yes')])
  expect([await trying(true), chat.asked.length]).toEqual([{ sees: true }, 1])
  await chat.close()
  await serve([{ status: 401, body: {} }])
  await expect(trying(true)).rejects.toEqual(new Refused('key', '', 401))
})
test('what a service means by its words', () => {
  const why = (status: number, error: unknown) => whyRefused(status, wordsOf(JSON.stringify({ error })))
  expect(why(404, { message: 'No endpoints found that support tool use' })).toBe('tools')
  expect(why(400, { message: 'registry.ollama.ai/library/x does not support tools' })).toBe('tools')
  expect(why(404, { message: 'No endpoints found that support image input' })).toBe('pictures')
  expect(why(429, { message: 'You exceeded your current quota, please check your plan and billing details' })).toBe('busy')
  expect(why(429, { message: 'x', code: 'insufficient_quota' })).toBe('credit')
  expect(why(403, { message: 'Your API key was reported as leaked' })).toBe('key')
  expect(why(400, { message: 'model `x` is invalid' })).toBe('model')
  expect(why(418, 'odd')).toBe('unknown')
  expect(wordsOf('<html><b>Bad</b> gateway</html>')).toBe('Bad gateway')
})

test('KapeCut’s own tools: done by it and not told twice, the same page again and again ends the run, and a study has none', async () => {
  const did: string[] = []
  const hands = async (name: string) => (did.push(name), { text: `page ${did.length}`, ok: true }) // never the same words, as a page's marks differ
  await serve((_b, n) => (n < 20 ? uses([['open_page', { url: 'https://coffee.test/' }]]) : says('Done')))
  expect(await run({ hands }).ended).toMatchObject({ kind: 'failed', reason: 'settings' })
  expect(did.length).toBeLessThan(9)
  expect(heard.filter((e) => e.kind === 'does')).toEqual([])
  await chat.close()
  await serve([says('Done')])
  await run({ job: 'study' }).ended
  expect(JSON.stringify(chat.asked[0].body)).not.toContain('open_page')
})
