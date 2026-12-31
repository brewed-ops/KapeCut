import { createServer, request } from 'node:http'
import { connect, type AddressInfo } from 'node:net'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { openGuard, type Guard } from './guard'

let reached: string[]
let port: number
let guard: Guard
const server = createServer((q, r) => (reached.push(`${q.headers.host}${q.url}`), r.end('hello')))
beforeEach(async () => {
  reached = []
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  port = (server.address() as AddressInfo).port
  guard = await openGuard({ 'coffee.test': `127.0.0.1:${port}` })
})
afterEach(() => (guard.close(), server.closeAllConnections(), new Promise((r) => server.close(r))))
const plain = (url: string) => new Promise<number>((done) => request({ host: '127.0.0.1', port: new URL(guard.address).port, path: url, headers: { host: new URL(url).host } }, (r) => (r.resume(), done(r.statusCode!))).on('error', () => done(0)).end())
const tunnel = (to: string) =>
  new Promise<string>((done) => {
    let said = ''
    const s = connect(Number(new URL(guard.address).port), '127.0.0.1', () => s.write(`CONNECT ${to} HTTP/1.1\r\nHost: ${to}\r\n\r\n`))
    s.on('data', (d) => ((said += d), /200 OK\r\n\r\n$/.test(said) ? s.write('GET /in HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n') : undefined)).on('close', () => done(said))
  })

test('a public name is reached, both ways', async () => {
  expect(await plain('http://coffee.test/a?b=1')).toBe(200)
  expect(await tunnel('coffee.test:443')).toContain('hello')
  expect(reached).toEqual(['coffee.test/a?b=1', 'x/in'])
})
test('this computer is not, by any name for it, and nothing gets there', async () => {
  for (const host of ['127.0.0.1', 'localhost', '[::1]', '[::ffff:7f00:1]', '0.0.0.0', '169.254.169.254', '10.0.0.1']) {
    expect(await plain(`http://${host}:${port}/x`), host).toBe(0)
    expect(await tunnel(`${host}:${port}`), host).toMatch(/^HTTP\/1.1 502/)
    expect(guard.closed(host)).toBe(true)
  }
  expect(await plain('http://unknown.test/')).toBe(0)
  expect(guard.closed('unknown.test')).toBe(false)
  expect(reached).toEqual([])
})
test('what is no proxy question is refused', async () => {
  expect((await fetch(`${guard.address}/x`)).status).toBe(400)
})
