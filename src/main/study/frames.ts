import { run } from './ffmpeg.ts'

/** What ffprobe says of a video. Frames are counted at one steady rate, so Frame f is always at f / fps, also in a phone's video. */
export type Info = { width: number; height: number; fps: number; fpsText: string; steady: boolean; duration: number; sound: boolean; hdr: boolean }
/** A video and the ffmpeg options that say how to read it. */
export type Source = { file: string; input?: string[] }
/** The size Frames are read at, of the whole picture or of a box in it: [x, y, w, h] in the video's pixels. */
export type View = { w: number; h: number; scale: number; box?: number[] }

type Stream = { codec_type?: string; width?: number; height?: number; r_frame_rate?: string; avg_frame_rate?: string; duration?: string; sample_aspect_ratio?: string; color_transfer?: string; side_data_list?: { rotation?: number }[]; disposition?: { attached_pic?: number } }

const read = async (what: string[], { file, input = [] }: Source, stop: AbortSignal) => {
  const parts: Buffer[] = []
  await run('ffprobe', ['-v', 'error', ...what, ...input, '-i', file], { stop, each: (d) => parts.push(d) })
  return Buffer.concat(parts).toString()
}

/** Throws when ffmpeg cannot read it. null: it holds no picture that moves. */
export async function probe(source: Source, stop: AbortSignal): Promise<Info | null> {
  const { streams = [], format } = JSON.parse(await read(['-show_entries', 'stream=codec_type,width,height,r_frame_rate,avg_frame_rate,duration,sample_aspect_ratio,color_transfer:stream_side_data=rotation:stream_disposition=attached_pic:format=duration', '-of', 'json'], source, stop)) as { streams?: Stream[]; format?: { duration?: string } }
  const video = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)
  const pair = (text?: string, by = '/') => {
    const [n, d] = String(text).split(by).map(Number)
    return n / d
  }
  const real = pair(video?.r_frame_rate)
  const average = pair(video?.avg_frame_rate) || real // some files do not say how many there are
  if (!video?.width || !video.height || !(average > 0)) return null
  const steady = Math.abs(real - average) < 0.02 * average
  // An uneven one names the rate that fits all its Frames: good when it is a normal one, else (90000) their average.
  const named = steady || (real > average && real <= 61)
  const fpsText = named ? video.r_frame_rate! : String(Math.max(1, Math.round(average)))
  const square = pair(video.sample_aspect_ratio, ':')
  const [w, h] = [square > 0 && square < Infinity ? Math.round(video.width * square) : video.width, video.height]
  const turned = (video.side_data_list ?? []).some((d) => Math.abs(d.rotation ?? 0) % 180 === 90)
  let duration = Number(video.duration) || Number(format?.duration) || 0
  if (!duration) {
    // A recording that was never closed has no length written in it: its last packet tells.
    const text = await read(['-select_streams', 'V:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0'], source, stop)
    const times = text.split('\n').map(parseFloat).filter(Number.isFinite)
    duration = times.reduce((a, b) => Math.max(a, b), 0) - times.reduce((a, b) => Math.min(a, b), Infinity) + 1 / average || 0
  }
  return { width: turned ? h : w, height: turned ? w : h, fps: named ? real : Number(fpsText), fpsText, steady, duration, sound: streams.some((s) => s.codec_type === 'audio'), hdr: /smpte2084|arib-std-b67/.test(video.color_transfer ?? '') }
}

/** Calls each(pixels, f) for every Frame in order, as rgb24. pixels is only good during the call. Returns how many there were. A damaged piece is left out: what can be seen is worth measuring. */
export async function eachFrame({ file, input = [] }: Source, { fpsText }: Info, { w, h, box }: View, stop: AbortSignal, each: (px: Buffer, f: number) => void) {
  const frame = Buffer.allocUnsafe(w * h * 3)
  let [filled, f] = [0, 0]
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-max_pixels', '200000000', '-max_error_rate', '1', ...input, '-i', file, '-map', '0:V:0', '-vf', `fps=${fpsText}:start_time=0,format=rgb24${box ? `,crop=${box[2]}:${box[3]}:${box[0]}:${box[1]}` : ''},scale=${w}:${h}:flags=area`, '-f', 'rawvideo', '-'], {
    stop,
    behind: true,
    each: (chunk) => {
      if (stop.aborted) return
      for (let at = 0; at < chunk.length; ) {
        const n = chunk.copy(frame, filled, at)
        at += n
        filled += n
        if (filled < frame.length) continue
        filled = 0
        each(frame, f++)
      }
    },
  })
  if (!f) throw new Error('it has no Frames')
  return f
}

/** Its sound as numbers from -1 to 1, one channel, in pieces. Second 0 is the picture's. */
export const eachSound = ({ file, input = [] }: Source, hz: number, stop: AbortSignal, each: (samples: Int16Array) => void) => {
  let odd = Buffer.alloc(0)
  return run('ffmpeg', ['-v', 'error', '-nostdin', ...input, '-i', file, '-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', String(hz), '-f', 's16le', '-'], {
    stop,
    behind: true,
    each: (data) => {
      const all = Buffer.concat([odd, data])
      const n = all.length >> 1
      const out = new Int16Array(n)
      for (let i = 0; i < n; i++) out[i] = all.readInt16LE(2 * i)
      odd = all.subarray(2 * n)
      each(out)
    },
  })
}
