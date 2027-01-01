import { ALL_FORMATS, BufferTarget, EncodedPacketSink, EncodedVideoPacketSource, Input, Output, Quality, StreamTarget, UrlSource, VideoSample, VideoSampleSink, VideoSampleSource, WebMOutputFormat } from 'mediabunny'
import { projectUrl } from '../viewer/project'
import { ENGINE, MODEL, PIECE, type CutBridge, type PieceSeen } from './job'
import { isPerson, isRough, jumped, ownColours, tidy, type Edge, type Mask, type Seen } from './mask'

// The page of the hidden window that cuts out the speaker (ADR 0033, src/main/cut-out.ts). It has no Scene and nothing of the film but the one clip.
const { cut: bridge } = (window as unknown as { kapecutLook: { take(): { cut: CutBridge } } }).kapecutLook.take()

const LARGEST = 1080 // px, the shorter side of what comes out
const PLACES = [0.1, 0.3, 0.5, 0.7, 0.9] // of the clip, looked at before it begins
const AFTER = 3 // Frames after the first one there: how the edge holds still from one to the next
const APART = 3 // of 255, on average: the graphics card and the processor see another person
const WRITES = 1.15 // a Frame takes longer when it is written too
const BITS = 0.15 // a pixel: 4 Mbit a second at 720p

/** The part of the engine that is used (onnxruntime-web). It is fetched, so it is no import of ours. */
type Values = { data: Float32Array; getData(): Promise<Float32Array>; dispose(): void }
type Session = { inputNames: string[]; outputNames: string[]; run(given: Record<string, unknown>): Promise<Record<string, Values>>; release(): Promise<void> }
type Engine = {
  env: { logLevel: string; wasm: { wasmPaths: string; numThreads: number } }
  Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => { dispose(): void }
  InferenceSession: { create(model: Uint8Array, how: { executionProviders: string[] }): Promise<Session> }
}
const url = (file: string) => new URL(`/cut-out/${file}`, location.href).href

const board = (w: number, h: number, read = true) => {
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: read })!
  g.imageSmoothingQuality = 'high'
  return g
}

async function work() {
  const job = await bridge.job()
  const input = new Input({ source: new UrlSource(new URL(projectUrl(job.file), location.href).href, { requestInit: { cache: 'no-store' }, getRetryDelay: () => null }), formats: ALL_FORMATS })
  const track = await input.getPrimaryVideoTrack()
  if (!track || !(await track.canDecode())) throw new Error('this computer cannot play the clip')
  const sink = new VideoSampleSink(track)
  const [from, to] = [Math.max(job.from, await track.getFirstTimestamp()), Math.min(job.to, await track.computeDuration())]
  if (!(to > from)) throw new Error('the clip has no pictures there')
  // A phone's 60 Frames a second for a film of 30: every second one is all the film shows.
  const rate = (await track.computePacketStats(120)).averagePacketRate
  const every = Math.max(1, Math.floor(rate / job.fps + 0.1))

  const [W, H] = [await track.getDisplayWidth(), await track.getDisplayHeight()]
  const even = (n: number) => 2 * Math.round(n / 2)
  const [w, h] = ((k) => [even(W * k), even(H * k)])(Math.min(1, LARGEST / Math.min(W, H)))
  const [mw, mh] = [W, H].map((n) => Math.max(1, Math.round((n * MODEL.short) / Math.min(W, H) / MODEL.step)) * MODEL.step)
  const [picture, tiny, shape, large] = [board(w, h), board(mw, mh), board(mw, mh), board(w, h)]

  const engine = (await import(/* @vite-ignore */ url(ENGINE[0]))) as Engine
  engine.env.logLevel = 'error'
  engine.env.wasm.wasmPaths = url('')
  engine.env.wasm.numThreads = crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency >> 1)) : 1
  const model = new Uint8Array(await (await fetch(url(MODEL.file))).arrayBuffer())
  const open = (where: 'webgpu' | 'wasm') => engine.InferenceSession.create(model, { executionProviders: [where] })

  /** The Frame as the model takes it, and how light each pixel is. */
  function given(frame: VideoSample) {
    frame.draw(picture, 0, 0, w, h)
    tiny.drawImage(picture.canvas, 0, 0, mw, mh)
    const px = tiny.getImageData(0, 0, mw, mh).data
    const n = mw * mh
    const x = new Float32Array(n * 3)
    const light = new Uint8Array(n)
    for (let i = 0; i < n; i++) {
      const [r, g, b] = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]]
      x[i] = r / 127.5 - 1
      x[n + i] = g / 127.5 - 1
      x[2 * n + i] = b / 127.5 - 1
      light[i] = (r * 77 + g * 151 + b * 28) >> 8
    }
    return { x, light }
  }
  async function find(session: Session, x: Float32Array): Promise<Mask> {
    const asked = new engine.Tensor('float32', x, [1, 3, mh, mw])
    const out = await session.run({ [session.inputNames[0]]: asked })
    const found = await out[session.outputNames[0]].getData()
    const a = Uint8Array.from(found, (v) => Math.min(255, Math.max(0, v * 255 + 0.5)))
    asked.dispose()
    for (const o of Object.values(out)) o.dispose()
    if (a.length !== mw * mh) throw new Error('the picture came back in another size')
    return { a, w: mw, h: mh }
  }

  /** What to trust on this computer: the graphics card can be wrong without a word (ADR 0033), so it has to see one Frame as the processor does. */
  async function choose(): Promise<Session> {
    const card = job.processor || !('gpu' in navigator) ? null : await open('webgpu').catch(() => null)
    if (!card) return open('wasm')
    const frame = await sink.getSample((from + to) / 2)
    if (!frame) return card
    const { x } = given(frame)
    frame.close()
    const processor = await open('wasm')
    const right = (await find(processor, x.slice())).a
    const seen = await find(card, x).catch(() => null)
    let off = seen ? 0 : 255
    seen?.a.forEach((v, i) => (off += Math.abs(v - right[i]) / right.length))
    if (off > APART) {
      console.error(`The graphics card is off by ${off.toFixed(1)} of 255, so the processor does it`)
      await card.release()
      return processor
    }
    await processor.release()
    return card
  }
  const session = await choose()

  type Done = { seen: Seen; mask: Mask; light: Uint8Array; image: ImageData }
  /** One Frame of the speaker alone. */
  async function cutOut(frame: VideoSample): Promise<Done> {
    const { x, light } = given(frame)
    const mask = await find(session, x)
    const seen = tidy(mask)
    const small = new ImageData(mw, mh)
    const there = isPerson(seen)
    for (let i = 0; i < mask.a.length; i++) (small.data[i * 4] = there ? mask.a[i] : 0), (small.data[i * 4 + 3] = 255) // its red alone is read back
    shape.putImageData(small, 0, 0)
    large.drawImage(shape.canvas, 0, 0, w, h)
    const [image, wide] = [picture.getImageData(0, 0, w, h), large.getImageData(0, 0, w, h).data]
    const a = new Uint8Array(w * h)
    for (let i = 0; i < a.length; i++) a[i] = wide[i * 4]
    ownColours(image.data, { a, w, h })
    return { seen, mask, light, image }
  }

  const count = Math.max(1, Math.ceil((to - from) / PIECE - 1e-3))
  if (job.look) {
    const edge: Edge = { near: 0, jumps: 0 }
    const [found, times]: [Done[], number[]] = [[], []]
    for (const place of PLACES) {
      let last: Done | undefined
      let [at, n] = [0, 0]
      for await (const frame of sink.samples(from + (to - from) * place)) {
        const now = await cutOut(frame).finally(() => frame.close())
        if (last) {
          times.push(performance.now() - at)
          const more = jumped(last.mask, last.light, now.mask, now.light)
          ;(edge.near += more.near), (edge.jumps += more.jumps)
        }
        last = now
        if (n++ === AFTER) break
        at = performance.now() // the first one of each place has the way there in it
      }
      if (last && isPerson(last.seen)) found.push(last)
    }
    if (found.length * 2 < PLACES.length) return bridge.tell({ kind: 'nobody' })
    picture.putImageData(found[0].image, 0, 0)
    const k = Math.min(1, 720 / Math.min(w, h))
    const still = board(Math.round(w * k), Math.round(h * k), false)
    still.drawImage(picture.canvas, 0, 0, still.canvas.width, still.canvas.height)
    const png = new Uint8Array(await (await still.canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
    const each = times.sort((a, b) => a - b)[times.length >> 1] ?? 500
    const takes = (each * WRITES * Math.max(0, to - from - job.pieces * PIECE) * rate) / every / 1000
    await bridge.tell({ kind: 'looked', look: { still: png, takes, rough: isRough(edge) } })
    await bridge.go()
  }

  let [done, spent] = [0, 0] // seconds of the clip and of the clock, since this page began
  const first = from + job.pieces * PIECE
  /** Tells how far it is, and from the third second of the clip on how long the rest takes. */
  const at = (time: number) => bridge.tell({ kind: 'at', done: Math.min(1, (time - from) / (to - from)), ...(done >= 1 && { left: (spent / 1000 / done) * Math.max(0, to - time) }) })
  for (let n = job.pieces; n < count; n++) {
    const [begin, end] = [from + n * PIECE, Math.min(to, from + (n + 1) * PIECE)]
    const out = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() })
    const source = new VideoSampleSource({ codec: 'vp9', alpha: 'keep', quality: new Quality({ bitrate: Math.round(w * h * Math.min(60, rate / every) * BITS) }), keyFrameInterval: 2 })
    out.addVideoTrack(source, { canBeTransparent: true })
    await out.start()
    const seen: PieceSeen = { seconds: end - begin, frames: 0, nobody: 0, near: 0, jumps: 0 }
    let last: Done | undefined
    let i = 0
    let clock = performance.now()
    for await (const frame of sink.samples(begin, end)) {
      // The first of a piece is the one before its time, which the piece before has.
      if ((frame.timestamp < begin - 1e-6 && n) || i++ % every) {
        frame.close()
        continue
      }
      const { timestamp, duration } = frame
      const now = await cutOut(frame).finally(() => frame.close())
      picture.putImageData(now.image, 0, 0)
      const made = new VideoSample(picture.canvas, { timestamp, duration: duration * every })
      await source.add(made)
      made.close()
      if (last) {
        const more = jumped(last.mask, last.light, now.mask, now.light)
        ;(seen.near += more.near), (seen.jumps += more.jumps)
      }
      last = now
      seen.frames++
      if (!isPerson(now.seen)) seen.nobody++
      ;(spent += performance.now() - clock), (clock = performance.now()), (done = timestamp - first)
      void at(timestamp)
    }
    if (!seen.frames) continue // the clip ends within a Frame of here
    await out.finalize()
    await bridge.tell({ kind: 'piece', n, data: new Uint8Array(out.target.buffer!), seen })
  }
  await session.release()
  await join(count, every > 1 ? Math.max(job.fps, rate / every) : undefined)
}

/** All pieces as one file: their pictures as they are, nothing is worked out again. */
async function join(count: number, fps?: number) {
  const out = new Output({ format: new WebMOutputFormat(), target: new StreamTarget(new WritableStream({ write: ({ data, position }) => bridge.tell({ kind: 'write', data, position }) }), { chunked: true }) })
  const source = new EncodedVideoPacketSource('vp9')
  out.addVideoTrack(source, { canBeTransparent: true })
  await out.start()
  let [from, to] = [-1, 0]
  for (let n = 0; n < count; n++) {
    const input = new Input({ source: new UrlSource(new URL(`/cut-out-piece/${n}.webm`, location.href).href, { getRetryDelay: () => null }), formats: ALL_FORMATS })
    const track = await input.getPrimaryVideoTrack().catch((e) => (n === count - 1 ? null : Promise.reject(e))) // the last one may have had no Frame
    if (!track) continue
    const decoderConfig = (await track.getDecoderConfig()) ?? undefined
    for await (const packet of new EncodedPacketSink(track).packets()) {
      if (from < 0) from = packet.timestamp
      to = packet.timestamp + packet.duration
      await source.add(packet, { decoderConfig })
    }
    input.dispose()
  }
  await out.finalize()
  await bridge.tell({ kind: 'done', from, to, ...(fps && { fps }) })
}

work().catch((e) => bridge.tell({ kind: 'wrong', why: e instanceof Error ? e.message : String(e) }))
