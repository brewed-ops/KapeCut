import { request } from 'node:http'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { mcpServer, type Tool } from './server'

const TOOLS: Tool[] = [{ name: 'see', description: 'Sees', inputSchema: { type: 'object', properties: { file: { type: 'string' } }, required: ['file'] } }]
let used: unknown[]
let server: Awaited<ReturnType<typeof mcpServer>>
beforeEach(async () => ((used = []), (server = await mcpServer(TOOLS, async (name, input) => (used.push([name, input]), { text: 'seen', ok: name === 'see' && input.file !== 'no' })))))
afterEach(() => server.close())
const post = (body: unknown, headers: Record<string, string> = {}, path = '/mcp', method = 'POST') =>
  new Promise<{ status: number; json: any }>((done, no) => {
    const req = request(new URL(path, server.address), { method, headers: { authorization: `Bearer ${server.token}`, ...headers } }, (res) => {
      let text = ''
      res.on('data', (d) => (text += d)).on('end', () => done({ status: res.statusCode!, json: text && JSON.parse(text) }))
    })
    req.on('error', no).end(typeof body === 'string' ? body : JSON.stringify(body))
  })
const ask = (method: string, params?: object, id: number | undefined = 1) => ({ jsonrpc: '2.0', id, method, params })

test('it says who it is, lists its tools and does what they are asked', async () => {
  expect((await post(ask('initialize', { protocolVersion: '2025-06-18' }))).json).toEqual({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'kapecut', version: '1' }, instructions: expect.any(String) } })
  expect((await post(ask('initialize', { protocolVersion: '2031-01-01' }))).json.result.protocolVersion).toBe('2025-11-25')
  expect(await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).toEqual({ status: 202, json: '' })
  expect((await post(ask('tools/list'))).json.result.tools).toEqual(TOOLS)
  expect((await post(ask('tools/call', { name: 'see', arguments: { file: 'a.html' } }))).json.result).toEqual({ content: [{ type: 'text', text: 'seen' }], isError: false })
  expect((await post(ask('tools/call', { name: 'see', arguments: { file: 'no' } }))).json.result.isError).toBe(true)
  expect(used).toEqual([['see', { file: 'a.html' }], ['see', { file: 'no' }]])
})
test('nobody without the token, no page of a browser and no other name for this computer gets anything done', async () => {
  const call = ask('tools/call', { name: 'see', arguments: {} })
  for (const [headers, status] of [[{ authorization: '' }, 401], [{ authorization: 'Bearer x' }, 401], [{ authorization: `Bearer ${server.token}x` }, 401], [{ origin: 'https://evil.test' }, 403], [{ origin: 'null' }, 403], [{ host: 'evil.test' }, 403], [{ host: `localhost:${new URL(server.address).port}` }, 403]] as const) expect((await post(call, headers)).status, JSON.stringify(headers)).toBe(status)
  expect(used).toEqual([])
})
test('what is no question of the protocol is refused', async () => {
  expect((await post(ask('tools/call', { name: 'constructor' }))).json.error.code).toBe(-32602)
  expect((await post(ask('resources/list'))).json.error.code).toBe(-32601)
  expect((await post('{')).status).toBe(400)
  expect((await post('null')).status).toBe(202)
  expect((await post('x'.repeat(300_000))).status).toBe(413)
  expect((await post('', {}, '/other')).status).toBe(404)
  expect((await post('', {}, '/mcp', 'GET')).status).toBe(405)
  expect(used).toEqual([])
})
test('it is gone with the Run', async () => {
  server.close()
  await expect(post(ask('ping'))).rejects.toThrow()
})
