import { createHash } from 'node:crypto'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Fixed } from './fetched'

/**
 * For the tests and shots of captions (#120): three small files from a server on this computer in place of the real ones. Its engine is a script the
 * real ears run: a sound that is not silent says `text`, a word every 0.4 s from 0.2 s on. how, slow: it sends half, and the rest once goOn is called.
 * pauses: somebody speaks wherever the sound is loud, as the real one hears it, and not all the way through.
 */
export async function standInSpeech(text = 'Good morning. This is Lumon, a small candle shop.', pauses = false) {
  const engine = `
    const said = ${JSON.stringify(text.split(' '))}
    const loud = (d) => new Int16Array(d).some((v) => Math.abs(v) > 500)
    const stretches = (d) => {
      const list = []
      for (let i = 0; i + 320 <= d.byteLength; i += 320) if (loud(d.slice(i, i + 320))) list.at(-1)?.t1 >= i / 320 - 10 ? (list.at(-1).t1 = i / 320 + 1) : list.push({ t0: i / 320, t1: i / 320 + 1 })
      return list
    }
    exports.WhisperVadContext = class { async detectSpeechData(d) { if (${pauses}) return stretches(d); return loud(d) ? [{ t0: 20, t1: Math.min(d.byteLength / 320, 20 + 40 * said.length) }] : [] } }
    exports.WhisperContext = class { transcribeData(d) { return { promise: Promise.resolve({ segments: [{ tokens: said.map((w, i) => ({ text: ' ' + w, tDtw: 200 + 400 * (i + 1) - 60 })) }] }) } } }
  `
  const data: Record<string, Buffer> = { 'engine.cjs': Buffer.from(engine), 'voice.bin': Buffer.alloc(50_000, 1), 'model.bin': Buffer.alloc(400_000, 2) }
  let how: 'fine' | 'slow' = 'fine'
  let held: (() => void)[] = []
  const server = createServer((req, res: ServerResponse) => {
    const file = data[req.url!.slice(1)]
    const from = Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0)
    res.writeHead(from ? 206 : 200, { 'content-length': file.length - from, ...(from && { 'content-range': `bytes ${from}-${file.length - 1}/${file.length}` }) })
    if (how === 'fine' || req.url !== '/model.bin') return void res.end(file.subarray(from))
    const half = Math.max(from, file.length / 2)
    res.write(file.subarray(from, half))
    held.push(() => res.end(file.subarray(half)))
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const files: Fixed[] = Object.entries(data).map(([name, d]) => ({ name, addresses: [`${at}/${name}`], bytes: d.length, sha256: createHash('sha256').update(d).digest('hex') }))
  return {
    env: { KAPECUT_SPEECH_SOURCE: JSON.stringify(files) },
    set: (to: typeof how) => void (how = to),
    goOn: () => held.splice(0).forEach((go) => go()),
    close: () => (server.closeAllConnections(), new Promise((done) => server.close(done))),
  }
}

/** ffmpeg's words for 5.5 s of what KapeCut takes for a voice: a pitch that glides from syllable to syllable, with pauses of no beat. No real voice is on every computer. */
export const TALK = `aevalsrc='${[0.1, 0.33, 0.52, 0.8, 1.7, 1.88, 2.2, 2.35, 2.71, 3.9, 4.07, 4.33, 4.5, 4.85]
  .map((at, i) => {
    const t = `(t-${at})`
    const turns = `(${120 + ((i * 37) % 50)}*${t}+${i % 2 ? 180 : -120}*${t}^2)`
    return `if(between(t,${at},${at + 0.17}),0.4*sin(PI*${t}/0.17)*(sin(2*PI*${turns})+0.5*sin(4*PI*${turns})),0)`
  })
  .join('+')}':d=5.5:s=44100`
