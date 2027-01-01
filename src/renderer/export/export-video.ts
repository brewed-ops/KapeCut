import { canEncodeVideo as canEncode, Mp4OutputFormat, Output, Quality, QUALITY_HIGH, StreamTarget, VideoSample, VideoSampleSource, type VideoEncodingConfig } from 'mediabunny'
import { errorText } from '../dom'
import type { Frames } from '../timeline/range'
import { createPicture, NO_CARD, type Page } from '../viewer/joins'
import type { Size } from '../viewer/project'
import type { SceneLayout } from '../viewer/scene-layout'
import { drawEachFrame } from './draw-each-frame'

/** Can this machine encode H.264 at the Project's real size and fps? Checked before the user picks a file. */
export const canEncodeVideo = (width: number, height: number, fps: number) =>
  canEncode('avc', { width, height, frameRate: fps, quality: QUALITY_HIGH })

type Sink = { write(data: Uint8Array, position: number): Promise<void> }

type Film = {
  layout: SceneLayout
  page: (file: string) => Page & { rest?: () => void }
  /** The page of what lies over the film (ADR 0031), if anything does. */
  over?: Page
  fps: number
  /** The Design size. */
  film: Size
  /** Only these Frames of it. Left out: the whole film. */
  range?: Frames
  sink: Sink
  signal: AbortSignal
  onProgress: (done: number) => void
  /** Bits a second, for a small file. Left out: high quality. */
  bitrate?: number
}

/**
 * Encodes every Frame of the film, drawn on its open Scenes, to one H.264 stream in MP4 (ADR 0002) and streams the bytes to sink. High quality is asked for in a way
 * only a graphics card knows: one that says it can and then fails leaves Chromium with its own encoder, which refuses that. So the film is then made once more, by the
 * processor and by bitrate.
 */
export async function exportVideo(opts: Film) {
  let end = 0
  const sink: Sink = { write: (data, position) => ((end = Math.max(end, position + data.length)), opts.sink.write(data, position)) }
  try {
    return await encode({ ...opts, sink }, opts.bitrate ? { quality: new Quality({ bitrate: opts.bitrate }) } : { quality: QUALITY_HIGH })
  } catch (e) {
    if (opts.bitrate || opts.signal.aborted || !(e instanceof DOMException)) throw e // a Scene's own error is no fault of the encoder
    console.error('[kapecut] The video encoder failed, so the processor makes the film:', e)
  }
  const before = end
  end = 0
  opts.onProgress(0)
  try {
    await encode({ ...opts, sink }, { quality: new Quality({ quality: 'high', preferBitrate: true }), hardwareAcceleration: 'prefer-software' })
  } catch (e) {
    if (opts.signal.aborted) throw e
    throw new Error(`This computer could not make the video (${errorText(e)}). Close other programs that play or record video, or pick a smaller size beside Export`, { cause: e })
  }
  // What the first try left behind the film is a box that players skip, up to the end of the file.
  if (before - end >= 8) await opts.sink.write(Uint8Array.of(0, 0, 0, 0, ...new TextEncoder().encode('free')), end)
}

async function encode(opts: Film, how: Pick<VideoEncodingConfig, 'quality' | 'hardwareAcceleration'>) {
  const target = new StreamTarget(new WritableStream({ write: (c) => opts.sink.write(c.data, c.position) }), { chunked: true })
  const output = new Output({ format: new Mp4OutputFormat(), target })
  const video = new VideoSampleSource({ codec: 'avc', ...how })
  output.addVideoTrack(video, { frameRate: opts.fps })
  await output.start()
  const { layout, page, over, film } = opts
  const picture = createPicture({ film, layout: () => layout, page, over: () => over, missing: () => { throw new Error(NO_CARD) } })
  try {
    await drawEachFrame({
      ...opts,
      picture: picture.at,
      rest: (file) => page(file).rest?.(),
      // The canvas lives in the Scene's iframe; mediabunny's CanvasSource rejects other-realm canvases, VideoFrame does not.
      add: async (canvas, t, d) => {
        const sample = new VideoSample(new VideoFrame(canvas, { timestamp: 0 }), { timestamp: t, duration: d })
        try {
          await video.add(sample)
        } finally {
          sample.close() // and its VideoFrame: add leaves both to us
        }
      },
    })
    await output.finalize()
  } catch (err) {
    await output.cancel()
    throw err
  } finally {
    picture.close()
  }
}
