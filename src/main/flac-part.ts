import { open, type FileHandle } from 'node:fs/promises'

// Cuts a part out of a FLAC without decoding it: a FLAC is a head and then blocks that each stand alone and say which one they are, so
// a head of its own before some of them is a FLAC again. No program runs for it, so it is the same on every computer.

const HEAD = 42 // bytes: "fLaC" and what the file is
const LOOK = 2 ** 16 // bytes read at a time to find a block: more than the largest one KapeCut's voices have

/** rate: samples a second. samples: how many it says it has. block: samples in each block but the last. first: the byte the blocks begin at. */
export type Flac = { rate: number; samples: number; block: number; first: number; size: number; head: Buffer }

async function read(file: FileHandle, at: number, length: number) {
  const data = Buffer.alloc(length)
  return data.subarray(0, (await file.read(data, 0, length, at)).bytesRead)
}

async function headOf(file: FileHandle): Promise<Flac | null> {
  const head = await read(file, 0, HEAD)
  if (head.length < HEAD || head.toString('latin1', 0, 4) !== 'fLaC' || (head[4] & 127) !== 0) return null
  const [block, most, bits] = [head.readUInt16BE(8), head.readUInt16BE(10), head.readUInt32BE(18)]
  const [rate, samples] = [bits >>> 12, (head[21] & 15) * 2 ** 32 + head.readUInt32BE(22)]
  // Blocks of one length, 16 bit, two channels: as KapeCut makes its voices. LOOK holds any block of those.
  if (block !== most || !block || block > 8192 || !rate || !samples || ((bits >>> 4) & 31) !== 15 || ((bits >>> 9) & 7) !== 1) return null
  let first = 4
  for (let last = false; !last; ) {
    const next = await read(file, first, 4)
    if (next.length < 4) return null
    last = next[0] > 127
    first += 4 + next.readUIntBE(1, 3)
  }
  return { rate, samples, block, first, size: (await file.stat()).size, head }
}

const CRC8 = Uint8Array.from({ length: 256 }, (_, c) => {
  for (let i = 0; i < 8; i++) c = c & 128 ? (c << 1) ^ 7 : c << 1
  return c
})
/** Which block begins at byte i, undefined for none: its first bytes carry a sum of their own. */
function blockAt(data: Buffer, i: number) {
  if (data[i] !== 0xff || data[i + 1] !== 0xf8) return
  const lead = data[i + 4]
  const more = lead < 128 ? 0 : Math.clz32(~(lead << 24)) - 1 // bytes of its number after the first, as in UTF-8
  if (more < 0 || more > 5 || lead === 255 || (lead >= 128 && more === 0)) return
  let n = more ? lead & (63 >> more) : lead
  for (let k = 1; k <= more; k++) n = n * 64 + (data[i + 4 + k] & 63)
  const [length, rate] = [data[i + 2] >> 4, data[i + 2] & 15]
  const end = i + 5 + more + (length === 6 ? 1 : length === 7 ? 2 : 0) + (rate === 12 ? 1 : rate === 13 || rate === 14 ? 2 : 0)
  let sum = 0
  for (let k = i; k < end; k++) sum = CRC8[sum ^ data[k]]
  return end < data.length && sum === data[end] ? n : undefined
}

/** The byte block n begins at, null when it is not where it must be. */
async function find(file: FileHandle, { first, size }: Flac, n: number) {
  const search = async (from: number, to: number, fits: (block: number) => boolean) => {
    const data = await read(file, from, to - from + 16) // the last few bytes may be past the end of the file: then there is no block
    for (let i = data.indexOf(0xff); i >= 0 && from + i < to; i = data.indexOf(0xff, i + 1)) {
      const block = blockAt(data, i)
      if (block !== undefined && fits(block)) return { block, at: from + i }
    }
    return null
  }
  let [from, to] = [first, size] // it begins in here
  while (to - from > LOOK) {
    const half = Math.floor((from + to) / 2)
    const found = await search(half, Math.min(to, half + LOOK), () => true)
    if (!found || found.block > n) to = half
    else from = found.at
  }
  return (await search(from, to, (block) => block === n))?.at ?? null
}

async function opened<T>(path: string, job: (file: FileHandle) => Promise<T>): Promise<T | null> {
  const file = await open(path, 'r').catch(() => null)
  if (!file) return null
  return job(file).catch(() => null).finally(() => file.close())
}

/** What a FLAC says it is; null for one that flacPart does not cut. */
export const readFlac = (path: string) => opened(path, headOf)

/**
 * The seconds `from` to `to` of a FLAC as a FLAC of its own, whole blocks, so it begins a little before: at second `at`.
 * null: it is no such file, it has nothing there, or it is damaged.
 */
export const flacPart = (path: string, from: number, to: number) =>
  opened(path, async (file) => {
    const flac = await headOf(file)
    if (!flac || !(from >= 0) || !(to > from)) return null
    const { rate, samples, block, size, head } = flac
    const [a, b] = [Math.floor((from * rate) / block), Math.min(Math.ceil((to * rate) / block), Math.ceil(samples / block))]
    if (a >= b) return null
    const [start, end] = [await find(file, flac, a), b * block >= samples ? size : await find(file, flac, b)]
    if (start === null || end === null || end <= start) return null
    const own = Buffer.from(head)
    own[4] = 128 // nothing more before the blocks
    own.fill(0, 12, 18) // how large its blocks are, and the sum of its sound: not known
    own.fill(0, 26)
    const count = Math.min(b * block, samples) - a * block
    own[21] = (own[21] & 240) | Math.floor(count / 2 ** 32)
    own.writeUInt32BE(count % 2 ** 32, 22)
    const blocks = await read(file, start, end - start)
    return blocks.length === end - start ? { at: (a * block) / rate, data: Buffer.concat([own, blocks]) } : null
  })
