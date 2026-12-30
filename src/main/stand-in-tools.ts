import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import type { Source } from './video-tools'

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex')
const EXE = process.platform === 'win32' ? '.exe' : ''

/**
 * For the tests of the video tools (#121): a server on this computer in place of the maker's, with an archive of two small
 * programs. No test fetches the real one. programs: a file of its own in place of the two (the e2e gives real ones).
 * how: what the server does. slow: it sends half, and the rest once `goOn` is called.
 */
export async function standInTools(root: string, programs?: { ffmpeg: string; ffprobe: string }) {
  const made = join(root, 'made')
  mkdirSync(made, { recursive: true })
  const names = ['ffmpeg', 'ffprobe'] as const
  for (const name of names) {
    const file = join(made, name + EXE)
    writeFileSync(file, programs ? readFileSync(programs[name]) : `#!/bin/sh\necho "${name} version 8.1.4-stand-in"\n# ${'x'.repeat(200_000)}\n`)
    chmodSync(file, 0o755)
  }
  execFileSync('tar', ['-cf', 'tools.tar', '-C', 'made', ...names.map((n) => n + EXE)], { cwd: root, timeout: 60_000 })
  const archive = readFileSync(join(root, 'tools.tar'))
  const files = Object.fromEntries(names.map((n) => [n, sha256(readFileSync(join(made, n + EXE)))])) as Source['files']
  let how: 'fine' | 'slow' | 'gone' | 'other' | 'cut' = 'fine'
  let held: ServerResponse[] = []
  const asked: string[] = []
  const server = createServer((req, res) => {
    asked.push(req.url!)
    if (how === 'gone' || req.url === '/gone') return void res.writeHead(404).end('Not found')
    res.writeHead(200, { 'content-length': archive.length })
    if (how === 'other') return void res.end(Buffer.alloc(archive.length, 1))
    if (how === 'fine') return void res.end(archive)
    res.write(archive.subarray(0, archive.length / 2), () => how === 'cut' && res.destroy())
    if (how === 'slow') held.push(res)
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const source: Source = { version: 'stand-in', addresses: [`${at}/tools`], bytes: archive.length, unpacked: 500_000, sha256: sha256(archive), files }
  return {
    at,
    source,
    asked,
    set: (to: typeof how) => void (how = to),
    /** Those that ask from now on wait no more either: on a slow computer the first may come after this. */
    goOn: () => ((how = 'fine'), held.forEach((res) => res.end(archive.subarray(archive.length / 2))), (held = [])),
    close: () => (server.closeAllConnections(), new Promise((done) => server.close(done))),
  }
}
