import { canEncodeVideo as canEncode, Mp4OutputFormat, Output, Quality, QUALITY_HIGH, StreamTarget, VideoSample, VideoSampleSource } from 'mediabunny'
import type { Frames } from '../timeline/range'
import { createMixer, NO_CARD } from '../viewer/joins'
import type { Size } from '../viewer/project'
import type { SceneLayout } from '../viewer/scene-layout'
import { drawEachFrame, type Scene } from './draw-each-frame'

/** Can this machine encode H.264 at the Project's real size and fps? Checked before the user picks a file. */
export const canEncodeVideo = (width: number, height: number, fps: number) =>
  canEncode('avc', { width, height, frameRate: fps, quality: QUALITY_HIGH })

type Sink = { write(data: Uint8Array, position: number): Promise<void> }
type OpenScene = Scene & { canvas: HTMLCanvasElement }

/** Encodes every Frame of the film, drawn on its open Scenes, to one H.264 stream in MP4 (ADR 0002) and streams the bytes to sink. */
export async function exportVideo(opts: {
  layout: SceneLayout
  page: (file: string) => OpenScene
  /** The page of what lies over the film (ADR 0031), if anything does. */
  over?: OpenScene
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
}) {
  const target = new StreamTarget(new WritableStream({ write: (c) => opts.sink.write(c.data, c.position) }), { chunked: true })
  const output = new Output({ format: new Mp4OutputFormat(), target })
  const video = new VideoSampleSource({ codec: 'avc', quality: opts.bitrate ? new Quality({ bitrate: opts.bitrate }) : QUALITY_HIGH })
  output.addVideoTrack(video, { frameRate: opts.fps })
  await output.start()
  const mixer = createMixer(opts.film, () => { throw new Error(NO_CARD) })
  const { over } = opts
  const both = document.createElement('canvas')
  const g = both.getContext('2d', { alpha: false })!
  try {
    await drawEachFrame({
      ...opts,
      over: over && {
        ready: over.renderAt,
        lay({ canvas }) {
          const { width, height } = canvas
          if (both.width !== width || both.height !== height) Object.assign(both, { width, height })
          else g.clearRect(0, 0, width, height) // a Scene may leave some of its canvas clear
          g.drawImage(canvas, 0, 0)
          g.drawImage(over.canvas, 0, 0, width, height)
          return { canvas: both, renderAt: () => {} }
        },
      },
      mix: async (drawn, page) => ({ canvas: await mixer(drawn, page), renderAt: () => {} }),
      // The canvas lives in the Scene's iframe; mediabunny's CanvasSource rejects other-realm canvases, VideoFrame does not.
      add: async (scene, t, d) => {
        const sample = new VideoSample(new VideoFrame(scene.canvas, { timestamp: 0 }), { timestamp: t, duration: d })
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
    mixer.close()
  }
}
