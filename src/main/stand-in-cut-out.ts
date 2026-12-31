import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { ENGINE, MODEL } from '../renderer/cut-out/job'
import type { Fixed } from './fetched'

/**
 * For the tests and shots of the cut-out (ADR 0033): small files from a server on this computer in place of the real ones. Its engine takes every red pixel for
 * the person, so a film of a red box on green has one. wrongCard: on the graphics card it sees nobody, as a bad driver would have it.
 */
export async function standInCutOut({ wrongCard = false } = {}) {
  const engine = `
    export const env = { wasm: {} }
    export class Tensor { constructor(type, data, dims) { Object.assign(this, { data, dims }) } dispose() {} }
    export const InferenceSession = {
      async create(model, { executionProviders: [where] }) {
        return {
          inputNames: ['img'], outputNames: ['out'], release: async () => {},
          async run({ img: { data } }) {
            const n = data.length / 3
            const red = (i) => data[i] > 0.4 && data[n + i] < -0.4
            const seen = Float32Array.from({ length: n }, (_, i) => (${wrongCard} && where === 'webgpu' ? 0 : red(i) ? 1 : 0))
            return { out: { data: seen, getData: async () => seen, dispose() {} } }
          },
        }
      },
    }
  `
  const data: Record<string, Buffer> = { [ENGINE[0]]: Buffer.from(engine), [ENGINE[1]]: Buffer.alloc(10, 1), [ENGINE[2]]: Buffer.alloc(10, 2), [MODEL.file]: Buffer.alloc(1000, 3) }
  const server = createServer((req, res) => void res.end(data[req.url!.slice(1)]))
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const files: Fixed[] = Object.entries(data).map(([name, d]) => ({ name, addresses: [`${at}/${name}`], bytes: d.length, sha256: createHash('sha256').update(d).digest('hex') }))
  return { env: { KAPECUT_CUT_OUT_SOURCE: JSON.stringify(files) }, close: () => (server.closeAllConnections(), new Promise((done) => server.close(done))) }
}
