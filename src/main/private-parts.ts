// What a file tells about whoever made it, which nobody sees in KapeCut and nobody means to send: where a photo was taken, on which phone, by whom
// (ADR 0029). The picture itself stays bit for bit. A file that is not what its name says is given back as it is.

/** Which way up a photo is, from its Exif: the one thing in there that changes how it is drawn. 1: as it is. */
function turnOf(exif: Buffer) {
  const tiff = exif.subarray(10)
  const low = tiff.toString('latin1', 0, 2) === 'II'
  const u16 = (at: number) => (low ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at))
  const ifd = low ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4)
  for (let i = 0; i < u16(ifd); i++) if (u16(ifd + 2 + i * 12) === 0x0112) return u16(ifd + 2 + i * 12 + 8)
  return 1
}
const onlyTurn = (turn: number) => Buffer.from([0xff, 0xe1, 0, 34, ...Buffer.from('Exif\0\0MM\0*'), 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0])

function jpeg(file: Buffer) {
  if (file.readUInt16BE(0) !== 0xffd8) return file
  const keep = [file.subarray(0, 2)]
  let at = 2
  let turn = 1
  while (file[at] === 0xff && file[at + 1] !== 0xda) {
    const size = 2 + file.readUInt16BE(at + 2)
    const part = file.subarray(at, at + size)
    if (file[at + 1] === 0xe1 && part.toString('latin1', 4, 8) === 'Exif') turn = turnOf(part)
    if (![0xe1, 0xed, 0xfe].includes(file[at + 1])) keep.push(part) // Exif and XMP, Photoshop's, a comment
    at += size
  }
  if (turn > 1 && turn < 9) keep.splice(1, 0, onlyTurn(turn))
  return Buffer.concat([...keep, file.subarray(at)])
}

function png(file: Buffer) {
  if (file.readUInt32BE(0) !== 0x89504e47) return file
  const keep = [file.subarray(0, 8)]
  for (let at = 8; at < file.length; ) {
    const size = 12 + file.readUInt32BE(at)
    if (!['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME'].includes(file.toString('latin1', at + 4, at + 8))) keep.push(file.subarray(at, at + size))
    at += size
  }
  return Buffer.concat(keep)
}

function webp(file: Buffer) {
  if (file.toString('latin1', 0, 4) !== 'RIFF' || file.toString('latin1', 8, 12) !== 'WEBP') return file
  const keep = [Buffer.from(file.subarray(0, 12))]
  for (let at = 12; at < file.length; ) {
    const size = 8 + file.readUInt32LE(at + 4)
    const kind = file.toString('latin1', at, at + 4)
    const part = Buffer.from(file.subarray(at, at + size + (size % 2)))
    if (kind === 'VP8X') part[8] &= ~0x0c // it says that Exif and XMP follow
    if (kind !== 'EXIF' && kind !== 'XMP ') keep.push(part)
    at += size + (size % 2)
  }
  const all = Buffer.concat(keep)
  all.writeUInt32LE(all.length - 8, 4)
  return all
}

/** The boxes that hold it become empty ones of the same size, as a film names its pictures by their place in the file. */
function film(file: Buffer) {
  if (file.toString('latin1', 4, 8) !== 'ftyp') return file
  const out = Buffer.from(file)
  const walk = (from: number, to: number) => {
    for (let at = from; at + 8 <= to; ) {
      const short = out.readUInt32BE(at)
      const size = short === 1 ? Number(out.readBigUInt64BE(at + 8)) : short || to - at
      if (size < 8 || at + size > to) return
      const kind = out.toString('latin1', at + 4, at + 8)
      if (kind === 'moov' || kind === 'trak') walk(at + 8, at + size)
      else if (['udta', 'meta', 'uuid'].includes(kind)) out.fill(0, at + (short === 1 ? 16 : 8), at + size).write('free', at + 4, 'latin1')
      at += size
    }
  }
  walk(0, out.length)
  return out
}

const WAYS: [RegExp, (file: Buffer) => Buffer][] = [[/\.jpe?g$/i, jpeg], [/\.png$/i, png], [/\.webp$/i, webp], [/\.(mp4|mov|m4v|m4a)$/i, film]]

/** The file without what it tells about its maker. */
export function withoutTraces(path: string, file: Buffer): Buffer {
  try {
    return WAYS.find(([kind]) => kind.test(path))?.[1](file) ?? file
  } catch {
    return file // cut short, or no such file at all: a reading went past its end
  }
}

/** A place on somebody's computer that is written in a text, or ''. A web address or a path of the Project is none. */
export const placeIn = (text: string) =>
  /(?<![\w.])(?:file:\/\/\/?(?=[\w/])|\/(?:Users|home|Volumes)\/(?=[^\s/"'`<>]+)|[A-Za-z]:\\{1,2}(?=\w+[\\.]))[^\s"'`<>)]*/.exec(text)?.[0] ?? ''
