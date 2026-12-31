import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

// The small server an AI's program finds KapeCut's own tools at (ADR 0037): the Model Context Protocol over HTTP, as far as three tools need it. It is there for one Run,
// on this computer only, and answers nobody without the Run's own token.

export type Tool = { name: string; description: string; inputSchema: { type: 'object'; properties: Record<string, object>; required: string[] } }
/** ok: whether it was done. text: for the AI. */
export type Told = { text: string; ok: boolean }
export type Use = (name: string, input: Record<string, unknown>) => Promise<Told>

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] // of the protocol, the newest first
const MOST = 256 * 1024 // bytes of a question

type Ask = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: Record<string, unknown> }

export async function mcpServer(tools: Tool[], use: Use) {
  const token = randomBytes(32).toString('base64url')
  const right = Buffer.from(`Bearer ${token}`)
  let port = 0
  /** A page in the user's browser can send here too: it has an Origin, or came by a name of its own. */
  const may = ({ headers }: IncomingMessage) => {
    const given = Buffer.from(headers.authorization ?? '')
    if (given.length !== right.length || !timingSafeEqual(given, right)) return 401
    return headers.host === `127.0.0.1:${port}` && headers.origin === undefined ? 200 : 403
  }
  const answer = async ({ id, method, params }: Ask): Promise<object | null> => {
    if (id === undefined || id === null) return null // news, not a question
    const result = (result: object) => ({ jsonrpc: '2.0', id, result })
    const wrong = (code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } })
    if (method === 'initialize') return result({ protocolVersion: VERSIONS.find((v) => v === params?.protocolVersion) ?? VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: 'kapecut', version: '1' }, instructions: 'Opens web pages and shows how they look, saves pictures and other files from the web in the film, and shows a clip of the film as it is now.' })
    if (method === 'ping') return result({})
    if (method === 'tools/list') return result({ tools })
    if (method !== 'tools/call') return wrong(-32601, 'Not here')
    const { name, arguments: input } = params ?? {}
    if (!tools.some((t) => t.name === name)) return wrong(-32602, 'No such tool')
    const { text, ok } = await use(String(name), typeof input === 'object' && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {})
    return result({ content: [{ type: 'text', text }], isError: !ok })
  }
  const take = async (req: IncomingMessage, res: ServerResponse) => {
    const status = may(req)
    if (status !== 200) return void res.writeHead(status, { connection: 'close' }).end()
    if (req.url !== '/mcp') return void res.writeHead(404).end()
    if (req.method !== 'POST') return void res.writeHead(405, { allow: 'POST' }).end()
    const parts: Buffer[] = []
    let size = 0
    for await (const part of req) {
      if ((size += part.length) > MOST) return void res.writeHead(413, { connection: 'close' }).end()
      parts.push(part)
    }
    let asked: unknown
    try {
      asked = JSON.parse(Buffer.concat(parts).toString())
    } catch {
      return void res.writeHead(400).end()
    }
    const many = Array.isArray(asked)
    const said = (await Promise.all((many ? (asked as unknown[]) : [asked]).map((a) => answer((a ?? {}) as Ask)))).filter((a) => a !== null)
    if (!said.length) return void res.writeHead(202).end()
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(many ? said : said[0]))
  }
  const server = createServer((req, res) => void take(req, res).catch((e) => (console.error('[kapecut] A tool of KapeCut broke:', e), res.headersSent ? res.destroy() : res.writeHead(500).end())))
  await new Promise<void>((done, no) => server.once('error', no).listen(0, '127.0.0.1', done))
  port = (server.address() as AddressInfo).port
  return {
    address: `http://127.0.0.1:${port}/mcp`,
    token,
    close: () => (server.close(), server.closeAllConnections()),
  }
}
