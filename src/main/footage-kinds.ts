import { open, readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { readerOf } from './study/ffmpeg'

// What a file of the user's own is, by its first bytes and never by its name alone (ADR 0017). It is data: only ffmpeg with a named reader, or
// the page's own decoder, opens it.

export type Kind =
  /** heic: a video or picture of that name; only a photo is ever one here. */
  | { what: 'video'; reader: string }
  | { what: 'image'; ext: 'png' | 'jpg' | 'webp' | 'gif' | 'bmp' | 'avif' | 'svg' | 'heic' }
  | { what: 'sound'; reader: string }
  | { what: 'font'; ext: 'ttf' | 'otf' | 'woff' | 'woff2' }

const PICTURES: Record<string, 'png' | 'jpg' | 'webp' | 'bmp' | 'avif'> = { png_pipe: 'png', jpeg_pipe: 'jpg', webp_pipe: 'webp', bmp_pipe: 'bmp', mov: 'avif' }
const HEAD = 4096 // an SVG may begin with a long comment

/** null: nothing KapeCut takes. undefined: it cannot be read. */
export async function kindOf(path: string): Promise<Kind | null | undefined> {
  const from = await open(path, 'r').catch(() => null)
  if (!from) return
  const all = Buffer.alloc(HEAD)
  const { bytesRead } = await from.read(all, 0, HEAD, 0).finally(() => from.close())
  const head = all.subarray(0, bytesRead)
  const found = readerOf(head)
  if (found === 'heic') return { what: 'image', ext: 'heic' }
  if (found?.picture) return { what: 'image', ext: PICTURES[found.reader] }
  if (found?.reader === 'gif') return { what: 'image', ext: 'gif' }
  if (found) return { what: 'video', reader: found.reader }
  const older = olderKind(head)
  if (older) return { what: 'video', reader: older }
  const text = head.toString('latin1')
  const sound = text.startsWith('RIFF') && text.slice(8, 12) === 'WAVE' ? 'wav' : text.startsWith('fLaC') ? 'flac' : text.startsWith('OggS') ? 'ogg' : text.startsWith('ID3') || isMp3(head) ? 'mp3' : isAac(head) ? 'aac' : null
  if (sound) return { what: 'sound', reader: sound }
  const font = ({ '\x00\x01\x00\x00': 'ttf', true: 'ttf', OTTO: 'otf', wOFF: 'woff', wOF2: 'woff2' } as const)[text.slice(0, 4)]
  if (font) return { what: 'font', ext: font }
  return /^(\xef\xbb\xbf)?\s*<(\?xml|!--|!doctype svg|svg)/i.test(text) && (/<svg[\s>]/i.test(text) || /\.svg$/i.test(path)) ? { what: 'image', ext: 'svg' } : null
}
const isMp3 = (b: Buffer) => b.length > 3 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x18) !== 0x08 && (b[1] & 0x06) === 0x02 && b[2] >> 4 !== 15 && b[2] >> 4 !== 0
const isAac = (b: Buffer) => b.length > 3 && b[0] === 0xff && (b[1] & 0xf6) === 0xf0

/** Kinds from older cameras and computers, which only ffmpeg reads. */
function olderKind(head: Buffer) {
  const starts = (hex: string) => head.toString('hex', 0, 8).startsWith(hex)
  return starts('3026b2758e66cf11') ? 'asf' : starts('464c5601') ? 'flv' : starts('000001ba') ? 'mpeg' : head.length > 388 && [4, 196, 388].every((at) => head[at] === 0x47) ? 'mpegts' : null
}

const VIDEO = /\.(mp4|mov|m4v|webm|mkv|avi|wmv|flv|mpg|mpeg|mts|m2ts|3gp)$/i
const OTHER = /\.(png|jpe?g|webp|gif|bmp|avif|svg|heic|heif|mp3|wav|m4a|flac|aac|ogg|ttf|otf|woff2?)$/i
/** Files people keep a logo or a picture in that KapeCut cannot open: named, where any other file of a folder is passed over. */
const DESIGN = /\.(pdf|ai|eps|psd|zip)$/i
/** By its name something of the user's, so that one that turns out broken is named too. */
export const looksOwn = (name: string) => [VIDEO, OTHER, DESIGN].some((r) => r.test(name))

const NOT = 'it is not a video, picture, sound or font'
/** Why it is none of what KapeCut takes, and what to do. */
export async function whyNot(path: string) {
  const zip = await open(path, 'r').then((f) => f.read(Buffer.alloc(4), 0, 4, 0).then((r) => r.buffer.toString('latin1') === 'PK\x03\x04').finally(() => f.close()), () => false)
  if (zip && !/\.(docx|pptx|xlsx|pages|key)$/i.test(path)) return 'it is a zip file. Open it first, then add what is in it'
  return DESIGN.test(path) ? `${NOT}. Save it as a PNG or JPG, then add that` : NOT
}

/** Whether an SVG draws only what is in it. An image is shown nothing from outside, so one that is not whole would come in with a hole. */
export async function svgWhole(path: string) {
  const text = await readFile(path, 'utf8')
  return !/<(?:image|feImage|use)\b[^>]*?\bhref\s*=\s*(["'])\s*(?!data:|#)/i.test(text) && !/@import\b/i.test(text) && !/url\(\s*["']?\s*(?!data:|#|["')\s])/i.test(text)
}

/** Sounds the app plays as they are. Any other is made into a FLAC. */
export const PLAYS = /^(mp3|aac|flac|vorbis|opus|pcm_(u8|s16le|s24le|s32le|f32le))$/
export const SOUND_EXT: Record<string, string> = { mp3: '.mp3', wav: '.wav', flac: '.flac', ogg: '.ogg', aac: '.aac', mov: '.m4a' }

/** What a font calls itself, "Poppins Bold". shortcut: only a TTF or OTF is read, as the others are packed: those go by the file's name. */
export async function fontName(path: string, name: string) {
  const plain = name.slice(0, name.length - extname(name).length)
  try {
    const b = await readFile(path)
    const tables = b.readUInt16BE(4)
    if (/^wOF/.test(b.toString('latin1', 0, 4))) return plain
    for (let i = 0; i < tables; i++) {
      const at = 12 + 16 * i
      if (b.toString('latin1', at, at + 4) !== 'name') continue
      const from = b.readUInt32BE(at + 8)
      const texts = from + b.readUInt16BE(from + 4)
      for (let n = 0; n < b.readUInt16BE(from + 2); n++) {
        const [platform, , , id, length, off] = Array.from({ length: 6 }, (_, k) => b.readUInt16BE(from + 6 + 12 * n + 2 * k))
        if (id !== 4 || (platform !== 3 && platform !== 1)) continue // 4: its full name
        const raw = Buffer.from(b.subarray(texts + off, texts + off + length))
        const full = (platform === 3 ? raw.swap16().toString('utf16le') : raw.toString('latin1')).replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, '').trim()
        if (full) return full.slice(0, 80)
      }
    }
  } catch {} // the page has loaded it, so it is a font
  return plain
}
