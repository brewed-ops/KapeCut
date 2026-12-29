import { execFile } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { run } from './reference'

// A clip this computer's player cannot open, made into one that every KapeCut can (#114, ADR 0017): H.264, 8 bit, upright,
// plain BT.709 colours, each picture at the time it had.

/** What ffprobe says of the picture in a clip. */
export type Picture = { width: number; height: number; rate: number; seconds: number; matrix?: string; transfer?: string; interlaced: boolean }

const BITS = 0.2 // a pixel, for the encoders that take a bitrate: some 12 Mbit/s for 1080p at 30 fps

/** The H.264 encoder to use, from what `ffmpeg -encoders` lists: x264 is the best by far, the others are what an ffmpeg without it may have. null: none. */
export function encoderOf(list: string, platform: NodeJS.Platform = process.platform): string | null {
  const has = (name: string) => new RegExp(`^\\s*V\\S*\\s+${name}\\s`, 'm').test(list)
  return ['libx264', ...(platform === 'darwin' ? ['h264_videotoolbox'] : []), 'libopenh264', ...(platform === 'win32' ? ['h264_mf'] : [])].find(has) ?? null
}

const encoders = () => new Promise<string>((done) => execFile('ffmpeg', ['-hide_banner', '-encoders'], { windowsHide: true, timeout: 15_000, maxBuffer: 2 ** 24 }, (_e, out) => done(String(out ?? ''))))

type Hdr = 'arib-std-b67' | 'smpte2084'
const isHdr = (transfer?: string): transfer is Hdr => transfer === 'arib-std-b67' || transfer === 'smpte2084'
const WHITE = 203 // nits: what HDR calls white (BT.2408)
const PEAK = 1000 / WHITE

/** HLG and PQ code values to light, 1 = white. */
function light(rgb: readonly number[], kind: Hdr): number[] {
  if (kind === 'smpte2084')
    return rgb.map((v) => {
      const p = v ** (1 / 78.84375)
      return (10_000 / WHITE) * (Math.max(0, p - 0.8359375) / (18.8515625 - 18.6875 * p)) ** (1 / 0.1593017578125)
    })
  const scene = rgb.map((v) => (v <= 0.5 ? (v * v) / 3 : (Math.exp((v - 0.55991073) / 0.17883277) + 0.28466892) / 12))
  const y = 0.2627 * scene[0] + 0.678 * scene[1] + 0.0593 * scene[2]
  return scene.map((v) => PEAK * v * (y > 0 ? y ** 0.2 : 0)) // a 1000 nit screen, as HLG is made for
}

// How bright an SDR screen shows it: half the light up to HDR's white, then softer up to 1000 nits. Measured from how KapeCut on
// a Mac draws grey ramps in HLG and in PQ, so a clip looks the same whether a computer plays it or it was made ready.
const CURVE = [[0, 0], [1, 0.5], [1.26, 0.597], [1.48, 0.652], [1.74, 0.703], [2.08, 0.76], [2.4, 0.806], [2.83, 0.855], [3.4, 0.903], [3.94, 0.944], [PEAK, 1]]
function shown(x: number) {
  const i = CURVE.findIndex(([at]) => x < at)
  if (i < 0) return 1
  const [[x0, y0], [x1, y1]] = [CURVE[i - 1], CURVE[i]]
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
}

/** An HDR colour (BT.2020, HLG or PQ, 0 to 1) as an SDR screen shows it (BT.709 colours, 0 to 1). The curve is over the brightest of the three, so a hue stays. */
export function hdrColour(rgb: readonly number[], kind: Hdr): number[] {
  const lit = light(rgb, kind)
  const top = Math.max(...lit)
  const scale = top > 0 ? shown(top) / top : 0
  const [r, g, b] = lit.map((v) => v * scale)
  return [1.6605 * r - 0.5876 * g - 0.0728 * b, -0.1246 * r + 1.1329 * g - 0.0083 * b, -0.0182 * r - 0.1006 * g + 1.1187 * b].map((v) => {
    const c = Math.min(1, Math.max(0, v))
    return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
  })
}

/** hdrColour as a table for ffmpeg's lut3d. Made here, as many an ffmpeg has no filter for HDR (zscale). */
export function hdrCube(kind: Hdr, size = 33): string {
  const lines = [`LUT_3D_SIZE ${size}`]
  const at = (i: number) => i / (size - 1)
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) lines.push(hdrColour([at(r), at(g), at(b)], kind).map((v) => v.toFixed(6)).join(' '))
  return lines.join('\n') + '\n'
}

/** Bytes the copy may take: more than x264 needs for most clips. */
export const roomFor = (p: Picture) => (p.width * p.height * p.rate * p.seconds * BITS) / 8

/** Makes dir/ready.mp4, the picture only. input: ffmpeg's options for the clip, its path last. False: this ffmpeg has no encoder for it. */
export async function makeReady(dir: string, input: string[], p: Picture, o: { stop: AbortSignal; each: (part: number) => void }): Promise<boolean> {
  const encoder = encoderOf(await encoders())
  if (!encoder) return false
  const hdr = isHdr(p.transfer) ? p.transfer : null
  if (hdr) await writeFile(join(dir, 'hdr.cube'), hdrCube(hdr))
  // A file that does not say: small pictures are BT.601, as players take it.
  const matrix = hdr || p.matrix?.startsWith('bt2020') ? 'bt2020' : p.matrix && !/unknown|reserved|gbr/.test(p.matrix) ? 'auto' : p.height < 720 ? 'bt601' : 'bt709'
  const filters = [
    ...(p.interlaced ? ['yadif=deint=interlaced'] : []),
    ...(hdr ? [`scale=in_color_matrix=bt2020:out_range=pc,format=gbrp10le,lut3d=hdr.cube`] : []), // the table by its bare name: a path from Windows would need escapes
    // As seen: square pixels, and even sizes, which H.264 needs.
    `scale=w=trunc(iw*sar/2+0.5)*2:h=trunc(ih/2)*2:${hdr ? '' : `in_color_matrix=${matrix}:`}out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd`,
    'format=yuv420p,setsar=1,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
  ]
  const rate = Math.max(1e6, Math.round(p.width * p.height * p.rate * BITS))
  // A key picture each 30, so scrubbing back is quick. x264 at 17: no difference to see.
  const quality = encoder === 'libx264' ? ['-preset', 'veryfast', '-crf', '17'] : ['-b:v', String(rate)]
  await run('ffmpeg', ['-v', 'error', '-nostdin', ...input, '-map', '0:V:0', '-vf', filters.join(','), '-c:v', encoder, ...quality, '-g', '30',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-enc_time_base', '1:90000', // a fine clock: the default rounds each picture's time to a whole one of its rate
    '-map_metadata', '-1', '-progress', 'pipe:1', 'ready.mp4'], {
    stop: o.stop,
    cwd: dir,
    each: (data) => {
      const at = Number(/out_time_us=(\d+)/.exec(String(data))?.[1] ?? 0) / 1e6
      if (p.seconds) o.each(Math.min(1, at / p.seconds))
    },
  })
  return true
}
