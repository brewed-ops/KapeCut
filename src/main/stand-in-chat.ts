import { createServer, type IncomingHttpHeaders, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

type Any = Record<string, any>
/** What it does with one question. A list: the chunks of a stream. */
export type Reply = Any[] | { status: number; body: unknown; headers?: Record<string, string> } | ((res: ServerResponse) => void)

const chunk = (delta: Any, finish: string | null = null) => ({ choices: [{ index: 0, delta, finish_reason: finish }] })
export const says = (text: string, more: Any = {}): Any[] => [chunk({ role: 'assistant', content: '', ...more }), ...text.split(/(?<= )/).map((content) => chunk({ content })), chunk({}, 'stop')]
/** An answer that uses tools, each with its input cut into pieces. */
export const uses = (calls: [name: string, input: unknown][], more: Any = {}): Any[] => [
  chunk({ role: 'assistant', content: null, ...more }),
  ...calls.flatMap(([name, input], index) => {
    const json = typeof input === 'string' ? input : JSON.stringify(input)
    return [chunk({ tool_calls: [{ index, id: `c${index}`, type: 'function', function: { name, arguments: '' } }] }), ...(json.match(/[^]{1,40}/g) ?? []).map((piece) => chunk({ tool_calls: [{ index, function: { arguments: piece } }] }))]
  }),
  chunk({}, 'tool_calls'),
]

/** A chat completions service on this computer, for the tests of the AI by API key: no account and no internet. */
export async function standInChat(reply: (body: Any, n: number) => Reply) {
  const asked: { url: string; headers: IncomingHttpHeaders; body: Any }[] = []
  const server = createServer((req, res) => {
    let text = ''
    req.on('data', (d) => (text += d)).on('end', () => {
      const body = JSON.parse(text || '{}')
      asked.push({ url: req.url!, headers: req.headers, body })
      const what = reply(body, asked.length - 1)
      if (typeof what === 'function') return what(res)
      if (!Array.isArray(what)) return res.writeHead(what.status, { 'content-type': 'application/json', ...what.headers }).end(typeof what.body === 'string' ? what.body : JSON.stringify(what.body))
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write(': keep-alive\n\n')
      for (const c of what) res.write(`data: ${JSON.stringify(c)}\n\n`)
      res.end('data: [DONE]\n\n')
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return { asked, address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, close: () => (server.closeAllConnections(), new Promise((done) => server.close(done))) }
}
