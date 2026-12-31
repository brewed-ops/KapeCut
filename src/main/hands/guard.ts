import { createServer, request, type IncomingMessage } from 'node:http'
import { connect, isIP, type AddressInfo, type Socket } from 'node:net'
import { Closed, isPublic, publicLookup } from './address'

/**
 * The one way out for what the AI has KapeCut open (ADR 0037): a proxy of our own on this computer, for the pages' window and for our own fetch. It looks up each name itself and connects to the
 * very number it looked at, so no redirect, picture, script or name that changes gets to a private address. names: for the tests, the server of the test that stands for a name; then no other name is found.
 */
export async function openGuard(names?: Record<string, string>) {
  const closed = new Set<string>()
  const sockets = new Set<Socket>()
  const where = (host: string, port: number) => {
    const own = names && Object.hasOwn(names, host) ? names[host].split(':') : null
    if (own) return { host: own[0], port: Number(own[1]) }
    const no = isIP(host) ? !isPublic(host) : names && host !== 'localhost'
    if (no) throw isIP(host) ? new Closed(host) : Object.assign(new Error(`${host} is not there`), { code: 'ENOTFOUND' })
    return { host, port, lookup: publicLookup }
  }
  const note = (e: unknown, host: string) => void ((e as NodeJS.ErrnoException).code === 'ECLOSED' && closed.add(host))
  const bare = (host: string) => host.replace(/^\[|\]$/g, '')

  const server = createServer((req, res) => {
    const fail = (e: unknown, host: string) => (note(e, host), res.destroy()) // without a word: an answer of ours would be taken for the page
    if (!URL.canParse(req.url ?? '')) return void res.writeHead(400).end()
    const url = new URL(req.url!)
    const host = bare(url.hostname)
    if (url.protocol !== 'http:') return void res.writeHead(400).end()
    try {
      const { 'proxy-connection': _, 'proxy-authorization': __, ...headers } = req.headers
      const out = request({ ...where(host, Number(url.port) || 80), agent: false, method: req.method, path: url.pathname + url.search, headers }, (from: IncomingMessage) => {
        res.writeHead(from.statusCode!, from.rawHeaders)
        from.on('error', () => res.destroy()).pipe(res)
      })
      out.on('error', (e) => fail(e, host))
      res.on('close', () => out.destroy())
      req.pipe(out)
    } catch (e) {
      fail(e, host)
    }
  })
  server.on('connection', (s) => (sockets.add(s), s.on('close', () => sockets.delete(s)).on('error', () => {})))
  server.on('connect', (req: IncomingMessage, from: Socket, head: Buffer) => {
    const [, name = '', port] = /^(.*):(\d+)$/.exec(req.url ?? '') ?? []
    const host = bare(name)
    const fail = (e: unknown) => (note(e, host), from.end('HTTP/1.1 502 No\r\n\r\n'))
    try {
      const to = connect(where(host, Number(port)))
      let through = false
      to.on('connect', () => {
        through = true
        from.write('HTTP/1.1 200 OK\r\n\r\n')
        to.write(head)
        to.pipe(from).pipe(to)
      })
      to.on('error', (e) => (through ? from.destroy() : fail(e)))
      from.on('close', () => to.destroy())
      to.on('close', () => through && from.destroy())
    } catch (e) {
      fail(e)
    }
  })
  await new Promise<void>((done, no) => server.once('error', no).listen(0, '127.0.0.1', done))
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    /** Whether this name was found to be no public one. */
    closed: (host: string) => closed.has(bare(host)),
    close: () => {
      server.close()
      for (const s of sockets) s.destroy()
    },
  }
}
export type Guard = Awaited<ReturnType<typeof openGuard>>
